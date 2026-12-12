// STARFALL — rules of an original vertical shooter. Pure and deterministic: the same stage and the same per-tick input
// list always give the same run, in any JS engine (only + − × ÷, floor and sqrt are used — sqrt is exactly rounded by
// IEEE 754; sin/cos come from our own series, not Math.sin, whose last bits differ between engines).
// Input per tick: dir 0 none · 1 up · 2 up-right · 3 right · 4 down-right · 5 down · 6 down-left · 7 left · 8 up-left,
// focus (slow, narrow shot), bomb (fires on the press). Shots fire automatically.
export const TICK = 1 / 60;
export const W = 360, H = 640;
export const PLAYER = { r: 2.5, graze: 16, speed: 220, focus: 100, pickup: 22, collectLine: 170 };
const PI = 3.141592653589793, TAU = 2 * PI;

export function sn(a) {
  a -= TAU * Math.floor(a / TAU); if (a > PI) a -= TAU;
  if (a > PI / 2) a = PI - a; else if (a < -PI / 2) a = -PI - a;
  const a2 = a * a; return a * (1 - (a2 / 6) * (1 - (a2 / 20) * (1 - (a2 / 42) * (1 - (a2 / 72) * (1 - a2 / 110)))));
}
export const cs = (a) => sn(a + PI / 2);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const DIRS = [[0, 0], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const D = 0.7071067811865476;

// Enemy kinds: hp, radius, score, drop ('p' power, 'b' bomb, 's' star), and how they move and fire (see moveFoe / fireFoe).
export const FOES = {
  drone:   { hp: 3,   r: 11, score: 100,  drop: '' },
  weaver:  { hp: 5,   r: 12, score: 150,  drop: '' },
  dart:    { hp: 2,   r: 9,  score: 80,   drop: '' },
  turret:  { hp: 26,  r: 16, score: 600,  drop: 'p' },
  carrier: { hp: 90,  r: 26, score: 2500, drop: 'pb' },
};
// Bosses: phases run in order; each has hp and a time limit (seconds). Running out of time moves on without the phase bonus.
export const BOSSES = {
  warden: { name: '감시자', en: 'Warden', r: 30, phases: [{ hp: 160, time: 30, pat: 'fan' }, { hp: 200, time: 35, pat: 'spiral' }, { hp: 220, time: 40, pat: 'ringAim' }] },
  hydra:  { name: '히드라', en: 'Hydra', r: 34, phases: [{ hp: 220, time: 35, pat: 'spiral2' }, { hp: 240, time: 35, pat: 'wall' }, { hp: 280, time: 45, pat: 'flower' }] },
  sovereign: { name: '별의 군주', en: 'Star Sovereign', r: 38, phases: [{ hp: 260, time: 35, pat: 'ringAim' }, { hp: 300, time: 40, pat: 'rain' }, { hp: 320, time: 40, pat: 'spiral2' }, { hp: 360, time: 50, pat: 'flower' }] },
};

// Wave scripts: [second, kind, x (0..1 of width), count, gap seconds, option]. Built from small helpers so stages read well.
const line = (t, kind, x, n, gap = 0.35, o) => [t, kind, x, n, gap, o];
export const STAGES = [
  { id: 's1', name: '성운 입구', en: 'Nebula Gate', boss: 'warden', grade: { S: 100000, A: 80000, B: 55000 }, waves: [
    line(1, 'drone', 0.25, 5), line(3, 'drone', 0.75, 5), line(5.5, 'weaver', 0.5, 6, 0.5), line(8, 'dart', 0, 6, 0.25, 'ltr'),
    line(10, 'drone', 0.2, 4), line(10, 'drone', 0.8, 4), line(13, 'turret', 0.5, 1), line(17, 'weaver', 0.3, 5, 0.45), line(17.5, 'weaver', 0.7, 5, 0.45),
    line(21, 'dart', 1, 6, 0.25, 'rtl'), line(23, 'turret', 0.25, 1), line(23, 'turret', 0.75, 1), line(28, 'drone', 0.5, 8, 0.25),
    line(31, 'carrier', 0.5, 1), line(38, 'weaver', 0.5, 8, 0.35),
  ], bossAt: 44 },
  { id: 's2', name: '부서진 달', en: 'Broken Moon', boss: 'hydra', grade: { S: 108000, A: 85000, B: 60000 }, waves: [
    line(1, 'weaver', 0.3, 6, 0.4), line(1.5, 'weaver', 0.7, 6, 0.4), line(5, 'dart', 0, 8, 0.2, 'ltr'), line(6, 'dart', 1, 8, 0.2, 'rtl'),
    line(9, 'turret', 0.2, 1), line(9, 'turret', 0.8, 1), line(11, 'drone', 0.5, 10, 0.25), line(16, 'carrier', 0.3, 1),
    line(20, 'weaver', 0.8, 6, 0.35), line(22, 'turret', 0.5, 1), line(25, 'dart', 0, 8, 0.2, 'ltr'), line(25, 'dart', 1, 8, 0.2, 'rtl'),
    line(29, 'drone', 0.2, 6), line(29, 'drone', 0.8, 6), line(33, 'carrier', 0.7, 1), line(40, 'weaver', 0.5, 10, 0.3),
  ], bossAt: 47 },
  { id: 's3', name: '별의 왕좌', en: 'Star Throne', boss: 'sovereign', grade: { S: 120000, A: 95000, B: 70000 }, waves: [
    line(1, 'drone', 0.15, 6, 0.25), line(1, 'drone', 0.85, 6, 0.25), line(4, 'turret', 0.5, 1), line(6, 'weaver', 0.3, 8, 0.3), line(6, 'weaver', 0.7, 8, 0.3),
    line(10, 'carrier', 0.25, 1), line(12, 'carrier', 0.75, 1), line(16, 'dart', 0, 10, 0.18, 'ltr'), line(17, 'dart', 1, 10, 0.18, 'rtl'),
    line(20, 'turret', 0.2, 1), line(20, 'turret', 0.5, 1), line(20, 'turret', 0.8, 1), line(26, 'drone', 0.5, 12, 0.2),
    line(30, 'carrier', 0.5, 1), line(36, 'weaver', 0.2, 8, 0.3), line(36, 'weaver', 0.8, 8, 0.3), line(42, 'turret', 0.35, 1), line(42, 'turret', 0.65, 1),
  ], bossAt: 50 },
];

// Arcade run: the three stages back to back on one set of lives. Power, lives, bombs and score carry over; clearing a
// stage pays a bonus and tops bombs up to 3; reaching the scores in `extends` gives an extra life (max `maxLives`).
// Only the run has these rules — a single stage plays exactly as before.
export const RUN = { id: 'run', name: '아케이드 런', en: 'Arcade Run', stages: ['s1', 's2', 's3'], grade: { S: 300000, A: 230000, B: 160000 },
  extends: [120000, 260000], maxLives: 5, stageBonus: 5000, noMissStage: 10000, bombFloor: 3 };
/** Everything that can be started with newGame(id): the single stages, then the arcade run. Append only (see levels.js). */
export const MODES = [...STAGES.map((s) => s.id), RUN.id];

function stageSpawns(ST) {
  const spawns = [];
  for (const [t, kind, x, n, gap, o] of ST.waves) for (let i = 0; i < n; i++) spawns.push({ tick: Math.round((t + i * gap) * 60), kind, x, i, o });
  spawns.sort((a, b) => a.tick - b.tick);
  return spawns;
}
const stageSeed = (ST) => rng(ST.id.charCodeAt(1) * 7919);

export function newGame(stageId) {
  const run = stageId === RUN.id ? { index: 0, ext: 0, splits: [], missAt: 0, scoreAt: 0 } : null;
  const ST = STAGES.find((s) => s.id === (run ? RUN.stages[0] : stageId)); if (!ST) throw new Error('stage ' + stageId);
  return {
    stage: stageId, ST, run, t: 0, st: 0, rand: stageSeed(ST), spawns: stageSpawns(ST), si: 0, nextId: 1,
    p: { x: W / 2, y: H - 80, power: 1, lives: 3, bombs: 3, inv: 120, dead: 0, cool: 0 },
    shots: [], foes: [], bullets: [], items: [], boss: null,
    score: 0, graze: 0, kills: 0, misses: 0, bombsUsed: 0, phaseBonus: 0, prevBomb: false, bombT: 0,
    events: [], result: null,
  };
}

const enc = '0123456789abcdefghijklmnopqrstuvwxyz';
/** One tick's input as a code 0..35: dir*4 + focus*2 + bomb. */
export const codeOf = (dir, focus, bomb) => dir * 4 + (focus ? 2 : 0) + (bomb ? 1 : 0);
export const decodeInput = (c) => ({ dir: c >> 2, focus: !!(c & 2), bomb: !!(c & 1) });
/** Run-length proof: "<code char><count>" per run, comma separated (e.g. "0120,c45,e3"). */
export function encodeInputs(codes) {
  const out = []; let i = 0;
  while (i < codes.length) { let j = i; while (j < codes.length && codes[j] === codes[i]) j++; out.push(enc[codes[i]] + (j - i)); i = j; }
  return out.join(',');
}
export function decodeInputs(str, max = 200000) {
  const out = []; if (!str) return out;
  for (const tok of str.split(',')) {
    const c = enc.indexOf(tok[0]), n = Number(tok.slice(1));
    if (c < 0 || c > 35 || !Number.isInteger(n) || n < 1 || out.length + n > max) throw new Error('bad token ' + tok);
    for (let k = 0; k < n; k++) out.push(c);
  }
  return out;
}

function bullet(S, x, y, vx, vy, kind = 'b') { if (S.bullets.length < 900) S.bullets.push({ x, y, vx, vy, r: kind === 'big' ? 7 : 4, kind, grazed: false }); }
function aimed(S, x, y, speed, spread = 0, n = 1) {
  const dx = S.p.x - x, dy = S.p.y - y, l = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / l, uy = dy / l;
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? 0 : -spread / 2 + (spread * i) / (n - 1), c = cs(a), s = sn(a);
    bullet(S, x, y, (ux * c - uy * s) * speed, (ux * s + uy * c) * speed);
  }
}
function ring(S, x, y, n, speed, off = 0, kind) { for (let i = 0; i < n; i++) { const a = off + (TAU * i) / n; bullet(S, x, y, cs(a) * speed, sn(a) * speed, kind); } }

