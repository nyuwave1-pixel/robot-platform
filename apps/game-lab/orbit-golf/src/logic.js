// ORBIT GOLF — rules of an original space mini-golf game. Top-down putting on small courses floating in space: walls,
// planets whose gravity bends the ball, bumpers, sand, black holes (penalty stroke), wormholes and moving asteroids.
// Pure and deterministic: a shot is two integers (angle 0..719 in half degrees, power 1..100), the ball moves in fixed
// 1/240 s ticks with only + − × ÷ / sqrt and our own sin/cos, so the same shots give the same hole in every JS engine.
export const TICK = 1 / 240, W = 400, H = 700, BALL = 6, CUP = 9;
export const MAX_STROKES = 10, MAX_TICKS_PER_SHOT = 240 * 14;
const PI = 3.141592653589793, TAU = 2 * PI;
export function sn(a) {
  a -= TAU * Math.floor(a / TAU); if (a > PI) a -= TAU;
  if (a > PI / 2) a = PI - a; else if (a < -PI / 2) a = -PI - a;
  const a2 = a * a; return a * (1 - (a2 / 6) * (1 - (a2 / 20) * (1 - (a2 / 42) * (1 - (a2 / 72) * (1 - a2 / 110)))));
}
export const cs = (a) => sn(a + PI / 2);
export const shotDir = (angle) => { const a = (angle * PI) / 360; return [cs(a), sn(a)]; };
export const shotSpeed = (power) => 8.2 * power;

// ---- course data. Polygons are closed point lists; `walls` are the outer border and solid blocks. ----
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const HOLES = [
  { id: 'h1', name: '첫 불빛', en: 'First Light', par: 2, tee: [200, 620], cup: [200, 110], walls: [box(110, 60, 290, 665)], tip: '끌어서 세기와 방향을 정하고 놓으면 칩니다', tipEn: 'Drag back to set power and direction, release to putt' },
  { id: 'h2', name: '꺾인 길', en: 'Dogleg', par: 3, tee: [90, 620], cup: [320, 110],
    walls: [[[40, 665], [40, 300], [250, 300], [250, 60], [370, 60], [370, 400], [150, 400], [150, 665]]] },
  { id: 'h3', name: '달의 인력', en: 'Moon Pull', par: 2, tee: [200, 630], cup: [200, 90], walls: [box(50, 40, 350, 670)],
    planets: [{ x: 200, y: 360, r: 34, pull: 170, g: 2.6e6 }], tip: '행성은 공을 끌어당깁니다 — 옆으로 지나가게 쳐 보세요', tipEn: 'Planets pull the ball — try passing beside one' },
  { id: 'h4', name: '범퍼 띠', en: 'Bumper Belt', par: 3, tee: [200, 640], cup: [200, 80], walls: [box(40, 40, 360, 670)],
    bumpers: [{ x: 110, y: 380, r: 18 }, { x: 200, y: 330, r: 18 }, { x: 290, y: 380, r: 18 }, { x: 155, y: 250, r: 14 }, { x: 245, y: 250, r: 14 }],
    blocks: [box(40, 450, 160, 470), box(240, 450, 360, 470)] },
  { id: 'h5', name: '모래 바다', en: 'Sand Sea', par: 3, tee: [80, 630], cup: [310, 100], walls: [box(40, 40, 360, 670)],
    sand: [{ x: 60, y: 300, w: 300, h: 140 }, { x: 230, y: 160, w: 130, h: 70 }], blocks: [box(170, 470, 360, 490)], tip: '모래 위에서는 공이 빨리 멈춥니다', tipEn: 'Sand slows the ball down fast' },
  { id: 'h6', name: '웜홀', en: 'Wormhole', par: 2, tee: [120, 620], cup: [300, 150], walls: [box(40, 40, 360, 670)],
    blocks: [[[220, 40], [240, 40], [240, 300], [360, 300], [360, 320], [220, 320]]], worms: [{ ax: 120, ay: 200, bx: 300, by: 250, r: 16 }],
    tip: '보라색 웜홀로 들어가면 반대쪽에서 같은 속도로 나옵니다', tipEn: 'Enter the purple wormhole to come out the other side at the same speed' },
  { id: 'h7', name: '검은 굽이', en: 'Black Bend', par: 3, tee: [80, 640], cup: [320, 90], walls: [box(40, 40, 360, 670)],
    holes: [{ x: 210, y: 380, r: 30, pull: 120, g: 1.6e6 }], blocks: [box(40, 500, 250, 520), box(150, 230, 360, 250)],
    tip: '블랙홀에 빠지면 1타 벌점 후 친 자리로 돌아갑니다', tipEn: 'Falling into a black hole costs a stroke and returns you to where you hit from' },
  { id: 'h8', name: '소행성 관문', en: 'Asteroid Gate', par: 3, tee: [200, 640], cup: [200, 80], walls: [box(60, 40, 340, 670)],
    movers: [{ x0: 200, y: 360, ax: 110, per: 2.6, r: 22 }, { x0: 200, y: 230, ax: 110, per: 3.4, r: 20, ph: 0.5 }],
    blocks: [box(60, 470, 150, 490), box(250, 470, 340, 490)] },
  { id: 'h9', name: '쌍둥이 태양', en: 'Twin Suns', par: 3, tee: [70, 640], cup: [330, 80], walls: [box(30, 30, 370, 670)],
    planets: [{ x: 120, y: 330, r: 30, pull: 150, g: 2.2e6 }, { x: 280, y: 430, r: 30, pull: 150, g: 2.2e6 }],
    holes: [{ x: 230, y: 200, r: 26, pull: 100, g: 1.2e6 }], bumpers: [{ x: 330, y: 250, r: 14 }], sand: [{ x: 30, y: 90, w: 120, h: 90 }] },
];
export const COURSE_PAR = HOLES.reduce((a, h) => a + h.par, 0);

