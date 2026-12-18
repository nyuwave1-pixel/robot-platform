/**
 * BITPARK ETERNAL WORLD — 게임 데이터 표 (직업 · 지역 · 몬스터 · 아이템 · 생활 스킬 · 제작 · 퀘스트).
 * 모든 이름 · 수치는 이 프로젝트를 위해 새로 만든 것이다 (외부 게임의 데이터를 옮기지 않았다).
 * 서버와 클라이언트가 같은 표를 쓰지만, 보상 계산은 서버에서만 한다.
 */

// ───────────────────────── 직업 ─────────────────────────
export type ClassId = "warrior" | "mage" | "ranger" | "assassin";
export type StatKey = "str" | "dex" | "int" | "vit";

export interface ClassDef {
  id: ClassId;
  name: string;
  desc: string;
  mainStat: StatKey;
  base: { hp: number; atk: number; def: number; crit: number; interval: number };
  growth: { hp: number; atk: number; def: number };
  color: number;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  warrior: {
    id: "warrior", name: "워리어", desc: "단단한 방어와 묵직한 근접 공격", mainStat: "str",
    base: { hp: 120, atk: 13, def: 6, crit: 0.05, interval: 1.2 }, growth: { hp: 22, atk: 3.1, def: 1.6 }, color: 0xd9534f,
  },
  mage: {
    id: "mage", name: "메이지", desc: "느리지만 강력한 원거리 마법", mainStat: "int",
    base: { hp: 95, atk: 21, def: 4, crit: 0.06, interval: 1.5 }, growth: { hp: 17, atk: 4.8, def: 1.1 }, color: 0x7b6cf6,
  },
  ranger: {
    id: "ranger", name: "레인저", desc: "빠른 사격과 높은 치명타", mainStat: "dex",
    base: { hp: 95, atk: 13, def: 4, crit: 0.12, interval: 1.0 }, growth: { hp: 17, atk: 2.8, def: 1.1 }, color: 0x3fb37f,
  },
  assassin: {
    id: "assassin", name: "어쌔신", desc: "연속 공격과 치명적인 일격", mainStat: "dex",
    base: { hp: 90, atk: 11, def: 4, crit: 0.18, interval: 0.75 }, growth: { hp: 16, atk: 2.3, def: 1.1 }, color: 0xe0a526,
  },
};
export const CLASS_IDS = Object.keys(CLASSES) as ClassId[];
export const STAT_KEYS: StatKey[] = ["str", "dex", "int", "vit"];
export const STAT_NAMES: Record<StatKey, string> = { str: "힘", dex: "민첩", int: "지능", vit: "체력" };
export const BASE_STATS: Record<StatKey, number> = { str: 5, dex: 5, int: 5, vit: 5 };
export const STAT_POINTS_PER_LEVEL = 3;
export const MAX_LEVEL = 100;

/** 다음 레벨까지 필요한 경험치 */
export function expToNext(level: number): number {
  return Math.floor(120 * Math.pow(level, 2.2));
}

// ───────────────────────── 아이템 ─────────────────────────
export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary" | "mythic";
export const RARITIES: { id: Rarity; name: string; mult: number; weight: number; color: string }[] = [
  { id: "common", name: "일반", mult: 1.0, weight: 700, color: "#c9ced6" },
  { id: "uncommon", name: "고급", mult: 1.2, weight: 200, color: "#5ad16b" },
  { id: "rare", name: "희귀", mult: 1.45, weight: 70, color: "#4aa3ff" },
  { id: "epic", name: "영웅", mult: 1.75, weight: 23, color: "#b36bff" },
  { id: "legendary", name: "전설", mult: 2.1, weight: 6, color: "#ffa53a" },
  { id: "mythic", name: "신화", mult: 2.6, weight: 1, color: "#ff4f6d" },
];
export const RARITY_MAP = Object.fromEntries(RARITIES.map((r) => [r.id, r])) as Record<Rarity, (typeof RARITIES)[number]>;

export type Slot = "weapon" | "helmet" | "armor" | "gloves" | "boots" | "ring";
export const SLOTS: Slot[] = ["weapon", "helmet", "armor", "gloves", "boots", "ring"];
export const SLOT_NAMES: Record<Slot, string> = { weapon: "무기", helmet: "투구", armor: "갑옷", gloves: "장갑", boots: "신발", ring: "반지" };

export interface GearStats { atk: number; def: number; hp: number; crit: number }
export const ZERO_STATS: GearStats = { atk: 0, def: 0, hp: 0, crit: 0 };

export interface MaterialDef { id: string; kind: "material" | "consumable"; name: string; sell: number; heal?: number; icon: string }
export interface EquipDef { id: string; kind: "equipment"; name: string; slot: Slot; tier: number; reqLevel: number; classOnly?: ClassId; stats: GearStats; sell: number; icon: string }
export type ItemDef = MaterialDef | EquipDef;

