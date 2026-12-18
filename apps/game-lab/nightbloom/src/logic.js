// NIGHTBLOOM — rules of an original survival action game: a lantern keeper walks a night garden while weapons fire on
// their own; creatures come in growing waves; gems give experience and each level offers 3 upgrades; at the end of the
// night the boss comes. Pure and deterministic: 30 Hz ticks, a seeded generator, and only + − × ÷ / floor / sqrt
// (sin/cos come from our own series), so the same input list gives the same night in every JS engine.
// Input per tick: 0 stand · 1..8 move (1 up, clockwise) · while a level-up is open, 9/10/11 pick option 1/2/3.
export const TICK = 1 / 30;
export const ARENA = 1400;   // the garden has no walls: the keeper starts at (ARENA/2, ARENA/2) and the ground repeats
const PI = 3.141592653589793, TAU = 2 * PI, D = 0.7071067811865476;
export function sn(a) {
  a -= TAU * Math.floor(a / TAU); if (a > PI) a -= TAU;
  if (a > PI / 2) a = PI - a; else if (a < -PI / 2) a = -PI - a;
  const a2 = a * a; return a * (1 - (a2 / 6) * (1 - (a2 / 20) * (1 - (a2 / 42) * (1 - (a2 / 72) * (1 - a2 / 110)))));
}
export const cs = (a) => sn(a + PI / 2);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const DIRS = [[0, 0], [0, -1], [D, -D], [1, 0], [D, D], [0, 1], [-D, D], [-1, 0], [-D, -D]];

