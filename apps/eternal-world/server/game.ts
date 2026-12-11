/**
 * 캐릭터 · 방치 정산 · 아이템 · 제작 · 상점 · 퀘스트 (서버 권한).
 * 캐릭터를 바꾸는 요청은 모두 트랜잭션 안에서 캐릭터 행을 잠그고(for update) 처리한다 → 동시 요청이 줄을 선다.
 */
import { randomInt } from "node:crypto";
import type { Db, Tx } from "./db";
import { GameError, tx } from "./db";
import { balances, gpEarnedToday, kstDay, post } from "./ledger";
import { applyBossDamage, ensureBoss } from "./boss";
import { addGuildExp, lockMyGuild } from "./guild";
import {
  CharRow, PetRow, activePetOf, addGold, addMaterial, bagCount, bumpQuest, checkLevelAchievements, derivedOf, grantGameGp, itemsOf, lockCharacter, materialsOf,
  refreshPower, skillsOf, useMaterial,
} from "./charcore";
import { Settings, loadSettings } from "./settings";
import {
  ATTENDANCE_GP, BASE_STATS, BOSS_GP, CLASSES, ClassId, DAILY_QUESTS, EQUIPMENT_BY_TIER, EquipDef, INVENTORY_LIMIT, ITEMS, LifeSkill,
  MAX_CHARACTERS_PER_ACCOUNT, MAX_ENHANCE, NODES, RECIPES, Rarity, SHOP, STAT_KEYS, StatKey, WORLD_BOSS_MAP, enhanceCost, enhanceRate, expToNext,
  PET_MAP, guildBonus, petBonusValue, petExpToNext, skillExpToNext,
  COMBAT_SKILLS, combatSkillPoints, combatSkillResetCost,
} from "../shared/data";
import {
  Activity, Potions, Settlement, applyExp, applySkillExp, bossDamage, createRng, derive, gearSellPrice, rollGear, rollRarity, settle, sumGear,
  totalStatPoints, validateActivity,
} from "../shared/engine";
import { cleanName } from "./auth";

export type Clock = () => Date;
export const MIN_CLAIM_MS = 5000;

// ───────── 화면용 상태 ─────────
export async function characterView(c: Tx, accountId: string, charId: string, now: Date, settings: Settings) {
  const r = await c.query("select * from characters where id = $1 and account_id = $2", [charId, accountId]);
  if (!r.rowCount) throw new GameError("character_not_found", 404);
  const ch: CharRow = r.rows[0];
  const skills = await skillsOf(c, ch.id);
  const materials = await materialsOf(c, ch.id);
  const items = await itemsOf(c, ch.id);
  const quests = (await c.query("select quest_id, progress, claimed_at from quest_progress where character_id = $1 and period = $2", [ch.id, kstDay(now)])).rows;
  const ach = (await c.query("select achievement_id, achieved_at from achievements where character_id = $1", [ch.id])).rows;
  const guild = (await c.query("select g.name, g.level from guild_members m join guilds g on g.id = m.guild_id where m.character_id = $1", [ch.id])).rows[0];
  const pets: PetRow[] = (await c.query("select * from character_pets where character_id = $1 order by active desc, level desc, created_at", [ch.id])).rows;
  const activePet = pets.find((p) => p.active) ?? null;
  const bossPending = Number((await c.query("select count(*) n from boss_rewards where character_id = $1 and claimed_at is null", [ch.id])).rows[0].n);
  const spent = STAT_KEYS.reduce((s, k) => s + ch.stats[k] - BASE_STATS[k], 0);
  const capSec = settings.offline_cap_hours * 3600;
  const elapsed = Math.max(0, (now.getTime() - ch.last_settled_at.getTime()) / 1000);
  return {
    id: ch.id, name: ch.name, classId: ch.class_id, level: ch.level, exp: Number(ch.exp), expToNext: expToNext(ch.level), gold: Number(ch.gold),
    stats: ch.stats, freePoints: totalStatPoints(ch.level) - spent, derived: derivedOf(ch, items, activePet), kills: Number(ch.kills), deaths: Number(ch.deaths),
    activity: ch.activity, lastSettledAt: ch.last_settled_at.toISOString(), pendingSec: ch.activity ? Math.min(elapsed, capSec) : 0, capSec,
    skills: Object.fromEntries(Object.entries(skills).map(([k, v]) => [k, { ...v, toNext: skillExpToNext(v.level) }])),
    materials,
    items: items.map((i) => ({ uid: i.id, itemId: i.item_id, rarity: i.rarity, stats: i.stats, equippedSlot: i.equipped_slot, locked: i.locked, enhance: i.enhance, enhanceFails: i.enhance_fails })),
    quests: DAILY_QUESTS.map((q) => {
      const p = quests.find((x) => x.quest_id === q.id);
      return { ...q, progress: p?.progress ?? 0, claimed: !!p?.claimed_at };
    }),
    achievements: ach.map((a) => a.achievement_id),
    guild: guild ? { name: guild.name as string, level: guild.level as number, bonus: guildBonus(guild.level) } : null,
    bossRewardsPending: bossPending,
    combatSkills: (() => {
      const mine = COMBAT_SKILLS.filter((x) => x.classId === ch.class_id);
      const levels = Object.fromEntries(mine.map((x) => [x.id, Number(ch.combat_skills?.[x.id] ?? 0)]));
      const used = Object.values(levels).reduce((a, b) => a + b, 0);
      return { levels, points: combatSkillPoints(ch.level), used, free: combatSkillPoints(ch.level) - used, resetCost: combatSkillResetCost(ch.level) };
    })(),
    pets: pets.map((p) => ({ id: p.id, species: p.species, level: p.level, exp: Number(p.exp), toNext: petExpToNext(p.level), active: p.active, bonus: petBonusValue(PET_MAP[p.species]?.bonus ?? "atk", p.level) })),
    serverNow: now.toISOString(),
  };
}

