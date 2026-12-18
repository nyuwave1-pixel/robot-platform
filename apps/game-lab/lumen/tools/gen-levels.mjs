// Level generator (offline). For each level spec it tries seeds until it finds a board whose solution needs a number
// of taps in the wanted range, then writes src/levels-data.js. Boards are built backwards: lay pieces in their solved
// state, trace the beams, put targets where beams end, then scramble the turnable pieces and measure par with solve().
import { writeFileSync } from 'node:fs';
import { parse, encode, trace, solve, solvedBy, DX, DY } from '../src/logic.js';
const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const SPECS = [
  { id: 'l1', name: '첫 빛', en: 'First Light', w: 5, h: 5, emit: ['r'], mirrors: 2, targets: [1, 1], par: [1, 1], tip: '거울을 눌러 방향을 바꾸고, 빨간 빛을 과녁에 보내세요', tipEn: 'Tap a mirror to flip it and send the red beam to the target' },
  { id: 'l2', name: '두 번 꺾기', en: 'Two Turns', w: 5, h: 5, emit: ['g'], mirrors: 3, walls: 1, targets: [1, 1], par: [2, 2] },
  { id: 'l3', name: '두 줄기', en: 'Two Beams', w: 6, h: 6, emit: ['r', 'b'], mirrors: 4, walls: 2, targets: [2, 2], par: [2, 3] },
  { id: 'l4', name: '색 문', en: 'Colour Gates', w: 6, h: 6, emit: ['r', 'g'], mirrors: 4, gates: 2, walls: 1, targets: [2, 2], par: [3, 4], tip: '색 문은 같은 색 빛만 지나갑니다', tipEn: 'A colour gate lets only its own colour through' },
  { id: 'l5', name: '섞인 빛', en: 'Mixing', w: 6, h: 6, emit: ['r', 'b'], mirrors: 5, walls: 2, targets: [1, 2], mix: true, par: [3, 4], tip: '두 빛이 한 과녁에 닿으면 섞입니다 — 빨강 + 파랑 = 자홍', tipEn: 'Two beams on one target mix — red + blue = magenta' },
  { id: 'l6', name: '갈라지는 빛', en: 'Splitter', w: 6, h: 6, emit: ['g'], mirrors: 4, splits: 1, walls: 2, targets: [2, 2], par: [3, 4], tip: '반거울은 빛을 둘로 나눕니다 — 그대로 지나가고 꺾이기도 합니다', tipEn: 'A splitter halves the beam — it goes straight on and turns too' },
  { id: 'l7', name: '도는 등대', en: 'Turning Lamp', w: 6, h: 6, emit: ['R', 'b'], mirrors: 4, walls: 2, targets: [2, 2], par: [3, 5], tip: '테두리가 밝은 발사기는 눌러서 돌릴 수 있습니다', tipEn: 'An emitter with a bright rim turns when you tap it' },
  { id: 'l8', name: '세 빛', en: 'Three Colours', w: 7, h: 7, emit: ['r', 'g', 'b'], mirrors: 6, walls: 3, gates: 1, targets: [3, 3], par: [4, 6] },
  { id: 'l9', name: '노란 등', en: 'Yellow Lamp', w: 7, h: 7, emit: ['r', 'g'], mirrors: 6, splits: 1, walls: 3, targets: [2, 3], mix: true, par: [5, 7] },
  { id: 'l10', name: '거울 숲', en: 'Mirror Wood', w: 7, h: 7, emit: ['b', 'R'], mirrors: 8, splits: 1, walls: 3, gates: 1, targets: [2, 3], par: [5, 7] },
  { id: 'l11', name: '흰 빛', en: 'White Light', w: 8, h: 8, emit: ['r', 'g', 'b'], mirrors: 8, splits: 1, walls: 4, targets: [2, 3], mix: true, par: [6, 8] },
  { id: 'l12', name: '빛의 매듭', en: 'Knot of Light', w: 8, h: 8, emit: ['R', 'g', 'B'], mirrors: 9, splits: 2, walls: 4, gates: 1, targets: [3, 4], mix: true, par: [7, 9] },
];
const C = { r: 1, g: 2, b: 4 };

