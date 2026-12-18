// Multiplayer rules — the one place that decides hits, deaths, respawns, scores and the end of a match.
// Pure JavaScript (no three.js, no DOM), so the same code runs in two places, like the "listen server" /
// "dedicated server" split most shooters use:
//   - small matches (1v1 … 4v4): inside the room host's browser, messages over Supabase Realtime;
//   - large matches (up to 15v15): inside server/mp-server.mjs, messages over a WebSocket.
// Clients never change health or scores themselves: they send a hit claim, the authority checks it and
// broadcasts the result. Every output is an event object handed to `emit`.

import { MODES, cleanRules, objectiveFor, ROUND_GAP_S, ASSIST_MIN, ASSIST_WINDOW_S } from './modes.js';
export { MODES };
export const TEAMS = ['blue', 'red'];
export const TEAM_NAME = { blue: 'SQUAD 07', red: 'BLACK COBRA' };
export const MAX_HP = 100, RESPAWN_S = 4, SPAWN_PROTECT_S = 2;
// Arena: the Black Cobra base. Blue spawns at the south gate, red at the north end, spread across the yard.
export const SPAWNS = { blue: { x: 0, z: -14, yaw: 0, spread: 42 }, red: { x: 0, z: -182, yaw: Math.PI, spread: 42 } };
/** Free-for-all spawn spots around the Black Cobra arena edge (same ground the team spawns use), facing the middle. */
export const FFA_SPAWNS = [{ x: -42, z: -14 }, { x: 42, z: -14 }, { x: -42, z: -182 }, { x: 42, z: -182 }, { x: 0, z: -14 }, { x: 0, z: -182 }, { x: -110, z: -60 }, { x: 110, z: -60 }, { x: -110, z: -136 }, { x: 110, z: -136 }];
const ARENA_MID = { x: 0, z: -98 };
export const ARENA = { x0: -130, x1: 130, z0: -192, z1: 2 };
// Limits a claim must respect. Highest single bullet: the 12-gauge slug / magnum to the head is ~ 110 × 2.6.
const MAX_HIT = 300, MAX_DPS = 1600, MAX_SHOOTER_DRIFT = 9, MAX_RANGE = 950;
const MAP_HALF = 650; // the island is 1200 m wide
// Hit-point check: the claimed impact must sit in the target's body column at one of its positions from the last
// HIST_S seconds (that window is the lag compensation), and the line eye → impact must not pass under the terrain.
// Grenades: the thrower's client simulates the throw and reports where it went off; the Authority checks the report
// (known throw, fuse time, distance from the throw point) and deals the blast damage itself.
// NADE_MAX_S is real time: the 2.8 s fuse runs on game time, which slows down below 20 fps (frame time is capped at 50 ms),
// so a legitimate grenade on a slow PC can take 2–4× longer in real time.
export const NADES_PER_LIFE = 2, NADE_R = 7.5, NADE_DMG = 170, NADE_MAX_S = 12, NADE_MAX_DIST = 55;
// Destructible props (src/net/colliders.json "props": [collider index, x, y, z, explosive radius]): the first client to break one
// claims it, the Authority records it once and tells everyone, and deals any barrel / vehicle blast itself (credited to the claimant).
// Several clients may claim the same prop (chain explosions run on every client): repeats are ignored without a reject.
export const PROP_DMG = 170, PROP_MAX_RATE = 12, PROP_MAX_DIST = 320;
export const HIST_S = 0.6, BODY_R = 1.2, BODY_LO = -0.4, BODY_HI = 2.2, EYE_DRIFT = 3.5;

