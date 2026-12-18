// HOLDOUT field mods and combos (src/config/fieldmods.js): node --test, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_MODS, MOD_CAPS, FIELD_MODS, COMBOS, computeMods, activeCombos, offerFor, modPrice, newCombos, OFFER_SIZE } from '../src/config/fieldmods.js';

const STATS = Object.keys(NO_MODS).filter((k) => k !== 'combos');

test('no mods = neutral stats, so the campaign is untouched', () => {
  const m = computeMods([]);
  for (const k of STATS) assert.equal(m[k], NO_MODS[k], k);
  assert.deepEqual(m.combos, []);
  assert.deepEqual(computeMods(['nope', 'nope']), computeMods([]), 'unknown ids are ignored');
});

test('every mod and combo is well formed and only touches known stats', () => {
  for (const [id, d] of [...Object.entries(FIELD_MODS), ...Object.entries(COMBOS)]) {
    assert.ok(d.name && d.ko && d.line, id);
    assert.ok(d.fx.length > 0, id);
    for (const [k, op, v] of d.fx) { assert.ok(STATS.includes(k), `${id}: ${k}`); assert.ok(op === 'add' || op === 'mul', id); assert.ok(Number.isFinite(v), id); }
  }
  for (const [id, c] of Object.entries(COMBOS)) { assert.equal(c.needs.length, 2, id); for (const m of c.needs) assert.ok(FIELD_MODS[m], `${id} needs ${m}`); }
});

test('each mod helps (never hurts) and a mod bought twice counts once', () => {
  for (const id of Object.keys(FIELD_MODS)) {
    const m = computeMods([id]); let changed = 0;
    for (const k of STATS) {
      const better = ['reload', 'taken', 'regenDelay'].includes(k) ? m[k] <= NO_MODS[k] : m[k] >= NO_MODS[k];
      assert.ok(better, `${id} makes ${k} worse`); if (m[k] !== NO_MODS[k]) changed++;
    }
    assert.ok(changed > 0, id); assert.deepEqual(computeMods([id, id]), m);
  }
});

test('stacking: adds before multiplies, order of purchase does not matter, caps hold with everything owned', () => {
  assert.equal(computeMods(['hollow']).dmg, 1.15);
  assert.equal(computeMods(['speedload']).reload, 0.8);
  assert.equal(computeMods(['stims']).regenCap, 60);
  const all = Object.keys(FIELD_MODS), a = computeMods(all), b = computeMods([...all].reverse());
  assert.deepEqual(a, b);
  for (const k of STATS) { const [lo, hi] = MOD_CAPS[k]; assert.ok(a[k] >= lo && a[k] <= hi, `${k} = ${a[k]}`); }
  assert.equal(a.combos.length, Object.keys(COMBOS).length, 'owning everything switches on every combo');
});

test('combos switch on only with the full pair and add on top of the mods', () => {
  assert.deepEqual(activeCombos(['hollow']), []);
  assert.deepEqual(activeCombos(['hollow', 'speedload']), ['shredder']);
  const pair = computeMods(['hollow', 'speedload']);
  assert.equal(pair.dmg, Math.round(1.15 * 1.1 * 1000) / 1000, 'shredder adds +10% on top');
  assert.equal(pair.reload, 0.8);
  assert.equal(computeMods(['plates', 'stims']).regenDelay, 4, 'iron will');
  assert.equal(computeMods(['speedload', 'pouch']).reload, 0.68, 'bottomless');
  assert.deepEqual(newCombos(['ap'], 'grenadier'), ['tankHunter']);
  assert.deepEqual(newCombos(['ap', 'grenadier'], 'boots'), []);
});

test('offers: right size, never owned, deterministic, and the missing half of a combo is always offered', () => {
  const ids = Object.keys(FIELD_MODS);
  for (let w = 1; w <= 30; w++) for (let n = 0; n <= ids.length; n++) {
    const owned = ids.slice(0, n), o = offerFor(w, owned);
    assert.equal(o.length, Math.min(OFFER_SIZE, ids.length - n), `wave ${w}, ${n} owned`);
    assert.equal(new Set(o).size, o.length);
    for (const id of o) { assert.ok(FIELD_MODS[id]); assert.ok(!owned.includes(id)); }
    assert.deepEqual(offerFor(w, owned), o);
  }
  // owning one half of any combo: a missing partner (of some combo it belongs to) is always on offer
  for (const id of Object.keys(FIELD_MODS)) {
    const partners = Object.values(COMBOS).filter((c) => c.needs.includes(id)).map((c) => c.needs.find((m) => m !== id));
    if (!partners.length) continue;
    for (let w = 1; w <= 10; w++) assert.ok(offerFor(w, [id]).some((o) => partners.includes(o)), `${id}: partner offered on wave ${w}`);
  }
  const seen = new Set(); for (let w = 1; w <= 20; w++) offerFor(w, []).forEach((id) => seen.add(id));
  assert.ok(seen.size >= 5, 'variety across waves with nothing owned');
});

test('prices climb with every mod owned', () => {
  assert.equal(modPrice(0), 600);
  for (let n = 1; n < 9; n++) assert.ok(modPrice(n) > modPrice(n - 1));
});