const mats: MaterialDef[] = [
  // 생활 재료
  { id: "oak_log", kind: "material", name: "참나무 통나무", sell: 3, icon: "🪵" },
  { id: "elder_log", kind: "material", name: "고목 통나무", sell: 8, icon: "🪵" },
  { id: "frost_log", kind: "material", name: "서리 소나무 목재", sell: 18, icon: "🪵" },
  { id: "copper_ore", kind: "material", name: "구리 광석", sell: 3, icon: "🪨" },
  { id: "iron_ore", kind: "material", name: "철 광석", sell: 8, icon: "🪨" },
  { id: "silver_ore", kind: "material", name: "은 광석", sell: 14, icon: "🪨" },
  { id: "mithril_ore", kind: "material", name: "미스릴 광석", sell: 26, icon: "💎" },
  { id: "minnow", kind: "material", name: "피라미", sell: 3, icon: "🐟" },
  { id: "trout", kind: "material", name: "숲 송어", sell: 9, icon: "🐟" },
  { id: "ice_salmon", kind: "material", name: "얼음 연어", sell: 20, icon: "🐟" },
  { id: "meadow_herb", kind: "material", name: "초원 약초", sell: 3, icon: "🌿" },
  { id: "moonleaf", kind: "material", name: "달빛잎", sell: 9, icon: "🌿" },
  { id: "frost_lotus", kind: "material", name: "서리 연꽃", sell: 20, icon: "🪷" },
  { id: "copper_bar", kind: "material", name: "구리 주괴", sell: 10, icon: "🧱" },
  { id: "iron_bar", kind: "material", name: "철 주괴", sell: 26, icon: "🧱" },
  { id: "silver_bar", kind: "material", name: "은 주괴", sell: 45, icon: "🧱" },
  { id: "mithril_bar", kind: "material", name: "미스릴 주괴", sell: 80, icon: "🧱" },
  // 몬스터 부산물
  { id: "slime_jelly", kind: "material", name: "슬라임 젤리", sell: 2, icon: "🟢" },
  { id: "boar_hide", kind: "material", name: "멧돼지 가죽", sell: 4, icon: "🟫" },
  { id: "goblin_ear", kind: "material", name: "고블린 귀걸이", sell: 6, icon: "👂" },
  { id: "wolf_pelt", kind: "material", name: "늑대 모피", sell: 9, icon: "🐺" },
  { id: "treant_bark", kind: "material", name: "나무정령 껍질", sell: 11, icon: "🌳" },
  { id: "elf_feather", kind: "material", name: "그림자 깃털", sell: 14, icon: "🪶" },
  { id: "bat_wing", kind: "material", name: "동굴 박쥐 날개", sell: 15, icon: "🦇" },
  { id: "kobold_lamp", kind: "material", name: "코볼트 광부 등불", sell: 18, icon: "🏮" },
  { id: "golem_core", kind: "material", name: "골렘 코어", sell: 24, icon: "🔶" },
  { id: "frost_fang", kind: "material", name: "서리 송곳니", sell: 26, icon: "🦷" },
  { id: "troll_hide", kind: "material", name: "얼음 트롤 가죽", sell: 30, icon: "🧊" },
  { id: "wyrm_scale", kind: "material", name: "서리 비룡 비늘", sell: 40, icon: "🐉" },
  // 월드 보스 전리품 (+7 이상 강화 재료)
  { id: "boss_core", kind: "material", name: "거신의 핵", sell: 120, icon: "🔮" },
  // 던전 전리품: 부화하면 펫 (유료 판매 · 뽑기 없음, 던전 보상으로만 얻는다)
  { id: "pet_egg", kind: "material", name: "신비한 알", sell: 30, icon: "🥚" },
  // 소비 아이템
  { id: "potion_small", kind: "consumable", name: "작은 회복 물약", sell: 8, heal: 0.35, icon: "🧪" },
  { id: "potion_large", kind: "consumable", name: "큰 회복 물약", sell: 20, heal: 0.6, icon: "⚗️" },
];

// 장비: 4단계 × (직업 무기 4 + 방어구 5)
const TIER_LEVEL = [1, 10, 20, 30];
const TIER_PREFIX = ["견습", "숲지기", "심연", "서리왕"];
const WEAPONS: { cls: ClassId; name: string; icon: string }[] = [
  { cls: "warrior", name: "대검", icon: "🗡️" },
  { cls: "mage", name: "지팡이", icon: "🪄" },
  { cls: "ranger", name: "장궁", icon: "🏹" },
  { cls: "assassin", name: "쌍단검", icon: "🔪" },
];
const ARMOR: { slot: Exclude<Slot, "weapon">; name: string; icon: string; s: (t: number) => GearStats }[] = [
  { slot: "helmet", name: "투구", icon: "⛑️", s: (t) => ({ atk: 0, def: [2, 5, 10, 17][t], hp: [10, 30, 70, 130][t], crit: 0 }) },
  { slot: "armor", name: "갑옷", icon: "🛡️", s: (t) => ({ atk: 0, def: [4, 10, 20, 34][t], hp: [20, 60, 140, 260][t], crit: 0 }) },
  { slot: "gloves", name: "장갑", icon: "🧤", s: (t) => ({ atk: [2, 5, 9, 15][t], def: [1, 2, 4, 7][t], hp: 0, crit: 0.01 }) },
  { slot: "boots", name: "신발", icon: "🥾", s: (t) => ({ atk: 0, def: [1, 3, 6, 10][t], hp: [8, 24, 55, 100][t], crit: 0 }) },
  { slot: "ring", name: "반지", icon: "💍", s: (t) => ({ atk: [1, 3, 6, 10][t], def: 0, hp: 0, crit: [0.01, 0.02, 0.03, 0.04][t] }) },
];
const equips: EquipDef[] = [];
for (let t = 0; t < 4; t++) {
  for (const w of WEAPONS) {
    const atk = [6, 18, 38, 65][t] * (w.cls === "mage" ? 1.15 : w.cls === "assassin" ? 0.8 : 1);
    equips.push({
      id: `t${t + 1}_${w.cls}_weapon`, kind: "equipment", name: `${TIER_PREFIX[t]}의 ${w.name}`, slot: "weapon", tier: t + 1,
      reqLevel: TIER_LEVEL[t], classOnly: w.cls, stats: { atk: Math.round(atk), def: 0, hp: 0, crit: w.cls === "ranger" ? 0.02 : 0 },
      sell: 12 * (t + 1) * (t + 1), icon: w.icon,
    });
  }
  for (const a of ARMOR) {
    equips.push({
      id: `t${t + 1}_${a.slot}`, kind: "equipment", name: `${TIER_PREFIX[t]}의 ${a.name}`, slot: a.slot, tier: t + 1,
      reqLevel: TIER_LEVEL[t], stats: a.s(t), sell: 10 * (t + 1) * (t + 1), icon: a.icon,
    });
  }
}

