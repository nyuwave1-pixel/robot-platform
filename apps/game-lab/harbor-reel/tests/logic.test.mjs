import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { STAGES, newGame, step, encodeInputs, decodeInputs, depthAt, spotAt, castDistance, chargePower, grade, TPS } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { botInputs } from '../src/bot.js';

const play = (id, codes) => { const S = newGame(id); for (const c of codes) if (!step(S, c)) break; return S; };

test('upstream Tidewater modules are byte-identical to the recorded commit', () => {
  const want = {
    'FishTable.js': 'a65386507d31588ef2a1a389cf4625d73d961c8fb1a2c493b042acee2f75def5',
    'Bites.js': '6b4937f91e6f615c5db0ccda4de13fe70a953296d98aca714d9c35fde9831461',
    'CatchMinigame.js': 'f3e18628b60c782daf2cd5f8a6ab888820e071789aaa390bf3494c0a2180326a',
  };
  for (const [f, h] of Object.entries(want)) assert.equal(createHash('sha256').update(readFileSync(new URL(`../src/tidewater/${f}`, import.meta.url))).digest('hex'), h, f);
});

test('same inputs give the same trip (deterministic)', () => {
  const { codes, S } = botInputs('noon-reef', { power: 0.15, greed: 0.7 });
  const R = play('noon-reef', codes);
  assert.equal(R.money, S.money); assert.deepEqual(R.catches, S.catches); assert.equal(R.t, STAGES[1].limit * TPS);
});

test('a skilled run clears every stage and the verifier accepts its proof', () => {
  const best = { 'dawn-pier': 0.3, 'noon-reef': 0.15, 'dusk-bay': 0.3, offshore: 0.3, 'night-giant': 0.15 };
  STAGES.forEach((st, i) => {
    const { codes, S } = botInputs(st.id, { power: best[st.id], greed: 0.7 });
    assert.ok(S.result.won, `${st.id}: ${S.money} < ${st.goal}`);
    const v = verify(i, { inputs: encodeInputs(codes) });
    assert.equal(v.ok, true, st.id); assert.equal(v.score, S.money); assert.equal(v.grade, S.result.grade);
  });
});

test('reeling non-stop loses fish: skill decides the result', () => {
  for (const st of STAGES) {
    const S = newGame(st.id); let prev = 0;
    while (!S.result) { let c; if (S.phase === 'aim') c = S.charge > 0 && chargePower(S.charge) > 0.5 ? 0 : 1; else if (S.phase === 'bite') c = prev ? 0 : 1; else if (S.phase === 'fight') c = 1; else c = 0; step(S, c); prev = c; }
    assert.ok(S.lost > 0, st.id); assert.equal(S.result.won, false, `${st.id} won by holding the button (${S.money})`);
  }
});

test('the verifier refuses tampered, short, padded and failed proofs', () => {
  const { codes } = botInputs('dawn-pier', { power: 0.3, greed: 0.7 });
  assert.equal(verify(0, { inputs: encodeInputs(codes) }).ok, true);
  assert.equal(verify(0, { inputs: encodeInputs(codes.slice(0, codes.length - 60)) }).ok, false, 'trip cut short');
  assert.equal(verify(0, { inputs: encodeInputs([...codes, 0, 0]) }).ok, false, 'ticks past the end');
  assert.equal(verify(0, { inputs: encodeInputs(codes.map(() => 0)) }).ok, false, 'nothing caught');
  assert.equal(verify(0, { inputs: 'X5' }).ok, false); assert.equal(verify(0, null).ok, false); assert.equal(verify(9, { inputs: '.1' }).ok, false);
  assert.throws(() => decodeInputs('.0')); assert.throws(() => decodeInputs('H' + (10 ** 7)));
});

test('striking with no bite spooks the fish; a missed bite is counted', () => {
  const S = newGame('dawn-pier');
  for (let k = 0; k < 20; k++) step(S, 1); step(S, 0);              // cast
  while (S.phase !== 'wait') step(S, 0);
  step(S, 1); step(S, 0); assert.equal(S.spooked, 1);
  while (S.phase !== 'bite') step(S, 0);
  while (S.phase === 'bite') step(S, 0);
  assert.equal(S.missed, 1); assert.equal(S.phase, 'wait');
});

test('geography: depth, reef and cast distance', () => {
  const reef = STAGES[1];
  assert.equal(depthAt(reef, 0), 2); assert.equal(depthAt(reef, 10), 4); assert.ok(depthAt(reef, 20) > 4);
  assert.ok(spotAt(reef, 17).reef > 0.5); assert.equal(spotAt(STAGES[0], 10).reef, 0);
  assert.equal(castDistance(reef, 0), 3); assert.equal(castDistance(reef, 1), reef.maxCast);
  assert.equal(chargePower(0), 0); assert.ok(Math.abs(chargePower(1.3 * TPS) - 1) < 1e-9); assert.ok(chargePower(2 * 1.3 * TPS) < 1e-9);
  assert.equal(grade(reef, 0), 'D'); assert.equal(grade(reef, reef.goal), 'B'); assert.equal(grade(reef, reef.goal * 2), 'S');
});