export async function accountView(db: Db, accountId: string, now: Date) {
  const c = await db.connect();
  try {
    await c.query("set search_path = ew, public");
    const a = (await c.query("select id, kind, display_name, referral_code, guest_code, created_at from accounts where id = $1", [accountId])).rows[0];
    const chars = (await c.query("select id, name, class_id, level, power, activity from characters where account_id = $1 order by created_at", [accountId])).rows;
    const wallet = await balances(c, accountId);
    const attended = (await c.query("select 1 from attendance where account_id = $1 and day = $2", [accountId, kstDay(now)])).rowCount === 1;
    const settings = await loadSettings(c);
    const gpToday = await gpEarnedToday(c, accountId, now);
    return {
      account: { id: a.id, kind: a.kind, name: a.display_name, referralCode: a.referral_code, guestCode: a.guest_code },
      characters: chars.map((x) => ({ id: x.id, name: x.name, classId: x.class_id, level: x.level, power: x.power, activity: x.activity })),
      wallet, attendedToday: attended, gpToday, gpDailyCap: settings.gp_daily_cap,
    };
  } finally {
    c.release();
  }
}

// ───────── 캐릭터 생성 ─────────
export async function createCharacter(db: Db, accountId: string, nameRaw: unknown, classRaw: unknown, now: Date) {
  const name = cleanName(nameRaw, 12);
  if (!name) throw new GameError("bad_name");
  if (typeof classRaw !== "string" || !(classRaw in CLASSES)) throw new GameError("bad_class");
  const classId = classRaw as ClassId;
  return tx(db, async (c) => {
    // 같은 계정의 동시 생성을 줄 세운다
    await c.query("select id from accounts where id = $1 for update", [accountId]);
    const n = Number((await c.query("select count(*) n from characters where account_id = $1", [accountId])).rows[0].n);
    if (n >= MAX_CHARACTERS_PER_ACCOUNT) throw new GameError("character_limit", 409);
    if ((await c.query("select 1 from characters where lower(name) = lower($1)", [name])).rowCount) throw new GameError("name_taken", 409);
    const stats = { ...BASE_STATS };
    const d = derive(classId, 1, stats, sumGear([]));
    const r = await c.query(
      "insert into characters(account_id, name, class_id, stats, gold, power, last_settled_at) values ($1, $2, $3, $4, 100, $5, $6) returning id",
      [accountId, name, classId, stats, d.power, now],
    );
    const id = r.rows[0].id as string;
    // 시작 장비 (견습 무기) + 물약 5개
    const rng = createRng(`start:${id}`);
    const g = rollGear(rng, `t1_${classId}_weapon`, "common");
    await c.query("insert into character_items(character_id, item_id, rarity, stats, equipped_slot, source) values ($1, $2, $3, $4, 'weapon', 'starter')", [id, g.itemId, g.rarity, g.stats]);
    await addMaterial(c, id, "potion_small", 5);
    await refreshPower(c, id);
    return { id };
  });
}

