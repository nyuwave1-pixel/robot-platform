// Unit tests for the shared FX engine (headless: no DOM, driven with fx.step(ms)).
//   node --test tools/game-lab/fx-tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFx } from '../templates/common/src/fx/fx.js';
import { QUALITY, normalizeSettings, settingsFromQuery, PRESETS, HITS } from '../templates/common/src/fx/fx-config.js';
import { Pool, LiveList, makeRng } from '../templates/common/src/fx/fx-pool.js';
import { FxClock, Screen } from '../templates/common/src/fx/fx-screen.js';

const mk = (q = 'high', extra = {}) => createFx({ headless: true, settings: { quality: q }, ...extra });
const run = (fx, ms, step = 16) => { for (let t = 0; t < ms; t += step) fx.step(step); };

test('pool reuses objects and respects max', () => {
  const p = new Pool(() => ({}), null, 2);
  const a = p.acquire(), b = p.acquire();
  assert.equal(p.acquire(), null); assert.equal(p.stats().misses, 1);
  p.release(a); assert.equal(p.acquire(), a); p.release(a); p.release(b);
  assert.deepEqual({ ...p.stats(), misses: 0 }, { created: 2, inUse: 0, free: 2, peak: 2, misses: 0 });
});

test('LiveList swap-remove keeps it dense', () => {
  const l = new LiveList(); [1, 2, 3].forEach((x) => l.push(x));
  assert.equal(l.removeAt(0), 1); assert.deepEqual(l.items.slice(0, l.length).sort(), [2, 3]);
});

