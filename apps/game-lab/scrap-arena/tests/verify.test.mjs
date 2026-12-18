import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../src/verify.js';
import { decodeRounds, encodeRounds } from '../src/logic.js';
import { botPlay } from './bot.mjs';

const clear = botPlay(1, 1, 1); // 3-0 in the human seat (see logic.test.mjs)
const rounds = decodeRounds(clear.record);

test('a real clear verifies with stars from the replay', () => {
  const v = verify(0, { rounds: clear.record });
  assert.equal(v.ok, true);
  assert.equal(v.stars, 3);
  assert.equal(v.lost, 0);
  assert.ok(v.seconds > 0 && v.score > 0);
});

test('refuses padded, cut-short, extra-round and wrong-stage records', () => {
  const pad = rounds.map((r) => r.slice()); pad[0].push({ buttons: 0, aimX: 0 });
  const cut = rounds.map((r) => r.slice()); cut[2].pop();
  const extra = [...rounds, [{ buttons: 0, aimX: 0 }]];
  for (const r of [pad, cut, extra]) assert.equal(verify(0, { rounds: encodeRounds(r) }).ok, false);
  assert.equal(verify(1, { rounds: clear.record }).ok, false);
});

test('refuses lost matches and malformed proofs', () => {
  const lost = botPlay(3, 0, 1); // a passive-ish bot against THE CHAMP
  if (!lost.status.won) assert.equal(verify(2, { rounds: lost.record }).ok, false);
  for (const p of [null, {}, { rounds: 5 }, { rounds: 'abc' }, { rounds: 'x'.repeat(200001) }]) assert.equal(verify(0, p).ok, false);
  assert.equal(verify(-1, { rounds: clear.record }).ok, false);
  assert.equal(verify(5, { rounds: clear.record }).ok, false);
});

test('a 200000-character proof with thousands of rounds is refused before it is expanded', () => {
  const huge = Array(22222).fill('0.0*2400').join('|').slice(0, 200000);
  const t = Date.now();
  assert.equal(verify(0, { rounds: huge }).ok, false);
  assert.ok(Date.now() - t < 500);
});