// ───────── 방치 정산 ─────────
export interface ClaimSummary {
  seq: number; activity: Activity; elapsedSec: number; usedSec: number; cappedSec: number;
  kills: number; deaths: number; exp: number; gold: number; items: Record<string, number>; gear: { uid: string; itemId: string; rarity: Rarity }[];
  potionsUsed: Potions; gathers: number; skill: LifeSkill | null; skillXp: number; levelsGained: number; level: number;
  achievements: { level: number; gp: number }[]; soldOverflowGold: number;
  guildBonusExp: number; guildBonusGold: number; guildExp: number; bossDamage: number; bossKilled: boolean;
  petBonusExp: number; petBonusGold: number;
}

/** 지금까지의 방치 활동을 정산 (캐릭터 행을 잠근 트랜잭션 안에서만 부른다) */
export async function settleLocked(c: Tx, ch: CharRow, now: Date, settings: Settings): Promise<ClaimSummary | null> {
  if (!ch.activity) return null;
  if (now.getTime() - ch.last_settled_at.getTime() < MIN_CLAIM_MS) return null;
  if (ch.activity.type === "boss") return settleBossLocked(c, ch, now, settings);
  const items = await itemsOf(c, ch.id);
  const skills = await skillsOf(c, ch.id);
  const mats = await materialsOf(c, ch.id);
  const pet = await activePetOf(c, ch.id);
  const seq = ch.settle_seq + 1;
  const node = ch.activity.type === "gather" ? NODES[ch.activity.nodeId] : null;
  const s: Settlement = settle({
    characterId: ch.id, seq, activity: ch.activity, lastSettledAt: ch.last_settled_at.getTime(), now: now.getTime(), capHours: settings.offline_cap_hours,
    derived: derivedOf(ch, items, pet), potions: { potion_small: mats.potion_small ?? 0, potion_large: mats.potion_large ?? 0 }, skillLevel: node ? skills[node.skill].level : 1,
  });
  if (s.seconds === 0 && s.cappedSec === 0) return null; // 아직 한 번도 끝나지 않음
  const from = ch.last_settled_at;
  const to = new Date(s.newLastSettledAt);

  // 길드 보너스 (길드 행 잠금: 캐릭터 → 길드 순서)
  const guild = await lockMyGuild(c, ch.id);
  const bonus = guild ? guildBonus(guild.level) : 0;
  const guildBonusExp = Math.floor(s.exp * bonus);
  const guildBonusGold = Math.floor(s.gold * bonus);
  const guildExp = guild ? await addGuildExp(c, guild, ch.id, s.kills + s.gathers) : 0;
  // 경험치 · 골드 펫 보너스 (사냥 · 채집 기본 획득량 기준)
  const petKind = pet ? PET_MAP[pet.species]?.bonus : null;
  const petBonusExp = pet && petKind === "exp" ? Math.floor(s.exp * petBonusValue("exp", pet.level)) : 0;
  const petBonusGold = pet && petKind === "gold" ? Math.floor(s.gold * petBonusValue("gold", pet.level)) : 0;
  // 성장
  const lv = applyExp(ch.level, Number(ch.exp), s.exp + guildBonusExp + petBonusExp);
  // 장비: 가방 한도를 넘으면 자동 판매
  const room = Math.max(0, INVENTORY_LIMIT - (await bagCount(c, ch.id)));
  const keep = s.gear.slice(0, room);
  const sold = s.gear.slice(room).reduce((sum, g) => sum + gearSellPrice(g.itemId, g.rarity), 0) + s.gearOverflowGold;
  const gearOut: ClaimSummary["gear"] = [];
  for (const g of keep) {
    const r = await c.query("insert into character_items(character_id, item_id, rarity, stats, source) values ($1, $2, $3, $4, 'drop') returning id", [ch.id, g.itemId, g.rarity, g.stats]);
    gearOut.push({ uid: r.rows[0].id, itemId: g.itemId, rarity: g.rarity });
  }
  for (const [item, qty] of Object.entries(s.items)) await addMaterial(c, ch.id, item, qty);
  if (s.potionsUsed.potion_small) await useMaterial(c, ch.id, "potion_small", s.potionsUsed.potion_small);
  if (s.potionsUsed.potion_large) await useMaterial(c, ch.id, "potion_large", s.potionsUsed.potion_large);
  if (s.skill && s.skillXp) {
    const cur = skills[s.skill];
    const nx = applySkillExp(cur.level, cur.xp, s.skillXp);
    await c.query(
      `insert into character_skills(character_id, skill, level, xp) values ($1, $2, $3, $4)
       on conflict (character_id, skill) do update set level = $3, xp = $4`,
      [ch.id, s.skill, nx.level, nx.xp],
    );
  }
  await c.query(
    "update characters set level = $2, exp = $3, kills = kills + $4, deaths = deaths + $5, last_settled_at = $6, settle_seq = $7, updated_at = now() where id = $1",
    [ch.id, lv.level, lv.exp, s.kills, s.deaths, to, seq],
  );
  ch.level = lv.level;
  await addGold(c, ch, s.gold + guildBonusGold + petBonusGold + sold, "settle", { seq });
  await c.query(
    `insert into offline_rewards(character_id, seq, activity, settled_from, settled_to, elapsed_sec, capped_sec, used_sec, result)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ch.id, seq, ch.activity, from, to, s.elapsedSec, s.cappedSec, s.seconds, { kills: s.kills, deaths: s.deaths, exp: s.exp, gold: s.gold, items: s.items, gear: gearOut.length, sold, potionsUsed: s.potionsUsed, gathers: s.gathers, skillXp: s.skillXp, guildBonusExp, guildBonusGold, guildExp, petBonusExp, petBonusGold }],
  );
  await bumpQuest(c, ch.id, "kills", s.kills, now);
  await bumpQuest(c, ch.id, "gathers", s.gathers, now);
  const achievements = lv.levelsGained ? await checkLevelAchievements(c, ch, now, settings) : [];
  if (lv.levelsGained || gearOut.length) await refreshPower(c, ch.id);
  ch.settle_seq = seq;
  ch.last_settled_at = to;
  return {
    seq, activity: ch.activity, elapsedSec: s.elapsedSec, usedSec: s.seconds, cappedSec: s.cappedSec, kills: s.kills, deaths: s.deaths, exp: s.exp + guildBonusExp + petBonusExp, gold: s.gold + guildBonusGold + petBonusGold,
    items: s.items, gear: gearOut, potionsUsed: s.potionsUsed, gathers: s.gathers, skill: s.skill, skillXp: s.skillXp, levelsGained: lv.levelsGained, level: lv.level,
    achievements, soldOverflowGold: sold, guildBonusExp, guildBonusGold, guildExp, bossDamage: 0, bossKilled: false, petBonusExp, petBonusGold,
  };
}

/**
 * 월드 보스 정산: 보스가 등장한 뒤(그리고 지난 정산 뒤)의 시간만큼만 피해. 상한 시간 적용.
 * 결과(경험치 · 골드 · 아이템)는 처치 때 기여도로 따로 받는다 (claimBossRewards).
 */
async function settleBossLocked(c: Tx, ch: CharRow, now: Date, settings: Settings): Promise<ClaimSummary | null> {
  const { boss } = await ensureBoss(c, now, settings);
  if (!boss) return null;
  const from = ch.last_settled_at;
  const start = Math.max(from.getTime(), boss.spawned_at.getTime());
  const capMs = settings.offline_cap_hours * 3600_000;
  const windowMs = Math.max(0, Math.min(now.getTime() - start, capMs));
  if (windowMs < MIN_CLAIM_MS) return null;
  const def = WORLD_BOSS_MAP[boss.boss_id];
  const items = await itemsOf(c, ch.id);
  const dmg = bossDamage(derivedOf(ch, items, await activePetOf(c, ch.id)), def.def, windowMs / 1000);
  const r = await applyBossDamage(c, boss, ch.id, dmg, now);
  const guild = await lockMyGuild(c, ch.id);
  const guildExp = guild ? await addGuildExp(c, guild, ch.id, r.applied / 500) : 0;
  const seq = ch.settle_seq + 1;
  const elapsedSec = (now.getTime() - from.getTime()) / 1000;
  await c.query("update characters set last_settled_at = $2, settle_seq = $3, updated_at = now() where id = $1", [ch.id, now, seq]);
  await c.query(
    `insert into offline_rewards(character_id, seq, activity, settled_from, settled_to, elapsed_sec, capped_sec, used_sec, result)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [ch.id, seq, ch.activity, from, now, elapsedSec, Math.max(0, elapsedSec - windowMs / 1000), windowMs / 1000,
      { bossInstance: Number(boss.id), bossId: boss.boss_id, damage: dmg, applied: r.applied, killed: r.killed, guildExp }],
  );
  ch.settle_seq = seq;
  ch.last_settled_at = now;
  return {
    seq, activity: ch.activity!, elapsedSec, usedSec: windowMs / 1000, cappedSec: Math.max(0, elapsedSec - windowMs / 1000), kills: 0, deaths: 0, exp: 0, gold: 0,
    items: {}, gear: [], potionsUsed: { potion_small: 0, potion_large: 0 }, gathers: 0, skill: null, skillXp: 0, levelsGained: 0, level: ch.level,
    achievements: [], soldOverflowGold: 0, guildBonusExp: 0, guildBonusGold: 0, guildExp, bossDamage: r.applied, bossKilled: r.killed, petBonusExp: 0, petBonusGold: 0,
  };
}

