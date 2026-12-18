// Test bot: walks a floor with the game's own rules (BFS over walkable cells to the nearest core, then the gate) and
// returns the input frames it used. Pulses when a sentry is close. Not part of the game.
import { newRun, stepRun, frameOf, inputOf, canStand, INPUT_EVERY, YAW_STEPS, CELL } from '../src/logic.js';
export function botFrames(floor, { maxFrames = 12000 } = {}) {
  const R = newRun(floor), { d } = R, frames = [];
  const cellOf = (x, z) => [Math.floor(x / CELL + d.W / 2), Math.floor(z / CELL + d.H / 2)];

  const path = (tx, tz) => {   // BFS over walkable cells (corridors are one cell wide; the player radius fits in one)
    const [sx, sy] = cellOf(R.px, R.pz), [gx, gy] = cellOf(tx, tz), prev = new Int32Array(d.W * d.H).fill(-1), q = [sy * d.W + sx]; prev[q[0]] = q[0];
    for (let h = 0; h < q.length; h++) { const i = q[h], x = i % d.W, y = (i / d.W) | 0; if (x === gx && y === gy) break;
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { const j = b * d.W + a; if (a >= 0 && b >= 0 && a < d.W && b < d.H && prev[j] < 0 && d.walkable[j]) { prev[j] = i; q.push(j); } } }
    let i = gy * d.W + gx; if (prev[i] < 0) return null; const out = [];
    while (prev[i] !== i) { out.push(i); i = prev[i]; } return out.reverse();
  };
  let aim = -1;   // the core it is walking to; kept until taken, so two equally near cores cannot make it turn back and forth
  while (!R.result && frames.length < maxFrames) {
    if (aim < 0 || R.taken[aim]) { const left = R.cores.map((c, i) => ({ c, i })).filter((o) => !R.taken[o.i]);
      aim = left.length ? left.sort((a, b) => Math.hypot(a.c.x - R.px, a.c.z - R.pz) - Math.hypot(b.c.x - R.px, b.c.z - R.pz))[0].i : -1; }
    const goal = aim >= 0 ? R.cores[aim] : R.gate;
    const p = path(goal.x, goal.z); if (!p) { if (process.env.BOT_DEBUG) console.error("no path", frames.length, R.px, R.pz, goal); break; }
    const at = (i) => [((i % d.W) - d.W / 2 + 0.5) * CELL, (((i / d.W) | 0) - d.H / 2 + 0.5) * CELL];
    const clear = ([x, z]) => { const n = Math.ceil(Math.hypot(x - R.px, z - R.pz) / 0.2); for (let k = 1; k <= n; k++) if (!canStand(d, R.px + (x - R.px) * k / n, R.pz + (z - R.pz) * k / n, 0.3)) return false; return true; };
    let pick = 0; while (pick < p.length - 1 && Math.hypot(at(p[pick])[0] - R.px, at(p[pick])[1] - R.pz) < 0.6) pick++;
    for (let k = pick + 1; k < Math.min(p.length, 8); k++) if (clear(at(p[k]))) pick = k;   // farthest path cell in a straight, wide-enough line
    const [wx, wz] = at(p[pick]);
    const tx = p.length <= 1 ? goal.x : wx, tz = p.length <= 1 ? goal.z : wz;
    const yaw = Math.atan2(-(tx - R.px), -(tz - R.pz));   // forward is (-sin yaw, -cos yaw)
    const near = R.mobs.some((m) => m.stun === 0 && Math.hypot(m.x - R.px, m.z - R.pz) < 2.6);
    const fr = frameOf({ f: 1, s: 0, run: true, pulse: near && R.pulseCd === 0, yaw: ((Math.round(yaw / (2 * Math.PI) * YAW_STEPS) % YAW_STEPS) + YAW_STEPS) % YAW_STEPS });
    frames.push(fr); const inp = inputOf(fr);
    for (let k = 0; k < INPUT_EVERY && !R.result; k++) stepRun(R, k ? { ...inp, pulse: false } : inp);
  }
  return { frames, result: R.result };
}
