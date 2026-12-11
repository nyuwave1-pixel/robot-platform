/** HTTP API (Fastify). 게임 상태를 바꾸는 값은 모두 서버가 계산한다. */
import Fastify, { FastifyReply, FastifyRequest } from "fastify";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AdminRole, ServerConfig } from "./config";
import type { Db } from "./db";
import { GameError, tx } from "./db";
import * as auth from "./auth";
import * as game from "./game";
import * as sales from "./sales";
import * as guild from "./guild";
import * as dungeon from "./dungeon";
import * as pets from "./pets";
import * as skills from "./skills";
import * as arena from "./arena";
import { bossView, ensureBoss } from "./boss";
import { post, reverse } from "./ledger";
import { SETTINGS, canEditSetting, loadSettings, validateSetting } from "./settings";
import { attachPresence } from "./presence";

declare module "fastify" {
  interface FastifyRequest { rawBody?: string; account?: auth.Account; adminRole?: AdminRole }
}

export interface Limits { ipPerMin: number; accountPerMin: number; guestPerHour: number; loginPer10Min: number }
export const DEFAULT_LIMITS: Limits = { ipPerMin: 300, accountPerMin: 120, guestPerHour: 10, loginPer10Min: 20 };
export interface AppDeps { db: Db; config: ServerConfig; clock?: game.Clock; serveClient?: boolean; limits?: Partial<Limits> }

// ───────── 간단한 요청 제한 (단일 서버용 · 여러 대면 Redis 로 옮긴다) ─────────
class RateLimiter {
  private hits = new Map<string, { n: number; reset: number }>();
  check(key: string, limit: number, windowMs: number, now = Date.now()) {
    const h = this.hits.get(key);
    if (!h || h.reset <= now) { this.hits.set(key, { n: 1, reset: now + windowMs }); return true; }
    h.n++;
    if (this.hits.size > 50_000) for (const [k, v] of this.hits) if (v.reset <= now) this.hits.delete(k);
    return h.n <= limit;
  }
}