export async function claim(db: Db, accountId: string, charId: string, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const summary = await settleLocked(c, ch, now, settings);
    return { summary, character: await characterView(c, accountId, charId, now, settings) };
  });
}

/** 활동 바꾸기 (먼저 지금까지를 정산) */
export async function setActivity(db: Db, accountId: string, charId: string, raw: unknown, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    let activity: Activity | null = null;
    if (raw !== null) {
      const v = validateActivity(raw, ch.level, await skillsOf(c, ch.id));
      if (!v.ok) throw new GameError(v.error);
      activity = v.activity;
    }
    const summary = await settleLocked(c, ch, now, settings);
    // 새 활동은 지금부터 (남은 자투리 시간은 버린다 — 활동을 바꿔 얻는 이득이 없게)
    await c.query("update characters set activity = $2, last_settled_at = $3, updated_at = now() where id = $1", [ch.id, activity, now]);
    return { summary, character: await characterView(c, accountId, charId, now, settings) };
  });
}

// ───────── 능력치 · 장비 ─────────
export async function allocateStats(db: Db, accountId: string, charId: string, alloc: unknown, clock: Clock) {
  const a = (alloc && typeof alloc === "object" ? alloc : {}) as Record<string, unknown>;
  const add: Record<StatKey, number> = { str: 0, dex: 0, int: 0, vit: 0 };
  for (const k of STAT_KEYS) {
    const v = a[k] ?? 0;
    if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 500) throw new GameError("bad_stats");
    add[k] = v as number;
  }
  const total = STAT_KEYS.reduce((s, k) => s + add[k], 0);
  if (total === 0) throw new GameError("bad_stats");
  return tx(db, async (c) => {
    const now = clock();
    const ch = await lockCharacter(c, accountId, charId);
    const spent = STAT_KEYS.reduce((s, k) => s + ch.stats[k] - BASE_STATS[k], 0);
    if (spent + total > totalStatPoints(ch.level)) throw new GameError("not_enough_points", 409);
    const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, ch.stats[k] + add[k]]));
    await c.query("update characters set stats = $2, updated_at = now() where id = $1", [ch.id, stats]);
    await refreshPower(c, ch.id);
    return { character: await characterView(c, accountId, charId, now, await loadSettings(c)) };
  });
}

