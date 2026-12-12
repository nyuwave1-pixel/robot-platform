// Racing game rules — no browser APIs, tested with `node --test`. Self-contained (BIT PARK copies src/logic.js + levels.js + verify.js).
// Arcade kart model in the spirit of the open racing games (SuperTuxKart, three.js car demos): speed along the heading,
// steering that weakens at speed, rolling drag, grass slows you down; a closed spline track with progress-based laps
// (cutting the course gains nothing) and AI drivers that chase a look-ahead point and brake for corners. Units: metres, seconds.

export const CAR = { accel: 14, brake: 24, reverse: 6, maxSpeed: 52, drag: 0.35, roll: 2.2, grassMax: 16, grassDrag: 0.4, turn: 2.3 };
/** Arcade drift (kart-racer style, own design; skid marks idea from pmndrs/racing-game, MIT): hold drift while steering above
 * minSpeed — the nose swings in (slip), turning is sharper, a little speed bleeds; the longer the drift the bigger the boost
 * when you let go (tier 1 after tier1 s, tier 2 after tier2 s). Boost lets you run past maxSpeed for a moment. */
export const DRIFT = { minSpeed: 14, turnMul: 1.55, slip: 0.42, bleed: 0.9, tier1: 0.7, tier2: 1.6, boost: [0, 9, 15], boostTime: [0, 0.8, 1.3] };

/** Closed Catmull-Rom spline through the control points → `segments` points per span. */
export function makeTrack(control, { width = 14, segments = 12 } = {}) {
  const pts = [], n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n], p1 = control[i], p2 = control[(i + 1) % n], p3 = control[(i + 2) % n];
    for (let s = 0; s < segments; s++) {
      const t = s / segments, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) { const a = pts[i - 1], b = pts[i % pts.length]; cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y)); }
  return { pts, width, length: cum[pts.length], cum };
}

/** Nearest point on the centre line: distance to it and progress along the lap (metres from the start line). */
export function locate(track, x, y) {
  let best = { dist: Infinity, s: 0, seg: 0 };
  const { pts, cum } = track;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / L2));
    const px = a.x + dx * u, py = a.y + dy * u, d = Math.hypot(x - px, y - py);
    if (d < best.dist) best = { dist: d, s: cum[i] + u * Math.sqrt(L2), seg: i };
  }
  best.onTrack = best.dist <= track.width / 2;
  return best;
}

export function newCar(x, y, heading) { return { x, y, heading, speed: 0, lap: 0, progress: 0, lastS: 0, lapStart: 0, bestLap: null, finished: false, slip: 0, drifting: false, driftT: 0, driftDir: 0, boostT: 0, boostV: 0 }; }

/** Boost tier a drift of `t` seconds earns: 0 none, 1, 2. */
export const driftTier = (t) => (t >= DRIFT.tier2 ? 2 : t >= DRIFT.tier1 ? 1 : 0);

/** One physics step. input: { throttle 0..1, brake 0..1, steer −1..1, drift bool }. */
export function step(car, input, dt, onTrack = true) {
  const C = CAR, D = DRIFT;
  // drift: starts when drift is held with steer at speed on asphalt; its side is locked at the start (kart rule)
  const wantDrift = !!input.drift && onTrack && car.speed > D.minSpeed;
  if (wantDrift && !car.drifting && input.steer) { car.drifting = true; car.driftT = 0; car.driftDir = Math.sign(input.steer); }
  if (car.drifting && !wantDrift) {
    const tier = driftTier(car.driftT); car.drifting = false;
    if (tier) { car.boostV = D.boost[tier]; car.boostT = D.boostTime[tier]; }
  }
  if (car.drifting) { car.driftT += dt; car.speed -= D.bleed * dt; }
  if (car.boostT > 0) { car.boostT -= dt; car.speed += car.boostV * 2.5 * dt; if (car.boostT <= 0) car.boostV = 0; }
  const max = (onTrack ? C.maxSpeed : C.grassMax) + (car.boostT > 0 ? car.boostV : 0);
  if (input.throttle > 0) car.speed += C.accel * input.throttle * dt;
  if (input.brake > 0) car.speed -= (car.speed > 0 ? C.brake : C.reverse) * input.brake * dt;
  car.speed -= Math.sign(car.speed) * (C.roll + C.drag * Math.abs(car.speed) + (onTrack ? 0 : C.grassDrag * Math.abs(car.speed))) * dt;
  if (Math.abs(car.speed) < 0.05 && !input.throttle) car.speed = 0;
  car.speed = Math.max(-12, Math.min(max + (car.speed > max ? (car.speed - max) * 0.9 : 0), car.speed));   // grass bleeds speed, no wall
  const grip = Math.min(1, Math.abs(car.speed) / 8) * (1 - 0.45 * Math.min(1, Math.abs(car.speed) / C.maxSpeed));
  // while drifting the steer only tightens or widens the locked arc: driftDir + steer × 0.5, sharper overall
  const steer = car.drifting ? car.driftDir * (1 + input.steer * car.driftDir * 0.5) * 0.75 * D.turnMul : input.steer;
  car.heading += steer * C.turn * grip * dt * Math.sign(car.speed || 1);
  car.slip += ((car.drifting ? car.driftDir * D.slip : 0) - car.slip) * Math.min(1, dt * 6);   // the nose points into the corner
  const travel = car.heading - car.slip;                                                       // the car moves along its travel line
  car.x += Math.cos(travel) * car.speed * dt; car.y += Math.sin(travel) * car.speed * dt;
  return car;
}

