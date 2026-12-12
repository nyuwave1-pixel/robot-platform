// ARENA TACTICS — rules (no DOM, no randomness). An original turn-based squad tactics game: three heroes against AI squads on
// 8×8 maps. Damage is fixed (no hit chance), so a mission is (mission id) + the list of commands the player gave, and
// replaying them through apply() rebuilds the fight exactly — that list is the save file AND the BIT PARK proof (verify.js).
// Terrain: '#' wall (blocks moving and sight) · 'c' cover (crates: −2 ranged damage to whoever stands there) · 'h' high
// ground (+1 range and +1 ranged damage for whoever shoots from it) · '.' floor.
export const RULES_VERSION = 1, SIZE = 8, TURN_LIMIT = 14;

export const UNITS = {
  // heroes
  vanguard: { name: '선봉', en: 'Vanguard', hp: 14, move: 3, range: 1, dmg: 5, side: 'p', icon: '🛡️' },
  ranger:   { name: '사수', en: 'Ranger',   hp: 10, move: 3, range: 4, dmg: 4, side: 'p', icon: '🏹' },
  medic:    { name: '의무병', en: 'Medic',  hp: 9,  move: 4, range: 1, dmg: 2, heal: 4, side: 'p', icon: '✚' },
  // AI squads
  grunt:  { name: '돌격병', en: 'Grunt',  hp: 8,  move: 3, range: 1, dmg: 4, side: 'e', icon: '⚔️' },
  archer: { name: '궁수',   en: 'Archer', hp: 7,  move: 2, range: 4, dmg: 3, side: 'e', icon: '🎯' },
  brute:  { name: '거한',   en: 'Brute',  hp: 16, move: 2, range: 1, dmg: 6, side: 'e', icon: '🪨' },
  warden: { name: '감시 기계', en: 'Sentinel', hp: 24, move: 2, range: 2, dmg: 5, side: 'e', icon: '🤖' },
  mender: { name: '수리병', en: 'Mender', hp: 9, move: 3, range: 1, dmg: 2, heal: 3, side: 'e', icon: '🔧' },   // patches up a hurt ally instead of attacking
};
const LETTER = { V: 'vanguard', R: 'ranger', M: 'medic', g: 'grunt', a: 'archer', b: 'brute', W: 'warden', n: 'mender' };

// Missions: 8 rows of 8; unit letters stand on floor. par = turns for the S grade.
export const MISSIONS = [
  { id: 'm1', name: '훈련장', en: 'Training Yard', par: 4, map: [
    '........',
    '..g.....',
    '....c...',
    '........',
    '..#..c..',
    '........',
    '.V.R....',
    '...M....'] },
  { id: 'm2', name: '갈림길', en: 'Crossroads', par: 5, map: [
    '...a....',
    '.c...c..',
    '..g..g..',
    '...##...',
    '........',
    '.c....c.',
    '..VRM...',
    '........'] },
  { id: 'm3', name: '언덕의 궁수들', en: 'Archers in the Hills', par: 6, map: [
    'hah..aha',
    '........',
    '..c..c..',
    '.#....#.',
    '...g....',
    '.c....c.',
    '...VR...',
    '....M...'] },
  { id: 'm4', name: '거한의 다리', en: "Brute's Bridge", par: 6, map: [
    '...b....',
    '.g....g.',
    '##.##.##',
    '........',
    '.c.hh.c.',
    '........',
    '..V.R...',
    '.....M..'] },
  { id: 'm5', name: '포위망', en: 'Encirclement', par: 7, map: [
    'g......g',
    '.a....a.',
    '...cc...',
    '..#..#..',
    '..#..#..',
    '...hh...',
    '..VRM...',
    'g.......'] },
  { id: 'm6', name: '감시 기계', en: 'The Sentinel', par: 8, map: [
    '.a..W...',
    '..c..c..',
    '.g......',
    '..#..#..',
    '........',
    '.c.hh.c.',
    '..V.R...',
    '....M...'] },
  // campaign 2 (appended: BIT PARK stores scores by mission index)
  { id: 'm7', name: '수리 공방', en: 'Repair Shop', par: 6, map: [
    '..n.....',
    '.b...g..',
    '..c..c..',
    '...#....',
    '........',
    '.c....c.',
    '..VRM...',
    '........'] },
  { id: 'm8', name: '좁은 협곡', en: 'Narrow Gorge', par: 7, map: [
    '##.a..##',
    '##....##',
    '#..gn..#',
    '#.#..#.#',
    '#......#',
    '#.c..c.#',
    '#.VRM..#',
    '##....##'] },
  { id: 'm9', name: '두 갈래 공격', en: 'Pincer', par: 7, map: [
    'g......g',
    '.n....a.',
    '..c..c..',
    '...hh...',
    '..#..#..',
    '.c....c.',
    '...VR...',
    '....M...'] },
  { id: 'm10', name: '감시 기계 II', en: 'Sentinel II', par: 9, map: [
    '..aWn...',
    '.c....c.',
    '..g..g..',
    '.##..##.',
    '........',
    '..c..c..',
    '..V.R...',
    '....M...'] },
];