export async function equip(db: Db, accountId: string, charId: string, itemUid: unknown, clock: Clock) {
  if (typeof itemUid !== "string" || !/^[0-9a-f-]{36}$/.test(itemUid)) throw new GameError("item_not_found", 404);
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    await settleLocked(c, ch, now, settings); // 장비가 바뀌기 전까지의 전투는 옛 장비로 계산
    const r = await c.query("select * from character_items where id = $1 and character_id = $2", [itemUid, ch.id]);
    if (!r.rowCount) throw new GameError("item_not_found", 404);
    const def = ITEMS[r.rows[0].item_id] as EquipDef;
    if (!def || def.kind !== "equipment") throw new GameError("not_equipment");
    if (def.classOnly && def.classOnly !== ch.class_id) throw new GameError("wrong_class");
    if (ch.level < def.reqLevel) throw new GameError("level_too_low");
    await c.query("update character_items set equipped_slot = null where character_id = $1 and equipped_slot = $2", [ch.id, def.slot]);
    await c.query("update character_items set equipped_slot = $2 where id = $1", [itemUid, def.slot]);
    await refreshPower(c, ch.id);
    return { character: await characterView(c, accountId, charId, now, settings) };
  });
}

export async function unequip(db: Db, accountId: string, charId: string, slot: unknown, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    await settleLocked(c, ch, now, settings);
    if (await bagCount(c, ch.id) >= INVENTORY_LIMIT) throw new GameError("bag_full", 409);
    await c.query("update character_items set equipped_slot = null where character_id = $1 and equipped_slot = $2", [ch.id, String(slot)]);
    await refreshPower(c, ch.id);
    return { character: await characterView(c, accountId, charId, now, settings) };
  });
}

