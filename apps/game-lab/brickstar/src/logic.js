// BRICKSTAR — rules of an original brick-breaker. Keep the station's ball in play with a paddle and clear every
// breakable block: hard blocks take several hits, metal never breaks, blast blocks take their neighbours with them.
// Capsules drop from broken blocks (wide paddle, multi-ball, slow ball, laser, catch, extra life).
// Deterministic: fixed 1/120 s ticks, + − × ÷ and sqrt only, a seeded generator — the same inputs replay the same stage.
export const TICK = 1 / 120, W = 360, H = 600, R = 5;
export const PADDLE_Y = 556, PADDLE_H = 10, PW = 64, PW_WIDE = 100, PADDLE_SPEED = 560;
export const COLS = 10, BW = 32, BH = 16, BX = 20, BY = 64;
export const LIVES = 3, MAX_TICKS = 120 * 60 * 8, MAX_BALLS = 6;
// input code per tick: move = code % 3 (0 stay · 1 left · 2 right), fire = code >= 3 (launch / laser)
const enc = 'abcdef';
export function encodeInputs(codes) { const out = []; let i = 0; while (i < codes.length) { let j = i; while (j < codes.length && codes[j] === codes[i]) j++; out.push(enc[codes[i]] + (j - i)); i = j; } return out.join(','); }
export function decodeInputs(str, max = MAX_TICKS) {
  const out = []; if (!str) return out;
  for (const tok of str.split(',')) { const c = enc.indexOf(tok[0]), n = Number(tok.slice(1)); if (c < 0 || !Number.isInteger(n) || n < 1 || out.length + n > max) throw new Error('bad token ' + tok); for (let k = 0; k < n; k++) out.push(c); }
  return out;
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// '.' empty · 1/2/3 blocks with that many hits · M metal (never breaks) · X blast block · P capsule block (always drops)
export const STAGES = [
  { id: 's1', name: '첫 궤도', en: 'First Orbit', speed: 280, par: 75, seed: 11, rows: ['..........', '1111111111', '1111111111', 'P11111111P', '1111111111'], tip: '←→ 또는 끌어서 패들을 움직이고, Space·탭으로 공을 쏩니다', tipEn: 'Move the paddle with ←→ or drag, launch with Space or a tap' },
  { id: 's2', name: '두 겹 장갑', en: 'Double Plate', speed: 290, par: 95, seed: 23, rows: ['2222222222', '2111111112', '21P1111P12', '2111111112', '2222222222'] },
  { id: 's3', name: '금속 방패', en: 'Metal Shield', speed: 300, par: 150, seed: 37, rows: ['1111111111', '1P111111P1', '2222222222', '..........', 'MMM....MMM'], tip: '회색 금속 블록은 부서지지 않습니다', tipEn: 'Grey metal blocks never break' },
  { id: 's4', name: '연쇄 폭발', en: 'Chain Blast', speed: 300, par: 90, seed: 41, rows: ['1X1111X111', '11X11X1111', '111XX11111', '11X11X1P11', '1X1111X111'], tip: '주황 폭발 블록은 주변 블록까지 부숩니다', tipEn: 'Orange blast blocks break their neighbours too' },
  { id: 's5', name: '다이아몬드', en: 'Diamond', speed: 310, par: 120, seed: 53, rows: ['....33....', '...2222...', '..21P112..', '.21X11X12.', '..211112..', '...2222...', '....33....'] },
  { id: 's6', name: '격자 정거장', en: 'Grid Station', speed: 320, par: 200, seed: 67, rows: ['M1M1M1M1M1', '2222222222', '1M1M1M1M1M', '1P1111111P', 'X22222222X', '1111111111'] },
  { id: 's7', name: '좁은 문', en: 'Narrow Gate', speed: 320, par: 220, seed: 79, rows: ['3333333333', '2222222222', '1111P11111', 'MMM...MMMM', '..........', '..X....X..'] },
  { id: 's8', name: '별의 고리', en: 'Star Ring', speed: 330, par: 210, seed: 83, rows: ['.33333333.', '3X222222X3', '32P1111P23', '3211MM1123', '3X222222X3', '.33333333.'] },
  { id: 's9', name: '요새', en: 'Fortress', speed: 340, par: 180, seed: 97, rows: ['M33333333M', 'M2X2222X2M', 'M21P11P12M', 'M21111112M', 'MM222222MM', '...M..M...'] },
  { id: 's10', name: '코어', en: 'The Core', speed: 350, par: 180, seed: 101, rows: ['3333333333', '3MM....MM3', '3M222222M3', '3M2XPPX2M3', '3M222222M3', '3MMM..MMM3', '1111111111'] },
];
export const POWERS = { wide: { icon: '⟷', ko: '넓은 패들', en: 'Wide', t: 15 }, multi: { icon: '⁂', ko: '멀티볼', en: 'Multi-ball' }, slow: { icon: '◔', ko: '느린 공', en: 'Slow', t: 10 }, laser: { icon: '⇡', ko: '레이저', en: 'Laser', t: 10 }, catch: { icon: '◡', ko: '붙잡기', en: 'Catch', t: 15 }, life: { icon: '♥', ko: '생명', en: 'Life' } };
POWERS.pierce = { icon: '➹', ko: '관통 공', en: 'Pierce', t: 8 };   // survival pool only: the ball flies through breakable blocks
const POWER_ROLL2 = [['wide', 0.2], ['multi', 0.2], ['slow', 0.12], ['laser', 0.14], ['catch', 0.12], ['pierce', 0.16], ['life', 0.06]];
const POWER_ROLL = [['wide', 0.24], ['multi', 0.22], ['slow', 0.16], ['laser', 0.16], ['catch', 0.16], ['life', 0.06]];
export const HP = { 1: 1, 2: 2, 3: 3, X: 1, P: 1, M: Infinity };
export const POINTS = { 1: 50, 2: 80, 3: 120, X: 100, P: 60 };

export function newGame(stageId) {
  const st = STAGES.find((s) => s.id === stageId); if (!st) throw new Error('stage ' + stageId);
  return build(st);
}
function build(st) {
  const bricks = [];
  st.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') bricks.push({ x: BX + x * BW, y: BY + y * BH, k: ch, hp: HP[ch], max: HP[ch], alive: true }); }));
  const S = { stage: st.id, st, rand: rng(st.seed), t: 0, bricks, left: bricks.filter((b) => b.k !== 'M').length, px: W / 2, balls: [], caps: [], bolts: [], lives: LIVES, lost: 0, score: 0, combo: 0, broken: 0, fx: {}, laserCd: 0, events: [], result: null, unranked: false };
  serve(S); return S;
}
function serve(S) { S.balls = [{ x: S.px, y: PADDLE_Y - R - 1, vx: 0, vy: 0, stuck: true, off: 0, hold: 0 }]; }
export const pw = (S) => (S.fx.wide > 0 ? PW_WIDE : PW);
export function speed(S) { const sp = S.st.speed + Math.min(150, (S.t * TICK) * 0.9); return S.fx.slow > 0 ? sp * 0.7 : sp; }
function setSpeed(b, sp) { const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1; b.vx *= sp / v; b.vy *= sp / v; if (Math.abs(b.vy) < sp * 0.28) { b.vy = (b.vy < 0 ? -1 : 1) * sp * 0.28; const r = Math.sqrt(Math.max(0, sp * sp - b.vy * b.vy)); b.vx = (b.vx < 0 ? -1 : 1) * r; } }
function launch(S, b, o) { const sp = speed(S); b.stuck = false; b.vx = sp * 0.8 * o; b.vy = -Math.sqrt(sp * sp - b.vx * b.vx); S.events.push({ launch: true }); }

function hit(S, br, dmg, how) {
  if (!br.alive || br.k === 'M') { if (br.k === 'M') S.events.push({ clang: true, x: br.x + BW / 2, y: br.y + BH / 2 }); return; }
  br.hp -= dmg; S.events.push({ hit: br.k, x: br.x + BW / 2, y: br.y + BH / 2 });
  if (br.hp > 0) return;
  br.alive = false; S.left--; S.combo++; S.broken++;
  const mult = Math.min(3, 1 + 0.1 * (S.combo - 1)); S.score += Math.round(POINTS[br.k] * mult);
  S.events.push({ broke: br.k, x: br.x + BW / 2, y: br.y + BH / 2, combo: S.combo });
  if (br.k === 'P' || (how !== 'blast' && S.rand() < 0.12)) {
    let r = S.rand(), kind = 'wide'; for (const [k, p] of S.st.pool === 2 ? POWER_ROLL2 : POWER_ROLL) { if (r < p) { kind = k; break; } r -= p; }
    S.caps.push({ x: br.x + BW / 2, y: br.y + BH / 2, kind });
  }
  if (br.k === 'X') { S.events.push({ blast: true, x: br.x + BW / 2, y: br.y + BH / 2 }); for (const o of S.bricks) if (o.alive && o !== br && Math.abs(o.x - br.x) <= BW && Math.abs(o.y - br.y) <= BH) hit(S, o, 9, 'blast'); }
}

/** One tick with one input code. Returns false once the stage is over. */
export function step(S, code) {
  S.events.length = 0;
  if (S.result) return false;
  S.t++;
  const move = code % 3, fire = code >= 3, dt = TICK;
  for (const k of Object.keys(S.fx)) if (S.fx[k] > 0) S.fx[k] -= dt;
  // paddle
  const half = pw(S) / 2, oldX = S.px;
  if (move === 1) S.px -= PADDLE_SPEED * dt; else if (move === 2) S.px += PADDLE_SPEED * dt;
  S.px = Math.max(half, Math.min(W - half, S.px));
  // balls
  for (const b of S.balls) {
    if (b.stuck) {
      b.x = S.px + b.off; b.y = PADDLE_Y - R - 1; b.hold += dt;
      if (fire || b.hold > 2.5) launch(S, b, Math.max(-1, Math.min(1, b.off / half + (S.px - oldX) * 0.06 + (b.off === 0 ? 0.12 : 0))));
      continue;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.x < R) { b.x = R; b.vx = Math.abs(b.vx); S.events.push({ wall: true }); } else if (b.x > W - R) { b.x = W - R; b.vx = -Math.abs(b.vx); S.events.push({ wall: true }); }
    if (b.y < R + 30) { b.y = R + 30; b.vy = Math.abs(b.vy); S.events.push({ wall: true }); }
    // paddle
    if (b.vy > 0 && b.y + R >= PADDLE_Y && b.y + R <= PADDLE_Y + PADDLE_H + 8 && b.x >= S.px - half - R && b.x <= S.px + half + R) {
      const o = Math.max(-1, Math.min(1, (b.x - S.px) / half)), sp = speed(S);
      b.vx = sp * 0.8 * o; b.vy = -Math.sqrt(sp * sp - b.vx * b.vx); b.y = PADDLE_Y - R; S.combo = 0;
      S.events.push({ paddle: true, x: b.x });
      if (S.fx.catch > 0) { b.stuck = true; b.off = b.x - S.px; b.hold = 0; }
    }
    // blocks: first block touched this tick only
    for (const br of S.bricks) {
      if (!br.alive) continue;
      const cx = Math.max(br.x, Math.min(b.x, br.x + BW)), cy = Math.max(br.y, Math.min(b.y, br.y + BH)), ex = b.x - cx, ey = b.y - cy;
      if (ex * ex + ey * ey > R * R) continue;
      if (S.fx.pierce > 0 && br.k !== 'M') { hit(S, br, 9, 'ball'); continue; }   // pierce: no bounce, keeps going
      const ox = Math.min(b.x + R - br.x, br.x + BW - (b.x - R)), oy = Math.min(b.y + R - br.y, br.y + BH - (b.y - R));
      if (ox < oy) { b.vx = b.x < br.x + BW / 2 ? -Math.abs(b.vx) : Math.abs(b.vx); b.x += b.vx > 0 ? ox : -ox; }
      else { b.vy = b.y < br.y + BH / 2 ? -Math.abs(b.vy) : Math.abs(b.vy); b.y += b.vy > 0 ? oy : -oy; }
      hit(S, br, 1, 'ball'); break;
    }
    setSpeed(b, speed(S));
  }
  // laser
  if (S.fx.laser > 0) { S.laserCd -= dt; if (fire && S.laserCd <= 0 && !S.balls.some((b) => b.stuck)) { S.laserCd = 0.3; S.bolts.push({ x: S.px - pw(S) / 2 + 6, y: PADDLE_Y }, { x: S.px + pw(S) / 2 - 6, y: PADDLE_Y }); S.events.push({ laser: true }); } }
  for (const z of S.bolts) {
    z.y -= 640 * dt;
    for (const br of S.bricks) if (br.alive && z.x >= br.x && z.x <= br.x + BW && z.y >= br.y && z.y <= br.y + BH) { hit(S, br, 1, 'laser'); z.y = -99; break; }
  }
  S.bolts = S.bolts.filter((z) => z.y > 30);
  // capsules
  for (const c of S.caps) {
    c.y += 130 * dt;
    if (c.y + 7 >= PADDLE_Y && c.y - 7 <= PADDLE_Y + PADDLE_H && Math.abs(c.x - S.px) <= half + 10) { c.y = H + 99; take(S, c); }
  }
  S.caps = S.caps.filter((c) => c.y < H + 20);
  // lost balls
  S.balls = S.balls.filter((b) => b.y < H + R);
  if (!S.balls.length) {
    S.lives--; S.lost++; S.combo = 0; S.fx = {}; S.caps = []; S.bolts = []; S.events.push({ lost: true, x: S.px });
    if (S.lives <= 0) { end(S, false); return false; }
    serve(S);
  }
  if (S.mode === 'survival') {
    if (S.left <= 0) { S.score += SWEEP_BONUS; S.sweeps++; S.events.push({ sweep: true, x: W / 2, y: BY + BH * 3 }); sink(S); }
    else if (S.t >= S.nextSink) sink(S);
    if (S.result) return false;
  } else if (S.left <= 0) { end(S, true); return false; }
  if (S.t >= MAX_TICKS) { end(S, false); return false; }
  return true;
}
function take(S, c) {
  S.score += 100; S.events.push({ power: c.kind, x: c.x, y: PADDLE_Y });
  const P = POWERS[c.kind];
  if (c.kind === 'multi') { const add = []; for (const b of S.balls) { if (b.stuck) continue; for (const k of [-1, 1]) if (S.balls.length + add.length < MAX_BALLS) { const nb = { ...b, vx: b.vx + k * 120, vy: b.vy }; setSpeed(nb, speed(S)); add.push(nb); } } S.balls.push(...add); }
  else if (c.kind === 'life') S.lives = Math.min(5, S.lives + 1);
  else S.fx[c.kind] = P.t;
}
function end(S, won) {
  const sec = Math.round(S.t * TICK), st = S.st;
  if (won) S.score += 2000 + S.lives * 1000 + Math.max(0, st.par - sec) * 20;
  const grade = !won ? 'C' : S.lost === 0 && sec <= st.par ? 'S' : S.lost <= 1 ? 'A' : 'B';
  S.result = { won, score: S.score, grade, seconds: sec, lives: S.lives, lost: S.lost, bricks: S.bricks.filter((b) => b.k !== 'M' && !b.alive).length };
  if (S.mode === 'survival') S.result = { won: false, survival: true, score: S.score, grade: '-', seconds: sec, lives: S.lives, lost: S.lost, bricks: S.broken, rows: S.rows, sweeps: S.sweeps, full: S.t >= MAX_TICKS };
}
/** Paid continue (consumable): one more ball after the last life. The stage becomes unranked. */
export function continueRun(S) {
  if (!S.result || S.result.won || S.t >= MAX_TICKS || S.mode === 'survival') return false;
  S.result = null; S.lives = 1; S.unranked = true; serve(S); return true;
}

// ---- progression: stars per stage (S 3 · A 2 · B 1); a stage opens once the one before it is cleared ----
export const STARS = { S: 3, A: 2, B: 1 }, SURVIVAL_NEEDS = 3;
/** best = { [stageId]: { n: score, g: grade } } (what the browser stores). Pure — no storage access here. */
export function progress(best) {
  const b = best && typeof best === 'object' ? best : {}, has = (s) => !!(b[s.id] && STARS[b[s.id].g]);
  const stages = STAGES.map((s, i) => ({ id: s.id, stars: has(s) ? STARS[b[s.id].g] : 0, cleared: has(s), open: i === 0 || has(s) || has(STAGES[i - 1]) }));
  const cleared = stages.filter((s) => s.cleared).length, next = stages.findIndex((s) => s.open && !s.cleared);
  return { stages, stars: stages.reduce((n, s) => n + s.stars, 0), max: STAGES.length * 3, cleared, next, survival: cleared >= SURVIVAL_NEEDS };
}
/** What the next star asks for, from a cleared result: 'par' (be faster), 'miss' (drop fewer balls), 'both', or null at S. */
export function nextStarHint(result, par) {
  if (!result || !result.won || result.grade === 'S') return null;
  const slow = result.seconds > par;
  return result.grade === 'B' ? 'miss' : result.lost > 0 ? (slow ? 'both' : 'miss') : 'par';
}

// ---- survival: an endless wall that sinks one row at a time. No clear — the score is the result. ----
// The wall comes from its own seeded generator (same seed = same wall for everyone); capsules use the pool with Pierce.
export const DANGER_Y = 480, SV_START_ROWS = 4, SWEEP_BONUS = 500;
export const sinkTicks = (rows) => Math.max(480, 1020 - rows * 12);   // 8.5 s between rows at first, down to 4 s
export function newSurvival(seed = 1) {
  const sd = Number.isInteger(seed) && seed >= 1 && seed <= 0xffffffff ? seed : 1;
  const S = build({ id: 'survival', name: '서바이벌', en: 'Survival', speed: 290, par: 0, seed: sd, pool: 2, rows: [] });
  S.mode = 'survival'; S.seed = sd; S.rowRand = rng((sd ^ 0x9e3779b9) >>> 0); S.rows = 0; S.sweeps = 0; S.nextSink = 0;
  for (let i = 0; i < SV_START_ROWS; i++) addRow(S);
  S.nextSink = sinkTicks(S.rows);
  return S;
}
function addRow(S) {
  const d = S.rows++, r = S.rowRand, hard = Math.min(0.55, d * 0.02); let metal = 0, any = false;
  S.bricks = S.bricks.filter((b) => b.alive); for (const b of S.bricks) b.y += BH;
  for (let x = 0; x < COLS; x++) {
    const v = r(), h = r(); let k;   // two draws per cell, always — the wall never depends on how the game is played
    if (v < 0.25) continue;
    if (v < 0.31) k = 'X'; else if (v < 0.35) k = 'P'; else if (v < 0.39 && d >= 6 && metal < 2) { k = 'M'; metal++; }
    else k = h < hard * 0.4 ? '3' : h < hard ? '2' : '1';
    if (k !== 'M') { any = true; S.left++; }
    S.bricks.push({ x: BX + x * BW, y: BY, k, hp: HP[k], max: HP[k], alive: true });
  }
  if (!any) { const i = S.bricks.findIndex((b) => b.y === BY && b.x === BX); if (i >= 0) S.bricks.splice(i, 1); S.bricks.push({ x: BX, y: BY, k: '1', hp: 1, max: 1, alive: true }); S.left++; }
}
function sink(S) {
  addRow(S); S.nextSink = S.t + sinkTicks(S.rows); S.events.push({ sink: true, rows: S.rows });
  let crushed = false;
  for (const b of S.bricks) if (b.alive && b.y + BH > DANGER_Y) { if (b.k === 'M') b.alive = false; else crushed = true; }   // metal just falls away
  if (crushed) { S.events.push({ crush: true, x: W / 2, y: DANGER_Y }); end(S, false); }
}
