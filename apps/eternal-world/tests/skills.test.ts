/**
 * 전투 스킬 (실제 PostgreSQL). TEST_DATABASE_URL 이 없으면 건너뛴다.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { combatSkillPoints, combatSkillResetCost } from "../shared/data";
import { Clock, TEST_DB, makeApp, resetDb } from "./helpers";

const run = TEST_DB ? describe : describe.skip;

run("전투 스킬", () => {
  const clock = new Clock();
  let t: Awaited<ReturnType<typeof makeApp>>;
  const call = (...a: Parameters<typeof t.call>) => t.call(...a);

  beforeAll(async () => { await resetDb(); t = await makeApp(clock); });
  afterAll(async () => { await t.app.close(); await t.db.end(); });
  beforeEach(() => { clock.ms = Date.parse("2026-06-01T03:00:00Z"); });

  let n = 0;
  async function newPlayer(opts: { level?: number; gold?: number; classId?: string } = {}) {
    const g = await call("POST", "/api/auth/guest", { body: {} });
    const name = `스킬${++n}${String(Date.now()).slice(-4)}`.slice(0, 12);
    const c = await call("POST", "/api/characters", { token: g.body.token, body: { name, classId: opts.classId ?? "warrior" } });
    expect(c.status).toBe(200);
    if (opts.level || opts.gold !== undefined) {
      await t.db.query("update ew.characters set level = coalesce($2, level), gold = coalesce($3, gold) where id = $1", [c.body.id, opts.level ?? null, opts.gold ?? null]);
    }
    return { token: g.body.token as string, charId: c.body.id as string };
  }
  const learn = (p: { token: string; charId: string }, skillId: unknown) =>
    call("POST", `/api/characters/${p.charId}/skills/learn`, { token: p.token, body: { skillId } });
  const view = async (p: { token: string; charId: string }) => (await call("GET", `/api/characters/${p.charId}`, { token: p.token })).body.character;

  it("새 캐릭터: 포인트 1, 강타 배우면 능력치 · 전투력에 반영", async () => {
    const p = await newPlayer();
    const v0 = await view(p);
    expect(v0.combatSkills).toMatchObject({ points: 1, used: 0, free: 1, levels: { w_smash: 0, w_wall: 0, w_endure: 0, w_rage: 0 } });
    const r = await learn(p, "w_smash");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ skill: "w_smash", level: 1 });
    expect(r.body.character.combatSkills).toMatchObject({ used: 1, free: 0, levels: { w_smash: 1 } });
    expect(r.body.character.derived.skills.strike.id).toBe("w_smash");
    expect(r.body.character.derived.power).toBeGreaterThan(v0.derived.power);
    const row = (await t.db.query("select power from ew.characters where id = $1", [p.charId])).rows[0];
    expect(row.power).toBe(r.body.character.derived.power);
    // 포인트 없음
    const again = await learn(p, "w_smash");
    expect(again.status).toBe(409);
    expect(again.body.error).toBe("no_skill_points");
  });

  it("오류: 다른 직업 스킬 · 요구 레벨 · 최대 레벨 · 다른 사람 캐릭터", async () => {
    const p = await newPlayer({ level: 9 });
    expect((await learn(p, "m_fireball")).body.error).toBe("bad_skill");
    expect((await learn(p, "nope")).body.error).toBe("bad_skill");
    expect((await learn(p, "w_wall")).body.error).toBe("level_too_low");
    const hi = await newPlayer({ level: 60 });
    for (let i = 0; i < 10; i++) expect((await learn(hi, "w_smash")).status).toBe(200);
    expect((await learn(hi, "w_smash")).body.error).toBe("skill_max_level");
    expect((await learn(hi, "w_wall")).status).toBe(200);
    expect((await call("POST", `/api/characters/${hi.charId}/skills/learn`, { token: p.token, body: { skillId: "w_wall" } })).status).toBe(404);
    const v = await view(hi);
    expect(v.combatSkills).toMatchObject({ points: combatSkillPoints(60), used: 11 });
  });

  it("초기화: 골드 소모 · 포인트 반환 · 골드 부족 · 배운 것 없음", async () => {
    const p = await newPlayer({ level: 20, gold: 0 });
    expect((await call("POST", `/api/characters/${p.charId}/skills/reset`, { token: p.token })).body.error).toBe("no_skills");
    await learn(p, "w_smash");
    await learn(p, "w_endure");
    const poor = await call("POST", `/api/characters/${p.charId}/skills/reset`, { token: p.token });
    expect(poor.status).toBe(409);
    expect(poor.body.error).toBe("not_enough_gold");
    await t.db.query("update ew.characters set gold = 5000 where id = $1", [p.charId]);
    const r = await call("POST", `/api/characters/${p.charId}/skills/reset`, { token: p.token });
    expect(r.status).toBe(200);
    expect(r.body.cost).toBe(combatSkillResetCost(20));
    expect(r.body.character.gold).toBe(5000 - combatSkillResetCost(20));
    expect(r.body.character.combatSkills).toMatchObject({ used: 0, free: combatSkillPoints(20) });
    expect(r.body.character.derived.skills).toBeUndefined();
    const tx = (await t.db.query("select kind, gold_delta from ew.game_transactions where character_id = $1 and kind = 'skill_reset'", [p.charId])).rows;
    expect(tx).toHaveLength(1);
    expect(Number(tx[0].gold_delta)).toBe(-combatSkillResetCost(20));
  });

  it("배우기 전 시간은 예전 능력치로 먼저 정산한다", async () => {
    const p = await newPlayer({ level: 12 });
    await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "boar" } } });
    const before = await view(p);
    clock.advance(1800);
    const r = await learn(p, "w_smash");
    expect(r.status).toBe(200);
    const after = r.body.character;
    expect(Date.parse(after.lastSettledAt)).toBeGreaterThan(Date.parse(before.lastSettledAt));
    expect(after.kills).toBeGreaterThan(before.kills);
    const seq = (await t.db.query("select count(*) n from ew.offline_rewards where character_id = $1", [p.charId])).rows[0].n;
    expect(Number(seq)).toBe(1);
  });
});
