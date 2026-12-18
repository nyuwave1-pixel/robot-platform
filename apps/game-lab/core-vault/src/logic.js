// CORE VAULT rules — no three.js, no DOM, so the tests run in Node.
// A floor is a seeded dungeon from generator.js (Dungeon Forge, MIT). The game on top is BitPark's own:
// collect every Bit Core, then reach the vault gate before the sentries take your three hearts.
import { generateDungeon, cellToWorld, FLOOR } from './generator.js';

export const CELL = 1.6;          // metres per grid cell
export const FLOORS = 5;
export const HEARTS = 3;
export const PLAYER_R = 0.28;     // collision radius
export const CORE_PICK = 1.0;     // metres to pick up a core
export const GATE_REACH = 1.3;
export const PULSE = { radius: 3.4, stun: 3, cooldown: 5 };
const THEMES = ['ancient', 'frost', 'verdant', 'molten', 'grim'];
const CORE_ROOMS = new Set(['treasure', 'shrine', 'elite']);

/** Same floor number → same dungeon, cores, gate and sentries on every device. */
export function setupFloor(floor) {
  const f = Math.max(1, Math.min(FLOORS, floor | 0));
  const d = generateDungeon({ seed: 7001 + f * 97, rooms: 8 + f * 3, loops: 0.3, decor: 0, theme: THEMES[f - 1] });
  const at = (cx, cy) => { const c = nearestWalkable(d, Math.round(cx), Math.round(cy)); return cellToWorld(d, c.x, c.y, CELL); };
  const entrance = d.rooms.find((r) => r.type === 'entrance');
  const gateRoom = d.rooms[d.boss];
  const want = 2 + f;                                     // floor 1: 3 cores … floor 5: 7
  const coreRooms = d.rooms.filter((r) => CORE_ROOMS.has(r.type));
  const rest = d.rooms.filter((r) => !CORE_ROOMS.has(r.type) && r !== entrance && r !== gateRoom).sort((a, b) => b.depth - a.depth);
  const cores = [...coreRooms, ...rest].slice(0, want).map((r) => ({ ...at(r.cx, r.cy), room: r.id }));
  // one sentry a room before any room gets a second, so they spread through the floor instead of crowding one room
  const nth = new Map();
  const spread = d.spawns.filter((s) => s.roomId !== entrance.id)
    .map((s, i) => { const k = nth.get(s.roomId) || 0; nth.set(s.roomId, k + 1); return { s, k, i }; })
    .sort((x, y) => x.k - y.k || x.i - y.i).map((x) => x.s);
  const sentries = spread.slice(0, 3 + f * 2)
    .map((s) => ({ ...at(s.x, s.y), tier: s.tier }));
  return { floor: f, theme: THEMES[f - 1], d, start: at(entrance.cx, entrance.cy), gate: at(gateRoom.cx, gateRoom.cy), cores, sentries };
}

/** Room middles can hold a pool or a pillar: the closest cell whose whole 3×3 block is walkable, searched in growing rings. */
export function nearestWalkable(d, x, y) {
  const ok = (cx, cy) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = cx + i, b = cy + j; if (a < 0 || b < 0 || a >= d.W || b >= d.H || !d.walkable[b * d.W + a]) return false; } return true; };
  for (let r = 0; r < 12; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) === r && ok(x + i, y + j)) return { x: x + i, y: y + j };
  }
  return { x, y };
}

/** True when a circle of radius r centred at world (x, z) touches only walkable cells. */
export function canStand(d, x, z, r = PLAYER_R) {
  for (const [ox, oz] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
    const cx = Math.floor((x + ox) / CELL + d.W / 2), cy = Math.floor((z + oz) / CELL + d.H / 2);
    if (cx < 0 || cy < 0 || cx >= d.W || cy >= d.H || !d.walkable[cy * d.W + cx]) return false;
  }
  return true;
}

/** Straight line between two points stays on walkable cells (sampled every 0.4 m) — sentries only chase what they can see. */
export function lineOfSight(d, ax, az, bx, bz) {
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4);
  for (let i = 1; i < n; i++) { const t = i / n; if (!canStand(d, ax + (bx - ax) * t, az + (bz - az) * t, 0.05)) return false; }
  return true;
}

/** Floor score: 100 a core, up to 600 for speed (gone after 5 minutes), 150 a heart left, ×(1 + 0.25 per floor above 1). */
export function score({ floor, cores, seconds, hearts }) {
  const base = cores * 100 + Math.max(0, 300 - seconds) * 2 + hearts * 150;
  return Math.round(base * (1 + 0.25 * (floor - 1)));
}