export const ITEMS: Record<string, ItemDef> = Object.fromEntries([...mats, ...equips].map((i) => [i.id, i]));
export const EQUIPMENT_BY_TIER = (tier: number) => equips.filter((e) => e.tier === tier);

// ───────────────────────── 몬스터 · 지역 ─────────────────────────
export interface DropRow { item: string; chance: number; min: number; max: number }
export interface MonsterDef {
  id: string; name: string; level: number; hp: number; atk: number; def: number; interval: number;
  exp: number; gold: [number, number]; drops: DropRow[]; gearTier: number; gearChance: number; color: number; boss?: boolean;
}

function monster(id: string, name: string, level: number, part: string, tier: number, color: number, mod = 1): MonsterDef {
  return {
    id, name, level,
    hp: Math.round((70 + Math.pow(level, 1.55) * 35) * mod),
    atk: Math.round((3 + level * 2.4) * mod),
    def: Math.round(level * 1.6 * mod),
    interval: 2.0,
    exp: Math.round((6 + Math.pow(level, 1.45) * 5) * mod),
    gold: [1 + level, 2 + Math.round(level * 1.6)],
    drops: [
      { item: part, chance: 0.4, min: 1, max: 2 },
      { item: level >= 20 ? "potion_large" : "potion_small", chance: 0.03, min: 1, max: 1 },
    ],
    gearTier: tier, gearChance: 0.015, color,
  };
}

export const MONSTERS: Record<string, MonsterDef> = Object.fromEntries(
  [
    monster("slime", "초록 슬라임", 1, "slime_jelly", 1, 0x6fdc6f),
    monster("boar", "들판 멧돼지", 4, "boar_hide", 1, 0x9b6a43),
    monster("goblin", "고블린 척후병", 8, "goblin_ear", 1, 0x7fa34a),
    monster("wolf", "숲 늑대", 12, "wolf_pelt", 2, 0x8d8f99),
    monster("treant", "어린 나무정령", 15, "treant_bark", 2, 0x4f7d3a),
    monster("shade_archer", "그림자 궁수", 18, "elf_feather", 2, 0x5a4a7a),
    monster("cave_bat", "동굴 박쥐", 21, "bat_wing", 3, 0x5c4b5f),
    monster("kobold", "코볼트 광부", 25, "kobold_lamp", 3, 0xb08a4a),
    monster("golem", "바위 골렘", 29, "golem_core", 3, 0x8a8a7a),
    monster("frost_wolf", "서리 늑대", 32, "frost_fang", 4, 0xbfe3ff),
    monster("ice_troll", "얼음 트롤", 37, "troll_hide", 4, 0x8fc3e0),
    monster("frost_wyrm", "서리 비룡 새끼", 43, "wyrm_scale", 4, 0x6fa8dc),
  ].map((m) => [m.id, m]),
);

export type LifeSkill = "woodcutting" | "mining" | "fishing" | "herbalism" | "smithing" | "alchemy";
export const LIFE_SKILLS: { id: LifeSkill; name: string; icon: string; gather: boolean }[] = [
  { id: "woodcutting", name: "벌목", icon: "🪓", gather: true },
  { id: "mining", name: "채광", icon: "⛏️", gather: true },
  { id: "fishing", name: "낚시", icon: "🎣", gather: true },
  { id: "herbalism", name: "약초 채집", icon: "🌿", gather: true },
  { id: "smithing", name: "대장 기술", icon: "🔨", gather: false },
  { id: "alchemy", name: "연금술", icon: "⚗️", gather: false },
];
export const SKILL_NAMES = Object.fromEntries(LIFE_SKILLS.map((s) => [s.id, s.name])) as Record<LifeSkill, string>;
/** 생활 스킬 경험치 곡선 */
export function skillExpToNext(level: number): number {
  return Math.floor(30 * Math.pow(level, 1.5));
}

