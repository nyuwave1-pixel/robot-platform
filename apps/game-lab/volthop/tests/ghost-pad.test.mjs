// Personal-best ghost (a stored input list replayed by the real rules) and the gamepad → input mask mapping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOMS } from '../src/rooms.js';
import { newRun, step, decodeInputs, encodeInputs, ghostTrack, ghostAt, ghostDelta, beatsGhost, padCode, GHOST_DEAD, L, R, J, D, T, PW, PH, TICK } from '../src/logic.js';
import { verify } from '../src/verify.js';
const SOL = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url), 'utf8'));

test('ghost track: one position per tick, same result as verify, ends at the door', () => {
  ROOMS.forEach((r, i) => {
    const g = ghostTrack(r.id, SOL[r.id]), v = verify(i, { inputs: SOL[r.id] }), n = decodeInputs(SOL[r.id]).length;
    assert.ok(g, r.id); assert.equal(g.ticks, n, r.id); assert.equal(g.x.length, n, r.id); assert.equal(g.y.length, n, r.id); assert.equal(g.f.length, n, r.id);
    assert.equal(g.result.score, v.score, r.id); assert.equal(g.result.grade, v.grade, r.id);
    const S = newRun(r.id), e = S.G.exit, last = ghostAt(g, n);
    assert.ok(Math.abs(last.x + PW / 2 - (e.x * T + T / 2)) < 9.1 && Math.abs(last.y + PH - (e.y + 1) * T) < 10.1, r.id);
  });
});
test('ghost track follows the live run tick for tick (array or string inputs)', () => {
  const codes = decodeInputs(SOL.r4), g = ghostTrack('r4', codes), S = newRun('r4');
  assert.deepEqual(ghostTrack('r4', SOL.r4), g);
  codes.forEach((c, i) => { step(S, c); const a = ghostAt(g, i + 1); assert.ok(Math.abs(a.x - S.p.x) <= 0.05 && Math.abs(a.y - S.p.y) <= 0.05, 'tick ' + i); assert.equal(a.face, S.p.face); assert.equal(a.dash, S.p.dash > 0); });
  assert.equal(ghostAt(g, 0), null); assert.equal(ghostAt(g, g.ticks + 1), null); assert.equal(ghostAt(g, 1.5), null); assert.equal(ghostAt(null, 1), null);
});
test('ghost track refuses runs that do not finish on their last input, junk and unknown rooms', () => {
  assert.equal(ghostTrack('r1', encodeInputs([0, 0, 0])), null);
  assert.equal(ghostTrack('r1', SOL.r1 + ',a5'), null);
  assert.equal(ghostTrack('r2', SOL.r1), null);
  assert.equal(ghostTrack('r1', 'q1'), null); assert.equal(ghostTrack('r1', ''), null); assert.equal(ghostTrack('r1', null), null); assert.equal(ghostTrack('nope', SOL.r1), null);
  assert.equal(ghostTrack('r1', [2, 99, 2]), null); assert.equal(ghostTrack('r1', [2.5]), null);
});
test('a ghost that died on the way is hidden while it is dead, and its proof still verifies', () => {
  // walk into the first pit of room 1, wait for the respawn, then play the stored solution
  const S = newRun('r1'), pre = []; let back = false;
  while (!back) { pre.push(R); step(S, R); back = S.events.some((e) => e.respawn); }
  pre.push(0, 0, 0, 0);   // let go of everything so the solution's first jump is a fresh press
  const codes = pre.concat(decodeInputs(SOL.r1)), g = ghostTrack('r1', codes), v = verify(0, { inputs: encodeInputs(codes) });
  assert.ok(g && v.ok); assert.equal(g.result.deaths, 1); assert.equal(v.deaths, 1); assert.equal(g.result.score, v.score);
  const deadTick = g.f.findIndex((f) => f & GHOST_DEAD) + 1;
  assert.ok(deadTick > 0); assert.equal(ghostAt(g, deadTick), null); assert.ok(ghostAt(g, pre.length));
});
test('ghost delta and the rule for replacing the stored ghost', () => {
  const g = ghostTrack('r5', SOL.r5);
  assert.equal(ghostDelta(g, g.ticks), 0); assert.equal(ghostDelta(g, g.ticks + 120), 1); assert.equal(ghostDelta(g, g.ticks - 60), -0.5); assert.equal(ghostDelta(g, g.ticks + 1), Math.round(TICK * 100) / 100);
  const win = (score, extra = {}) => ({ won: true, score, unranked: false, ...extra });
  assert.equal(beatsGhost(null, win(1500), 900), true);
  assert.equal(beatsGhost({ n: 1500, t: 900 }, win(1600), 1200), true);
  assert.equal(beatsGhost({ n: 1500, t: 900 }, win(1400), 500), false);
  assert.equal(beatsGhost({ n: 1500, t: 900 }, win(1500), 899), true);
  assert.equal(beatsGhost({ n: 1500, t: 900 }, win(1500), 900), false);
  assert.equal(beatsGhost(null, win(1500, { unranked: true }), 900), false);
  assert.equal(beatsGhost(null, { won: false, score: 0 }, 900), false); assert.equal(beatsGhost(null, null, 900), false);
});
test('gamepad mapping: stick with dead zone, d-pad, A jump, X / B / RB / RT dash', () => {
  const btn = (...on) => { const b = Array(17).fill(false); for (const i of on) b[i] = true; return b; };
  assert.equal(padCode(), 0); assert.equal(padCode(btn(), [0, 0]), 0);
  assert.equal(padCode(btn(), [0.2, 0]), 0); assert.equal(padCode(btn(), [-0.2, 0]), 0);
  assert.equal(padCode(btn(), [0.6, 0]), R); assert.equal(padCode(btn(), [-0.6, 0]), L); assert.equal(padCode(btn(), [0, 1]), 0);
  assert.equal(padCode(btn(14)), L); assert.equal(padCode(btn(15)), R); assert.equal(padCode(btn(14, 15)), L | R);
  assert.equal(padCode(btn(0)), J); for (const i of [1, 2, 5, 7]) assert.equal(padCode(btn(i)), D, 'button ' + i);
  for (const i of [3, 4, 6, 8, 9, 12, 13, 16]) assert.equal(padCode(btn(i)), 0, 'button ' + i);
  assert.equal(padCode(btn(0, 2, 15), [0.9, 0]), R | J | D);
  assert.equal(padCode(btn(), [NaN]), 0); assert.equal(padCode(btn(), [0.6], 0.8), 0);
});
test('a gamepad-driven run is the same proof as a keyboard run', () => {
  // translate the stored solution of room 3 into pad states and back through padCode
  const codes = decodeInputs(SOL.r3), viaPad = codes.map((c) => { const b = Array(17).fill(false); b[14] = !!(c & L); b[15] = !!(c & R); b[0] = !!(c & J); b[2] = !!(c & D); return padCode(b, [0, 0]); });
  assert.deepEqual(viaPad, codes); assert.ok(verify(2, { inputs: encodeInputs(viaPad) }).ok);
});
