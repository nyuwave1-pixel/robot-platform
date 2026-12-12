// Competitive modes for the multiplayer Authority (src/net/authority.js). Pure JavaScript like the Authority itself, so the
// same rules run in a host browser, in server/mp-server.mjs and — through the same JSON protocol — for the Unity client.
// Objectives are decided only from what the Authority already trusts: reported positions (state), its own timers and
// the 'use' hold (interact key). Clients only show the results ('obj', 'round', 'score' events).

/** Mode table. kind: dm (kills score) · solo (free for all) · rounds (elimination-style rounds) · dom · ctf · training. */
export const MODES = {
  duel: { name: '1v1 DUEL', kind: 'dm', perTeam: 1, scoreLimit: 7, timeLimit: 300 },
  tdm: { name: 'TEAM DEATHMATCH', kind: 'dm', perTeam: 15, scoreLimit: 50, timeLimit: 600 },
  ffa: { name: 'FREE FOR ALL', kind: 'solo', perTeam: 16, scoreLimit: 25, timeLimit: 600 }, // perTeam = total players
  elim: { name: 'ELIMINATION', kind: 'rounds', perTeam: 8, roundsToWin: 5, roundTime: 120, timeLimit: 0 },
  snd: { name: 'SEARCH & DESTROY', kind: 'rounds', bomb: true, perTeam: 8, roundsToWin: 6, roundTime: 110, timeLimit: 0 },
  dom: { name: 'DOMINATION', kind: 'dom', perTeam: 15, scoreLimit: 150, timeLimit: 600 },
  ctf: { name: 'CAPTURE THE FLAG', kind: 'ctf', perTeam: 15, scoreLimit: 3, timeLimit: 600 },
  training: { name: 'TRAINING', kind: 'training', perTeam: 15, scoreLimit: 0, timeLimit: 0, respawn: 1 },
};

/** Custom room: settings the leader may change in the lobby, with their allowed range. timeLimit 0 = no clock. */
export const RULE_LIMITS = { scoreLimit: [1, 500], timeLimit: [0, 3600], roundsToWin: [1, 15], roundTime: [30, 600], respawn: [1, 15], perTeam: [1, 16] };
export function cleanRules(mode, input) {
  const out = {}, base = MODES[mode]; if (!base || !input || typeof input !== 'object') return out;
  for (const [k, [lo, hi]] of Object.entries(RULE_LIMITS)) {
    if (!(k in input)) continue; const v = Math.round(Number(input[k])); if (!Number.isFinite(v)) continue;
    if (k === 'perTeam') { out.perTeam = Math.max(1, Math.min(base.perTeam, v)); continue; } // never above what the mode supports
    if ((k === 'roundsToWin' || k === 'roundTime') && base.kind !== 'rounds') continue;
    if (k === 'timeLimit' && v > 0 && v < 60) { out.timeLimit = 60; continue; }
    out[k] = Math.max(lo, Math.min(hi, v));
  }
  return out;
}

// Objective layout inside the Black Cobra base arena (x −130..130, z −192..2). Blue spawns south (z −14), red north (z −182).
export const SND = { attack: 'red', defend: 'blue', sites: [{ id: 'A', x: -60, z: -52 }, { id: 'B', x: 60, z: -52 }], radius: 4, plant: 3, defuse: 6, fuse: 40, blastR: 12, blastDmg: 300, moveLimit: 1.5 };
export const DOM = { points: [{ id: 'A', x: -70, z: -98 }, { id: 'B', x: 0, z: -98 }, { id: 'C', x: 70, z: -98 }], radius: 7, capture: 5, perSecond: 1 };
export const CTF = { bases: { blue: { x: 0, z: -22 }, red: { x: 0, z: -174 } }, radius: 3, returnS: 20 };
export const ROUND_GAP_S = 4, ASSIST_MIN = 20, ASSIST_WINDOW_S = 10;

const dist2 = (p, o) => Math.hypot(p.pos[0] - o.x, p.pos[2] - o.z);
export const OBJ_MAX_ABOVE = 2.5; // m above the ground at the objective: a player on a roof over a site does not count
/** Standing at objective o (within r on the ground; height checked when the Authority has the terrain). */
const at = (A, p, o, r) => dist2(p, o) <= r && (!A.ground || !(p.pos[1] > A.ground(o.x, o.z) + OBJ_MAX_ABOVE));
const other = (t) => (t === 'blue' ? 'red' : 'blue');

