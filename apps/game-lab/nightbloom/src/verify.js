// Replay verifier (BIT PARK score server, airobotphysical RP check): replays the per-tick input list from the start of the
// night. The rules use no Math.sin/cos/random, so the same list gives the same night in every engine.
// proof = { inputs: "<code><count>,…" } (see encodeInputs). metric = score — HIGHER is better; only a survived night counts.
import { newGame, step, decodeInputs, NIGHTS } from './logic.js';
import { LEVELS } from './levels.js';

const MAX_TICKS = 30 * 60 * 9;   // the longest night is 5 minutes + the boss; level-up pauses add ticks too

// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export function replay(nightId, codes) {
  const S = newGame(nightId);
  for (const c of codes) if (!step(S, c)) break;
  return S;
}

export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || typeof proof !== 'object' || typeof proof.inputs !== 'string' || proof.inputs.length > 200000) return { ok: false };
  let codes; try { codes = decodeInputs(proof.inputs, MAX_TICKS); } catch { return { ok: false }; }
  const S = replay(L.level, codes);
  if (!S.result) return { ok: false };
  const r = S.result;
  return { ok: r.won, metric: r.won ? r.score : 0, won: r.won, score: r.score, grade: r.grade, stars: r.won ? STARS[r.grade] || 0 : 0, kills: r.kills, level: r.level, seconds: r.seconds, hp: r.hp, evolved: r.evolved };
}
export { NIGHTS };