export const tile = (S, x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? '#' : S.map[y][x]);
export const unitAt = (S, x, y) => S.units.find((u) => u.hp > 0 && u.x === x && u.y === y) || null;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const def = (u) => UNITS[u.kind];

export function newGame(missionId = 'm1') {
  const M = MISSIONS.find((m) => m.id === missionId); if (!M) throw new Error('unknown mission ' + missionId);
  const units = [], map = [];
  M.map.forEach((row, y) => {
    let r = '';
    [...row].forEach((ch, x) => { if (LETTER[ch]) { const D = UNITS[LETTER[ch]]; units.push({ id: units.length, kind: LETTER[ch], side: D.side, x, y, hp: D.hp, moved: false, acted: false, guard: false }); r += '.'; } else r += ch; });
    map.push(r);
  });
  return { v: RULES_VERSION, mission: M.id, map, units, turn: 1, actions: [], log: [], result: null };
}

// ------------------------------------------------------------ geometry
/** Squares the unit can walk to this turn (BFS through floor/cover/high, not through walls or other units). */
export function reach(S, u) {
  const out = new Map([[`${u.x},${u.y}`, 0]]), q = [[u.x, u.y]];
  while (q.length) {
    const [x, y] = q.shift(), d = out.get(`${x},${y}`);
    if (d >= def(u).move) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = `${nx},${ny}`;
      if (out.has(k) || tile(S, nx, ny) === '#' || unitAt(S, nx, ny)) continue;
      out.set(k, d + 1); q.push([nx, ny]);
    }
  }
  return [...out.keys()].map((k) => k.split(',').map(Number));
}
/** Walls between two squares block sight (cover and units do not). */
export function sight(S, a, b) {
  const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 2;
  for (let i = 1; i < n; i++) {
    const t = i / n, x = Math.round(a.x + (b.x - a.x) * t), y = Math.round(a.y + (b.y - a.y) * t);
    if ((x !== a.x || y !== a.y) && (x !== b.x || y !== b.y) && tile(S, x, y) === '#') return false;
  }
  return true;
}
export const rangeOf = (S, u, at = u) => def(u).range + (def(u).range > 1 && tile(S, at.x, at.y) === 'h' ? 1 : 0);
/** Damage u would deal to t if u stood at `at`. */
export function damage(S, u, t, at = u) {
  const D = def(u), ranged = D.range > 1 && dist(at, t) > 1;
  let d = D.dmg + (ranged && tile(S, at.x, at.y) === 'h' ? 1 : 0) - (ranged && tile(S, t.x, t.y) === 'c' ? 2 : 0);
  return Math.max(1, d);
}
export const canHit = (S, u, t, at = u) => t.hp > 0 && t.side !== u.side && dist(at, t) <= rangeOf(S, u, at) && sight(S, at, t);

