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

export { FLOOR };