/** Search & Destroy bomb: attackers hold 'use' on a site to plant, defenders hold it on the bomb to defuse. */
export class Bomb {
  constructor(A) { this.A = A; this.reset(); }
  reset() { this.planted = null; this.done = false; }
  use(p, on) {
    if (!on) { if (p.use) { p.use = null; this.A.emit({ k: 'obj', t: 'cancel', i: p.id }); } return; }
    if (!p.alive || !p.pos || p.use) return;
    const A = this.A;
    if (p.team === SND.attack && !this.planted) {
      const site = SND.sites.find((s) => at(A, p, s, SND.radius)); if (!site) return;
      p.use = { what: 'plant', site: site.id, t: A.now(), at: [p.pos[0], p.pos[2]] }; A.emit({ k: 'obj', t: 'use', i: p.id, what: 'plant', site: site.id, dur: SND.plant });
    } else if (p.team === SND.defend && this.planted && at(A, p, this.planted, SND.radius)) {
      p.use = { what: 'defuse', site: this.planted.site, t: A.now(), at: [p.pos[0], p.pos[2]] }; A.emit({ k: 'obj', t: 'use', i: p.id, what: 'defuse', site: this.planted.site, dur: SND.defuse });
    }
  }
  tick() {
    const A = this.A, now = A.now(); if (this.done || !A.round || A.round.over) return;
    for (const p of A.players.values()) {
      const u = p.use; if (!u) continue;
      if (!p.alive || !p.pos || Math.hypot(p.pos[0] - u.at[0], p.pos[2] - u.at[1]) > SND.moveLimit) { p.use = null; A.emit({ k: 'obj', t: 'cancel', i: p.id }); continue; }
      if (u.what === 'plant' && !this.planted && now - u.t >= SND.plant) {
        const s = SND.sites.find((x) => x.id === u.site); p.use = null;
        this.planted = { site: s.id, x: p.pos[0], z: p.pos[2], by: p.id, fuseAt: now + SND.fuse };
        A.emit({ k: 'obj', t: 'plant', i: p.id, site: s.id, x: this.planted.x, z: this.planted.z, fuse: SND.fuse });
      } else if (u.what === 'defuse' && this.planted && now - u.t >= SND.defuse) {
        p.use = null; this.done = true; A.emit({ k: 'obj', t: 'defuse', i: p.id, site: this.planted.site }); A.roundEnd(SND.defend, 'defused');
      }
    }
    if (this.planted && !this.done && now >= this.planted.fuseAt) {
      this.done = true; const b = this.planted, s = A.players.get(b.by);
      A.emit({ k: 'obj', t: 'detonate', site: b.site, x: b.x, z: b.z });
      A.roundEnd(SND.attack, 'detonated'); // decided first: the blast's own kills must not turn into a wipe
      if (s) A.blast(s, [b.x, 0.5, b.z], SND.blastR, SND.blastDmg, 'boom', { teamDamage: true });
    }
  }
  /** Rounds end on time only when nothing is planted: the bomb's fuse decides a planted round. */
  get holdsRound() { return !!this.planted && !this.done; }
  snapshot() { return this.planted ? { site: this.planted.site, x: this.planted.x, z: this.planted.z, left: Math.max(0, Math.round(this.planted.fuseAt - this.A.now())) } : null; }
}

