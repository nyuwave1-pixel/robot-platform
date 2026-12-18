// RIFTWARD — rules (no DOM, no randomness). An original tower defense: creatures from a rift walk a fixed path; between
// waves you build, upgrade and sell towers. A wave then plays out in fixed 1/20 s ticks, so a whole level is (level id) +
// the list of build commands, and replaying them rebuilds every hit and every leak exactly (src/verify.js).
export const RULES_VERSION = 2, TICK = 0.05, COLS = 12, ROWS = 8;

export const TOWERS = {
  arrow:  { name: '화살탑', en: 'Arrow tower',  cost: 50,  dmg: 6,  range: 2.6, rate: 0.6, icon: '🏹' },
  frost:  { name: '서리탑', en: 'Frost tower',  cost: 70,  dmg: 2,  range: 2.2, rate: 0.8, slow: 0.45, slowFor: 1.5, icon: '❄️' },
  cannon: { name: '대포탑', en: 'Cannon tower', cost: 110, dmg: 16, range: 2.3, rate: 1.6, splash: 1.1, icon: '💣' },
};
export const TOWER_IDS = Object.keys(TOWERS);
export const MAX_LEVEL = 3;
// Targeting priority (rules v2): which foe in range a tower shoots. 'first' (the default) is the v1 rule, so every older
// command list replays exactly as before. Ties keep the foe that is furthest along, then the one that spawned first.
export const AIMS = {
  first:  { name: '선두', en: 'First',  code: 'f', better: (f, t) => f.d > t.d },
  last:   { name: '후미', en: 'Last',   code: 'l', better: (f, t) => f.d < t.d },
  strong: { name: '강한 적', en: 'Strong', code: 's', better: (f, t) => f.hp > t.hp || (f.hp === t.hp && f.d > t.d) },
  weak:   { name: '약한 적', en: 'Weak',   code: 'w', better: (f, t) => f.hp < t.hp || (f.hp === t.hp && f.d > t.d) },
};
export const AIM_IDS = Object.keys(AIMS);
export const aimOf = (t) => (t && AIMS[t.aim] ? t.aim : 'first');
export const upgradeCost = (t) => Math.round(TOWERS[t.kind].cost * (t.level === 1 ? 0.7 : 1.1));
export const sellValue = (t) => Math.round(t.spent * 0.7);
/** Tower stats at its level: damage ×1.6 per level, range +0.3. */
export const stats = (t) => { const T = TOWERS[t.kind], k = t.level - 1; return { dmg: Math.round(T.dmg * 1.6 ** k), range: T.range + 0.3 * k, rate: T.rate, slow: T.slow, slowFor: T.slowFor, splash: T.splash }; };

export const FOES = {
  runner: { name: '질주귀', en: 'Runner', hp: 30,  speed: 1.6, bounty: 6,   leak: 1, icon: '🦎' },
  swarm:  { name: '떼벌레', en: 'Swarmling', hp: 14, speed: 2.2, bounty: 3, leak: 1, icon: '🪲' },
  brute:  { name: '바위귀', en: 'Brute', hp: 130, speed: 0.8, bounty: 15,  leak: 2, icon: '🗿' },
  armor:  { name: '갑각귀', en: 'Shellback', hp: 80, speed: 1.0, bounty: 12, leak: 1, armor: 4, icon: '🐢' },
  boss:   { name: '균열의 군주', en: 'Rift Lord', hp: 900, speed: 0.55, bounty: 120, leak: 10, armor: 3, icon: '👹' },
};

