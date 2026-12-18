// GEARHOP — rules of an original 2D action platformer: a wind-up robot climbs a clock tower.
// Pure and deterministic: positions and speeds are integers in "sub-pixels" (1 px = 16 sub), so the same level and the same
// per-tick input list give the same run in every JS engine (only integer + − ×, comparisons and Math.floor are used).
// Input per tick is a 4-bit code: 1 left · 2 right · 4 jump (held) · 8 down (drop through girders).
// Nothing here touches the DOM, time or randomness; the browser (main.js), the tests and the verifier (verify.js) all use it.
import { LEVEL_DATA } from './maps.js';

export const TICK = 1 / 60, FPS = 60;
export const SUB = 16, TPX = 16, TS = TPX * SUB;            // tile = 16 px = 256 sub
export const PW = 10 * SUB, PH = 14 * SUB;                 // player box
export const PHYS = {
  accel: 10, airAccel: 7, friction: 14, airDrag: 2, maxRun: 40,
  gravity: 8, maxFall: 112, jump: 122, jumpCut: 40, coyote: 6, buffer: 7,
  wallSlide: 28, wallJumpX: 52, wallJumpY: 112, wallLock: 9,
  spring: 184, stomp: 96, stompHeld: 126, dropTicks: 10,
};
export const MAX_TICKS = FPS * 60 * 8;                      // 8 minutes: the run ends as a loss after that
const RESPAWN = 36, CRUMBLE_DELAY = 22, CRUMBLE_BACK = 160;
const WALKER = { w: 12 * SUB, h: 10 * SUB, speed: 10 }, SAW = { r: 6 * SUB, speed: 20 }, PLAT = { w: 3 * TS, h: 6 * SUB, speed: 12 };
const COG = 6 * SUB;                                        // half size of a cog pickup

export const L_LEFT = 1, L_RIGHT = 2, L_JUMP = 4, L_DOWN = 8;

/** Parse one level's ASCII rows into tiles + entities (entity characters become empty tiles). */
export function parseLevel(def) {
  const w = Math.max(...def.rows.map((r) => r.length)), h = def.rows.length;
  const grid = def.rows.map((r) => r.padEnd(w, ' ').split(''));
  const ents = { spawn: null, goal: null, cogs: [], cps: [], springs: [], walkers: [], saws: [], plats: [] };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = grid[y][x];
    if (c === 'S') ents.spawn = [x, y];
    else if (c === 'G') ents.goal = [x, y];
    else if (c === 'c') ents.cogs.push([x, y]);
    else if (c === 'C') ents.cps.push([x, y]);
    else if (c === '*') ents.springs.push([x, y]);
    else if (c === 'e') ents.walkers.push([x, y]);
    else if (c === 'h' || c === 'v') ents.saws.push([x, y, c]);
    else if (c === 'm') ents.plats.push([x, y]);
    else continue;
    grid[y][x] = ' ';
  }
  if (!ents.spawn || !ents.goal) throw new Error(`level ${def.id}: needs S and G`);
  return { ...def, w, h, grid, ents };
}

export const LEVELS = LEVEL_DATA.map(parseLevel);
export const levelById = (id) => LEVELS.find((L) => L.id === id);

