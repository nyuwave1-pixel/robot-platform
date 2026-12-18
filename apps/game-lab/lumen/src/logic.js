// LUMEN — rules of an original laser puzzle. Coloured beams leave emitters and travel across a grid; tap mirrors,
// splitters and turnable emitters to route them. Every target needs exactly its colour: red, green, blue, or a mix
// (red + blue = magenta …), so two beams must sometimes meet. Pure integers — no randomness, no floating point.
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];          // 0 up · 1 right · 2 down · 3 left
export const COLORS = { 1: '#ff4a5a', 2: '#4aff7a', 4: '#4a8aff', 3: '#ffe14a', 5: '#ff4aff', 6: '#4affff', 7: '#ffffff' };
// '/' (state 0) and '\' (state 1)
const REFL = [[1, 0, 3, 2], [3, 2, 1, 0]];
export const reflect = (d, s) => REFL[s][d];

/** Parse a level. Rows of 2-char tokens:
 *  .. empty · ## wall · m0/m1 mirror you turn · x0/x1 fixed mirror · s0/s1 splitter you turn · z0/z1 fixed splitter
 *  r/g/b + dir fixed emitter · R/G/B + dir emitter you turn · t + mask target (1 red 2 green 4 blue, sums mix) · k + mask colour gate */
export function parse(L) {
  const h = L.rows.length, w = L.rows[0].length / 2, cells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = L.rows[y][x * 2], b = +L.rows[y][x * 2 + 1];
    let c;
    if (a === '.') c = { k: 'empty' }; else if (a === '#') c = { k: 'wall' };
    else if (a === 'm' || a === 'x') c = { k: 'mirror', rot: a === 'm', s: b, n: 2 };
    else if (a === 's' || a === 'z') c = { k: 'split', rot: a === 's', s: b, n: 2 };
    else if ('rgbRGB'.includes(a)) c = { k: 'emit', rot: a === a.toUpperCase(), s: b, n: 4, c: { r: 1, g: 2, b: 4 }[a.toLowerCase()] };
    else if (a === 't') c = { k: 'target', mask: b }; else if (a === 'k') c = { k: 'gate', mask: b };
    else throw new Error(`bad token ${a}${b} in ${L.id}`);
    cells.push(c);
  }
  return { w, h, cells };
}
export function encode(G) {
  const rows = [];
  for (let y = 0; y < G.h; y++) {
    let r = '';
    for (let x = 0; x < G.w; x++) {
      const c = G.cells[y * G.w + x];
      r += c.k === 'empty' ? '..' : c.k === 'wall' ? '##' : c.k === 'mirror' ? (c.rot ? 'm' : 'x') + c.s : c.k === 'split' ? (c.rot ? 's' : 'z') + c.s
        : c.k === 'emit' ? ({ 1: 'r', 2: 'g', 4: 'b' }[c.c])[c.rot ? 'toUpperCase' : 'toLowerCase']() + c.s : c.k === 'target' ? 't' + c.mask : 'k' + c.mask;
    }
    rows.push(r);
  }
  return rows;
}

/** Follow every beam. Returns line segments (cell units, centres at i + 0.5) and what each target received. */
export function trace(G, states) {
  const { w, h, cells } = G, segs = [], recv = new Map(), seen = new Set(), rays = [];
  const st = (i) => (states ? states[i] ?? cells[i].s : cells[i].s);
  cells.forEach((c, i) => { if (c.k === 'emit') rays.push([i % w, (i / w) | 0, st(i), c.c]); });
  let guard = 0;
  while (rays.length && guard++ < 20000) {
    let [x, y, d, col] = rays.pop();
    for (;;) {
      const nx = x + DX[d], ny = y + DY[d], ax = x + 0.5, ay = y + 0.5;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) { segs.push([ax, ay, ax + DX[d] * 0.5, ay + DY[d] * 0.5, col]); break; }
      const key = ((ny * w + nx) * 4 + d) * 8 + col; if (seen.has(key)) break; seen.add(key);
      const i = ny * w + nx, c = cells[i];
      if (c.k === 'wall' || c.k === 'emit' || (c.k === 'gate' && !(c.mask & col))) { segs.push([ax, ay, ax + DX[d], ay + DY[d], col, 'stop']); break; }   // stops at the edge of that cell
      segs.push([ax, ay, nx + 0.5, ny + 0.5, col]);
      if (c.k === 'target') { recv.set(i, (recv.get(i) || 0) | col); break; }
      if (c.k === 'mirror') d = reflect(d, st(i));
      else if (c.k === 'split') rays.push([nx, ny, reflect(d, st(i)), col]);
      x = nx; y = ny;
    }
  }
  return { segs, recv };
}
export function solvedBy(G, states) {
  const { recv } = trace(G, states);
  return G.cells.every((c, i) => c.k !== 'target' || recv.get(i) === c.mask);
}

// ---- a puzzle being played ----
export function newPuzzle(L) {
  const G = parse(L), states = G.cells.map((c) => c.s);
  return { id: L.id, G, par: L.par, states, taps: [], solved: false, rot: G.cells.map((c, i) => (c.rot ? i : -1)).filter((i) => i >= 0) };
}
/** Turn the piece in cell i (one step; mirrors and splitters flip, emitters turn a quarter clockwise). */
export function tap(P, i) {
  if (P.solved || !Number.isInteger(i) || !P.G.cells[i] || !P.G.cells[i].rot) return false;
  P.states[i] = (P.states[i] + 1) % P.G.cells[i].n; P.taps.push(i); P.solved = solvedBy(P.G, P.states);
  return true;
}
export function grade(moves, par) { return moves <= par ? 'S' : moves <= par + 2 ? 'A' : moves <= par + 5 ? 'B' : 'C'; }
export function score(moves, par) { return Math.max(100, 1000 - Math.max(0, moves - par) * 80); }

/** Fewest taps from the given states to a solution (breadth-first over the turnable pieces). Returns { par, path } or null. */
export function solve(G, states, limit = 400000) {
  const rot = G.cells.map((c, i) => (c.rot ? i : -1)).filter((i) => i >= 0), N = rot.map((i) => G.cells[i].n);
  const enc = (s) => rot.reduce((a, i, k) => a * N[k] + s[i], 0);
  const dec = (v) => { const s = states.slice(); for (let k = rot.length - 1; k >= 0; k--) { s[rot[k]] = v % N[k]; v = Math.floor(v / N[k]); } return s; };
  const start = enc(states), prev = new Map([[start, [-1, -1]]]), q = [start];
  for (let qi = 0; qi < q.length && q.length < limit; qi++) {
    const v = q[qi], s = dec(v);
    if (solvedBy(G, s)) { const path = []; for (let u = v; prev.get(u)[0] !== -1; u = prev.get(u)[0]) path.unshift(prev.get(u)[1]); return { par: path.length, path }; }
    for (const i of rot) { const t = s.slice(); t[i] = (t[i] + 1) % G.cells[i].n; const e = enc(t); if (!prev.has(e)) { prev.set(e, [v, i]); q.push(e); } }
  }
  return null;
}
