// Relic objective (bring relics down and out) and the level-map unlock rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, move, canSwap, listMoves, goalState, goalsDone, encodeLog, isUnlocked, totalStars, LEVELS, RELIC, RELIC_SCORE, PRISM, BOULDER } from '../src/logic.js';
import { botPlay } from '../src/bot.js';
import { verify } from '../src/verify.js';

const FILL = ['0 1 2 3 4 0 1 2', '1 2 3 4 0 1 2 3', '2 3 4 0 1 2 3 4', '3 4 0 1 2 3 4 0', '4 0 1 2 3 4 0 1', '0 1 2 3 4 0 1 2', '1 2 3 4 0 1 2 3', '2 3 4 0 1 2 3 4'];
// l13 with a hand-made board (digits = colour, R = relic, P = prism, B = boulder, h/v/b after a digit = special)
function board(rows, { left = 1, queued = 0 } = {}) {
  const S = newRun('l13'); let id = 1000;
  rows.forEach((row, r) => row.trim().split(/\s+/).forEach((t, c) => {
    S.cell[r * 8 + c] = t === 'R' ? { id: id++, c: RELIC, sp: '', hp: 0 } : t === 'P' ? { id: id++, c: PRISM, sp: 'p', hp: 0 } : t === 'B' ? { id: id++, c: BOULDER, sp: '', hp: 1 } : { id: id++, c: +t[0], sp: t[1] || '', hp: 0 };
  }));
  S.relicsLeft = left; S.relicsQueued = queued;
  return S;
}
const relics = (S) => S.cell.flatMap((g, i) => (g && g.c === RELIC ? [i] : []));
const withRow = (r, row) => FILL.map((x, k) => (k === r ? row : x));

test('relic levels start with their relics on the board and a relic goal', () => {
  for (const L of LEVELS.filter((l) => l.goals.relic)) {
    const S = newRun(L.id), placed = L.layout.join('').split('r').length - 1;
    assert.equal(relics(S).length, placed, L.id);
    assert.equal(S.relicsLeft, L.goals.relic); assert.equal(S.relicsQueued, L.goals.relic - placed);
    assert.deepEqual(goalState(S).find((g) => g.kind === 'relic'), { kind: 'relic', have: L.goals.relic, need: 0, done: false });
    assert.ok(L.layout.at(-1).indexOf('r') < 0, 'no relic starts on an exit');
  }
  assert.equal(newRun('l1').relicsLeft, 0);
  assert.equal(goalState(newRun('l1')).some((g) => g.kind === 'relic'), false);
});

test('a relic falls when the cells under it are cleared and leaves at the bottom of its column', () => {
  // column 3: relic on row 4, three 0s to be completed under it (rows 5-7) by swapping (7,2)->(7,3)
  const rows = FILL.slice();
  rows[4] = '4 0 1 R 3 4 0 1'; rows[5] = '0 1 2 0 4 0 1 2'; rows[6] = '1 2 3 0 0 1 2 3'; rows[7] = '2 3 0 4 1 2 3 4';
  const S = board(rows, { left: 1 }), score0 = S.score;
  assert.ok(move(S, 58, 59));
  assert.equal(S.relicsLeft, 0);
  assert.equal(relics(S).length, 0, 'relic left the board');
  assert.ok(S.score - score0 >= RELIC_SCORE + 30);
  const fall = S.phases.find((p) => p.kind === 'fall' && p.relics);
  assert.deepEqual(fall.relics, [59]); assert.equal(fall.left, 0);
  assert.ok(S.result?.won, 'the only goal is done, so the level is won');
});

test('a relic that has not reached the bottom stays, and is not removed by a blast', () => {
  // beam on row 2 fires across the relic at (2,5): the relic survives in place
  const rows = FILL.slice(); rows[2] = '1h 1 4 1 0 R 3 4'; rows[1] = '0 2 1 4 0 1 2 3';
  const S = board(rows, { left: 1 });
  assert.ok(move(S, 10, 18)); // (1,2)=1 down into row 2 → 1 1 1 1? no: makes 1h 1 1 1 = four in a row including the beam
  assert.equal(S.relicsLeft, 1);
  assert.equal(relics(S).length, 1, 'still on the board');
  assert.equal(relics(S)[0] % 8, 5, 'same column');
  assert.equal(S.result, null);
});

