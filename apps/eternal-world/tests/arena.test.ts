/**
 * 아레나 (실제 PostgreSQL). TEST_DATABASE_URL 이 없으면 건너뛴다.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ARENA_SAME_TARGET_PER_DAY, arenaGold } from "../shared/data";
import { createRng, duel } from "../shared/engine";
import { Clock, TEST_DB, makeApp, resetDb } from "./helpers";

const run = TEST_DB ? describe : describe.skip;

run("아레나", () => {
  const clock = new Clock();
  let t: Awaited<ReturnType<typeof makeApp>>;
  const call = (...a: Parameters<typeof t.call>) => t.call(...a);

  beforeAll(async () => { await resetDb(); t = await makeApp(clock); });
  afterAll(async () => { await t.app.close(); await t.db.end(); });
  beforeEach(() => { clock.ms = Date.parse("2026-06-01T03:00:00Z"); });

  let n = 0;
  async function newPlayer(opts: { level?: number; classId?: string; token?: string } = {}) {
    const token = opts.token ?? (await call("POST", "/api/auth/guest", { body: {} })).body.token;
    const name = `투사${++n}${String(Date.now()).slice(-4)}`.slice(0, 12);
    const c = await call("POST", "/api/characters", { token, body: { name, classId: opts.classId ?? "warrior" } });
    expect(c.status).toBe(200);
    await t.db.query("update ew.characters set level = $2, gold = 0 where id = $1", [c.body.id, opts.level ?? 20]);
    return { token: token as string, charId: c.body.id as string, name };
  }
  const fight = (p: { token: string; charId: string }, targetId: unknown) =>
    call("POST", `/api/characters/${p.charId}/arena/challenge`, { token: p.token, body: { targetId } });
  const info = async (p: { token: string; charId: string }) => (await call("GET", `/api/characters/${p.charId}/arena`, { token: p.token })).body;

  it("도전: 레이팅 증감이 대칭 · 골드 보상 · 기록 저장 · 시드로 재현", async () => {
    const a = await newPlayer({ level: 25 });
    const b = await newPlayer({ level: 25, classId: "mage" });
    const r = await fight(a, b.charId);
    expect(r.status).toBe(200);
    const { win, delta, gold } = r.body;
    expect(Math.abs(delta)).toBe(16);
    expect(delta > 0).toBe(win);
    expect(gold).toBe(arenaGold(25, win));
    expect(r.body.character.gold).toBe(gold);
    const ra = await info(a), rb = await info(b);
    expect(ra.rating).toBe(1000 + delta);
    expect(rb.rating).toBe(1000 - delta);
    expect(ra.wins + ra.losses).toBe(1);
    expect(rb.wins + rb.losses).toBe(1);
    expect(rb.recent[0]).toMatchObject({ attack: false, win: !win, delta: -delta, gold: 0 });
    expect(ra.recent[0]).toMatchObject({ attack: true, win, delta, gold });
    // 저장된 시드와 능력치로 같은 결과
    const row = (await t.db.query("select seed, result from ew.arena_battles where id = $1", [r.body.battleId])).rows[0];
    const ch = async (id: string) => (await call("GET", `/api/characters/${id}`, { token: id === a.charId ? a.token : b.token })).body.character.derived;
    expect(duel(createRng(`arena:${row.seed}`), await ch(a.charId), await ch(b.charId), ["warrior", "mage"])).toEqual(row.result);
    // 랭킹에 보인다
    const rank = (await call("GET", "/api/arena/ranking")).body.ranking;
    expect(rank.some((x: { id: string }) => x.id === a.charId)).toBe(true);
  });

  it("오류: 레벨 미달 · 없는 상대 · 내 계정 캐릭터 · 정지 계정 · 다른 사람 캐릭터로 도전", async () => {
    const low = await newPlayer({ level: 5 });
    const a = await newPlayer({ level: 20 });
    expect((await fight(low, a.charId)).body.error).toBe("level_too_low");
    expect((await fight(a, low.charId)).body.error).toBe("arena_bad_target");
    expect((await fight(a, "00000000-0000-0000-0000-000000000000")).body.error).toBe("arena_bad_target");
    expect((await fight(a, "x")).status).toBe(404);
    const alt = await newPlayer({ level: 20, token: a.token });
    expect((await fight(a, alt.charId)).body.error).toBe("arena_self");
    const banned = await newPlayer({ level: 20 });
    await t.db.query("update ew.accounts set status = 'suspended' where id = (select account_id from ew.characters where id = $1)", [banned.charId]);
    expect((await fight(a, banned.charId)).body.error).toBe("arena_bad_target");
    const other = await newPlayer({ level: 20 });
    expect((await call("POST", `/api/characters/${a.charId}/arena/challenge`, { token: other.token, body: { targetId: other.charId } })).status).toBe(404);
    // 상대 목록에 내 계정 · 레벨 미달 · 정지 계정은 없다
    const ops = (await info(a)).opponents.map((o: { id: string }) => o.id);
    expect(ops).not.toContain(alt.charId);
    expect(ops).not.toContain(low.charId);
    expect(ops).not.toContain(banned.charId);
    expect(ops.length).toBeGreaterThan(0);
  });

  it("하루 도전 횟수 · 같은 상대 제한 · 다음 날 초기화 · 운영 설정", async () => {
    const a = await newPlayer({ level: 30 });
    const targets = await Promise.all([1, 2, 3].map(() => newPlayer({ level: 30 })));
    for (let i = 0; i < ARENA_SAME_TARGET_PER_DAY; i++) expect((await fight(a, targets[0].charId)).status).toBe(200);
    expect((await fight(a, targets[0].charId)).body.error).toBe("arena_same_target");
    expect((await fight(a, targets[1].charId)).status).toBe(200);
    expect((await fight(a, targets[1].charId)).status).toBe(200);
    expect((await fight(a, targets[2].charId)).status).toBe(200);
    const over = await fight(a, targets[2].charId);
    expect(over.status).toBe(409);
    expect(over.body.error).toBe("no_arena_entries");
    expect(await info(a)).toMatchObject({ entriesPerDay: 5, used: 5, left: 0 });
    clock.advance(24 * 3600);
    expect((await fight(a, targets[0].charId)).status).toBe(200);
    // 운영 설정
    const put = await call("PUT", "/api/admin/config/arena_daily_entries", { admin: "game-key-0123456789abcdef", body: { value: 1 } });
    expect(put.status).toBe(200);
    expect((await fight(a, targets[1].charId)).body.error).toBe("no_arena_entries");
    await call("PUT", "/api/admin/config/arena_daily_entries", { admin: "game-key-0123456789abcdef", body: { value: 5 } });
  });

  it("서로 동시에 도전해도 교착 없이 둘 다 처리", async () => {
    const a = await newPlayer({ level: 30 });
    const b = await newPlayer({ level: 30 });
    const [x, y] = await Promise.all([fight(a, b.charId), fight(b, a.charId)]);
    expect(x.status).toBe(200);
    expect(y.status).toBe(200);
    const ra = await info(a), rb = await info(b);
    expect(ra.rating + rb.rating).toBe(2000);
    expect(ra.wins + ra.losses).toBe(2);
  });
});
