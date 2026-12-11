/**
 * 캐릭터 공통 처리 (잠금 · 재료 · 골드 · 장비 · 퀘스트 진행 · GP 지급).
 * game.ts · guild.ts · boss.ts 가 함께 쓴다.
 */
import type { Tx } from "./db";
import { GameError } from "./db";
import { gpEarnedToday, kstDay, post } from "./ledger";
import type { Settings } from "./settings";
import { ClassId, DAILY_QUESTS, GearStats, LEVEL_ACHIEVEMENTS, LIFE_SKILLS, LifeSkill, QuestMetric, Rarity, StatKey } from "../shared/data";
import { Activity, Derived, applyCombatSkills, applyPet, derive, enhancedStats, sumGear } from "../shared/engine";

export interface CharRow {
  id: string; account_id: string; name: string; class_id: ClassId; level: number; exp: string; gold: string; stats: Record<StatKey, number>;
  activity: Activity | null; last_settled_at: Date; settle_seq: number; kills: string; deaths: string; power: number; created_at: Date; guild_left_at: Date | null;
  combat_skills: Record<string, number>;
}
export interface PetRow { id: string; species: string; level: number; exp: string; active: boolean; source: string; created_at: Date }
export interface ItemRow { id: string; item_id: string; rarity: Rarity; stats: GearStats; equipped_slot: string | null; locked: boolean; enhance: number; enhance_fails: number; created_at: Date }

// ───────── 불러오기 ─────────
// FOR NO KEY UPDATE: 같은 캐릭터를 바꾸는 다른 트랜잭션과는 배타적이지만, 다른 테이블이 이 캐릭터를
// 외래키로 참조할 때 거는 KEY SHARE 잠금은 막지 않는다 (아레나에서 서로 동시에 도전할 때의 교착 방지).
export async function lockCharacter(c: Tx, accountId: string, charId: string): Promise<CharRow> {
  if (!/^[0-9a-f-]{36}$/.test(charId)) throw new GameError("character_not_found", 404);
  const r = await c.query("select * from characters where id = $1 and account_id = $2 for no key update", [charId, accountId]);
  if (!r.rowCount) throw new GameError("character_not_found", 404);
  return r.rows[0];
}

export async function skillsOf(c: Tx, charId: string): Promise<Record<LifeSkill, { level: number; xp: number }>> {
  const out = Object.fromEntries(LIFE_SKILLS.map((s) => [s.id, { level: 1, xp: 0 }])) as Record<LifeSkill, { level: number; xp: number }>;
  const r = await c.query("select skill, level, xp from character_skills where character_id = $1", [charId]);
  for (const row of r.rows) if (row.skill in out) out[row.skill as LifeSkill] = { level: row.level, xp: Number(row.xp) };
  return out;
}

export async function materialsOf(c: Tx, charId: string): Promise<Record<string, number>> {
  const r = await c.query("select item_id, qty from character_materials where character_id = $1 and qty > 0", [charId]);
  return Object.fromEntries(r.rows.map((x) => [x.item_id, x.qty]));
}

export async function itemsOf(c: Tx, charId: string): Promise<ItemRow[]> {
  return (await c.query("select id, item_id, rarity, stats, equipped_slot, locked, enhance, enhance_fails, created_at from character_items where character_id = $1 order by created_at desc", [charId])).rows;
}

/** 함께하는 펫 (없으면 null) */
export async function activePetOf(c: Tx, charId: string): Promise<PetRow | null> {
  return (await c.query("select * from character_pets where character_id = $1 and active", [charId])).rows[0] ?? null;
}

/** 최종 능력치 = 직업 · 레벨 · 능력치 + 장비(강화 포함) + 전투 스킬 + 함께하는 펫 */
export function derivedOf(ch: CharRow, items: ItemRow[], pet: PetRow | null): Derived {
  const base = derive(ch.class_id, ch.level, ch.stats, sumGear(items.filter((i) => i.equipped_slot).map((i) => enhancedStats(i.stats, i.enhance))));
  return applyPet(applyCombatSkills(base, ch.class_id, ch.combat_skills), pet);
}

