// GEARHOP stages. Each map is built from a few drawing commands into ASCII rows (parsed by logic.js):
//   '#' block · 'B' crumbling block · '-' girder (stand on it, jump up through it, ↓ drops through) · '^' spikes
//   'S' start · 'G' exit door · 'c' cog (3 per stage) · 'C' checkpoint lamp · '*' spring · 'e' walker bot
//   'h' / 'v' saw moving left-right / up-down between blocks · 'm' moving girder (3 tiles, rides left-right between blocks)
// Rows count from the top. Append stages only — BIT PARK stores scores by stage index.
function build(w, h, ops) {
  const g = Array.from({ length: h }, () => Array(w).fill('.'));
  const put = (x, y, c) => { if (x >= 0 && x < w && y >= 0 && y < h) g[y][x] = c; };
  for (const [op, ...a] of ops) {
    if (op === 'ground') { const [x0, x1, top] = a; for (let x = x0; x <= x1; x++) for (let y = top; y < h; y++) put(x, y, '#'); }
    else if (op === 'fill') { const [x0, y0, x1, y1, c = '#'] = a; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, c); }
    else if (op === 'row') { const [x0, x1, y, c] = a; for (let x = x0; x <= x1; x++) put(x, y, c); }
    else if (op === 'at') { const [x, y, c] = a; put(x, y, c); }
    else throw new Error('map op ' + op);
  }
  return g.map((r) => r.join(''));
}