// ---- weapons and charms (max level 5). Numbers per level index 0..4 ----
export const WEAPONS = {
  spark:  { name: '불티 지팡이', en: 'Spark Wand',    icon: '✦', about: '가장 가까운 적에게 불티를 쏩니다', aboutEn: 'Shoots sparks at the nearest foe', dmg: [10, 12, 14, 16, 20], cd: [0.8, 0.7, 0.65, 0.6, 0.5], n: [1, 1, 2, 2, 3] },
  aura:   { name: '등불 후광', en: 'Lantern Halo',   icon: '◎', about: '주변의 적을 계속 태웁니다', aboutEn: 'Keeps burning foes around you', dmg: [5, 6, 7, 9, 11], cd: [0.5, 0.5, 0.45, 0.45, 0.4], r: [62, 72, 82, 92, 104] },
  moths:  { name: '달나방', en: 'Moon Moths',        icon: '❋', about: '나방이 주위를 돌며 부딪칩니다', aboutEn: 'Moths circle you and strike', dmg: [9, 11, 13, 15, 18], n: [2, 3, 3, 4, 5], r: [70, 74, 80, 86, 92] },
  thorns: { name: '가시 폭발', en: 'Thorn Burst',    icon: '✶', about: '사방으로 가시를 날립니다', aboutEn: 'Throws thorns in every direction', dmg: [12, 14, 16, 18, 22], cd: [3, 2.7, 2.4, 2.2, 1.9], n: [8, 10, 12, 14, 16] },
  comet:  { name: '혜성', en: 'Comet',               icon: '☄', about: '무작위 적 위에 혜성이 떨어집니다', aboutEn: 'Drops a comet on a random foe', dmg: [28, 34, 40, 48, 60], cd: [2.6, 2.4, 2.2, 2.0, 1.7], r: [70, 76, 82, 90, 100] },
};
export const CHARMS = {
  boots:  { name: '바람 장화', en: 'Wind Boots',   icon: '➶', about: '이동 속도 +10%', aboutEn: 'Move speed +10%' },
  heart:  { name: '꽃 심장', en: 'Bloom Heart',    icon: '❤', about: '최대 체력 +20, 초당 회복 +0.3', aboutEn: 'Max HP +20, regen +0.3/s' },
  magnet: { name: '이슬 자석', en: 'Dew Magnet',   icon: '◇', about: '줍는 범위 +40%', aboutEn: 'Pickup range +40%' },
  ember:  { name: '불씨 심지', en: 'Ember Wick',   icon: '♨', about: '모든 피해 +10%', aboutEn: 'All damage +10%' },
  hands:  { name: '빠른 손', en: 'Quick Hands',     icon: '✋', about: '재사용 대기 −8%', aboutEn: 'Cooldowns −8%' },
};
export const MAX_LV = 5, MAX_WEAPONS = 4, MAX_CHARMS = 4;
// ---- evolutions: a weapon at max level whose paired charm is owned can bloom into its final form. The form is always
// offered first at the next level-up (never left to luck) and replaces the weapon's numbers with the ones below. ----
export const EVOLVES = {
  spark:  { charm: 'hands',  name: '새벽별 지팡이', en: 'Daystar Wand',   icon: '✹', about: '불티 5발, 적 3마리를 꿰뚫습니다', aboutEn: '5 sparks that pierce 3 foes', dmg: 24, cd: 0.45, n: 5, pierce: 3 },
  aura:   { charm: 'heart',  name: '해맞이 후광', en: 'Sunrise Halo',     icon: '❂', about: '더 넓고 뜨겁게 — 적을 태울 때마다 체력 +0.5', aboutEn: 'Wider and hotter — heals 0.5 HP each time it burns foes', dmg: 16, cd: 0.4, r: 132, heal: 0.5 },
  moths:  { charm: 'boots',  name: '은하 나방', en: 'Galaxy Moths',       icon: '✺', about: '나방 8마리가 더 넓게, 더 자주 부딪칩니다', aboutEn: '8 moths on a wider orbit that strike more often', dmg: 26, n: 8, r: 112, hitCd: 0.35 },
  thorns: { charm: 'ember',  name: '불가시 폭풍', en: 'Emberthorn Storm', icon: '❉', about: '가시 20개가 멀리 날아가 6마리를 꿰뚫습니다', aboutEn: '20 thorns that fly far and pierce 6 foes', dmg: 30, cd: 1.7, n: 20, pierce: 6, life: 1.3 },
  comet:  { charm: 'magnet', name: '유성우', en: 'Meteor Shower',         icon: '☼', about: '혜성 3개가 한꺼번에 떨어집니다', aboutEn: 'Three comets fall at once', dmg: 70, cd: 1.6, r: 110, n: 3 },
};
/** A weapon can bloom when it is at max level, not evolved yet, and its paired charm is owned (any level). */
export const canEvolve = (S, k) => !!EVOLVES[k] && S.weapons[k] === MAX_LV && !S.evolved[k] && (S.charms[EVOLVES[k].charm] || 0) > 0;
/** The numbers a weapon uses right now (its level row, or the evolved form). */
export function weaponStats(S, k) {
  const W = WEAPONS[k], L = (S.weapons[k] || 1) - 1, E = S.evolved[k] ? EVOLVES[k] : null, at = (f, d) => (E && E[f] != null ? E[f] : W[f] ? W[f][L] : d);
  return { dmg: at('dmg', 0), cd: at('cd', 0), n: at('n', 1), r: at('r', 0), pierce: E && E.pierce ? E.pierce : k === 'thorns' ? 3 : 1, life: E && E.life ? E.life : k === 'thorns' ? 0.9 : 1.4, hitCd: E && E.hitCd ? E.hitCd : 0.5, heal: E && E.heal ? E.heal : 0, evo: !!E };
}

