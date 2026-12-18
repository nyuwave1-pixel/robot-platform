import test from 'node:test';
import assert from 'node:assert/strict';
import { bestRun } from '../src/bot.js';
import { verify } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';

test('a won mission verifies; tampered or unfinished proofs do not', () => {
  LEVELS.forEach((L, i) => {
    const S = bestRun(L.mission), proof = { actions: S.actions.join(',') }, r = verify(i, proof);
    assert.equal(r.ok, true, L.id); assert.equal(r.metric, S.result.turns); assert.equal(r.stars, { S: 3, A: 2, B: 1 }[r.grade] || 0, L.id);
  });
  const good = bestRun('m1').actions.join(',');
  assert.equal(verify(0, { actions: good.split(',').slice(0, -1).join(',') }).ok, false, 'unfinished');
  assert.equal(verify(0, { actions: 'm0.00,' + good }).ok, false, 'illegal move first');
  assert.equal(verify(1, { actions: good }).ok, false, 'other mission');
  assert.equal(verify(99, { actions: good }).ok, false);
});

test('a proof that uses guard verifies; an illegal guard rejects the proof', async () => {
  const { newGame, apply } = await import('../src/logic.js'); const { bot } = await import('../src/bot.js');
  for (const [i, id] of [[0, 'm1'], [1, 'm2']]) {
    const S = newGame(id); apply(S, { a: 'guard', u: S.units.find((u) => u.kind === 'vanguard').id }); bot(S);
    const actions = S.actions.join(','); assert.ok(actions.startsWith('g'));
    const r = verify(i, { actions }); assert.equal(r.ok, S.result.won, id); assert.equal(r.turns, S.result.turns); assert.equal(r.score, S.result.score);
    if (i === 0) { assert.equal(r.ok, true); assert.equal(verify(0, { actions: actions.replace(/^g(\d+)/, 'g$1,g$1') }).ok, false, 'guard twice'); }
  }
  assert.equal(verify(0, { actions: 'g9,e' }).ok, false, 'guard by a unit that does not exist');
});