/** Lap bookkeeping from track progress: a lap counts when progress wraps forward past the line after covering most of the lap. */
export function updateLap(car, track, s, time, laps = 3) {
  const L = track.length; let d = s - car.lastS;
  if (d < -L / 2) d += L; else if (d > L / 2) d -= L;     // crossed the line one way or the other
  car.progress += d; car.lastS = s;
  const lapsDone = Math.floor(car.progress / L);
  if (lapsDone > car.lap) {
    const t = time - car.lapStart; car.bestLap = car.bestLap == null ? t : Math.min(car.bestLap, t); car.lapStart = time; car.lap = lapsDone;
    if (car.lap >= laps) car.finished = true;
  }
  return car;
}

/** AI: aim at the centre line `look` metres ahead; ease off where the line bends hard. */
export function aiInput(car, track, skill = 1) {
  const here = locate(track, car.x, car.y), look = 10 + Math.abs(car.speed) * 0.6;
  const target = pointAt(track, here.s + look), far = pointAt(track, here.s + look * 2.2);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  let diff = want - car.heading; while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
  const bend = Math.abs(angle(target, far, pointAt(track, here.s + look * 3.4)));
  const corner = Math.min(1, bend / 1.2), limit = CAR.maxSpeed * skill * (1 - 0.55 * corner);
  return { steer: Math.max(-1, Math.min(1, diff * 2.5)), throttle: car.speed < limit ? 1 : 0, brake: car.speed > limit + 4 ? 1 : 0 };
}

