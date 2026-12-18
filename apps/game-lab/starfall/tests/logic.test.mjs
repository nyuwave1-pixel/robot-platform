import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, sn, cs, encodeInputs, decodeInputs, codeOf, STAGES, continueRun } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { play } from '../src/bot.js';

test('own sine matches Math.sin closely', () => {
  for (let a = -20; a < 20; a += 0.137) { assert.ok(Math.abs(sn(a) - Math.sin(a)) < 1e-6, a); assert.ok(Math.abs(cs(a) - Math.cos(a)) < 1e-6, a); }
});
test('input encoding round-trips', () => {
  const codes = [0, 0, 0, codeOf(3, true, false), codeOf(3, true, false), 35, 1];
  assert.deepEqual(decodeInputs(encodeInputs(codes)), codes);
  assert.throws(() => decodeInputs('z0')); assert.throws(() => decodeInputs('!3'));
});
test('doing nothing loses (no free wins)', () => {
  const S = newGame('s1'); let n = 0; while (step(S, 0) && n++ < 60 * 400);
  assert.ok(S.result && !S.result.won);
});
test('same inputs give the same run', () => {
  const { S, codes } = play('s1', 60 * 40);
  const S2 = newGame('s1'); for (const c of codes) if (!step(S2, c)) break;
  assert.equal(S2.score, S.score); assert.equal(S2.p.x, S.p.x); assert.equal(S2.bullets.length, S.bullets.length);
});
test('continue marks the run unranked and only after a loss', () => {
  const S = newGame('s1'); assert.equal(continueRun(S), false);
  while (step(S, 0));
  assert.equal(continueRun(S), true); assert.equal(S.unranked, true); assert.equal(S.result, null);
});
for (const st of STAGES) test(`bot run on ${st.id} verifies to the same result`, () => {
  const { S, codes } = play(st.id);
  const v = verify(STAGES.indexOf(st), { inputs: encodeInputs(codes) });
  assert.ok(S.result, 'run ended');
  assert.equal(v.ok, S.result.won); if (S.result.won) assert.equal(v.metric, S.result.score);
  assert.equal(v.stars, S.result.won ? ({ S: 3, A: 2, B: 1 }[S.result.grade] || 0) : 0);
  console.log(`  ${st.id}: won=${S.result.won} score=${S.result.score} grade=${S.result.grade} misses=${S.result.misses} bombs=${S.result.bombs} graze=${S.result.graze} ticks=${S.t} tokens=${encodeInputs(codes).split(',').length}`);
});
