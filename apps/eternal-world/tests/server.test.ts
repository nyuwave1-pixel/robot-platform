/**
 * 서버 통합 테스트 (실제 PostgreSQL). TEST_DATABASE_URL 이 없으면 건너뛴다.
 * 시계는 테스트가 움직인다 → 오프라인 시간 · 환불 기간을 기다리지 않고 검증한다.
 */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signBitparkToken } from "../server/auth";
import { ADMIN, BITPARK_SECRET, Clock, TEST_DB, WEBHOOK_SECRET, makeApp, resetDb } from "./helpers";

const run = TEST_DB ? describe : describe.skip;

run("ETERNAL WORLD 서버", () => {
  const clock = new Clock();
  let t: Awaited<ReturnType<typeof makeApp>>;
  const call = (...a: Parameters<typeof t.call>) => t.call(...a);

  beforeAll(async () => { await resetDb(); t = await makeApp(clock); });
  afterAll(async () => { await t.app.close(); await t.db.end(); });
  beforeEach(() => { clock.ms = Date.parse("2026-06-01T03:00:00Z"); });

  let n = 0;
  async function newPlayer(classId = "warrior", referralCode?: string) {
    const g = await call("POST", "/api/auth/guest", { body: { name: "테스터", referralCode } });
    expect(g.status).toBe(200);
    const c = await call("POST", "/api/characters", { token: g.body.token, body: { name: `용사${++n}${Date.now() % 1000}`.slice(0, 12), classId } });
    expect(c.status).toBe(200);
    const me = await call("GET", "/api/me", { token: g.body.token });
    return { token: g.body.token as string, code: g.body.guestCode as string, secret: g.body.guestSecret as string, charId: c.body.id as string, accountId: me.body.account.id as string, referralCode: me.body.account.referralCode as string };
  }

  describe("인증", () => {
    it("게스트 가입 · 코드 로그인 · 틀린 비밀값 거절", async () => {
      const p = await newPlayer();
      expect((await call("POST", "/api/auth/login", { body: { code: p.code, secret: p.secret } })).status).toBe(200);
      expect((await call("POST", "/api/auth/login", { body: { code: p.code, secret: "0".repeat(32) } })).status).toBe(401);
      expect((await call("GET", "/api/me")).status).toBe(401);
    });

    it("비트파크 토큰: 정상 로그인 · 서명 위조 · 만료 · 게스트 연결", async () => {
      const exp = Math.floor(Date.now() / 1000) + 600;
      const good = signBitparkToken({ sub: "bp-user-1", name: "비트회원", iss: "bitpark", exp }, BITPARK_SECRET);
      const r1 = await call("POST", "/api/auth/bitpark", { body: { token: good } });
      expect(r1.status).toBe(200);
      const r2 = await call("POST", "/api/auth/bitpark", { body: { token: good } });
      const a1 = await call("GET", "/api/me", { token: r1.body.token });
      const a2 = await call("GET", "/api/me", { token: r2.body.token });
      expect(a1.body.account.id).toBe(a2.body.account.id); // 같은 회원 = 같은 계정 (중복 생성 없음)
      expect(a1.body.account.kind).toBe("bitpark");
      const forged = signBitparkToken({ sub: "bp-user-1", iss: "bitpark", exp }, "wrong-secret");
      expect((await call("POST", "/api/auth/bitpark", { body: { token: forged } })).status).toBe(401);
      const expired = signBitparkToken({ sub: "bp-user-1", iss: "bitpark", exp: 1000 }, BITPARK_SECRET);
      expect((await call("POST", "/api/auth/bitpark", { body: { token: expired } })).body.error).toBe("token_expired");
      // 게스트 → 비트파크 연결: 진행(캐릭터)이 그대로 따라온다
      const g = await newPlayer();
      const link = signBitparkToken({ sub: "bp-user-2", iss: "bitpark", exp }, BITPARK_SECRET);
      expect((await call("POST", "/api/auth/link-bitpark", { token: g.token, body: { token: link } })).status).toBe(200);
      const after = await call("POST", "/api/auth/bitpark", { body: { token: link } });
      const me = await call("GET", "/api/me", { token: after.body.token });
      expect(me.body.characters.map((c: { id: string }) => c.id)).toContain(g.charId);
      // 이미 다른 계정에 연결된 회원은 다시 연결할 수 없다
      const g2 = await newPlayer();
      expect((await call("POST", "/api/auth/link-bitpark", { token: g2.token, body: { token: link } })).status).toBe(409);
    });
  });

  describe("캐릭터", () => {
    it("생성 · 이름 중복 · 직업 검증 · 계정당 3명", async () => {
      const p = await newPlayer("mage");
      const view = await call("GET", `/api/characters/${p.charId}`, { token: p.token });
      expect(view.body.character.classId).toBe("mage");
      expect(view.body.character.items[0].equippedSlot).toBe("weapon");
      expect(view.body.character.materials.potion_small).toBe(5);
      const name = view.body.character.name;
      expect((await call("POST", "/api/characters", { token: p.token, body: { name, classId: "mage" } })).body.error).toBe("name_taken");
      expect((await call("POST", "/api/characters", { token: p.token, body: { name: "새캐릭", classId: "paladin" } })).body.error).toBe("bad_class");
      expect((await call("POST", "/api/characters", { token: p.token, body: { name: "둘째캐릭", classId: "ranger" } })).status).toBe(200);
      expect((await call("POST", "/api/characters", { token: p.token, body: { name: "셋째캐릭", classId: "ranger" } })).status).toBe(200);
      expect((await call("POST", "/api/characters", { token: p.token, body: { name: "넷째캐릭", classId: "ranger" } })).body.error).toBe("character_limit");
    });

    it("다른 계정의 캐릭터는 볼 수도 바꿀 수도 없다", async () => {
      const a = await newPlayer();
      const b = await newPlayer();
      expect((await call("GET", `/api/characters/${a.charId}`, { token: b.token })).status).toBe(404);
      expect((await call("POST", `/api/characters/${a.charId}/claim`, { token: b.token })).status).toBe(404);
    });
  });

  describe("방치 성장", () => {
    it("로그아웃 상태 1시간 → 서버가 경험치 · 골드 · 재료를 정산한다", async () => {
      const p = await newPlayer();
      const s = await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "slime" } } });
      expect(s.status).toBe(200);
      clock.advance(3600);
      const r = await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token, body: { exp: 99999999, gold: 99999999 } });
      expect(r.status).toBe(200);
      const sum = r.body.summary;
      expect(sum.kills).toBeGreaterThan(100);
      expect(sum.exp).toBe(sum.kills * 11);
      expect(r.body.character.level).toBeGreaterThan(1);
      expect(r.body.character.gold).toBeLessThan(100 + sum.kills * 10); // 클라이언트가 보낸 값은 무시된다
      expect(r.body.character.quests.find((q: { id: string }) => q.id === "daily_hunt").progress).toBe(50);
      // 바로 다시 받으면 지난 정산에서 남은 자투리 시간(1분 미만)만 정산된다 — 같은 시간을 두 번 받지 않는다
      const again = await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
      expect(again.body.summary === null || again.body.summary.usedSec < 60).toBe(true);
      const third = await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
      expect(third.body.summary).toBeNull();
      const rows = (await t.db.query("select sum(used_sec)::float s, max(settled_to) t from ew.offline_rewards where character_id = $1", [p.charId])).rows[0];
      expect(rows.s).toBeLessThanOrEqual(3600 + 1e-6); // DB 의 부동소수점 합계 오차만 허용
    });

    it("동시에 여러 번 받아도 한 번만 정산된다", async () => {
      const p = await newPlayer();
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "gather", nodeId: "oak" } } });
      clock.advance(3600);
      const rs = await Promise.all(Array.from({ length: 6 }, () => call("POST", `/api/characters/${p.charId}/claim`, { token: p.token })));
      const settled = rs.filter((r) => r.body.summary);
      expect(settled.length).toBe(1);
      const rows = (await t.db.query("select count(*)::int n from ew.offline_rewards where character_id = $1", [p.charId])).rows[0].n;
      expect(rows).toBe(1);
      const view = await call("GET", `/api/characters/${p.charId}`, { token: p.token });
      expect(view.body.character.materials.oak_log).toBe(settled[0].body.summary.items.oak_log);
      expect(view.body.character.skills.woodcutting.level).toBeGreaterThan(1);
    });

    it("최대 보관 시간(8시간)을 넘은 시간은 보상에 들어가지 않는다 · 관리자가 바꿀 수 있다", async () => {
      const p = await newPlayer();
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "gather", nodeId: "meadow" } } });
      clock.advance(24 * 3600);
      const r = await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
      expect(r.body.summary.cappedSec).toBe(16 * 3600);
      expect(r.body.summary.usedSec).toBeLessThanOrEqual(8 * 3600);
      // 게임 운영자가 12시간으로 변경
      expect((await call("PUT", "/api/admin/config/offline_cap_hours", { admin: ADMIN.game, body: { value: 12 } })).status).toBe(200);
      clock.advance(24 * 3600);
      const r2 = await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
      expect(r2.body.summary.cappedSec).toBeCloseTo(12 * 3600, -2);
      await call("PUT", "/api/admin/config/offline_cap_hours", { admin: ADMIN.game, body: { value: 8 } });
    });

    it("잠긴 지역 · 잘못된 활동은 거절한다", async () => {
      const p = await newPlayer();
      const r = await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "frost_canyon", monsterId: "frost_wyrm" } } });
      expect(r.body.error).toBe("zone_locked");
    });
  });

  describe("아이템 · 제작 · 상점", () => {
    it("채집 → 제련 → 판매, 장비 장착 직업 제한", async () => {
      const p = await newPlayer("ranger");
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "gather", nodeId: "copper" } } });
      clock.advance(1800);
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "gather", nodeId: "oak" } } });
      clock.advance(1800);
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: null } });
      const before = (await call("GET", `/api/characters/${p.charId}`, { token: p.token })).body.character;
      const cr = await call("POST", `/api/characters/${p.charId}/craft`, { token: p.token, body: { recipeId: "smelt_copper", times: 10 } });
      expect(cr.status).toBe(200);
      expect(cr.body.character.materials.copper_bar).toBe(10);
      expect(cr.body.character.materials.copper_ore).toBe(before.materials.copper_ore - 20);
      // 재료가 모자라면 아무것도 바뀌지 않는다
      const fail = await call("POST", `/api/characters/${p.charId}/craft`, { token: p.token, body: { recipeId: "brew_small", times: 1 } });
      expect(fail.body.error).toBe("not_enough_materials");
      const sell = await call("POST", `/api/characters/${p.charId}/sell`, { token: p.token, body: { materials: { oak_log: 5 } } });
      expect(sell.body.gold).toBe(15);
      // 다른 직업 무기는 장착할 수 없다 (관리자 경로가 없으니 DB 에 직접 넣어 확인)
      const w = await t.db.query("insert into ew.character_items(character_id, item_id, rarity, stats, source) values ($1, 't1_warrior_weapon', 'common', '{\"atk\":6,\"def\":0,\"hp\":0,\"crit\":0}', 'test') returning id", [p.charId]);
      expect((await call("POST", `/api/characters/${p.charId}/equip`, { token: p.token, body: { itemUid: w.rows[0].id } })).body.error).toBe("wrong_class");
      const ring = await t.db.query("insert into ew.character_items(character_id, item_id, rarity, stats, source) values ($1, 't1_ring', 'rare', '{\"atk\":2,\"def\":0,\"hp\":0,\"crit\":0.01}', 'test') returning id", [p.charId]);
      const eq = await call("POST", `/api/characters/${p.charId}/equip`, { token: p.token, body: { itemUid: ring.rows[0].id } });
      expect(eq.body.character.derived.atk).toBeGreaterThan(before.derived.atk);
      // 장착 중인 장비는 팔 수 없다
      expect((await call("POST", `/api/characters/${p.charId}/sell`, { token: p.token, body: { itemUids: [ring.rows[0].id] } })).body.error).toBe("item_not_sellable");
    });

    it("능력치 배분은 레벨에 맞는 포인트까지만", async () => {
      const p = await newPlayer();
      expect((await call("POST", `/api/characters/${p.charId}/stats`, { token: p.token, body: { alloc: { str: 1 } } })).body.error).toBe("not_enough_points");
      await t.db.query("update ew.characters set level = 3 where id = $1", [p.charId]);
      const ok = await call("POST", `/api/characters/${p.charId}/stats`, { token: p.token, body: { alloc: { str: 4, vit: 2 } } });
      expect(ok.body.character.stats.str).toBe(9);
      expect(ok.body.character.freePoints).toBe(0);
    });
  });

  describe("GP 게임 포인트", () => {
    it("출석은 하루 한 번 · 퀘스트 GP · GP 상점은 같은 요청을 두 번 처리하지 않는다", async () => {
      const p = await newPlayer();
      expect((await call("POST", "/api/attendance", { token: p.token })).body.gp).toBe(10);
      expect((await call("POST", "/api/attendance", { token: p.token })).body.error).toBe("already_attended");
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "slime" } } });
      expect((await call("POST", `/api/characters/${p.charId}/quests/daily_hunt/claim`, { token: p.token })).body.error).toBe("quest_not_ready");
      clock.advance(3600);
      await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
      const q = await call("POST", `/api/characters/${p.charId}/quests/daily_hunt/claim`, { token: p.token });
      expect(q.body.gp).toBe(20);
      expect((await call("POST", `/api/characters/${p.charId}/quests/daily_hunt/claim`, { token: p.token })).body.error).toBe("quest_not_ready");
      const me = await call("GET", "/api/me", { token: p.token });
      const gp = me.body.wallet.GP;
      expect(gp).toBeGreaterThanOrEqual(30); // 출석 10 + 퀘스트 20 (+ 레벨 업적)
      const requestId = randomUUID();
      const b1 = await call("POST", `/api/characters/${p.charId}/shop`, { token: p.token, body: { shopId: "gp_potion_pack", requestId } });
      const b2 = await call("POST", `/api/characters/${p.charId}/shop`, { token: p.token, body: { shopId: "gp_potion_pack", requestId } });
      expect(b1.body.duplicate).toBe(false);
      expect(b2.body.duplicate).toBe(true);
      expect((await call("GET", "/api/me", { token: p.token })).body.wallet.GP).toBe(gp - 20);
      // 잔액이 모자라면 거절
      expect((await call("POST", `/api/characters/${p.charId}/shop`, { token: p.token, body: { shopId: "gp_iron_pack", qty: 99, requestId: randomUUID() } })).body.error).toBe("insufficient_points");
      // 다음 날 다시 출석
      clock.advance(24 * 3600);
      expect((await call("POST", "/api/attendance", { token: p.token })).status).toBe(200);
    });

    it("하루 GP 상한을 넘게 주지 않는다", async () => {
      await call("PUT", "/api/admin/config/gp_daily_cap", { admin: ADMIN.economy, body: { value: 15 } });
      const p = await newPlayer();
      await call("POST", "/api/attendance", { token: p.token }); // 10
      await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "slime" } } });
      clock.advance(3600);
      await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
      await call("POST", `/api/characters/${p.charId}/quests/daily_hunt/claim`, { token: p.token });
      expect((await call("GET", "/api/me", { token: p.token })).body.wallet.GP).toBe(15);
      await call("PUT", "/api/admin/config/gp_daily_cap", { admin: ADMIN.economy, body: { value: 300 } });
    });

    it("포인트 원장은 수정 · 삭제할 수 없다 (append-only)", async () => {
      const p = await newPlayer();
      await call("POST", "/api/attendance", { token: p.token });
      await expect(t.db.query("update ew.point_ledger set amount = 9999 where account_id = $1", [p.accountId])).rejects.toThrow(/append-only/);
      await expect(t.db.query("delete from ew.point_ledger where account_id = $1", [p.accountId])).rejects.toThrow(/append-only/);
    });
  });

  describe("SP 세일즈 포인트", () => {
    it("주문 → 환불 기간 → 확정 → 구매자 · 추천인 SP, 이후 환불하면 회수", async () => {
      const ref = await newPlayer();
      const buyer = await newPlayer("warrior", ref.referralCode);
      const o = await call("POST", "/api/admin/sales/test-order", { admin: ADMIN.sales, body: { accountId: buyer.accountId, amountKrw: 100000, orderId: "A-001" } });
      expect(o.status, JSON.stringify(o.body)).toBe(200);
      expect(o.body.event.status).toBe("pending");
      expect(o.body.event.referrer_account_id).toBe(ref.accountId);
      // 같은 주문 ID 는 한 번만
      expect((await call("POST", "/api/admin/sales/test-order", { admin: ADMIN.sales, body: { accountId: buyer.accountId, amountKrw: 100000, orderId: "A-001" } })).body.duplicate).toBe(true);
      // 환불 기간 전에는 확정 안 됨
      expect((await call("POST", `/api/admin/sales/${o.body.event.id}/confirm`, { admin: ADMIN.sales })).body.error).toBe("hold_not_over");
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.SP).toBe(0);
      clock.advance(8 * 86400);
      expect((await call("POST", "/api/admin/sales/confirm-due", { admin: ADMIN.sales })).body.confirmed).toBeGreaterThanOrEqual(1);
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.SP).toBe(500); // 0.5%
      expect((await call("GET", "/api/me", { token: ref.token })).body.wallet.SP).toBe(1000); // 1%
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.GP).toBe(0); // SP 는 GP 와 섞이지 않는다
      const sv = await call("GET", "/api/sales", { token: ref.token });
      expect(sv.body.missions.find((m: { id: string }) => m.id === "referral_purchase").status).toBe("done");
      // 확정 뒤 환불 → 회수 (반대 거래)
      const rf = await call("POST", `/api/admin/sales/${o.body.event.id}/refund`, { admin: ADMIN.sales });
      expect(rf.body.clawedBack).toBe(1500);
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.SP).toBe(0);
      const led = await call("GET", "/api/wallet/ledger?currency=SP", { token: ref.token });
      expect(led.body.entries.map((e: { amount: number }) => e.amount)).toEqual([-1000, 1000]);
      expect(led.body.entries[0].reverses_id).toBe(led.body.entries[1].id);
      expect(led.body.entries.every((e: { test_mode: boolean }) => e.test_mode)).toBe(true);
      // 두 번 환불해도 한 번만 회수
      expect((await call("POST", `/api/admin/sales/${o.body.event.id}/refund`, { admin: ADMIN.sales })).body.clawedBack).toBe(0);
    });

    it("확정 전 환불은 SP 없이 끝난다 · 회수할 SP 가 이미 쓰였으면 음수(회수 대기)", async () => {
      const buyer = await newPlayer();
      const o = await call("POST", "/api/admin/sales/test-order", { admin: ADMIN.sales, body: { accountId: buyer.accountId, amountKrw: 20000, orderId: "B-001" } });
      await call("POST", `/api/admin/sales/${o.body.event.id}/refund`, { admin: ADMIN.sales });
      clock.advance(8 * 86400);
      await call("POST", "/api/admin/sales/confirm-due", { admin: ADMIN.sales });
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.SP).toBe(0);
      const o2 = await call("POST", "/api/admin/sales/test-order", { admin: ADMIN.sales, body: { accountId: buyer.accountId, amountKrw: 200000, orderId: "B-002" } });
      await call("POST", `/api/admin/sales/${o2.body.event.id}/confirm`, { admin: ADMIN.sales, body: { force: true } });
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.SP).toBe(1000);
      await call("POST", "/api/admin/points/adjust", { admin: ADMIN.economy, body: { accountId: buyer.accountId, currency: "SP", amount: -800, reason: "혜택 사용 (테스트)", requestId: randomUUID() } });
      await call("POST", `/api/admin/sales/${o2.body.event.id}/refund`, { admin: ADMIN.sales });
      expect((await call("GET", "/api/me", { token: buyer.token })).body.wallet.SP).toBe(-800);
    });

    it("비트파크 주문 웹훅: 서명 확인 · 회원 연결 · 환불", async () => {
      const exp = Math.floor(Date.now() / 1000) + 600;
      const login = await call("POST", "/api/auth/bitpark", { body: { token: signBitparkToken({ sub: "bp-buyer-9", iss: "bitpark", exp }, BITPARK_SECRET) } });
      const send = (payload: object, secret = WEBHOOK_SECRET) => {
        const raw = JSON.stringify(payload);
        return call("POST", "/api/sales/webhook", { body: raw, headers: { "x-bitpark-signature": createHmac("sha256", secret).update(raw).digest("hex") } });
      };
      const paid = { event: "order.paid", orderId: "BP-777", bitparkUserId: "bp-buyer-9", product: "UNI&CORE 크림", amountKrw: 40000, orderedAt: clock.now().toISOString() };
      expect((await send(paid, "forged")).status).toBe(401);
      const r = await send(paid);
      expect(r.body.status).toBe("pending");
      expect((await send(paid)).body.duplicate).toBe(true);
      const unknown = await send({ ...paid, orderId: "BP-778", bitparkUserId: "nobody" });
      expect(unknown.body.status).toBe("rejected");
      const rf = await send({ event: "order.refunded", orderId: "BP-777" });
      expect(rf.body.status).toBe("refunded");
      const sv = await call("GET", "/api/sales", { token: login.body.token });
      expect(sv.body.events[0].status).toBe("refunded");
    });

    it("자기 자신은 추천인이 될 수 없다 (DB 제약)", async () => {
      const p = await newPlayer();
      await expect(t.db.query("update ew.accounts set referred_by = id where id = $1", [p.accountId])).rejects.toThrow();
    });
  });

  describe("관리자 권한 · 감사 로그", () => {
    it("역할별 권한을 지키고, 모든 변경을 기록한다", async () => {
      const p = await newPlayer();
      expect((await call("GET", "/api/admin/dashboard")).status).toBe(401);
      expect((await call("GET", "/api/admin/dashboard", { admin: ADMIN.support })).status).toBe(200);
      expect((await call("POST", "/api/admin/points/adjust", { admin: ADMIN.support, body: { accountId: p.accountId, currency: "GP", amount: 100, reason: "x", requestId: randomUUID() } })).status).toBe(403);
      expect((await call("PUT", "/api/admin/config/offline_cap_hours", { admin: ADMIN.sales, body: { value: 10 } })).status).toBe(403);
      expect((await call("PUT", "/api/admin/config/offline_cap_hours", { admin: ADMIN.game, body: { value: 99 } })).body.error).toBe("out_of_range");
      expect((await call("POST", "/api/admin/sales/test-order", { admin: ADMIN.game, body: {} })).status).toBe(403);
      expect((await call("GET", "/api/admin/audit", { admin: ADMIN.sales })).status).toBe(403);
      const adj = await call("POST", "/api/admin/points/adjust", { admin: ADMIN.economy, body: { accountId: p.accountId, currency: "GP", amount: 50, reason: "이벤트 보상", requestId: "req-abc-123" } });
      expect(adj.status).toBe(200);
      expect((await call("POST", "/api/admin/points/adjust", { admin: ADMIN.economy, body: { accountId: p.accountId, currency: "GP", amount: 50, reason: "이벤트 보상", requestId: "req-abc-123" } })).body.duplicate).toBe(true);
      expect((await call("GET", "/api/me", { token: p.token })).body.wallet.GP).toBe(50);
      // 계정 정지 → 세션 무효
      expect((await call("POST", `/api/admin/accounts/${p.accountId}/status`, { admin: ADMIN.support, body: { status: "suspended", reason: "테스트" } })).status).toBe(200);
      expect((await call("GET", "/api/me", { token: p.token })).status).toBe(401);
      const logs = await call("GET", "/api/admin/audit", { admin: ADMIN.super });
      const actions = logs.body.logs.map((l: { action: string }) => l.action);
      expect(actions).toEqual(expect.arrayContaining(["points.adjust", "account.status", "config.update"]));
    });
  });

  it("서버를 다시 시작해도 진행이 그대로 남는다", async () => {
    const p = await newPlayer();
    await call("POST", `/api/characters/${p.charId}/activity`, { token: p.token, body: { activity: { type: "hunt", zoneId: "aether_plains", monsterId: "slime" } } });
    clock.advance(1800);
    const before = (await call("POST", `/api/characters/${p.charId}/claim`, { token: p.token })).body.character;
    clock.advance(1800);
    // 새 서버 인스턴스 (새 연결 풀)
    const t2 = await makeApp(clock);
    const after = await t2.call("POST", `/api/characters/${p.charId}/claim`, { token: p.token });
    expect(after.body.character.level).toBeGreaterThanOrEqual(before.level);
    expect(after.body.summary.kills).toBeGreaterThan(0);
    await t2.app.close();
    await t2.db.end();
  });
});
