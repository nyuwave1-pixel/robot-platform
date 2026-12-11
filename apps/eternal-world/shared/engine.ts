/**
 * 게임 규칙 (서버 권한). 전투 · 채집 · 성장 · 방치 정산을 결정론적으로 계산한다.
 * 서버는 이 함수들의 결과만 저장하고, 클라이언트가 보낸 경험치 · 골드 · 아이템 값은 쓰지 않는다.
 */
import {
  BASE_STATS, CLASSES, ClassId, EquipDef, GearStats, ITEMS, LifeSkill, MAX_LEVEL, MONSTERS, MonsterDef, NODES, NodeDef,
  RARITIES, RARITY_MAP, Rarity, STAT_POINTS_PER_LEVEL, StatKey, ZERO_STATS, ZONE_MAP, EQUIPMENT_BY_TIER, expToNext, skillExpToNext,
  BOSS_MIN_LEVEL, ENHANCE_STAT_BONUS, MAX_ENHANCE, DungeonDef, DUNGEON_STAGE_HEAL, DUNGEON_EGG_CHANCE, PET_MAP, dungeonMonster, petBonusValue,
  COMBAT_SKILLS, COMBAT_SKILL_MAP, COMBAT_SKILL_MAX, HEAL_THRESHOLD, combatSkillPoints, combatSkillValue,
  ARENA_DAMAGE, ARENA_TIME_LIMIT, ARENA_DEF_FACTOR, ARENA_CRIT_MULT, ARENA_CLASS_DAMAGE,
} from "./data";
import { Rng, createRng, pickWeighted } from "./rng";

// ───────────────────────── 능력치 ─────────────────────────
export interface CombatSkills {
  strike?: { id: string; mult: number; cd: number };
  heal?: { id: string; pct: number; cd: number };
}
export interface Derived { maxHp: number; atk: number; def: number; crit: number; interval: number; power: number; skills?: CombatSkills }

export function sumGear(list: GearStats[]): GearStats {
  return list.reduce((a, g) => ({ atk: a.atk + g.atk, def: a.def + g.def, hp: a.hp + g.hp, crit: a.crit + g.crit }), { ...ZERO_STATS });
}

/** 강화 단계가 반영된 장비 능력치 */
export function enhancedStats(s: GearStats, enhance: number): GearStats {
  const e = Math.min(MAX_ENHANCE, Math.max(0, Math.floor(enhance || 0)));
  if (!e) return s;
  // 단계당 +8%, 단 낮은 등급 장비도 체감되도록 단계당 최소 +1
  const up = (v: number) => (v ? v + Math.max(e, Math.round(v * e * ENHANCE_STAT_BONUS)) : 0);
  return { atk: up(s.atk), def: up(s.def), hp: up(s.hp), crit: Math.round(s.crit * (1 + e * ENHANCE_STAT_BONUS) * 1000) / 1000 };
}

export function derive(classId: ClassId, level: number, stats: Record<StatKey, number>, gear: GearStats): Derived {
  const c = CLASSES[classId];
  const L = level - 1;
  const main = stats[c.mainStat];
  const maxHp = Math.round(c.base.hp + c.growth.hp * L + stats.vit * 8 + gear.hp);
  const atk = Math.round(c.base.atk + c.growth.atk * L + main * 1 + gear.atk);
  const def = Math.round(c.base.def + c.growth.def * L + stats.vit * 0.3 + gear.def);
  const crit = Math.min(0.6, c.base.crit + stats.dex * 0.002 + gear.crit);
  const interval = c.base.interval;
  return { maxHp, atk, def, crit, interval, power: powerOf(atk, def, maxHp, crit, interval) };
}

/** 전투력: 화면 · 랭킹 표시용 요약 수치 */
export function powerOf(atk: number, def: number, maxHp: number, crit: number, interval: number) {
  return Math.round((atk / interval) * (1 + crit * 0.8) * 4 + maxHp * 0.6 + def * 6);
}

