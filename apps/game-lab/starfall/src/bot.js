// A dodging bot for tests and balance checks (not part of the game). Each tick it tries all 18 inputs (9 directions ×
// focus) and looks ahead a few ticks with bullets moving straight; it keeps away from bullets, stays under the nearest
// target, and bombs when every option gets hit.
import { newGame, step, codeOf, TICK, W, H, PLAYER, FOES, BOSSES } from './logic.js';

const DIRS = [[0, 0], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export function choose(S, look = 16) {
  const p = S.p; let best = null, bestCost = Infinity, allHit = true;
  const tgt = S.boss && !S.boss.dead ? S.boss : S.foes.filter((f) => f.y > 0).sort((a, b) => b.y - a.y)[0];
  for (let d = 0; d < 9; d++) for (const focus of [false, true]) {
    const [dx, dy] = DIRS[d], k = dx && dy ? Math.SQRT1_2 : 1, sp = (focus ? PLAYER.focus : PLAYER.speed) * TICK * k;
    let cost = 0, hit = false;
    for (let t = 1; t <= look; t++) {
      const px = Math.max(8, Math.min(W - 8, p.x + dx * sp * Math.min(t, 6))), py = Math.max(16, Math.min(H - 12, p.y + dy * sp * Math.min(t, 6)));
      for (const q of S.bullets) {
        const bx = q.x + q.vx * TICK * t, by = q.y + q.vy * TICK * t, ex = bx - px, ey = by - py, d2 = ex * ex + ey * ey, hr = q.r + PLAYER.r + 3;
        if (d2 < hr * hr) { if (t <= 8) hit = true; cost += 4000 / t; } else if (d2 < 900) cost += 60 / (d2 + 1) / t * 30;
      }
      for (const f of S.foes) { const R = FOES[f.kind].r + 6; if (Math.abs(f.x - px) < R && Math.abs(f.y + f.vy * t * TICK - py) < R) { if (t <= 8) hit = true; cost += 3000 / t; } }
    }
    const fx = Math.max(8, Math.min(W - 8, p.x + dx * sp * 6)), fy = Math.max(16, Math.min(H - 12, p.y + dy * sp * 6));
    if (tgt) cost += Math.abs(fx - tgt.x) * 0.6; cost += Math.abs(fy - (H - 90)) * 0.4;
    if (S.items.length && !S.bullets.length) cost += Math.abs(fy - (H - 200)) * 0.2;
    if (!hit) allHit = false;
    if (cost < bestCost) { bestCost = cost; best = codeOf(d, focus, false); }
  }
  if (allHit && p.inv === 0 && p.bombs > 0) return best | 1;
  return best;
}
export function play(stageId, maxTicks = 60 * 60 * 4) {
  const S = newGame(stageId), codes = [];
  while (!S.result && codes.length < maxTicks) { const c = choose(S); codes.push(c); step(S, c); }
  return { S, codes };
}