export interface NodeDef { id: string; skill: LifeSkill; name: string; reqLevel: number; actionSec: number; xp: number; item: string }
export const NODES: Record<string, NodeDef> = Object.fromEntries(
  ([
    { id: "oak", skill: "woodcutting", name: "참나무", reqLevel: 1, actionSec: 6, xp: 8, item: "oak_log" },
    { id: "elder", skill: "woodcutting", name: "고목", reqLevel: 10, actionSec: 9, xp: 18, item: "elder_log" },
    { id: "frost_pine", skill: "woodcutting", name: "서리 소나무", reqLevel: 25, actionSec: 12, xp: 34, item: "frost_log" },
    { id: "copper", skill: "mining", name: "구리 광맥", reqLevel: 1, actionSec: 6, xp: 8, item: "copper_ore" },
    { id: "iron", skill: "mining", name: "철 광맥", reqLevel: 15, actionSec: 9, xp: 20, item: "iron_ore" },
    { id: "silver", skill: "mining", name: "은 광맥", reqLevel: 25, actionSec: 11, xp: 30, item: "silver_ore" },
    { id: "mithril", skill: "mining", name: "미스릴 광맥", reqLevel: 35, actionSec: 14, xp: 45, item: "mithril_ore" },
    { id: "pond", skill: "fishing", name: "초원 연못", reqLevel: 1, actionSec: 7, xp: 9, item: "minnow" },
    { id: "stream", skill: "fishing", name: "숲 시냇물", reqLevel: 10, actionSec: 10, xp: 19, item: "trout" },
    { id: "ice_lake", skill: "fishing", name: "얼음 호수", reqLevel: 25, actionSec: 13, xp: 36, item: "ice_salmon" },
    { id: "meadow", skill: "herbalism", name: "초원 풀숲", reqLevel: 1, actionSec: 5, xp: 7, item: "meadow_herb" },
    { id: "moon_glade", skill: "herbalism", name: "달빛 숲속 빈터", reqLevel: 10, actionSec: 8, xp: 17, item: "moonleaf" },
    { id: "lotus_pool", skill: "herbalism", name: "서리 연못", reqLevel: 30, actionSec: 12, xp: 38, item: "frost_lotus" },
  ] as NodeDef[]).map((n) => [n.id, n]),
);

export interface ZoneDef { id: string; name: string; desc: string; levels: [number, number]; monsters: string[]; nodes: string[]; ground: number; accent: number }
export const ZONES: ZoneDef[] = [
  { id: "aether_plains", name: "에테르 왕국 외곽 초원", desc: "모험이 시작되는 평화로운 들판", levels: [1, 10], monsters: ["slime", "boar", "goblin"], nodes: ["oak", "copper", "pond", "meadow"], ground: 0x6fae5a, accent: 0x9ad07a },
  { id: "ancient_forest", name: "고대 숲", desc: "오래된 나무정령이 잠든 깊은 숲", levels: [10, 20], monsters: ["wolf", "treant", "shade_archer"], nodes: ["elder", "stream", "moon_glade"], ground: 0x3f7a45, accent: 0x5f9c5a },
  { id: "deep_mine", name: "지하 광산", desc: "코볼트와 골렘이 지키는 광맥", levels: [20, 30], monsters: ["cave_bat", "kobold", "golem"], nodes: ["iron", "silver"], ground: 0x5b5148, accent: 0x7d6f60 },
  { id: "frost_canyon", name: "얼음 협곡", desc: "서리 비룡이 둥지를 튼 차가운 협곡", levels: [30, 45], monsters: ["frost_wolf", "ice_troll", "frost_wyrm"], nodes: ["frost_pine", "mithril", "ice_lake", "lotus_pool"], ground: 0xaecde0, accent: 0xd8ecf7 },
];
export const ZONE_MAP = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<string, ZoneDef>;