// ------------------------------------------------------------ commands
// { a: 'move', u, x, y } · { a: 'attack', u, t } · { a: 'heal', u, t } · { a: 'wait', u } · { a: 'guard', u } · { a: 'end' }
// guard (경계): instead of attacking now, the hero watches. In the enemy phase the FIRST enemy that finishes its move inside
// the hero's range and sight is hit (normal damage rules) before it can act; a kill cancels that enemy's action. One shot per
// guard, and the stance ends with the enemy phase. Older proofs never contain the token, so they replay exactly as before.
export function canDo(S, c) {
  if (S.result) return 'over';
  if (c.a === 'end') return '';
  const u = S.units[c.u];
  if (!u || u.side !== 'p' || u.hp <= 0) return 'unit';
  if (c.a === 'move') return u.moved || u.acted ? 'moved' : reach(S, u).some(([x, y]) => x === c.x && y === c.y) && (c.x !== u.x || c.y !== u.y) ? '' : 'far';
  if (c.a === 'wait' || c.a === 'guard') return u.acted ? 'acted' : '';
  const t = S.units[c.t]; if (!t || t.hp <= 0) return 'target';
  if (u.acted) return 'acted';
  if (c.a === 'attack') return canHit(S, u, t) ? '' : 'range';
  if (c.a === 'heal') return def(u).heal && t.side === 'p' && t !== u && dist(u, t) <= 1 && t.hp < def(t).hp ? '' : 'heal';
  return 'unknown';
}
export function apply(S, c) {
  const why = canDo(S, c); if (why) throw new Error(`illegal ${c.a}: ${why}`);
  S.actions.push(encode(c));
  const u = S.units[c.u];
  if (c.a === 'move') { u.x = c.x; u.y = c.y; u.moved = true; }
  else if (c.a === 'wait') { u.moved = true; u.acted = true; }
  else if (c.a === 'guard') { u.moved = true; u.acted = true; u.guard = true; }
  else if (c.a === 'attack') { hit(S, u, S.units[c.t]); u.moved = true; u.acted = true; }
  else if (c.a === 'heal') { const t = S.units[c.t]; const n = Math.min(def(u).heal, def(t).hp - t.hp); t.hp += n; u.moved = true; u.acted = true; note(S, `${def(u).name} → ${def(t).name} +${n}`); }
  else if (c.a === 'end') { enemyPhase(S); }
  check(S);
  return S;
}
function hit(S, u, t) { const d = damage(S, u, t); t.hp = Math.max(0, t.hp - d); note(S, `${def(u).name} → ${def(t).name} −${d}${t.hp ? '' : ' (쓰러짐)'}`); }
function note(S, msg) { S.log.push({ turn: S.turn, msg }); if (S.log.length > 40) S.log.shift(); }
const alive = (S, side) => S.units.filter((u) => u.side === side && u.hp > 0);
function check(S) {
  if (S.result) return;
  const won = !alive(S, 'e').length, lost = !alive(S, 'p').length || S.turn > TURN_LIMIT;
  if (won || lost) S.result = { won, turns: S.turn, alive: alive(S, 'p').length, hpLeft: alive(S, 'p').reduce((n, u) => n + u.hp, 0), score: score(S, won) };
}
export function score(S, won = !alive(S, 'e').length) {
  return won ? 1000 + 150 * alive(S, 'p').length + 10 * alive(S, 'p').reduce((n, u) => n + u.hp, 0) - 40 * S.turn : 50 * S.units.filter((u) => u.side === 'e' && u.hp <= 0).length;
}
export function grade(S) {
  const r = S.result; if (!r) return null; if (!r.won) return 'D';
  const par = MISSIONS.find((m) => m.id === S.mission).par;
  return r.alive === 3 && r.turns <= par ? 'S' : r.alive === 3 ? 'A' : r.alive === 2 ? 'B' : 'C';
}

