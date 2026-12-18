import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../server/app";
import { createPool } from "../server/db";
import { TEST_DB, testConfig } from "./helpers";

// Unity WebGL 빌드를 /3d/ 에서 제공 (UNITY_WEBGL_DIR). 설정이 없으면 꺼져 있어야 한다.
describe.skipIf(!TEST_DB)("unity webgl static", () => {
  const dir = mkdtempSync(join(tmpdir(), "ew-webgl-"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>EW 3D</title>");
  writeFileSync(join(dir, "Build.loader.js"), "/* loader */");
  const pool = createPool(TEST_DB);
  afterAll(async () => { await pool.end(); rmSync(dir, { recursive: true, force: true }); });

  it("serves the build under /3d/ when configured", async () => {
    const app = await buildApp({ db: pool, config: { ...testConfig(), unityWebglDir: dir }, serveClient: false });
    const r = await app.inject({ method: "GET", url: "/3d/" });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain("EW 3D");
    expect((await app.inject({ method: "GET", url: "/3d/Build.loader.js" })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/3d/../package.json" })).statusCode).not.toBe(200);
    await app.close();
  });

  it("is off by default", async () => {
    const app = await buildApp({ db: pool, config: testConfig(), serveClient: false });
    expect((await app.inject({ method: "GET", url: "/3d/" })).statusCode).toBe(404);
    await app.close();
  });
});
