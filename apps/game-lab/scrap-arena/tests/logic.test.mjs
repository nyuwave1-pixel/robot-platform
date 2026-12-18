import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { WASM_BASE64, WASM_SHA256 } from '../src/sim/wasm-bytes.js';
import { encodeRounds, decodeRounds, replayMatch, matchStatus, createRound } from '../src/logic.js';
import { botPlay } from './bot.mjs';

test('embedded wasm is the reproducible build recorded in sim-rs/BUILD.json', () => {
  const sha = createHash('sha256').update(Buffer.from(WASM_BASE64, 'base64')).digest('hex');
  assert.equal(sha, WASM_SHA256);
  assert.equal(JSON.parse(readFileSync(new URL('../sim-rs/BUILD.json', import.meta.url))).wasmSha256, sha);
});

test('input record round-trips', () => {
  const rounds = [[{ buttons: 2, aimX: 1 }, { buttons: 2, aimX: 1 }, { buttons: 10, aimX: -1 }, { buttons: 0, aimX: 0 }], [{ buttons: 4, aimX: 0 }]];
  const text = encodeRounds(rounds);
  assert.equal(text, '2.1*2,10.-1,0.0|4.0');
  assert.deepEqual(decodeRounds(text), rounds);
  for (const bad of ['2.2', '32.0', '1.0*0', 'x', '1.0*99999', '1.0;']) assert.throws(() => decodeRounds(bad), bad);
});

test('same inputs give the same round, tick for tick', () => {
  const run = () => { const r = createRound(3, 1); for (let i = 0; i < 400 && !r.over; i++) r.step({ buttons: i % 7 === 0 ? 12 : 2, aimX: 1 }); return JSON.stringify(r.state); };
  assert.equal(run(), run());
});

test('a bot in the human seat clears stage 1 and the replay agrees', () => {
  const p = botPlay(1, 1, 1);
  assert.equal(p.status.won, true);
  const m = replayMatch(1, decodeRounds(p.record));
  assert.equal(m.ok, true);
  assert.deepEqual(m.winners, p.winners);
});

test('match status: 3 wins clears, a bot reaching 3 or too many rounds loses', () => {
  assert.equal(matchStatus(1, [0, 1, 0, 0]).won, true);
  assert.equal(matchStatus(1, [1, 1, 0, 1]).lost, true);
  assert.equal(matchStatus(1, [-1, -1, -1, -1, -1, -1, -1, -1, -1]).lost, true);
  assert.equal(matchStatus(5, [2, 3, 1, 0]).over, false);
});
