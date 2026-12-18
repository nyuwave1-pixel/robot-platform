import test from 'node:test';
import assert from 'node:assert/strict';
import { stars, progress, betterThan, colorTag, COLOR_TAG, BEAM_DASH, COLORS, newPuzzle, solve } from '../src/logic.js';
import { PUZZLES } from '../src/levels.js';
import { verify } from '../src/verify.js';

const P3 = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }, { id: 'f' }];

test('stars follow the grade (same table the portal result uses)', () => {
  assert.deepEqual(['S', 'A', 'B', 'C', '?', undefined].map(stars), [3, 2, 1, 0, 0, 0]);
});
test('a fresh player has the first three puzzles open and continues at puzzle 1', () => {
  const pr = progress(null, PUZZLES);
  assert.equal(pr.solved, 0); assert.equal(pr.stars, 0); assert.equal(pr.maxStars, PUZZLES.length * 3); assert.equal(pr.next, 0);
  assert.deepEqual(pr.unlocked, PUZZLES.map((_, i) => i < 3));
  assert.deepEqual(pr.need.slice(0, 6), [0, 0, 0, 1, 2, 3]);
});
test('each solve opens one more puzzle, and up to two may be skipped', () => {
  let pr = progress({ a: { n: 1, g: 'S' } }, P3);
  assert.deepEqual(pr.unlocked, [true, true, true, true, false, false]); assert.equal(pr.next, 1); assert.equal(pr.stars, 3); assert.equal(pr.perfect, 1);
  pr = progress({ c: { n: 9, g: 'C' } }, P3);                       // skipped a and b
  assert.deepEqual(pr.unlocked, [true, true, true, true, false, false]); assert.equal(pr.next, 0); assert.equal(pr.solved, 1); assert.equal(pr.stars, 0);
  pr = progress({ a: { n: 1, g: 'S' }, b: { n: 4, g: 'A' }, d: { n: 5, g: 'B' } }, P3);
  assert.deepEqual(pr.unlocked, [true, true, true, true, true, true]); assert.equal(pr.next, 2); assert.equal(pr.stars, 6); assert.deepEqual(pr.need, [0, 0, 0, 0, 0, 0]);
});
test('a solved puzzle stays open and a full table has nothing next', () => {
  const pr = progress({ f: { n: 3, g: 'S' } }, P3);                  // e.g. a record that came from the cloud save
  assert.equal(pr.unlocked[5], true); assert.equal(pr.unlocked[4], false); assert.equal(pr.need[4], 2);
  const all = progress(Object.fromEntries(P3.map((L) => [L.id, { n: 2, g: 'S' }])), P3);
  assert.equal(all.next, -1); assert.equal(all.stars, all.maxStars); assert.equal(all.perfect, P3.length); assert.ok(all.unlocked.every(Boolean));
});
test('progress ignores junk in the saved table and is deterministic', () => {
  const junk = { a: null, b: 'x', c: { n: 0, g: 'S' }, d: { n: 'many', g: 'S' }, zz: { n: 1, g: 'S' } };
  const pr = progress(junk, P3); assert.equal(pr.solved, 0); assert.equal(pr.stars, 0); assert.equal(pr.next, 0);
  assert.deepEqual(progress(junk, P3), pr); assert.equal(progress('nope', P3).solved, 0); assert.equal(progress(undefined, []).next, -1);
});
test('fewer taps replaces a stored best, ties and worse do not', () => {
  assert.equal(betterThan(5, undefined), true); assert.equal(betterThan(4, { n: 5, g: 'A' }), true);
  assert.equal(betterThan(5, { n: 5, g: 'A' }), false); assert.equal(betterThan(6, { n: 5, g: 'A' }), false); assert.equal(betterThan(6, { n: 'x' }), true);
});
test('every colour has its own letter and every beam colour its own line pattern', () => {
  const masks = Object.keys(COLORS).map(Number);
  assert.equal(new Set(masks.map(colorTag)).size, masks.length); for (const m of masks) assert.match(colorTag(m), /^[A-Z]$/);
  assert.equal(colorTag(0), ''); assert.equal(colorTag(9), '');
  assert.equal(new Set([1, 2, 4].map((c) => JSON.stringify(BEAM_DASH[c]))).size, 3);
  // every colour mask used by a puzzle (targets, gates) has a letter
  for (const L of PUZZLES) for (const c of newPuzzle(L).G.cells) if (c.k === 'target' || c.k === 'gate') assert.ok(COLOR_TAG[c.mask], `${L.id} mask ${c.mask}`);
});
test('stars shown for a verified replay match the verifier grade, puzzle by puzzle', () => {
  const best = {};
  PUZZLES.forEach((L, i) => {
    const P = newPuzzle(L), r = solve(P.G, P.states), spare = P.rot[0];
    const v = verify(i, { taps: [spare, ...Array(P.G.cells[spare].n - 1).fill(spare), ...r.path] });   // a full turn of one piece, then the solution
    assert.ok(v.ok, L.id); assert.equal(v.taps, L.par + P.G.cells[spare].n); assert.equal(stars(v.grade), P.G.cells[spare].n === 2 ? 2 : 1, L.id);
    best[L.id] = { n: v.taps, g: v.grade };
    assert.equal(progress(best, PUZZLES).solved, i + 1);
  });
  const pr = progress(best, PUZZLES); assert.equal(pr.next, -1); assert.ok(pr.stars > 0 && pr.stars < pr.maxStars);
});