export function pointAt(track, s) {
  const L = track.length; s = ((s % L) + L) % L;
  const { cum, pts } = track; let i = 0; while (cum[i + 1] < s) i++;
  const a = pts[i], b = pts[(i + 1) % pts.length], u = (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

function angle(a, b, c) { const h1 = Math.atan2(b.y - a.y, b.x - a.x), h2 = Math.atan2(c.y - b.y, c.x - b.x); let d = h2 - h1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

/** Race order: more progress first. */
export function standings(cars) { return [...cars].sort((a, b) => b.progress - a.progress); }

/** A default circuit (≈ 1.2 km): long straight, hairpin, esses. */
export const CIRCUIT = [
  { x: 0, y: 0 }, { x: 220, y: 0 }, { x: 330, y: 60 }, { x: 330, y: 170 }, { x: 240, y: 210 }, { x: 170, y: 150 },
  { x: 100, y: 210 }, { x: 10, y: 250 }, { x: -90, y: 200 }, { x: -110, y: 90 },
];

/** Two more circuits (own layouts). HARBOR ≈ 1.5 km: fast sweepers and a double chicane. SUMMIT ≈ 1.8 km: a long run of hairpins. */
const xy = (list) => list.map(([x, y]) => ({ x, y }));
export const HARBOR = xy([[0, 0], [170, 0], [270, -30], [350, 40], [320, 130], [230, 150], [200, 230], [270, 300], [200, 370], [90, 340], [60, 250], [-40, 220], [-120, 140], [-100, 40]]);
export const SUMMIT = xy([[0, 0], [150, 0], [240, 30], [250, 110], [170, 130], [150, 200], [230, 240], [300, 200], [370, 250], [350, 350], [250, 380], [150, 330], [60, 360], [-40, 320], [-30, 230], [50, 180], [20, 110], [-70, 100], [-90, 30]]);

// ---- the whole race, one fixed step at a time (the browser and verify.js run exactly this, so a race replays bit for bit)
export const TICK = 1 / 60;
export const RIVALS = [{ name: 'VIPER', skill: 0.93 }, { name: 'NOMAD', skill: 0.9 }, { name: 'ATLAS', skill: 0.87 }];
export const COUNTDOWN_TICKS = 180;   // 3 s on the grid

/** Player input as a 5-bit mask: throttle 1, brake 2, left 4, right 8, drift 16. */
export const maskOf = (i) => (i.throttle ? 1 : 0) | (i.brake ? 2 : 0) | (i.left ? 4 : 0) | (i.right ? 8 : 0) | (i.drift ? 16 : 0);
export const inputOf = (m) => ({ throttle: m & 1 ? 1 : 0, brake: m & 2 ? 1 : 0, steer: (m & 8 ? 1 : 0) - (m & 4 ? 1 : 0), drift: !!(m & 16) });

/** createRace options beyond the first circuit: `width` (metres of asphalt) and `rivalSkill` (added to every rival's skill). */
export function createRace({ control = CIRCUIT, laps = 3, width = 14, rivalSkill = 0 } = {}) {
  const track = makeTrack(control, { width }), a = track.pts[0], b = track.pts[1], h = Math.atan2(b.y - a.y, b.x - a.x);
  const grid = (i) => { const back = 8 + i * 9, side = i % 2 ? 3.5 : -3.5; return newCar(a.x - Math.cos(h) * back - Math.sin(h) * side, a.y - Math.sin(h) * back + Math.cos(h) * side, h); };
  const cars = [0, 1, 2, 3].map((i) => {
    const c = grid(i); c.name = i === 0 ? 'YOU' : RIVALS[i - 1].name; c.skill = i === 0 ? 1 : RIVALS[i - 1].skill + rivalSkill;
    const l = locate(track, c.x, c.y); c.lastS = l.s; c.progress = l.s - track.length; c.finishTick = null; return c;
  });
  return { track, laps, cars, player: cars[0], tick: 0, time: 0 };
}

/** Advance the race by one TICK with the player's input mask. */
export function raceTick(race, mask) {
  const { track, laps } = race, go = race.tick >= COUNTDOWN_TICKS;
  if (go) race.time += TICK;
  for (const c of race.cars) {
    if (c.finished) { step(c, { throttle: 0, brake: 0.3, steer: 0 }, TICK, true); continue; }
    const l = locate(track, c.x, c.y);
    if (!go) { c.speed = 0; continue; }   // on the grid: engines revving, nobody rolls
    const input = c === race.player ? inputOf(mask) : aiInput(c, track, c.skill);
    step(c, input, TICK, l.onTrack);
    updateLap(c, track, locate(track, c.x, c.y).s, race.time, laps);
    if (c.finished && c.finishTick == null) c.finishTick = race.tick;
  }
  race.tick++;
  return race;
}

/** Finishing order so far: finished cars by finish tick, then the rest by progress. */
export function finishOrder(race) {
  return [...race.cars].sort((a, b) => (a.finishTick ?? Infinity) - (b.finishTick ?? Infinity) || b.progress - a.progress);
}
/** Grade for the portals: P1 S, P2 A, P3 B, P4 C. */
export const gradeFor = (position) => ['S', 'A', 'B', 'C'][position - 1] || 'D';

// ---- career: three circuits played in order. A podium (P1–P3) on a circuit opens the next one; each keeps its own
// stars (P1 ★★★, P2 ★★, P3 ★) and best race time. Pure bookkeeping — the browser only stores what these return.
export const starsFor = (position) => Math.max(0, Math.min(3, 4 - position));
export const UNLOCK_STARS = 1;
/** A clean save for `count` circuits; `from` may be anything read back from storage (bad entries become 0 / null). */
export function careerSave(count, from) {
  const stars = [], best = [];
  for (let i = 0; i < count; i++) {
    const s = Math.floor(Number(from?.stars?.[i])), b = Number(from?.best?.[i]);
    stars.push(s >= 1 && s <= 3 ? s : 0); best.push(Number.isFinite(b) && b > 0 ? b : null);
  }
  return { stars, best };
}
/** The first circuit is always open; circuit i needs a podium on circuit i − 1. */
export const trackUnlocked = (save, index) => index === 0 || (index > 0 && index < save.stars.length && save.stars[index - 1] >= UNLOCK_STARS);
/** Book one finished race. Stars and best time only ever improve. Returns the new save and what changed. */
export function recordRace(save, index, position, seconds) {
  const next = { stars: [...save.stars], best: [...save.best] };
  if (!(index >= 0 && index < next.stars.length) || !trackUnlocked(save, index)) return { save: next, stars: 0, newBest: false, moreStars: false, unlocked: null };
  const stars = starsFor(position), couldNext = trackUnlocked(save, index + 1);
  const newBest = seconds > 0 && (next.best[index] == null || seconds < next.best[index]), moreStars = stars > next.stars[index];
  if (newBest) next.best[index] = seconds;
  if (moreStars) next.stars[index] = stars;
  return { save: next, stars, newBest, moreStars, unlocked: !couldNext && trackUnlocked(next, index + 1) ? index + 1 : null };
}

// ---- minimap: fit the whole circuit into a w × h box (aspect kept, centred, `pad` px margin)
export function mapFit(track, w, h, pad = 6) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of track.pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const k = Math.min((w - pad * 2) / ((x1 - x0) || 1), (h - pad * 2) / ((y1 - y0) || 1));
  return { k, ox: (w - (x1 - x0) * k) / 2 - x0 * k, oy: (h - (y1 - y0) * k) / 2 - y0 * k };
}
export const mapPoint = (fit, x, y) => ({ x: fit.ox + x * fit.k, y: fit.oy + y * fit.k });
/** True when the car is rolling against the lap direction (shown as a WRONG WAY warning). */
export function wrongWay(car, track) {
  if (Math.abs(car.speed) < 4) return false;
  const s = locate(track, car.x, car.y).s, a = pointAt(track, s), b = pointAt(track, s + 6);
  const travel = car.heading - car.slip;
  return (Math.cos(travel) * (b.x - a.x) + Math.sin(travel) * (b.y - a.y)) * Math.sign(car.speed) < -2;
}
