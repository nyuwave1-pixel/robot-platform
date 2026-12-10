import { describe, expect, it } from "vitest";
import { applyExp, derive, fight, rollGear, settle, simulateGather, sumGear, defaultStats, validateActivity, createRng } from "../shared/engine";
import { CLASS_IDS, EQUIPMENT_BY_TIER, MONSTERS, NODES, RECIPES, ITEMS, ZONES, expToNext, LIFE_SKILLS } from "../shared/data";

const lvl1 = derive("warrior", 1, defaultStats(), sumGear([]));
const skills = Object.fromEntries(LIFE_SKILLS.map((s) => [s.id, { level: 1 }])) as Parameters<typeof validateActivity>[2];
const H = 3600_000;

describe("데이터 표", () => {
  it("모든 지역의 몬스터 · 채집 지점 · 제작 재료가 존재한다", () => {
    for (const z of ZONES) {
      for (const m of z.monsters) expect(MONSTERS[m], m).toBeTruthy();
      for (const n of z.nodes) expect(NODES[n], n).toBeTruthy();
    }
    for (const m of Object.values(MONSTERS)) for (const d of m.drops) expect(ITEMS[d.item], d.item).toBeTruthy();
    for (const r of Object.values(RECIPES)) {
      expect(ITEMS[r.output], r.output).toBeTruthy();
      for (const k of Object.keys(r.inputs)) expect(ITEMS[k], k).toBeTruthy();
    }
    for (const n of Object.values(NODES)) expect(ITEMS[n.item]).toBeTruthy();
  });
  it("레벨 곡선은 계속 증가한다", () => {
    for (let l = 1; l < 99; l++) expect(expToNext(l + 1)).toBeGreaterThan(expToNext(l));
  });
});

describe("결정론적 정산", () => {
  const input = { characterId: "c1", seq: 7, activity: { type: "hunt" as const, zoneId: "aether_plains", monsterId: "slime" }, lastSettledAt: 0, now: 2 * H, capHours: 8, derived: lvl1, potions: { potion_small: 3, potion_large: 0 }, skillLevel: 1 };
  it("같은 입력 → 같은 결과", () => {
    expect(settle(input)).toEqual(settle(input));
  });
  it("순번이 다르면 다른 난수", () => {
    expect(settle({ ...input, seq: 8 }).gold).not.toBe(settle(input).gold);
  });
  it("최대 보관 시간을 넘은 시간은 버린다", () => {
    const s = settle({ ...input, now: 20 * H });
    expect(s.cappedSec).toBe(12 * 3600);
    expect(s.seconds).toBeLessThanOrEqual(8 * 3600);
    expect(s.newLastSettledAt).toBe(12 * H + Math.floor(s.seconds * 1000));
  });
  it("쓰지 못한 자투리 시간은 다음 정산으로 넘어간다", () => {
    const s = settle(input);
    expect(s.newLastSettledAt).toBeLessThanOrEqual(input.now);
    expect(input.now - s.newLastSettledAt).toBeLessThan(60_000);
  });
  it("한 번에 정산 = 나눠서 정산 (시간 기준) — 자주 받아도 이득이 없다", () => {
    const once = settle({ ...input, now: 4 * H });
    let last = 0, kills = 0;
    for (let i = 0; i < 8; i++) {
      const s = settle({ ...input, seq: 100 + i, lastSettledAt: last, now: (i + 1) * 0.5 * H });
      kills += s.kills; last = s.newLastSettledAt;
    }
    expect(Math.abs(kills - once.kills) / once.kills).toBeLessThan(0.05);
  });
  it("시간이 거꾸로 가도 보상이 없다", () => {
    const s = settle({ ...input, lastSettledAt: 5 * H, now: 1 * H });
    expect(s.kills).toBe(0);
    expect(s.newLastSettledAt).toBe(5 * H);
  });
  it("8시간 정산의 장비는 상한(30개)을 넘지 않는다", () => {
    const strong = derive("warrior", 40, { str: 100, dex: 5, int: 5, vit: 40 }, sumGear(EQUIPMENT_BY_TIER(4).map((e) => e.stats)));
    const s = settle({ ...input, derived: strong, now: 8 * H });
    expect(s.gear.length).toBeLessThanOrEqual(30);
  });
});