// ---- static boxes: uniform grid (16 m cells) + segment / box slab test; boxes shrunk 0.15 m so grazing edges pass ----
const CELL = 16, SHRINK = 0.15;
function boxGrid(list) {
  const g = new Map();
  for (const r of list) { const b = [r[0] + SHRINK, r[1] + SHRINK, r[2] + SHRINK, r[3] - SHRINK, r[4] - SHRINK, r[5] - SHRINK]; if (b[0] >= b[3] || b[2] >= b[5]) continue;
    for (let x = Math.floor(b[0] / CELL); x <= Math.floor(b[3] / CELL); x++) for (let z = Math.floor(b[2] / CELL); z <= Math.floor(b[5] / CELL); z++) { const k = x + ',' + z; if (!g.has(k)) g.set(k, []); g.get(k).push(b); } }
  return g;
}
export function segBox(a, b, x) {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) { const d = b[i] - a[i], lo = x[i], hi = x[i + 3];
    if (Math.abs(d) < 1e-9) { if (a[i] < lo || a[i] > hi) return false; continue; }
    let u = (lo - a[i]) / d, v = (hi - a[i]) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) return false; }
  return true;
}

export class Authority {
  constructor({ mode = 'duel', now = () => Date.now() / 1000, emit = () => {}, rnd = Math.random, ground = null, strict = false, boxes = null, props = null } = {}) {
    this.mode = MODES[mode] ? mode : 'duel'; this.now = now; this.emit = emit; this.rnd = rnd; this.ground = ground; this.strict = strict; this.grid = boxes ? boxGrid(boxes) : null; // ground(x, z) → terrain height, or null to skip the line-of-sight check
    this.props = new Map((props || []).map((r) => [r[0], { x: r[1], y: r[2], z: r[3], r: r[4] || 0 }])); this.broken = new Set();
    this.players = new Map(); this.score = { blue: 0, red: 0 }; this.phase = 'lobby'; this.endsAt = 0; this.winner = null; this.rejected = 0;
    this.rules = {}; this.obj = null; this.round = null; this.lastTick = 0;
  }
  /** The mode's settings with the room's custom rules on top. */
  get cfg() { return { ...MODES[this.mode], ...this.rules }; }
  get solo() { return this.cfg.kind === 'solo'; }
  get rounds() { return this.cfg.kind === 'rounds'; }
  /** Can a hurt b? Free for all: anyone else. Team modes: the other team. */
  foes(a, b) { return a !== b && (this.solo ? true : a.team !== b.team); }
  teamCount(t) { let n = 0; for (const p of this.players.values()) if (p.team === t) n++; return n; }
  /** A player asks to join. Returns false when both teams are full. */
  join(id, name, pref) {
    if (this.players.has(id)) { this.emitRoster(); return true; }
    const cap = this.cfg.perTeam, open = this.solo ? (this.players.size < cap ? ['ffa'] : []) : TEAMS.filter((t) => this.teamCount(t) < cap);
    if (!open.length) { this.emit({ k: 'full', i: id }); return false; }
    const team = open.includes(pref) ? pref : open.sort((a, b) => this.teamCount(a) - this.teamCount(b))[0];
    this.players.set(id, { id, name: String(name || 'OPERATOR').slice(0, 16), team, hp: MAX_HP, alive: false, kills: 0, deaths: 0, assists: 0, respawnAt: 0, protectUntil: 0, pos: null, posT: 0, dmgWindow: [] });
    if (this.phase === 'live' && !this.rounds) this.spawn(this.players.get(id)); // round modes: joins in at the next round
    this.emitRoster(); return true;
  }
  leave(id) {
    const p = this.players.get(id); if (!p) return;
    if (this.obj && this.obj.drop) this.obj.drop(p); // a flag carrier who leaves drops the flag
    this.players.delete(id); this.emit({ k: 'left', i: id });
    if (this.phase === 'live' && this.rounds) this.checkWipe();
    this.emitRoster();
  }
  setTeam(id, team) { const p = this.players.get(id); if (!p || this.phase !== 'lobby' || this.solo || !TEAMS.includes(team) || p.team === team || this.teamCount(team) >= this.cfg.perTeam) return; p.team = team; this.emitRoster(); }
  setMode(mode) { if (this.phase !== 'lobby' || !MODES[mode]) return; this.mode = mode; this.rules = {}; this.rebalance(); this.emitRoster(); }
  /** Custom room: the leader changes score / time / round limits within RULE_LIMITS (lobby only). */
  setRules(input) { if (this.phase !== 'lobby') return false; this.rules = cleanRules(this.mode, input); this.rebalance(); this.emitRoster(); return true; }
  /** Fit everyone into the current mode's slots: free for all puts everyone on 'ffa'; team modes split evenly. */
  rebalance() {
    const cap = this.cfg.perTeam, list = [...this.players.values()];
    if (this.solo) { list.forEach((p, n) => { if (n < cap) p.team = 'ffa'; else this.players.delete(p.id); }); return; }
    for (const p of list) if (!TEAMS.includes(p.team)) p.team = this.teamCount('blue') <= this.teamCount('red') ? 'blue' : 'red';
    for (const t of TEAMS) { const extra = [...this.players.values()].filter((p) => p.team === t).slice(cap); for (const p of extra) { const o = TEAMS.find((x) => x !== t); if (this.teamCount(o) < cap) p.team = o; else this.players.delete(p.id); } }
  }
  /** Hold / release the interact key (Search & Destroy plant and defuse). */
  use(id, on) { const p = this.players.get(id); if (this.phase !== 'live' || !p || !this.obj || !this.obj.use) return false; this.obj.use(p, !!on); return true; }
  /** Latest position report of a player (for claim checks). */
  state(id, pos) {
    const p = this.players.get(id); if (!p || !Array.isArray(pos) || pos.length < 3 || !pos.slice(0, 3).every(Number.isFinite)) return;
    const t = this.now(); if (Math.abs(pos[0]) > MAP_HALF || Math.abs(pos[2]) > MAP_HALF) return;
    // shortcut: no speed limit between reports (tests and respawns teleport); add one with the next anticheat pass
    pos = pos.slice(0, 3); p.pos = pos; p.posT = t; (p.hist = p.hist || []).push({ t, pos }); while (p.hist.length && t - p.hist[0].t > 1) p.hist.shift(); }
  /** Was point h inside the target's body column at any position it reported in the last HIST_S seconds? */
  inBody(v, h) {
    const now = this.now(), list = [...(v.hist || []).filter((e) => now - e.t <= HIST_S).map((e) => e.pos), v.pos].filter(Boolean);
    return list.some((p) => Math.hypot(h[0] - p[0], h[2] - p[2]) <= BODY_R && h[1] >= p[1] + BODY_LO && h[1] <= p[1] + BODY_HI);
  }
  /** Does the segment a → b miss every static wall / building box (src/net/colliders.json)? */
  clearOfBoxes(a, b) {
    if (!this.grid) return true; const seen = new Set(), L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(L / (CELL / 2)));
    for (let i = 0; i <= n; i++) { const k = i / n, cx = Math.floor((a[0] + (b[0] - a[0]) * k) / CELL), cz = Math.floor((a[2] + (b[2] - a[2]) * k) / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const bx of this.grid.get(cx + dx + ',' + (cz + dz)) || []) { if (seen.has(bx)) continue; seen.add(bx); if (segBox(a, b, bx)) return false; } }
    return true;
  }
  /** Does the segment a → b stay above the terrain (sampled every 3 m, ends excluded)? */
  clearOfTerrain(a, b) {
    if (!this.ground) return true; const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.floor(L / 3);
    for (let i = 1; i < n; i++) { const k = i / n, x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k; if (this.ground(x, z) > y + 0.8) return false; }
    return true;
  }
  start() {
    if (this.phase === 'live') return false;
    const c = this.cfg; this.phase = 'live'; this.score = { blue: 0, red: 0 }; this.winner = null; this.broken.clear();
    this.endsAt = c.timeLimit ? this.now() + c.timeLimit : 0; this.obj = objectiveFor(this); this.round = null; this.lastTick = this.now();
    this.emit({ k: 'start', mode: this.mode, endsAt: this.endsAt, left: c.timeLimit || 0, rules: this.rulesView() }); // before the spawns: clients reset on 'start'
    for (const p of this.players.values()) { p.kills = p.deaths = p.assists = 0; p.use = null; p.dmgBy = null; }
    if (this.rounds) this.startRound(); else for (const p of this.players.values()) this.spawn(p);
    this.emitRoster(); return true;
  }
  /** Round modes: everyone respawns, the bomb resets, the round clock starts. */
  startRound() {
    const n = this.round ? this.round.n + 1 : 1, now = this.now();
    this.round = { n, endsAt: now + this.cfg.roundTime, over: false, nextAt: 0 }; if (this.obj && this.obj.reset) this.obj.reset();
    this.emit({ k: 'round', t: 'start', n, endsAt: this.round.endsAt, left: this.cfg.roundTime, score: { ...this.score } });
    for (const p of this.players.values()) { p.use = null; this.spawn(p); }
  }
  /** A round is decided (winner 'blue' | 'red' | 'draw'). First to roundsToWin takes the match. */
  roundEnd(winner, why) {
    const r = this.round; if (!r || r.over || this.phase !== 'live') return;
    r.over = true; if (winner === 'blue' || winner === 'red') this.score[winner]++;
    this.emit({ k: 'round', t: 'end', n: r.n, winner, why, score: { ...this.score } });
    if ((winner === 'blue' || winner === 'red') && this.score[winner] >= this.cfg.roundsToWin) this.end(winner); else r.nextAt = this.now() + ROUND_GAP_S;
  }
  /** Round modes: a team with nobody alive loses the round (a planted bomb keeps the round going for the defenders to defuse). */
  checkWipe() {
    const r = this.round; if (!r || r.over) return;
    const alive = { blue: 0, red: 0 }, present = { blue: 0, red: 0 };
    for (const p of this.players.values()) { present[p.team] = (present[p.team] || 0) + 1; if (p.alive) alive[p.team] = (alive[p.team] || 0) + 1; }
    if (!present.blue || !present.red) return; // a one-sided room never wipes
    const planted = this.obj && this.obj.holdsRound;
    if (!alive.blue && !alive.red) this.roundEnd(planted ? 'red' : 'draw', 'wipe');
    else if (!alive.blue) this.roundEnd('red', 'eliminated');
    else if (!alive.red && !planted) this.roundEnd('blue', 'eliminated');
  }
  rulesView() { const c = this.cfg; return { kind: c.kind, perTeam: c.perTeam, scoreLimit: c.scoreLimit || 0, timeLimit: c.timeLimit || 0, roundsToWin: c.roundsToWin || 0, roundTime: c.roundTime || 0, respawn: c.respawn || RESPAWN_S, custom: Object.keys(this.rules).length > 0 }; }
  spawnPoint(team) {
    if (team === 'ffa') { // free for all: the spot farthest from every living player (ties broken by rnd)
      const live = [...this.players.values()].filter((p) => p.alive && p.pos);
      const far = (f) => (live.length ? Math.min(...live.map((p) => Math.hypot(p.pos[0] - f.x, p.pos[2] - f.z))) : 0) + this.rnd() * 6;
      const f = FFA_SPAWNS.reduce((b, c) => (far(c) > far(b) ? c : b));
      return { x: f.x, z: f.z, yaw: Math.atan2(-(ARENA_MID.x - f.x), -(ARENA_MID.z - f.z)) };
    }
    const s = SPAWNS[team], x = s.x + (this.rnd() - 0.5) * 2 * s.spread, z = s.z + (this.rnd() - 0.5) * 8;
    return { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, yaw: s.yaw };
  }
  spawn(p) {
    const sp = this.spawnPoint(p.team); p.hp = MAX_HP; p.alive = true; p.nadesLeft = NADES_PER_LIFE; p.nades = new Map(); p.respawnAt = 0; p.protectUntil = this.now() + SPAWN_PROTECT_S; p.pos = [sp.x, 0, sp.z]; p.posT = this.now();
    this.emit({ k: 'spawn', i: p.id, x: sp.x, z: sp.z, yaw: sp.yaw });
  }
  /** A client claims that its bullet hit someone. Checked against what the authority knows, then applied. */
  hit({ i, t, d, z, sp, o, h }) {
    const s = this.players.get(i), v = this.players.get(t), now = this.now();
    const no = (why) => { this.rejected++; this.emit({ k: 'reject', i, why }); return false; };
    if (this.phase !== 'live') return no('not live');
    if (!s || !v || !s.alive || !v.alive) return no('dead or unknown');
    if (!this.foes(s, v)) return no('friendly');
    if (now < v.protectUntil) return no('spawn protection');
    const dmg = Number(d); if (!(dmg > 0) || dmg > MAX_HIT) return no('damage');
    if (Array.isArray(sp) && s.pos) { const drift = Math.hypot(sp[0] - s.pos[0], sp[2] - s.pos[2]); if (drift > MAX_SHOOTER_DRIFT + (now - s.posT) * 8) return no('shooter position'); }
    if (s.pos && v.pos && Math.hypot(s.pos[0] - v.pos[0], s.pos[2] - v.pos[2]) > MAX_RANGE) return no('range');
    if (Array.isArray(h) && Array.isArray(o)) { // impact point + shooter eye: body column, eye drift, terrain line of sight
      if (![...o.slice(0, 3), ...h.slice(0, 3)].every(Number.isFinite) || o.length < 3 || h.length < 3) return no('impact point');
      if (Math.hypot(h[0] - o[0], h[1] - o[1], h[2] - o[2]) > MAX_RANGE) return no('range');
      if (v.pos && !this.inBody(v, h)) return no('not on target');
      if (s.pos && Math.hypot(o[0] - s.pos[0], o[2] - s.pos[2]) > EYE_DRIFT + (now - s.posT) * 8) return no('eye position');
      if (!this.clearOfTerrain(o, h)) return no('terrain');
      if (!this.clearOfBoxes(o, h)) return no('wall');
    } else if (this.strict) return no('no impact point');
    s.dmgWindow = s.dmgWindow.filter((w) => now - w.t < 1); const recent = s.dmgWindow.reduce((a, w) => a + w.d, 0);
    if (recent + dmg > MAX_DPS) return no('rate');
    s.dmgWindow.push({ t: now, d: dmg });
    this.applyDamage(s, v, dmg, z, s.pos);
    return true;
  }
  applyDamage(s, v, dmg, z, from) {
    v.hp = Math.max(0, v.hp - dmg);
    if (s !== v) { const now = this.now(), m = (v.dmgBy = v.dmgBy || new Map()), e = m.get(s.id); if (e && now - e.t <= ASSIST_WINDOW_S) { e.d += dmg; e.t = now; } else m.set(s.id, { d: dmg, t: now }); } // for assists
    this.emit({ k: 'dmg', i: v.id, by: s.id, hp: v.hp > 0 ? Math.max(1, Math.round(v.hp)) : 0, // a living player never shows 0
      z, d: Math.round(dmg), fx: from ? from[0] : 0, fz: from ? from[2] : 0 });
    if (v.hp <= 0) this.kill(s, v, z);
  }
  /** A player threw a grenade (id chosen by the client, position = the throw point). */
  nade(i, id, p) {
    const s = this.players.get(i); if (this.phase !== 'live' || !s || !s.alive || !Array.isArray(p)) return false;
    s.nadesLeft = s.nadesLeft ?? NADES_PER_LIFE; if (s.nadesLeft <= 0) { this.rejected++; this.emit({ k: 'reject', i, why: 'no grenades' }); return false; }
    s.nadesLeft--; (s.nades = s.nades || new Map()).set(id, { t: this.now(), p }); return true;
  }
  /** That grenade went off at p: checked, then blast damage to everyone in range (cover reduces it to a quarter). */
  boom(i, id, p) {
    const s = this.players.get(i), no = (why) => { this.rejected++; this.emit({ k: 'reject', i, why }); return false; };
    const n = s && s.nades && s.nades.get(id); if (this.phase !== 'live' || !n || !Array.isArray(p)) return no('unknown grenade');
    s.nades.delete(id);
    if (this.now() - n.t > NADE_MAX_S) return no('grenade too late');
    if (Math.hypot(p[0] - n.p[0], p[1] - n.p[1], p[2] - n.p[2]) > NADE_MAX_DIST) return no('grenade too far');
    this.emit({ k: 'boom', i, x: p[0], y: p[1], z: p[2] });
    this.blast(s, p, NADE_R, NADE_DMG, 'nade'); return true;
  }
  /** Blast damage from s's explosion at p: falls off with distance, cover (terrain / walls) cuts it to a quarter, self ×0.6, no friendly
   *  fire (teamDamage: a bomb hurts everyone). */
  blast(s, p, R, DMG, zone, { teamDamage = false } = {}) {
    for (const v of [...this.players.values()]) {
      if (this.phase !== 'live') return; // the blast may have ended the match
      if (!v.alive || !v.pos || (v !== s && !teamDamage && !this.foes(s, v)) || this.now() < v.protectUntil) continue;
      const c = [v.pos[0], v.pos[1] + 1, v.pos[2]], d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]); if (d > R) continue;
      let k = 1 - d / R; const e = [p[0], p[1] + 0.6, p[2]]; if (d > 1.5 && !(this.clearOfTerrain(e, c) && this.clearOfBoxes(e, c))) k *= 0.25;
      const dmg = DMG * k * (v === s ? 0.6 : 1); if (dmg > 1) this.applyDamage(s, v, dmg, zone, p);
    }
  }
  /** Player i broke prop idx (bullets, a grenade, or a chain from another blast). */
  prop(i, idx) {
    const s = this.players.get(i), P = this.props.get(idx); if (this.phase !== 'live' || !s) return false;
    const no = (why) => { this.rejected++; this.emit({ k: 'reject', i, why }); return false; };
    if (!P) return no('unknown prop');
    if (this.broken.has(idx)) return false; // someone else's claim got here first
    const t = this.now(); s.propT = (s.propT || []).filter((x) => t - x < 1); if (s.propT.length >= PROP_MAX_RATE) return no('too many props'); s.propT.push(t);
    if (this.strict && s.pos && Math.hypot(P.x - s.pos[0], P.z - s.pos[2]) > PROP_MAX_DIST) return no('prop too far');
    this.broken.add(idx); this.emit({ k: 'prop', i, idx });
    if (P.r > 0) this.blast(s, [P.x, P.y, P.z], P.r, PROP_DMG, 'boom');
    return true;
  }
  kill(s, v, zone) {
    const c = this.cfg, now = this.now(), respawn = this.rounds ? 0 : c.respawn || RESPAWN_S;
    v.alive = false; v.deaths++; if (v.use) { v.use = null; this.emit({ k: 'obj', t: 'cancel', i: v.id }); } /* a dead player's plant / defuse stops */ v.respawnAt = respawn ? now + respawn : 0;
    const as = []; if (v.dmgBy) { for (const [id, e] of v.dmgBy) { const a = this.players.get(id); if (a && id !== s.id && id !== v.id && this.foes(a, v) && e.d >= ASSIST_MIN && now - e.t <= ASSIST_WINDOW_S) { a.assists = (a.assists || 0) + 1; as.push(id); } } v.dmgBy = null; }
    if (s !== v) { s.kills++; if (c.kind === 'dm') this.score[s.team]++; } // own grenade: a death, no score
    if (this.obj && this.obj.drop) this.obj.drop(v);
    this.emit({ k: 'kill', by: s.id, i: v.id, z: zone, as, score: { ...this.score }, respawn });
    if (s === v) { if (this.rounds) this.checkWipe(); return; }
    if (c.kind === 'dm' && this.score[s.team] >= c.scoreLimit) this.end(s.team);
    else if (c.kind === 'solo' && c.scoreLimit && s.kills >= c.scoreLimit) this.end(s.id);
    else if (this.rounds) this.checkWipe();
  }
  end(winner) {
    if (this.phase !== 'live') return; this.phase = 'ended'; this.winner = winner;
    this.emit({ k: 'end', winner, score: { ...this.score }, board: this.board() }); this.emitRoster();
  }
  /** Back to the lobby after the result screen. */
  reset() { this.phase = 'lobby'; this.endsAt = 0; this.score = { blue: 0, red: 0 }; this.obj = null; this.round = null; for (const p of this.players.values()) { p.alive = false; p.hp = MAX_HP; p.use = null; } this.emitRoster(); }
  tick() {
    if (this.phase !== 'live') return; const now = this.now(), dt = Math.max(0, Math.min(0.5, now - (this.lastTick || now))); this.lastTick = now;
    if (!this.rounds) for (const p of this.players.values()) if (!p.alive && p.respawnAt && now >= p.respawnAt) this.spawn(p);
    if (this.obj) { this.obj.tick(dt); if (this.phase !== 'live') return; }
    const r = this.round;
    if (r) {
      if (!r.over && now >= r.endsAt && !(this.obj && this.obj.holdsRound)) { // time: defenders hold in Search & Destroy, otherwise more survivors win
        if (this.cfg.bomb) this.roundEnd('blue', 'time');
        else { const a = { blue: 0, red: 0 }; for (const p of this.players.values()) if (p.alive) a[p.team]++; this.roundEnd(a.blue === a.red ? 'draw' : a.blue > a.red ? 'blue' : 'red', 'time'); }
      }
      if (r.over && r.nextAt && now >= r.nextAt && this.phase === 'live') this.startRound();
    }
    if (this.endsAt && now >= this.endsAt) this.end(this.timeWinner());
  }
  /** Winner when the clock runs out: higher team score, or (free for all) the player with most kills; ties are a draw. */
  timeWinner() {
    if (this.solo) { const b = this.board(); return b.length && (b.length === 1 || b[0].k > b[1].k) ? b[0].i : 'draw'; }
    return this.score.blue === this.score.red ? 'draw' : this.score.blue > this.score.red ? 'blue' : 'red';
  }
  board() { return [...this.players.values()].map((p) => ({ i: p.id, n: p.name, tm: p.team, k: p.kills, d: p.deaths, a: p.assists || 0 })).sort((a, b) => b.k - a.k || a.d - b.d); }
  roster() {
    const r = this.round, now = this.now();
    return { mode: this.mode, phase: this.phase, endsAt: this.endsAt, left: this.phase === 'live' && this.endsAt ? Math.max(0, Math.round(this.endsAt - now)) : 0, score: { ...this.score }, rules: this.rulesView(), custom: { ...this.rules },
      round: r ? { n: r.n, over: r.over, left: Math.max(0, Math.round(r.endsAt - now)) } : null, obj: this.obj ? this.obj.snapshot() : null,
      broken: [...this.broken], players: [...this.players.values()].map((p) => ({ i: p.id, n: p.name, tm: p.team, hp: p.alive && p.hp > 0 ? Math.max(1, Math.round(p.hp)) : 0, al: p.alive, k: p.kills, d: p.deaths, a: p.assists || 0 })) };
  }
  emitRoster() { this.emit({ k: 'roster', ...this.roster() }); }
  /** Host migration: a new host rebuilds the authority from the last roster it saw. */
  static fromRoster(r, opts) {
    const a = new Authority({ ...opts, mode: r.mode }); a.phase = r.phase; a.endsAt = r.endsAt; a.score = { ...r.score }; for (const b of r.broken || []) a.broken.add(b);
    a.rules = cleanRules(r.mode, r.custom || {}); a.lastTick = a.now();
    for (const p of r.players) a.players.set(p.i, { id: p.i, name: p.n, team: p.tm, hp: p.hp, alive: p.al, kills: p.k, deaths: p.d, assists: p.a || 0, respawnAt: p.al ? 0 : a.now() + RESPAWN_S, protectUntil: 0, pos: null, posT: 0, dmgWindow: [] });
    if (a.phase === 'live') { a.obj = objectiveFor(a); if (a.rounds) a.round = { n: r.round ? r.round.n : 1, endsAt: a.now() + (r.round ? r.round.left : a.cfg.roundTime), over: false, nextAt: 0 }; } // objective state restarts (a planted bomb is lost on host migration)
    return a;
  }
}