/** 함께하는 펫의 능력치 보너스 (경험치 · 골드 펫은 능력치를 바꾸지 않는다) */
export function applyPet(d: Derived, pet: { species: string; level: number } | null): Derived {
  const def = pet ? PET_MAP[pet.species] : null;
  if (!def || def.bonus === "exp" || def.bonus === "gold") return d;
  const v = petBonusValue(def.bonus, pet!.level);
  const out = { ...d };
  if (def.bonus === "atk") out.atk = Math.round(d.atk * (1 + v));
  if (def.bonus === "def") out.def = Math.round(d.def * (1 + v));
  if (def.bonus === "hp") out.maxHp = Math.round(d.maxHp * (1 + v));
  if (def.bonus === "crit") out.crit = Math.min(0.6, Math.round((d.crit + v) * 10000) / 10000);
  out.power = powerOfDerived(out);
  return out;
}

// ───────────────────────── 전투 스킬 ─────────────────────────
/** 강타류 스킬이 평균 초당 피해를 몇 배로 올리는지 (cd 초마다 공격 1회가 mult 배) */
export function strikeFactor(d: Derived) {
  const s = d.skills?.strike;
  return s ? 1 + (s.mult - 1) * Math.min(1, d.interval / s.cd) : 1;
}
/** 전투력: 기본 식 + 강타(공격 항) · 회복(체력 항) 보정. 스킬이 없으면 powerOf 와 같다 */
export function powerOfDerived(d: Derived) {
  if (!d.skills?.strike && !d.skills?.heal) return powerOf(d.atk, d.def, d.maxHp, d.crit, d.interval);
  const hf = d.skills?.heal ? 1 + d.skills.heal.pct * 0.5 : 1;
  return Math.round((d.atk / d.interval) * (1 + d.crit * 0.8) * 4 * strikeFactor(d) + d.maxHp * 0.6 * hf + d.def * 6);
}
/** 배운 전투 스킬(직업이 다르거나 0레벨인 것은 무시)을 능력치에 반영 */
export function applyCombatSkills(d: Derived, classId: ClassId, levels: Record<string, number> | null | undefined): Derived {
  const out: Derived = { ...d };
  const skills: CombatSkills = {};
  for (const [id, lv] of Object.entries(levels ?? {})) {
    const def = COMBAT_SKILL_MAP[id];
    if (!def || def.classId !== classId || !(lv >= 1)) continue;
    const v = combatSkillValue(def, lv);
    if (def.kind === "strike") skills.strike = { id, mult: v, cd: def.cooldown! };
    else if (def.kind === "heal") skills.heal = { id, pct: v, cd: def.cooldown! };
    else if (def.kind === "atk") out.atk = Math.round(out.atk * (1 + v));
    else if (def.kind === "def") out.def = Math.round(out.def * (1 + v));
    else if (def.kind === "hp") out.maxHp = Math.round(out.maxHp * (1 + v));
    else if (def.kind === "crit") out.crit = Math.min(0.6, Math.round((out.crit + v) * 10000) / 10000);
    else if (def.kind === "speed") out.interval = Math.round(out.interval * (1 - v) * 1000) / 1000;
  }
  if (skills.strike || skills.heal) out.skills = skills;
  out.power = powerOfDerived(out);
  return out;
}
/** 스킬 1레벨 올리기가 가능한지 (가능하면 null, 아니면 오류 코드) */
export function canLearnSkill(classId: ClassId, charLevel: number, levels: Record<string, number>, skillId: unknown): string | null {
  const def = typeof skillId === "string" ? COMBAT_SKILL_MAP[skillId] : undefined;
  if (!def || def.classId !== classId) return "bad_skill";
  if (charLevel < def.reqLevel) return "level_too_low";
  if ((levels[def.id] ?? 0) >= COMBAT_SKILL_MAX) return "skill_max_level";
  const used = COMBAT_SKILLS.filter((s) => s.classId === classId).reduce((n, s) => n + (levels[s.id] ?? 0), 0);
  if (used >= combatSkillPoints(charLevel)) return "no_skill_points";
  return null;
}

export function defaultStats(): Record<StatKey, number> {
  return { ...BASE_STATS };
}

/** 레벨에 비해 쓸 수 있는 능력치 포인트 총합 */
export function totalStatPoints(level: number) {
  return (level - 1) * STAT_POINTS_PER_LEVEL;
}

