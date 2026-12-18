// Replay verifier (BIT PARK score server, airobotphysical RP check). proof = { inputs: "<code><count>,..." } — one input
// code per 1/120 s tick (see encodeInputs). metric = score — HIGHER is better. Only a proof that clears the stage is ok.
import { newGame, newSurvival, step, decodeInputs, MAX_TICKS } from './logic.js';
import { STAGES } from './logic.js';
// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export function verify(levelIndex0, proof) {
  const st = STAGES[levelIndex0];
  if (!st || !proof || typeof proof.inputs !== 'string' || proof.inputs.length > 200000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = newGame(st.id);
  for (const c of codes) if (!step(S, c)) break;
  const r = S.result;
  if (!r || !r.won || S.t !== codes.length) return { ok: false };   // inputs past the end, or a stage not cleared, are refused
  return { ok: true, metric: r.score, score: r.score, grade: r.grade, stars: STARS[r.grade] || 0, seconds: r.seconds, lives: r.lives, lost: r.lost };
}
// Survival (endless wall): proof = { seed, inputs }. There is no clear — a run counts once it has ended (wall reached the
// line, lives gone, or the 8-minute cap) exactly on the last input. metric = score, higher is better.
export function verifySurvival(proof) {
  if (!proof || typeof proof.inputs !== 'string' || proof.inputs.length > 200000 || !Number.isInteger(proof.seed) || proof.seed < 1 || proof.seed > 0xffffffff) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = newSurvival(proof.seed);
  for (const c of codes) if (!step(S, c)) break;
  const r = S.result;
  if (!r || S.t !== codes.length) return { ok: false };
  return { ok: true, metric: r.score, score: r.score, rows: r.rows, seconds: r.seconds, bricks: r.bricks, lost: r.lost };
}