export function newGame(levelId) {
  const L = typeof levelId === 'object' ? levelId : levelById(levelId);
  if (!L) throw new Error('unknown level ' + levelId);
  const [sx, sy] = L.ents.spawn;
  const spawn = { x: sx * TS + (TS - PW) / 2, y: (sy + 1) * TS - PH };
  return {
    L, tick: 0, prevJump: false, deaths: 0, result: null, events: [],
    p: { x: spawn.x, y: spawn.y, vx: 0, vy: 0, ground: true, coy: 0, buf: 0, lock: 0, drop: 0, face: 1, dead: 0, sprung: false, on: -1, wall: 0, slide: false },
    cp: { ...spawn, i: -1 },
    cogs: L.ents.cogs.map(() => false),
    crumble: {},                                            // "x,y" → { t: ticks until it falls (>0) or until it returns (<0) }
    walkers: L.ents.walkers.map(([x, y]) => ({ x: x * TS + (TS - WALKER.w) / 2, y: (y + 1) * TS - WALKER.h, vx: -WALKER.speed, alive: true })),
    saws: L.ents.saws.map(([x, y, c]) => ({ x: x * TS + TS / 2, y: y * TS + TS / 2, vx: c === 'h' ? SAW.speed : 0, vy: c === 'v' ? SAW.speed : 0 })),
    plats: L.ents.plats.map(([x, y]) => ({ x: x * TS, y: y * TS, vx: PLAT.speed, dx: 0 })),
  };
}

// ------------------------------------------------------------------ tiles
const tileAt = (S, tx, ty) => (ty < 0 || ty >= S.L.h ? ' ' : tx < 0 || tx >= S.L.w ? '#' : S.L.grid[ty][tx]);
function solidTile(S, tx, ty) {
  const c = tileAt(S, tx, ty);
  if (c === '#') return true;
  if (c === 'B') { const k = S.crumble[tx + ',' + ty]; return !(k && k.t < 0); }
  return false;
}
const fl = (v) => Math.floor(v / TS);
/** Does the box overlap a solid tile? */
function hitsSolid(S, x, y, w, h) {
  for (let ty = fl(y); ty <= fl(y + h - 1); ty++) for (let tx = fl(x); tx <= fl(x + w - 1); tx++) if (solidTile(S, tx, ty)) return true;
  return false;
}
const overlap = (ax, ay, aw, ah, bx, by, bw, bh) => ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

// ------------------------------------------------------------------ input codes
export const codeOf = ({ left = false, right = false, jump = false, down = false } = {}) => (left ? 1 : 0) | (right ? 2 : 0) | (jump ? 4 : 0) | (down ? 8 : 0);
/** Run-length text: "<hex code><count>,…" (e.g. "0x12,2x40" → written "012,240"). */
export function encodeInputs(codes) {
  const out = []; let i = 0;
  while (i < codes.length) { let j = i; while (j < codes.length && codes[j] === codes[i] && j - i < 99999) j++; out.push((codes[i] & 15).toString(16) + (j - i)); i = j; }
  return out.join(',');
}
export function decodeInputs(text, max = MAX_TICKS) {
  if (typeof text !== 'string') throw new Error('bad proof');
  if (!text) return [];
  const codes = [];
  for (const tok of text.split(',')) {
    if (!/^[0-9a-f][1-9]\d{0,4}$/.test(tok)) throw new Error('bad token ' + tok);
    const c = parseInt(tok[0], 16), n = +tok.slice(1);
    if (codes.length + n > max) throw new Error('too long');
    for (let k = 0; k < n; k++) codes.push(c);
  }
  return codes;
}

// ------------------------------------------------------------------ world (moves before the player each tick)
function moveWorld(S) {
  for (const k in S.crumble) {                              // crumbling blocks: count down to falling, then back
    const c = S.crumble[k];
    if (c.t > 0) { if (--c.t === 0) { c.t = -CRUMBLE_BACK; const [x, y] = k.split(',').map(Number); S.events.push({ t: 'crumble', x: x * TS + TS / 2, y: y * TS + TS / 2 }); } }
    else if (++c.t === 0) {
      const [x, y] = k.split(',').map(Number);
      if (overlap(S.p.x, S.p.y, PW, PH, x * TS, y * TS, TS, TS)) c.t = -1; else delete S.crumble[k];
    }
  }
  for (const m of S.plats) {                                // moving girders: ride left/right, turn at walls
    const nx = m.x + m.vx;
    if (hitsSolid(S, nx, m.y, PLAT.w, PLAT.h)) m.vx = -m.vx, m.dx = 0; else { m.dx = m.vx; m.x = nx; }
  }
  for (const w of S.walkers) {                              // walkers: turn at walls and edges
    if (!w.alive) continue;
    const nx = w.x + w.vx, front = w.vx < 0 ? nx : nx + WALKER.w - 1, below = w.y + WALKER.h;
    const ground = solidTile(S, fl(front), fl(below)) || tileAt(S, fl(front), fl(below)) === '-';
    if (hitsSolid(S, nx, w.y, WALKER.w, WALKER.h) || !ground) w.vx = -w.vx; else w.x = nx;
  }
  for (const s of S.saws) {                                 // saws: bounce between solid tiles
    const nx = s.x + s.vx, ny = s.y + s.vy;
    if (hitsSolid(S, nx - SAW.r, ny - SAW.r, SAW.r * 2, SAW.r * 2) || ny - SAW.r < 0) { s.vx = -s.vx; s.vy = -s.vy; } else { s.x = nx; s.y = ny; }
  }
}