// ───────────────────────── 제작 ─────────────────────────
export interface RecipeDef { id: string; skill: "smithing" | "alchemy"; name: string; reqLevel: number; inputs: Record<string, number>; output: string; qty: number; xp: number; gold: number }
const recipes: RecipeDef[] = [
  { id: "smelt_copper", skill: "smithing", name: "구리 제련", reqLevel: 1, inputs: { copper_ore: 2, oak_log: 1 }, output: "copper_bar", qty: 1, xp: 10, gold: 0 },
  { id: "smelt_iron", skill: "smithing", name: "철 제련", reqLevel: 10, inputs: { iron_ore: 2, elder_log: 1 }, output: "iron_bar", qty: 1, xp: 22, gold: 0 },
  { id: "smelt_silver", skill: "smithing", name: "은 제련", reqLevel: 20, inputs: { silver_ore: 2, elder_log: 1 }, output: "silver_bar", qty: 1, xp: 34, gold: 0 },
  { id: "smelt_mithril", skill: "smithing", name: "미스릴 제련", reqLevel: 30, inputs: { mithril_ore: 2, frost_log: 1 }, output: "mithril_bar", qty: 1, xp: 50, gold: 0 },
  { id: "brew_small", skill: "alchemy", name: "작은 회복 물약 조제", reqLevel: 1, inputs: { meadow_herb: 2, minnow: 1 }, output: "potion_small", qty: 2, xp: 9, gold: 0 },
  { id: "brew_large", skill: "alchemy", name: "큰 회복 물약 조제", reqLevel: 15, inputs: { moonleaf: 2, trout: 1 }, output: "potion_large", qty: 2, xp: 24, gold: 0 },
];
const BAR_BY_TIER = ["copper_bar", "iron_bar", "silver_bar", "mithril_bar"];
const PART_BY_TIER = ["boar_hide", "wolf_pelt", "golem_core", "troll_hide"];
for (const e of equips) {
  const t = e.tier - 1;
  const bars = e.slot === "weapon" || e.slot === "armor" ? 4 : e.slot === "ring" ? 2 : 3;
  recipes.push({
    id: `forge_${e.id}`, skill: "smithing", name: `${e.name} 제작`, reqLevel: Math.max(1, TIER_LEVEL[t] - (t === 0 ? 0 : 2)),
    inputs: { [BAR_BY_TIER[t]]: bars, [PART_BY_TIER[t]]: 2 }, output: e.id, qty: 1, xp: 20 + t * 25, gold: 20 * (t + 1) * (t + 1),
  });
}
export const RECIPES: Record<string, RecipeDef> = Object.fromEntries(recipes.map((r) => [r.id, r]));

// ───────────────────────── 퀘스트 · 업적 · 상점 ─────────────────────────
export type QuestMetric = "kills" | "gathers" | "crafts" | "claims";
export interface DailyQuestDef { id: string; name: string; metric: QuestMetric; target: number; gp: number; gold: number }
export const DAILY_QUESTS: DailyQuestDef[] = [
  { id: "daily_hunt", name: "몬스터 50마리 처치", metric: "kills", target: 50, gp: 20, gold: 200 },
  { id: "daily_gather", name: "생활 채집 60회", metric: "gathers", target: 60, gp: 15, gold: 150 },
  { id: "daily_craft", name: "제작 5회", metric: "crafts", target: 5, gp: 10, gold: 100 },
];
export const ATTENDANCE_GP = 10;
/** 레벨 달성 업적 (캐릭터별 1회) */
export const LEVEL_ACHIEVEMENTS: { level: number; gp: number }[] = [
  { level: 5, gp: 10 }, { level: 10, gp: 20 }, { level: 15, gp: 25 }, { level: 20, gp: 30 },
  { level: 30, gp: 50 }, { level: 40, gp: 80 }, { level: 50, gp: 120 },
];

export interface ShopItem { id: string; item: string; qty: number; price: number; currency: "gold" | "GP"; name: string }
export const SHOP: ShopItem[] = [
  { id: "gold_potion_small", item: "potion_small", qty: 1, price: 40, currency: "gold", name: "작은 회복 물약" },
  { id: "gold_potion_large", item: "potion_large", qty: 1, price: 110, currency: "gold", name: "큰 회복 물약" },
  { id: "gp_potion_pack", item: "potion_small", qty: 10, price: 20, currency: "GP", name: "모험가 물약 꾸러미 (10개)" },
  { id: "gp_iron_pack", item: "iron_bar", qty: 5, price: 30, currency: "GP", name: "철 주괴 묶음 (5개)" },
];

/** 정산 최대 시간 기본값 (관리자에서 변경) */
export const DEFAULT_OFFLINE_CAP_HOURS = 8;
export const MAX_CHARACTERS_PER_ACCOUNT = 3;
export const INVENTORY_LIMIT = 120;

// ───────────────────────── 장비 강화 ─────────────────────────
export const MAX_ENHANCE = 10;
/** 목표 단계(+1 ~ +10)별 기본 성공률. 실패해도 장비는 사라지거나 내려가지 않는다 */
export const ENHANCE_RATES = [1, 0.95, 0.9, 0.8, 0.7, 0.6, 0.5, 0.42, 0.36, 0.3];
/** 실패할 때마다 같은 장비의 다음 성공률 +5%p (성공하면 초기화) */
export const ENHANCE_FAIL_BONUS = 0.05;
/** 강화 1단계당 장비 능력치 +8% */
export const ENHANCE_STAT_BONUS = 0.08;
export const ENHANCE_BARS = BAR_BY_TIER;
export interface EnhanceCost { gold: number; bar: string; bars: number; cores: number }
export function enhanceCost(tier: number, current: number): EnhanceCost {
  const next = current + 1;
  return {
    gold: Math.round(30 * tier * tier * Math.pow(next, 1.6)),
    bar: BAR_BY_TIER[Math.min(3, Math.max(0, tier - 1))],
    bars: 1 + Math.floor(current / 2),
    cores: next >= 7 ? 1 : 0,
  };
}
export function enhanceRate(current: number, fails: number) {
  return Math.min(1, ENHANCE_RATES[Math.min(MAX_ENHANCE - 1, current)] + fails * ENHANCE_FAIL_BONUS);
}