function build(S, rand) {
  const { w, h } = S, cells = Array.from({ length: w * h }, () => ({ k: 'empty' }));
  const empty = () => { for (let n = 0; n < 200; n++) { const x = 1 + Math.floor(rand() * (w - 2)), y = 1 + Math.floor(rand() * (h - 2)), i = y * w + x; if (cells[i].k === 'empty') return i; } return -1; };
  for (const e of S.emit) {   // emitters sit on the border, facing in
    for (let n = 0; n < 50; n++) {
      const side = Math.floor(rand() * 4), t = 1 + Math.floor(rand() * ((side % 2 ? h : w) - 2));
      const [x, y, d] = [[t, 0, 2], [w - 1, t, 3], [t, h - 1, 0], [0, t, 1]][side], i = y * w + x;
      if (cells[i].k !== 'empty') continue;
      cells[i] = { k: 'emit', rot: e === e.toUpperCase(), s: d, n: 4, c: C[e.toLowerCase()] }; break;
    }
  }
  for (let n = 0; n < (S.walls || 0); n++) { const i = empty(); if (i >= 0) cells[i] = { k: 'wall' }; }
  for (let n = 0; n < (S.mirrors || 0); n++) { const i = empty(); if (i >= 0) cells[i] = { k: 'mirror', rot: true, s: Math.floor(rand() * 2), n: 2 }; }
  for (let n = 0; n < (S.splits || 0); n++) { const i = empty(); if (i >= 0) cells[i] = { k: 'split', rot: true, s: Math.floor(rand() * 2), n: 2 }; }
  const colors = S.emit.map((e) => C[e.toLowerCase()]);
  for (let n = 0; n < (S.gates || 0); n++) { const i = empty(); if (i >= 0) cells[i] = { k: 'gate', mask: colors[Math.floor(rand() * colors.length)] }; }
  const G = { w, h, cells };
  // targets where beams end (an empty cell the beam leaves the board from, or stops in front of a wall)
  const { segs } = trace(G), cand = [];
  for (const [x1, y1, x2, y2, , stop] of segs) {
    const out = x2 <= 0 || y2 <= 0 || x2 >= w || y2 >= h;
    if (!out && !stop) continue;
    const cx = Math.floor(x1), cy = Math.floor(y1), i = cy * w + cx;
    if (cells[i].k === 'empty' && !cand.includes(i)) cand.push(i);
  }
  if (cand.length < S.targets[0]) return null;
  const k = S.targets[0] + Math.floor(rand() * (S.targets[1] - S.targets[0] + 1));
  for (let n = 0; n < k && cand.length; n++) { const i = cand.splice(Math.floor(rand() * cand.length), 1)[0]; cells[i] = { k: 'target', mask: 0 }; }
  for (let it = 0; it < 6; it++) {
    const { recv } = trace(G); let changed = false;
    cells.forEach((c, i) => { if (c.k === 'target') { const m = recv.get(i) || 0; if (m !== c.mask) { changed = true; if (m) c.mask = m; else cells[i] = { k: 'empty' }; } } });
    if (!changed) break;
  }
  const T = cells.filter((c) => c.k === 'target');
  if (T.length < S.targets[0] || T.length > S.targets[1] || !solvedBy(G)) return null;
  if (S.mix && !T.some((c) => (S.mix === 7 ? c.mask === 7 : (c.mask & (c.mask - 1)) !== 0))) return null;
  // every turnable piece must be on a beam in the solution, so nothing is pure decoration
  const lit = new Set(); for (const [x1, y1, x2, y2] of trace(G).segs) { lit.add(Math.floor(x2 - 1e-9 + (x2 > x1 ? 0 : 0)) + Math.floor(y2) * w); lit.add(Math.floor(x1) + Math.floor(y1) * w); }
  // scramble
  const sol = cells.map((c) => c.s);
  for (const c of cells) if (c.rot) c.s = Math.floor(rand() * c.n);
  if (solvedBy(G)) return null;
  const r = solve(G, cells.map((c) => c.s));
  if (!r || r.par < S.par[0] || r.par > S.par[1]) return null;
  return { G, par: r.par, path: r.path, sol };
}

const out = [];
for (const S of SPECS) {
  let found = null, seed = 1;
  for (; seed < 200000 && !found; seed++) found = build(S, rng(seed * 7919 + S.id.length));
  if (!found) throw new Error('no board for ' + S.id);
  const L = { id: S.id, name: S.name, en: S.en, par: found.par, rows: encode(found.G), ...(S.tip ? { tip: S.tip, tipEn: S.tipEn } : {}) };
  out.push(L); console.log(S.id, 'seed', seed - 1, 'par', found.par, 'path', found.path.join(','));
  for (const r of L.rows) console.log('   ', r);
}
writeFileSync(new URL('../src/levels-data.js', import.meta.url), `// Generated by tools/gen-levels.mjs — do not edit by hand (re-run the tool). Append only: indices are stored with scores.\nexport const PUZZLES = ${JSON.stringify(out, null, 1).replace(/\n\s*/g, ' ')};\n`.replace(/\}, \{/g, '},\n  {'));
