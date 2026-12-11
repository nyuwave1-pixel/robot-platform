// Replay verifier (BIT PARK score server, airobotphysical RP check). proof = { moves: "<2 base-36 chars per swap>" }
// (cell × 2 + 0 swap right / 1 swap down, see encodeMove). metric = score — HIGHER is better.
// ok only when every swap is legal, the level is won, and the last swap is the one that won it.
import { newRun, move, decodeMoves, LEVELS } from './logic.js';
export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || typeof proof.moves !== 'string' || proof.moves.length > 2 * 200 || proof.moves.length % 2) return { ok: false };
  const S = newRun(L.id), list = decodeMoves(S, proof.moves);
  if (!list) return { ok: false };
  for (const [a, b] of list) { if (S.result || !move(S, a, b)) return { ok: false }; }
  const r = S.result;
  if (!r || !r.won) return { ok: false };
  return { ok: true, metric: r.score, score: r.score, grade: r.grade, stars: r.stars, moves: r.moves };
}
