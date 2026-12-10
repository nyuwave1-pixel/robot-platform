import { buildApp } from "./app";
import { loadConfig } from "./config";
import { createPool } from "./db";
import { migrate } from "./migrate";
import { confirmDue } from "./sales";

const config = loadConfig();
await migrate(config.databaseUrl);
const db = createPool(config.databaseUrl);
const app = await buildApp({ db, config });
await app.listen({ port: config.port, host: "0.0.0.0" });
console.log(`ETERNAL WORLD server on :${config.port} (admin keys: ${config.adminKeys.size}, bitpark login: ${config.bitparkJwtSecret ? "on" : "off"}, sales test mode: ${config.salesTestMode})`);

// 환불 기간이 지난 주문을 1분마다 확정
setInterval(() => { confirmDue(db, new Date()).catch((e) => console.error("confirmDue", e)); }, 60_000);
