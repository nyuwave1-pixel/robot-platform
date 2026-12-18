// Replay verifier (BIT PARK score server, airobotphysical RP check): rebuilds the level and replays every command; waves
// play out in fixed ticks between commands, so the same list always gives the same leaks and kills. No seed needed.
// proof = { actions: "b3.2a,w,u3.2,…" }. metric = score (lives × 100 + gold + 1000 for a win) — HIGHER is better.
import { newGame, apply, decode, encode, finishWave } from './logic.js';
import { LEVELS } from './levels.js';

// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export const encodeActions = (list) => list.map(encode).join(',');

export function replay(L, tokens) {
  const S = newGame(L.level);
  for (const tok of tokens) { const c = decode(tok); if (!c) throw new Error('bad token ' + tok); apply(S, c); }
  finishWave(S);
  return S;
}

export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || typeof proof !== 'object' || typeof proof.actions !== 'string' || proof.actions.length > 20000) return { ok: false };
  const tokens = proof.actions ? proof.actions.split(',') : [];
  if (tokens.length > 2000) return { ok: false };
  let S;
  try { S = replay(L, tokens); } catch { return { ok: false }; }
  if (!S.result) return { ok: false };
  const r = S.result;
  return { ok: r.won, metric: r.won ? r.score : 0, won: r.won, score: r.score, lives: r.lives, leaks: r.leaks, kills: r.kills, grade: r.grade, stars: r.won ? STARS[r.grade] || 0 : 0 };
}