export async function setLock(db: Db, accountId: string, charId: string, itemUid: unknown, locked: unknown, clock: Clock) {
  if (typeof itemUid !== "string" || !/^[0-9a-f-]{36}$/.test(itemUid)) throw new GameError("item_not_found", 404);
  return tx(db, async (c) => {
    const ch = await lockCharacter(c, accountId, charId);
    const r = await c.query("update character_items set locked = $3 where id = $1 and character_id = $2", [itemUid, ch.id, !!locked]);
    if (!r.rowCount) throw new GameError("item_not_found", 404);
    return { character: await characterView(c, accountId, charId, clock(), await loadSettings(c)) };
  });
}

// ───────── 판매 · 제작 · 상점 ─────────
export async function sell(db: Db, accountId: string, charId: string, body: { itemUids?: unknown; materials?: unknown }, clock: Clock) {
  const uids = Array.isArray(body.itemUids) ? body.itemUids : [];
  const mats = body.materials && typeof body.materials === "object" ? (body.materials as Record<string, unknown>) : {};
  if (uids.length > 200 || Object.keys(mats).length > 100) throw new GameError("too_many");
  return tx(db, async (c) => {
    const now = clock();
    const ch = await lockCharacter(c, accountId, charId);
    let gold = 0;
    for (const uid of uids) {
      if (typeof uid !== "string" || !/^[0-9a-f-]{36}$/.test(uid)) throw new GameError("item_not_found", 404);
      const r = await c.query("delete from character_items where id = $1 and character_id = $2 and equipped_slot is null and not locked returning item_id, rarity", [uid, ch.id]);
      if (!r.rowCount) throw new GameError("item_not_sellable", 409);
      gold += gearSellPrice(r.rows[0].item_id, r.rows[0].rarity);
    }
    for (const [id, qty] of Object.entries(mats)) {
      if (!ITEMS[id] || ITEMS[id].kind === "equipment" || !Number.isInteger(qty) || (qty as number) <= 0) throw new GameError("bad_material");
      await useMaterial(c, ch.id, id, qty as number);
      gold += ITEMS[id].sell * (qty as number);
    }
    await addGold(c, ch, gold, "sell", { items: uids.length, materials: mats });
    return { gold, character: await characterView(c, accountId, charId, now, await loadSettings(c)) };
  });
}

export async function craft(db: Db, accountId: string, charId: string, recipeId: unknown, timesRaw: unknown, clock: Clock) {
  const recipe = typeof recipeId === "string" ? RECIPES[recipeId] : undefined;
  if (!recipe) throw new GameError("bad_recipe");
  const times = timesRaw === undefined ? 1 : timesRaw;
  if (!Number.isInteger(times) || (times as number) < 1 || (times as number) > 50) throw new GameError("bad_times");
  const n = times as number;
  return tx(db, async (c) => {
    const now = clock();
    const ch = await lockCharacter(c, accountId, charId);
    const skills = await skillsOf(c, ch.id);
    const sk = skills[recipe.skill];
    if (sk.level < recipe.reqLevel) throw new GameError("skill_too_low");
    for (const [item, qty] of Object.entries(recipe.inputs)) await useMaterial(c, ch.id, item, qty * n);
    if (recipe.gold) await addGold(c, ch, -recipe.gold * n, "craft", { recipe: recipe.id, times: n });
    const out = ITEMS[recipe.output];
    const made: { uid: string; itemId: string; rarity: Rarity }[] = [];
    if (out.kind === "equipment") {
      if ((await bagCount(c, ch.id)) + n > INVENTORY_LIMIT) throw new GameError("bag_full", 409);
      const rng = createRng(`craft:${ch.id}:${now.getTime()}:${Math.random()}`);
      const luck = Math.min(0.5, Math.max(0, sk.level - recipe.reqLevel) * 0.02);
      for (let i = 0; i < n; i++) {
        const g = rollGear(rng, out.id, rollRarity(rng, luck));
        const r = await c.query("insert into character_items(character_id, item_id, rarity, stats, source) values ($1, $2, $3, $4, 'craft') returning id", [ch.id, g.itemId, g.rarity, g.stats]);
        made.push({ uid: r.rows[0].id, itemId: g.itemId, rarity: g.rarity });
      }
    } else {
      await addMaterial(c, ch.id, out.id, recipe.qty * n);
    }
    const nx = applySkillExp(sk.level, sk.xp, recipe.xp * n);
    await c.query(
      `insert into character_skills(character_id, skill, level, xp) values ($1, $2, $3, $4)
       on conflict (character_id, skill) do update set level = $3, xp = $4`,
      [ch.id, recipe.skill, nx.level, nx.xp],
    );
    await bumpQuest(c, ch.id, "crafts", n, now);
    return { made, qty: out.kind === "equipment" ? n : recipe.qty * n, character: await characterView(c, accountId, charId, now, await loadSettings(c)) };
  });
}