function spawnFoe(S, sp) {
  const F = FOES[sp.kind]; const f = { id: S.nextId++, kind: sp.kind, hp: F.hp, t: 0, x: sp.x * W, y: -20, x0: sp.x * W, vx: 0, vy: 0, i: sp.i, o: sp.o };
  if (sp.kind === 'dart') { f.y = 90 + (sp.i % 3) * 40; f.x = sp.o === 'rtl' ? W + 20 : -20; f.vx = sp.o === 'rtl' ? -230 : 230; }
  S.foes.push(f);
}
function moveFoe(S, f) {
  const dt = TICK; f.t++;
  if (f.kind === 'drone') { f.y += 95 * dt; f.x = f.x0 + (f.i % 2 ? 18 : -18) * sn(f.t / 30); }
  else if (f.kind === 'weaver') { f.y += 75 * dt; f.x = f.x0 + 70 * sn(f.t / 28 + f.i * 0.6); }
  else if (f.kind === 'dart') { f.x += f.vx * dt; f.y += 30 * dt; }
  else if (f.kind === 'turret') { if (f.t < 70) f.y += 120 * dt; else if (f.t > 430) f.y += 80 * dt; }
  else if (f.kind === 'carrier') { if (f.t < 120) f.y += 70 * dt; else if (f.t > 720) f.y += 50 * dt; else f.x = f.x0 + 50 * sn(f.t / 90); }
}
function fireFoe(S, f) {
  if (f.y < 0 || f.y > H - 140) return;
  if (f.kind === 'drone' && f.t === 50) aimed(S, f.x, f.y, 150);
  else if (f.kind === 'weaver' && f.t % 70 === 35) aimed(S, f.x, f.y, 130, 0.5, 3);
  else if (f.kind === 'turret' && f.t > 70 && f.t % 45 === 0) ring(S, f.x, f.y, 14, 115, f.t / 90);
  else if (f.kind === 'carrier' && f.t > 120) { if (f.t % 60 === 0) aimed(S, f.x, f.y, 160, 0.8, 5); if (f.t % 90 === 45) ring(S, f.x, f.y, 20, 90, f.t / 70, 'big'); }
}

