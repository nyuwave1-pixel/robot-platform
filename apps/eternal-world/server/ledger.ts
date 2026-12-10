/**
 * GP · SP 포인트 원장.
 *  - append-only: 기록을 고치지 않고 반대 거래(reversal)로 취소한다 (DB 트리거로도 막혀 있다)
 *  - idempotency_key 가 같으면 두 번째 요청은 아무것도 하지 않고 처음 기록을 돌려준다
 *  - 지갑 잔액은 같은 트랜잭션에서 원장과 함께 바뀐다
 */
import type { Tx } from "./db";
import { GameError } from "./db";

export type Currency = "GP" | "SP";

export interface LedgerEntry {
  id: number; account_id: string; currency: Currency; amount: number; balance_after: number; reason: string;
  ref_type: string | null; ref_id: string | null; idempotency_key: string; reverses_id: number | null; test_mode: boolean; actor: string; created_at: Date;
}

export interface PostInput {
  accountId: string;
  currency: Currency;
  amount: number;
  reason: string;
  idempotencyKey: string;
  refType?: string;
  refId?: string;
  actor: string;
  testMode?: boolean;
  reversesId?: number;
  /** 차감일 때 잔액이 모자라도 기록할지 (환불 회수 등). 기본은 거절 */
  allowNegative?: boolean;
  /** 기록 시각 (서버 시계). 기본은 지금 */
  at?: Date;
}

const num = (r: LedgerEntry): LedgerEntry => ({ ...r, id: Number(r.id), amount: Number(r.amount), balance_after: Number(r.balance_after), reverses_id: r.reverses_id === null ? null : Number(r.reverses_id) });

/** 원장 기록 1건. 이미 같은 키로 기록돼 있으면 { duplicate: true } 와 그 기록 */
export async function post(c: Tx, i: PostInput): Promise<{ entry: LedgerEntry; duplicate: boolean }> {
  if (!Number.isSafeInteger(i.amount) || i.amount === 0) throw new GameError("bad_amount");
  const existing = await c.query("select * from point_ledger where idempotency_key = $1", [i.idempotencyKey]);
  if (existing.rowCount) return { entry: num(existing.rows[0]), duplicate: true };
  // 지갑 행을 잠가 같은 계정의 동시 지급 · 차감을 줄 세운다
  await c.query("insert into point_wallets(account_id, currency, balance) values ($1, $2, 0) on conflict do nothing", [i.accountId, i.currency]);
  const w = await c.query("select balance from point_wallets where account_id = $1 and currency = $2 for update", [i.accountId, i.currency]);
  const balance = Number(w.rows[0].balance) + i.amount;
  if (balance < 0 && !i.allowNegative) throw new GameError("insufficient_points", 409);
  const r = await c.query(
    `insert into point_ledger(account_id, currency, amount, balance_after, reason, ref_type, ref_id, idempotency_key, reverses_id, test_mode, actor, created_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     on conflict (idempotency_key) do nothing returning *`,
    [i.accountId, i.currency, i.amount, balance, i.reason, i.refType ?? null, i.refId ?? null, i.idempotencyKey, i.reversesId ?? null, !!i.testMode, i.actor, i.at ?? new Date()],
  );
  if (!r.rowCount) {
    // 동시에 같은 키가 먼저 들어간 경우
    const again = await c.query("select * from point_ledger where idempotency_key = $1", [i.idempotencyKey]);
    return { entry: num(again.rows[0]), duplicate: true };
  }
  await c.query("update point_wallets set balance = $3, updated_at = now() where account_id = $1 and currency = $2", [i.accountId, i.currency, balance]);
  return { entry: num(r.rows[0]), duplicate: false };
}

/** 기록 1건을 반대 거래로 취소한다 (한 번만) */
export async function reverse(c: Tx, entryId: number, reason: string, actor: string, at?: Date): Promise<{ entry: LedgerEntry; duplicate: boolean }> {
  const r = await c.query("select * from point_ledger where id = $1", [entryId]);
  if (!r.rowCount) throw new GameError("entry_not_found", 404);
  const e = num(r.rows[0]);
  if (e.reverses_id !== null) throw new GameError("cannot_reverse_reversal");
  return post(c, {
    accountId: e.account_id, currency: e.currency, amount: -e.amount, reason, idempotencyKey: `reverse:${e.id}`,
    refType: "ledger", refId: String(e.id), actor, testMode: e.test_mode, reversesId: e.id, allowNegative: true, at,
  });
}

/** 오늘(KST) 게임 활동으로 얻은 GP 합계 (관리자 조정 · 취소 제외) */
export async function gpEarnedToday(c: Tx, accountId: string, now: Date): Promise<number> {
  const dayStart = kstDayStart(now);
  const r = await c.query(
    "select coalesce(sum(amount), 0) s from point_ledger where account_id = $1 and currency = 'GP' and amount > 0 and reason in ('attendance','quest','achievement','world_boss') and created_at >= $2",
    [accountId, dayStart],
  );
  return Number(r.rows[0].s);
}

export async function balances(c: Tx | { query: Tx["query"] }, accountId: string): Promise<Record<Currency, number>> {
  const r = await c.query("select currency, balance from point_wallets where account_id = $1", [accountId]);
  const out: Record<Currency, number> = { GP: 0, SP: 0 };
  for (const row of r.rows) out[row.currency as Currency] = Number(row.balance);
  return out;
}

/** KST(UTC+9) 기준 날짜 문자열 */
export function kstDay(now: Date): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}
export function kstDayStart(now: Date): Date {
  return new Date(Date.parse(`${kstDay(now)}T00:00:00+09:00`));
}
