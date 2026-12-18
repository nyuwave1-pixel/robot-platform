import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../src/verify.js';
test('verify rejects junk', () => {
  for (const p of [null, {}, { inputs: 5 }, { inputs: 'zz' }, { inputs: '0999999999' }, { inputs: '' }, { inputs: 'c5' }]) assert.equal(verify(0, p).ok, false);
  assert.equal(verify(99, { inputs: '010' }).ok, false);
});
test('a short run that has not ended is not a result', () => { assert.equal(verify(0, { inputs: '3300' }).ok, false); });
