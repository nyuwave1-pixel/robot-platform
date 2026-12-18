import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from '../src/logic.js';
import { bot } from '../src/bot.js';
import { verify } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';

test('bot wins verify on every level; tampered and unfinished proofs fail', () => {
  LEVELS.forEach((L, i) => { const S = bot(newGame(L.level)), r = verify(i, { actions: S.actions.join(',') }); assert.equal(r.ok, true, L.id); assert.equal(r.score, S.result.score); });
  const good = bot(newGame('l1')).actions.join(',');
  assert.equal(verify(0, { actions: good.split(',').filter((t) => t !== 'w').join(',') }).ok, false, 'no waves played');
  assert.equal(verify(0, { actions: 'b0.1a,' + good }).ok, false, 'building on the path');
  assert.equal(verify(9, { actions: good }).ok, false);
});
