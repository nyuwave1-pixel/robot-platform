// A test and balance bot (not part of the game). Each tick it scores the 9 moves by how crowded the spot it would reach is,
// pulls toward gems when it is safe, and picks level-up options from a fixed priority list.
import { newGame, step, TICK, FOES, stats } from './logic.js';

const D = 0.7071067811865476, DIRS = [[0, 0], [0, -1], [D, -D], [1, 0], [D, D], [0, 1], [-D, D], [-1, 0], [-D, -D]];
const PRIO = ['w:spark', 'w:aura', 'w:moths', 'c:heart', 'w:thorns', 'w:comet', 'c:boots', 'c:ember', 'c:magnet', 'c:hands'];
export function pick(S) {
  let best = 0, bp = 99;
  S.offer.forEach((o, i) => { const p = o.kind === 'e' ? -1 : PRIO.indexOf(o.kind + ':' + o.k); if ((p >= 0 || o.kind === 'e') && p < bp) { bp = p; best = i; } });
  return 9 + best;
}
export function choose(S, opts = {}) {
  if (S.offer) return pick(S);
  const p = S.p, sp = stats(S).speed * TICK * 8, lazy = opts.lazy || 0;
  if (lazy && S.t % lazy) return opts.last ?? 0;
  let best = 0, bc = Infinity;
  for (let d = 0; d < 9; d++) {
    const x = p.x + DIRS[d][0] * sp, y = p.y + DIRS[d][1] * sp;
    let cost = 0;
    for (const f of S.foes) { const ex = f.x - x, ey = f.y - y, d2 = ex * ex + ey * ey, R = FOES[f.kind].r + 40; if (d2 < 260 * 260) cost += (f.kind === 'boss' ? 4 : 1) * 9000 / (d2 + 200) + (d2 < R * R ? 60 : 0); }
    for (const b of S.bolts) for (const t of [4, 8]) { const ex = b.x + b.vx * TICK * t - (p.x + DIRS[d][0] * sp * t / 8), ey = b.y + b.vy * TICK * t - (p.y + DIRS[d][1] * sp * t / 8); if (ex * ex + ey * ey < 22 * 22) cost += 400; }
    let g = Infinity; for (const q of S.gems) { const ex = q.x - x, ey = q.y - y; g = Math.min(g, ex * ex + ey * ey); }
    if (g < 500 * 500) cost += Math.sqrt(g) * 0.12;
    if (S.boss && S.boss.hp > 0) cost += Math.abs(Math.sqrt((S.boss.x - x) ** 2 + (S.boss.y - y) ** 2) - 240) * 0.05;
    if (cost < bc) { bc = cost; best = d; }
  }
  return best;
}
export function play(nightId, opts = {}, maxTicks = 30 * 60 * 9) {
  const S = newGame(nightId), codes = [];
  while (!S.result && codes.length < maxTicks) { const c = choose(S, opts); opts.last = c; codes.push(c); step(S, c); }
  return { S, codes };
}