export const LEVEL_DATA = [
  { id: 'g1', name: '태엽 감기', en: 'Wind-Up', par: 21, theme: 0, rows: build(92, 14, [
    ['ground', 0, 20, 11], ['fill', 12, 10, 14, 10], ['at', 2, 10, 'S'],
    ['at', 22, 7, 'c'],
    ['ground', 24, 40, 11], ['ground', 30, 40, 9], ['row', 35, 40, 6, '-'], ['at', 38, 4, 'c'],
    ['ground', 41, 55, 11], ['row', 46, 47, 10, '^'], ['at', 51, 10, 'C'],
    ['ground', 60, 91, 11], ['ground', 66, 67, 10], ['ground', 68, 69, 9], ['ground', 70, 79, 8], ['at', 76, 5, 'c'],
    ['at', 87, 10, 'G'],
  ]) },
  { id: 'g2', name: '용수철 정원', en: 'Spring Garden', par: 20, theme: 0, rows: build(92, 14, [
    ['ground', 0, 15, 11], ['at', 2, 10, 'S'],
    ['ground', 16, 21, 12], ['row', 16, 21, 11, '^'], ['row', 18, 19, 8, '-'],
    ['ground', 22, 29, 11], ['at', 27, 10, '*'], ['ground', 30, 40, 5], ['at', 35, 4, 'c'],
    ['ground', 41, 60, 11], ['row', 45, 46, 10, '^'], ['row', 52, 53, 10, '^'], ['at', 49, 7, 'c'], ['at', 57, 10, 'C'],
    ['ground', 61, 63, 11], ['at', 62, 10, '*'], ['at', 66, 3, 'c'],
    ['ground', 69, 91, 7], ['at', 86, 6, 'G'],
  ]) },
  { id: 'g3', name: '순찰 마당', en: 'Patrol Yard', par: 22, theme: 1, rows: build(96, 14, [
    ['ground', 0, 45, 11], ['at', 2, 10, 'S'], ['at', 13, 10, 'e'], ['at', 21, 10, 'e'],
    ['ground', 26, 28, 9], ['at', 38, 10, 'e'], ['row', 32, 36, 7, '-'], ['at', 34, 5, 'c'],
    ['ground', 49, 70, 11], ['at', 50, 10, 'C'], ['at', 56, 10, 'e'], ['at', 63, 10, 'e'], ['row', 67, 68, 10, '^'], ['at', 59, 6, 'c'],
    ['ground', 71, 80, 8], ['at', 76, 7, 'e'],
    ['ground', 81, 95, 11], ['at', 88, 7, 'c'], ['at', 92, 10, 'G'],
  ]) },
  { id: 'g4', name: '굴뚝', en: 'The Chimney', par: 18, theme: 1, rows: build(20, 30, [
    ['fill', 0, 0, 1, 29], ['fill', 18, 0, 19, 29], ['fill', 0, 28, 19, 29],
    ['at', 3, 27, 'S'], ['at', 9, 27, '*'], ['row', 14, 15, 27, '^'], ['at', 16, 27, 'c'],
    ['fill', 2, 6, 7, 22], ['fill', 11, 6, 17, 22],
    ['at', 9, 14, 'c'],
    ['fill', 2, 0, 17, 0], ['at', 3, 5, 'c'], ['at', 13, 5, 'C'], ['at', 16, 5, 'G'],
  ]) },
  { id: 'g5', name: '무너지는 다리', en: 'Crumbling Bridge', par: 21, theme: 2, rows: build(92, 14, [
    ['ground', 0, 12, 11], ['at', 2, 10, 'S'],
    ['row', 13, 30, 11, 'B'], ['at', 21, 8, 'c'],
    ['ground', 31, 40, 11], ['at', 35, 10, 'C'],
    ['row', 44, 45, 9, 'B'], ['row', 48, 49, 7, 'B'], ['row', 52, 53, 9, 'B'], ['row', 56, 57, 7, 'B'], ['at', 50, 4, 'c'],
    ['ground', 61, 91, 11], ['row', 70, 72, 10, '^'], ['row', 69, 73, 7, '-'], ['at', 80, 8, 'c'], ['at', 87, 10, 'G'],
  ]) },
  { id: 'g6', name: '톱니 제재소', en: 'Sawmill', par: 20, theme: 2, rows: build(92, 14, [
    ['ground', 0, 91, 11], ['at', 2, 10, 'S'],
    ['fill', 10, 9, 10, 10], ['fill', 22, 9, 22, 10], ['at', 15, 10, 'h'],
    ['fill', 28, 1, 33, 1], ['at', 30, 4, 'v'], ['at', 31, 9, 'c'],
    ['at', 40, 10, 'C'], ['ground', 41, 42, 8], ['row', 43, 47, 5, '-'], ['at', 45, 3, 'c'],
    ['fill', 48, 1, 60, 1], ['at', 51, 3, 'v'], ['at', 57, 7, 'v'],
    ['fill', 64, 9, 64, 10], ['fill', 78, 9, 78, 10], ['at', 70, 10, 'h'], ['at', 72, 6, 'c'],
    ['at', 86, 10, 'G'],
  ]) },
  { id: 'g7', name: '움직이는 대들보', en: 'Moving Girders', par: 38, theme: 3, rows: build(92, 14, [
    ['ground', 0, 10, 9], ['at', 2, 8, 'S'],
    ['at', 11, 9, 'm'], ['at', 20, 6, 'c'],
    ['ground', 30, 31, 7], ['at', 30, 6, 'C'],
    ['at', 32, 7, 'm'], ['at', 41, 4, 'c'],
    ['ground', 50, 91, 7], ['at', 60, 6, 'e'], ['row', 70, 71, 6, '^'], ['at', 64, 3, 'c'], ['at', 86, 6, 'G'],
  ]) },
  { id: 'g8', name: '시계판', en: 'Clock Face', par: 35, theme: 3, rows: build(112, 14, [
    ['ground', 0, 14, 11], ['at', 2, 10, 'S'], ['at', 10, 10, 'e'],
    ['row', 15, 24, 11, 'B'],
    ['ground', 25, 32, 11], ['at', 30, 10, '*'], ['ground', 33, 45, 4], ['at', 40, 3, 'c'], ['at', 42, 3, 'C'],
    ['at', 46, 6, 'm'], ['ground', 60, 61, 6],
    ['ground', 62, 80, 11], ['at', 68, 5, 'v'], ['fill', 66, 1, 70, 1], ['at', 64, 8, 'c'], ['at', 74, 10, 'h'],
    ['row', 77, 79, 8, '-'], ['ground', 81, 95, 5], ['at', 90, 2, 'c'],
    ['ground', 96, 111, 11], ['row', 99, 100, 10, '^'], ['at', 106, 10, 'G'],
  ]) },
];