export async function buy(db: Db, accountId: string, charId: string, shopId: unknown, qtyRaw: unknown, requestId: unknown, clock: Clock) {
  const item = SHOP.find((s) => s.id === shopId);
  if (!item) throw new GameError("bad_shop_item");
  const qty = qtyRaw === undefined ? 1 : qtyRaw;
  if (!Number.isInteger(qty) || (qty as number) < 1 || (qty as number) > 99) throw new GameError("bad_qty");
  if (typeof requestId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(requestId)) throw new GameError("bad_request_id");
  const n = qty as number;
  return tx(db, async (c) => {
    const now = clock();
    const ch = await lockCharacter(c, accountId, charId);
    if (item.currency === "GP") {
      const r = await post(c, { accountId, currency: "GP", amount: -item.price * n, reason: "shop", idempotencyKey: `shop:${accountId}:${requestId}`, refType: "shop", refId: `${item.id}x${n}`, actor: `account:${accountId}`, at: now });
      if (r.duplicate) return { duplicate: true, character: await characterView(c, accountId, charId, now, await loadSettings(c)) };
    } else {
      await addGold(c, ch, -item.price * n, "shop", { shop: item.id, qty: n });
    }
    await addMaterial(c, ch.id, item.item, item.qty * n);
    return { duplicate: false, character: await characterView(c, accountId, charId, now, await loadSettings(c)) };
  });
}

// ───────── 장비 강화 ─────────
/** roll: 0 이상 1 미만 난수 (테스트에서만 바꿔 끼움). 실패해도 장비는 사라지거나 내려가지 않는다 */
export async function enhance(db: Db, accountId: string, charId: string, itemUid: unknown, clock: Clock, roll: () => number = () => randomInt(1_000_000) / 1_000_000) {
  if (typeof itemUid !== "string" || !/^[0-9a-f-]{36}$/.test(itemUid)) throw new GameError("item_not_found", 404);
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const it = (await c.query("select * from character_items where id = $1 and character_id = $2 for update", [itemUid, ch.id])).rows[0];
    if (!it) throw new GameError("item_not_found", 404);
    const def = ITEMS[it.item_id] as EquipDef;
    if (!def || def.kind !== "equipment") throw new GameError("not_equipment");
    if (it.enhance >= MAX_ENHANCE) throw new GameError("max_enhance", 409);
    // 착용 중인 장비가 강해지기 전까지의 전투는 이전 능력치로 정산
    if (it.equipped_slot) await settleLocked(c, ch, now, settings);
    const cost = enhanceCost(def.tier, it.enhance);
    const rate = enhanceRate(it.enhance, it.enhance_fails);
    await addGold(c, ch, -cost.gold, "enhance", { item: it.id, from: it.enhance });
    await useMaterial(c, ch.id, cost.bar, cost.bars);
    if (cost.cores) await useMaterial(c, ch.id, "boss_core", cost.cores);
    const success = roll() < rate;
    const level = success ? it.enhance + 1 : it.enhance;
    await c.query("update character_items set enhance = $2, enhance_fails = $3 where id = $1", [it.id, level, success ? 0 : it.enhance_fails + 1]);
    await c.query(
      "insert into enhance_logs(character_id, item_uid, item_id, from_level, success, rate, cost, created_at) values ($1,$2,$3,$4,$5,$6,$7,$8)",
      [ch.id, it.id, it.item_id, it.enhance, success, rate, cost, now],
    );
    if (it.equipped_slot) await refreshPower(c, ch.id);
    return { success, level, rate, character: await characterView(c, accountId, charId, now, settings) };
  });
}

