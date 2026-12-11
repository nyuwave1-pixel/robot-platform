// A test and balance bot (not part of the game). It builds a path-distance field to the cup (around walls, through
// wormholes), then for each shot tries a grid of angles and powers and keeps the one that ends nearest by path.
import { newHole, shoot, settle, snapshot, W, H, BALL, HOLES } from './logic.js';

const C = 10, GW = Math.ceil(W / C), GH = Math.ceil(H / C);
function blocked(S, x, y) {
  const h = S.h, R = BALL + 3;
  for (const [x1, y1, x2, y2] of S.segs) { const sx = x2 - x1, sy = y2 - y1; let t = ((x - x1) * sx + (y - y1) * sy) / (sx * sx + sy * sy); t = Math.max(0, Math.min(1, t)); if ((x - x1 - sx * t) ** 2 + (y - y1 - sy * t) ** 2 < R * R) return true; }
  for (const c of [...(h.planets || []), ...(h.bumpers || [])]) if ((x - c.x) ** 2 + (y - c.y) ** 2 < (c.r + R) ** 2) return true;
  for (const c of h.holes || []) if ((x - c.x) ** 2 + (y - c.y) ** 2 < (c.r + R) ** 2) return true;
  return false;
}
function inside(S, x, y) {   // inside the outer border (first wall polygon), ray casting
  const poly = S.h.walls[0]; let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins; }
  for (const b of S.h.blocks || []) { let inb = false; for (let i = 0, j = b.length - 1; i < b.length; j = i++) { const [xi, yi] = b[i], [xj, yj] = b[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inb = !inb; } if (inb) return false; }
  return ins;
}
export function field(S) {
  const D = new Float64Array(GW * GH).fill(Infinity), ok = new Uint8Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const x = i * C + C / 2, y = j * C + C / 2; ok[j * GW + i] = inside(S, x, y) && !blocked(S, x, y) ? 1 : 0; }
  const cell = (x, y) => Math.min(GH - 1, Math.max(0, Math.floor(y / C))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / C)));
  D[cell(S.h.cup[0], S.h.cup[1])] = 0;
  for (let changed = true, pass = 0; changed && pass < 50; pass++) {
    changed = false;
    for (const s of [1, -1]) for (let k = s > 0 ? 0 : GW * GH - 1; k >= 0 && k < GW * GH; k += s) {
      if (!ok[k] && D[k] !== 0) continue; const i = k % GW, j = (k / GW) | 0;
      for (const [di, dj, c] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]]) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= GW || jj >= GH) continue; const n = jj * GW + ii; if (!ok[n]) continue;
        if (D[k] + c < D[n]) { D[n] = D[k] + c; changed = true; }
      }
    }
    for (const w of S.h.worms || []) { const a = cell(w.ax, w.ay), b = cell(w.bx, w.by); if (D[b] + 1 < D[a]) { D[a] = D[b] + 1; changed = true; } }
  }
  return (x, y) => { const v = D[cell(x, y)]; return v === Infinity ? 1e6 : v * C; };
}
export function bestShot(S, dist = field(S), opts = {}) {
  const snap = snapshot(S); let best = null;
  const aStep = opts.aStep || 6, powers = opts.powers || [6, 10, 14, 18, 24, 30, 38, 46, 56, 68, 82, 100];
  for (let a = 0; a < 720; a += aStep) for (const p of powers) {
    const T = { ...structuredClone(snap), h: S.h, segs: S.segs, events: [] };
    shoot(T, a, p); settle(T);
    const cost = T.result?.holed ? -1000 + p * 0.01 : dist(T.ball.x, T.ball.y) + T.penalties * 400;
    if (!best || cost < best.cost) best = { a, p, cost };
  }
  return best;
}
export function play(holeId, opts = {}) {
  const S = newHole(holeId), dist = field(S);
  while (!S.result) { const b = bestShot(S, dist, opts); shoot(S, b.a, b.p); settle(S); }
  return S;
}
export { HOLES };
