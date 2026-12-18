import { describe, expect, it } from "vitest";
import { applyExp, derive, fight, rollGear, settle, simulateGather, sumGear, defaultStats, validateActivity, createRng, enhancedStats, bossDamage, bossRewardFactor, runDungeon, applyPet } from "../shared/engine";
import { CLASS_IDS, EQUIPMENT_BY_TIER, MONSTERS, NODES, RECIPES, ITEMS, ZONES, expToNext, LIFE_SKILLS, MAX_ENHANCE, WORLD_BOSSES, enhanceCost, enhanceRate, guildBonus, guildExpToNext, guildMemberLimit, DUNGEONS, PETS, dungeonMonster, petBonusValue, petFoodValue } from "../shared/data";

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
    expect(s.newLastSettledAt).toBe(12 * H + Math.floor(s.seconds * 1000 + 1e-6));
  });
  it("기준 시각은 쓴 시간만큼 옮긴다 (1ms 안쪽 오차, 현재 시각을 넘지 않음)", () => {
    for (let k = 0; k < 30; k++) {
      const s = settle({ ...input, characterId: `ms-${k}` });
      expect(Math.abs(s.newLastSettledAt - input.lastSettledAt - s.seconds * 1000)).toBeLessThan(1);
      expect(s.newLastSettledAt).toBeLessThanOrEqual(input.now);
    }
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

describe("강화 · 월드 보스 · 길드 규칙", () => {
  it("강화: 단계마다 능력치가 반드시 오르고, 0 인 능력치는 0 으로 남는다", () => {
    const base = { atk: 6, def: 0, hp: 0, crit: 0 };
    let prev = enhancedStats(base, 0).atk;
    for (let e = 1; e <= MAX_ENHANCE; e++) {
      const s = enhancedStats(base, e);
      expect(s.atk).toBeGreaterThan(prev);
      expect(s.def).toBe(0);
      prev = s.atk;
    }
    expect(enhancedStats({ atk: 100, def: 0, hp: 0, crit: 0 }, 10).atk).toBe(180); // +8% × 10
    expect(enhancedStats(base, 99)).toEqual(enhancedStats(base, MAX_ENHANCE)); // 최대치 고정
  });

  it("강화 성공률: 실패할수록 오르고 100% 를 넘지 않는다 · 비용은 단계와 등급에 따라 오른다", () => {
    expect(enhanceRate(0, 0)).toBe(1);
    expect(enhanceRate(9, 0)).toBeCloseTo(0.3);
    expect(enhanceRate(9, 3)).toBeCloseTo(0.45);
    expect(enhanceRate(9, 50)).toBe(1);
    expect(enhanceCost(1, 5).gold).toBeGreaterThan(enhanceCost(1, 4).gold);
    expect(enhanceCost(3, 0).gold).toBeGreaterThan(enhanceCost(1, 0).gold);
    expect(enhanceCost(1, 5).cores).toBe(0);
    expect(enhanceCost(1, 6).cores).toBe(1); // +7 부터 거신의 핵
  });

  it("보스 피해는 결정론적이고 시간 · 능력치에 비례한다", () => {
    const p = derive("mage", 30, defaultStats(), sumGear([]));
    const def = WORLD_BOSSES[0].def;
    expect(bossDamage(p, def, 60)).toBe(bossDamage(p, def, 60));
    expect(bossDamage(p, def, 120)).toBeGreaterThanOrEqual(bossDamage(p, def, 60) * 2 - 1);
    expect(bossDamage(p, def, -5)).toBe(0);
    expect(bossRewardFactor(0)).toBeCloseTo(0.2);
    expect(bossRewardFactor(0.1)).toBeCloseTo(0.7);
    expect(bossRewardFactor(1)).toBe(1);
  });

  it("보스 활동은 Lv.15 부터 · 정산 함수는 보스 활동에 보상을 만들지 않는다", () => {
    expect(validateActivity({ type: "boss" }, 14, skills)).toEqual({ ok: false, error: "level_too_low" });
    expect(validateActivity({ type: "boss" }, 15, skills)).toEqual({ ok: true, activity: { type: "boss" } });
    const s = settle({ characterId: "x", seq: 1, activity: { type: "boss" }, lastSettledAt: 0, now: H, capHours: 8, derived: lvl1, potions: { potion_small: 0, potion_large: 0 }, skillLevel: 1 });
    expect(s.exp + s.gold + s.kills).toBe(0);
  });

  it("길드: 레벨업 경험치 · 인원 · 보너스", () => {
    expect(guildExpToNext(2)).toBeGreaterThan(guildExpToNext(1));
    expect(guildMemberLimit(1)).toBe(15);
    expect(guildMemberLimit(10)).toBe(42);
    expect(guildBonus(1)).toBeCloseTo(0.01);
    expect(guildBonus(99)).toBeCloseTo(0.1);
  });
});

describe("던전 · 펫 규칙", () => {
  it("던전 데이터: 단계 5개, 재료 · 보상 장비 등급이 존재", () => {
    for (const d of DUNGEONS) {
      expect(d.stages).toHaveLength(5);
      expect(ITEMS[d.part], d.part).toBeTruthy();
      expect(EQUIPMENT_BY_TIER(d.tier).length).toBeGreaterThan(0);
      expect(dungeonMonster(d, 4).boss).toBe(true);
      expect(dungeonMonster(d, 4).hp).toBeGreaterThan(dungeonMonster(d, 3).hp);
    }
  });

  it("같은 시드면 같은 던전 결과, 지면 그 뒤 단계는 없다", () => {
    const p = derive("warrior", 9, defaultStats(), sumGear([]));
    const d = DUNGEONS[0];
    const a = runDungeon(createRng("x"), p, d, { potion_small: 2, potion_large: 0 }, "warrior", false);
    const b = runDungeon(createRng("x"), p, d, { potion_small: 2, potion_large: 0 }, "warrior", false);
    expect(a).toEqual(b);
    if (!a.cleared) {
      expect(a.stages[a.stages.length - 1].win).toBe(false);
      expect(a.gear).toBeNull();
      expect(a.egg).toBe(false);
    }
    expect(a.potionsUsed.potion_small).toBeLessThanOrEqual(2);
    // 압도적으로 강하면 완주, 첫 완주는 알 확정
    const strong = derive("warrior", 60, defaultStats(), sumGear([]));
    const c = runDungeon(createRng("y"), strong, d, { potion_small: 0, potion_large: 0 }, "warrior", true);
    expect(c.cleared).toBe(true);
    expect(c.egg).toBe(true);
    expect(c.items.pet_egg).toBe(1);
    expect(c.gear).not.toBeNull();
  });

  it("펫 보너스: 능력치 펫은 능력치 · 전투력, 경험치/골드 펫은 그대로", () => {
    const base = derive("warrior", 10, defaultStats(), sumGear([]));
    const fox = applyPet(base, { species: "ember_fox", level: 1 });
    expect(fox.atk).toBe(Math.round(base.atk * 1.03));
    expect(fox.power).toBeGreaterThan(base.power);
    expect(applyPet(base, { species: "night_owl", level: 30 }).crit).toBeCloseTo(base.crit + petBonusValue("crit", 30));
    expect(applyPet(base, { species: "jelly_pup", level: 30 })).toEqual(base);
    expect(applyPet(base, null)).toEqual(base);
    expect(petBonusValue("atk", 30)).toBeCloseTo(0.1025);
    expect(petBonusValue("atk", 99)).toBeCloseTo(0.1025);
    expect(petFoodValue("goblin_ear")).toBe(6);
    expect(petFoodValue("pet_egg")).toBe(0);
    expect(petFoodValue("boss_core")).toBe(0);
    expect(petFoodValue("potion_small")).toBe(0);
    expect(PETS.reduce((s, x) => s + x.weight, 0)).toBe(100);
  });
});

describe("전투 스킬 규칙", () => {
  it("직업마다 스킬 4개 (강타 · 회복 · 패시브 2), 모든 직업 Lv.1 강타", async () => {
    const { COMBAT_SKILLS } = await import("../shared/data");
    for (const c of CLASS_IDS) {
      const mine = COMBAT_SKILLS.filter((s) => s.classId === c);
      expect(mine).toHaveLength(4);
      expect(mine.filter((s) => s.kind === "strike")).toHaveLength(1);
      expect(mine.filter((s) => s.kind === "heal")).toHaveLength(1);
      expect(mine.find((s) => s.kind === "strike")!.reqLevel).toBe(1);
    }
  });

  it("스킬이 없으면 능력치 · 전투 결과가 예전과 같다", async () => {
    const { applyCombatSkills } = await import("../shared/engine");
    const p = derive("mage", 20, defaultStats(), sumGear([]));
    const q = applyCombatSkills(p, "mage", {});
    expect(q).toEqual(p);
    // 다른 직업 스킬 · 0 레벨 · 모르는 id 는 무시
    expect(applyCombatSkills(p, "mage", { w_smash: 5, m_fireball: 0, nope: 3 })).toEqual(p);
    const m = MONSTERS[ZONES[1].monsters[0]];
    expect(fight(createRng("s"), q, m, { potion_small: 0, potion_large: 0 })).toEqual(fight(createRng("s"), p, m, { potion_small: 0, potion_large: 0 }));
  });

  it("강타 · 패시브는 능력치 · 전투력 · 보스 피해를 올린다", async () => {
    const { applyCombatSkills, bossDps } = await import("../shared/engine");
    const { combatSkillValue, COMBAT_SKILL_MAP } = await import("../shared/data");
    const p = derive("warrior", 40, defaultStats(), sumGear([]));
    const q = applyCombatSkills(p, "warrior", { w_smash: 10, w_wall: 10, w_rage: 10 });
    expect(q.skills?.strike).toEqual({ id: "w_smash", mult: combatSkillValue(COMBAT_SKILL_MAP.w_smash, 10), cd: 6 });
    expect(q.def).toBe(Math.round(p.def * 1.2));
    expect(q.atk).toBe(Math.round(p.atk * 1.2));
    expect(q.power).toBeGreaterThan(p.power);
    expect(bossDps(q, 50)).toBeGreaterThan(bossDps(p, 50) * 1.4);
    const r = applyCombatSkills(derive("ranger", 40, defaultStats(), sumGear([])), "ranger", { r_rapid: 10 });
    expect(r.interval).toBeCloseTo(1.0 * 0.85, 3);
    const c = applyCombatSkills(derive("mage", 40, defaultStats(), sumGear([])), "mage", { m_focus: 10 });
    expect(c.crit).toBeCloseTo(derive("mage", 40, defaultStats(), sumGear([])).crit + 0.08, 4);
  });

  it("강타는 같은 몬스터를 더 빨리 잡고, 회복은 버티는 시간을 늘린다", async () => {
    const { applyCombatSkills } = await import("../shared/engine");
    const p = derive("warrior", 30, defaultStats(), sumGear([]));
    const strong = applyCombatSkills(p, "warrior", { w_smash: 10 });
    const m = { ...MONSTERS[ZONES[2].monsters[2]], hp: 5000, atk: 1, def: 0 };
    let a = 0, b = 0;
    for (let i = 0; i < 20; i++) {
      a += fight(createRng(`k${i}`), p, m, { potion_small: 0, potion_large: 0 }).seconds;
      b += fight(createRng(`k${i}`), strong, m, { potion_small: 0, potion_large: 0 }).seconds;
    }
    expect(b).toBeLessThan(a * 0.85);
    // 이길 수 없는 상대: 회복 스킬이 있으면 더 오래 버틴다
    const killer = { ...m, hp: 1e9, atk: p.def + p.maxHp / 8 };
    const healer = applyCombatSkills(p, "warrior", { w_endure: 10 });
    const f1 = fight(createRng("h"), p, killer, { potion_small: 0, potion_large: 0 });
    const f2 = fight(createRng("h"), healer, killer, { potion_small: 0, potion_large: 0 });
    expect(f1.win).toBe(false);
    expect(f2.seconds).toBeGreaterThan(f1.seconds);
  });

  it("스킬 배우기 조건: 직업 · 요구 레벨 · 최대 레벨 · 남은 포인트", async () => {
    const { canLearnSkill } = await import("../shared/engine");
    const { combatSkillPoints } = await import("../shared/data");
    expect(combatSkillPoints(1)).toBe(1);
    expect(combatSkillPoints(2)).toBe(1);
    expect(combatSkillPoints(3)).toBe(2);
    expect(canLearnSkill("warrior", 1, {}, "w_smash")).toBeNull();
    expect(canLearnSkill("warrior", 1, { w_smash: 1 }, "w_smash")).toBe("no_skill_points");
    expect(canLearnSkill("warrior", 50, {}, "m_fireball")).toBe("bad_skill");
    expect(canLearnSkill("warrior", 50, {}, 123)).toBe("bad_skill");
    expect(canLearnSkill("warrior", 9, {}, "w_wall")).toBe("level_too_low");
    expect(canLearnSkill("warrior", 99, { w_smash: 10 }, "w_smash")).toBe("skill_max_level");
  });
});

describe("아레나 규칙", () => {
  it("같은 시드면 같은 결과, 이벤트는 80개까지, 체력 기록이 맞다", async () => {
    const { duel } = await import("../shared/engine");
    const a = derive("warrior", 30, defaultStats(), sumGear([]));
    const b = derive("mage", 30, defaultStats(), sumGear([]));
    const x = duel(createRng("d1"), a, b, ["warrior", "mage"]);
    expect(duel(createRng("d1"), a, b, ["warrior", "mage"])).toEqual(x);
    expect(x.events.length).toBeLessThanOrEqual(80);
    expect(x.maxHp).toEqual([a.maxHp, b.maxHp]);
    if (!x.timeout) expect(x.hp[x.winner === 0 ? 1 : 0]).toBe(0);
    const tank = { ...a, maxHp: 1e7, atk: 1, def: 1e6 };
    const t = duel(createRng("d2"), tank, tank, ["warrior", "warrior"]);
    expect(t.timeout).toBe(true);
    expect(t.events.length).toBe(80);
  });

  it("레벨이 많이 높으면 거의 이기고, 같은 캐릭터끼리는 한쪽으로 쏠리지 않는다", async () => {
    const { duel } = await import("../shared/engine");
    const strong = derive("ranger", 40, defaultStats(), sumGear([]));
    const weak = derive("ranger", 30, defaultStats(), sumGear([]));
    let w = 0, m = 0;
    for (let i = 0; i < 200; i++) {
      if (duel(createRng(`s${i}`), strong, weak, ["ranger", "ranger"]).winner === 0) w++;
      if (duel(createRng(`m${i}`), weak, weak, ["ranger", "ranger"]).winner === 0) m++;
    }
    expect(w).toBeGreaterThan(190);
    expect(m).toBeGreaterThan(70);
    expect(m).toBeLessThan(130);
  });

  it("레이팅 변동: 이기면 +, 지면 -, 강한 상대를 이길수록 크게", async () => {
    const { arenaDelta, ARENA_K } = await import("../shared/data");
    expect(arenaDelta(1000, 1000, true)).toBe(ARENA_K / 2);
    expect(arenaDelta(1000, 1000, false)).toBe(-ARENA_K / 2);
    expect(arenaDelta(1000, 1400, true)).toBeGreaterThan(arenaDelta(1000, 1000, true));
    expect(arenaDelta(1400, 1000, true)).toBeLessThan(5);
    expect(arenaDelta(1400, 1000, false)).toBeLessThan(-25);
  });
});