function segmentsOf(h) {
  const segs = [];
  for (const poly of [...(h.walls || []), ...(h.blocks || [])]) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; segs.push([a[0], a[1], b[0], b[1]]); }
  return segs;
}

export function newHole(holeId) {
  const h = HOLES.find((x) => x.id === holeId); if (!h) throw new Error('hole ' + holeId);
  return { hole: h.id, h, segs: segmentsOf(h), ball: { x: h.tee[0], y: h.tee[1], vx: 0, vy: 0 }, last: [h.tee[0], h.tee[1]], strokes: 0, penalties: 0, clock: 0, moving: false, shotTicks: 0, events: [], result: null, shots: [] };
}
export function moverPos(m, clock) { const t = clock * TICK, ph = (m.ph || 0) * TAU; return [m.x0 + m.ax * sn((TAU * t) / m.per + ph), m.y]; }

/** Take a shot (only when the ball is at rest and the hole is not over). Returns false if the shot is not allowed. */
export function shoot(S, angle, power) {
  if (S.result || S.moving || !Number.isInteger(angle) || !Number.isInteger(power) || angle < 0 || angle > 719 || power < 1 || power > 100) return false;
  const [dx, dy] = shotDir(angle), sp = shotSpeed(power);
  S.ball.vx = dx * sp; S.ball.vy = dy * sp; S.moving = true; S.shotTicks = 0; S.strokes++; S.last = [S.ball.x, S.ball.y]; S.shots.push([angle, power]);
  S.events.push({ shot: power });
  return true;
}

function bounceCircle(S, b, cx, cy, R, rest, kind) {
  const ex = b.x - cx, ey = b.y - cy, d2 = ex * ex + ey * ey, min = R + BALL;
  if (d2 >= min * min) return;
  const d = Math.sqrt(d2) || 1, nx = ex / d, ny = ey / d; b.x = cx + nx * min; b.y = cy + ny * min;
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) { const e = vn < -40 ? rest : 0; b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; if (vn < -40) S.events.push({ bump: kind, x: b.x - nx * BALL, y: b.y - ny * BALL, v: -vn }); }
}
function pull(b, cx, cy, P, k = 1) {
  const ex = cx - b.x, ey = cy - b.y, d2 = ex * ex + ey * ey;
  if (d2 > P.pull * P.pull) return;
  const d = Math.sqrt(d2) || 1, a = (P.g * k) / Math.max(d2, 900);
  b.vx += (ex / d) * a * TICK; b.vy += (ey / d) * a * TICK;
}
function stop(S) { S.ball.vx = 0; S.ball.vy = 0; S.moving = false; if (S.strokes >= MAX_STROKES && !S.result) end(S, false); }
function end(S, holed) {
  const h = S.h, total = S.strokes + S.penalties, diff = total - h.par;
  S.result = { holed, strokes: total, par: h.par, diff, grade: !holed ? 'C' : total === 1 || diff <= -1 ? 'S' : diff === 0 ? 'A' : diff === 1 ? 'B' : 'C' };
  S.moving = false;
}

