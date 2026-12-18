import pg from "pg";
import { buildApp } from "../server/app";
import { parseAdminKeys, type ServerConfig } from "../server/config";
import { createPool, type Db } from "../server/db";
import { migrate } from "../server/migrate";

export const TEST_DB = process.env.TEST_DATABASE_URL ?? "";
export const ADMIN = {
  super: "super-key-0123456789abcdef",
  sales: "sales-key-0123456789abcdef",
  economy: "economy-key-0123456789abcdef",
  support: "support-key-0123456789abcdef",
  game: "game-key-0123456789abcdef",
};
export const BITPARK_SECRET = "test-bitpark-secret";
export const WEBHOOK_SECRET = "test-webhook-secret";

export function testConfig(): ServerConfig {
  return {
    databaseUrl: TEST_DB, port: 0,
    adminKeys: parseAdminKeys(Object.entries(ADMIN).map(([role, key]) => `${key}:${role}`).join(",")),
    bitparkJwtSecret: BITPARK_SECRET, bitparkJwtIssuer: "bitpark", salesWebhookSecret: WEBHOOK_SECRET, salesTestMode: true, trustProxy: false,
  };
}

/** 깨끗한 스키마로 다시 만든다 */
export async function resetDb() {
  const c = new pg.Client({ connectionString: TEST_DB });
  await c.connect();
  await c.query("drop schema if exists ew cascade; drop table if exists public.ew_schema_migrations;");
  await c.end();
  await migrate(TEST_DB, () => {});
}

export class Clock {
  constructor(public ms = Date.parse("2026-06-01T03:00:00Z")) {}
  now = () => new Date(this.ms);
  advance(sec: number) { this.ms += sec * 1000; }
}

export async function makeApp(clock: Clock, db?: Db) {
  const pool = db ?? createPool(TEST_DB);
  const app = await buildApp({ db: pool, config: testConfig(), clock: clock.now, serveClient: false, limits: { ipPerMin: 1e6, accountPerMin: 1e6, guestPerHour: 1e6, loginPer10Min: 1e6 } });
  const call = async (method: string, url: string, opts: { token?: string; body?: unknown; admin?: string; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.admin) headers["x-admin-key"] = opts.admin;
    let payload: string | undefined;
    if (opts.body !== undefined) { headers["content-type"] = "application/json"; payload = typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body); }
    const r = await app.inject({ method: method as "GET", url, headers, payload });
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
  return { app, db: pool, call };
}
