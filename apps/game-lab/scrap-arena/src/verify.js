// Replay verifier (BIT PARK score server). proof = { rounds: "b.ax*n,…|…" } — the human's input for every sim tick of every
// round (logic.js encodeRounds). Each round is played again with the same wasm sim and the same seeded bots; only a record
// whose rounds each end on their last frame, and that stops the moment the human reaches 3 round wins, is ok.
// stars come from the replayed rounds lost (0 -> 3, 1 -> 2, more -> 1), never from the client. seconds = simulated play
// time rounded down (lower is better).
import { LEVELS, decodeRounds, replayMatch, grade, scoreOf } from './logic.js';
export function verify(levelIndex0, proof) {
  const stage = levelIndex0 + 1;
  if (!Number.isInteger(stage) || stage < 1 || stage > LEVELS || !proof || typeof proof.rounds !== 'string' || proof.rounds.length > 200000) return { ok: false };
  let rounds; try { rounds = decodeRounds(proof.rounds); } catch { return { ok: false }; }
  const m = replayMatch(stage, rounds);
  if (!m.ok || !m.won) return { ok: false };
  const g = grade(m.lostRounds), score = scoreOf(m.lostRounds, m.ticks);
  return { ok: true, stars: m.lostRounds === 0 ? 3 : m.lostRounds === 1 ? 2 : 1, metric: score, score, grade: g, seconds: Math.floor(m.ticks / 60), rounds: rounds.length, lost: m.lostRounds };
}
