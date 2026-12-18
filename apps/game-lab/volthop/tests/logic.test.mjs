import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOMS } from '../src/rooms.js';
import { newRun, step, parse, encodeInputs, decodeInputs, R, J, MAX_TICKS } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';
import { solve } from '../src/solver.js';
const SOL = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url), 'utf8'));

test('ten rooms, 15 rows, one start and one exit each, unique ids', () => {
  assert.equal(ROOMS.length, 10); assert.equal(LEVELS.length, 10); assert.equal(new Set(ROOMS.map((r) => r.id)).size, 10);
  for (const r of ROOMS) { assert.equal(r.map.length, 15, r.id); const G = parse(r); assert.ok(G.cores.length >= 2, r.id); assert.equal(r.map.join('').split('P').length, 2, r.id); assert.equal(r.map.join('').split('E').length, 2, r.id); }
});
test('input encoding round-trips and rejects junk', () => {
  const c = [0, 2, 2, 6, 6, 6, 10, 15, 0]; assert.deepEqual(decodeInputs(encodeInputs(c)), c);
  assert.throws(() => decodeInputs('z1')); assert.throws(() => decodeInputs('a0')); assert.throws(() => decodeInputs('a9', 5));
});
test('every room has a stored solution that collects all cores, verify agrees, S within par', () => {
  ROOMS.forEach((r, i) => {
    const v = verify(i, { inputs: SOL[r.id] });
    assert.ok(v.ok, r.id); assert.equal(v.cores, parse(r).cores.length, r.id); assert.equal(v.deaths, 0, r.id); assert.equal(v.grade, 'S', r.id); assert.equal(v.stars, 3, r.id);
  });
});
test('replays are deterministic', () => {
  const codes = decodeInputs(SOL.r7), a = newRun('r7'), b = newRun('r7');
  for (const c of codes) { step(a, c); step(b, c); }
  assert.deepEqual(a.result, b.result); assert.deepEqual(a.p, b.p);
});
test('walking right into the first pit of room 1 dies and respawns at the start', () => {
  const S = newRun('r1'), sx = S.p.x; let died = false, back = false;
  for (let i = 0; i < 120 * 6 && !back; i++) { step(S, R); if (S.events.some((e) => e.died)) died = true; if (S.events.some((e) => e.respawn)) back = true; }
  assert.ok(died && back); assert.equal(S.deaths, 1); assert.equal(S.p.x, sx);
});
test('verify refuses unfinished runs, extra inputs, junk and other rooms', () => {
  assert.equal(verify(0, { inputs: encodeInputs([0, 0, 0]) }).ok, false);
  assert.equal(verify(0, { inputs: SOL.r1 + ',a5' }).ok, false);
  assert.equal(verify(0, { inputs: 'q1' }).ok, false); assert.equal(verify(0, {}).ok, false); assert.equal(verify(42, { inputs: 'a1' }).ok, false);
  assert.equal(verify(1, { inputs: SOL.r1 }).ok, false);
});
test('a held jump only jumps once; time runs out at the limit', () => {
  const S = newRun('r1'); let jumps = 0;
  for (let i = 0; i < 240; i++) { step(S, J); jumps += S.events.filter((e) => e.jump).length; }
  assert.equal(jumps, 1);
  const T2 = newRun('r1'); for (let i = 0; i < MAX_TICKS + 5 && step(T2, 0); i++); assert.equal(T2.result.won, false);
});
test('the solver still finds room 1 with all cores', () => {
  const a = solve('r1', { budget: 60000 }); assert.ok(a.codes); assert.equal(a.result.cores, a.result.total);
});
