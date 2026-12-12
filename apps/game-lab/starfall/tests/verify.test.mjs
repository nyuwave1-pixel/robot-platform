import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../src/verify.js';
test('verify rejects junk', () => {
  for (const p of [null, {}, { inputs: 5 }, { inputs: 'zz' }, { inputs: '0999999999' }, { inputs: '' }]) assert.equal(verify(0, p).ok, false);
  assert.equal(verify(99, { inputs: '010' }).ok, false);
});
