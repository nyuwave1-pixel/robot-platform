import test from 'node:test';
import assert from 'node:assert/strict';
import { newRun, move, canSwap, listMoves, LEVELS, encodeLog, decodeMoves, addMoves, goalsDone, PRISM } from '../src/logic.js';
import { botPlay } from '../src/bot.js';
import { verify } from '../src/verify.js';

const mul = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// replace the l1 board with a hand-made one: digits = colour, P = prism, h/v/b after a digit = special
function board(rows) {
  const S = newRun('l1'); let id = 1000;
  rows.forEach((row, r) => { const toks = row.trim().split(/\s+/); toks.forEach((t, c) => {
    S.cell[r * 8 + c] = t === 'P' ? { id: id++, c: PRISM, sp: 'p', hp: 0 } : { id: id++, c: +t[0], sp: t[1] || '', hp: 0 };
  }); });
  return S;
}
const FILL = ['0 1 2 3 4 0 1 2', '1 2 3 4 0 1 2 3', '2 3 4 0 1 2 3 4', '3 4 0 1 2 3 4 0', '4 0 1 2 3 4 0 1', '0 1 2 3 4 0 1 2', '1 2 3 4 0 1 2 3', '2 3 4 0 1 2 3 4'];

test('every start board has no ready-made match and at least one legal swap', () => {
  for (const L of LEVELS) {
    const S = newRun(L.id);
    assert.ok(listMoves(S).length > 0, L.id);
    for (let i = 0; i < S.w * S.h; i++) {
      const g = S.cell[i]; if (!g || g.c < 0) continue;
      const c = i % S.w, r = (i / S.w) | 0, at = (k) => S.cell[k]?.c;
      if (c >= 2) assert.ok(!(at(i - 1) === g.c && at(i - 2) === g.c), `${L.id} row run at ${i}`);
      if (r >= 2) assert.ok(!(at(i - S.w) === g.c && at(i - 2 * S.w) === g.c), `${L.id} column run at ${i}`);
    }
  }
});

test('illegal swaps are refused and change nothing', () => {
  const S = newRun('l1'), legal = listMoves(S);
  const isLegal = (a, b) => legal.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  let tried = 0;
  for (let i = 0; i < 63 && tried < 5; i++) if (i % 8 < 7 && !isLegal(i, i + 1)) { assert.equal(move(S, i, i + 1), false); tried++; }
  assert.equal(canSwap(S, 0, 9), false, 'diagonal');
  assert.equal(canSwap(S, 7, 8), false, 'wraps a row');
  assert.equal(S.moves, 0); assert.equal(S.log.length, 0);
});

test('4 in a row makes a beam, an L makes a bomb, 5 in a row makes a prism', () => {
  let S = board(FILL); // row 0 becomes 1 0 0 _ 0 2, and the 0 below col 3 is swapped up
  S.cell[0].c = 1; S.cell[1].c = 0; S.cell[2].c = 0; S.cell[4].c = 0; S.cell[5].c = 2; S.cell[11].c = 0;
  assert.ok(move(S, 3, 11));
  assert.equal(S.cell[3]?.sp === 'h' || S.phases.some((p) => p.created?.some((k) => k.sp === 'h')), true, 'beam created');
  S = board(FILL);
  S.cell[0].c = 3; S.cell[1].c = 3; S.cell[2].c = 1; S.cell[18].c = 3; // the 3 at col 3 moves into the corner: row 0 + col 2
  assert.ok(move(S, 2, 3));
  assert.ok(S.phases.some((p) => p.created?.some((k) => k.sp === 'b')), 'bomb created');
  S = board(FILL);
  for (const c of [0, 1, 3, 4]) S.cell[c].c = 2; S.cell[2].c = 4; S.cell[10].c = 2;
  assert.ok(move(S, 2, 10));
  assert.ok(S.phases.some((p) => p.created?.some((k) => k.sp === 'p')), 'prism created');
});

test('a prism swapped with a gem clears every gem of that colour', () => {
  const S = board(FILL); S.cell[0] = { id: 999, c: PRISM, sp: 'p', hp: 0 };
  const col = S.cell[1].c, before = S.collected[col], count = S.cell.filter((g) => g && g.c === col).length;
  assert.ok(move(S, 0, 1));
  assert.ok(S.collected[col] - before >= count, 'all of that colour collected');
});

test('the bot clears every level and verify gives the same score', () => {
  LEVELS.forEach((L, i) => {
    const S = botPlay(newRun(L.id), { pickTop: 1, rand: mul(i + 1) });
    assert.ok(S.result?.won, `${L.id} not cleared`);
    const v = verify(i, { moves: encodeLog(S) });
    assert.equal(v.ok, true, L.id); assert.equal(v.metric, S.result.score, L.id); assert.equal(v.grade, S.result.grade);
  });
});

test('verify refuses tampered, truncated and over-long proofs', () => {
  const S = botPlay(newRun('l3'), { pickTop: 1 }), log = encodeLog(S);
  assert.equal(verify(2, { moves: log }).ok, true);
  assert.equal(verify(2, { moves: log.slice(0, -2) }).ok, false, 'one swap short');
  assert.equal(verify(2, { moves: log + log.slice(0, 2) }).ok, false, 'a swap after the win');
  assert.equal(verify(2, { moves: 'zz' + log }).ok, false, 'illegal first swap');
  assert.equal(verify(2, { moves: log + 'a' }).ok, false, 'odd length');
  assert.equal(verify(99, { moves: log }).ok, false);
  assert.equal(verify(2, null).ok, false);
});

test('move codes round-trip', () => {
  const S = newRun('l1');
  const pairs = [[0, 1], [0, 8], [62, 63], [55, 63], [27, 28]];
  const str = pairs.map(([a, b]) => { const v = a * 2 + (b - a === 1 ? 0 : 1); return v.toString(36).padStart(2, '0'); }).join('');
  assert.deepEqual(decodeMoves(S, str), pairs);
});

test('+5 moves keeps the run going but makes it unranked', () => {
  const S = newRun('l2'); const m = listMoves(S)[0];
  assert.ok(addMoves(S)); assert.equal(S.movesLeft, LEVELS[1].moves + 5); assert.equal(S.unranked, true);
  move(S, ...m); assert.equal(goalsDone(S) || !S.result, true);
});
