import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, encodeInputs, upgradePool, canEvolve, weaponStats, EVOLVES, WEAPONS, CHARMS, MAX_LV } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { play } from '../src/bot.js';

const levelUp = (S) => { S.xp = S.need; step(S, 0); };   // one tick with a full experience bar opens the offer

test('every weapon has one evolution with a real charm, and no charm is used twice', () => {
  assert.deepEqual(Object.keys(EVOLVES).sort(), Object.keys(WEAPONS).sort());
  const charms = Object.values(EVOLVES).map((e) => e.charm);
  for (const c of charms) assert.ok(CHARMS[c], c);
  assert.equal(new Set(charms).size, charms.length);
});
test('evolution needs max level and the paired charm', () => {
  const S = newGame('n1');
  assert.equal(canEvolve(S, 'spark'), false);
  S.weapons.spark = MAX_LV; assert.equal(canEvolve(S, 'spark'), false, 'no charm yet');
  S.charms.boots = 1; assert.equal(canEvolve(S, 'spark'), false, 'wrong charm');
  S.charms.hands = 1; assert.equal(canEvolve(S, 'spark'), true);
  S.weapons.spark = MAX_LV - 1; assert.equal(canEvolve(S, 'spark'), false, 'below max level');
  assert.equal(canEvolve(S, 'comet'), false, 'weapon not owned');
});
test('a ready evolution is always the first card, and taking it changes the weapon for good', () => {
  const S = newGame('n1'); S.weapons.spark = MAX_LV; S.charms.hands = 1;
  const before = weaponStats(S, 'spark');
  levelUp(S);
  assert.ok(S.offer, 'offer opened'); assert.deepEqual(S.offer[0], { kind: 'e', k: 'spark' }); assert.equal(S.offer.length, 3);
  step(S, 9);
  assert.equal(S.offer, null); assert.equal(S.evolved.spark, true); assert.ok(S.events.some((e) => e.evolve === 'spark'));
  const after = weaponStats(S, 'spark');
  assert.equal(after.evo, true); assert.ok(after.dmg > before.dmg && after.n > before.n && after.pierce > before.pierce && after.cd < before.cd);
  assert.equal(S.weapons.spark, MAX_LV, 'level is kept');
  assert.ok(!upgradePool(S).some((o) => o.k === 'spark'), 'neither the weapon nor the evolution is offered again');
  assert.equal(canEvolve(S, 'spark'), false);
});
test('skipping the evolution keeps it on the table for the next level-up', () => {
  const S = newGame('n1'); S.weapons.spark = MAX_LV; S.charms.hands = 1;
  levelUp(S); step(S, 10); assert.ok(!S.evolved.spark);
  levelUp(S); assert.deepEqual(S.offer[0], { kind: 'e', k: 'spark' });
});
test('no evolution card without the recipe', () => {
  const S = newGame('n1'); S.weapons.spark = MAX_LV;
  levelUp(S); assert.ok(S.offer.every((o) => o.kind !== 'e'));
});
test('the evolved wand fires its own volley; evolved numbers beat max level for every weapon', () => {
  const S = newGame('n1'); S.weapons.spark = MAX_LV; S.evolved.spark = true; S.cd.spark = 0;
  S.foes.push({ id: 999, kind: 'golem', x: S.p.x + 200, y: S.p.y, hp: 9999, max: 9999, hitCd: 0, slow: 0, zig: 0 });
  step(S, 0);
  const shots = S.shots.filter((s) => s.k === 'spark');
  assert.equal(shots.length, EVOLVES.spark.n); assert.ok(shots.every((s) => s.evo && s.dmg === EVOLVES.spark.dmg));
  for (const k of Object.keys(EVOLVES)) {
    const G = newGame('n1'); G.weapons[k] = MAX_LV; const a = weaponStats(G, k); G.evolved[k] = true; const b = weaponStats(G, k);
    assert.ok(b.dmg > a.dmg, k + ' dmg'); assert.ok(b.n >= a.n && b.r >= a.r && b.cd <= a.cd, k + ' other numbers');
  }
});
test('the evolved halo heals while it burns, never above max', () => {
  const S = newGame('n1'); S.weapons = { aura: MAX_LV }; S.evolved.aura = true; S.cd.aura = 0; S.p.hp = 50;
  S.foes.push({ id: 999, kind: 'golem', x: S.p.x + 100, y: S.p.y, hp: 9999, max: 9999, hitCd: 0, slow: 0, zig: 0 });
  step(S, 0); assert.equal(S.p.hp, 50 + EVOLVES.aura.heal);
  S.p.hp = S.p.max; S.cd.aura = 0; step(S, 0); assert.equal(S.p.hp, S.p.max);
});
test('damage is counted per weapon and adds up to the total', () => {
  const { S } = play('n1', {}, 30 * 100);
  const sum = Object.values(S.dmgBy).reduce((a, b) => a + b, 0);
  assert.ok(sum > 0); assert.equal(sum, S.dmgDealt);
  for (const k of Object.keys(S.dmgBy)) assert.ok(WEAPONS[k], k);
});
test('a night with an evolution replays to the same score in verify', () => {
  const { S, codes } = play('n3');
  assert.ok(S.result && S.result.won, 'bot wins night 3'); assert.ok(S.result.evolved >= 1, 'the bot evolved a weapon');
  const v = verify(2, { inputs: encodeInputs(codes) });
  assert.equal(v.ok, true); assert.equal(v.metric, S.result.score); assert.equal(v.evolved, S.result.evolved);
  // the same night with the evolution pick replaced by another card is a different night: the proof covers the choice
  const G = newGame('n3'); let at = -1;
  for (let i = 0; i < codes.length; i++) { if (G.offer && G.offer[codes[i] - 9]?.kind === 'e') { at = i; break; } step(G, codes[i]); }
  assert.ok(at >= 0); const alt = codes.slice(); alt[at] = codes[at] === 9 ? 10 : 9;
  const v2 = verify(2, { inputs: encodeInputs(alt) });
  assert.notEqual(v2.score, v.score);
});