describe("전투", () => {
  it("레벨 1 캐릭터는 슬라임을 이기고, 고블린에게는 진다", () => {
    const rng = createRng(1);
    expect(fight(rng, lvl1, MONSTERS.slime, { potion_small: 0, potion_large: 0 }).win).toBe(true);
    expect(fight(rng, lvl1, MONSTERS.goblin, { potion_small: 0, potion_large: 0 }).win).toBe(false);
  });
  it("모든 직업이 지역 첫 몬스터를 권장 레벨 · 장비로 안정적으로 사냥한다", () => {
    for (const cls of CLASS_IDS) for (const [i, z] of ZONES.entries()) {
      const L = z.levels[0];
      const st = defaultStats(); const main = cls === "warrior" ? "str" : cls === "mage" ? "int" : "dex";
      st[main] += (L - 1) * 2; st.vit += L - 1;
      const gear = sumGear(EQUIPMENT_BY_TIER(i + 1).filter((e) => !e.classOnly || e.classOnly === cls).map((e) => e.stats));
      const s = settle({ characterId: cls, seq: 1, activity: { type: "hunt", zoneId: z.id, monsterId: z.monsters[0] }, lastSettledAt: 0, now: H, capHours: 8, derived: derive(cls, L, st, gear), potions: { potion_small: 0, potion_large: 0 }, skillLevel: 1 });
      expect(s.deaths, `${cls} @ ${z.id}`).toBeLessThanOrEqual(s.kills * 0.05);
      expect(s.kills, `${cls} @ ${z.id}`).toBeGreaterThan(40);
    }
  });
  it("물약은 가진 개수만큼만 쓴다", () => {
    const s = settle({ characterId: "p", seq: 1, activity: { type: "hunt", zoneId: "aether_plains", monsterId: "goblin" }, lastSettledAt: 0, now: H, capHours: 8, derived: lvl1, potions: { potion_small: 2, potion_large: 0 }, skillLevel: 1 });
    expect(s.potionsUsed.potion_small).toBeLessThanOrEqual(2);
    expect(s.potionsUsed.potion_large).toBe(0);
  });
});

describe("성장 · 장비 · 채집", () => {
  it("경험치가 넘치면 여러 레벨을 오른다", () => {
    const r = applyExp(1, 0, expToNext(1) + expToNext(2) + 5);
    expect(r).toEqual({ level: 3, exp: 5, levelsGained: 2 });
  });
  it("장비 등급이 높을수록 능력치가 높다", () => {
    const rng = createRng(3);
    const c = rollGear(rng, "t2_armor", "common");
    const m = rollGear(rng, "t2_armor", "mythic");
    expect(m.stats.def).toBeGreaterThan(c.stats.def);
  });
  it("채집은 시간에 비례하고 숙련도 경험치를 준다", () => {
    const r = simulateGather(createRng(1), NODES.oak, 1, 600);
    expect(r.gathers).toBe(100);
    expect(r.skillXp).toBe(800);
    expect(r.items.oak_log).toBeGreaterThanOrEqual(100);
  });
});

describe("활동 검증", () => {
  it("잠긴 지역 · 없는 몬스터 · 숙련도 부족을 거절한다", () => {
    expect(validateActivity({ type: "hunt", zoneId: "frost_canyon", monsterId: "frost_wolf" }, 1, skills)).toEqual({ ok: false, error: "zone_locked" });
    expect(validateActivity({ type: "hunt", zoneId: "aether_plains", monsterId: "golem" }, 1, skills)).toEqual({ ok: false, error: "bad_monster" });
    expect(validateActivity({ type: "gather", nodeId: "elder" }, 12, skills)).toEqual({ ok: false, error: "skill_too_low" });
    expect(validateActivity({ type: "hack" }, 1, skills)).toEqual({ ok: false, error: "bad_activity" });
    expect(validateActivity({ type: "hunt", zoneId: "aether_plains", monsterId: "slime" }, 1, skills).ok).toBe(true);
  });
});