function spawnBoss(S) {
  const B = BOSSES[S.ST.boss];
  S.boss = { kind: S.ST.boss, x: W / 2, y: -50, t: 0, phase: 0, hp: B.phases[0].hp, pt: 0, a: 0, dead: false };
  S.events.push({ boss: 'enter' });
}
function bossFire(S, b) {
  const P = BOSSES[b.kind].phases[b.phase], t = b.pt;
  if (t < 60) return;
  switch (P.pat) {
    case 'fan': if (t % 40 === 0) aimed(S, b.x, b.y, 170, 1.0, 7); if (t % 120 === 60) ring(S, b.x, b.y, 16, 100, t / 50); break;
    case 'spiral': if (t % 4 === 0) { b.a += 0.37; bullet(S, b.x, b.y, cs(b.a) * 140, sn(b.a) * 140); bullet(S, b.x, b.y, cs(b.a + PI) * 140, sn(b.a + PI) * 140); } break;
    case 'spiral2': if (t % 5 === 0) { b.a += 0.29; for (let k = 0; k < 4; k++) { const a = b.a + (k * TAU) / 4; bullet(S, b.x, b.y, cs(a) * 125, sn(a) * 125); } } if (t % 100 === 50) aimed(S, b.x, b.y, 200, 0.3, 3); break;
    case 'ringAim': if (t % 50 === 0) ring(S, b.x, b.y, 22, 110, t / 37); if (t % 50 === 25) aimed(S, b.x, b.y, 190, 0.25, 3); break;
    case 'wall': if (t % 34 === 0) { const gap = 40 + 280 * S.rand(); for (let x = 10; x < W; x += 22) if (Math.abs(x - gap) > 34) bullet(S, x, b.y + 20, 0, 120); } if (t % 80 === 40) aimed(S, b.x, b.y, 160, 0.6, 5); break;
    case 'flower': if (t % 18 === 0) { b.a += 0.21; ring(S, b.x, b.y, 10, 120, b.a); ring(S, b.x, b.y, 10, 80, -b.a, 'big'); } break;
    case 'rain': if (t % 6 === 0) bullet(S, 10 + (W - 20) * S.rand(), -5, (S.rand() - 0.5) * 40, 110 + 70 * S.rand()); if (t % 70 === 0) ring(S, b.x, b.y, 18, 120, t / 40); break;
  }
}
function bossMove(S, b) {
  b.t++; b.pt++;
  if (b.t < 120) { b.y += 1.2; return; }
  b.x = W / 2 + 90 * sn(b.t / 140); b.y = 110 + 18 * sn(b.t / 75);
}
function bossHit(S, b, dmg) {
  if (b.t < 120 || b.dead) return; b.hp -= dmg;
  if (b.hp <= 0) nextPhase(S, b, true);
}
function nextPhase(S, b, killed) {
  const B = BOSSES[b.kind];
  let bonus = 0;
  if (killed) { bonus = Math.max(0, Math.round((B.phases[b.phase].time * 60 - b.pt) / 60)) * 300 + 3000; S.score += bonus; S.phaseBonus += bonus; }
  cancelBullets(S, true);
  S.events.push({ phase: b.phase, killed, bonus });
  b.phase++; b.pt = 0;
  if (b.phase >= B.phases.length) { b.dead = true; S.score += 20000; S.events.push({ boss: 'down', x: b.x, y: b.y }); for (let i = 0; i < 12; i++) S.items.push({ x: b.x + (i % 4 - 1.5) * 20, y: b.y + ((i / 4) | 0) * 16, vy: -60, kind: 's' }); }
  else b.hp = B.phases[b.phase].hp;
}
/** Turn enemy bullets into star items (bomb, phase break): each is worth points when collected. */
function cancelBullets(S, toStars) {
  for (const q of S.bullets) if (toStars && S.items.length < 300) S.items.push({ x: q.x, y: q.y, vy: -40, kind: 'm' });
  S.bullets.length = 0;
}