test('relic swaps: only with a gem that then matches; never with a prism or a boulder', () => {
  let S = board(withRow(0, '0 1 R 3 4 0 1 2'), { left: 1 });
  assert.equal(canSwap(S, 2, 3), false, 'no match from this swap');
  assert.equal(canSwap(S, 2, 10), false);
  // (0,3) moved left to (0,2) would sit over 3,? — build a real one: column 2 rows 1-2 are colour 3, gem 3 is right of the relic
  const rows = withRow(0, '0 1 R 3 4 0 1 2'); rows[1] = '1 2 3 4 0 1 2 3'; rows[2] = '2 4 3 0 1 2 3 4';
  S = board(rows, { left: 1 });
  assert.equal(canSwap(S, 2, 3), true, 'the gem makes a column of three where the relic was');
  assert.ok(move(S, 2, 3));
  assert.equal(relics(S)[0], 3, 'relic moved sideways and stayed on the top row');
  S = board(withRow(0, '0 1 R P 4 0 1 2'), { left: 1 });
  assert.equal(canSwap(S, 2, 3), false, 'prism');
  S = board(withRow(0, '0 1 R B 4 0 1 2'), { left: 1 });
  assert.equal(canSwap(S, 2, 3), false, 'boulder');
});

test('a prism never clears relics', () => {
  const S = board(withRow(3, 'P 4 0 R 2 3 4 0'), { left: 1 });
  assert.ok(move(S, 24, 25));
  assert.equal(relics(S).length, 1);
  assert.equal(S.relicsLeft, 1);
});

test('the next relic drops in at the top only when none is on the board', () => {
  const rows = FILL.slice();
  rows[4] = '4 0 1 R 3 4 0 1'; rows[5] = '0 1 2 0 4 0 1 2'; rows[6] = '1 2 3 0 0 1 2 3'; rows[7] = '2 3 0 4 1 2 3 4';
  const S = board(rows, { left: 2, queued: 1 });
  assert.ok(move(S, 58, 59));
  assert.equal(S.relicsLeft, 1); assert.equal(S.relicsQueued, 0);
  const at = relics(S);
  assert.equal(at.length, 1, 'one new relic');
  assert.equal(S.result, null);
  assert.ok(listMoves(S).length > 0);
});

test('relic levels are deterministic, the bot clears them and verify agrees', () => {
  LEVELS.forEach((L, i) => {
    if (!L.goals.relic) return;
    const A = botPlay(newRun(L.id), { pickTop: 1 }), B = botPlay(newRun(L.id), { pickTop: 1 });
    assert.ok(A.result?.won, `${L.id} not cleared`);
    assert.equal(encodeLog(A), encodeLog(B)); assert.equal(A.score, B.score);
    assert.equal(A.relicsLeft, 0); assert.ok(goalsDone(A));
    const v = verify(i, { moves: encodeLog(A) });
    assert.equal(v.ok, true, L.id); assert.equal(v.metric, A.result.score); assert.equal(v.stars, A.result.stars);
    assert.equal(verify(i, { moves: encodeLog(A).slice(0, -2) }).ok, false, 'one swap short is not a win');
  });
});

test('levels 1-12 replay exactly as before the relic rules (bot scores recorded before the change)', () => {
  const mul = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const PINNED = { l1: 7800, l2: 3610, l3: 6340, l4: 4020, l5: 3160, l6: 8990, l7: 4210, l8: 6950, l9: 5410, l10: 8220, l11: 4200, l12: 9890 };
  LEVELS.slice(0, 12).forEach((L, i) => {
    const S = botPlay(newRun(L.id), { pickTop: 1, rand: mul(i + 1) });
    assert.equal(S.score, PINNED[L.id], L.id); assert.equal(S.relicsQueued, 0);
  });
});

test('level map: a level opens after the one before it is cleared', () => {
  assert.equal(isUnlocked(0, {}), true);
  assert.equal(isUnlocked(1, {}), false);
  assert.equal(isUnlocked(1, { l1: { n: 5000, st: 2 } }), true);
  assert.equal(isUnlocked(2, { l1: { n: 5000, st: 2 } }), false);
  assert.equal(isUnlocked(5, { l6: { n: 1, st: 1 } }), true, 'an old record keeps its level open');
  assert.equal(isUnlocked(-1, {}), false); assert.equal(isUnlocked(LEVELS.length, { [LEVELS.at(-1).id]: { st: 3 } }), false);
  assert.equal(isUnlocked(3), false);
  assert.equal(totalStars({ l1: { st: 3 }, l2: { st: 2 }, l3: { st: 9 }, zz: { st: 3 } }), 8);
  assert.equal(totalStars(), 0);
});