// ---- creatures ----
export const FOES = {
  bat:    { hp: 8,   speed: 92, r: 9,  dmg: 5,  xp: 1, color: '#9a7aff' },
  shade:  { hp: 18,  speed: 62, r: 12, dmg: 8,  xp: 2, color: '#5a6a9a' },
  golem:  { hp: 70,  speed: 40, r: 18, dmg: 14, xp: 6, color: '#8a7a5a' },
  wisp:   { hp: 14,  speed: 80, r: 10, dmg: 6,  xp: 2, color: '#5affd1' },
  elite:  { hp: 360, speed: 52, r: 24, dmg: 12, xp: 30, color: '#ff5a7a' },
  boss:   { hp: 4200, speed: 50, r: 40, dmg: 25, xp: 0, color: '#ffd35a' },
};
// Nights: spawn rate per second by minute, the mix of creatures, how much tougher they get, and the boss.
export const NIGHTS = [
  { id: 'n1', name: '달빛 정원', en: 'Moonlit Garden', minutes: 4, hpMul: 1, rate: [1.2, 2.2, 3.2, 4.2], mix: [['bat', 5], ['shade', 4], ['golem', 1]], boss: { name: '밤의 어머니', en: 'Night Mother', hp: 1.0 }, grade: { S: 16000, A: 12000, B: 8000 } },
  { id: 'n2', name: '잿빛 숲', en: 'Ash Grove', minutes: 4, hpMul: 1.2, rate: [1.6, 2.8, 3.8, 5.0], mix: [['bat', 4], ['shade', 4], ['wisp', 3], ['golem', 2]], boss: { name: '재의 사슴', en: 'Ash Stag', hp: 1.2 }, grade: { S: 19000, A: 14500, B: 10000 } },
  { id: 'n3', name: '별 늪', en: 'Star Marsh', minutes: 5, hpMul: 1.4, rate: [1.8, 2.8, 3.8, 4.8, 5.6], mix: [['bat', 3], ['shade', 4], ['wisp', 4], ['golem', 3]], boss: { name: '늪의 왕관', en: 'Marsh Crown', hp: 1.5 }, grade: { S: 25000, A: 19000, B: 13000 } },
];
export const BOSS_ENRAGE = 90, BOSS_DAWN = 180;   // seconds after the boss enters: it gets angry, then dawn ends the night (a loss)
const FOE_CAP = 240, SHOT_CAP = 160, GEM_CAP = 260;

export function newGame(nightId) {
  const N = NIGHTS.find((n) => n.id === nightId); if (!N) throw new Error('night ' + nightId);
  return {
    night: N.id, N, t: 0, rand: rng(nightId.charCodeAt(1) * 104729), nextId: 1, spawnAcc: 0,
    p: { x: ARENA / 2, y: ARENA / 2, hp: 100, max: 100, inv: 0, face: 0 },
    weapons: { spark: 1 }, charms: {}, cd: { spark: 0.5, aura: 0, thorns: 0, comet: 0 }, orbitA: 0,
    foes: [], shots: [], gems: [], blasts: [], bolts: [], bossCd: 3,
    level: 1, xp: 0, need: 5, offer: null, queue: 0,
    evolved: {}, dmgBy: {}, kills: 0, dmgDealt: 0, boss: null, events: [], result: null,
  };
}

// ---- input proof (run-length, like STARFALL) ----
const enc = '0123456789abcdefghijklmnopqrstuvwxyz';
export function encodeInputs(codes) { const out = []; let i = 0; while (i < codes.length) { let j = i; while (j < codes.length && codes[j] === codes[i]) j++; out.push(enc[codes[i]] + (j - i)); i = j; } return out.join(','); }
export function decodeInputs(str, max = 30 * 60 * 8) {
  const out = []; if (!str) return out;
  for (const tok of str.split(',')) { const c = enc.indexOf(tok[0]), n = Number(tok.slice(1)); if (c < 0 || c > 11 || !Number.isInteger(n) || n < 1 || out.length + n > max) throw new Error('bad token ' + tok); for (let k = 0; k < n; k++) out.push(c); }
  return out;
}