// ------------------------------------------------------------------ player
const approach = (v, to, a) => (v < to ? Math.min(to, v + a) : Math.max(to, v - a));

function die(S) {
  const p = S.p; if (p.dead) return;
  p.dead = RESPAWN; S.deaths++; S.events.push({ t: 'die', x: p.x + PW / 2, y: p.y + PH / 2 });
}
function respawn(S) {
  const p = S.p;
  Object.assign(p, { x: S.cp.x, y: S.cp.y, vx: 0, vy: 0, ground: true, coy: 0, buf: 0, lock: 0, drop: 0, sprung: false, on: -1, wall: 0, slide: false });
  S.events.push({ t: 'respawn', x: p.x + PW / 2, y: p.y + PH / 2 });
}

function moveX(S, dx) {
  const p = S.p; if (!dx) return;
  const nx = p.x + dx;
  if (!hitsSolid(S, nx, p.y, PW, PH)) { p.x = nx; return; }
  p.x = dx > 0 ? fl(nx + PW - 1) * TS - PW : (fl(nx) + 1) * TS;
  p.vx = 0;
}
/** Vertical move. Girders ('-') and moving platforms only stop a fall that starts above their top. */
function moveY(S, dy) {
  const p = S.p, bottom0 = p.y + PH;
  let ny = p.y + dy; p.ground = false; p.on = -1;
  if (hitsSolid(S, p.x, ny, PW, PH)) {
    if (dy > 0) { ny = fl(ny + PH - 1) * TS - PH; p.ground = true; } else ny = (fl(ny) + 1) * TS;
    p.vy = 0; p.y = ny; return;
  }
  if (dy >= 0 && !p.drop) {
    const bottom1 = ny + PH;
    for (let tx = fl(p.x); tx <= fl(p.x + PW - 1); tx++) {           // girders
      const ty = fl(bottom1 - 1), top = ty * TS;
      if (tileAt(S, tx, ty) === '-' && bottom0 <= top && bottom1 > top) { ny = top - PH; p.vy = 0; p.ground = true; break; }
    }
    for (let i = 0; i < S.plats.length; i++) {                         // moving girders
      const m = S.plats[i];
      if (p.x + PW > m.x && p.x < m.x + PLAT.w && bottom0 <= m.y && ny + PH >= m.y) { ny = m.y - PH; p.vy = 0; p.ground = true; p.on = i; break; }
    }
  }
  p.y = ny;
}

