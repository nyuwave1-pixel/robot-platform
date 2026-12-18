// VOLTHOP — rules of an original precision platformer. A small spark robot runs, jumps, wall-jumps and air-dashes
// through short rooms to the exit, picking up energy cores on the way. Spikes, pits and crumbling blocks send it back
// to the room's start (deaths are counted, the clock keeps running); springs throw it high.
// Deterministic: fixed 1/120 s ticks, + − × ÷ only — the same inputs replay the same run.
export const TICK = 1 / 120, T = 16, ROWS = 15;
export const PW = 10, PH = 13;
export const RUN = 120, ACC_G = 1400, ACC_A = 900, FRICTION = 1600;
export const GRAV = 1000, FALL_MAX = 330, JUMP_V = 315, CUT = 0.45, APEX = 0.55;
export const COYOTE = 0.1, BUFFER = 0.1, WALL_FALL = 70, WJ_VX = 150, WJ_VY = 300, WJ_LOCK = 0.14;
export const DASH_V = 260, DASH_T = 0.14, SPRING_V = 440, CRUMBLE_T = 0.45, CRUMBLE_BACK = 2.5;
export const MAX_TICKS = 120 * 60 * 5;
// input code per tick = bit mask: 1 left · 2 right · 4 jump (held) · 8 dash (held)
export const L = 1, R = 2, J = 4, D = 8;
const enc = 'abcdefghijklmnop';
export function encodeInputs(codes) { const out = []; let i = 0; while (i < codes.length) { let j = i; while (j < codes.length && codes[j] === codes[i]) j++; out.push(enc[codes[i]] + (j - i)); i = j; } return out.join(','); }
export function decodeInputs(str, max = MAX_TICKS) {
  const out = []; if (!str) return out;
  for (const tok of str.split(',')) { const c = enc.indexOf(tok[0]), n = Number(tok.slice(1)); if (c < 0 || !Number.isInteger(n) || n < 1 || out.length + n > max) throw new Error('bad token ' + tok); for (let k = 0; k < n; k++) out.push(c); }
  return out;
}

// '#' wall · '.' air · '^' floor spike · 'v' ceiling spike · 'o' core · 'S' spring · '=' crumbling block · 'P' start · 'E' exit
export { ROOMS } from './rooms.js';
import { ROOMS } from './rooms.js';

export function parse(room) {
  const rows = room.map.slice(); const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const g = []; let start = null, exit = null; const cores = [], crumbles = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = rows[y][x] || '.';
    if (c === 'P') { start = { x, y }; c = '.'; }
    else if (c === 'E') { exit = { x, y }; c = '.'; }
    else if (c === 'o') { cores.push({ x, y }); c = '.'; }
    else if (c === '=') crumbles.push(y * w + x);
    g.push(c);
  }
  if (!start || !exit) throw new Error('room needs P and E: ' + room.id);
  return { w, h, g, start, exit, cores, crumbles };
}