// ───────────────────────── 성장 ─────────────────────────
export function applyExp(level: number, exp: number, gain: number): { level: number; exp: number; levelsGained: number } {
  let l = level;
  let e = exp + Math.max(0, Math.floor(gain));
  let gained = 0;
  while (l < MAX_LEVEL && e >= expToNext(l)) {
    e -= expToNext(l);
    l++;
    gained++;
  }
  if (l >= MAX_LEVEL) e = 0;
  return { level: l, exp: e, levelsGained: gained };
}

export function applySkillExp(level: number, xp: number, gain: number): { level: number; xp: number } {
  let l = level;
  let x = xp + Math.max(0, Math.floor(gain));
  while (l < 99 && x >= skillExpToNext(l)) {
    x -= skillExpToNext(l);
    l++;
  }
  return { level: l, xp: x };
}

// ───────────────────────── 장비 생성 ─────────────────────────
export interface RolledGear { itemId: string; rarity: Rarity; stats: GearStats }

export function rollRarity(rng: Rng, luck = 0): Rarity {
  // luck: 0~1, 등급이 높은 쪽 가중치를 조금 올린다 (제작 숙련도 등)
  const rows = RARITIES.map((r, i) => ({ ...r, weight: r.weight * (i === 0 ? 1 - luck * 0.5 : 1 + luck) }));
  return pickWeighted(rng, rows).id;
}

export function rollGear(rng: Rng, itemId: string, rarity: Rarity): RolledGear {
  const def = ITEMS[itemId] as EquipDef;
  const m = RARITY_MAP[rarity].mult;
  // 등급 배수 × 개체 편차(±8%)
  const v = () => m * (0.92 + rng.next() * 0.16);
  const s = def.stats;
  return {
    itemId, rarity,
    stats: {
      atk: s.atk ? Math.max(1, Math.round(s.atk * v())) : 0,
      def: s.def ? Math.max(1, Math.round(s.def * v())) : 0,
      hp: s.hp ? Math.max(1, Math.round(s.hp * v())) : 0,
      crit: s.crit ? Math.round(s.crit * v() * 1000) / 1000 : 0,
    },
  };
}

export function gearSellPrice(itemId: string, rarity: Rarity) {
  const def = ITEMS[itemId];
  return Math.round(def.sell * RARITY_MAP[rarity].mult);
}

// ───────────────────────── 전투 ─────────────────────────
export const REST_SEC = 3; // 전투 사이 이동 · 휴식 (체력 회복)
export const RESPAWN_SEC = 30; // 쓰러진 뒤 부활 대기
export const FIGHT_LIMIT_SEC = 120; // 이 시간 안에 못 잡으면 후퇴

export interface Potions { potion_small: number; potion_large: number }

export interface FightResult { win: boolean; seconds: number; potionsUsed: Potions; hpLeft: number }

export function damage(rng: Rng, atk: number, def: number, crit: number): number {
  const base = Math.max(1, atk * (0.9 + rng.next() * 0.2) - def * 0.5);
  return Math.round(rng.chance(crit) ? base * 1.8 : base);
}

/** 1:1 전투 한 번 (이벤트 시간순 진행) */
export function fight(rng: Rng, p: Derived, m: MonsterDef, potions: Potions, startHp = p.maxHp): FightResult {
  let php = Math.min(p.maxHp, startHp);
  let mhp = m.hp;
  let tp = p.interval * 0.5; // 선제 공격
  let tm = m.interval;
  const used: Potions = { potion_small: 0, potion_large: 0 };
  // 전투 스킬 (자동 발동). 스킬이 없으면 난수 소비 순서까지 예전과 같다
  const strike = p.skills?.strike;
  const heal = p.skills?.heal;
  let strikeAt = strike ? strike.cd : Infinity;
  let healAt = 0;
  let t = 0;
  while (t < FIGHT_LIMIT_SEC) {
    if (tp <= tm) {
      t = tp;
      let dmg = damage(rng, p.atk, m.def, p.crit);
      if (strike && t >= strikeAt) {
        dmg = Math.round(dmg * strike.mult);
        strikeAt = t + strike.cd;
      }
      mhp -= dmg;
      if (mhp <= 0) return { win: true, seconds: t, potionsUsed: used, hpLeft: php };
      tp += p.interval;
    } else {
      t = tm;
      php -= damage(rng, m.atk, p.def, 0.05);
      if (php <= 0) return { win: false, seconds: t, potionsUsed: used, hpLeft: 0 };
      // 회복 스킬: 체력 절반 아래, 재사용 대기 끝남
      if (heal && php < p.maxHp * HEAL_THRESHOLD && t >= healAt) {
        php = Math.min(p.maxHp, php + Math.round(p.maxHp * heal.pct));
        healAt = t + heal.cd;
      }
      // 자동 물약: 체력 30% 이하
      if (php < p.maxHp * 0.3) {
        const kind: keyof Potions | null = potions.potion_large - used.potion_large > 0 ? "potion_large" : potions.potion_small - used.potion_small > 0 ? "potion_small" : null;
        if (kind) {
          used[kind]++;
          php = Math.min(p.maxHp, php + Math.round(p.maxHp * ((ITEMS[kind] as { heal?: number }).heal ?? 0)));
        }
      }
      tm += m.interval;
    }
  }
  return { win: false, seconds: FIGHT_LIMIT_SEC, potionsUsed: used, hpLeft: php };
}

