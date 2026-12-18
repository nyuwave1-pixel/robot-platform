// Multiplayer objectives on the client: markers for bomb sites / capture points / flags, the HUD objective line and
// the announcements. Shows only what the Authority reports ('round', 'obj', 'score' events and the roster snapshot);
// nothing here decides an objective.
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { MODES, TEAM_NAME } from '../net/authority.js';
import { SND, DOM, CTF } from '../net/modes.js';

const COL = { blue: 0x4d9cff, red: 0xff5a48, none: 0xd8d2c0, bomb: 0xffb020 };
const nowS = () => performance.now() / 1000;
const why = { eliminated: 'ENEMY ELIMINATED', wipe: 'BOTH TEAMS DOWN', time: 'TIME', defused: 'BOMB DEFUSED', detonated: 'TARGET DESTROYED' };

function ring(r, color) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.25, r, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.08; g.add(m);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 14, 8, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false }));
  beam.position.y = 7; g.add(beam); g.userData.mats = [m.material, beam.material]; return g;
}
function flag(color) {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, metalness: 0.6, roughness: 0.4 }));
  pole.position.y = 1.3; g.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.62), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.35 }));
  cloth.position.set(0.52, 2.25, 0); g.add(cloth); return g;
}
const paint = (g, color) => { for (const m of g.userData.mats || []) m.color.setHex(color); };

export class MpObjectives {
  constructor(mp) { this.mp = mp; this.group = null; this.kind = null; this.state = {}; this.line = ''; }
  get cfg() { const R = this.mp.roster; return R && R.rules ? { ...MODES[R.mode], ...R.rules } : MODES[this.mp.wantMode] || MODES.duel; }
  y(x, z) { return G.world.groundAt(x, z, 999); }

