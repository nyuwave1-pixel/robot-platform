// Unit tests for the shared FX engine parts that run without a browser: pool, screen clock, flash limit, presets,
// and that the FX code never touches Math.random (games' seeded rules stay untouched).
//   node --test tools/game-lab/test-fx.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPool } from './templates/common/src/fx-pool.js';
import { createScreen } from './templates/common/src/fx-screen.js';
import { PRESETS, QUALITY, HIT } from './templates/common/src/fx-config.js';

const SRC = new URL('./templates/common/src/', import.meta.url);

test('pool reuses objects, keeps birth order, recycles the oldest when full', () => {
  let made = 0; const pool = createPool(() => ({ id: made++ }), 3);
  const a = pool.acquire(), b = pool.acquire(), c = pool.acquire();
  assert.equal(made, 3); assert.equal(pool.stats.used, 3);
  const d = pool.acquire();                      // full: the oldest (a) comes back
  assert.equal(d, a); assert.equal(pool.stats.recycled, 1); assert.deepEqual(pool.live, [b, c, a]);
  pool.sweep((o) => o === c); assert.deepEqual(pool.live, [b, a]);
  pool.cap(1); assert.deepEqual(pool.live, [a]);
  pool.clear(); assert.equal(pool.stats.used, 0); assert.equal(made, 3, 'never allocates after creation');
});

test('flashes are limited to 3 per second', () => {
  const s = createScreen(); s.configure({ shake: 1, flashes: 1 });
  assert.equal([1, 2, 3, 4, 5].map(() => s.flash()).filter(Boolean).length, 3);
});

test('flashes off and shake off do nothing', () => {
  const s = createScreen(); s.configure({ shake: 0, flashes: 0 });
  assert.equal(s.flash(), false); s.shake(1); s.update(0); assert.equal(s.busy, false);
});

test('hit-stop freezes only the FX clock, slow motion slows it, then it returns to 1', async () => {
  const s = createScreen();
  s.hitStop(30); assert.equal(s.timeScale(), 0);
  await new Promise((r) => setTimeout(r, 45)); assert.equal(s.timeScale(), 1);
  s.slowMo(0.4, 30); assert.equal(s.timeScale(), 0.4);
  await new Promise((r) => setTimeout(r, 45)); assert.equal(s.timeScale(), 1);
});

test('transition runs mid() once and resolves; clear() resolves a running one', async () => {
  const s = createScreen(); let mid = 0;
  const p = s.transition({ ms: 100, mid: () => mid++ });
  for (let i = 0; i < 20; i++) s.update(0.01);
  await p; assert.equal(mid, 1);
  const q = s.transition({ ms: 1000 }); s.clear(); await q;
});

test('every preset and quality level is complete', () => {
  for (const [k, P] of Object.entries(PRESETS)) {
    assert.ok(P.colors.length && P.count > 0 && P.speed.length === 2 && P.life.length === 2 && P.size.length === 2, k);
  }
  for (const k of ['off', 'low', 'medium', 'high']) assert.ok(QUALITY[k]);
  for (const k of ['light', 'normal', 'heavy', 'critical']) assert.ok(HIT[k].stop <= 160, 'hit-stop stays within 0.16 s');
  const req = ['fire', 'ice', 'smoke', 'spark', 'explosion', 'energy', 'heal', 'poison', 'lightning', 'dust'];
  for (const k of req) assert.ok(PRESETS[k], `preset ${k}`);
});

test('FX code never uses Math.random (cosmetic randomness has its own generator)', () => {
  for (const f of readdirSync(SRC).filter((n) => /^fx/.test(n))) {
    assert.ok(!/Math\.random/.test(readFileSync(new URL(f, SRC), 'utf8')), f);
  }
});

test('every game that imports ./fx.js has an identical copy of the FX files (node tools/game-lab/sync-fx.mjs)', () => {
  const games = new URL('../../apps/game-lab/', import.meta.url);
  const files = readdirSync(SRC).filter((n) => /^fx(-[a-z]+)?\.js$/.test(n));
  for (const g of readdirSync(games)) {
    let main; try { main = readFileSync(new URL(`${g}/src/main.js`, games), 'utf8'); } catch { continue; }
    if (!/from '\.\/fx\.js'/.test(main)) continue;
    for (const f of files) assert.equal(readFileSync(new URL(`${g}/src/${f}`, games), 'utf8'), readFileSync(new URL(f, SRC), 'utf8'), `${g}/src/${f}`);
  }
});
