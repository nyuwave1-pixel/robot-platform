import pg from "pg";

export type Db = pg.Pool;
export type Tx = pg.PoolClient;

export function createPool(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  // 모든 연결은 게임 스키마를 먼저 본다
  pool.on("connect", (c) => { void c.query("set search_path = ew, public"); });
  return pool;
}

/** 트랜잭션 안에서 실행 (오류면 되돌린다) */
export async function tx<T>(db: Db, fn: (c: Tx) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query("set search_path = ew, public");
    await c.query("begin");
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** 처리 중 사용자에게 알릴 오류 (HTTP 상태 포함) */
export class GameError extends Error {
  constructor(public code: string, public status = 400) { super(code); }
}
