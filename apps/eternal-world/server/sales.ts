/**
 * 세일즈 실적 → SP.
 *  1) 비트파크 주문 서버가 결제 완료 주문을 서명된 웹훅으로 보낸다 (또는 관리자가 테스트 주문을 만든다)
 *  2) 주문은 pending 으로 들어오고, 환불 가능 기간(hold)이 지나야 confirmed 로 바뀌며 그때 SP 를 원장에 적립한다
 *  3) 확정 전 환불 · 취소 → refunded (SP 없음). 확정 뒤 환불 → 적립한 SP 를 반대 거래로 회수 (잔액이 모자라면 음수 = 회수 대기)
 *  - 추천인은 주문 내용이 아니라 구매자 계정에 가입 때 등록된 추천 관계로만 정한다 (자기 추천 불가, DB 제약으로도 막음)
 *  - 같은 주문 ID 는 한 번만 들어온다 (unique). SP 는 GP 와 섞지 않는다.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Db, Tx } from "./db";
import { GameError, tx } from "./db";
import { post, reverse } from "./ledger";
import { loadSettings } from "./settings";

export interface OrderInput {
  orderId: string;
  buyerAccountId: string | null;
  product: string;
  amountKrw: number;
  orderedAt: Date;
  source: "webhook" | "admin_test";
  testMode: boolean;
}

export function verifyWebhookSignature(rawBody: string, signature: unknown, secret: string): boolean {
  if (!secret || typeof signature !== "string" || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const expect = createHmac("sha256", secret).update(rawBody).digest();
  return timingSafeEqual(expect, Buffer.from(signature, "hex"));
}

export function cleanOrderId(v: unknown): string {
  if (typeof v !== "string" || !/^[A-Za-z0-9_.:-]{3,80}$/.test(v)) throw new GameError("bad_order_id");
  return v;
}

/** 결제 완료 주문 접수 (같은 주문 ID 면 처음 기록을 그대로 돌려준다) */
export async function recordOrder(c: Tx, o: OrderInput, now: Date) {
  const settings = await loadSettings(c);
  if (!Number.isInteger(o.amountKrw) || o.amountKrw < 0 || o.amountKrw > 100_000_000) throw new GameError("bad_amount");
  const existing = await c.query("select * from sales_events where order_id = $1", [o.orderId]);
  if (existing.rowCount) return { event: existing.rows[0], duplicate: true };

  let status = "pending";
  let reject: string | null = null;
  let referrer: string | null = null;
  if (!settings.sales_enabled) { status = "rejected"; reject = "sales_disabled"; }
  else if (!o.buyerAccountId) { status = "rejected"; reject = "unknown_buyer"; }
  else {
    const b = await c.query("select referred_by, status from accounts where id = $1", [o.buyerAccountId]);
    if (!b.rowCount) { status = "rejected"; reject = "unknown_buyer"; }
    else if (b.rows[0].status !== "active") { status = "rejected"; reject = "buyer_suspended"; }
    else {
      const ref = b.rows[0].referred_by as string | null;
      if (ref && ref !== o.buyerAccountId) {
        const rr = await c.query("select status from accounts where id = $1", [ref]);
        if (rr.rows[0]?.status === "active") referrer = ref;
      }
    }
  }
  const buyerSp = status === "pending" ? Math.floor(o.amountKrw * settings.sp_buyer_rate) : 0;
  const referrerSp = status === "pending" && referrer ? Math.floor(o.amountKrw * settings.sp_referrer_rate) : 0;
  const holdUntil = new Date(o.orderedAt.getTime() + settings.sales_hold_days * 86400_000);
  const r = await c.query(
    `insert into sales_events(source, order_id, buyer_account_id, referrer_account_id, product, amount_krw, status, reject_reason, test_mode, buyer_sp, referrer_sp, ordered_at, hold_until, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning *`,
    [o.source, o.orderId, o.buyerAccountId, referrer, o.product.slice(0, 80), o.amountKrw, status, reject, o.testMode, buyerSp, referrerSp, o.orderedAt, holdUntil, now],
  );
  return { event: r.rows[0], duplicate: false };
}

