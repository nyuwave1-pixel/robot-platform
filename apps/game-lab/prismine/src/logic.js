// PRISMINE — match-3 rules. Turn based and deterministic: the board, every refill and every shuffle come from one
// seeded generator whose state lives in the run (S.rs), so the same list of swaps always gives the same game.
// verify.js replays that list; the browser (main.js) only animates the phase snapshots this module records.
import { LEVELS } from './levels-data.js';
export { LEVELS };

export const BOULDER = -1, PRISM = -2, RELIC = -3, DEAD = -9;
export const RELIC_SCORE = 200;
export const MAX_FINALE = 12;

// ---- seeded generator (mulberry32 with its state in S.rs) ----
export function rnd(S) {
  let t = (S.rs = (S.rs + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (S, n) => Math.floor(rnd(S) * n);

// ---- setup ----
// layout chars: '.' gem · '#' hole · 'i' ice ×1 · 'I' ice ×2 · 'o' boulder (1 hit) · 'O' boulder (2 hits) · 'r' relic
// Relics (goals.relic = how many to bring out): never match, cannot be blasted, fall like gems and leave the board when they
// reach the lowest cell of their column. One is on the board at a time once the layout's own are out: the next drops in at the top.
export function newRun(levelId) {
  const L = LEVELS.find((l) => l.id === levelId);
  if (!L) throw new Error(`unknown level ${levelId}`);
  const w = L.layout[0].length, h = L.layout.length, n = w * h;
  const S = {
    L, w, h, rs: L.seed | 0, nextId: 1, cell: new Array(n).fill(null), hole: new Array(n).fill(false), ice: new Array(n).fill(0),
    score: 0, movesLeft: L.moves, moves: 0, collected: new Array(6).fill(0), iceLeft: 0, bouldersLeft: 0, bouldersBroken: 0,
    phases: [], result: null, unranked: false, log: [], relicsLeft: L.goals.relic || 0, relicsQueued: L.goals.relic || 0,
  };
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const ch = L.layout[r][c], i = r * w + c;
    if (ch === '#') S.hole[i] = true;
    else if (ch === 'i' || ch === 'I') { S.ice[i] = ch === 'i' ? 1 : 2; S.iceLeft++; }
    else if (ch === 'o' || ch === 'O') { S.cell[i] = { id: S.nextId++, c: BOULDER, sp: '', hp: ch === 'o' ? 1 : 2 }; S.bouldersLeft++; }
    else if (ch === 'r' && S.relicsQueued > 0) { S.cell[i] = { id: S.nextId++, c: RELIC, sp: '', hp: 0 }; S.relicsQueued--; }
  }
  for (let i = 0; i < n; i++) {
    if (S.hole[i] || S.cell[i]) continue;
    let col = pick(S, L.colors);
    for (let k = 0; k < L.colors && makesRunAt(S, i, col); k++) col = (col + 1) % L.colors;
    S.cell[i] = gem(S, col);
  }
  if (!hasMove(S)) shuffle(S);
  S.phases = [snap(S, 'start')];
  return S;
}
const gem = (S, c, sp = '') => ({ id: S.nextId++, c, sp, hp: 0 });
const colorAt = (S, i) => { const g = S.cell[i]; return g && g.c >= 0 ? g.c : -1; };
// would colour `col` at i complete a run with the two cells to its left or above (used while filling the start board)
function makesRunAt(S, i, col) {
  const { w } = S, r = (i / w) | 0, c = i % w;
  if (c >= 2 && colorAt(S, i - 1) === col && colorAt(S, i - 2) === col) return true;
  if (r >= 2 && colorAt(S, i - w) === col && colorAt(S, i - 2 * w) === col) return true;
  return false;
}

// ---- snapshots for the renderer ----
function snap(S, kind, extra = {}) {
  return { kind, cells: S.cell.map((g) => (g ? { id: g.id, c: g.c, sp: g.sp, hp: g.hp } : null)), ice: S.ice.slice(), score: S.score, ...extra };
}

// ---- matching ----
function lineLen(S, i, col) {
  const { w, h } = S, r = (i / w) | 0, c = i % w;
  let a = 1, k = c - 1; while (k >= 0 && colorAt(S, r * w + k) === col) { a++; k--; }
  k = c + 1; while (k < w && colorAt(S, r * w + k) === col) { a++; k++; }
  let b = 1; k = r - 1; while (k >= 0 && colorAt(S, k * w + c) === col) { b++; k--; }
  k = r + 1; while (k < h && colorAt(S, k * w + c) === col) { b++; k++; }
  return Math.max(a, b);
}
function findGroups(S) {
  const { w, h } = S, runs = [];
  for (let r = 0; r < h; r++) for (let c = 0; c < w;) {
    const col = colorAt(S, r * w + c); let e = c;
    while (col >= 0 && e + 1 < w && colorAt(S, r * w + e + 1) === col) e++;
    if (col >= 0 && e - c >= 2) runs.push({ dir: 'h', cells: Array.from({ length: e - c + 1 }, (_, k) => r * w + c + k) });
    c = e + 1;
  }
  for (let c = 0; c < w; c++) for (let r = 0; r < h;) {
    const col = colorAt(S, r * w + c); let e = r;
    while (col >= 0 && e + 1 < h && colorAt(S, (e + 1) * w + c) === col) e++;
    if (col >= 0 && e - r >= 2) runs.push({ dir: 'v', cells: Array.from({ length: e - r + 1 }, (_, k) => (r + k) * w + c) });
    r = e + 1;
  }
  // join runs that share a cell (L and T shapes)
  const parent = runs.map((_, k) => k), find = (k) => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const owner = new Map();
  runs.forEach((run, k) => run.cells.forEach((i) => { if (owner.has(i)) parent[find(k)] = find(owner.get(i)); else owner.set(i, k); }));
  const groups = new Map();
  runs.forEach((run, k) => { const root = find(k); if (!groups.has(root)) groups.set(root, []); groups.get(root).push(run); });
  return [...groups.values()];
}

export function canSwap(S, a, b) {
  if (S.result) return false;
  const { w } = S, n = w * S.h;
  if (a < 0 || b < 0 || a >= n || b >= n) return false;
  const adj = (Math.abs(a - b) === 1 && ((a / w) | 0) === ((b / w) | 0)) || Math.abs(a - b) === w;
  if (!adj) return false;
  const ga = S.cell[a], gb = S.cell[b];
  if (!ga || !gb || ga.c === BOULDER || gb.c === BOULDER) return false;
  // a relic only moves when the gem it trades places with makes a match (never with a prism or another relic)
  if ((ga.c === RELIC || gb.c === RELIC) && (ga.c === gb.c || ga.sp === 'p' || gb.sp === 'p')) return false;
  if (ga.sp === 'p' || gb.sp === 'p' || (ga.sp && gb.sp)) return true;
  S.cell[a] = gb; S.cell[b] = ga;
  const ok = (gb.c >= 0 && lineLen(S, a, gb.c) >= 3) || (ga.c >= 0 && lineLen(S, b, ga.c) >= 3);
  S.cell[a] = ga; S.cell[b] = gb;
  return ok;
}
export function listMoves(S) {
  const out = [], { w, h } = S;
  for (let i = 0; i < w * h; i++) {
    if (i % w < w - 1 && canSwap(S, i, i + 1)) out.push([i, i + 1]);
    if (((i / w) | 0) < h - 1 && canSwap(S, i, i + w)) out.push([i, i + w]);
  }
  return out;
}
function hasMove(S) {
  const { w, h } = S;
  for (let i = 0; i < w * h; i++) {
    if (i % w < w - 1 && canSwap(S, i, i + 1)) return true;
    if (((i / w) | 0) < h - 1 && canSwap(S, i, i + w)) return true;
  }
  return false;
}

// ---- clearing ----
function area(S, sp, i) {
  const { w, h } = S, r = (i / w) | 0, c = i % w, out = [];
  if (sp === 'h') for (let k = 0; k < w; k++) out.push(r * w + k);
  else if (sp === 'v') for (let k = 0; k < h; k++) out.push(k * w + c);
  else if (sp === 'b') for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++) { if (y >= 0 && y < h && x >= 0 && x < w) out.push(y * w + x); }
  else if (sp === 'p') {
    const count = new Array(6).fill(0);
    S.cell.forEach((g) => { if (g && g.c >= 0) count[g.c]++; });
    let best = 0; for (let k = 1; k < 6; k++) if (count[k] > count[best]) best = k;
    S.cell.forEach((g, k) => { if (g && g.c === best) out.push(k); });
  }
  return out;
}
// Hits every cell in `start` (and whatever the specials they set off reach). `matched` cells also chip adjacent boulders.
// Returns the list of cells that were hit, for the renderer's effects.
function blast(S, start, mult, { matched = [], protect = new Set() } = {}) {
  const { w, h } = S, hit = new Set(), queue = [...start], fired = [];
  const adjBoulders = new Set();
  for (const i of matched) {
    const r = (i / w) | 0, c = i % w;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const y = r + dr, x = c + dc; if (y < 0 || y >= h || x < 0 || x >= w) continue;
      const g = S.cell[y * w + x]; if (g && g.c === BOULDER) adjBoulders.add(y * w + x);
    }
  }
  queue.push(...adjBoulders);
  while (queue.length) {
    const i = queue.shift();
    if (hit.has(i) || protect.has(i) || S.hole[i]) continue;
    hit.add(i);
    const g = S.cell[i]; if (!g) continue;
    if (g.c === BOULDER) {
      g.hp--; S.score += 20;
      if (g.hp <= 0) { S.cell[i] = null; S.bouldersLeft--; S.bouldersBroken++; S.score += 50; }
      continue;
    }
    if (g.c === RELIC) continue;
    S.cell[i] = null;
    S.score += 10 * mult;
    if (g.c >= 0) S.collected[g.c]++;
    if (S.ice[i] > 0) { S.ice[i]--; S.score += 30; if (S.ice[i] === 0) S.iceLeft--; }
    if (g.sp) { fired.push({ i, sp: g.sp }); queue.push(...area(S, g.sp, i)); }
  }
  return { hit: [...hit], fired };
}
function clearMatches(S, mult, prefer) {
  const groups = findGroups(S);
  if (!groups.length) return false;
  const start = [], protect = new Set(), created = [];
  for (const runs of groups) {
    const cells = new Set(runs.flatMap((r) => r.cells));
    const longest = runs.reduce((a, r) => (r.cells.length > a.cells.length ? r : a));
    const cross = runs.some((r) => r.dir === 'h') && runs.some((r) => r.dir === 'v');
    const sp = longest.cells.length >= 5 ? 'p' : cross ? 'b' : longest.cells.length === 4 ? longest.dir : '';
    let at = -1;
    if (sp) {
      at = prefer.find((i) => cells.has(i)) ?? -1;
      if (at < 0) at = cross ? runs.flatMap((r) => r.cells).find((i, k, all) => all.indexOf(i) !== k) ?? longest.cells[(longest.cells.length - 1) >> 1] : longest.cells[(longest.cells.length - 1) >> 1];
      const old = S.cell[at];
      // a special caught in its own match still fires; the new one takes its place afterwards
      if (old.sp) start.push(at);
      else protect.add(at);
      created.push({ at, sp, c: old.c, id: old.id });
      S.score += { h: 50, v: 50, b: 80, p: 150 }[sp];
    }
    for (const i of cells) if (i !== at || !protect.has(i)) start.push(i);
  }
  const res = blast(S, start, mult, { matched: start, protect });
  for (const k of created) {
    if (S.cell[k.at] && S.cell[k.at].id === k.id) { const g = S.cell[k.at]; g.sp = k.sp; if (k.sp === 'p') g.c = PRISM; }
    else if (!S.cell[k.at]) S.cell[k.at] = { id: k.id, c: k.sp === 'p' ? PRISM : k.c, sp: k.sp, hp: 0 };
  }
  S.phases.push(snap(S, 'clear', { hit: res.hit, fired: res.fired, created: created.map((k) => ({ at: k.at, sp: k.sp })), mult }));
  return true;
}
function gravity(S) {
  const { w, h } = S, out = [];
  for (let c = 0; c < w; c++) {
    const rows = []; for (let r = h - 1; r >= 0; r--) if (!S.hole[r * w + c]) rows.push(r);
    const stack = rows.map((r) => S.cell[r * w + c]).filter(Boolean);
    // a relic that lands on the lowest cell of its column is brought out
    while (stack.length && stack[0].c === RELIC) { stack.shift(); S.relicsLeft--; S.score += RELIC_SCORE; out.push(rows[0] * w + c); }
    rows.forEach((r, k) => { S.cell[r * w + c] = stack[k] || null; });
  }
  // the next relic drops in at the top of a column that is being refilled (relic levels only, so other levels replay as before)
  let spawnAt = -1;
  if (S.relicsQueued > 0 && !S.cell.some((g) => g && g.c === RELIC)) {
    const tops = [];
    for (let c = 0; c < w; c++) { let r = 0; while (r < h && S.hole[r * w + c]) r++; if (r < h - 1 && !S.cell[r * w + c]) tops.push(r * w + c); }
    if (tops.length) spawnAt = tops[pick(S, tops.length)];
  }
  for (let c = 0; c < w; c++) for (let r = h - 1; r >= 0; r--) {
    const i = r * w + c; if (S.hole[i] || S.cell[i]) continue;
    if (i === spawnAt) { S.cell[i] = { id: S.nextId++, c: RELIC, sp: '', hp: 0 }; S.relicsQueued--; }
    else S.cell[i] = gem(S, pick(S, S.L.colors));
  }
  S.phases.push(snap(S, 'fall', out.length ? { relics: out, left: S.relicsLeft } : {}));
}
function cascade(S, mult, prefer = []) {
  let m = mult, first = true;
  while (clearMatches(S, m, first ? prefer : [])) { gravity(S); m++; first = false; }
  if (!S.result && !hasMove(S)) shuffle(S);
}
function shuffle(S) {
  const idx = []; S.cell.forEach((g, i) => { if (g && g.c >= 0 && !g.sp) idx.push(i); });
  for (let tries = 0; tries < 60; tries++) {
    const cols = idx.map((i) => S.cell[i].c);
    for (let k = cols.length - 1; k > 0; k--) { const j = pick(S, k + 1); [cols[k], cols[j]] = [cols[j], cols[k]]; }
    idx.forEach((i, k) => { S.cell[i].c = cols[k]; });
    if (!findGroups(S).length && hasMove(S)) break;
  }
  if (!hasMove(S) || findGroups(S).length) {
    // last resort: recolour from scratch without runs
    for (const i of idx) { let col = pick(S, S.L.colors); for (let k = 0; k < S.L.colors && lineLen(S, i, col) >= 3; k++) col = (col + 1) % S.L.colors; S.cell[i].c = col; }
  }
  S.phases.push(snap(S, 'shuffle'));
}