// ───────────────────────── 방치 활동 ─────────────────────────
export type Activity =
  | { type: "hunt"; zoneId: string; monsterId: string }
  | { type: "gather"; nodeId: string }
  | { type: "boss" };

export interface ActivityResult {
  seconds: number; // 실제로 쓴 시간 (남은 자투리 시간은 다음 정산으로 넘긴다)
  kills: number;
  deaths: number;
  exp: number;
  gold: number;
  items: Record<string, number>; // 재료 · 소비 아이템
  gear: RolledGear[];
  potionsUsed: Potions;
  gathers: number;
  skill: LifeSkill | null;
  skillXp: number;
  gearOverflowGold: number; // 보관 한도를 넘은 장비는 자동 판매
}

export const MAX_GEAR_PER_SETTLE = 30;
export const MAX_ACTIONS_PER_SETTLE = 20000;

function emptyResult(): ActivityResult {
  return { seconds: 0, kills: 0, deaths: 0, exp: 0, gold: 0, items: {}, gear: [], potionsUsed: { potion_small: 0, potion_large: 0 }, gathers: 0, skill: null, skillXp: 0, gearOverflowGold: 0 };
}
const add = (o: Record<string, number>, k: string, n: number) => { o[k] = (o[k] ?? 0) + n; };

export function simulateHunt(rng: Rng, p: Derived, monsterId: string, budgetSec: number, potions: Potions): ActivityResult {
  const m = MONSTERS[monsterId];
  const r = emptyResult();
  let actions = 0;
  while (actions++ < MAX_ACTIONS_PER_SETTLE) {
    const left: Potions = { potion_small: potions.potion_small - r.potionsUsed.potion_small, potion_large: potions.potion_large - r.potionsUsed.potion_large };
    // 다음 전투를 끝까지 치를 시간이 없으면 멈춘다 (자투리 시간은 다음으로)
    const f = fight(rng, p, m, left);
    const cost = f.seconds + (f.win ? REST_SEC : RESPAWN_SEC);
    if (r.seconds + cost > budgetSec) break;
    r.seconds += cost;
    r.potionsUsed.potion_small += f.potionsUsed.potion_small;
    r.potionsUsed.potion_large += f.potionsUsed.potion_large;
    if (!f.win) { r.deaths++; continue; }
    r.kills++;
    r.exp += m.exp;
    r.gold += rng.int(m.gold[0], m.gold[1]);
    for (const d of m.drops) if (rng.chance(d.chance)) add(r.items, d.item, rng.int(d.min, d.max));
    if (rng.chance(m.gearChance)) {
      const pool = EQUIPMENT_BY_TIER(m.gearTier);
      const def = pool[rng.int(0, pool.length - 1)];
      const g = rollGear(rng, def.id, rollRarity(rng));
      if (r.gear.length < MAX_GEAR_PER_SETTLE) r.gear.push(g);
      else r.gearOverflowGold += gearSellPrice(g.itemId, g.rarity);
    }
  }
  return r;
}

