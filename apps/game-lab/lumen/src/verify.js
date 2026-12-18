// Replay verifier (BIT PARK score server, airobotphysical RP check). proof = { taps: [cell index, ...] }.
// metric = taps used — LOWER is better. Only a proof whose last tap solves the puzzle is ok.
import { newPuzzle, tap, grade, score } from './logic.js';
import { PUZZLES } from './levels.js';
// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export const MAX_TAPS = 400;
export function verify(levelIndex0, proof) {
  const L = PUZZLES[levelIndex0];
  if (!L || !proof || !Array.isArray(proof.taps) || proof.taps.length < 1 || proof.taps.length > MAX_TAPS) return { ok: false };
  const P = newPuzzle(L);
  for (const i of proof.taps) if (!tap(P, i)) return { ok: false };   // a tap after the solve, or on a fixed cell, is refused
  if (!P.solved) return { ok: false };
  const n = proof.taps.length;
  return { ok: true, metric: n, taps: n, par: L.par, grade: grade(n, L.par), stars: STARS[grade(n, L.par)] || 0, score: score(n, L.par) };
}