/** 주문 확정 → SP 적립 (pending 이고 hold 가 지났을 때만. force 는 관리자 즉시 승인) */
export async function confirmOrder(c: Tx, eventId: string, now: Date, actor: string, force = false) {
  const r = await c.query("select * from sales_events where id = $1 for update", [eventId]);
  if (!r.rowCount) throw new GameError("sales_event_not_found", 404);
  const e = r.rows[0];
  if (e.status !== "pending") throw new GameError("not_pending", 409);
  if (!force && e.hold_until > now) throw new GameError("hold_not_over", 409);
  await c.query("update sales_events set status = 'confirmed', confirmed_at = $2 where id = $1", [eventId, now]);
  if (e.buyer_sp > 0) {
    await post(c, { accountId: e.buyer_account_id, currency: "SP", amount: e.buyer_sp, reason: "sales_buyer", idempotencyKey: `sales:${e.id}:buyer`, refType: "sales_event", refId: e.id, actor, testMode: e.test_mode, at: now });
  }
  if (e.referrer_sp > 0 && e.referrer_account_id) {
    await post(c, { accountId: e.referrer_account_id, currency: "SP", amount: e.referrer_sp, reason: "sales_referrer", idempotencyKey: `sales:${e.id}:referrer`, refType: "sales_event", refId: e.id, actor, testMode: e.test_mode, at: now });
  }
  return { ...e, status: "confirmed", confirmed_at: now };
}

/** 환불 · 취소. 확정 뒤라면 적립한 SP 를 반대 거래로 회수한다 */
export async function refundOrder(c: Tx, orderId: string, now: Date, actor: string) {
  const r = await c.query("select * from sales_events where order_id = $1 for update", [orderId]);
  if (!r.rowCount) throw new GameError("sales_event_not_found", 404);
  const e = r.rows[0];
  if (e.status === "refunded" || e.status === "rejected") return { event: e, duplicate: true, clawedBack: 0 };
  let clawedBack = 0;
  if (e.status === "confirmed") {
    const entries = await c.query("select id, amount from point_ledger where ref_type = 'sales_event' and ref_id = $1 and reverses_id is null", [e.id]);
    for (const row of entries.rows) {
      const rev = await reverse(c, Number(row.id), "sales_refund", actor, now);
      if (!rev.duplicate) clawedBack += Number(row.amount);
    }
  }
  await c.query("update sales_events set status = 'refunded', refunded_at = $2 where id = $1", [e.id, now]);
  return { event: { ...e, status: "refunded", refunded_at: now }, duplicate: false, clawedBack };
}

/** hold 가 지난 pending 주문을 모두 확정한다 (서버가 주기적으로 실행) */
export async function confirmDue(db: Db, now: Date, actor = "system") {
  const due = (await db.query("select id from sales_events where status = 'pending' and hold_until <= $1 order by hold_until limit 500", [now])).rows;
  let n = 0;
  for (const d of due) {
    try {
      await tx(db, (c) => confirmOrder(c, d.id, now, actor));
      n++;
    } catch (e) {
      if (!(e instanceof GameError)) throw e; // 다른 처리와 겹친 경우는 건너뛴다
    }
  }
  return n;
}

/** 내 세일즈 미션 화면 */
export const SALES_MISSIONS = [
  { id: "invite_friend", name: "친구 초대", desc: "내 추천 코드로 친구가 가입하면 달성 (보상은 친구의 확정 구매 때 SP 로 지급)" },
  { id: "first_purchase", name: "첫 구매 확인", desc: "비트파크에서 승인된 상품을 구매하고 환불 기간이 지나 확정되면 SP 적립" },
  { id: "referral_purchase", name: "추천 친구 구매", desc: "내가 초대한 친구의 구매가 확정되면 추천 SP 적립" },
] as const;

export async function salesView(db: Db, accountId: string) {
  const invited = Number((await db.query("select count(*) n from accounts where referred_by = $1", [accountId])).rows[0].n);
  const mine = (await db.query(
    `select id, order_id, product, amount_krw, status, reject_reason, test_mode, ordered_at, hold_until, confirmed_at, refunded_at,
            case when buyer_account_id = $1 then 'buyer' else 'referrer' end as role,
            case when buyer_account_id = $1 then buyer_sp else referrer_sp end as sp
       from sales_events where buyer_account_id = $1 or referrer_account_id = $1 order by created_at desc limit 100`,
    [accountId],
  )).rows;
  const confirmedAs = (role: string) => mine.some((m) => m.role === role && m.status === "confirmed");
  const pendingAs = (role: string) => mine.some((m) => m.role === role && m.status === "pending");
  const st = (role: string) => (confirmedAs(role) ? "done" : pendingAs(role) ? "pending" : "todo");
  return {
    invited,
    missions: [
      { ...SALES_MISSIONS[0], status: invited > 0 ? "done" : "todo", progress: invited },
      { ...SALES_MISSIONS[1], status: st("buyer") },
      { ...SALES_MISSIONS[2], status: st("referrer") },
    ],
    events: mine.map((m) => ({
      id: m.id, orderId: m.order_id, product: m.product, amountKrw: m.amount_krw, status: m.status, rejectReason: m.reject_reason, testMode: m.test_mode,
      role: m.role, sp: m.sp, orderedAt: m.ordered_at, holdUntil: m.hold_until, confirmedAt: m.confirmed_at, refundedAt: m.refunded_at,
    })),
  };
}
