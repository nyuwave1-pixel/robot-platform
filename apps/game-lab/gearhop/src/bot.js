// A search bot for tests and level checks (not part of the game). It proves each stage can be cleared — and finds the
// cogs — with the real rules, and its input list is a real replay proof for verify.js.
// Beam search over short "macros" (hold a direction, optionally hold jump for the first k ticks) guided by a flood-fill
// distance through open tiles to the current target (next cog, then the exit).
import { newGame, step, cloneGame, TS, PW, PH, L_LEFT, L_RIGHT, L_JUMP, L_DOWN } from './logic.js';

const MACRO = 8;
const ACTIONS = [];
for (const dir of [0, L_LEFT, L_RIGHT]) for (const j of [0, 3, 6, 8]) ACTIONS.push({ dir, j });
ACTIONS.push({ dir: L_DOWN, j: 0 });

function solidish(L, x, y) { const c = y < 0 || y >= L.h ? '.' : x < 0 || x >= L.w ? '#' : L.grid[y][x]; return c === '#' || c === 'B'; }
/** Tile distance (8-neighbour flood fill through open tiles) from every tile to the target tile. */
export function distanceMap(L, tx, ty) {
  const D = new Float64Array(L.w * L.h).fill(Infinity), q = [[tx, ty]]; D[ty * L.w + tx] = 0;
  for (let i = 0; i < q.length; i++) {
    const [x, y] = q[i], d = D[y * L.w + x];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= L.w || ny >= L.h || solidish(L, nx, ny)) continue;
      const nd = d + (dx && dy ? 1.4 : 1); if (nd < D[ny * L.w + nx]) { D[ny * L.w + nx] = nd; q.push([nx, ny]); }
    }
  }
  return D;
}

/** Anything to land on under the player (blocks, girders, moving girders)? A fall with nothing below is a death. */
function floorBelow(S) {
  const L = S.L, p = S.p, x0 = Math.floor(p.x / TS), x1 = Math.floor((p.x + PW - 1) / TS);
  for (let y = Math.max(0, Math.floor((p.y + PH) / TS)); y < L.h; y++) for (let x = x0; x <= x1; x++) { const c = L.grid[y]?.[x]; if (c === '#' || c === 'B' || c === '-') return true; }
  return S.plats.some((m) => p.x + PW > m.x - 2 * TS && p.x < m.x + 5 * TS && m.y >= p.y);
}

function runMacro(S, a, codes) {
  for (let t = 0; t < MACRO; t++) {
    const c = a.dir | (t < a.j ? L_JUMP : 0);
    codes.push(c);
    const alive = step(S, c);
    if (S.p.dead) return false;
    if (!alive) return true;
  }
  return true;
}

/**
 * Search from state S to the target (a cog index, or 'goal'). Returns { S, codes } or null.
 * width: beam width, depth: macros.
 */
function searchTo(S0, codes0, target, { width = 160, depth = 260, safe = false } = {}) {
  const L = S0.L;
  const [tx, ty] = target === 'goal' ? L.ents.goal : L.ents.cogs[target];
  const D = distanceMap(L, tx, ty);
  const done = (S) => (target === 'goal' ? S.result?.won : S.cogs[target]);
  const cost = (S) => {
    const p = S.p, cx = Math.floor((p.x + PW / 2) / TS), cy = Math.floor((p.y + PH / 2) / TS);
    const d = cx >= 0 && cy >= 0 && cx < L.w && cy < L.h ? D[cy * L.w + cx] : Infinity;
    return (Number.isFinite(d) ? d : 999) * 100 + (p.ground ? 0 : 3) + (!safe || p.ground || floorBelow(S) ? 0 : 5000);
  };
  let beam = [{ S: S0, codes: codes0 }];
  for (let k = 0; k < depth; k++) {
    const next = new Map();
    for (const b of beam) for (const a of ACTIONS) {
      const S = cloneGame(b.S), codes = b.codes.slice();
      if (!runMacro(S, a, codes)) continue;
      if (done(S)) return { S, codes };
      if (S.result) continue;
      const p = S.p, key = `${p.x >> 6},${p.y >> 6},${p.vx >> 4},${p.vy >> 5},${p.ground ? 1 : 0},${S.cogs.map(Number).join('')}`;
      const c = cost(S), old = next.get(key);
      if (!old || c < old.c) next.set(key, { S, codes, c });
    }
    if (!next.size) return null;
    beam = [...next.values()].sort((a, b) => a.c - b.c).slice(0, width);
  }
  return null;
}

/** Clear a stage, trying to pick up every cog first (nearest first). A cog that leaves the bot stranded (no way to the
 *  exit afterwards) is skipped. Returns { S, codes, cogs } or null. */
export function solve(levelId, opts = {}) {
  // plain search first; then 'safe' mode, which avoids drifting over drops with nothing below (moving-girder stages)
  return solveWith(levelId, { ...opts, safe: false }) || solveWith(levelId, { ...opts, safe: true });
}
function solveWith(levelId, opts) {
  const skip = new Set();
  for (let attempt = 0; attempt < 4; attempt++) {
    let S = newGame(levelId), codes = [];
    const left = new Set(S.L.ents.cogs.map((_, i) => i).filter((i) => !skip.has(i))), got = [];
    while (left.size) {
      const p = S.p, order = [...left].sort((a, b) => Math.abs(S.L.ents.cogs[a][0] * TS - p.x) - Math.abs(S.L.ents.cogs[b][0] * TS - p.x));
      let r = null;
      for (const i of order) { left.delete(i); r = searchTo(S, codes, i, opts); if (r) { got.push(i); for (const j of [...left]) if (r.S.cogs[j]) left.delete(j); break; } }
      if (r) { S = r.S; codes = r.codes; }
    }
    const end = searchTo(S, codes, 'goal', opts);
    if (end) return { S: end.S, codes: end.codes, cogs: end.S.cogs.filter(Boolean).length };
    if (!got.length) return null;
    skip.add(got[got.length - 1]);
  }
  return null;
}
