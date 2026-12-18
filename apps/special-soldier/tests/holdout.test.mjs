// HOLDOUT wave plan and prices (src/config/holdout.js): node --test, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { holdoutWave, supplyLeft, holdPrice, HOLD_SOURCES, HOLD_SNIPERS, HOLD_MAX_ALIVE, HOLD_SHOP, HOLD_MODS, MORTAR } from '../src/config/holdout.js';
import { readFileSync } from 'node:fs';
// enemies.js imports three.js, so read its ENEMY_TYPES keys from the source text
const src = readFileSync(new URL('../src/game/enemies.js', import.meta.url), 'utf8'), body = src.slice(src.indexOf('export const ENEMY_TYPES'), src.indexOf('};', src.indexOf('export const ENEMY_TYPES')));
const ENEMY_KINDS = [...body.matchAll(/^\s+(\w+):\s+\{ name/gm)].map((m) => m[1]);

test('every fifth wave changes the rules: 3 sniper overwatch, 4 elite strike, 5 armour column', () => {
  for (let n = 1; n <= 40; n++) {
    const m = holdoutWave(n).mod, k = n % 5;
    assert.equal(m, k === 0 ? 'armor' : k === 3 ? 'sniper' : k === 4 ? 'elite' : 'standard', 'wave ' + n);
    assert.ok(HOLD_MODS[m], m);
  }
});
test('the plan is deterministic and only uses real enemy kinds and real entries', () => {
  for (let n = 1; n <= 40; n++) {
    assert.deepEqual(holdoutWave(n), holdoutWave(n));
    for (const [k, s] of holdoutWave(n).list) {
      assert.ok(ENEMY_KINDS.includes(k), k);
      if (k === 'apc') assert.equal(s, -1); else if (k === 'sniper') assert.ok(-2 - s >= 0 && -2 - s < HOLD_SNIPERS.length); else assert.ok(s >= 0 && s < HOLD_SOURCES.length, `wave ${n} source ${s}`);
    }
  }
});
test('waves grow but never pass the alive cap; no boss ever spawns', () => {
  let prev = 0;
  for (let n = 1; n <= 60; n++) { const w = holdoutWave(n), size = w.list.length; assert.ok(size <= HOLD_MAX_ALIVE, `wave ${n}: ${size}`); assert.ok(size >= 3); assert.ok(!w.list.some(([k]) => k === 'boss'));
    if (w.mod === 'standard') { assert.ok(size >= prev, `standard waves never shrink (wave ${n})`); prev = size; } }
});
test('pacing: waves 1–2 are infantry only; heavies from wave 5; the armour column brings exactly one APC', () => {
  for (const n of [1, 2]) assert.ok(holdoutWave(n).list.every(([k]) => k === 'guard' || k === 'assault'), 'wave ' + n);
  for (let n = 1; n < 5; n++) assert.ok(!holdoutWave(n).list.some(([k]) => k === 'heavy' || k === 'apc'), 'wave ' + n);
  for (const n of [5, 10, 15, 20]) assert.equal(holdoutWave(n).list.filter(([k]) => k === 'apc').length, 1);
  for (const n of [4, 9, 14]) assert.equal(new Set(holdoutWave(n).src).size, 2, 'elite strike uses two entries');
});
test('supply points: earned score minus spending, never negative; the mortar costs more than a med kit', () => {
  assert.equal(supplyLeft(1999.6, 500), 1499); assert.equal(supplyLeft(300, 500), 0);
  assert.ok(HOLD_SHOP.mortar > HOLD_SHOP.medkit && HOLD_SHOP.medkit > 0);
  assert.ok(MORTAR.shells * MORTAR.gap < MORTAR.delay + 3, 'the strike finishes within seconds of the wave arriving');
});

// Economy model: a perfect player (every hostile killed, no headshot bonus) earns each kind's score plus the clear
// bonus 100×wave. Scores read from enemies.js source text (the same file the game uses).
const SCORE = Object.fromEntries([...body.matchAll(/^\s+(\w+):\s+\{ name.*?score: (\d+)/gm)].map((m) => [m[1], +m[2]]));
const income = (n) => holdoutWave(n).list.reduce((a, [k]) => a + SCORE[k], 0) + 100 * n;
test('supply prices climb with the wave: early buys are a choice, late buys are never free', () => {
  assert.equal(Object.keys(SCORE).length, ENEMY_KINDS.length, 'every enemy kind has a score');
  assert.ok(holdPrice('medkit', 1) <= income(1), 'a clean wave 1 pays for the first med kit');
  assert.ok(holdPrice('medkit', 1) + holdPrice('mortar', 3) <= income(1) + income(2) + income(3), 'med kit after wave 1 and a mortar by the wave 3 break');
  for (let n = 1; n <= 15; n++) assert.ok(holdPrice('medkit', n) + holdPrice('mortar', n) >= income(n), `wave ${n}: med kit + mortar every break must cost at least a wave's income (${holdPrice('medkit', n) + holdPrice('mortar', n)} vs ${income(n)})`);
  for (let n = 5; n <= 15; n++) assert.ok(holdPrice('mortar', n) <= income(n), `wave ${n}: one clean wave still pays for a mortar`);
  for (let n = 1; n < 30; n++) assert.ok(holdPrice('medkit', n + 1) > holdPrice('medkit', n) && holdPrice('mortar', n + 1) > holdPrice('mortar', n));
});

test('records are kept per difficulty; an old single record moves to REGULAR', async () => {
  const { holdRecord, holdRecordAfter, holdRecords } = await import('../src/config/holdout.js');
  assert.deepEqual(holdRecord(undefined, 'veteran'), { best: 0, bestScore: 0, runs: 0 }, 'nothing saved yet');
  const legacy = { best: 7, bestScore: 9100, runs: 4, last: { cleared: 5, score: 6000, at: 1 } };
  assert.deepEqual(holdRecords(legacy), { regular: legacy }, 'pre-split save is filed under REGULAR');
  assert.equal(holdRecord(legacy, 'recruit').best, 0, 'other difficulties start empty');
  const a = holdRecordAfter(legacy, 'veteran', { cleared: 3, score: 2500 }, 2);
  assert.deepEqual(a.old, { best: 0, bestScore: 0, runs: 0 }, 'a first VETERAN run is compared with nothing, not the REGULAR record');
  assert.deepEqual(a.rec, { best: 3, bestScore: 2500, runs: 1, last: { cleared: 3, score: 2500, at: 2 } });
  assert.deepEqual(a.saved.byDiff.regular, legacy, 'the REGULAR record is untouched');
  const b = holdRecordAfter(a.saved, 'regular', { cleared: 2, score: 9500 }, 3);
  assert.deepEqual([b.rec.best, b.rec.bestScore, b.rec.runs], [7, 9500, 5], 'best wave kept, best score raised, run counted');
  assert.equal(b.saved.byDiff.veteran.best, 3, 'VETERAN kept');
});

test('medals: BRONZE / SILVER / GOLD sit on the armour waves, are read from the best wave, and a run names only the highest new one', async () => {
  const { HOLD_MEDALS, holdMedal, holdNextMedal, holdNewMedal } = await import('../src/config/holdout.js');
  assert.deepEqual(HOLD_MEDALS.map((m) => m.id), ['bronze', 'silver', 'gold']);
  for (const m of HOLD_MEDALS) assert.equal(holdoutWave(m.wave).mod, holdoutWave(5).mod, `${m.label} needs an armour column cleared (wave ${m.wave})`);
  assert.equal(holdMedal(4), null); assert.equal(holdMedal(5).id, 'bronze'); assert.equal(holdMedal(14).id, 'silver'); assert.equal(holdMedal(40).id, 'gold');
  assert.equal(holdNextMedal(0).id, 'bronze'); assert.equal(holdNextMedal(9).id, 'silver'); assert.equal(holdNextMedal(15), null, 'nothing left after GOLD');
  assert.equal(holdNewMedal(3, 4), null, 'no medal yet');
  assert.equal(holdNewMedal(4, 5).id, 'bronze');
  assert.equal(holdNewMedal(6, 9), null, 'BRONZE already held');
  assert.equal(holdNewMedal(2, 12).id, 'silver', 'jumping past two medals headlines only the highest');
  assert.equal(holdNewMedal(15, 20), null);
});
