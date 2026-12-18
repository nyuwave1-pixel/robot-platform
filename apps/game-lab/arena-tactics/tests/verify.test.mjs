import test from 'node:test';
import assert from 'node:assert/strict';
import { bestRun } from '../src/bot.js';
import { verify } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';

test('a won mission verifies; tampered or unfinished proofs do not', () => {
  LEVELS.forEach((L, i) => {
    const S = bestRun(L.mission), proof = { actions: S.actions.join(',') }, r = verify(i, proof);
    assert.equal(r.ok, true, L.id); assert.equal(r.metric, S.result.turns);
  });
  const good = bestRun('m1').actions.join(',');
  assert.equal(verify(0, { actions: good.split(',').slice(0, -1).join(',') }).ok, false, 'unfinished');
  assert.equal(verify(0, { actions: 'm0.00,' + good }).ok, false, 'illegal move first');
  assert.equal(verify(1, { actions: good }).ok, false, 'other mission');
  assert.equal(verify(99, { actions: good }).ok, false);
});
