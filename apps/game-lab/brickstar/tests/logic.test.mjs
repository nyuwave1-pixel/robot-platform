import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, newGame, step, encodeInputs, decodeInputs, continueRun, LIVES, MAX_TICKS } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';
import { botInput } from '../src/bot.js';

const play = (id, pick) => { const S = newGame(id), codes = []; while (true) { const c = pick(S); codes.push(c); if (!step(S, c)) break; } return { S, codes }; };

test('ten stages, unique ids, rows 10 wide, each has breakable blocks', () => {
  assert.equal(STAGES.length, 10); assert.equal(new Set(STAGES.map((s) => s.id)).size, 10); assert.equal(LEVELS.length, 10);
  for (const s of STAGES) { for (const r of s.rows) assert.equal(r.length, 10, s.id); assert.ok(newGame(s.id).left > 0); }
});
test('input encoding round-trips and rejects bad tokens', () => {
  const c = [0, 0, 1, 2, 2, 2, 5, 3, 3, 0]; assert.deepEqual(decodeInputs(encodeInputs(c)), c);
  assert.throws(() => decodeInputs('z3')); assert.throws(() => decodeInputs('a0')); assert.throws(() => decodeInputs('a5', 3));
});
test('same inputs give the same game (deterministic)', () => {
  const a = play('s4', (S) => botInput(S)), b = newGame('s4');
  for (const c of a.codes) step(b, c);
  assert.deepEqual(b.result, a.S.result);
});
test('bot clears every stage and verify agrees on the score', () => {
  STAGES.forEach((s, i) => {
    const { S, codes } = play(s.id, (S) => botInput(S));
    assert.ok(S.result.won, s.id);
    const v = verify(i, { inputs: encodeInputs(codes) });
    assert.ok(v.ok, s.id); assert.equal(v.score, S.result.score); assert.equal(v.grade, S.result.grade);
  });
});
test('doing nothing loses all lives; verify refuses a lost run', () => {
  const { S, codes } = play('s1', () => 0);
  assert.equal(S.result.won, false); assert.equal(S.result.lost, LIVES); assert.ok(S.t < MAX_TICKS);
  assert.equal(verify(0, { inputs: encodeInputs(codes) }).ok, false);
});
test('verify refuses extra inputs after the clear, junk and wrong stages', () => {
  const { codes } = play('s1', (S) => botInput(S));
  assert.equal(verify(0, { inputs: encodeInputs([...codes, 0, 0]) }).ok, false);
  assert.equal(verify(0, { inputs: 'q9' }).ok, false); assert.equal(verify(0, {}).ok, false); assert.equal(verify(99, { inputs: 'a1' }).ok, false);
  assert.equal(verify(1, { inputs: encodeInputs(codes) }).ok, false);
});
test('metal never breaks, blast blocks break their neighbours', () => {
  const S = newGame('s4'), x = S.bricks.find((b) => b.k === 'X');
  const near = S.bricks.filter((b) => b !== x && Math.abs(b.x - x.x) <= 32 && Math.abs(b.y - x.y) <= 16);
  S.balls = [{ x: x.x + 16, y: x.y + 16 + 4, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }]; step(S, 0);
  assert.equal(x.alive, false); assert.ok(near.every((b) => !b.alive));
  const M = newGame('s3'), m = M.bricks.find((b) => b.k === 'M');
  M.balls = [{ x: m.x + 16, y: m.y + 16 + 4, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }]; step(M, 0);
  assert.ok(m.alive);
});
test('grades: S needs no lost ball and par time; continue makes the run unranked', () => {
  const { S } = play('s1', (S) => botInput(S)); assert.equal(S.result.lost, 0);
  assert.equal(S.result.grade, S.result.seconds <= STAGES[0].par ? 'S' : 'A');
  const L = play('s1', () => 0).S; assert.ok(continueRun(L)); assert.equal(L.unranked, true); assert.equal(L.lives, 1); assert.equal(L.result, null);
});