// ---- derived stats ----
const lv = (S, k) => S.weapons[k] || 0;
export function stats(S) {
  const c = S.charms;
  return { speed: 120 * (1 + 0.1 * (c.boots || 0)), pickup: 72 * (1 + 0.4 * (c.magnet || 0)), dmg: 1 + 0.1 * (c.ember || 0), cd: 1 - 0.08 * (c.hands || 0), regen: 0.3 * (c.heart || 0) };
}
/** The upgrades that can still be taken: ready evolutions first, weapons/charms below max, new ones while there are free slots. */
export function upgradePool(S) {
  const out = [];
  for (const k of Object.keys(S.weapons)) if (canEvolve(S, k)) out.push({ kind: 'e', k });
  for (const k of Object.keys(WEAPONS)) if (lv(S, k) ? lv(S, k) < MAX_LV : Object.keys(S.weapons).length < MAX_WEAPONS) out.push({ kind: 'w', k });
  for (const k of Object.keys(CHARMS)) if ((S.charms[k] || 0) ? S.charms[k] < MAX_LV : Object.keys(S.charms).length < MAX_CHARMS) out.push({ kind: 'c', k });
  return out;
}
function openLevelUp(S) {
  const pool = upgradePool(S);
  if (!pool.length) { S.p.hp = Math.min(S.p.max, S.p.hp + 30); return; }
  const pick = [];
  while (pick.length < 3 && pool.length && pool[0].kind === 'e') pick.push(pool.shift());   // a ready evolution is always on the table
  while (pick.length < 3 && pool.length) pick.push(pool.splice(Math.floor(S.rand() * pool.length), 1)[0]);
  S.offer = pick; S.events.push({ levelUp: S.level });
}
function take(S, o) {
  if (o.kind === 'e') { if (!canEvolve(S, o.k)) return; S.evolved[o.k] = true; S.cd[o.k] = 0; S.events.push({ evolve: o.k, x: S.p.x, y: S.p.y }); }
  else if (o.kind === 'w') { S.weapons[o.k] = lv(S, o.k) + 1; if (S.cd[o.k] == null) S.cd[o.k] = 0; }
  else { S.charms[o.k] = (S.charms[o.k] || 0) + 1; if (o.k === 'heart') { S.p.max += 20; S.p.hp += 20; } }
  S.events.push({ took: o });
}

// ---- spawning ----
function spawn(S, kind, mul = 1) {
  if (S.foes.length >= FOE_CAP && kind !== 'boss' && kind !== 'elite') return;
  const a = S.rand() * TAU, r = 520 + S.rand() * 80, F = FOES[kind];
  const x = S.p.x + cs(a) * r, y = S.p.y + sn(a) * r;
  const hp = Math.round(kind === 'boss' ? F.hp * mul : F.hp * S.N.hpMul * mul * (1 + S.t / (30 * 60 * 6)));
  S.foes.push({ id: S.nextId++, kind, x, y, hp, max: hp, hitCd: 0, slow: 0, zig: S.rand() * TAU });
}
function spawnTick(S) {
  const sec = S.t / 30, min = Math.floor(sec / 60), N = S.N;
  if (min >= N.minutes && !S.boss) { spawn(S, 'boss', N.boss.hp); S.boss = S.foes[S.foes.length - 1]; S.bossAt = S.t; S.events.push({ boss: 'enter' }); }
  S.spawnAcc += N.rate[Math.min(min, N.rate.length - 1)] * (S.boss ? 0.5 : 1) * TICK;   // the boss brings a thinner escort
  const total = N.mix.reduce((a, m) => a + m[1], 0);
  while (S.spawnAcc >= 1) {
    S.spawnAcc--; let r = S.rand() * total;
    for (const [k, w] of N.mix) { if ((r -= w) < 0) { spawn(S, k); break; } }
  }
  if (!S.boss && S.t % (30 * 60) === 30 * 45) { spawn(S, 'elite'); S.events.push({ elite: true }); }   // one elite at 0:45 of every minute
}