// ---- goals, stars, result ----
export function goalState(S) {
  const G = S.L.goals, out = [];
  if (G.score) out.push({ kind: 'score', have: S.score, need: G.score, done: S.score >= G.score });
  if (G.ice) out.push({ kind: 'ice', have: S.iceLeft, need: 0, done: S.iceLeft === 0 });
  if (G.boulder) out.push({ kind: 'boulder', have: S.bouldersLeft, need: 0, done: S.bouldersLeft === 0 });
  if (G.relic) out.push({ kind: 'relic', have: S.relicsLeft, need: 0, done: S.relicsLeft === 0 });
  if (G.gem) for (const [c, n] of G.gem) out.push({ kind: 'gem', c, have: Math.min(n, S.collected[c]), need: n, done: S.collected[c] >= n });
  return out;
}
export const goalsDone = (S) => goalState(S).every((g) => g.done);
export const starsFor = (L, score) => (L.stars || [0, 1e9, 1e9]).filter((s) => score >= s).length;
// Level map: a level opens when the one before it is cleared (or it already has a record). best = { levelId: { st } }.
export const isUnlocked = (index, best = {}) => index === 0 || (index > 0 && index < LEVELS.length && !!(best[LEVELS[index].id] || best[LEVELS[index - 1].id]));
export const totalStars = (best = {}) => LEVELS.reduce((n, l) => n + Math.max(0, Math.min(3, best[l.id]?.st | 0)), 0);

