// Replay verifier (BIT PARK score server, airobotphysical RP check). proof = { inputs: "<code><count>,..." } — one input
// mask per 1/120 s tick (1 left · 2 right · 4 jump · 8 dash, see encodeInputs). metric = score — HIGHER is better.
// Only a proof whose last input reaches the exit is ok.
import { newRun, step, decodeInputs, MAX_TICKS } from './logic.js';
import { ROOMS } from './rooms.js';
// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export function verify(levelIndex0, proof) {
  const room = ROOMS[levelIndex0];
  if (!room || !proof || typeof proof.inputs !== 'string' || proof.inputs.length > 200000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = newRun(room.id);
  for (const c of codes) if (!step(S, c)) break;
  const r = S.result;
  if (!r || !r.won || S.t !== codes.length) return { ok: false };
  return { ok: true, metric: r.score, score: r.score, grade: r.grade, stars: STARS[r.grade] || 0, seconds: r.seconds, deaths: r.deaths, cores: r.cores };
}