export function simulateGather(rng: Rng, node: NodeDef, skillLevel: number, budgetSec: number): ActivityResult {
  const r = emptyResult();
  r.skill = node.skill;
  // 숙련도가 높을수록 조금 빨라지고(최대 30%) 두 개를 얻을 확률이 오른다
  const speed = Math.min(0.3, (skillLevel - node.reqLevel) * 0.01);
  const sec = node.actionSec * (1 - speed);
  const doubleChance = Math.min(0.25, 0.02 + (skillLevel - node.reqLevel) * 0.005);
  const n = Math.min(MAX_ACTIONS_PER_SETTLE, Math.floor(budgetSec / sec));
  for (let i = 0; i < n; i++) add(r.items, node.item, rng.chance(doubleChance) ? 2 : 1);
  r.gathers = n;
  r.skillXp = n * node.xp;
  r.seconds = n * sec;
  return r;
}

// ───────────────────────── 정산 ─────────────────────────
export interface SettleInput {
  characterId: string;
  seq: number; // 정산 순번 (난수 시드 · 중복 방지)
  activity: Activity;
  lastSettledAt: number; // ms, 서버 시각
  now: number; // ms, 서버 시각
  capHours: number;
  derived: Derived;
  potions: Potions;
  skillLevel: number; // 채집 활동이면 해당 생활 스킬 레벨
}

export interface Settlement extends ActivityResult {
  elapsedSec: number; // 지난 정산 이후 흐른 시간
  cappedSec: number; // 최대 보관 시간을 넘어 버려진 시간
  newLastSettledAt: number;
}

export function settle(i: SettleInput): Settlement {
  const elapsedMs = Math.max(0, i.now - i.lastSettledAt);
  const capMs = Math.max(0, i.capHours) * 3600_000;
  const cappedMs = Math.max(0, elapsedMs - capMs);
  const budgetSec = (elapsedMs - cappedMs) / 1000;
  const rng = createRng(`${i.characterId}:${i.seq}`);
  const a = i.activity;
  let r: ActivityResult;
  if (a.type === "hunt") r = simulateHunt(rng, i.derived, a.monsterId, budgetSec, i.potions);
  else if (a.type === "gather") r = simulateGather(rng, NODES[a.nodeId], i.skillLevel, budgetSec);
  else r = emptyResult(); // 월드 보스는 서버에서 따로 계산 (bossDamage)
  // 쓴 시간만큼만 기준 시각을 옮긴다 → 자주 정산해도 손해 · 이득이 없다.
  // (+1e-6: 전투 시간을 더할 때 생기는 부동소수점 오차로 1ms 가 깎이지 않게)
  const newLastSettledAt = i.lastSettledAt + cappedMs + Math.floor(r.seconds * 1000 + 1e-6);
  return { ...r, elapsedSec: elapsedMs / 1000, cappedSec: cappedMs / 1000, newLastSettledAt };
}

// ───────────────────────── 월드 보스 ─────────────────────────
/** 초당 평균 피해 (결정론적: 같은 능력치면 같은 값) */
export function bossDps(p: Derived, bossDef: number) {
  return ((Math.max(1, p.atk - bossDef * 0.5) * (1 + p.crit * 0.8)) / p.interval) * strikeFactor(p);
}
export function bossDamage(p: Derived, bossDef: number, seconds: number) {
  return Math.max(0, Math.floor(bossDps(p, bossDef) * Math.max(0, seconds)));
}
/** 처치 보상 비율: 참여만 해도 20%, 피해 비중 1%당 +5%p, 최대 100% */
export function bossRewardFactor(share: number) {
  return Math.min(1, 0.2 + Math.max(0, share) * 5);
}

// ───────────────────────── 검증 ─────────────────────────
export function zoneUnlocked(zoneId: string, level: number) {
  const z = ZONE_MAP[zoneId];
  return !!z && level >= z.levels[0];
}