function finale(S) {
  const k = Math.min(S.movesLeft, MAX_FINALE);
  for (let j = 0; j < k; j++) {
    const idx = []; S.cell.forEach((g, i) => { if (g && g.c >= 0 && !g.sp) idx.push(i); });
    if (!idx.length) break;
    S.cell[idx[pick(S, idx.length)]].sp = j % 2 ? 'v' : 'h';
  }
  if (k) S.phases.push(snap(S, 'finale'));
  for (let round = 0; round < 40; round++) {
    const live = []; S.cell.forEach((g, i) => { if (g && g.sp) live.push(i); });
    if (!live.length) break;
    const res = blast(S, live, 2);
    S.phases.push(snap(S, 'clear', { hit: res.hit, fired: res.fired, created: [], mult: 2, finale: true }));
    gravity(S);
    let m = 2; while (clearMatches(S, m, [])) { gravity(S); m++; }
  }
}
function settle(S) {
  if (goalsDone(S)) {
    const left = S.movesLeft;
    finale(S);
    const stars = starsFor(S.L, S.score);
    S.result = { won: true, score: S.score, stars, grade: stars >= 3 ? 'S' : stars === 2 ? 'A' : 'B', moves: S.moves, movesLeft: left, unranked: S.unranked };
  } else if (S.movesLeft <= 0) {
    S.result = { won: false, score: S.score, stars: 0, grade: '', moves: S.moves, movesLeft: 0, unranked: S.unranked };
  }
}