function shotPattern(p, focus) {
  const lv = p.power, out = [];
  const spread = focus ? 0.04 : 0.16;
  const n = [0, 2, 3, 4, 5][lv];
  for (let i = 0; i < n; i++) {
    const k = n === 1 ? 0 : i - (n - 1) / 2;
    const vx = sn(k * spread) * 900, vy = -cs(k * spread) * 900;
    out.push([p.x + k * (focus ? 5 : 9), p.y - 10, vx, vy]);
  }
  return out;
}

function hitPlayer(S) {
  const p = S.p; p.lives--; S.misses++; p.power = Math.max(1, p.power - 1); p.inv = 150; S.events.push({ miss: true, x: p.x, y: p.y });
  cancelBullets(S, false);
  if (p.lives < 0) end(S, false);
}
function end(S, won) {
  if (S.result) return;
  const p = S.p, lives = Math.max(0, p.lives);
  if (won) S.score += lives * 8000 + p.bombs * 2500 + (S.misses === 0 ? 15000 : 0);
  const G = S.run ? RUN.grade : S.ST.grade, score = S.score;
  if (S.run && !won) S.run.splits.push({ stage: S.ST.id, score: score - S.run.scoreAt, misses: S.misses - S.run.missAt, cleared: false });
  S.result = { won, score, ...(S.run ? { stages: S.run.index + (won ? 1 : 0), splits: S.run.splits.slice(), extends: S.run.ext } : {}), grade: !won ? 'C' : score >= G.S ? 'S' : score >= G.A ? 'A' : score >= G.B ? 'B' : 'C', lives, bombs: p.bombs, misses: S.misses, graze: S.graze, kills: S.kills, phaseBonus: S.phaseBonus, ticks: S.t };
}

