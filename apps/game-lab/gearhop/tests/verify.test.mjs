import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verify, replay } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';
import { encodeInputs, decodeInputs } from '../src/logic.js';

// Real clears found by the test bot (src/bot.js) with the game rules — every stage, all three cogs.
const SOL = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url), 'utf8'));

test('levels.js lists every stage in order', () => {
  assert.equal(LEVELS.length, 8); assert.deepEqual(LEVELS.map((l) => l.id), ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8']);
});

test('every stage has a verified clear with all cogs', () => {
  LEVELS.forEach((L, i) => {
    const r = verify(i, SOL[L.id]);
    assert.ok(r.ok, L.id); assert.equal(r.cogs, 3, L.id); assert.equal(r.metric, r.ticks); assert.ok(r.ticks > 0 && r.ticks < 60 * 60, L.id);
    assert.equal(r.stars, 3, `${L.id} (${r.seconds.toFixed(1)} s, par ${LEVELS[i] && L.id})`); assert.equal(r.grade, 'S');
  });
});

test('a proof for one stage does not clear another', () => {
  assert.equal(verify(1, SOL.g1).ok, false);
  assert.equal(verify(0, SOL.g8).ok, false);
});

test('an unfinished or tampered run is rejected', () => {
  const codes = decodeInputs(SOL.g1.inputs);
  assert.equal(verify(0, { inputs: encodeInputs(codes.slice(0, codes.length - 60)) }).ok, false, 'stops short of the exit');
  assert.equal(verify(0, { inputs: encodeInputs(codes.map(() => 2)) }).ok, false, 'just holding right falls in a pit');
  assert.equal(verify(0, { inputs: '' }).ok, false);
});

test('junk proofs are rejected without throwing', () => {
  for (const p of [null, undefined, 5, 'x', {}, { inputs: 5 }, { inputs: 'zz' }, { inputs: '2' + '9'.repeat(9) }, { inputs: '2,'.repeat(40000) }, { inputs: '299999,'.repeat(10) + '21' }])
    assert.equal(verify(0, p).ok, false, JSON.stringify(p)?.slice(0, 40));
  assert.equal(verify(-1, SOL.g1).ok, false); assert.equal(verify(8, SOL.g1).ok, false);
});

test('extra inputs after the exit do not change the result', () => {
  const codes = decodeInputs(SOL.g2.inputs), a = verify(1, SOL.g2), b = verify(1, { inputs: encodeInputs([...codes, ...Array(500).fill(1)]) });
  assert.deepEqual(a, b); assert.equal(replay('g2', codes).result.won, true);
});