function playerStep(S, code) {
  const p = S.p, P = PHYS;
  const left = (code & 1) !== 0, right = (code & 2) !== 0, jump = (code & 4) !== 0, down = (code & 8) !== 0;
  const press = jump && !S.prevJump; S.prevJump = jump;
  if (p.on >= 0) moveX(S, S.plats[p.on].dx);                // ride the platform first

  let dir = (right ? 1 : 0) - (left ? 1 : 0);
  if (p.lock > 0) { p.lock--; dir = 0; }
  if (dir) p.face = dir;
  if (dir) p.vx = approach(p.vx, dir * P.maxRun, p.ground ? P.accel : P.airAccel);
  else p.vx = approach(p.vx, 0, p.ground ? P.friction : P.airDrag);

  p.buf = press ? P.buffer : Math.max(0, p.buf - 1);
  p.coy = p.ground ? P.coyote : Math.max(0, p.coy - 1);
  p.drop = Math.max(0, p.drop - 1);
  p.wall = p.ground ? 0 : hitsSolid(S, p.x - 1, p.y, PW, PH) ? -1 : hitsSolid(S, p.x + 1, p.y, PW, PH) ? 1 : 0;

  if (down && p.ground && press === false && onGirder(S)) { p.drop = P.dropTicks; p.ground = false; p.coy = 0; }
  else if (p.buf > 0 && p.coy > 0) { p.vy = -P.jump; p.buf = 0; p.coy = 0; p.ground = false; p.sprung = false; S.events.push({ t: 'jump', x: p.x + PW / 2, y: p.y + PH }); }
  else if (p.buf > 0 && p.wall) { p.vy = -P.wallJumpY; p.vx = -p.wall * P.wallJumpX; p.lock = P.wallLock; p.face = -p.wall; p.buf = 0; p.sprung = false; S.events.push({ t: 'walljump', x: p.x + (p.wall > 0 ? PW : 0), y: p.y + PH / 2 }); }

  if (!jump && !p.sprung && p.vy < -P.jumpCut) p.vy = -P.jumpCut;   // short hop when jump is released early
  p.vy += P.gravity;
  p.slide = p.wall !== 0 && dir === p.wall && p.vy > P.wallSlide;
  p.vy = Math.min(p.vy, p.slide ? P.wallSlide : P.maxFall);
  if (p.vy >= 0) p.sprung = false;

  const wasGround = p.ground, fall = p.vy;
  moveX(S, p.vx);
  moveY(S, p.vy);
  if (p.ground && !wasGround && fall > 70) S.events.push({ t: 'land', x: p.x + PW / 2, y: p.y + PH, hard: fall >= P.maxFall - 8 });
  if (p.ground) { const k = standingCrumble(S); if (k && !S.crumble[k]) S.crumble[k] = { t: CRUMBLE_DELAY }; }
}
function onGirder(S) {
  const p = S.p, ty = fl(p.y + PH);
  for (let tx = fl(p.x); tx <= fl(p.x + PW - 1); tx++) if (tileAt(S, tx, ty) === '-') return true;
  return p.on >= 0;
}
function standingCrumble(S) {
  const p = S.p, ty = fl(p.y + PH);
  for (let tx = fl(p.x); tx <= fl(p.x + PW - 1); tx++) if (tileAt(S, tx, ty) === 'B') return tx + ',' + ty;
  return null;
}