/** The boss of the current stage is down and its items have settled. A single stage ends here; a run moves on. */
function stageDone(S) {
  const R = S.run;
  if (!R) return end(S, true);
  const noMiss = S.misses === R.missAt, bonus = RUN.stageBonus + (noMiss ? RUN.noMissStage : 0);
  S.score += bonus;
  R.splits.push({ stage: S.ST.id, score: S.score - R.scoreAt, misses: S.misses - R.missAt, cleared: true });
  if (R.index + 1 >= RUN.stages.length) return end(S, true);
  R.index++; R.missAt = S.misses; R.scoreAt = S.score;
  const ST = STAGES.find((s) => s.id === RUN.stages[R.index]);
  S.ST = ST; S.st = 0; S.rand = stageSeed(ST); S.spawns = stageSpawns(ST); S.si = 0; S.boss = null;
  S.foes.length = 0; S.bullets.length = 0; S.bombT = 0;
  S.p.bombs = Math.max(S.p.bombs, RUN.bombFloor); S.p.inv = Math.max(S.p.inv, 120);
  S.events.push({ stage: R.index, bonus, noMiss });
}
/** Run only: an extra life each time the score passes the next mark (2,000 points instead when lives are full). */
function checkExtend(S) {
  const R = S.run;
  while (R && R.ext < RUN.extends.length && S.score >= RUN.extends[R.ext]) {
    R.ext++;
    if (S.p.lives < RUN.maxLives) S.p.lives++; else S.score += 2000;
    S.events.push({ extend: true, x: S.p.x, y: S.p.y });
  }
}