// ───────────────────────── 길드 ─────────────────────────
export const GUILD_CREATE_GOLD = 5000;
export const GUILD_MIN_LEVEL = 10;
export const GUILD_MAX_LEVEL = 10;
/** 기부 골드 10 = 길드 경험치 1 */
export const GUILD_GOLD_PER_EXP = 10;
/** 탈퇴 · 추방 뒤 다른 길드 가입까지 대기 */
export const GUILD_REJOIN_COOLDOWN_MIN = 60;
export function guildExpToNext(level: number) {
  return Math.floor(2000 * Math.pow(level, 1.8));
}
export function guildMemberLimit(level: number) {
  return 15 + 3 * (level - 1);
}
/** 길드원이 방치 사냥 · 채집으로 얻는 경험치 · 골드 보너스 (길드 레벨 1당 1%) */
export function guildBonus(level: number) {
  return Math.min(GUILD_MAX_LEVEL, Math.max(0, level)) * 0.01;
}

// ───────────────────────── 월드 보스 ─────────────────────────
export interface WorldBossDef { id: string; name: string; level: number; hp: number; def: number; color: number; tier: number; gold: number; exp: number }
export const WORLD_BOSSES: WorldBossDef[] = [
  { id: "ancient_colossus", name: "태고의 거신", level: 25, hp: 600_000, def: 30, color: 0x9a8a6a, tier: 2, gold: 6000, exp: 30000 },
  { id: "frost_queen", name: "서리 여왕 세레나", level: 35, hp: 900_000, def: 45, color: 0x8fd3ff, tier: 3, gold: 9000, exp: 60000 },
  { id: "abyss_wyrm", name: "심연의 고룡", level: 45, hp: 1_300_000, def: 60, color: 0x6a3a8a, tier: 4, gold: 14000, exp: 110000 },
];
export const WORLD_BOSS_MAP = Object.fromEntries(WORLD_BOSSES.map((b) => [b.id, b])) as Record<string, WorldBossDef>;
export const BOSS_MIN_LEVEL = 15;
/** 처치 참여 보상 GP (하루 상한 적용) */
export const BOSS_GP = 5;
/** 보스 전장 (사냥터 목록에는 없는 특수 지역) */
export const BOSS_ARENA: ZoneDef = {
  id: "world_boss", name: "월드 보스 전장", desc: "모든 모험가가 함께 싸우는 전장", levels: [BOSS_MIN_LEVEL, 100], monsters: [], nodes: [], ground: 0x4a3a5a, accent: 0x7a5a8a,
};

// ───────────────────────── 던전 ─────────────────────────
/**
 * 하루 입장 횟수 안에서 즉시 진행되는 5단계 던전. 단계 사이 체력이 이어지고(단계마다 25% 회복),
 * 물약은 가방에서 자동으로 쓴다. 결과는 서버 난수로만 정해진다.
 */
export interface DungeonDef { id: string; name: string; desc: string; reqLevel: number; level: number; tier: number; part: string; color: number; stages: string[] }
export const DUNGEONS: DungeonDef[] = [
  { id: "goblin_den", name: "고블린 소굴", desc: "초원 지하에 숨은 고블린 본거지", reqLevel: 8, level: 9, tier: 1, part: "goblin_ear", color: 0x7fa34a,
    stages: ["고블린 보초", "고블린 투석병", "고블린 주술사", "고블린 광전사", "고블린 족장 그락"] },
  { id: "shadow_grove", name: "그림자 숲 심부", desc: "빛이 닿지 않는 숲의 가장 깊은 곳", reqLevel: 18, level: 19, tier: 2, part: "elf_feather", color: 0x5a4a7a,
    stages: ["뒤틀린 덩굴", "그림자 늑대", "타락한 나무정령", "그림자 사냥꾼", "숲의 군주 모르간"] },
  { id: "deep_mine", name: "버려진 심층 광산", desc: "코볼트가 버리고 떠난 가장 깊은 갱도", reqLevel: 26, level: 27, tier: 3, part: "golem_core", color: 0xb08a4a,
    stages: ["광산 거미", "폭주 광차 골렘", "코볼트 망령", "수정 골렘", "심층의 거대 골렘"] },
  { id: "frost_citadel", name: "서리 성채", desc: "얼어붙은 왕국의 버려진 성채", reqLevel: 36, level: 38, tier: 4, part: "wyrm_scale", color: 0x8fc3e0,
    stages: ["얼음 기사", "서리 마법사", "설원 트롤 경비대장", "얼음 비룡", "서리 왕 이스가르"] },
];
export const DUNGEON_MAP = Object.fromEntries(DUNGEONS.map((d) => [d.id, d])) as Record<string, DungeonDef>;
export const DEFAULT_DUNGEON_DAILY_ENTRIES = 3;
/** 단계 사이 회복 (최대 체력 대비) */
export const DUNGEON_STAGE_HEAL = 0.25;
/** 단계별 몬스터 (마지막은 보스) */
export function dungeonMonster(d: DungeonDef, stage: number): MonsterDef {
  const last = stage === d.stages.length - 1;
  const m = monster(`${d.id}_${stage}`, d.stages[stage], d.level + stage, d.part, d.tier, d.color, last ? 1.6 : 1.05 + stage * 0.08);
  return { ...m, boss: last, interval: last ? 2.4 : 2.0 };
}
/** 완주 보상: 펫 알 확률 (첫 완주는 확정) */
export const DUNGEON_EGG_CHANCE = 0.25;

