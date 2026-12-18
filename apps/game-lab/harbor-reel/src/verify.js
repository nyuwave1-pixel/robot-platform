// Replay verifier (BIT PARK score server, airobotphysical RP check). proof = { inputs: ".<n>,H<n>,..." } — one input bit
// per 1/60 s tick (see encodeInputs), covering the whole trip. metric = score (coins) — HIGHER is better.
// Only a run that reaches the stage goal is ok. stars come from the replayed grade (S 3, A 2, B 1), never from the client;
// the BIT PARK score server ranks on 'lost' (fish that broke the line, lower is better) — every won trip lasts the full limit.
import { STAGES, newGame, step, decodeInputs, MAX_TICKS } from './logic.js';
export function verify(levelIndex0, proof) {
  const st = STAGES[levelIndex0];
  if (!st || !proof || typeof proof.inputs !== 'string' || proof.inputs.length > 200000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = newGame(st.id);
  for (const c of codes) if (!step(S, c)) break;
  const r = S.result;
  if (!r || !r.won || S.t !== codes.length) return { ok: false };   // a trip cut short, extra ticks, or a missed goal are refused
  return { ok: true, stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, metric: r.score, score: r.score, grade: r.grade, seconds: r.seconds, fish: r.fish, lost: r.lost };
}