  /** New match: markers for the mode (rebuilt on every start). */
  build(mode) {
    this.clear(); const m = MODES[mode]; if (!m) return; this.mode = mode; this.kind = m.bomb ? 'snd' : m.kind;
    const g = (this.group = new THREE.Group()); this.marks = {}; this.state = { round: null, bomb: null, pts: null, flags: null };
    if (this.kind === 'snd') for (const s of SND.sites) { const r = ring(SND.radius, COL.bomb); r.position.set(s.x, this.y(s.x, s.z), s.z); g.add(r); this.marks[s.id] = r; }
    if (this.kind === 'dom') for (const p of DOM.points) { const r = ring(DOM.radius, COL.none); r.position.set(p.x, this.y(p.x, p.z), p.z); g.add(r); this.marks[p.id] = r; }
    if (this.kind === 'ctf') for (const t of ['blue', 'red']) {
      const b = CTF.bases[t], base = ring(CTF.radius, COL[t]); base.position.set(b.x, this.y(b.x, b.z), b.z); g.add(base);
      const f = flag(COL[t]); f.position.copy(base.position); g.add(f); this.marks['flag_' + t] = f;
    }
    if (this.kind === 'snd') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.25, 0.3), new THREE.MeshStandardMaterial({ color: 0x2c2c26, emissive: 0xff3010, emissiveIntensity: 0.6 })); b.visible = false; g.add(b); this.marks.bomb = b; }
    G.scene.add(g);
  }
  clear() { if (this.group) G.scene.remove(this.group); this.group = null; this.marks = {}; this.kind = null; this.line = ''; this.using = false; }

  /** Joined mid-match: take the roster's snapshot. */
  fromRoster(R) {
    if (!this.group || !R) return;
    if (R.round) this.state.round = { n: R.round.n, endsAt: nowS() + R.round.left, over: R.round.over };
    const o = R.obj; if (!o) return;
    if (this.kind === 'snd') this.setBomb(o && o.site ? { site: o.site, x: o.x, z: o.z, endsAt: nowS() + o.left } : null);
    if (this.kind === 'dom' && Array.isArray(o)) this.setPoints(o);
    if (this.kind === 'ctf' && Array.isArray(o)) for (const f of o) this.setFlag(f);
  }
  setBomb(b) { this.state.bomb = b; const m = this.marks.bomb; if (!m) return; m.visible = !!b; if (b) m.position.set(b.x, this.y(b.x, b.z) + 0.13, b.z); }
  setPoints(pts) { this.state.pts = pts; for (const p of pts) { const r = this.marks[p.id]; if (r) paint(r, p.owner ? COL[p.owner] : p.by && p.prog > 0 ? COL.none : COL.none); } }
  setFlag(f) { (this.state.flags = this.state.flags || {})[f.team] = f; const m = this.marks['flag_' + f.team]; if (m && !f.carrier) m.position.set(f.x, this.y(f.x, f.z), f.z); }

  name(id) { const mp = this.mp; if (id === mp.id) return mp.name; const p = mp.roster && mp.roster.players.find((q) => q.i === id); return p ? p.n : '?'; }

  onRound(e) {
    const mp = this.mp; if (mp.roster && e.score) mp.roster.score = e.score;
    if (e.t === 'start') {
      this.state.round = { n: e.n, endsAt: nowS() + e.left, over: false }; this.setBomb(null);
      G.hud.banner('ROUND ' + e.n, this.kind === 'snd' ? (mp.myTeam === SND.attack ? 'ATTACK — PLANT THE BOMB ON A OR B' : 'DEFEND — STOP THE PLANT, DEFUSE IF THEY DO') : 'ELIMINATE THE ENEMY TEAM — NO RESPAWNS');
    } else {
      if (this.state.round) this.state.round.over = true;
      const head = e.winner === 'draw' ? 'ROUND DRAW' : (e.winner === mp.myTeam ? 'ROUND WON' : 'ROUND LOST');
      G.hud.banner(head, `${why[e.why] || ''}${e.winner !== 'draw' ? ' — ' + TEAM_NAME[e.winner] : ''} · ${e.score.blue} : ${e.score.red}`);
      G.audio.play(e.winner === mp.myTeam ? 'ui:ok' : 'click');
    }
  }
  onObj(e) {
    const mp = this.mp, me = e.i === mp.id;
    switch (e.t) {
      case 'use': if (me) { this.useUntil = nowS() + e.dur; this.useWhat = e.what; } break;
      case 'cancel': if (me) { this.useUntil = 0; G.hud.toast(this.useWhat === 'defuse' ? 'DEFUSE CANCELLED' : 'PLANT CANCELLED', true); } break;
      case 'plant': this.useUntil = 0; this.setBomb({ site: e.site, x: e.x, z: e.z, endsAt: nowS() + e.fuse }); G.hud.banner('BOMB PLANTED', 'SITE ' + e.site + (mp.myTeam === SND.defend ? ' — DEFUSE IT' : ' — DEFEND IT')); G.audio.play('beep', { x: e.x, y: this.y(e.x, e.z), z: e.z }, { f: 880 }); break;
      case 'defuse': this.useUntil = 0; this.setBomb(null); G.hud.toast('BOMB DEFUSED BY ' + this.name(e.i)); break;
      case 'detonate': this.setBomb(null); G.fx.explode(e.x, this.y(e.x, e.z) + 0.5, e.z, SND.blastR, 'remote', 0); break; // visuals only (dmg 0): health comes from 'dmg'
      case 'cap': G.hud.toast(`POINT ${e.id} — ${TEAM_NAME[e.team]}`, e.team !== mp.myTeam); break;
      case 'dom': this.setPoints(e.pts); break;
      case 'flag': this.setFlag(e); if (e.state === 'carried') G.hud.toast(`${this.name(e.carrier)} HAS THE ${TEAM_NAME[e.team]} FLAG`, e.team === mp.myTeam); else if (e.state === 'dropped') G.hud.toast(`${TEAM_NAME[e.team]} FLAG DROPPED`); break;
      case 'return': G.hud.toast(`${TEAM_NAME[e.team]} FLAG RETURNED`); break;
      case 'capture': if (mp.roster) mp.roster.score = e.score; G.hud.banner('FLAG CAPTURED', `${this.name(e.i)} — ${TEAM_NAME[e.team]} · ${e.score.blue} : ${e.score.red}`); break;
    }
  }

  /** Per frame: carried flags follow their carrier; the 'use' key (E) for planting / defusing; the HUD line. */
  update() {
    const mp = this.mp; if (!this.group) return;
    if (this.state.flags) for (const f of Object.values(this.state.flags)) if (f.carrier) {
      const m = this.marks['flag_' + f.team], P = f.carrier === mp.id ? G.player.pos : mp.remotes.get(f.carrier) && mp.remotes.get(f.carrier).pos;
      if (m && P) m.position.set(P.x - 0.3, P.y + 0.4, P.z);
    }
    if (this.kind === 'snd') { const want = !!(G.player.alive && G.input.down('KeyE')); if (want !== this.using) { this.using = want; mp.toHost({ k: 'use', on: want }); } }
    this.line = this.text();
  }
  text() {
    const mp = this.mp, s = this.state, t = nowS();
    if (this.useUntil > t) return `${this.useWhat === 'defuse' ? 'DEFUSING' : 'PLANTING'} ${'▮'.repeat(Math.ceil((this.useUntil - t) * 2))}`;
    if (this.kind === 'snd') {
      if (s.bomb) return `BOMB ON ${s.bomb.site} · ${Math.max(0, Math.ceil(s.bomb.endsAt - t))}s${mp.myTeam === SND.defend ? ' · HOLD E ON IT TO DEFUSE' : ''}`;
      return mp.myTeam === SND.attack ? 'HOLD E ON SITE A OR B TO PLANT' : 'DEFEND SITES A AND B';
    }
    if (this.kind === 'dom' && s.pts) return s.pts.map((p) => `${p.id}:${p.owner ? (p.owner === mp.myTeam ? '◆' : '◇') : '·'}`).join('  ');
    if (this.kind === 'ctf' && s.flags) { const mine = s.flags[mp.myTeam], theirs = s.flags[mp.myTeam === 'blue' ? 'red' : 'blue']; return `YOUR FLAG ${mine ? mine.state.toUpperCase() : 'BASE'} · ENEMY FLAG ${theirs ? theirs.state.toUpperCase() : 'BASE'}`; }
    if (this.kind === 'rounds' && s.round) return `ROUND ${s.round.n} · ELIMINATION`;
    if (this.kind === 'training') return 'TRAINING — NO SCORE';
    return '';
  }
  /** Seconds left on the clock the HUD should show: the round clock in round modes, otherwise the match clock (0 = none). */
  clock(matchLeft) { const r = this.state.round; if (r && !r.over) return Math.max(0, r.endsAt - nowS()); return matchLeft; }
}
