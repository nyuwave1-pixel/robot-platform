import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, newGame, step, encodeInputs, decodeInputs, codeOf, cloneGame, PHYS, TS, PH, L_LEFT, L_RIGHT, L_JUMP, L_DOWN } from '../src/logic.js';

const run = (S, code, n) => { for (let i = 0; i < n; i++) step(S, code); return S; };

test('every stage parses with a start, an exit and three cogs', () => {
  assert.equal(LEVELS.length, 8);
  const ids = new Set();
  for (const L of LEVELS) {
    assert.ok(L.ents.spawn && L.ents.goal, L.id); assert.equal(L.ents.cogs.length, 3, L.id); assert.ok(L.par > 0, L.id);
    assert.ok(!ids.has(L.id)); ids.add(L.id);
    const [sx, sy] = L.ents.spawn; assert.equal(L.grid[sy + 1][sx], '#', `${L.id}: start stands on a block`);
  }
});

test('the robot stands still on the ground and runs to a capped speed', () => {
  const S = run(newGame('g1'), 0, 30);
  assert.ok(S.p.ground); assert.equal(S.p.vy, 0); const y = S.p.y;
  run(S, L_RIGHT, 40);
  assert.equal(S.p.vx, PHYS.maxRun); assert.equal(S.p.y, y); assert.ok(S.p.face === 1);
  run(S, 0, 20); assert.equal(S.p.vx, 0, 'friction stops it');
});

test('a held jump goes higher than a tapped jump', () => {
  const peak = (hold) => { const S = newGame('g1'), y0 = S.p.y; let top = y0; for (let t = 0; t < 80; t++) { step(S, t < hold ? L_JUMP : 0); top = Math.min(top, S.p.y); } return y0 - top; };
  const tap = peak(2), full = peak(40);
  assert.ok(full > tap * 2, `full ${full} tap ${tap}`);
  assert.ok(full > 2 * TS && full < 4 * TS, `full jump ${full / TS} tiles`);
});

test('jump buffer: pressing just before landing still jumps', () => {
  const S = newGame('g1');
  run(S, L_JUMP, 30); run(S, 0, 1);                        // up and released
  let t = 0; while (!S.p.ground && t++ < 200) { if (S.p.vy > 0 && S.p.y > newGame('g1').p.y - TS / 2) break; step(S, 0); }
  step(S, L_JUMP); run(S, L_JUMP, 3);                     // pressed in the air, a few ticks before touching down
  let jumped = false; for (let i = 0; i < 10; i++) { step(S, L_JUMP); if (S.p.vy < 0) jumped = true; }
  assert.ok(jumped, 'the buffered press made a jump');
});

test('the run is deterministic: the same inputs give the same state', () => {
  const codes = []; let x = 1234567;
  for (let i = 0; i < 3000; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; codes.push((x >> 8) & 15); }
  const a = newGame('g8'), b = newGame('g8');
  for (const c of codes) { step(a, c); step(b, c); }
  assert.deepEqual(JSON.stringify({ ...a, L: 0 }), JSON.stringify({ ...b, L: 0 }));
  const c2 = cloneGame(a); step(c2, L_RIGHT); assert.notEqual(c2.tick, a.tick, 'a clone is independent');
});

test('falling into a pit costs a life and returns to the start', () => {
  const S = newGame('g1'), x0 = S.p.x, y0 = S.p.y; let died = false, back = false;
  S.p.x = 19 * TS;                                         // just before the first pit (x 21..23)
  for (let t = 0; t < 900 && !back; t++) { step(S, L_RIGHT); if (S.events.some((e) => e.t === 'die')) died = true; if (died && S.events.some((e) => e.t === 'respawn')) back = true; }
  assert.ok(died && back); assert.equal(S.deaths, 1); assert.equal(S.p.x, x0); assert.equal(S.p.y, y0);
});

test('spikes kill', () => {
  const S = newGame('g1');
  S.p.x = 46 * TS; S.p.y = 10 * TS - PH - 4 * 16; S.p.ground = false;   // just above the '^' at x 46
  let died = false; for (let t = 0; t < 30; t++) { step(S, 0); if (S.events.some((e) => e.t === 'die')) died = true; }
  assert.ok(died);
});

test('down drops through a girder', () => {
  const L = LEVELS[0], S = newGame(L);                     // g1 girder row at y 6, x 35..40
  S.p.x = 37 * TS; S.p.y = 6 * TS - PH - 16; S.p.ground = false;
  run(S, 0, 10); assert.ok(S.p.ground); assert.equal(S.p.y + PH, 6 * TS, 'lands on the girder');
  run(S, L_DOWN, 12); assert.ok(S.p.y + PH > 6 * TS, 'dropped through');
});

test('input codes round-trip and junk is rejected', () => {
  const codes = [0, 0, 2, 2, 2, 6, 6, 4, 0, 1, 9, 8, ...Array(250).fill(2)];
  assert.deepEqual(decodeInputs(encodeInputs(codes)), codes);
  assert.equal(codeOf({ left: true, jump: true }), L_LEFT | L_JUMP); assert.equal(codeOf({ right: true, down: true }), L_RIGHT | L_DOWN);
  for (const bad of ['x5', '20', '2', '2-1', '2,', 'g1', '21.5', '2 3', null, 5]) assert.throws(() => decodeInputs(bad), String(bad));
  assert.throws(() => decodeInputs('299999,299999', 1000), /too long/);
  assert.deepEqual(decodeInputs(''), []);
});