// Levels: path corners (cell centres), start gold, waves of [kind, count, gap seconds]. Append only (BIT PARK indices).
export const LEVELS = [
  { id: 'l1', name: '균열 입구', en: 'Rift Mouth', gold: 160, lives: 20,
    path: [[0, 1], [5, 1], [5, 6], [11, 6]],
    waves: [[['runner', 8, 0.9]], [['runner', 12, 0.7]], [['swarm', 16, 0.4]], [['runner', 10, 0.6], ['brute', 2, 2.0]], [['brute', 4, 1.6], ['swarm', 12, 0.35]]] },
  { id: 'l2', name: '구불구불 숲길', en: 'Winding Woods', gold: 180, lives: 20,
    path: [[0, 6], [2, 6], [2, 1], [6, 1], [6, 6], [9, 6], [9, 2], [11, 2]],
    waves: [[['runner', 10, 0.8]], [['swarm', 20, 0.35]], [['armor', 5, 1.4]], [['runner', 14, 0.5], ['armor', 4, 1.2]], [['brute', 5, 1.4], ['swarm', 16, 0.3]], [['armor', 8, 1.0], ['brute', 3, 1.8]]] },
  { id: 'l3', name: '갈라진 다리', en: 'Broken Bridge', gold: 300, lives: 15,   // a short straight path: little time to shoot
    path: [[0, 3], [11, 3]],
    waves: [[['runner', 12, 0.7]], [['swarm', 18, 0.45]], [['armor', 8, 1.0]], [['brute', 6, 1.2]], [['runner', 16, 0.4], ['armor', 6, 0.9]], [['brute', 6, 1.0], ['armor', 6, 0.9], ['swarm', 20, 0.25]]] },
  { id: 'l4', name: '군주의 문', en: "Lord's Gate", gold: 220, lives: 20,
    path: [[0, 0], [10, 0], [10, 3], [1, 3], [1, 6], [11, 6]],
    waves: [[['runner', 12, 0.6]], [['armor', 6, 1.0], ['swarm', 12, 0.3]], [['brute', 5, 1.2]], [['runner', 18, 0.4], ['armor', 8, 0.8]], [['brute', 8, 1.0], ['swarm', 24, 0.25]], [['armor', 10, 0.7], ['brute', 4, 1.2]], [['boss', 1, 1], ['swarm', 20, 0.3]]] },
];

/** Path cells and waypoints for drawing and walking. */
export function pathOf(L) {
  const pts = L.path.map(([x, y]) => ({ x: x + 0.5, y: y + 0.5 }));
  const segs = []; let total = 0;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.y - a.y); segs.push({ a, b, len, at: total }); total += len; }
  const cells = new Set();
  for (let i = 1; i < L.path.length; i++) {
    const [x0, y0] = L.path[i - 1], [x1, y1] = L.path[i];
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) cells.add(`${x},${y}`);
  }
  return { pts, segs, total, cells };
}
export function posAt(P, d) {
  for (const s of P.segs) if (d <= s.at + s.len) { const k = (d - s.at) / s.len; return { x: s.a.x + (s.b.x - s.a.x) * k, y: s.a.y + (s.b.y - s.a.y) * k }; }
  return { ...P.pts.at(-1) };
}