export function validateActivity(a: unknown, level: number, skills: Record<LifeSkill, { level: number }>): { ok: true; activity: Activity } | { ok: false; error: string } {
  const o = a as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return { ok: false, error: "bad_activity" };
  if (o.type === "hunt") {
    const zone = ZONE_MAP[String(o.zoneId)];
    if (!zone) return { ok: false, error: "bad_zone" };
    if (!zoneUnlocked(zone.id, level)) return { ok: false, error: "zone_locked" };
    if (!zone.monsters.includes(String(o.monsterId))) return { ok: false, error: "bad_monster" };
    return { ok: true, activity: { type: "hunt", zoneId: zone.id, monsterId: String(o.monsterId) } };
  }
  if (o.type === "gather") {
    const node = NODES[String(o.nodeId)];
    if (!node) return { ok: false, error: "bad_node" };
    if (!ZONES_WITH_NODE(node.id).some((z) => zoneUnlocked(z, level))) return { ok: false, error: "zone_locked" };
    if (skills[node.skill].level < node.reqLevel) return { ok: false, error: "skill_too_low" };
    return { ok: true, activity: { type: "gather", nodeId: node.id } };
  }
  if (o.type === "boss") {
    if (level < BOSS_MIN_LEVEL) return { ok: false, error: "level_too_low" };
    return { ok: true, activity: { type: "boss" } };
  }
  return { ok: false, error: "bad_activity" };
}

function ZONES_WITH_NODE(nodeId: string) {
  return Object.values(ZONE_MAP).filter((z) => z.nodes.includes(nodeId)).map((z) => z.id);
}

export { createRng };

// ───────────────────────── 던전 ─────────────────────────
export interface DungeonStageResult { stage: number; name: string; win: boolean; seconds: number; hpStart: number; hpLeft: number; exp: number; gold: number; parts: number }
export interface DungeonResult {
  stages: DungeonStageResult[]; stagesCleared: number; cleared: boolean; exp: number; gold: number; items: Record<string, number>;
  potionsUsed: Potions; gear: RolledGear | null; egg: boolean; seconds: number;
}

/**
 * 던전 1회 진행. 단계 사이 체력이 이어지고 DUNGEON_STAGE_HEAL 만큼 회복, 지면 거기서 끝 (깬 단계 보상은 받는다).
 * firstClear: 처음 완주면 펫 알 확정. 시드는 서버가 무작위로 만들어 기록한다.
 */
export function runDungeon(rng: Rng, p: Derived, d: DungeonDef, potions: Potions, classId: ClassId, firstClear: boolean): DungeonResult {
  const used: Potions = { potion_small: 0, potion_large: 0 };
  const stages: DungeonStageResult[] = [];
  const items: Record<string, number> = {};
  let hp = p.maxHp, exp = 0, gold = 0, seconds = 0;
  for (let i = 0; i < d.stages.length; i++) {
    const m = dungeonMonster(d, i);
    const left = { potion_small: potions.potion_small - used.potion_small, potion_large: potions.potion_large - used.potion_large };
    const f = fight(rng, p, m, left, hp);
    used.potion_small += f.potionsUsed.potion_small;
    used.potion_large += f.potionsUsed.potion_large;
    seconds += f.seconds;
    const row: DungeonStageResult = { stage: i + 1, name: m.name, win: f.win, seconds: Math.round(f.seconds), hpStart: hp, hpLeft: f.hpLeft, exp: 0, gold: 0, parts: 0 };
    stages.push(row);
    if (!f.win) break;
    row.exp = Math.round(m.exp * 4);
    row.gold = Math.round(((m.gold[0] + m.gold[1]) / 2) * 6);
    row.parts = rng.int(1, 3) + (m.boss ? 3 : 0);
    exp += row.exp;
    gold += row.gold;
    items[d.part] = (items[d.part] ?? 0) + row.parts;
    hp = Math.min(p.maxHp, f.hpLeft + Math.round(p.maxHp * DUNGEON_STAGE_HEAL));
  }
  const stagesCleared = stages.filter((x) => x.win).length;
  const cleared = stagesCleared === d.stages.length;
  let gear: RolledGear | null = null;
  let egg = false;
  if (cleared) {
    gold += d.level * 40;
    const pool = EQUIPMENT_BY_TIER(d.tier).filter((e) => !e.classOnly || e.classOnly === classId);
    gear = rollGear(rng, pool[rng.int(0, pool.length - 1)].id, rollRarity(rng, 0.35));
    egg = firstClear || rng.chance(DUNGEON_EGG_CHANCE);
    if (egg) items.pet_egg = 1;
  }
  return { stages, stagesCleared, cleared, exp, gold, items, potionsUsed: used, gear, egg, seconds: Math.round(seconds) };
}

