// Replay verifier (BIT PARK score server, airobotphysical RP check): replays the shots from the tee.
// proof = { shots: [[angle 0..719, power 1..100], ...] }. metric = strokes incl. penalties — LOWER is better; only a holed ball counts.
import { newHole, shoot, settle, replayRound, HOLES, MAX_STROKES } from './logic.js';
import { LEVELS } from './levels.js';

// Stars are graded here, from the replay, so the portal never has to trust the number the page sends (S 3 · A 2 · B 1).
const STARS = { S: 3, A: 2, B: 1 };
export function replay(holeId, shots) {
  const S = newHole(holeId);
  for (const s of shots) { if (S.result) break; if (!shoot(S, s[0], s[1])) return null; settle(S); }
  return S;
}
export function verify(levelIndex0, proof) {
  const L = LEVELS[levelIndex0];
  if (!L || !proof || !Array.isArray(proof.shots) || proof.shots.length < 1 || proof.shots.length > MAX_STROKES) return { ok: false };
  if (!proof.shots.every((s) => Array.isArray(s) && s.length === 2 && Number.isInteger(s[0]) && Number.isInteger(s[1]))) return { ok: false };
  const S = replay(L.level, proof.shots);
  if (!S || !S.result || !S.result.holed || S.shots.length !== proof.shots.length) return { ok: false };
  const r = S.result;
  return { ok: true, metric: r.strokes, strokes: r.strokes, par: r.par, grade: r.grade, stars: STARS[r.grade] || 0 };
}
export { HOLES };

/** Round proof = { holes: [shots of hole 1, …, shots of hole 9] }: all 9 holes replayed from the tee, every ball holed.
 *  metric = total strokes (LOWER is better). Not a BIT PARK level (levels.js is per hole) — used for the local best round. */
export function verifyRound(proof) {
  const sc = replayRound(proof);
  if (!sc || !sc.done || !sc.clean) return { ok: false };
  return { ok: true, metric: sc.strokes, strokes: sc.strokes, par: sc.par, toPar: sc.toPar, holes: sc.rows.map((r) => r.strokes) };
}