/** Domination: stand alone on a point to capture it; every held point scores perSecond for its team. */
export class Domination {
  constructor(A) { this.A = A; this.reset(); }
  reset() { this.pts = DOM.points.map((p) => ({ ...p, owner: null, prog: 0, by: null })); this.acc = { blue: 0, red: 0 }; this.sent = ''; this.sentT = 0; }
  tick(dt) {
    const A = this.A;
    for (const pt of this.pts) {
      const n = { blue: 0, red: 0 }; for (const p of A.players.values()) if (p.alive && p.pos && at(A, p, pt, DOM.radius)) n[p.team] = (n[p.team] || 0) + 1;
      const solo = n.blue > 0 && n.red === 0 ? 'blue' : n.red > 0 && n.blue === 0 ? 'red' : null;
      if (solo && solo !== pt.owner) {
        if (pt.by !== solo) { pt.by = solo; pt.prog = 0; }
        pt.prog = Math.min(1, pt.prog + dt / DOM.capture);
        if (pt.prog >= 1) { pt.owner = solo; pt.prog = 0; pt.by = null; A.emit({ k: 'obj', t: 'cap', id: pt.id, team: solo }); }
      } else if (!solo && !(n.blue && n.red)) { pt.prog = Math.max(0, pt.prog - dt / DOM.capture); if (!pt.prog) pt.by = null; } // empty: progress fades; contested: frozen
      if (pt.owner) this.acc[pt.owner] += dt * DOM.perSecond;
    }
    let changed = false;
    for (const t of ['blue', 'red']) { const whole = Math.floor(this.acc[t]); if (whole > 0) { this.acc[t] -= whole; A.score[t] += whole; changed = true; } }
    if (changed) A.emit({ k: 'score', score: { ...A.score } });
    const key = JSON.stringify(this.snapshot()), now = A.now(); if (key !== this.sent && now - this.sentT >= 0.25) { this.sent = key; this.sentT = now; A.emit({ k: 'obj', t: 'dom', pts: this.snapshot() }); }
    const lim = A.cfg.scoreLimit; if (lim) for (const t of ['blue', 'red']) if (A.score[t] >= lim) { A.end(t); return; }
  }
  snapshot() { return this.pts.map((p) => ({ id: p.id, owner: p.owner, by: p.by, prog: Math.round(p.prog * 100) / 100 })); }
}

/** Capture the flag: touch the enemy flag to take it, bring it to your own flag (which must be home) to score. */
export class Ctf {
  constructor(A) { this.A = A; this.reset(); }
  reset() { this.flags = { blue: this.home('blue'), red: this.home('red') }; }
  home(team) { const b = CTF.bases[team]; return { team, state: 'base', carrier: null, x: b.x, z: b.z, droppedAt: 0 }; }
  send(f) { this.A.emit({ k: 'obj', t: 'flag', team: f.team, state: f.state, carrier: f.carrier, x: f.x, z: f.z }); }
  drop(p) { for (const f of Object.values(this.flags)) if (f.carrier === p.id) { f.state = 'dropped'; f.carrier = null; f.droppedAt = this.A.now(); if (p.pos) { f.x = p.pos[0]; f.z = p.pos[2]; } this.send(f); } }
  tick() {
    const A = this.A, now = A.now();
    for (const f of Object.values(this.flags)) {
      if (f.state === 'carried') { const c = A.players.get(f.carrier); if (!c || !c.alive) { if (c) this.drop(c); else { Object.assign(f, this.home(f.team)); this.send(f); } continue; } if (c.pos) { f.x = c.pos[0]; f.z = c.pos[2]; } }
      if (f.state === 'dropped' && now - f.droppedAt >= CTF.returnS) { Object.assign(f, this.home(f.team)); this.send(f); }
    }
    for (const p of A.players.values()) {
      if (!p.alive || !p.pos) continue;
      const enemy = this.flags[other(p.team)], own = this.flags[p.team];
      if (enemy.state !== 'carried' && at(A, p, enemy, CTF.radius)) { enemy.state = 'carried'; enemy.carrier = p.id; this.send(enemy); }
      if (own.state === 'dropped' && at(A, p, own, CTF.radius)) { Object.assign(own, this.home(own.team)); this.A.emit({ k: 'obj', t: 'return', team: own.team, i: p.id }); this.send(own); }
      if (enemy.carrier === p.id && own.state === 'base' && at(A, p, CTF.bases[p.team], CTF.radius)) {
        Object.assign(enemy, this.home(enemy.team)); A.score[p.team]++; p.caps = (p.caps || 0) + 1;
        A.emit({ k: 'obj', t: 'capture', team: p.team, i: p.id, score: { ...A.score } }); this.send(enemy);
        if (A.cfg.scoreLimit && A.score[p.team] >= A.cfg.scoreLimit) { A.end(p.team); return; }
      }
    }
  }
  snapshot() { return Object.values(this.flags).map((f) => ({ team: f.team, state: f.state, carrier: f.carrier, x: f.x, z: f.z })); }
}

export function objectiveFor(A) {
  const c = A.cfg; return c.bomb ? new Bomb(A) : c.kind === 'dom' ? new Domination(A) : c.kind === 'ctf' ? new Ctf(A) : null;
}