export function newRun(roomId) {
  const room = ROOMS.find((r) => r.id === roomId); if (!room) throw new Error('room ' + roomId);
  const G = parse(room);
  const S = { room, G, t: 0, deaths: 0, got: G.cores.map(() => false), crumble: new Map(), events: [], result: null, unranked: false, prev: 0, shield: 0 };
  spawn(S); return S;
}
function spawn(S) {
  const { start } = S.G;
  S.p = { x: start.x * T + (T - PW) / 2, y: (start.y + 1) * T - PH, vx: 0, vy: 0, ground: true, coyote: COYOTE, buffer: 0, lock: 0, dash: 0, canDash: true, face: 1, wall: 0, dead: 0, inv: 0 };
  S.crumble.clear();
}
const solidCell = (S, cx, cy) => {
  const { w, h, g } = S.G;
  if (cx < 0 || cx >= w) return true;
  if (cy < 0) return false;
  if (cy >= h) return false;
  const c = g[cy * w + cx];
  if (c === '#' || c === 'S') return true;
  if (c === '=') { const st = S.crumble.get(cy * w + cx); return !st || st.gone <= 0; }
  return false;
};
const cellAt = (S, cx, cy) => (cx < 0 || cy < 0 || cx >= S.G.w || cy >= S.G.h ? '.' : S.G.g[cy * S.G.w + cx]);
function boxHits(S, x, y) {
  const x0 = Math.floor(x / T), x1 = Math.floor((x + PW - 0.001) / T), y0 = Math.floor(y / T), y1 = Math.floor((y + PH - 0.001) / T);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (solidCell(S, cx, cy)) return true;
  return false;
}
function moveX(S, dx) {
  const p = S.p; if (!dx) return false;
  p.x += dx;
  if (!boxHits(S, p.x, p.y)) return false;
  if (dx > 0) p.x = Math.floor((p.x + PW) / T) * T - PW; else p.x = (Math.floor(p.x / T) + 1) * T;
  return true;
}
function moveY(S, dy) {
  const p = S.p; if (!dy) return false;
  p.y += dy;
  if (!boxHits(S, p.x, p.y)) return false;
  if (dy > 0) p.y = Math.floor((p.y + PH) / T) * T - PH; else p.y = (Math.floor(p.y / T) + 1) * T;
  return true;
}
const touchingWall = (S, dir) => boxHits(S, S.p.x + dir, S.p.y + 1) && boxHits(S, S.p.x + dir, S.p.y + PH - 2);
function die(S) {
  if (S.shield > 0) { S.shield--; S.unranked = true; S.p.vy = -JUMP_V; S.p.ground = false; S.p.inv = 1; S.events.push({ shielded: true, x: S.p.x + PW / 2, y: S.p.y + PH / 2 }); return false; }
  S.deaths++; S.events.push({ died: true, x: S.p.x + PW / 2, y: S.p.y + PH / 2 }); S.p.dead = 0.5; return true; }