// ------------------------------------------------------------ AI (enemies; the same planner drives the test bot for heroes)
/** Best plan for one unit: [x, y, target|null] — a square it can reach and (if possible) whom to hit from there. */
export function plan(S, u) {
  const foes = S.units.filter((t) => t.hp > 0 && t.side !== u.side);
  if (!foes.length) return [u.x, u.y, null];
  let best = null;
  for (const [x, y] of reach(S, u)) {
    const at = { x, y };
    for (const t of foes) if (canHit(S, u, t, at)) {
      const d = damage(S, u, t, at), kill = d >= t.hp ? 1 : 0;
      // prefer kills, then damage, then low-hp targets, then staying put, then lower unit id (stable)
      const v = kill * 1000 + d * 20 - t.hp - (x !== u.x || y !== u.y ? 1 : 0) * 0.5 - t.id * 0.001 + (tile(S, x, y) === 'c' ? 0.3 : 0);
      if (!best || v > best.v) best = { v, x, y, t };
    }
  }
  if (best) return [best.x, best.y, best.t];
  // nobody in reach: walk toward the nearest foe (by path length), stay on cover when tied
  const far = (x, y) => Math.min(...foes.map((t) => Math.abs(t.x - x) + Math.abs(t.y - y)));
  let m = null;
  for (const [x, y] of reach(S, u)) { const v = -far(x, y) + (tile(S, x, y) === 'c' ? 0.3 : 0) - (y * SIZE + x) * 0.0001; if (!m || v > m.v) m = { v, x, y }; }
  return [m.x, m.y, null];
}
/** Mender: the most hurt ally (by missing hp, then id) it can stand next to this turn → [x, y, ally], or null. */
function mendPlan(S, u) {
  const hurt = S.units.filter((t) => t.side === u.side && t.hp > 0 && t !== u && t.hp < def(t).hp).sort((a, b) => (def(b).hp - b.hp) - (def(a).hp - a.hp) || a.id - b.id);
  for (const t of hurt) {
    const spot = reach(S, u).filter(([x, y]) => Math.abs(x - t.x) + Math.abs(y - t.y) === 1).sort((p, q) => (Math.abs(p[0] - u.x) + Math.abs(p[1] - u.y)) - (Math.abs(q[0] - u.x) + Math.abs(q[1] - u.y)) || p[1] - q[1] || p[0] - q[0])[0];
    if (spot) return [spot[0], spot[1], t];
  }
  return null;
}
/** Guard reaction: the first guarding hero (by id) that can hit enemy `u` where it now stands shoots once → { by, dmg } or null. */
function reaction(S, u) {
  const g = S.units.find((h) => h.side === 'p' && h.hp > 0 && h.guard && canHit(S, h, u));
  if (!g) return null;
  const dmg = damage(S, g, u); g.guard = false; u.hp = Math.max(0, u.hp - dmg);
  note(S, `${def(g).name} 👁 → ${def(u).name} −${dmg}${u.hp ? '' : ' (쓰러짐)'}`);
  return { by: g.id, dmg };
}
/** Squares ("x,y") that at least one living unit of `side` could attack on its next turn (move + range + sight). Screen aid. */
export function dangerZone(S, side = 'e') {
  const out = new Set();
  for (const u of S.units) if (u.side === side && u.hp > 0) for (const [x, y] of reach(S, u)) {
    const at = { x, y }, r = rangeOf(S, u, at);
    for (let ty = Math.max(0, y - r); ty <= Math.min(SIZE - 1, y + r); ty++) for (let tx = Math.max(0, x - r); tx <= Math.min(SIZE - 1, x + r); tx++) {
      const t = { x: tx, y: ty }, k = `${tx},${ty}`;
      if (!out.has(k) && (tx !== x || ty !== y) && dist(at, t) <= r && tile(S, tx, ty) !== '#' && sight(S, at, t)) out.add(k);
    }
  }
  return out;
}
function enemyPhase(S) {
  S.events = [];   // what each enemy did, for the screen to replay step by step (not part of the proof)
  for (const u of S.units) if (u.side === 'e' && u.hp > 0 && alive(S, 'p').length) {
    const from = [u.x, u.y], fix = def(u).heal ? mendPlan(S, u) : null;
    if (fix) {   // enemy mender: walk next to the most hurt ally and patch it up
      const [x, y, t] = fix; u.x = x; u.y = y;
      const ow = reaction(S, u);
      if (ow && u.hp <= 0) { S.events.push({ u: u.id, from, to: [x, y], ow }); continue; }
      const n = Math.min(def(u).heal, def(t).hp - t.hp); t.hp += n; note(S, `${def(u).name} → ${def(t).name} +${n}`);
      S.events.push({ u: u.id, from, to: [x, y], healed: t.id, n, ...(ow ? { ow } : {}) }); continue;
    }
    const [x, y, t] = plan(S, u);
    u.x = x; u.y = y;
    const ev = { u: u.id, from, to: [x, y] }, ow = reaction(S, u);
    if (ow) ev.ow = ow;
    if (u.hp > 0 && t && canHit(S, u, t)) { ev.t = t.id; ev.dmg = damage(S, u, t); hit(S, u, t); }
    S.events.push(ev);
  }
  S.turn++;
  for (const u of S.units) { u.moved = false; u.acted = false; u.guard = false; }
}

// ------------------------------------------------------------ tokens: m0.34 (move unit 0 to x3 y4) · a0.5 · h2.0 · w1 · g1 (guard) · e
export function encode(c) {
  if (c.a === 'end') return 'e';
  if (c.a === 'move') return `m${c.u}.${c.x}${c.y}`;
  if (c.a === 'wait') return `w${c.u}`;
  if (c.a === 'guard') return `g${c.u}`;
  return `${c.a === 'attack' ? 'a' : 'h'}${c.u}.${c.t}`;
}
export function decode(tok) {
  let m;
  if (tok === 'e') return { a: 'end' };
  if ((m = /^m(\d{1,2})\.([0-7])([0-7])$/.exec(tok))) return { a: 'move', u: +m[1], x: +m[2], y: +m[3] };
  if ((m = /^w(\d{1,2})$/.exec(tok))) return { a: 'wait', u: +m[1] };
  if ((m = /^g(\d{1,2})$/.exec(tok))) return { a: 'guard', u: +m[1] };
  if ((m = /^([ah])(\d{1,2})\.(\d{1,2})$/.exec(tok))) return { a: m[1] === 'a' ? 'attack' : 'heal', u: +m[2], t: +m[3] };
  return null;
}
