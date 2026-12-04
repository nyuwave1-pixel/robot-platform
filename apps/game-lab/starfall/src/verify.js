// Replay verifier (BIT PARK score server, airobotphysical RP check): replays the per-tick input list from the start of the
// stage. The rules use no Math.sin/cos/random, so the same list gives the same run in every engine.
// proof = { inputs: "<code><count>,…" } (see encodeInputs). metric = score — HIGHER is better; only a cleared stage counts.
import { newGame, step, decodeInputs, STAGES } from './logic.js';
import { LEVELS } from './levels.js';

const MAX_TICKS = 60 * 60 * 6;   // 6 minutes is far longer than any stage

export function replay(stageId, codes) {
  const S = newGame(stageId);
  for (const c of codes) if (!step(S, c)) break;
  return S;
}

export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || typeof proof !== 'object' || typeof proof.inputs !== 'string' || proof.inputs.length > 120000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = replay(L.level, codes);
  if (!S.result) return { ok: false };
  const r = S.result;
  return { ok: r.won, metric: r.won ? r.score : 0, won: r.won, score: r.score, grade: r.grade, lives: r.lives, misses: r.misses, graze: r.graze, kills: r.kills };
}
export { STAGES };