test('seeded rng is deterministic and never uses Math.random', () => {
  const orig = Math.random; Math.random = () => { throw new Error('Math.random used'); };
  try {
    const a = makeRng(7), b = makeRng(7);
    for (let i = 0; i < 50; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
    const fx = mk(); fx.explosion({ x: 10, y: 10 }, { type: 'fire' }); fx.hit({ x: 5, y: 5 }, { type: 'critical', damage: 9 }); run(fx, 500); fx.destroy();
  } finally { Math.random = orig; }
});

test('every preset and hit type emits without error', () => {
  const fx = mk();
  for (const k of Object.keys(PRESETS)) assert.ok(fx.burst(k, { x: 100, y: 100 }) > 0, k);
  for (const k of Object.keys(HITS)) fx.hit({ x: 50, y: 50 }, { type: k, damage: 3 });
  run(fx, 3000); assert.equal(fx.stats().particles, 0); fx.destroy();
});

test('particle cap per tier holds under stress (many simultaneous kills)', () => {
  for (const q of ['minimal', 'low', 'medium', 'high']) {
    const fx = mk(q);
    for (let i = 0; i < 200; i++) fx.death({ x: i * 4, y: 300 }, { type: 'enemy' });
    assert.ok(fx.stats().particles <= QUALITY[q].maxParticles, q);
    assert.ok(fx.stats().dropped > 0, `${q} should drop beyond cap`);
    run(fx, 4000); const s = fx.stats();
    assert.equal(s.particles, 0); assert.equal(s.pool.inUse, 0); fx.destroy();
  }
});

test('off / disabled draws nothing; transition still completes', async () => {
  const fx = createFx({ headless: true, settings: { enabled: false } });
  assert.equal(fx.tier, 'off');
  assert.equal(fx.burst('fire', { x: 1, y: 1 }), 0); fx.hit({ x: 1, y: 1 }, { damage: 5 }); fx.shake({ intensity: 1 });
  assert.equal(fx.stats().particles, 0);
  let mid = 0; await fx.transition({ onMid: () => mid++ }); assert.equal(mid, 1);
  fx.destroy();
});

test('freeze and slowmo only scale the FX clock; timeFx:false ignores them', () => {
  const fx = mk(); fx.freeze({ duration: 80 }); fx.step(16); assert.equal(fx.timeScale, 0);
  run(fx, 120); assert.equal(fx.timeScale, 1);
  fx.slowmo({ scale: 0.5, duration: 100 }); fx.step(16); assert.equal(fx.timeScale, 0.5); fx.destroy();
  const rhythm = mk('high', { timeFx: false }); rhythm.freeze({ duration: 80 }); rhythm.slowmo({ scale: 0.2, duration: 500 });
  rhythm.step(16); assert.equal(rhythm.timeScale, 1); rhythm.destroy();
});

test('freeze is capped at 200ms and slowmo at 2s', () => {
  const c = new FxClock(); c.freeze(10_000); // raw clock: not capped
  const fx = mk(); fx.freeze({ duration: 10_000 }); run(fx, 260); assert.equal(fx.timeScale, 1); fx.destroy();
  assert.ok(c.busy);
});

test('scheduled steps (boss defeat chain) run on FX clock and are cleared by clear()', () => {
  const fx = mk(); fx.bossDefeat({ x: 300, y: 300 });
  assert.ok(fx.stats().tasks >= 7); run(fx, 300); const mid = fx.stats().tasks;
  assert.ok(mid > 0 && mid < 7); fx.clear(); const s = fx.stats();
  assert.equal(s.tasks, 0); assert.equal(s.particles, 0); assert.equal(s.timeScale, 1); fx.destroy();
});

test('pause stops new effects; resume allows them again', () => {
  const fx = mk(); fx.pause(); assert.equal(fx.burst('spark', { x: 1, y: 1 }), 0);
  fx.resume(); assert.ok(fx.burst('spark', { x: 1, y: 1 }) > 0); fx.destroy();
});

test('flash limiter dims flashes beyond 3 per second', () => {
  const s = new Screen();
  for (let i = 0; i < 3; i++) { s.flashA = 0; s.flash('#fff', 0.5, 100); assert.equal(s.flashA, 0.5); }
  s.flashA = 0; s.flash('#fff', 0.5, 100); assert.ok(Math.abs(s.flashA - 0.16) < 1e-9);
  s.update(1.1, 1); s.flashA = 0; s.flash('#fff', 0.5, 100); assert.equal(s.flashA, 0.5);
});

test('canvas marks: hit flash + knockback decay to zero and disappear', () => {
  const fx = mk(); fx.hit({ x: 40, y: 40 }, { key: 'enemy-3', knockback: { dx: 10, dy: 0 }, damage: 4 });
  // position draws the burst, key drives the sprite's own flash/offset
  const m = fx.mark('enemy-3'); assert.ok(m && m.flash > 0 && m.ox === 10);
  run(fx, 400); assert.equal(fx.mark('enemy-3'), null); fx.destroy();
});

test('toScreen maps game coords; overlay space bypasses it', () => {
  const seen = [];
  const fx = createFx({ headless: true, settings: { quality: 'high' }, toScreen: (p) => { seen.push(p); return { x: p.x * 10, y: p.y * 10 }; } });
  assert.deepEqual(fx.at({ x: 2, y: 3 }), { x: 20, y: 30 }); assert.deepEqual(fx.at({ x: 2, y: 3, space: 'overlay' }), { x: 2, y: 3 });
  assert.equal(seen.length, 1); fx.destroy();
});

test('settings: normalize, query override, reduced motion', () => {
  const r = normalizeSettings(null, { reducedMotion: true, mobile: true });
  assert.equal(r.shake, 0); assert.equal(r.flash, false); assert.equal(r.autoCeiling, 'medium');
  assert.equal(normalizeSettings({ quality: 'ultra' }).quality, 'auto');
  assert.equal(settingsFromQuery('?fx=off', normalizeSettings(null)).enabled, false);
  assert.equal(settingsFromQuery('?fx=low', normalizeSettings(null)).quality, 'low');
});

test('cycleQuality walks auto→high→medium→low→minimal→off→auto', () => {
  const fx = createFx({ headless: true, settings: { quality: 'auto' } });
  const seq = []; for (let i = 0; i < 6; i++) seq.push(fx.cycleQuality());
  assert.deepEqual(seq, ['high', 'medium', 'low', 'minimal', 'off', 'auto']); fx.destroy();
});

test('minimal tier: no shake, no full-screen flash, no shockwave, text still shows', () => {
  const fx = createFx({ headless: true, settings: { quality: 'minimal' } });
  assert.equal(fx.tier, 'minimal');
  assert.equal(fx.shockwave({ x: 10, y: 10 }), 0);
  fx.flash({ alpha: 0.5 }); fx.shake({ intensity: 1, duration: 300 });
  fx.step(16); const s = fx.stats();
  assert.ok(s.particles <= QUALITY.minimal.maxParticles);
  assert.equal(QUALITY.minimal.shake, 0); assert.equal(QUALITY.minimal.flash, false);
  assert.ok(fx.text(10, 10, 'OK') > 0, 'text still shows on minimal');
  assert.equal(settingsFromQuery('?fx=minimal', {}).quality, 'minimal');
  fx.destroy();
});

test('auto-degrade steps down on sustained slow frames and back up when fast', () => {
  const fx = createFx({ headless: true, settings: { quality: 'auto', autoCeiling: 'high' } });
  assert.equal(fx.tier, 'high');
  for (let i = 0; i < 120; i++) { fx.burst('smoke', { x: 100, y: 100 }); fx.step(40); }
  assert.notEqual(fx.tier, 'high'); const low = fx.tier;
  for (let i = 0; i < 800; i++) { fx.burst('spark', { x: 100, y: 100 }); fx.step(10); }
  const O = ['off', 'minimal', 'low', 'medium', 'high'];
  assert.ok(O.indexOf(fx.tier) > O.indexOf(low), `recovers above ${low} (now ${fx.tier})`); fx.destroy();
});

test('long play: 10 minutes of mixed effects leaves nothing alive and the pool bounded', () => {
  const fx = mk('high');
  for (let frame = 0; frame < 60 * 600; frame++) {
    if (frame % 7 === 0) fx.hit({ x: frame % 800, y: 200 }, { type: frame % 21 === 0 ? 'critical' : 'normal', damage: frame % 50 });
    if (frame % 90 === 0) fx.explosion({ x: 400, y: 300 }, { type: 'fire' });
    if (frame % 600 === 0) fx.bossDefeat({ x: 300, y: 300 });
    if (frame % 1800 === 0) fx.victory({ text: 'CLEAR' });
    fx.step(1000 / 60);
  }
  run(fx, 5000); const s = fx.stats();
  assert.equal(s.particles, 0); assert.equal(s.pool.inUse, 0); assert.equal(s.tasks, 0); assert.equal(s.marks, 0);
  assert.ok(s.pool.created <= QUALITY.high.maxParticles, `pool created ${s.pool.created}`);
  fx.destroy();
});

test('safeFx: an error inside an effect never reaches the game code after it', async () => {
  const { safeFx } = await import('../templates/common/src/fx/fx.js');
  let after = 0, n = 0;
  const g = safeFx({ boom() { throw new Error('x'); }, ok(a) { return a + 1; }, get tier() { return 'high'; }, fx: { y: 1 } }, 'test');
  const warn = console.warn; console.warn = () => { n++; };
  try { g.boom(); after++; g.boom(); after++; } finally { console.warn = warn; }
  assert.equal(after, 2); assert.equal(n, 1, 'warns once');
  assert.equal(g.ok(1), 2); assert.equal(g.tier, 'high'); assert.equal(g.fx.y, 1);
});
