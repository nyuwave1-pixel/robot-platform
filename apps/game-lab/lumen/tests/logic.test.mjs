import test from 'node:test';
import assert from 'node:assert/strict';
import { parse, encode, trace, newPuzzle, tap, solve, grade, reflect } from '../src/logic.js';
import { PUZZLES, LEVELS } from '../src/levels.js';
import { verify } from '../src/verify.js';

test('mirrors reflect both ways and twice is back', () => {
  for (let d = 0; d < 4; d++) for (const s of [0, 1]) assert.equal(reflect(reflect(d, s) ^ 2, s), d ^ 2);
  assert.equal(reflect(1, 0), 0); assert.equal(reflect(1, 1), 2);
});
test('parse and encode round-trip every level', () => { for (const L of PUZZLES) assert.deepEqual(encode(parse(L)), L.rows); });
test('a beam stops at walls and colour gates of another colour', () => {
  const G = parse({ id: 't', rows: ['r1..##t1', 'g1k1..t2'] });
  const { recv } = trace(G); assert.equal(recv.get(3), undefined); assert.equal(recv.get(7), undefined);
  const H = parse({ id: 't', rows: ['r1k1..t1'] }); assert.equal(trace(H).recv.get(3), 1);
});
test('beams mix on a target and a splitter feeds two ways', () => {
  const G = parse({ id: 't', rows: ['r1..t5..', '......b0'] });   // red from the left, blue from below hits ...
  assert.equal(trace(parse({ id: 't', rows: ['r1t5..b3'] })).recv.get(1), 1 | 4);
  const S = parse({ id: 't', rows: ['g1s0t2', '....t2'] });          // splitter '/' sends right → up and keeps right
  const r = trace(parse({ id: 't', rows: ['....t2', 'g1s1t2', '......'] }));
  assert.equal(r.recv.get(5), 2); assert.ok(G && S);
});
test('levels list matches the puzzles', () => { assert.equal(LEVELS.length, 12); LEVELS.forEach((L, i) => assert.equal(L.level, PUZZLES[i].id)); });
test('every puzzle starts unsolved and its stored par is the fewest taps', () => {
  for (const L of PUZZLES) {
    const P = newPuzzle(L); assert.equal(P.solved, false, L.id);
    const r = solve(P.G, P.states); assert.ok(r, L.id); assert.equal(r.par, L.par, L.id);
    for (const i of r.path) assert.ok(tap(P, i)); assert.ok(P.solved, L.id);
    assert.deepEqual(verify(PUZZLES.indexOf(L), { taps: r.path }), { ok: true, metric: L.par, taps: L.par, par: L.par, grade: 'S', stars: 3, score: 1000 });
  }
});
test('verify rejects junk, unsolved, fixed cells and taps after the solve', () => {
  assert.equal(verify(0, null).ok, false); assert.equal(verify(0, { taps: [] }).ok, false); assert.equal(verify(99, { taps: [1] }).ok, false);
  const L = PUZZLES[0], P = newPuzzle(L), r = solve(P.G, P.states);
  assert.equal(verify(0, { taps: [...r.path, r.path[0]] }).ok, false);
  const fixed = P.G.cells.findIndex((c) => !c.rot); assert.equal(verify(0, { taps: [fixed, ...r.path] }).ok, false);
  const rot = P.rot.find((i) => i !== r.path[0]) ?? r.path[0];
  const v = verify(0, { taps: [rot, rot, ...r.path] }); assert.ok(v.ok); assert.equal(v.taps, L.par + 2); assert.equal(v.grade, 'A'); assert.equal(v.stars, 2);
});
test('grades', () => { assert.equal(grade(3, 3), 'S'); assert.equal(grade(5, 3), 'A'); assert.equal(grade(8, 3), 'B'); assert.equal(grade(9, 3), 'C'); });