/** S/A/B/C against the best a floor allows (all cores, 3 hearts, instant). Lost runs are D. */
export function grade({ floor, cores, seconds, hearts, cleared }) {
  if (!cleared) return 'D';
  const r = score({ floor, cores, seconds, hearts }) / score({ floor, cores: 2 + floor, seconds: 0, hearts: HEARTS });
  return r >= 0.8 ? 'S' : r >= 0.62 ? 'A' : r >= 0.45 ? 'B' : 'C';
}

// ---------------------------------------------------------------- replayable run (the game and the score server both use this)
// Fixed 60 ticks/s. The page samples its input once every INPUT_EVERY ticks: move f/s rounded to halves (-1..1), run,
// pulse, and the view direction as one of YAW_STEPS headings. Only + - * / sqrt and Math.round/floor are used on the
// way from input to position (dsin below instead of Math.sin), so a run gives the same result in every browser and on
// the server. The proof is that input list (encodeInputs); verify.js replays it with stepRun.
export const TPS = 60, INPUT_EVERY = 3, YAW_STEPS = 1024, MAX_TICKS = TPS * 600;   // a floor run is cut off at 10 minutes
export const WALK = 3.4, RUN = 5.4;
const DT = 1 / TPS, TAU = 6.283185307179586;
const PULSE_TICKS = PULSE.cooldown * TPS, STUN_TICKS = PULSE.stun * TPS, HURT_TICKS = 1.5 * TPS;
/** sin with arithmetic only (Math.sin's last bits may differ between engines). |error| < 1e-9. */
export function dsin(x) {
  x -= TAU * Math.round(x / TAU);                      // -pi..pi
  if (x > 1.5707963267948966) x = 3.141592653589793 - x; else if (x < -1.5707963267948966) x = -3.141592653589793 - x;
  const x2 = x * x;
  return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156))))));
}
export const dcos = (x) => dsin(x + 1.5707963267948966);
const len = (x, z) => Math.sqrt(x * x + z * z);
export const yawStep = (yaw) => ((Math.round(yaw / TAU * YAW_STEPS) % YAW_STEPS) + YAW_STEPS) % YAW_STEPS;

/** A new floor run. mobs[i].mode is 'idle' | 'patrol' | 'chase' | 'stun' (the page plays the matching animation). */
export function newRun(floor) {
  const F = setupFloor(floor);
  return { ...F, hearts: HEARTS, got: 0, tick: 0, pulseCd: 0, hurt: 0, px: F.start.x, pz: F.start.z, taken: F.cores.map(() => false),
    mobs: F.sentries.map((s, i) => ({ home: { x: s.x, z: s.z }, x: s.x, z: s.z, speed: 1.6 + F.floor * 0.25 + (s.tier >= 2 ? 0.4 : 0), stun: 0, mode: 'idle', wander: i * 1.7, tx: 0, tz: 0 })),
    result: null };
}

/** One 1/60 s tick. inp = { f, s, run, pulse, yaw } with f/s in halves, yaw a YAW_STEPS index. Returns events for sound/light:
 *  'core', 'pulse', 'hit', and finally 'clear' or 'lost' (then R.result is set and further ticks do nothing). */