export async function buildApp(deps: AppDeps) {
  const { db, config } = deps;
  const clock: game.Clock = deps.clock ?? (() => new Date());
  const app = Fastify({ logger: false, trustProxy: config.trustProxy, bodyLimit: 64 * 1024 });
  const limiter = new RateLimiter();
  const L: Limits = { ...DEFAULT_LIMITS, ...deps.limits };

  // 웹훅 서명 확인을 위해 원문을 남긴다
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    (req as FastifyRequest).rawBody = body as string;
    if (!body) return done(null, {});
    try { done(null, JSON.parse(body as string)); } catch { done(new GameError("bad_json"), undefined); }
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof GameError) return reply.status(err.status).send({ error: err.code });
    const e = err as { statusCode?: number; code?: string };
    if (e.statusCode && e.statusCode < 500) return reply.status(e.statusCode).send({ error: e.code ?? "bad_request" });
    console.error(err);
    return reply.status(500).send({ error: "server_error" });
  });

  app.addHook("onRequest", async (req, reply) => {
    if (!req.url.startsWith("/api/")) return;
    if (!limiter.check(`ip:${req.ip}`, L.ipPerMin, 60_000)) return reply.status(429).send({ error: "rate_limited" });
    reply.header("cache-control", "no-store");
  });

  const bearer = (req: FastifyRequest) => {
    const h = req.headers.authorization;
    return h?.startsWith("Bearer ") ? h.slice(7) : undefined;
  };
  const requireAccount = async (req: FastifyRequest) => {
    const a = await auth.accountFromToken(db, bearer(req));
    if (!a) throw new GameError("unauthorized", 401);
    if (a.status !== "active") throw new GameError("account_suspended", 403);
    if (!limiter.check(`acct:${a.id}`, L.accountPerMin, 60_000)) throw new GameError("rate_limited", 429);
    req.account = a;
    return a;
  };
  const body = (req: FastifyRequest) => (req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {});
  const charId = (req: FastifyRequest) => (req.params as { id: string }).id;

  // ───────── 공개 ─────────
  app.get("/api/health", async () => ({ ok: true, time: clock().toISOString() }));
  app.get("/api/meta", async () => {
    const s = await loadSettings(db);
    return { offlineCapHours: s.offline_cap_hours, gpDailyCap: s.gp_daily_cap, bitparkLogin: !!config.bitparkJwtSecret, salesTestMode: config.salesTestMode };
  });
  app.get("/api/rankings", async () => game.rankings(db));

  // ───────── 인증 ─────────
  app.post("/api/auth/guest", async (req) => {
    if (!limiter.check(`guest:${req.ip}`, L.guestPerHour, 60 * 60_000)) throw new GameError("rate_limited", 429);
    const b = body(req);
    const r = await auth.createGuest(db, b.name, b.referralCode);
    return { token: r.token, guestCode: r.code, guestSecret: r.secret };
  });
  app.post("/api/auth/login", async (req) => {
    if (!limiter.check(`login:${req.ip}`, L.loginPer10Min, 10 * 60_000)) throw new GameError("rate_limited", 429);
    const b = body(req);
    return auth.loginGuest(db, b.code, b.secret);
  });
  app.post("/api/auth/bitpark", async (req) => {
    if (!limiter.check(`login:${req.ip}`, L.loginPer10Min, 10 * 60_000)) throw new GameError("rate_limited", 429);
    const b = body(req);
    const claims = auth.verifyBitparkToken(String(b.token ?? ""), config.bitparkJwtSecret, config.bitparkJwtIssuer);
    const r = await auth.loginBitpark(db, claims, b.referralCode);
    return { token: r.token };
  });
  app.post("/api/auth/link-bitpark", async (req) => {
    const a = await requireAccount(req);
    const claims = auth.verifyBitparkToken(String(body(req).token ?? ""), config.bitparkJwtSecret, config.bitparkJwtIssuer);
    return auth.linkBitpark(db, a.id, claims);
  });
  app.post("/api/auth/logout", async (req) => {
    const t = bearer(req);
    if (t) await auth.logout(db, t);
    return { ok: true };
  });

  // ───────── 계정 ─────────
  app.get("/api/me", async (req) => game.accountView(db, (await requireAccount(req)).id, clock()));
  app.post("/api/attendance", async (req) => game.attend(db, (await requireAccount(req)).id, clock));
  app.get("/api/wallet/ledger", async (req) => {
    const a = await requireAccount(req);
    const q = req.query as { currency?: string };
    const cur = q.currency === "SP" ? "SP" : "GP";
    const rows = (await db.query(
      "select id, amount, balance_after, reason, ref_type, ref_id, reverses_id, test_mode, created_at from point_ledger where account_id = $1 and currency = $2 order by id desc limit 100",
      [a.id, cur],
    )).rows;
    return { currency: cur, entries: rows.map((r) => ({ ...r, id: Number(r.id), amount: Number(r.amount), balance_after: Number(r.balance_after), reverses_id: r.reverses_id === null ? null : Number(r.reverses_id) })) };
  });
  app.get("/api/sales", async (req) => sales.salesView(db, (await requireAccount(req)).id));

  // ───────── 캐릭터 ─────────
  app.post("/api/characters", async (req) => {
    const a = await requireAccount(req);
    const b = body(req);
    return game.createCharacter(db, a.id, b.name, b.classId, clock());
  });
  app.get("/api/characters/:id", async (req) => {
    const a = await requireAccount(req);
    const now = clock();
    return tx(db, async (c) => ({ character: await game.characterView(c, a.id, charId(req), now, await loadSettings(c)) }));
  });
  app.post("/api/characters/:id/claim", async (req) => game.claim(db, (await requireAccount(req)).id, charId(req), clock));
  app.post("/api/characters/:id/activity", async (req) => game.setActivity(db, (await requireAccount(req)).id, charId(req), body(req).activity ?? null, clock));
  app.post("/api/characters/:id/stats", async (req) => game.allocateStats(db, (await requireAccount(req)).id, charId(req), body(req).alloc, clock));
  app.post("/api/characters/:id/equip", async (req) => game.equip(db, (await requireAccount(req)).id, charId(req), body(req).itemUid, clock));
  app.post("/api/characters/:id/unequip", async (req) => game.unequip(db, (await requireAccount(req)).id, charId(req), body(req).slot, clock));
  app.post("/api/characters/:id/lock", async (req) => game.setLock(db, (await requireAccount(req)).id, charId(req), body(req).itemUid, body(req).locked, clock));
  app.post("/api/characters/:id/sell", async (req) => game.sell(db, (await requireAccount(req)).id, charId(req), body(req), clock));
  app.post("/api/characters/:id/craft", async (req) => game.craft(db, (await requireAccount(req)).id, charId(req), body(req).recipeId, body(req).times, clock));
  app.post("/api/characters/:id/shop", async (req) => {
    const b = body(req);
    return game.buy(db, (await requireAccount(req)).id, charId(req), b.shopId, b.qty, b.requestId, clock);
  });
  app.post("/api/characters/:id/enhance", async (req) => game.enhance(db, (await requireAccount(req)).id, charId(req), body(req).itemUid, clock));

  // ───────── 던전 · 펫 ─────────
  app.get("/api/characters/:id/dungeons", async (req) => dungeon.dungeonInfo(db, (await requireAccount(req)).id, charId(req), clock));
  app.post("/api/characters/:id/dungeons/:dungeon/enter", async (req) =>
    dungeon.enterDungeon(db, (await requireAccount(req)).id, charId(req), (req.params as { dungeon: string }).dungeon, clock));
  app.get("/api/arena/ranking", async () => arena.arenaRanking(db));
  app.get("/api/characters/:id/arena", async (req) => arena.arenaInfo(db, (await requireAccount(req)).id, charId(req), clock));
  app.post("/api/characters/:id/arena/challenge", async (req) => arena.challenge(db, (await requireAccount(req)).id, charId(req), body(req).targetId, clock));
  app.post("/api/characters/:id/skills/learn", async (req) => skills.learnSkill(db, (await requireAccount(req)).id, charId(req), body(req).skillId, clock));
  app.post("/api/characters/:id/skills/reset", async (req) => skills.resetSkills(db, (await requireAccount(req)).id, charId(req), clock));
  app.post("/api/characters/:id/pets/hatch", async (req) => pets.hatchEgg(db, (await requireAccount(req)).id, charId(req), clock));
  app.post("/api/characters/:id/pets/:pet/active", async (req) =>
    pets.setActivePet(db, (await requireAccount(req)).id, charId(req), (req.params as { pet: string }).pet, body(req).active, clock));
  app.post("/api/characters/:id/pets/:pet/feed", async (req) =>
    pets.feedPet(db, (await requireAccount(req)).id, charId(req), (req.params as { pet: string }).pet, body(req).materials, clock));

  // ───────── 길드 ─────────
  app.get("/api/guilds", async (req) => { await requireAccount(req); return guild.listGuilds(db, (req.query as { q?: string }).q); });
  app.get("/api/characters/:id/guild", async (req) => {
    const a = await requireAccount(req);
    return tx(db, async (c) => {
      if (!(await c.query("select 1 from characters where id = $1 and account_id = $2", [charId(req), a.id])).rowCount) throw new GameError("character_not_found", 404);
      return guild.guildView(c, charId(req), clock());
    });
  });
  app.post("/api/characters/:id/guild/create", async (req) => guild.createGuild(db, (await requireAccount(req)).id, charId(req), body(req).name, clock));
  app.post("/api/characters/:id/guild/join", async (req) => guild.joinGuild(db, (await requireAccount(req)).id, charId(req), body(req).guildId, clock));
  app.post("/api/characters/:id/guild/leave", async (req) => guild.leaveGuild(db, (await requireAccount(req)).id, charId(req), clock));
  app.post("/api/characters/:id/guild/kick", async (req) => guild.kickMember(db, (await requireAccount(req)).id, charId(req), body(req).characterId, clock));
  app.post("/api/characters/:id/guild/role", async (req) => guild.setRole(db, (await requireAccount(req)).id, charId(req), body(req).characterId, body(req).role, clock));
  app.post("/api/characters/:id/guild/notice", async (req) => guild.setNotice(db, (await requireAccount(req)).id, charId(req), body(req).text, clock));
  app.post("/api/characters/:id/guild/donate", async (req) => guild.donate(db, (await requireAccount(req)).id, charId(req), body(req).gold, clock));

  // ───────── 월드 보스 ─────────
  app.get("/api/boss", async (req) => {
    const a = await requireAccount(req);
    const cid = (req.query as { characterId?: string }).characterId;
    return tx(db, async (c) => {
      let own: string | null = null;
      if (typeof cid === "string" && /^[0-9a-f-]{36}$/.test(cid) && (await c.query("select 1 from characters where id = $1 and account_id = $2", [cid, a.id])).rowCount) own = cid;
      return bossView(c, clock(), await loadSettings(c), own);
    });
  });
  app.post("/api/characters/:id/boss/claim", async (req) => game.claimBossRewards(db, (await requireAccount(req)).id, charId(req), clock));

  app.post("/api/characters/:id/quests/:quest/claim", async (req) => game.claimQuest(db, (await requireAccount(req)).id, charId(req), (req.params as { quest: string }).quest, clock));

  // ───────── 비트파크 주문 웹훅 ─────────
  app.post("/api/sales/webhook", async (req, reply) => {
    if (!sales.verifyWebhookSignature(req.rawBody ?? "", req.headers["x-bitpark-signature"], config.salesWebhookSecret)) {
      return reply.status(401).send({ error: "bad_signature" });
    }
    const b = body(req);
    const orderId = sales.cleanOrderId(b.orderId);
    const now = clock();
    if (b.event === "order.paid") {
      const userId = typeof b.bitparkUserId === "string" ? b.bitparkUserId : "";
      const acc = userId ? (await db.query("select id from accounts where bitpark_user_id = $1", [userId])).rows[0] : undefined;
      const orderedAt = typeof b.orderedAt === "string" && !isNaN(Date.parse(b.orderedAt)) ? new Date(b.orderedAt) : now;
      const r = await tx(db, (c) => sales.recordOrder(c, {
        orderId, buyerAccountId: acc?.id ?? null, product: String(b.product ?? "unknown"), amountKrw: Number(b.amountKrw), orderedAt: orderedAt > now ? now : orderedAt,
        source: "webhook", testMode: false,
      }, now));
      await audit(db, "webhook:bitpark", "sales.order_paid", orderId, { status: r.event.status, duplicate: r.duplicate }, req.ip);
      return { ok: true, status: r.event.status, duplicate: r.duplicate };
    }
    if (b.event === "order.refunded" || b.event === "order.cancelled") {
      const r = await tx(db, (c) => sales.refundOrder(c, orderId, now, "webhook:bitpark"));
      await audit(db, "webhook:bitpark", "sales.order_refunded", orderId, { clawedBack: r.clawedBack, duplicate: r.duplicate }, req.ip);
      return { ok: true, status: "refunded", clawedBack: r.clawedBack };
    }
    throw new GameError("bad_event");
  });

  // ───────── 관리자 ─────────
  const requireAdmin = (roles: AdminRole[] | "any") => async (req: FastifyRequest, reply: FastifyReply) => {
    const key = req.headers["x-admin-key"];
    const role = typeof key === "string" ? config.adminKeys.get(key) : undefined;
    if (!role) return reply.status(401).send({ error: "admin_unauthorized" });
    if (roles !== "any" && role !== "super" && !roles.includes(role)) return reply.status(403).send({ error: "admin_forbidden" });
    req.adminRole = role;
  };
  const actor = (req: FastifyRequest) => `admin:${req.adminRole}`;

  app.get("/api/admin/whoami", { preHandler: requireAdmin("any") }, async (req) => ({ role: req.adminRole }));
  app.get("/api/admin/dashboard", { preHandler: requireAdmin("any") }, async () => {
    const now = clock();
    const q = async (sql: string, p: unknown[] = []) => (await db.query(sql, p)).rows[0];
    const day = new Date(now.getTime() - 86400_000);
    const month = new Date(now.getTime() - 30 * 86400_000);
    return {
      accounts: Number((await q("select count(*) n from accounts")).n),
      characters: Number((await q("select count(*) n from characters")).n),
      dau: Number((await q("select count(*) n from accounts where last_login_at >= $1", [day])).n),
      mau: Number((await q("select count(*) n from accounts where last_login_at >= $1", [month])).n),
      activeNow: Number((await q("select count(*) n from characters where activity is not null")).n),
      settlements24h: Number((await q("select count(*) n from offline_rewards where created_at >= $1", [day])).n),
      gold: await q("select coalesce(sum(gold_delta) filter (where gold_delta > 0), 0)::bigint created, coalesce(-sum(gold_delta) filter (where gold_delta < 0), 0)::bigint burned from game_transactions where created_at >= $1", [day]),
      points: (await db.query("select currency, test_mode, coalesce(sum(amount) filter (where amount > 0), 0)::bigint issued, coalesce(-sum(amount) filter (where amount < 0), 0)::bigint spent from point_ledger where created_at >= $1 group by currency, test_mode", [day])).rows,
      sales: (await db.query("select status, test_mode, count(*)::int n, coalesce(sum(amount_krw), 0)::bigint amount from sales_events group by status, test_mode")).rows,
      levels: (await db.query("select level / 10 * 10 as band, count(*)::int n from characters group by 1 order by 1")).rows,
    };
  });

  app.get("/api/admin/config", { preHandler: requireAdmin("any") }, async (req) => {
    const s = await loadSettings(db);
    return { settings: Object.entries(SETTINGS).map(([k, d]) => ({ key: k, label: d.label, value: (s as Record<string, unknown>)[k], def: d.def, editable: canEditSetting(req.adminRole!, k) })) };
  });
  app.put("/api/admin/config/:key", { preHandler: requireAdmin("any") }, async (req) => {
    const key = (req.params as { key: string }).key;
    if (!canEditSetting(req.adminRole!, key)) throw new GameError("admin_forbidden", 403);
    const value = validateSetting(key, body(req).value);
    await db.query("insert into game_config(key, value, updated_by, updated_at) values ($1, $2, $3, now()) on conflict (key) do update set value = $2, updated_by = $3, updated_at = now()", [key, JSON.stringify(value), actor(req)]);
    await audit(db, actor(req), "config.update", key, { value }, req.ip);
    return { ok: true, key, value };
  });

  app.get("/api/admin/accounts", { preHandler: requireAdmin("any") }, async (req) => {
    const qs = String((req.query as { q?: string }).q ?? "").slice(0, 40);
    const rows = (await db.query(
      `select a.id, a.kind, a.display_name, a.guest_code, a.referral_code, a.status, a.created_at, a.last_login_at,
              (select coalesce(json_agg(json_build_object('id', c.id, 'name', c.name, 'level', c.level, 'classId', c.class_id, 'gold', c.gold)), '[]') from characters c where c.account_id = a.id) characters,
              (select coalesce(json_object_agg(w.currency, w.balance), '{}') from point_wallets w where w.account_id = a.id) wallet
         from accounts a
        where $1 = '' or a.display_name ilike '%' || $1 || '%' or a.guest_code = upper($1) or a.referral_code = upper($1) or a.id::text = $1
           or exists (select 1 from characters c where c.account_id = a.id and c.name ilike '%' || $1 || '%')
        order by a.created_at desc limit 50`,
      [qs],
    )).rows;
    return { accounts: rows };
  });
  app.post("/api/admin/accounts/:id/status", { preHandler: requireAdmin(["support"]) }, async (req) => {
    const id = (req.params as { id: string }).id;
    const status = body(req).status === "suspended" ? "suspended" : "active";
    const r = await db.query("update accounts set status = $2 where id::text = $1 returning id", [id, status]);
    if (!r.rowCount) throw new GameError("account_not_found", 404);
    if (status === "suspended") await db.query("delete from sessions where account_id = $1", [id]);
    await audit(db, actor(req), "account.status", id, { status, reason: String(body(req).reason ?? "").slice(0, 200) }, req.ip);
    return { ok: true, status };
  });

  app.post("/api/admin/points/adjust", { preHandler: requireAdmin(["economy"]) }, async (req) => {
    const b = body(req);
    const currency = b.currency === "SP" ? "SP" : b.currency === "GP" ? "GP" : null;
    const amount = Number(b.amount);
    const reason = String(b.reason ?? "").trim().slice(0, 200);
    if (!currency || !Number.isSafeInteger(amount) || amount === 0 || Math.abs(amount) > 1_000_000) throw new GameError("bad_amount");
    if (!reason) throw new GameError("reason_required");
    if (typeof b.requestId !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(b.requestId)) throw new GameError("bad_request_id");
    const accountId = String(b.accountId ?? "");
    const r = await tx(db, async (c) => {
      if (!(await c.query("select 1 from accounts where id::text = $1", [accountId])).rowCount) throw new GameError("account_not_found", 404);
      return post(c, { accountId, currency, amount, reason: "admin_adjust", idempotencyKey: `admin:${b.requestId}`, refType: "admin_note", refId: reason, actor: actor(req), at: clock() });
    });
    await audit(db, actor(req), "points.adjust", accountId, { currency, amount, reason, entry: r.entry.id, duplicate: r.duplicate }, req.ip);
    return r;
  });
  app.post("/api/admin/points/:entry/reverse", { preHandler: requireAdmin(["economy"]) }, async (req) => {
    const id = Number((req.params as { entry: string }).entry);
    if (!Number.isSafeInteger(id)) throw new GameError("entry_not_found", 404);
    const r = await tx(db, (c) => reverse(c, id, "admin_reversal", actor(req), clock()));
    await audit(db, actor(req), "points.reverse", String(id), { entry: r.entry.id, duplicate: r.duplicate, reason: String(body(req).reason ?? "").slice(0, 200) }, req.ip);
    return r;
  });
  app.get("/api/admin/ledger", { preHandler: requireAdmin(["economy", "sales", "support"]) }, async (req) => {
    const q = req.query as { accountId?: string };
    const rows = (await db.query(
      "select l.*, a.display_name from point_ledger l join accounts a on a.id = l.account_id where ($1 = '' or l.account_id::text = $1) order by l.id desc limit 200",
      [q.accountId ?? ""],
    )).rows;
    return { entries: rows };
  });

  app.get("/api/admin/sales", { preHandler: requireAdmin(["sales"]) }, async () => {
    const rows = (await db.query(
      `select s.*, b.display_name buyer_name, r.display_name referrer_name from sales_events s
         left join accounts b on b.id = s.buyer_account_id left join accounts r on r.id = s.referrer_account_id
        order by s.created_at desc limit 200`,
    )).rows;
    return { events: rows, testMode: config.salesTestMode };
  });
  app.post("/api/admin/sales/test-order", { preHandler: requireAdmin(["sales"]) }, async (req) => {
    if (!config.salesTestMode) throw new GameError("test_mode_disabled", 403);
    const b = body(req);
    const now = clock();
    const accountId = String(b.accountId ?? "");
    const orderId = `TEST-${sales.cleanOrderId(String(b.orderId ?? `${now.getTime()}${Math.floor(Math.random() * 1000)}`))}`;
    const r = await tx(db, async (c) => {
      if (!(await c.query("select 1 from accounts where id::text = $1", [accountId])).rowCount) throw new GameError("account_not_found", 404);
      return sales.recordOrder(c, { orderId, buyerAccountId: accountId, product: String(b.product ?? "테스트 상품"), amountKrw: Number(b.amountKrw ?? 50000), orderedAt: now, source: "admin_test", testMode: true }, now);
    });
    await audit(db, actor(req), "sales.test_order", orderId, { status: r.event.status }, req.ip);
    return r;
  });
  app.post("/api/admin/sales/:id/confirm", { preHandler: requireAdmin(["sales"]) }, async (req) => {
    const id = (req.params as { id: string }).id;
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new GameError("sales_event_not_found", 404);
    const force = body(req).force === true;
    const r = await tx(db, (c) => sales.confirmOrder(c, id, clock(), actor(req), force));
    await audit(db, actor(req), "sales.confirm", id, { force }, req.ip);
    return { event: r };
  });
  app.post("/api/admin/sales/:id/refund", { preHandler: requireAdmin(["sales"]) }, async (req) => {
    const id = (req.params as { id: string }).id;
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new GameError("sales_event_not_found", 404);
    const ev = (await db.query("select order_id from sales_events where id = $1", [id])).rows[0];
    if (!ev) throw new GameError("sales_event_not_found", 404);
    const r = await tx(db, (c) => sales.refundOrder(c, ev.order_id, clock(), actor(req)));
    await audit(db, actor(req), "sales.refund", id, { clawedBack: r.clawedBack }, req.ip);
    return r;
  });
  app.post("/api/admin/sales/confirm-due", { preHandler: requireAdmin(["sales"]) }, async (req) => {
    const n = await sales.confirmDue(db, clock(), actor(req));
    await audit(db, actor(req), "sales.confirm_due", null, { confirmed: n }, req.ip);
    return { confirmed: n };
  });
  app.get("/api/admin/boss", { preHandler: requireAdmin("any") }, async () => tx(db, async (c) => bossView(c, clock(), await loadSettings(c), null)));
  app.post("/api/admin/boss/spawn", { preHandler: requireAdmin(["game"]) }, async (req) => {
    const r = await tx(db, async (c) => {
      const before = (await c.query("select 1 from world_bosses where killed_at is null")).rowCount;
      const { boss } = await ensureBoss(c, clock(), await loadSettings(c), true);
      return { spawned: !before && !!boss, instance: boss ? Number(boss.id) : null };
    });
    await audit(db, actor(req), "boss.spawn", String(r.instance), r, req.ip);
    return r;
  });

  app.get("/api/admin/audit", { preHandler: requireAdmin([]) }, async () => ({ logs: (await db.query("select * from audit_logs order by id desc limit 200")).rows }));

  // ───────── 실시간 (같은 지역 플레이어 · 지역 채팅) ─────────
  attachPresence(app, db);

  // ───────── Unity WebGL 클라이언트 (선택) ─────────
  // 같은 서버 · 같은 API 를 쓰므로 CORS 가 필요 없다. gzip + decompressionFallback 빌드라 별도 헤더도 필요 없다.
  const unityDir = deps.config.unityWebglDir;
  if (unityDir && existsSync(join(unityDir, "index.html"))) {
    await app.register(fastifyStatic, { root: resolve(unityDir), prefix: "/3d/", decorateReply: false, redirect: true });
  }

  // ───────── 빌드된 클라이언트 ─────────
  const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
  if (deps.serveClient !== false && existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist, prefix: "/" });
    app.setNotFoundHandler((req, reply) => (req.url.startsWith("/api/") ? reply.status(404).send({ error: "not_found" }) : reply.sendFile("index.html")));
  }
  return app;
}

export async function audit(db: Db, actorName: string, action: string, target: string | null, detail: object, ip?: string) {
  await db.query("insert into audit_logs(actor, action, target, detail, ip) values ($1, $2, $3, $4, $5)", [actorName, action, target, detail, ip ?? null]);
}