// ───────── 월드 보스 보상 받기 ─────────
export async function claimBossRewards(db: Db, accountId: string, charId: string, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const rows = (await c.query(
      `select r.*, b.boss_id from boss_rewards r join world_bosses b on b.id = r.boss_instance
       where r.character_id = $1 and r.claimed_at is null order by r.boss_instance for update of r`,
      [ch.id],
    )).rows;
    if (!rows.length) throw new GameError("no_boss_rewards", 409);
    let gold = 0, exp = 0, cores = 0, gp = 0, sold = 0;
    const gear: { uid: string; itemId: string; rarity: Rarity }[] = [];
    let room = Math.max(0, INVENTORY_LIMIT - (await bagCount(c, ch.id)));
    for (const r of rows) {
      await c.query("update boss_rewards set claimed_at = $3 where boss_instance = $1 and character_id = $2", [r.boss_instance, ch.id, now]);
      gold += Number(r.gold);
      exp += Number(r.exp);
      cores += r.cores;
      const rng = createRng(`boss:${r.boss_instance}:${ch.id}`);
      if (rng.chance(Number(r.gear_chance))) {
        const pool = EQUIPMENT_BY_TIER(WORLD_BOSS_MAP[r.boss_id]?.tier ?? 2).filter((e) => !e.classOnly || e.classOnly === ch.class_id);
        const g = rollGear(rng, pool[rng.int(0, pool.length - 1)].id, rollRarity(rng, r.rank === 1 ? 0.6 : 0.3));
        if (room > 0) {
          const ins = await c.query("insert into character_items(character_id, item_id, rarity, stats, source) values ($1, $2, $3, $4, 'boss') returning id", [ch.id, g.itemId, g.rarity, g.stats]);
          gear.push({ uid: ins.rows[0].id, itemId: g.itemId, rarity: g.rarity });
          room--;
        } else sold += gearSellPrice(g.itemId, g.rarity);
      }
      gp += await grantGameGp(c, accountId, BOSS_GP, "world_boss", `boss:${r.boss_instance}:${ch.id}`, "world_boss", String(r.boss_instance), now, settings);
    }
    const lv = applyExp(ch.level, Number(ch.exp), exp);
    await c.query("update characters set level = $2, exp = $3, updated_at = now() where id = $1", [ch.id, lv.level, lv.exp]);
    ch.level = lv.level;
    await addGold(c, ch, gold + sold, "world_boss", { rewards: rows.length });
    await addMaterial(c, ch.id, "boss_core", cores);
    const achievements = lv.levelsGained ? await checkLevelAchievements(c, ch, now, settings) : [];
    await refreshPower(c, ch.id);
    return { rewards: rows.length, gold: gold + sold, exp, cores, gp, gear, levelsGained: lv.levelsGained, achievements, character: await characterView(c, accountId, charId, now, settings) };
  });
}

// ───────── 퀘스트 · 출석 ─────────
export async function claimQuest(db: Db, accountId: string, charId: string, questId: unknown, clock: Clock) {
  const q = DAILY_QUESTS.find((x) => x.id === questId);
  if (!q) throw new GameError("bad_quest");
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const ch = await lockCharacter(c, accountId, charId);
    const day = kstDay(now);
    const r = await c.query(
      "update quest_progress set claimed_at = $4 where character_id = $1 and quest_id = $2 and period = $3 and claimed_at is null and progress >= $5 returning 1",
      [ch.id, q.id, day, now, q.target],
    );
    if (!r.rowCount) throw new GameError("quest_not_ready", 409);
    await addGold(c, ch, q.gold, "quest", { quest: q.id });
    const gp = await grantGameGp(c, accountId, q.gp, "quest", `quest:${ch.id}:${q.id}:${day}`, "quest", `${q.id}:${day}`, now, settings);
    return { gp, gold: q.gold, character: await characterView(c, accountId, charId, now, settings) };
  });
}

export async function attend(db: Db, accountId: string, clock: Clock) {
  return tx(db, async (c) => {
    const now = clock();
    const settings = await loadSettings(c);
    const day = kstDay(now);
    const ins = await c.query("insert into attendance(account_id, day) values ($1, $2) on conflict do nothing", [accountId, day]);
    if (!ins.rowCount) throw new GameError("already_attended", 409);
    const gp = await grantGameGp(c, accountId, ATTENDANCE_GP, "attendance", `attend:${accountId}:${day}`, "attendance", day, now, settings);
    return { gp, day };
  });
}

// ───────── 랭킹 ─────────
export async function rankings(db: Db) {
  const level = (await db.query("select name, class_id, level, power from characters c join accounts a on a.id = c.account_id where a.status = 'active' order by level desc, exp desc, created_at limit 50")).rows;
  const power = (await db.query("select name, class_id, level, power from characters c join accounts a on a.id = c.account_id where a.status = 'active' order by power desc, created_at limit 50")).rows;
  const map = (r: { name: string; class_id: string; level: number; power: number }) => ({ name: r.name, classId: r.class_id, level: r.level, power: r.power });
  return { level: level.map(map), power: power.map(map) };
}