export function stepRun(R, inp) {
  if (R.result) return [];
  const ev = [];
  R.tick++; if (R.pulseCd > 0) R.pulseCd--; if (R.hurt > 0) R.hurt--;
  if (inp.pulse && R.pulseCd === 0) {
    R.pulseCd = PULSE_TICKS; ev.push('pulse');
    for (const m of R.mobs) if (len(m.x - R.px, m.z - R.pz) < PULSE.radius) { m.stun = STUN_TICKS; m.mode = 'stun'; }
  }
  const a = inp.yaw / YAW_STEPS * TAU, sp = inp.run ? RUN : WALK, sin = dsin(a), cos = dcos(a);
  let mx = -sin * inp.f + cos * inp.s, mz = -cos * inp.f - sin * inp.s; const l = len(mx, mz);
  if (l > 1) { mx /= l; mz /= l; }
  const nx = R.px + mx * sp * DT, nz = R.pz + mz * sp * DT;
  if (canStand(R.d, nx, R.pz)) R.px = nx;   // per axis, so you slide along walls
  if (canStand(R.d, R.px, nz)) R.pz = nz;
  R.cores.forEach((c, i) => { if (!R.taken[i] && len(c.x - R.px, c.z - R.pz) < CORE_PICK) { R.taken[i] = true; R.got++; ev.push('core'); } });
  if (R.got === R.cores.length && len(R.gate.x - R.px, R.gate.z - R.pz) < GATE_REACH) return finish(R, true, ev);
  for (const m of R.mobs) {
    if (m.stun > 0) { if (--m.stun === 0) m.mode = 'idle'; continue; }
    const dx = R.px - m.x, dz = R.pz - m.z, dist = len(dx, dz);
    let tx = 0, tz = 0, v = 0;
    if (dist < 9 && lineOfSight(R.d, m.x, m.z, R.px, R.pz)) { tx = dx / dist; tz = dz / dist; v = m.speed; m.mode = 'chase'; }
    else {
      m.wander += DT * 0.5; const gx = m.home.x + dcos(m.wander) * 1.4 - m.x, gz = m.home.z + dsin(m.wander * 1.3) * 1.4 - m.z, gl = len(gx, gz);
      if (gl > 0.2) { tx = gx / gl; tz = gz / gl; v = 0.9; }
      m.mode = 'patrol';
    }
    const ax = m.x + tx * v * DT, az = m.z + tz * v * DT;
    if (canStand(R.d, ax, m.z, 0.3)) m.x = ax; if (canStand(R.d, m.x, az, 0.3)) m.z = az;
    if (v) { m.tx = tx; m.tz = tz; }
    if (dist < PLAYER_R + 0.45 && R.hurt === 0) {
      R.hearts--; R.hurt = HURT_TICKS; ev.push('hit');
      const kx = R.px + (dx / (dist || 1)) * 0.9, kz = R.pz + (dz / (dist || 1)) * 0.9;
      if (canStand(R.d, kx, kz)) { R.px = kx; R.pz = kz; }
      if (R.hearts <= 0) return finish(R, false, ev);
    }
  }
  if (R.tick >= MAX_TICKS) return finish(R, false, ev);
  return ev;
}
function finish(R, cleared, ev) {
  const seconds = R.tick / TPS, run = { floor: R.floor, cores: R.got, seconds: Math.round(seconds), hearts: R.hearts, cleared };
  R.result = { cleared, seconds, score: cleared ? score(run) : 0, grade: grade(run), hearts: R.hearts, cores: R.got };
  ev.push(cleared ? 'clear' : 'lost'); return ev;
}

// Input frames: code = (f*2+2)*5 + (s*2+2) + 25*run + 50*pulse (0..99), yaw 0..YAW_STEPS-1. Written "code.yaw", a run of
// equal frames as "code.yaw*n", frames joined by ','.
export const frameOf = (inp) => [(Math.round(inp.f * 2) + 2) * 5 + (Math.round(inp.s * 2) + 2) + (inp.run ? 25 : 0) + (inp.pulse ? 50 : 0), inp.yaw];
export const inputOf = ([c, yaw]) => ({ f: (Math.floor((c % 25) / 5) - 2) / 2, s: ((c % 5) - 2) / 2, run: c % 50 >= 25, pulse: c >= 50, yaw });
export function encodeInputs(frames) {
  const out = []; let i = 0;
  while (i < frames.length) { let j = i; while (j < frames.length && frames[j][0] === frames[i][0] && frames[j][1] === frames[i][1]) j++; out.push(`${frames[i][0]}.${frames[i][1]}${j - i > 1 ? `*${j - i}` : ''}`); i = j; }
  return out.join(',');
}
export function decodeInputs(str, maxFrames = Math.ceil(MAX_TICKS / INPUT_EVERY)) {
  const frames = [];
  for (const tok of str.split(',')) {
    const m = /^(\d{1,2})\.(\d{1,4})(?:\*(\d{1,5}))?$/.exec(tok); if (!m) throw new Error('bad token');
    const c = +m[1], yaw = +m[2], n = m[3] ? +m[3] : 1;
    if (yaw >= YAW_STEPS || n < 1 || frames.length + n > maxFrames) throw new Error('bad frame');
    for (let k = 0; k < n; k++) frames.push([c, yaw]);
  }
  return frames;
}
/** Plays input frames from the start of a floor (what verify.js does). Stops at the result; frames after it count as extra. */
export function replay(floor, frames) {
  const R = newRun(floor); let used = 0;
  for (const fr of frames) { used++; const inp = inputOf(fr); for (let k = 0; k < INPUT_EVERY && !R.result; k++) stepRun(R, k ? { ...inp, pulse: false } : inp); if (R.result) break; }
  return { R, extra: frames.length - used };
}

export { FLOOR };
