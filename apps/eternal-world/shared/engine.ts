/**
 * 게임 규칙 (서버 권한). 전투 · 채집 · 성장 · 방치 정산을 결정론적으로 계산한다.
 * 서버는 이 함수들의 결과만 저장하고, 클라이언트가 보낸 경험치 · 골드 · 아이템 값은 쓰지 않는다.
 */
import {
  BASE_STATS, CLASSES, ClassId, EquipDef, GearStats, ITEMS, LifeSkill, MAX_LEVEL, MONSTERS, MonsterDef, NODES, NodeDef,
  RARITIES, RARITY_MAP, Rarity, STAT_POINTS_PER_LEVEL, StatKey, ZERO_STATS, ZONE_MAP, EQUIPMENT_BY_TIER, expToNext, skillExpToNext,
  BOSS_MIN_LEVEL, ENHANCE_STAT_BONUS, MAX_ENHANCE,
} from "./data";
import { Rng, createRng, pickWeighted } from "./rng";

// ───────────────────────── 능력치 ─────────────────────────
export interface Derived { maxHp: number; atk: number; def: number; crit: number; interval: number; power: number }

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
  // 전투력: 화면 · 랭킹 표시용 요약 수치
  const power = Math.round((atk / interval) * (1 + crit * 0.8) * 4 + maxHp * 0.6 + def * 6);
  return { maxHp, atk, def, crit, interval, power };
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
export function fight(rng: Rng, p: Derived, m: MonsterDef, potions: Potions): FightResult {
  let php = p.maxHp;
  let mhp = m.hp;
  let tp = p.interval * 0.5; // 선제 공격
  let tm = m.interval;
  const used: Potions = { potion_small: 0, potion_large: 0 };
  let t = 0;
  while (t < FIGHT_LIMIT_SEC) {
    if (tp <= tm) {
      t = tp;
      mhp -= damage(rng, p.atk, m.def, p.crit);
      if (mhp <= 0) return { win: true, seconds: t, potionsUsed: used, hpLeft: php };
      tp += p.interval;
    } else {
      t = tm;
      php -= damage(rng, m.atk, p.def, 0.05);
      if (php <= 0) return { win: false, seconds: t, potionsUsed: used, hpLeft: 0 };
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
  // 쓴 시간만큼만 기준 시각을 옮긴다 → 자주 정산해도 손해 · 이득이 없다
  const newLastSettledAt = i.lastSettledAt + cappedMs + Math.floor(r.seconds * 1000);
  return { ...r, elapsedSec: elapsedMs / 1000, cappedSec: cappedMs / 1000, newLastSettledAt };
}

// ───────────────────────── 월드 보스 ─────────────────────────
/** 초당 평균 피해 (결정론적: 같은 능력치면 같은 값) */
export function bossDps(p: Derived, bossDef: number) {
  return (Math.max(1, p.atk - bossDef * 0.5) * (1 + p.crit * 0.8)) / p.interval;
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
