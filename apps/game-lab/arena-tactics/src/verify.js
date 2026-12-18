// Replay verifier (BIT PARK score server, airobotphysical RP check): rebuilds the mission and replays every command
// through the same rules; an illegal command anywhere rejects the proof. No randomness, so no seed is needed.
// proof = { actions: "m0.34,a0.5,e,…" }. metric = turns to win (lower is better). PP items are cosmetic: not in the proof.
import { newGame, apply, decode, encode, grade } from './logic.js';
import { LEVELS } from './levels.js';

// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export const encodeActions = (list) => list.map(encode).join(',');

export function replay(L, tokens) {
  const S = newGame(L.mission);
  for (const tok of tokens) { const c = decode(tok); if (!c) throw new Error('bad token ' + tok); apply(S, c); }
  return S;
}

export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || typeof proof !== 'object' || typeof proof.actions !== 'string' || proof.actions.length > 40000) return { ok: false };
  const tokens = proof.actions ? proof.actions.split(',') : [];
  if (tokens.length > 4000) return { ok: false };
  let S;
  try { S = replay(L, tokens); } catch { return { ok: false }; }
  if (!S.result) return { ok: false };
  const r = S.result;
  return { ok: r.won, metric: r.won ? r.turns : 0, won: r.won, turns: r.turns, alive: r.alive, score: r.score, grade: grade(S), stars: r.won ? STARS[grade(S)] || 0 : 0 };
}