export async function addMaterial(c: Tx, charId: string, itemId: string, qty: number) {
  if (qty === 0) return;
  const r = await c.query(
    `insert into character_materials(character_id, item_id, qty) values ($1, $2, greatest($3, 0))
     on conflict (character_id, item_id) do update set qty = character_materials.qty + $3 returning qty`,
    [charId, itemId, qty],
  );
  if (r.rows[0].qty < 0 || (qty < 0 && r.rowCount === 0)) throw new GameError("not_enough_materials", 409);
}

/** 재료를 쓴다 (모자라면 오류 → 트랜잭션 전체가 되돌려진다) */
export async function useMaterial(c: Tx, charId: string, itemId: string, qty: number) {
  const r = await c.query("update character_materials set qty = qty - $3 where character_id = $1 and item_id = $2 and qty >= $3", [charId, itemId, qty]);
  if (!r.rowCount) throw new GameError("not_enough_materials", 409);
}

export async function addGold(c: Tx, ch: CharRow, delta: number, kind: string, detail: object = {}) {
  if (delta === 0) return;
  const r = await c.query("update characters set gold = gold + $2, updated_at = now() where id = $1 and gold + $2 >= 0 returning gold", [ch.id, delta]);
  if (!r.rowCount) throw new GameError("not_enough_gold", 409);
  ch.gold = r.rows[0].gold;
  await c.query("insert into game_transactions(character_id, kind, gold_delta, detail) values ($1, $2, $3, $4)", [ch.id, kind, delta, detail]);
}

export async function bagCount(c: Tx, charId: string) {
  return Number((await c.query("select count(*) n from character_items where character_id = $1 and equipped_slot is null", [charId])).rows[0].n);
}

export async function bumpQuest(c: Tx, charId: string, metric: QuestMetric, n: number, now: Date) {
  if (n <= 0) return;
  const day = kstDay(now);
  for (const q of DAILY_QUESTS.filter((x) => x.metric === metric)) {
    await c.query(
      `insert into quest_progress(character_id, quest_id, period, progress) values ($1, $2, $3, least($4::int, $5::int))
       on conflict (character_id, quest_id, period) do update set progress = least(quest_progress.progress + $4::int, $5::int)`,
      [charId, q.id, day, n, q.target],
    );
  }
}

/** 게임 활동 GP (계정당 하루 상한 적용). 실제로 준 GP 를 돌려준다 */
export async function grantGameGp(c: Tx, accountId: string, amount: number, reason: string, key: string, refType: string, refId: string, now: Date, settings: Settings) {
  const left = Math.max(0, settings.gp_daily_cap - (await gpEarnedToday(c, accountId, now)));
  const amt = Math.min(amount, left);
  if (amt <= 0) return 0;
  const r = await post(c, { accountId, currency: "GP", amount: amt, reason, idempotencyKey: key, refType, refId, actor: "system", at: now });
  return r.duplicate ? 0 : amt;
}

export async function checkLevelAchievements(c: Tx, ch: CharRow, now: Date, settings: Settings) {
  const granted: { level: number; gp: number }[] = [];
  for (const a of LEVEL_ACHIEVEMENTS) {
    if (ch.level < a.level) continue;
    const ins = await c.query("insert into achievements(character_id, achievement_id, achieved_at) values ($1, $2, $3) on conflict do nothing", [ch.id, `level_${a.level}`, now]);
    if (!ins.rowCount) continue;
    const gp = await grantGameGp(c, ch.account_id, a.gp, "achievement", `ach:${ch.id}:level_${a.level}`, "achievement", `level_${a.level}`, now, settings);
    granted.push({ level: a.level, gp });
  }
  return granted;
}

export async function refreshPower(c: Tx, charId: string) {
  const ch: CharRow = (await c.query("select * from characters where id = $1", [charId])).rows[0];
  const d = derivedOf(ch, await itemsOf(c, charId), await activePetOf(c, charId));
  await c.query("update characters set power = $2 where id = $1", [charId, d.power]);
  return d;
}