/** One tick with one input mask. Returns false once the run is over. */
export function step(S, code) {
  S.events.length = 0;
  if (S.result) return false;
  S.t++;
  const dt = TICK, p = S.p, prev = S.prev; S.prev = code;
  // crumbling blocks
  for (const [k, st] of S.crumble) { if (st.fall > 0) { st.fall -= dt; if (st.fall <= 0) { st.gone = CRUMBLE_BACK; S.events.push({ crumbled: k }); } } else if (st.gone > 0) { st.gone -= dt; if (st.gone <= 0 && !boxHitsCell(S, k)) S.crumble.delete(k); else if (st.gone <= 0) st.gone = 0.05; } }
  if (p.dead > 0) { p.dead -= dt; if (p.dead <= 0) { spawn(S); S.events.push({ respawn: true }); } return tail(S); }
  const left = code & L, right = code & R, jump = code & J, dash = code & D;
  const jumpPressed = jump && !(prev & J), dashPressed = dash && !(prev & D);
  const dirIn = (right ? 1 : 0) - (left ? 1 : 0);
  if (dirIn) p.face = dirIn;
  if (jumpPressed) p.buffer = BUFFER; else if (p.buffer > 0) p.buffer -= dt;
  if (p.lock > 0) p.lock -= dt;
  // dash
  if (dashPressed && p.canDash && p.dash <= 0) { p.dash = DASH_T; p.canDash = false; p.vx = DASH_V * p.face; p.vy = 0; S.events.push({ dash: true, x: p.x + PW / 2, y: p.y + PH / 2, face: p.face }); }
  if (p.dash > 0) {
    p.dash -= dt;
    if (moveX(S, p.vx * dt)) { p.dash = 0; p.vx = 0; }
    if (p.dash <= 0) p.vx = RUN * p.face * 0.9;
  } else {
    // horizontal
    if (p.lock <= 0) {
      const acc = p.ground ? ACC_G : ACC_A;
      if (dirIn) { p.vx += dirIn * acc * dt; if (p.vx > RUN) p.vx = Math.max(RUN, p.vx - FRICTION * dt); if (p.vx < -RUN) p.vx = Math.min(-RUN, p.vx + FRICTION * dt); }
      else if (p.ground) { const f = FRICTION * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
      else { const f = FRICTION * 0.35 * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
    }
    if (moveX(S, p.vx * dt)) p.vx = 0;
    // wall contact (only while airborne and pushing into it)
    p.wall = 0;
    if (!p.ground) { if (left && touchingWall(S, -1)) p.wall = -1; else if (right && touchingWall(S, 1)) p.wall = 1; }
    // jumps
    if (p.buffer > 0 && (p.ground || p.coyote > 0)) { p.vy = -JUMP_V; p.ground = false; p.coyote = 0; p.buffer = 0; S.events.push({ jump: true, x: p.x + PW / 2, y: p.y + PH }); }
    else if (p.buffer > 0 && !p.ground && (touchingWall(S, -1) || touchingWall(S, 1))) {
      const side = touchingWall(S, -1) ? -1 : 1;
      p.vy = -WJ_VY; p.vx = -side * WJ_VX; p.face = -side; p.lock = WJ_LOCK; p.buffer = 0; S.events.push({ walljump: true, x: p.x + (side < 0 ? 0 : PW), y: p.y + PH / 2 });
    }
    // gravity (lighter near the apex while jump is held, variable height when released)
    let g = GRAV;
    if (jump && Math.abs(p.vy) < 40) g *= APEX;
    if (!jump && p.vy < 0) p.vy *= 1 - (1 - CUT) * 12 * dt;
    p.vy += g * dt;
    const maxFall = p.wall ? WALL_FALL : FALL_MAX; if (p.vy > maxFall) p.vy = maxFall;
  }
  const wasGround = p.ground;
  const hitY = p.dash > 0 ? false : moveY(S, p.vy * dt);
  if (hitY) { if (p.vy > 0) { p.ground = true; if (!wasGround) S.events.push({ land: true, x: p.x + PW / 2, y: p.y + PH, v: p.vy }); } p.vy = 0; }
  else if (p.dash <= 0) p.ground = boxHits(S, p.x, p.y + 1) && p.vy >= 0;
  if (p.ground) { p.coyote = COYOTE; p.canDash = true; } else if (p.coyote > 0) p.coyote -= dt;
  // what is under the feet: springs and crumbling blocks
  if (p.ground) {
    const fy = Math.floor((p.y + PH + 1) / T), fx0 = Math.floor(p.x / T), fx1 = Math.floor((p.x + PW - 0.001) / T);
    for (let cx = fx0; cx <= fx1; cx++) {
      const c = cellAt(S, cx, fy), k = fy * S.G.w + cx;
      if (c === 'S') { p.vy = -SPRING_V; p.ground = false; p.coyote = 0; p.canDash = true; S.events.push({ spring: true, x: cx * T + T / 2, y: fy * T }); break; }
      if (c === '=' && !S.crumble.has(k)) { S.crumble.set(k, { fall: CRUMBLE_T, gone: 0 }); S.events.push({ shake: k }); }
    }
  }
  // hazards, pickups, exit
  const cx0 = Math.floor((p.x + 2) / T), cx1 = Math.floor((p.x + PW - 2) / T), cy0 = Math.floor((p.y + 2) / T), cy1 = Math.floor((p.y + PH - 1) / T);
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const c = cellAt(S, cx, cy);
    if (p.inv > 0) continue;
    if (c === '^' && p.y + PH > cy * T + T * 0.5 && die(S)) return tail(S);
    if (c === 'v' && p.y < cy * T + T * 0.5 && die(S)) return tail(S);
  }
  if (p.inv > 0) p.inv -= dt;
  if (p.y > S.G.h * T + 8) { S.shield = 0; die(S); return tail(S); }   // a shield cannot save a fall into the void
  S.G.cores.forEach((c, i) => { if (!S.got[i] && Math.abs(p.x + PW / 2 - (c.x * T + T / 2)) < 10 && Math.abs(p.y + PH / 2 - (c.y * T + T / 2)) < 11) { S.got[i] = true; S.events.push({ core: i, x: c.x * T + T / 2, y: c.y * T + T / 2 }); } });
  const e = S.G.exit;
  if (Math.abs(p.x + PW / 2 - (e.x * T + T / 2)) < 9 && Math.abs(p.y + PH - (e.y + 1) * T) < 10) { end(S, true); return false; }
  return tail(S);
}
function boxHitsCell(S, k) {
  const cx = k % S.G.w, cy = (k / S.G.w) | 0, p = S.p;
  return p.x < (cx + 1) * T && p.x + PW > cx * T && p.y < (cy + 1) * T && p.y + PH > cy * T;
}
function tail(S) { if (S.t >= MAX_TICKS) { end(S, false); return false; } return true; }

export const coresGot = (S) => S.got.filter(Boolean).length;
function end(S, won) {
  const sec = S.t * TICK, room = S.room, all = coresGot(S) === S.G.cores.length;
  let score = 0, grade = 'C';
  if (won) {
    score = 1000 + coresGot(S) * 300 + Math.max(0, Math.round((room.par - sec) * 20)) - Math.min(600, S.deaths * 60);
    score = Math.max(100, score);
    grade = all && S.deaths === 0 && sec <= room.par ? 'S' : (all || sec <= room.par) && S.deaths <= 3 ? 'A' : 'B';
  }
  S.result = { won, score, grade, unranked: S.unranked, seconds: Math.round(sec * 10) / 10, deaths: S.deaths, cores: coresGot(S), total: S.G.cores.length };
}

// ---- personal-best ghost ----
// A cleared run is only its input list, so the ghost is that list replayed with the same rules: one position per tick.
// Returns null unless the inputs really finish the room on their last tick (same check as verify.js) — a ghost saved
// for an older version of a room is simply dropped.
export const GHOST_LEFT = 1, GHOST_DEAD = 2, GHOST_DASH = 4;
export function ghostTrack(roomId, inputs) {
  let codes, S;
  try { codes = typeof inputs === 'string' ? decodeInputs(inputs) : Array.from(inputs || []); S = newRun(roomId); } catch { return null; }
  if (!codes.length || codes.length > MAX_TICKS) return null;
  const x = [], y = [], f = [];
  for (const c of codes) {
    if (!Number.isInteger(c) || c < 0 || c > 15) return null;
    const alive = step(S, c), p = S.p;
    x.push(Math.round(p.x * 10) / 10); y.push(Math.round(p.y * 10) / 10);
    f.push((p.face < 0 ? GHOST_LEFT : 0) | (p.dead > 0 ? GHOST_DEAD : 0) | (p.dash > 0 ? GHOST_DASH : 0));
    if (!alive) break;
  }
  if (!S.result || !S.result.won || S.t !== codes.length) return null;
  return { roomId, ticks: S.t, x, y, f, result: S.result };
}
/** Where the ghost is after `t` ticks (1-based, like S.t). null before the start, after it has gone through the door, or while it is dead. */
export function ghostAt(track, t) {
  if (!track || !Number.isInteger(t) || t < 1 || t > track.ticks) return null;
  const i = t - 1, f = track.f[i];
  if (f & GHOST_DEAD) return null;
  return { x: track.x[i], y: track.y[i], face: f & GHOST_LEFT ? -1 : 1, dash: !!(f & GHOST_DASH) };
}
/** Seconds this run was slower (+) or faster (−) than the ghost, to 0.01 s. */
export const ghostDelta = (track, ticks) => Math.round((ticks - track.ticks) * TICK * 100) / 100;
/** Keep the stored ghost unless the new clear scores at least as much (ties go to the faster one). old = { n: score, t: ticks } or null. */
export const beatsGhost = (old, result, ticks) => !!result && result.won && !result.unranked && (!old || result.score > old.n || (result.score === old.n && ticks < old.t));

// ---- gamepad ----
// Standard mapping: stick / d-pad left-right move, A (0) jump, X (2) · B (1) · RB (5) · RT (7) dash.
// `buttons` = pressed flags by index, `axes` = stick values −1…1. Same mask as the keyboard, so the proof does not care.
export function padCode(buttons = [], axes = [], dead = 0.35) {
  const b = (i) => !!buttons[i], ax = Number(axes[0]) || 0;
  return (b(14) || ax < -dead ? L : 0) | (b(15) || ax > dead ? R : 0) | (b(0) ? J : 0) | (b(1) || b(2) || b(5) || b(7) ? D : 0);
}