// ───────────────────────── 펫 ─────────────────────────
export type PetBonus = "atk" | "def" | "hp" | "crit" | "exp" | "gold";
export interface PetDef { id: string; name: string; bonus: PetBonus; weight: number; color: number; icon: string }
export const PETS: PetDef[] = [
  { id: "ember_fox", name: "불꽃 여우", bonus: "atk", weight: 20, color: 0xff8a3d, icon: "🦊" },
  { id: "moss_turtle", name: "이끼 거북", bonus: "def", weight: 20, color: 0x5fae6a, icon: "🐢" },
  { id: "honey_bear", name: "꿀단지 곰", bonus: "hp", weight: 20, color: 0xc28a4a, icon: "🐻" },
  { id: "night_owl", name: "밤 부엉이", bonus: "crit", weight: 15, color: 0x7d6bd6, icon: "🦉" },
  { id: "jelly_pup", name: "말랑 젤리", bonus: "exp", weight: 15, color: 0x6fdcc8, icon: "🫧" },
  { id: "lucky_cat", name: "행운 고양이", bonus: "gold", weight: 10, color: 0xf2d16b, icon: "🐱" },
];
export const PET_MAP = Object.fromEntries(PETS.map((p) => [p.id, p])) as Record<string, PetDef>;
export const PET_BONUS_NAMES: Record<PetBonus, string> = { atk: "공격력", def: "방어력", hp: "최대 체력", crit: "치명타 확률", exp: "사냥 경험치", gold: "사냥 골드" };
export const PET_MAX_LEVEL = 30;
export const PET_LIMIT = 20;
export function petExpToNext(level: number) {
  return Math.floor(40 * Math.pow(level, 1.6));
}
/** 펫 보너스: 치명타는 +1%p (레벨당 +0.1%p), 나머지는 +3% (레벨당 +0.25%) */
export function petBonusValue(bonus: PetBonus, level: number) {
  const L = Math.min(PET_MAX_LEVEL, Math.max(1, level)) - 1;
  return bonus === "crit" ? Math.round((0.01 + 0.001 * L) * 10000) / 10000 : Math.round((0.03 + 0.0025 * L) * 10000) / 10000;
}
/** 펫 먹이: 재료 판매가 1 = 펫 경험치 1. 알 · 거신의 핵은 먹일 수 없다 */
export function petFoodValue(itemId: string): number {
  const d = ITEMS[itemId];
  if (!d || d.kind !== "material" || itemId === "pet_egg" || itemId === "boss_core") return 0;
  return d.sell;
}