export function newGame(levelId = 'l1') {
  const L = LEVELS.find((l) => l.id === levelId); if (!L) throw new Error('unknown level ' + levelId);
  return { v: RULES_VERSION, level: L.id, P: pathOf(L), gold: L.gold, lives: L.lives, wave: 0, phase: 'build', towers: [], foes: [], spawn: [],
    t: 0, seq: 0, kills: 0, leaks: 0, actions: [], events: [], result: null };
}
const lvl = (S) => LEVELS.find((l) => l.id === S.level);
export const towerAt = (S, x, y) => S.towers.find((t) => t.x === x && t.y === y) || null;
export const canBuildAt = (S, x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !S.P.cells.has(`${x},${y}`) && !towerAt(S, x, y);

// ------------------------------------------------------------ commands (only between waves)
// { a: 'build', x, y, k } · { a: 'up', x, y } · { a: 'sell', x, y } · { a: 'aim', x, y, m } · { a: 'wave' }
export function canDo(S, c) {
  if (S.result) return 'over';
  if (S.phase !== 'build') return 'busy';
  const t = towerAt(S, c.x, c.y);
  switch (c.a) {
    case 'build': return !TOWERS[c.k] ? 'kind' : !canBuildAt(S, c.x, c.y) ? 'place' : S.gold < TOWERS[c.k].cost ? 'gold' : '';
    case 'up': return !t ? 'none' : t.level >= MAX_LEVEL ? 'max' : S.gold < upgradeCost(t) ? 'gold' : '';
    case 'sell': return !t ? 'none' : '';
    case 'aim': return !t ? 'none' : !Object.hasOwn(AIMS, c.m) ? 'mode' : aimOf(t) === c.m ? 'same' : '';
    case 'wave': return '';
    default: return 'unknown';
  }
}
export function apply(S, c) {
  if (S.phase === 'wave') finishWave(S);   // a command after a wave token waits for that wave to end (replays need no timing)
  const why = canDo(S, c); if (why) throw new Error(`illegal ${c.a}: ${why}`);
  S.actions.push(encode(c));
  const t = towerAt(S, c.x, c.y);
  if (c.a === 'build') { S.gold -= TOWERS[c.k].cost; S.towers.push({ x: c.x, y: c.y, kind: c.k, level: 1, spent: TOWERS[c.k].cost, cd: 0 }); }
  else if (c.a === 'up') { const k = upgradeCost(t); S.gold -= k; t.spent += k; t.level++; }
  else if (c.a === 'aim') t.aim = c.m;
  else if (c.a === 'sell') { S.gold += sellValue(t); S.towers.splice(S.towers.indexOf(t), 1); }
  else if (c.a === 'wave') startWave(S);
  return S;
}

function startWave(S) {
  const W = lvl(S).waves[S.wave]; S.phase = 'wave'; S.t = 0; S.events = [];
  S.spawn = []; let at = 0;
  for (const [kind, n, gap] of W) { for (let i = 0; i < n; i++) S.spawn.push({ kind, at: at + i * gap }); at += n * gap + 1.5; }
  S.spawn.sort((a, b) => a.at - b.at);
}
/** One fixed step of a running wave. Returns false when the wave (or the game) is over. */
export function tick(S) {
  if (S.phase !== 'wave') return false;
  S.t += TICK;
  while (S.spawn.length && S.spawn[0].at <= S.t + 1e-9) { const s = S.spawn.shift(), F = FOES[s.kind]; S.foes.push({ id: ++S.seq, kind: s.kind, hp: F.hp, d: 0, slowT: 0, slowK: 0 }); }
  for (const f of S.foes) {
    const F = FOES[f.kind], sp = F.speed * (f.slowT > 0 ? 1 - f.slowK : 1);
    f.d += sp * TICK; if (f.slowT > 0) f.slowT -= TICK;
  }
  for (const f of S.foes.filter((f) => f.d >= S.P.total)) { S.lives -= FOES[f.kind].leak; S.leaks++; f.hp = 0; f.leaked = true; S.events.push({ t: S.t, leak: f.id }); }
  for (const tw of S.towers) {
    tw.cd -= TICK; if (tw.cd > 0) continue;
    const st = stats(tw), c = { x: tw.x + 0.5, y: tw.y + 0.5 }, better = AIMS[aimOf(tw)].better;
    let target = null;
    for (const f of S.foes) { if (f.hp <= 0) continue; const p = posAt(S.P, f.d); if (Math.hypot(p.x - c.x, p.y - c.y) <= st.range && (!target || better(f, target))) target = f; }   // by the tower's priority (default: furthest along)
    if (!target) continue;
    tw.cd = st.rate;
    const tp = posAt(S.P, target.d), hitList = st.splash ? S.foes.filter((f) => f.hp > 0 && Math.hypot(posAt(S.P, f.d).x - tp.x, posAt(S.P, f.d).y - tp.y) <= st.splash) : [target];
    for (const f of hitList) {
      const dmg = Math.max(1, st.dmg - (FOES[f.kind].armor || 0)); f.hp -= dmg;
      if (st.slow) { f.slowK = f.slowT > 0 ? Math.max(f.slowK, st.slow) : st.slow; f.slowT = st.slowFor; }
      if (f.hp <= 0) { S.gold += FOES[f.kind].bounty; S.kills++; }
    }
    S.events.push({ t: S.t, shot: [tw.x, tw.y], at: [tp.x, tp.y], kind: tw.kind });
  }
  S.foes = S.foes.filter((f) => f.hp > 0);
  if (S.lives <= 0) { S.lives = 0; return end(S, false); }
  if (!S.spawn.length && !S.foes.length) {
    S.wave++; S.phase = 'build'; S.gold += 20 + 5 * S.wave;   // wave-clear bonus
    if (S.wave >= lvl(S).waves.length) return end(S, true);
    return false;
  }
  return true;
}
function end(S, won) {
  const L = lvl(S); S.phase = 'over';
  S.result = { won, wave: S.wave, lives: S.lives, leaks: S.leaks, kills: S.kills, gold: S.gold, score: won ? 1000 + S.lives * 100 + S.gold : S.wave * 100 + S.kills * 5 };
  S.result.grade = !won ? 'D' : S.lives === L.lives ? 'S' : S.lives >= L.lives * 0.75 ? 'A' : S.lives >= L.lives * 0.4 ? 'B' : 'C';
  return false;
}
/** What the next wave brings (read-only, for the build-phase preview): groups in spawn order plus totals. null after the last wave. */
export function wavePreview(S, index = S.wave) {
  const W = lvl(S).waves[index]; if (!W) return null;
  const out = { index, groups: [], count: 0, hp: 0, bounty: 0, leak: 0, armor: 0, fastest: 0, boss: false, seconds: 0, clearBonus: 20 + 5 * (index + 1) };
  let at = 0;
  for (const [kind, n, gap] of W) {
    const F = FOES[kind];
    out.groups.push({ kind, count: n, gap, at, hp: F.hp, speed: F.speed, armor: F.armor || 0 });
    out.count += n; out.hp += F.hp * n; out.bounty += F.bounty * n; out.leak += F.leak * n;
    out.armor = Math.max(out.armor, F.armor || 0); out.fastest = Math.max(out.fastest, F.speed); if (kind === 'boss') out.boss = true;
    out.seconds = Math.max(out.seconds, at + (n - 1) * gap + S.P.total / F.speed);   // last of the group reaching the castle unharmed
    at += n * gap + 1.5;
  }
  out.seconds = Math.round(out.seconds * 10) / 10;
  return out;
}
export function finishWave(S) { let guard = 0; while (S.phase === 'wave' && guard++ < 40000) tick(S); }

// ------------------------------------------------------------ tokens: b3.4a (build arrow at 3,4) · u3.4 · s3.4 · t3.4s (aim: f/l/s/w) · w
const KIND_CODE = { arrow: 'a', frost: 'f', cannon: 'c' }, CODE_KIND = { a: 'arrow', f: 'frost', c: 'cannon' };
export function encode(c) {
  if (c.a === 'wave') return 'w';
  if (c.a === 'build') return `b${c.x}.${c.y}${KIND_CODE[c.k]}`;
  if (c.a === 'aim') return `t${c.x}.${c.y}${AIMS[c.m].code}`;
  return `${c.a === 'up' ? 'u' : 's'}${c.x}.${c.y}`;
}
export function decode(tok) {
  let m;
  if (tok === 'w') return { a: 'wave' };
  if ((m = /^b(\d{1,2})\.(\d)([afc])$/.exec(tok))) return { a: 'build', x: +m[1], y: +m[2], k: CODE_KIND[m[3]] };
  if ((m = /^t(\d{1,2})\.(\d)([flsw])$/.exec(tok))) return { a: 'aim', x: +m[1], y: +m[2], m: AIM_IDS.find((k) => AIMS[k].code === m[3]) };
  if ((m = /^([us])(\d{1,2})\.(\d)$/.exec(tok))) return { a: m[1] === 'u' ? 'up' : 'sell', x: +m[2], y: +m[3] };
  return null;
}
