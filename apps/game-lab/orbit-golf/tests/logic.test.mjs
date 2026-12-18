import test from 'node:test';
import assert from 'node:assert/strict';
import { newHole, shoot, settle, tick, sn, cs, HOLES, MAX_STROKES, mulligan, snapshot } from '../src/logic.js';
import { verify, replay } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';
import { play } from '../src/bot.js';

test('own sine matches Math.sin closely', () => {
  for (let a = -20; a < 20; a += 0.137) { assert.ok(Math.abs(sn(a) - Math.sin(a)) < 1e-6, a); assert.ok(Math.abs(cs(a) - Math.cos(a)) < 1e-6, a); }
});
test('levels list matches the holes', () => { assert.equal(LEVELS.length, HOLES.length); LEVELS.forEach((L, i) => assert.equal(L.level, HOLES[i].id)); });
test('shots are only taken at rest with integer inputs in range', () => {
  const S = newHole('h1');
  for (const [a, p] of [[-1, 10], [720, 10], [10, 0], [10, 101], [1.5, 10], [10, 2.5]]) assert.equal(shoot(S, a, p), false);
  assert.equal(shoot(S, 540, 20), true); assert.equal(shoot(S, 540, 20), false);
  settle(S); assert.equal(S.moving, false);
});
test('same shots give the same hole', () => {
  const a = replay('h9', [[600, 70], [500, 40], [560, 30]]), b = replay('h9', [[600, 70], [500, 40], [560, 30]]);
  assert.deepEqual([a.ball, a.strokes, a.penalties, a.result], [b.ball, b.strokes, b.penalties, b.result]);
});
test('the bot holes out every hole, and verify accepts its shots', () => {
  HOLES.forEach((h, i) => {
    const S = play(h.id, { aStep: 12, powers: [8, 14, 22, 32, 44, 58, 74, 90, 100] });
    assert.ok(S.result.holed, h.id);
    const v = verify(i, { shots: S.shots }); assert.ok(v.ok, h.id); assert.equal(v.strokes, S.result.strokes); assert.equal(v.grade, S.result.grade);
  });
});
test('verify rejects junk, a ball not in the cup and extra shots', () => {
  assert.equal(verify(0, null).ok, false); assert.equal(verify(0, { shots: [] }).ok, false); assert.equal(verify(99, { shots: [[540, 50]] }).ok, false);
  assert.equal(verify(0, { shots: [[540, 5]] }).ok, false);
  assert.equal(verify(0, { shots: [['540', 50]] }).ok, false);
  const S = play('h1'); assert.equal(verify(0, { shots: [...S.shots, [540, 10]] }).ok, false);
});
test('a ball that is never holed stops at the stroke limit', () => {
  const S = newHole('h1'); for (let i = 0; i < 20 && !S.result; i++) { shoot(S, 0, 3); settle(S); }
  assert.ok(S.result && !S.result.holed); assert.equal(S.result.grade, 'C'); assert.ok(S.strokes <= MAX_STROKES);
});
test('a black hole costs a stroke and puts the ball back', () => {
  const S = newHole('h7'); S.ball.x = 210; S.ball.y = 470; let seen = false;
  shoot(S, 540, 12); while (tick(S) || S.events.length) { if (S.events.some((e) => e.void)) seen = true; if (!S.moving) break; }
  assert.ok(seen, 'fell in'); assert.equal(S.penalties, 1); assert.deepEqual([S.ball.x, S.ball.y], [210, 470]);
});
test('a wormhole moves the ball across', () => {
  const S = newHole('h6'); S.ball.x = 120; S.ball.y = 260; let seen = false;
  shoot(S, 540, 20); for (let n = 0; n < 4000 && S.moving; n++) { tick(S); if (S.events.some((e) => e.worm)) seen = true; }
  assert.ok(seen);
});
test('a mulligan restores the shot before and marks the hole unranked', () => {
  const S = newHole('h2'); const before = snapshot(S); shoot(S, 540, 40); settle(S);
  assert.ok(mulligan(S, before)); assert.equal(S.strokes, 0); assert.equal(S.unranked, true); assert.deepEqual([S.ball.x, S.ball.y], HOLES[1].tee);
});