/** Advance one tick with this tick's input code. Returns false once the run has ended. */
export function step(S, code) {
  if (S.result) return false;
  S.events.length = 0; S.t++; S.st++;
  const { dir, focus, bomb } = decodeInput(code), p = S.p;
  // player
  const [dx, dy] = DIRS[dir] || DIRS[0], diag = dx && dy ? D : 1, sp = (focus ? PLAYER.focus : PLAYER.speed) * TICK * diag;
  p.x = Math.max(8, Math.min(W - 8, p.x + dx * sp)); p.y = Math.max(16, Math.min(H - 12, p.y + dy * sp));
  if (p.inv > 0) p.inv--;
  if (bomb && !S.prevBomb && p.bombs > 0 && S.bombT === 0) {
    p.bombs--; S.bombsUsed++; S.bombT = 90; p.inv = Math.max(p.inv, 120); cancelBullets(S, true); S.events.push({ bomb: true, x: p.x, y: p.y });
    for (const f of S.foes) if (f.y > 0) f.hp -= 25;
    if (S.boss && !S.boss.dead) bossHit(S, S.boss, 30);
  }
  S.prevBomb = bomb; if (S.bombT > 0) { S.bombT--; if (S.bombT % 10 === 0) S.bullets.length = 0; }
  // player shots
  if (p.cool > 0) p.cool--; else { p.cool = 4; for (const s of shotPattern(p, focus)) S.shots.push({ x: s[0], y: s[1], vx: s[2], vy: s[3] }); }
  for (const s of S.shots) { s.x += s.vx * TICK; s.y += s.vy * TICK; }
  // spawns
  while (S.si < S.spawns.length && S.spawns[S.si].tick <= S.st) spawnFoe(S, S.spawns[S.si++]);
  if (!S.boss && S.st >= S.ST.bossAt * 60) spawnBoss(S);
  // foes
  for (const f of S.foes) { moveFoe(S, f); fireFoe(S, f); }
  const b = S.boss;
  if (b && !b.dead) {
    bossMove(S, b); bossFire(S, b);
    if (b.pt >= BOSSES[b.kind].phases[b.phase].time * 60) nextPhase(S, b, false);
  }
  // shots vs foes / boss
  for (const s of S.shots) {
    if (s.y < -20) { s.dead = true; continue; }
    for (const f of S.foes) { const R = FOES[f.kind].r; if (f.hp > 0 && f.y > -10 && Math.abs(s.x - f.x) < R && Math.abs(s.y - f.y) < R) { f.hp--; s.dead = true; break; } }
    if (!s.dead && b && !b.dead && b.t >= 120) { const R = BOSSES[b.kind].r; if (Math.abs(s.x - b.x) < R && Math.abs(s.y - b.y) < R) { s.dead = true; bossHit(S, b, 1); } }
  }
  S.shots = S.shots.filter((s) => !s.dead);
  // foes dying / leaving
  for (const f of S.foes) {
    if (f.hp <= 0) {
      const F = FOES[f.kind]; S.score += F.score; S.kills++; S.events.push({ kill: f.kind, x: f.x, y: f.y });
      for (const k of F.drop) S.items.push({ x: f.x + (k === 'b' ? 12 : 0), y: f.y, vy: -90, kind: k });
      if (f.kind === 'drone' && f.i === 4) S.items.push({ x: f.x, y: f.y, vy: -90, kind: 'p' });
      f.gone = true;
    } else if (f.y > H + 40 || f.x < -60 || f.x > W + 60) f.gone = true;
  }
  S.foes = S.foes.filter((f) => !f.gone);
  // bullets: move, graze, hit
  for (const q of S.bullets) {
    q.x += q.vx * TICK; q.y += q.vy * TICK;
    if (q.x < -20 || q.x > W + 20 || q.y < -30 || q.y > H + 20) { q.dead = true; continue; }
    const ex = q.x - p.x, ey = q.y - p.y, d2 = ex * ex + ey * ey, hr = q.r + PLAYER.r;
    if (p.inv === 0 && d2 < hr * hr) { q.dead = true; hitPlayer(S); if (S.result) return false; break; }
    if (!q.grazed && d2 < PLAYER.graze * PLAYER.graze) { q.grazed = true; S.graze++; S.score += 20; S.events.push({ graze: true, x: q.x, y: q.y }); }
  }
  S.bullets = S.bullets.filter((q) => !q.dead);
  // body contact with foes
  if (p.inv === 0) for (const f of S.foes) { const R = FOES[f.kind].r * 0.7; if (Math.abs(f.x - p.x) < R && Math.abs(f.y - p.y) < R) { hitPlayer(S); if (S.result) return false; break; } }
  // items
  const collectAll = p.y < PLAYER.collectLine;
  for (const it of S.items) {
    if (collectAll || it.homing) { it.homing = true; const ex = p.x - it.x, ey = p.y - it.y, l = Math.sqrt(ex * ex + ey * ey) || 1; it.x += (ex / l) * 520 * TICK; it.y += (ey / l) * 520 * TICK; }
    else { it.vy = Math.min(110, it.vy + 180 * TICK); it.y += it.vy * TICK; }
    const ex = it.x - p.x, ey = it.y - p.y;
    if (ex * ex + ey * ey < PLAYER.pickup * PLAYER.pickup) {
      it.got = true;
      if (it.kind === 'p') { if (p.power < 4) p.power++; else S.score += 1000; }
      else if (it.kind === 'b') { if (p.bombs < 5) p.bombs++; else S.score += 2000; }
      else if (it.kind === 's') S.score += 1500;
      else S.score += 30;
      S.events.push({ item: it.kind, x: it.x, y: it.y });
    } else if (it.y > H + 20) it.got = true;
  }
  S.items = S.items.filter((it) => !it.got);
  // stage end: boss down and its items settled (or 4 s), the run ends as a win
  if (b && b.dead) { b.after = (b.after || 0) + 1; if (b.after > 240 || (b.after > 60 && !S.items.length)) stageDone(S); }
  if (S.run && !S.result) checkExtend(S);
  return !S.result;
}

/** Continue after game over (paid continue): the run is marked unranked and never reported. */
export function continueRun(S) {
  if (!S.result || S.result.won) return false;
  if (S.run) S.run.splits.pop();   // the unfinished stage's split is written again when the run ends
  S.result = null; S.unranked = true; S.p.lives = 2; S.p.bombs = 3; S.p.inv = 180; S.bullets.length = 0;
  return true;
}