/** One physics tick. Returns true while the ball is moving. */
export function tick(S) {
  S.events.length = 0;
  if (!S.moving || S.result) return false;
  const h = S.h, b = S.ball; S.clock++; S.shotTicks++;
  for (const P of h.planets || []) pull(b, P.x, P.y, P);
  for (const P of h.holes || []) pull(b, P.x, P.y, P);
  // move in two half steps so a fast ball cannot skip through a thin wall
  for (let k = 0; k < 2; k++) {
    b.x += b.vx * TICK / 2; b.y += b.vy * TICK / 2;
    for (const [x1, y1, x2, y2] of S.segs) {
      const sx = x2 - x1, sy = y2 - y1, L2 = sx * sx + sy * sy; let t = ((b.x - x1) * sx + (b.y - y1) * sy) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = x1 + sx * t, py = y1 + sy * t, ex = b.x - px, ey = b.y - py, d2 = ex * ex + ey * ey;
      if (d2 < BALL * BALL) {
        const d = Math.sqrt(d2) || 1, nx = ex / d, ny = ey / d; b.x = px + nx * BALL; b.y = py + ny * BALL;
        const vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.75 * vn * nx; b.vy -= 1.75 * vn * ny; if (vn < -60) S.events.push({ bump: 'wall', x: px, y: py, v: -vn }); }
      }
    }
    for (const P of h.planets || []) bounceCircle(S, b, P.x, P.y, P.r, 0.6, 'planet');
    for (const B of h.bumpers || []) { const ex = b.x - B.x, ey = b.y - B.y, m = B.r + BALL; if (ex * ex + ey * ey < m * m) { bounceCircle(S, b, B.x, B.y, B.r, 1.0, 'bumper'); const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1, boost = Math.min(700, sp + 140) / sp; b.vx *= boost; b.vy *= boost; } }
    for (const M of h.movers || []) { const [mx, my] = moverPos(M, S.clock); bounceCircle(S, b, mx, my, M.r, 0.8, 'asteroid'); }
  }
  // wormholes keep the speed and come out on the far side
  for (const Wm of h.worms || []) {
    const ex = b.x - Wm.ax, ey = b.y - Wm.ay;
    if (ex * ex + ey * ey < Wm.r * Wm.r) { const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1; S.events.push({ worm: true, x: b.x, y: b.y, tx: Wm.bx, ty: Wm.by }); b.x = Wm.bx + (b.vx / sp) * (Wm.r + BALL + 2); b.y = Wm.by + (b.vy / sp) * (Wm.r + BALL + 2); }
  }
  // black holes: penalty stroke, back to where the shot was taken
  for (const P of h.holes || []) {
    const ex = b.x - P.x, ey = b.y - P.y;
    if (ex * ex + ey * ey < (P.r * 0.6) ** 2) { S.events.push({ void: true, x: P.x, y: P.y }); S.penalties++; b.x = S.last[0]; b.y = S.last[1]; stop(S); if (S.strokes + S.penalties >= MAX_STROKES && !S.result) end(S, false); return false; }
  }
  // friction: sand is much slower
  let sand = false; for (const Z of h.sand || []) if (b.x > Z.x && b.x < Z.x + Z.w && b.y > Z.y && b.y < Z.y + Z.h) sand = true;
  const sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  const slow = (sand ? 900 : 95) * TICK + sp * (sand ? 2.4 : 0.5) * TICK;
  const ns = Math.max(0, sp - slow);
  if (sp > 0) { b.vx *= ns / sp; b.vy *= ns / sp; }
  // the cup: slow enough over it and the ball drops in
  const cx = b.x - h.cup[0], cy = b.y - h.cup[1];
  if (cx * cx + cy * cy < CUP * CUP && ns < 300) { b.x = h.cup[0]; b.y = h.cup[1]; S.events.push({ holed: true, x: b.x, y: b.y }); end(S, true); return false; }
  const inPull = [...(h.planets || []), ...(h.holes || [])].some((P) => (b.x - P.x) ** 2 + (b.y - P.y) ** 2 < P.pull * P.pull);
  if ((ns < 4 && !inPull) || (ns < 1.5) || S.shotTicks >= MAX_TICKS_PER_SHOT) { stop(S); return false; }
  return true;
}

