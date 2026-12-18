// Replay verifier (BIT PARK score server). proof = { inputs: "code.yaw*n,…" } — one input frame every INPUT_EVERY ticks at
// 60 ticks/s from the start of the floor (logic.js encodeInputs). The floor is replayed with the game's own rules; only a
// run that collects every core and reaches the gate is ok, with nothing after it. stars come from the replayed grade
// (S 3, A 2, B 1), never from the client. metric = score (higher is better); the score server ranks on 'seconds'
// (simulated clear time rounded down, lower is better; rounding down keeps the server's 1.5 s real-time slack whole).
import { FLOORS, decodeInputs, replay } from './logic.js';
export function verify(levelIndex0, proof) {
  const floor = levelIndex0 + 1;
  if (!Number.isInteger(floor) || floor < 1 || floor > FLOORS || !proof || typeof proof.inputs !== 'string' || proof.inputs.length > 200000) return { ok: false };
  let frames; try { frames = decodeInputs(proof.inputs); } catch { return { ok: false }; }
  const { R, extra } = replay(floor, frames);
  const r = R.result;
  if (!r || !r.cleared || extra !== 0) return { ok: false };
  return { ok: true, stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, metric: r.score, score: r.score, grade: r.grade, seconds: Math.floor(r.seconds), hearts: r.hearts, cores: r.cores };
}
