// Replay verifier (BIT PARK score server, airobotphysical RP check). proof = { inputs: "<code><count>,..." } — one input
// code per 1/120 s tick (see encodeInputs). metric = score — HIGHER is better. Only a proof that clears the stage is ok.
import { newGame, step, decodeInputs, MAX_TICKS } from './logic.js';
import { STAGES } from './logic.js';
export function verify(levelIndex0, proof) {
  const st = STAGES[levelIndex0];
  if (!st || !proof || typeof proof.inputs !== 'string' || proof.inputs.length > 200000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = newGame(st.id);
  for (const c of codes) if (!step(S, c)) break;
  const r = S.result;
  if (!r || !r.won || S.t !== codes.length) return { ok: false };   // inputs past the end, or a stage not cleared, are refused
  return { ok: true, metric: r.score, score: r.score, grade: r.grade, seconds: r.seconds, lives: r.lives, lost: r.lost };
}