// ---- damage ----
function hurt(S, f, dmg, from) {
  if (f.hp <= 0) return; const d = Math.round(dmg * stats(S).dmg); f.hp -= d; S.dmgDealt += d; S.dmgBy[from] = (S.dmgBy[from] || 0) + d;
  S.events.push({ hit: from, x: f.x, y: f.y, d, foe: f.kind });
  if (f.hp <= 0) {
    S.kills++; S.events.push({ kill: f.kind, x: f.x, y: f.y });
    if (f.kind === 'boss') { S.bossDown = S.t; return; }
    const F = FOES[f.kind];
    if (S.gems.length < GEM_CAP) S.gems.push({ x: f.x, y: f.y, xp: F.xp });
    else { const g = S.gems[S.gems.length - 1]; g.xp += F.xp; }   // too many gems: merge into the newest
    if (f.kind === 'elite') S.gems.push({ x: f.x + 12, y: f.y, xp: 0, heal: 40 });
  }
}
function nearest(S, x, y, maxD = 1e9) { let best = null, bd = maxD * maxD; for (const f of S.foes) { const dx = f.x - x, dy = f.y - y, d = dx * dx + dy * dy; if (f.hp > 0 && d < bd) { bd = d; best = f; } } return best; }
function fireWeapons(S) {
  const p = S.p, st = stats(S);
  for (const k of Object.keys(S.weapons)) {
    const W = weaponStats(S, k);
    if (k === 'moths') continue;
    S.cd[k] -= TICK; if (S.cd[k] > 0) continue; S.cd[k] = W.cd * st.cd;
    if (k === 'spark') {
      const f = nearest(S, p.x, p.y, 420); if (!f) { S.cd[k] = 0.1; continue; }
      const dx = f.x - p.x, dy = f.y - p.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
      for (let i = 0; i < W.n; i++) { const a = (i - (W.n - 1) / 2) * 0.18, c = cs(a), s = sn(a), ux = dx / l, uy = dy / l; if (S.shots.length < SHOT_CAP) S.shots.push({ k, x: p.x, y: p.y, vx: (ux * c - uy * s) * 360, vy: (ux * s + uy * c) * 360, life: W.life, dmg: W.dmg, pierce: W.pierce, evo: W.evo }); }
      S.events.push({ fire: k });
    } else if (k === 'aura') {
      const r = W.r; let burned = false; for (const f of S.foes) { const dx = f.x - p.x, dy = f.y - p.y; if (dx * dx + dy * dy < (r + FOES[f.kind].r) ** 2) { hurt(S, f, W.dmg, k); burned = true; } }
      if (burned && W.heal) p.hp = Math.min(p.max, p.hp + W.heal);
    } else if (k === 'thorns') {
      const n = W.n, off = S.t * 0.07; for (let i = 0; i < n; i++) { const a = off + (TAU * i) / n; if (S.shots.length < SHOT_CAP) S.shots.push({ k, x: p.x, y: p.y, vx: cs(a) * 300, vy: sn(a) * 300, life: W.life, dmg: W.dmg, pierce: W.pierce, evo: W.evo }); }
      S.events.push({ fire: k });
    } else if (k === 'comet') {
      const near = S.foes.filter((f) => f.hp > 0 && Math.abs(f.x - p.x) < 300 && Math.abs(f.y - p.y) < 240);
      if (!near.length) { S.cd[k] = 0.2; continue; }
      for (let i = 0; i < W.n; i++) { const f = near[Math.floor(S.rand() * near.length)]; S.blasts.push({ x: f.x, y: f.y, t: 0.35 + i * 0.12, r: W.r, dmg: W.dmg }); S.events.push({ comet: true, x: f.x, y: f.y }); }
    }
  }
  // moths: fixed orbit, each foe can be struck by moths every 0.5 s
  if (S.weapons.moths) {
    const W = weaponStats(S, 'moths'); S.orbitA += 3.2 * TICK;
    for (let i = 0; i < W.n; i++) {
      const a = S.orbitA + (TAU * i) / W.n, mx = p.x + cs(a) * W.r, my = p.y + sn(a) * W.r;
      for (const f of S.foes) { const R = FOES[f.kind].r + 9; if (f.hitCd <= 0 && Math.abs(f.x - mx) < R && Math.abs(f.y - my) < R) { hurt(S, f, W.dmg, 'moths'); f.hitCd = W.hitCd; } }
    }
  }
}

function end(S, won) {
  if (S.result) return;
  const sec = Math.floor(S.t / 30), hp = Math.max(0, Math.round(S.p.hp));
  const fast = won && S.bossAt != null ? Math.max(0, 120 - Math.floor((S.t - S.bossAt) / 30)) * 20 : 0;   // a quick boss kill is worth up to 2400
  const score = S.kills * 10 + Math.round(S.dmgDealt / 20) + (S.level - 1) * 100 + (won ? 2500 + hp * 15 + fast : 0);
  const G = S.N.grade;
  S.result = { won, score, grade: !won ? 'C' : score >= G.S ? 'S' : score >= G.A ? 'A' : score >= G.B ? 'B' : 'C', kills: S.kills, level: S.level, seconds: sec, hp, evolved: Object.keys(S.evolved).length, dmgBy: { ...S.dmgBy } };
}