/** Run a shot to rest (headless; used by the verifier, tests and the bot). */
export function settle(S) { let n = 0; while (tick(S) && n++ < MAX_TICKS_PER_SHOT + 10); return S; }

/** Mulligan (paid consumable): take the last shot back. The hole becomes unranked. */
export function mulligan(S, snapshot) {
  if (!snapshot || S.result?.holed) return false;
  Object.assign(S, structuredClone({ ...snapshot, h: undefined, segs: undefined }), { h: S.h, segs: S.segs, unranked: true, events: [] });
  return true;
}
export function snapshot(S) { return structuredClone({ ...S, h: undefined, segs: undefined, events: [] }); }

// ---- 9-hole round (stroke play): the holes in order, one card per hole, the total against par. ----
// A card is always made by replaying the hole's shots from the tee, so a round is only ever what its shots prove.
export function newRound() { return { cards: [], unranked: false }; }
/** Replay one hole from the tee. Returns the finished state, or null when the shots are not a complete, legal hole. */
export function playHole(holeId, shots) {
  if (!Array.isArray(shots) || shots.length < 1 || shots.length > MAX_STROKES) return null;
  const S = newHole(holeId);
  for (const s of shots) { if (S.result || !Array.isArray(s) || s.length !== 2 || !shoot(S, s[0], s[1])) return null; settle(S); }
  return S.result ? S : null;
}
/** Add the next hole of the round from its shot list. Returns the card, or null (round full / shots not a finished hole). */
export function roundRecord(R, shots) {
  const h = HOLES[R.cards.length]; if (!h) return null;
  const S = playHole(h.id, shots); if (!S) return null;
  const r = S.result, card = { hole: h.id, par: r.par, strokes: r.strokes, diff: r.diff, grade: r.grade, holed: r.holed, penalties: S.penalties, shots: shots.map((s) => [s[0], s[1]]) };
  R.cards.push(card); return card;
}
/** Take the last card back (a mulligan from the result screen re-opens that hole). */
export function roundUndo(R) { return R.cards.pop() || null; }
/** Totals for the holes played so far. `ranked` = all 9 holed and no mulligan — only such a round can be a best round. */
export function scorecard(R) {
  const rows = R.cards.map((c, i) => ({ n: i + 1, hole: c.hole, par: c.par, strokes: c.strokes, diff: c.diff, grade: c.grade, holed: c.holed }));
  const strokes = rows.reduce((a, r) => a + r.strokes, 0), par = rows.reduce((a, r) => a + r.par, 0);
  const done = rows.length === HOLES.length, clean = rows.every((r) => r.holed);
  return { rows, played: rows.length, strokes, par, toPar: strokes - par, done, clean, ranked: done && clean && !R.unranked, next: done ? null : HOLES[rows.length].id };
}
export const roundProof = (R) => ({ holes: R.cards.map((c) => c.shots) });
/** Rebuild a whole round from its proof { holes: [shots of hole 1, …] }. Returns the scorecard, or null if any hole is not legal. */
export function replayRound(proof) {
  if (!proof || !Array.isArray(proof.holes) || proof.holes.length < 1 || proof.holes.length > HOLES.length) return null;
  const R = newRound();
  for (const shots of proof.holes) if (!roundRecord(R, shots)) return null;
  return scorecard(R);
}
/** To-par as golfers write it: E, +3, -2. */
export const toParText = (d) => (d === 0 ? 'E' : d > 0 ? '+' + d : '-' + -d);