// ───────────────────────── 전투 스킬 ─────────────────────────
// 방치형이라 스킬은 전투 중 자동 발동한다. 레벨 업으로 얻는 스킬 포인트로만 배운다 (구매 불가).
export type CombatSkillKind = "strike" | "heal" | "atk" | "def" | "hp" | "crit" | "speed";
export interface CombatSkillDef {
  id: string; classId: ClassId; name: string; icon: string; kind: CombatSkillKind; reqLevel: number;
  /** strike: 피해 배율 base + per·(L-1) / heal: 최대 체력 비율 / 패시브: 증가율(crit 은 더하는 값) */
  base: number; per: number;
  /** 액티브 재사용 대기(초) */
  cooldown?: number;
  desc: string;
}
export const COMBAT_SKILL_MAX = 10;
export const HEAL_THRESHOLD = 0.5;
export const COMBAT_SKILLS: CombatSkillDef[] = [
  { id: "w_smash", classId: "warrior", name: "강타", icon: "🔨", kind: "strike", reqLevel: 1, base: 1.6, per: 0.08, cooldown: 6, desc: "6초마다 다음 공격이 큰 피해" },
  { id: "w_wall", classId: "warrior", name: "철벽", icon: "🛡️", kind: "def", reqLevel: 10, base: 0.02, per: 0.02, desc: "방어력 증가" },
  { id: "w_endure", classId: "warrior", name: "불굴", icon: "💪", kind: "heal", reqLevel: 20, base: 0.25, per: 0.02, cooldown: 15, desc: "체력이 절반 아래면 체력 회복 (15초 대기)" },
  { id: "w_rage", classId: "warrior", name: "광전사", icon: "🔥", kind: "atk", reqLevel: 30, base: 0.02, per: 0.02, desc: "공격력 증가" },
  { id: "m_fireball", classId: "mage", name: "화염구", icon: "☄️", kind: "strike", reqLevel: 1, base: 1.6, per: 0.08, cooldown: 6, desc: "6초마다 다음 공격이 큰 피해" },
  { id: "m_shield", classId: "mage", name: "마나 실드", icon: "🔮", kind: "hp", reqLevel: 10, base: 0.02, per: 0.02, desc: "최대 체력 증가" },
  { id: "m_meditate", classId: "mage", name: "명상", icon: "🧘", kind: "heal", reqLevel: 20, base: 0.2, per: 0.02, cooldown: 18, desc: "체력이 절반 아래면 체력 회복 (18초 대기)" },
  { id: "m_focus", classId: "mage", name: "비전 집중", icon: "✨", kind: "crit", reqLevel: 30, base: 0.008, per: 0.008, desc: "치명타 확률 증가" },
  { id: "r_pierce", classId: "ranger", name: "관통 사격", icon: "🏹", kind: "strike", reqLevel: 1, base: 1.5, per: 0.07, cooldown: 5, desc: "5초마다 다음 공격이 큰 피해" },
  { id: "r_rapid", classId: "ranger", name: "속사", icon: "💨", kind: "speed", reqLevel: 10, base: 0.015, per: 0.015, desc: "공격 속도 증가" },
  { id: "r_firstaid", classId: "ranger", name: "응급 처치", icon: "🩹", kind: "heal", reqLevel: 20, base: 0.2, per: 0.02, cooldown: 16, desc: "체력이 절반 아래면 체력 회복 (16초 대기)" },
  { id: "r_hawkeye", classId: "ranger", name: "매의 눈", icon: "🦅", kind: "crit", reqLevel: 30, base: 0.008, per: 0.008, desc: "치명타 확률 증가" },
  { id: "a_assassinate", classId: "assassin", name: "암살", icon: "🗡️", kind: "strike", reqLevel: 1, base: 2.0, per: 0.12, cooldown: 6, desc: "6초마다 다음 공격이 큰 피해" },
  { id: "a_shadow", classId: "assassin", name: "그림자 걸음", icon: "🌑", kind: "hp", reqLevel: 10, base: 0.02, per: 0.02, desc: "최대 체력 증가" },
  { id: "a_leech", classId: "assassin", name: "흡혈", icon: "🩸", kind: "heal", reqLevel: 20, base: 0.18, per: 0.02, cooldown: 14, desc: "체력이 절반 아래면 체력 회복 (14초 대기)" },
  { id: "a_venom", classId: "assassin", name: "맹독", icon: "🧪", kind: "atk", reqLevel: 30, base: 0.02, per: 0.02, desc: "공격력 증가" },
];
export const COMBAT_SKILL_MAP: Record<string, CombatSkillDef> = Object.fromEntries(COMBAT_SKILLS.map((s) => [s.id, s]));
/** 레벨 L 까지 받은 스킬 포인트 (Lv.1 = 1, 2레벨마다 1) */
export function combatSkillPoints(level: number) {
  return Math.floor((level + 1) / 2);
}
export function combatSkillValue(s: CombatSkillDef, level: number) {
  const L = Math.max(1, Math.min(COMBAT_SKILL_MAX, Math.floor(level)));
  return Math.round((s.base + s.per * (L - 1)) * 10000) / 10000;
}
/** 초기화 비용 (골드) */
export function combatSkillResetCost(level: number) {
  return level * 100;
}

// ───────────────────────── 아레나 (비동기 PvP) ─────────────────────────
// 상대 캐릭터의 현재 능력치로 서버가 대결을 계산한다. 보상은 골드뿐 (GP · SP 없음).
export const ARENA_MIN_LEVEL = 10;
export const DEFAULT_ARENA_DAILY_ENTRIES = 5;
export const ARENA_START_RATING = 1000;
export const ARENA_K = 32;
/** 같은 상대에게 하루 도전 가능 횟수 (약한 상대 반복 공략 방지) */
export const ARENA_SAME_TARGET_PER_DAY = 2;
/** PvP 피해 배율 (몬스터 전투보다 길게) */
export const ARENA_DAMAGE = 0.6;
export const ARENA_TIME_LIMIT = 60;
export let ARENA_DEF_FACTOR = 0.65;
export let ARENA_CRIT_MULT = 1.6;
/** 직업별 PvP 피해 보정 (시뮬레이션으로 맞춘 값, 사냥 · 던전에는 영향 없음) */
export const ARENA_CLASS_DAMAGE: Record<ClassId, number> = { warrior: 0.945, mage: 1.035, ranger: 1.074, assassin: 0.952 };
/** 밸런스 시뮬레이션용 */
export function __setArenaTuning(defFactor: number, critMult: number, cls?: Partial<Record<ClassId, number>>) {
  ARENA_DEF_FACTOR = defFactor; ARENA_CRIT_MULT = critMult; Object.assign(ARENA_CLASS_DAMAGE, cls ?? {});
}
export function arenaGold(level: number, win: boolean) {
  return win ? 50 + level * 10 : 10 + level * 2;
}
/** Elo: 공격자 기준 변동 (패자 · 승자 대칭) */
export function arenaDelta(attacker: number, defender: number, attackerWon: boolean) {
  const expect = 1 / (1 + Math.pow(10, (defender - attacker) / 400));
  return Math.round(ARENA_K * ((attackerWon ? 1 : 0) - expect));
}
export function arenaTier(rating: number) {
  if (rating >= 1600) return { id: "grandmaster", name: "그랜드마스터", icon: "👑" };
  if (rating >= 1400) return { id: "diamond", name: "다이아몬드", icon: "💎" };
  if (rating >= 1250) return { id: "gold", name: "골드", icon: "🥇" };
  if (rating >= 1100) return { id: "silver", name: "실버", icon: "🥈" };
  return { id: "bronze", name: "브론즈", icon: "🥉" };
}