// ───────────────────────── 아레나 ─────────────────────────
/** PvP 피해: 몬스터 전투보다 방어 효과가 크고 치명 배율이 낮다 (빠른 연타 · 고치명 직업 쏠림 완화) */
export function pvpDamage(rng: Rng, atk: number, def: number, crit: number) {
  const base = Math.max(1, atk * ARENA_DAMAGE * (0.7 + rng.next() * 0.6) - def * ARENA_DEF_FACTOR);
  return Math.round(rng.chance(crit) ? base * ARENA_CRIT_MULT : base);
}
export interface DuelEvent { t: number; side: 0 | 1; kind: "hit" | "strike" | "heal"; value: number; hp: [number, number] }
export interface DuelResult { winner: 0 | 1; seconds: number; timeout: boolean; hp: [number, number]; maxHp: [number, number]; events: DuelEvent[]; hits: [number, number] }
/**
 * 두 캐릭터 대결 (0 = 도전자, 1 = 방어자). 스킬 자동 발동, 물약 없음.
 * 제한 시간이 지나면 남은 체력 비율이 높은 쪽이 이기고, 같으면 방어자 승.
 * events 는 화면 연출용으로 앞에서부터 최대 80개만 남긴다.
 */
export function duel(rng: Rng, a: Derived, b: Derived, classes?: [ClassId, ClassId]): DuelResult {
  const p = [a, b] as const;
  const mult = classes ? [ARENA_CLASS_DAMAGE[classes[0]] ?? 1, ARENA_CLASS_DAMAGE[classes[1]] ?? 1] : [1, 1];
  const hp: [number, number] = [a.maxHp, b.maxHp];
  // 선공 이점이 없도록 첫 공격 시각을 무작위로 (같은 시각이면 방어자 먼저)
  const next = [a.interval * (0.3 + rng.next() * 0.7), b.interval * (0.3 + rng.next() * 0.7)];
  const strikeAt = [a.skills?.strike?.cd ?? Infinity, b.skills?.strike?.cd ?? Infinity];
  const healAt = [0, 0];
  const hits: [number, number] = [0, 0];
  const events: DuelEvent[] = [];
  const log = (e: DuelEvent) => { if (events.length < 80) events.push(e); };
  let t = 0;
  while (true) {
    const s: 0 | 1 = next[0] < next[1] ? 0 : 1;
    const o: 0 | 1 = s === 0 ? 1 : 0;
    t = next[s];
    if (t > ARENA_TIME_LIMIT) break;
    const me = p[s];
    let dmg = pvpDamage(rng, me.atk * mult[s], p[o].def, me.crit);
    let kind: DuelEvent["kind"] = "hit";
    const st = me.skills?.strike;
    if (st && t >= strikeAt[s]) { dmg = Math.round(dmg * st.mult); strikeAt[s] = t + st.cd; kind = "strike"; }
    hp[o] = Math.max(0, hp[o] - dmg);
    hits[s]++;
    log({ t: Math.round(t * 100) / 100, side: s, kind, value: dmg, hp: [hp[0], hp[1]] });
    if (hp[o] <= 0) return { winner: s, seconds: t, timeout: false, hp, maxHp: [a.maxHp, b.maxHp], events, hits };
    const hl = p[o].skills?.heal;
    if (hl && hp[o] < p[o].maxHp * HEAL_THRESHOLD && t >= healAt[o]) {
      const v = Math.min(p[o].maxHp - hp[o], Math.round(p[o].maxHp * hl.pct));
      hp[o] += v;
      healAt[o] = t + hl.cd;
      log({ t: Math.round(t * 100) / 100, side: o, kind: "heal", value: v, hp: [hp[0], hp[1]] });
    }
    next[s] += me.interval;
  }
  const ra = hp[0] / a.maxHp, rb = hp[1] / b.maxHp;
  return { winner: ra > rb ? 0 : 1, seconds: ARENA_TIME_LIMIT, timeout: true, hp, maxHp: [a.maxHp, b.maxHp], events, hits };
}
