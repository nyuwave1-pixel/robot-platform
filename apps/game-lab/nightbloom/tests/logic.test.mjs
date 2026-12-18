import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, sn, cs, encodeInputs, decodeInputs, NIGHTS, continueRun, upgradePool, MAX_WEAPONS } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { play } from '../src/bot.js';

test('own sine matches Math.sin closely', () => {
  for (let a = -20; a < 20; a += 0.137) { assert.ok(Math.abs(sn(a) - Math.sin(a)) < 1e-6, a); assert.ok(Math.abs(cs(a) - Math.cos(a)) < 1e-6, a); }
});
test('input encoding round-trips and rejects junk', () => {
  const codes = [0, 0, 3, 3, 3, 11, 9, 8];
  assert.deepEqual(decodeInputs(encodeInputs(codes)), codes);
  assert.throws(() => decodeInputs('c3')); assert.throws(() => decodeInputs('30')); assert.throws(() => decodeInputs('!2'));
});
test('standing still loses (no free wins)', () => {
  const S = newGame('n1'); let n = 0;
  while (n++ < 30 * 600) { if (!step(S, S.offer ? 9 : 0)) break; }
  assert.ok(S.result && !S.result.won);
});
test('the night waits during a level-up and only pick codes close it', () => {
  const S = newGame('n1'); let n = 0;
  while (!S.offer && n++ < 30 * 120) step(S, (n >> 5) % 8 + 1);
  assert.ok(S.offer, 'a level-up opened'); const t = S.t;
  step(S, 3); step(S, 0); assert.equal(S.t, t); assert.ok(S.offer);
  const before = JSON.stringify([S.weapons, S.charms]); step(S, 10); assert.equal(S.offer, null); assert.notEqual(JSON.stringify([S.weapons, S.charms]), before);
});
test('offers never exceed the weapon slots', () => {
  const S = newGame('n1'); S.weapons = { spark: 1, aura: 1, moths: 1, thorns: 1 };
  assert.equal(Object.keys(S.weapons).length, MAX_WEAPONS);
  assert.ok(!upgradePool(S).some((o) => o.kind === 'w' && o.k === 'comet'));
});
test('same inputs give the same night', () => {
  const { S, codes } = play('n1', {}, 30 * 90);
  const S2 = newGame('n1'); for (const c of codes) if (!step(S2, c)) break;
  assert.equal(S2.kills, S.kills); assert.equal(S2.p.x, S.p.x); assert.equal(S2.foes.length, S.foes.length); assert.equal(S2.level, S.level);
});
test('revive marks the night unranked and only after a loss', () => {
  const S = newGame('n1'); assert.equal(continueRun(S), false);
  while (step(S, S.offer ? 9 : 0));
  assert.equal(continueRun(S), true); assert.equal(S.unranked, true); assert.equal(S.result, null); assert.ok(S.p.hp > 0);
});
for (const n of NIGHTS) test(`bot night ${n.id} verifies to the same result`, () => {
  const { S, codes } = play(n.id);
  const v = verify(NIGHTS.indexOf(n), { inputs: encodeInputs(codes) });
  assert.ok(S.result, 'night ended');
  assert.equal(v.ok, S.result.won); if (S.result.won) assert.equal(v.metric, S.result.score);
  console.log(`  ${n.id}: won=${S.result.won} score=${S.result.score} grade=${S.result.grade} kills=${S.result.kills} lv=${S.result.level} hp=${S.result.hp} ticks=${S.t} tokens=${encodeInputs(codes).split(',').length}`);
});