/** One tick. Returns false once the night has ended. While a level-up is open only the pick codes 9..11 count. */
export function step(S, code) {
  if (S.result) return false;
  S.events.length = 0;
  if (S.offer) {   // the night waits while the keeper chooses
    if (code >= 9 && code <= 11 && S.offer[code - 9]) { take(S, S.offer[code - 9]); S.offer = null; if (S.queue > 0) { S.queue--; openLevelUp(S); } }
    return true;
  }
  S.t++;
  const p = S.p, st = stats(S), [dx, dy] = DIRS[code] || DIRS[0];
  if (code >= 1 && code <= 8) { p.x += dx * st.speed * TICK; p.y += dy * st.speed * TICK; if (dx) p.face = dx; }
  if (p.inv > 0) p.inv -= TICK;
  p.hp = Math.min(p.max, p.hp + st.regen * TICK);
  spawnTick(S);
  // creatures walk to the keeper (wisps weave); a coarse grid keeps them from stacking into one dot
  const grid = new Map(), cell = 28;
  for (const f of S.foes) {
    const F = FOES[f.kind]; let ex = p.x - f.x, ey = p.y - f.y; const l = Math.sqrt(ex * ex + ey * ey) || 1; ex /= l; ey /= l;
    let vx = ex, vy = ey;
    if (f.kind === 'wisp') { const w = sn(S.t / 9 + f.zig) * 0.8; vx = ex - ey * w; vy = ey + ex * w; }
    const sp = F.speed * (1 + S.t / (30 * 60 * 10)) * (f.angry ? 1.6 : 1); f.x += vx * sp * TICK; f.y += vy * sp * TICK;
    if (f.hitCd > 0) f.hitCd -= TICK;
    const key = Math.floor(f.x / cell) * 1000 + Math.floor(f.y / cell), c = grid.get(key); if (c) c.push(f); else grid.set(key, [f]);
  }
  for (const list of grid.values()) for (let i = 1; i < list.length; i++) { const a = list[i], b = list[i - 1], ex = a.x - b.x, ey = a.y - b.y, l = Math.sqrt(ex * ex + ey * ey) || 1, push = Math.min(4, (FOES[a.kind].r + FOES[b.kind].r - l) * 0.5); if (push > 0) { a.x += (ex / l) * push; a.y += (ey / l) * push; } }
  // the boss throws rings of seeds (and aimed fans below half health); seeds hurt the keeper
  const B = S.boss;
  if (B && B.hp > 0) {
    const fight = (S.t - S.bossAt) / 30, angry = fight >= BOSS_ENRAGE;
    if (fight >= BOSS_DAWN) { S.events.push({ dawn: true }); end(S, false); return false; }
    if (angry && !B.angry) { B.angry = true; S.events.push({ enrage: true, x: B.x, y: B.y }); }
    S.bossCd -= TICK;
    if (S.bossCd <= 0) {
      const half = B.hp < B.max / 2, n = half ? 18 : 14, off = S.rand() * TAU;
      for (let i = 0; i < n; i++) { const a = off + (TAU * i) / n; S.bolts.push({ x: B.x, y: B.y, vx: cs(a) * 130, vy: sn(a) * 130, life: 6 }); }
      if (half) { const ex = p.x - B.x, ey = p.y - B.y, l = Math.sqrt(ex * ex + ey * ey) || 1; for (const k of [-0.25, 0, 0.25]) { const c = cs(k), s2 = sn(k), ux = ex / l, uy = ey / l; S.bolts.push({ x: B.x, y: B.y, vx: (ux * c - uy * s2) * 190, vy: (ux * s2 + uy * c) * 190, life: 5 }); } }
      S.bossCd = (half ? 1.8 : 2.4) * (angry ? 0.6 : 1); S.events.push({ bossFire: true, x: B.x, y: B.y });
    }
  }
  for (const b of S.bolts) {
    b.x += b.vx * TICK; b.y += b.vy * TICK; b.life -= TICK;
    const ex = b.x - p.x, ey = b.y - p.y;
    if (p.inv <= 0 && ex * ex + ey * ey < 14 * 14) { b.life = 0; p.hp -= 10; p.inv = 0.5; S.events.push({ hurt: 10, x: p.x, y: p.y }); if (p.hp <= 0) { end(S, false); return false; } }
  }
  S.bolts = S.bolts.filter((b) => b.life > 0);
  // contact damage
  if (p.inv <= 0) for (const f of S.foes) {
    const F = FOES[f.kind], R = F.r + 10, ex = f.x - p.x, ey = f.y - p.y;
    if (ex * ex + ey * ey < R * R) { p.hp -= F.dmg; p.inv = 0.5; S.events.push({ hurt: F.dmg, x: p.x, y: p.y }); if (p.hp <= 0) { end(S, false); return false; } break; }
  }
  fireWeapons(S);
  // shots
  for (const s of S.shots) {
    s.x += s.vx * TICK; s.y += s.vy * TICK; s.life -= TICK;
    for (const f of S.foes) { if (f.hp <= 0 || (s.hitIds && s.hitIds.includes(f.id))) continue; const R = FOES[f.kind].r + 5; if (Math.abs(f.x - s.x) < R && Math.abs(f.y - s.y) < R) { hurt(S, f, s.dmg, s.k); (s.hitIds ||= []).push(f.id); if (--s.pierce <= 0) { s.life = 0; break; } } }
  }
  S.shots = S.shots.filter((s) => s.life > 0);
  // comets land after a short fall
  for (const b of S.blasts) { b.t -= TICK; if (b.t <= 0) { for (const f of S.foes) { const ex = f.x - b.x, ey = f.y - b.y; if (ex * ex + ey * ey < b.r * b.r) hurt(S, f, b.dmg, 'comet'); } S.events.push({ blast: true, x: b.x, y: b.y, r: b.r }); } }
  S.blasts = S.blasts.filter((b) => b.t > 0);
  S.foes = S.foes.filter((f) => f.hp > 0);
  if (S.bossDown != null) { end(S, true); return false; }
  // gems
  const pr = st.pickup;
  for (const g of S.gems) {
    const ex = p.x - g.x, ey = p.y - g.y, d2 = ex * ex + ey * ey;
    if (d2 < pr * pr) { const l = Math.sqrt(d2) || 1; g.x += (ex / l) * 300 * TICK; g.y += (ey / l) * 300 * TICK; }
    if (d2 < 16 * 16) { g.got = true; if (g.heal) { p.hp = Math.min(p.max, p.hp + g.heal); S.events.push({ heal: g.heal, x: p.x, y: p.y }); } S.xp += g.xp; }
  }
  S.gems = S.gems.filter((g) => !g.got);
  while (S.xp >= S.need) { S.xp -= S.need; S.level++; S.need = Math.round(5 + S.level * 4 + S.level * S.level * 0.35); if (S.offer) S.queue++; else openLevelUp(S); }
  return true;
}

/** Revive after a loss (the paid "Dawn Seed" item): half health, foes near the keeper pushed back. The night becomes unranked. */
export function continueRun(S) {
  if (!S.result || S.result.won || S.p.hp > 0) return false;   // only a keeper who fell, not a boss that got away at dawn
  S.result = null; S.unranked = true; S.p.hp = Math.round(S.p.max / 2); S.p.inv = 2;
  for (const f of S.foes) { const ex = f.x - S.p.x, ey = f.y - S.p.y, l = Math.sqrt(ex * ex + ey * ey) || 1; if (l < 220 && f.kind !== 'boss') { f.x = S.p.x + (ex / l) * 220; f.y = S.p.y + (ey / l) * 220; } }
  return true;
}
