import test from 'node:test';
import assert from 'node:assert/strict';
import { newRound, roundRecord, roundUndo, scorecard, roundProof, replayRound, playHole, toParText, HOLES, COURSE_PAR, MAX_STROKES } from '../src/logic.js';
import { verify, verifyRound } from '../src/verify.js';
import { play } from '../src/bot.js';

const OPT = { aStep: 12, powers: [8, 14, 22, 32, 44, 58, 74, 90, 100] };
const botShots = HOLES.map((h) => play(h.id, OPT).shots);
const miss = Array.from({ length: MAX_STROKES }, () => [0, 3]);   // ten tiny taps on hole 1: never holed

test('a round plays the 9 holes in order and adds up strokes against par', () => {
  const R = newRound(); let sum = 0;
  assert.deepEqual(scorecard(R), { rows: [], played: 0, strokes: 0, par: 0, toPar: 0, done: false, clean: true, ranked: false, next: 'h1' });
  botShots.forEach((shots, i) => {
    const c = roundRecord(R, shots); assert.ok(c, HOLES[i].id); assert.equal(c.hole, HOLES[i].id); assert.equal(c.diff, c.strokes - HOLES[i].par);
    sum += c.strokes; const sc = scorecard(R);
    assert.equal(sc.played, i + 1); assert.equal(sc.strokes, sum); assert.equal(sc.next, i < 8 ? HOLES[i + 1].id : null);
  });
  const sc = scorecard(R);
  assert.ok(sc.done && sc.clean && sc.ranked); assert.equal(sc.par, COURSE_PAR); assert.equal(sc.toPar, sum - COURSE_PAR);
  assert.equal(roundRecord(R, botShots[0]), null, 'a tenth hole is refused');
});
test('each card agrees with the per-hole verifier', () => {
  const R = newRound();
  botShots.forEach((shots, i) => { const c = roundRecord(R, shots), v = verify(i, { shots }); assert.equal(c.strokes, v.strokes); assert.equal(c.grade, v.grade); });
});
test('a card is only made from a finished, legal hole', () => {
  const R = newRound();
  assert.equal(roundRecord(R, []), null); assert.equal(roundRecord(R, [[540, 5]]), null, 'ball still on the course');
  assert.equal(roundRecord(R, [[540, 500]]), null); assert.equal(roundRecord(R, [...botShots[0], [540, 10]]), null, 'shots after the cup');
  assert.equal(roundRecord(R, 'x'), null); assert.equal(R.cards.length, 0);
  assert.equal(playHole('h1', [[540, 5]]), null); assert.equal(playHole('h1', botShots[0]).result.holed, true); assert.equal(playHole('h1', miss).result.holed, false);
});
test('a hole that runs out of strokes counts its strokes but the round is not ranked', () => {
  const R = newRound(); const c = roundRecord(R, miss);
  assert.ok(c && !c.holed); assert.equal(c.strokes, MAX_STROKES); assert.equal(c.grade, 'C');
  for (let i = 1; i < 9; i++) roundRecord(R, botShots[i]);
  const sc = scorecard(R); assert.ok(sc.done); assert.equal(sc.clean, false); assert.equal(sc.ranked, false);
  assert.equal(verifyRound(roundProof(R)).ok, false);
});
test('a mulligan round is not ranked, and undo re-opens the last hole', () => {
  const R = newRound(); botShots.forEach((s) => roundRecord(R, s)); R.unranked = true;
  assert.equal(scorecard(R).ranked, false);
  const last = roundUndo(R); assert.equal(last.hole, 'h9'); assert.equal(scorecard(R).played, 8); assert.equal(scorecard(R).next, 'h9');
  assert.equal(roundUndo(newRound()), null);
});
test('the round proof replays to the same scorecard, and verifyRound checks it', () => {
  const R = newRound(); botShots.forEach((s) => roundRecord(R, s));
  const proof = JSON.parse(JSON.stringify(roundProof(R))), sc = scorecard(R);
  assert.deepEqual(replayRound(proof), sc);
  const v = verifyRound(proof); assert.ok(v.ok); assert.equal(v.metric, sc.strokes); assert.equal(v.toPar, sc.toPar); assert.deepEqual(v.holes, sc.rows.map((r) => r.strokes));
  assert.equal(verifyRound(null).ok, false); assert.equal(verifyRound({ holes: [] }).ok, false);
  assert.equal(verifyRound({ holes: proof.holes.slice(0, 8) }).ok, false, 'eight holes are not a round');
  assert.equal(verifyRound({ holes: [...proof.holes, proof.holes[0]] }).ok, false);
  const bad = proof.holes.map((h) => h.slice()); bad[4] = [[0, 3]];
  assert.equal(verifyRound({ holes: bad }).ok, false);
});
test('stored cards do not share arrays with the caller', () => {
  const R = newRound(), shots = botShots[0].map((s) => s.slice()); roundRecord(R, shots); shots[0][0] = 1;
  assert.deepEqual(R.cards[0].shots, botShots[0]);
});
test('to-par text', () => { assert.deepEqual([0, 3, -2].map(toParText), ['E', '+3', '-2']); });
