// Test bot: tries every legal swap on a copy of the run and keeps the one with the best score + goal progress.
// Used by the tests (every level must be winnable) and tools/calibrate.mjs (star scores).
import { listMoves, move, goalState, RELIC } from './logic.js';
const clone = (S) => { const c = structuredClone({ ...S, L: null, phases: [] }); c.L = S.L; return c; };
function value(S) {
  if (S.result) return S.result.won ? 1e6 + S.score : -1e6;
  let v = S.score;
  for (const g of goalState(S)) {
    if (g.kind === 'ice' || g.kind === 'boulder') v -= g.have * 400;
    else if (g.kind === 'gem') v += g.have * 120;
    else if (g.kind === 'score') v += Math.min(g.have, g.need) * 0.5;
    else if (g.kind === 'relic') { v -= g.have * 1500; S.cell.forEach((c, i) => { if (c && c.c === RELIC) v += ((i / S.w) | 0) * 150; }); }
  }
  return v;
}
// pickTop > 1 with rand(): choose at random among the best few swaps (calibration plays many varied games)
export function botMove(S, pickTop = 1, rand = Math.random) {
  const scored = listMoves(S).map(([a, b]) => { const T = clone(S); move(T, a, b); return { m: [a, b], v: value(T) }; });
  if (!scored.length) return null;
  scored.sort((x, y) => y.v - x.v);
  return scored[Math.min(scored.length - 1, Math.floor(rand() * pickTop))].m;
}
export function botPlay(S, { cap = 200, pickTop = 1, rand = Math.random, onMove } = {}) {
  for (let k = 0; k < cap && !S.result; k++) { const m = botMove(S, pickTop, rand); if (!m) break; move(S, m[0], m[1]); onMove?.(S); }
  return S;
}
