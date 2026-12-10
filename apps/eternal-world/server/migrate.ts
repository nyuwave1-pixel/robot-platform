/** 마이그레이션 실행: server/migrations/*.sql 을 이름 순서대로 한 번씩 적용한다 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";
import { loadConfig } from "./config";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "migrations");

export async function migrate(url: string, log = console.log) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("create table if not exists public.ew_schema_migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await c.query("select name from public.ew_schema_migrations")).rows.map((r) => r.name));
    for (const f of readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(f)) continue;
      await c.query("begin");
      try {
        await c.query(readFileSync(join(DIR, f), "utf8"));
        await c.query("insert into public.ew_schema_migrations(name) values ($1)", [f]);
        await c.query("commit");
        log(`applied ${f}`);
      } catch (e) {
        await c.query("rollback");
        throw e;
      }
    }
  } finally {
    await c.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  migrate(loadConfig().databaseUrl).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