// ---- a move ----
// Swaps a and b (adjacent). Returns false (and changes nothing) for an illegal swap.
export function move(S, a, b) {
  if (!canSwap(S, a, b)) return false;
  if (a > b) [a, b] = [b, a];
  S.phases = [];
  S.log.push(encodeMove(S, a, b));
  S.moves++; S.movesLeft--;
  const ga = S.cell[a], gb = S.cell[b];
  S.cell[a] = gb; S.cell[b] = ga;
  S.phases.push(snap(S, 'swap', { a, b }));
  if (ga.sp === 'p' || gb.sp === 'p') {
    const P = ga.sp === 'p' ? ga : gb, O = P === ga ? gb : ga, pi = P === ga ? b : a, oi = P === ga ? a : b;
    let targets;
    if (O.sp === 'p') { targets = S.cell.map((_, i) => i); P.sp = ''; P.c = DEAD; O.sp = ''; O.c = DEAD; }
    else if (!O.sp) { const col = O.c; targets = [pi]; S.cell.forEach((g, i) => { if (g && g.c === col) targets.push(i); }); P.sp = ''; P.c = DEAD; }
    else {
      const col = O.c; let k = 0; targets = [pi, oi];
      S.cell.forEach((g, i) => { if (g && g.c === col && !g.sp) { g.sp = O.sp === 'b' ? 'b' : k++ % 2 ? 'v' : 'h'; targets.push(i); } });
      P.sp = ''; P.c = DEAD;
      S.phases.push(snap(S, 'convert'));
    }
    const res = blast(S, targets, 2);
    S.phases.push(snap(S, 'clear', { hit: res.hit, fired: res.fired, created: [], mult: 2 }));
    gravity(S); cascade(S, 3);
  } else if (ga.sp && gb.sp) {
    const { w, h } = S, r = (b / w) | 0, c = b % w, kinds = [ga.sp, gb.sp].map((s) => (s === 'b' ? 'b' : 'l')).sort().join('');
    const targets = [a, b], add = (y, x) => { if (y >= 0 && y < h && x >= 0 && x < w) targets.push(y * w + x); };
    if (kinds === 'll') { for (let k = 0; k < w; k++) add(r, k); for (let k = 0; k < h; k++) add(k, c); }
    else if (kinds === 'bl') { for (let y = r - 1; y <= r + 1; y++) for (let k = 0; k < w; k++) add(y, k); for (let x = c - 1; x <= c + 1; x++) for (let k = 0; k < h; k++) add(k, x); }
    else for (let y = r - 2; y <= r + 2; y++) for (let x = c - 2; x <= c + 2; x++) add(y, x);
    ga.sp = ''; gb.sp = '';
    const res = blast(S, targets, 2);
    S.phases.push(snap(S, 'clear', { hit: res.hit, fired: res.fired, created: [], mult: 2 }));
    gravity(S); cascade(S, 3);
  } else cascade(S, 1, [a, b]);
  settle(S);
  return true;
}
// a paid consumable (+5 moves): the run keeps going but is no longer ranked
export function addMoves(S, n = 5) { if (S.result) return false; S.movesLeft += n; S.unranked = true; return true; }

// ---- proof encoding: each swap = base-36 of (lower cell × 2 + 0 right / 1 down), two characters ----
export function encodeMove(S, a, b) { const v = a * 2 + (b - a === 1 ? 0 : 1); return v.toString(36).padStart(2, '0'); }
export function decodeMoves(S, str) {
  const out = []; for (let k = 0; k + 1 < (str || '').length; k += 2) {
    const v = parseInt(str.slice(k, k + 2), 36); if (!Number.isFinite(v)) return null;
    const a = v >> 1; out.push([a, v & 1 ? a + S.w : a + 1]);
  }
  return out;
}
export const encodeLog = (S) => S.log.join('');
