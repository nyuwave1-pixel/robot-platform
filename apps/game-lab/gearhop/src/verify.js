// Replay verifier (BIT PARK score server, airobotphysical RP check): replays the per-tick input list from the start of the
// stage with the same rules (integer physics — identical in every JS engine). Only a stage that reaches the exit counts.
// proof = { inputs: "<hex code><count>,…" } (logic.js encodeInputs). metric = ticks at 60 per second — LOWER is better.
import { newGame, step, decodeInputs, MAX_TICKS } from './logic.js';
import { LEVELS } from './levels.js';

export function replay(levelId, codes) {
  const S = newGame(levelId);
  for (const c of codes) if (!step(S, c)) break;
  return S;
}

export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || typeof proof !== 'object' || typeof proof.inputs !== 'string' || proof.inputs.length > 60000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = replay(L.level, codes);
  if (!S.result || !S.result.won) return { ok: false };
  const r = S.result;
  return { ok: true, metric: r.ticks, ticks: r.ticks, seconds: r.seconds, cogs: r.cogs, deaths: r.deaths, stars: r.stars, grade: r.grade };
}