// ------------------------------------------------------------------ contacts
function contacts(S) {
  const p = S.p, L = S.L;
  if (p.y > L.h * TS) return die(S);
  // spikes: lower 7 px of a '^' tile
  for (let ty = fl(p.y); ty <= fl(p.y + PH - 1); ty++) for (let tx = fl(p.x); tx <= fl(p.x + PW - 1); tx++)
    if (tileAt(S, tx, ty) === '^' && overlap(p.x, p.y, PW, PH, tx * TS + 2 * SUB, ty * TS + 9 * SUB, TS - 4 * SUB, 7 * SUB)) return die(S);
  for (const s of S.saws) {
    const cx = Math.max(p.x, Math.min(s.x, p.x + PW)), cy = Math.max(p.y, Math.min(s.y, p.y + PH)), dx = cx - s.x, dy = cy - s.y;
    if (dx * dx + dy * dy < (SAW.r - 2 * SUB) * (SAW.r - 2 * SUB)) return die(S);
  }
  for (const w of S.walkers) {
    if (!w.alive || !overlap(p.x, p.y, PW, PH, w.x, w.y, WALKER.w, WALKER.h)) continue;
    if (p.vy > 0 && p.y + PH - p.vy <= w.y + 6 * SUB) {
      w.alive = false; p.vy = -(S.prevJump ? PHYS.stompHeld : PHYS.stomp); p.sprung = true;
      S.events.push({ t: 'stomp', x: w.x + WALKER.w / 2, y: w.y + WALKER.h / 2 });
    } else return die(S);
  }
  for (const [x, y] of L.ents.springs)
    if (p.vy >= 0 && overlap(p.x, p.y, PW, PH, x * TS + 2 * SUB, y * TS + 8 * SUB, TS - 4 * SUB, 8 * SUB)) {
      p.vy = -PHYS.spring; p.sprung = true; p.ground = false; p.coy = 0; S.events.push({ t: 'spring', x: x * TS + TS / 2, y: y * TS + 8 * SUB });
    }
  L.ents.cogs.forEach(([x, y], i) => {
    if (S.cogs[i]) return;
    const cx = x * TS + TS / 2, cy = y * TS + TS / 2;
    if (overlap(p.x, p.y, PW, PH, cx - COG, cy - COG, COG * 2, COG * 2)) { S.cogs[i] = true; S.events.push({ t: 'cog', x: cx, y: cy, n: S.cogs.filter(Boolean).length }); }
  });
  L.ents.cps.forEach(([x, y], i) => {
    if (i <= S.cp.i || !overlap(p.x, p.y, PW, PH, x * TS, y * TS - TS, TS, TS * 2)) return;
    S.cp = { x: x * TS + (TS - PW) / 2, y: (y + 1) * TS - PH, i };
    S.events.push({ t: 'checkpoint', x: x * TS + TS / 2, y: y * TS });
  });
  const [gx, gy] = L.ents.goal;
  if (overlap(p.x, p.y, PW, PH, gx * TS + 3 * SUB, gy * TS - TS, TS - 6 * SUB, TS * 2)) finish(S, true);
}

export function starsFor(L, ticks, cogs) { return 1 + (cogs === L.ents.cogs.length ? 1 : 0) + (ticks <= L.par * FPS ? 1 : 0); }
const GRADE = { 3: 'S', 2: 'A', 1: 'B' };
function finish(S, won) {
  const cogs = S.cogs.filter(Boolean).length, stars = won ? starsFor(S.L, S.tick, cogs) : 0;
  S.result = { won, ticks: S.tick, seconds: S.tick / FPS, cogs, cogsTotal: S.cogs.length, deaths: S.deaths, stars, grade: won ? GRADE[stars] : 'D' };
  S.events.push({ t: won ? 'win' : 'timeout', x: S.p.x + PW / 2, y: S.p.y + PH / 2 });
}

/** Advance one tick (1/60 s) with one input code. Returns false once the run is over. */
export function step(S, code) {
  if (S.result) return false;
  S.events = [];
  S.tick++;
  moveWorld(S);
  const p = S.p;
  if (p.dead) {
    S.prevJump = (code & 4) !== 0;
    if (--p.dead === 0) respawn(S);
  } else {
    playerStep(S, code | 0);
    contacts(S);
  }
  if (!S.result && S.tick >= MAX_TICKS) finish(S, false);
  return !S.result;
}

/** Plain copy of a run (for the test bot's search). Level data is shared, not copied. */
export function cloneGame(S) {
  return { ...S, events: [], p: { ...S.p }, cp: { ...S.cp }, cogs: S.cogs.slice(), crumble: Object.fromEntries(Object.entries(S.crumble).map(([k, v]) => [k, { ...v }])),
    walkers: S.walkers.map((w) => ({ ...w })), saws: S.saws.map((s) => ({ ...s })), plats: S.plats.map((m) => ({ ...m })) };
}
export const SIZES = { WALKER, SAW, PLAT, COG };
