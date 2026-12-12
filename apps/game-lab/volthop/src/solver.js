// Test / tuning solver: weighted best-first search over short held inputs (macro steps of a few ticks), steered by a
// tile distance field to the next target (nearest missing core, then the exit). It replays the real rules, so a found
// path is a real input list that verify.js accepts. Not shipped as gameplay.
import { newRun, step, T, L, R, J, D, TICK } from './logic.js';

function field(G, tx, ty) {
  const { w, h, g } = G, d = new Float64Array(w * h).fill(1e9), q = [ty * w + tx]; d[ty * w + tx] = 0;
  const open = (i) => { const c = g[i]; return c !== '#' && c !== 'S'; };
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi], x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx; if (d[j] < 1e9 || !open(j)) continue;
      d[j] = d[i] + (dy < 0 ? 1.6 : 1); q.push(j);   // climbing costs more than falling
    }
  }
  return d;
}
function clone(S) {
  const c = { ...S, p: { ...S.p }, got: S.got.slice(), crumble: new Map(), events: [] };
  for (const [k, v] of S.crumble) c.crumble.set(k, { ...v });
  return c;
}
const MACROS = [R, L, R | J, L | J, J, 0, R | D, L | D, R | J | D, L | J | D];

export function solve(roomId, opt = {}) {
  const K = opt.k || 6, budget = opt.budget || 400000, wgt = opt.weight ?? 2.2, wantCores = opt.cores !== false;
  const S0 = newRun(roomId), G = S0.G;
  const fields = new Map();
  const fieldFor = (x, y) => { const k = y * G.w + x; if (!fields.has(k)) fields.set(k, field(G, x, y)); return fields.get(k); };
  const target = (S) => {
    if (wantCores) { let best = null, bd = 1e9; const ex = fieldFor(G.exit.x, G.exit.y), cx = Math.floor((S.p.x + 5) / T), cy = Math.floor((S.p.y + 6) / T);
      G.cores.forEach((c, i) => { if (S.got[i]) return; const d = fieldFor(c.x, c.y)[cy * G.w + cx] ?? 1e9; if (d < bd) { bd = d; best = c; } }); void ex; if (best) return best; }
    return G.exit;
  };
  const hval = (S) => {
    const tg = target(S), f = fieldFor(tg.x, tg.y), cx = Math.max(0, Math.min(G.w - 1, Math.floor((S.p.x + 5) / T))), cy = Math.max(0, Math.min(G.h - 1, Math.floor((S.p.y + 6) / T)));
    const missing = wantCores ? S.got.filter((v) => !v).length : 0;
    return (f[cy * G.w + cx] ?? 60) * T / 120 + missing * 3;
  };
  // binary heap
  const heap = []; const push = (n) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].f <= heap[i].f) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].f < heap[m].f) m = l; if (r < heap.length && heap[r].f < heap[m].f) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const seen = new Set();
  const key = (S) => `${Math.round(S.p.x / 3)},${Math.round(S.p.y / 3)},${Math.round(S.p.vx / 40)},${Math.round(S.p.vy / 50)},${S.p.ground ? 1 : 0}${S.p.canDash ? 1 : 0}${S.p.dash > 0 ? 1 : 0},${S.got.map((v) => (v ? 1 : 0)).join('')},${S.prev & J ? 1 : 0}`;
  push({ S: S0, codes: [], f: hval(S0) * wgt });
  let n = 0;
  while (heap.length && n < budget) {
    const node = pop(); n++;
    for (const m of MACROS) {
      const S = clone(node.S), codes = node.codes.slice(); let dead = false, done = false;
      for (let k = 0; k < K; k++) { codes.push(m); const alive = step(S, m); if (S.events.some((e) => e.died)) { dead = true; break; } if (!alive) { done = true; break; } }
      if (dead) continue;
      if (done) { if (S.result && S.result.won && (!wantCores || S.result.cores === S.result.total)) return { codes, result: S.result, expanded: n }; continue; }
      const k = key(S); if (seen.has(k)) continue; seen.add(k);
      push({ S, codes, f: S.t * TICK + hval(S) * wgt });
    }
  }
  return { codes: null, expanded: n };
}
