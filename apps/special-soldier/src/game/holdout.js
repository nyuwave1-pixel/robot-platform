// HOLDOUT — single-player wave survival on the airfield landing zone.
// Waves of BLACK COBRA come in from the runway, the hangars and the port road; each fifth wave changes the rules
// (armour column, sniper overwatch, elite strike). Between waves a supply break: free ammo at the crate, a med kit
// or a mortar strike bought with the score you earned. One life: the run ends when you fall; the best wave is kept.
// The wave plan and prices live in src/config/holdout.js (pure data, tested in node).
import * as THREE from 'three';
import { G } from '../core/ctx.js';
import { fmtTime } from '../core/util.js';
import { POI } from '../world/build.js';

import { FIELD_MODS, COMBOS, computeMods, offerFor, modPrice, newCombos } from '../config/fieldmods.js';
import { HOLD_SOURCES, HOLD_SNIPERS, HOLD_BREAK_S, HOLD_FIRST_S, HOLD_STALL_S, MORTAR, HOLD_MODS, holdoutWave, supplyLeft, holdPrice, holdRecord, holdNewMedal } from '../config/holdout.js';
/** Medal gong pitch by tier: each step up rings a little brighter. */
export const MEDAL_RATE = { bronze: 0.9, silver: 1, gold: 1.12 };
export * from '../config/holdout.js';

const crateMat = new THREE.MeshStandardMaterial({ color: 0x4a5a34, roughness: 0.8 }), stripeMat = new THREE.MeshStandardMaterial({ color: 0xe8d060, emissive: 0x6a5a10, emissiveIntensity: 0.6 });
function supplyCrate() {
  const g = new THREE.Group(), box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), crateMat); box.position.y = 0.4; box.castShadow = true; g.add(box);
  const s = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.12, 0.92), stripeMat); s.position.y = 0.55; g.add(s);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.7, 32), new THREE.MeshBasicMaterial({ color: 0xe8d060, transparent: true, opacity: 0.5, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring); g.userData.ring = ring;
  return g;
}

const PAD = () => POI.helipad, top = (x, z) => G.world.groundAt(x, z, 999);
const E = () => G.enemies;

export const HOLDOUT = {
  code: 'HOLDOUT', name: 'LANDING ZONE', zone: 'SURVIVAL · AIRFIELD HELIPAD', sky: 'dusk', holdout: true, unlocks: [],
  spawn: () => ({ x: PAD().x - 4, z: PAD().z + 2, yaw: Math.PI / 2 }),
  brief: ['Hold the airfield helipad against endless BLACK COBRA waves. One life — the run ends when you fall.', 'Every fifth wave changes the rules: armour, sniper overwatch, an elite strike from two sides.', 'Between waves: free ammo at the supply crate; spend your score on a med kit, a mortar strike on the next entry, or one of two FIELD MODS — own the right pair and a COMBO switches on.'],
  setup(M) {
    const p = PAD(); M.hold = { diff: G.settings.difficulty, prevBest: holdRecord(G.save.holdout, G.settings.difficulty).best, medal: null, wave: 0, cleared: 0, phase: 'break', t: HOLD_FIRST_S, spent: 0, mortar: false, strike: null, waveT: 0, plan: null, stallT: 0, mods: [] };
    G.mods = computeMods([]);
    if (M.holdCrate) G.scene.remove(M.holdCrate); const c = (M.holdCrate = supplyCrate()), cx = p.x - 7, cz = p.z + 6; c.position.set(cx, top(cx, cz), cz); G.scene.add(c);
    const y = top(cx, cz) + 0.8, at = { x: cx, y, z: cz }, open = () => M.hold.phase === 'break', cost = (k) => holdPrice(k, M.hold.cleared);
    M.holdItems = [
      { ...at, r: 2.4, label: 'RESUPPLY AMMO — FREE', hold: 0.6, repeat: 1.2, enabled: () => open() && !M.hold.ammo, act: () => { M.hold.ammo = true; G.weapons.resupply(); G.audio.play('rec:ammo_pick', null, { g: 1.6, fb: 'reload' }); } },
      { x: cx + 1.3, y, z: cz, r: 2.4, get label() { return `BUY MED KIT — ${cost('medkit')} PTS`; }, hold: 0.6, repeat: 1.2, enabled: () => open() && supplyLeft(M.stats.score, M.hold.spent) >= cost('medkit'), act: () => { M.hold.spent += cost('medkit'); G.player.medkits++; G.hud.toast(`MED KIT +1 · ${G.player.medkits} CARRIED`); G.audio.play('rec:crate_open', null, { g: 1.2, fb: 'wood' }); G.audio.play('heal'); } },
      ...[0, 1].map((slot) => modItem(M, slot, { x: cx + (slot ? 0.65 : -0.65), y, z: cz - 1.3 }, open)),
      { x: cx - 1.3, y, z: cz, r: 2.4, get label() { return `CALL MORTAR ON NEXT ENTRY — ${cost('mortar')} PTS`; }, hold: 0.9, repeat: 1.2, enabled: () => open() && !M.hold.mortar && supplyLeft(M.stats.score, M.hold.spent) >= cost('mortar'), act: () => { M.hold.spent += cost('mortar'); M.hold.mortar = true; G.hud.radio('FIRE BASE: Copy, mortar laid on the next entry. Shells out when they show.'); G.audio.play('radio'); } },
    ];
  },
  objectives: [{ type: 'custom', text: 'Hold the landing zone', marker: () => { const h = G.mission.hold; return h && h.phase === 'break' ? { x: G.mission.holdCrate.position.x, z: G.mission.holdCrate.position.z } : null; }, check: () => false,
    textFn: (M) => { const h = M.hold; if (!h) return ''; const pts = supplyLeft(M.stats.score, h.spent); if (h.phase === 'break') return `${h.wave ? 'WAVE ' + h.wave + ' CLEARED — ' : ''}SUPPLY BREAK ${fmtTime(Math.max(0, h.t))} · ${pts} PTS · crate: ammo / med kit / mortar / field mods${h.mods.length ? ' · MODS ' + h.mods.length : ''}`; return `WAVE ${h.wave} · ${HOLD_MODS[h.plan.mod].name} — ${E().count('hold')} hostiles · ${pts} PTS`; } }],
  tick(M, dt) {
    const h = M.hold; if (!h) return;
    M.interactables.length = 0; if (h.phase === 'break') M.interactables.push(...M.holdItems);
    if (M.holdCrate) M.holdCrate.userData.ring.material.opacity = h.phase === 'break' ? 0.35 + 0.25 * Math.sin(G.time * 4) : 0.08;
    if (h.strike) tickMortar(h, dt);
    if (h.phase === 'break') { h.t -= dt; if (h.t <= 0) startWave(M); return; }
    h.waveT += dt; const left = E().count('hold');
    if (left === 0) return endWave(M);
    if (h.waveT > HOLD_STALL_S && (h.stallT -= dt) <= 0) { h.stallT = 5; for (const e of E().list) if (e.alive && e.group === 'hold' && !e.type.vehicle && !e.hold) { e.lk.copy(G.player.pos); e.goal = e.lk.clone(); e.atGoal = false; } } // stragglers come to you
  },
  alarm() {},
};

function startWave(M) {
  const h = M.hold; h.wave++; h.phase = 'wave'; h.waveT = 0; h.stallT = 0; h.ammo = false; const plan = (h.plan = holdoutWave(h.wave)), p = PAD(), md = HOLD_MODS[plan.mod];
  if (plan.mod === 'armor') { const L = E().list; for (let i = L.length - 1; i >= 0; i--) if (!L[i].alive && L[i].type.vehicle) { G.scene.remove(L[i].model); L.splice(i, 1); } } /* the last column's wreck makes room */
  plan.list.forEach(([k, s], i) => {
    let x, z, o = { group: 'hold', squad: 'hold', alert: true };
    if (s === -1) { x = 166; z = -297; o = { group: 'hold', squad: 'hold', yaw: -1.57 }; }
    else if (s <= -2) { [x, z] = HOLD_SNIPERS[-2 - s]; o = { group: 'hold', squad: 'hold', yaw: Math.atan2(p.x - x, p.z - z), y: top(x, z) }; }
    else { const S = HOLD_SOURCES[s], a = i * 2.39; x = S.x + Math.cos(a) * (1.5 + (i % 3)); z = S.z + Math.sin(a) * (1.5 + (i % 3)); }
    const e = G.enemies.spawn(k, x, z, o); if (o.alert) { e.lk.set(p.x, e.pos.y, p.z); e.goal = e.lk.clone(); e.atGoal = false; }
  });
  G.hud.banner('WAVE ' + h.wave, `${md.name} — ${plan.src.map((s) => HOLD_SOURCES[s].id).join(' + ')}`); G.audio.play(plan.mod === 'armor' ? 'rec:hold_siren' : 'rec:hold_horn', null, { g: plan.mod === 'armor' ? 1.1 : 0.9, fb: 'alarm' }); // armour waves get the base siren; the rest the horn
  G.hud.radio(`REAPER: ${md.line}`);
  if (h.mortar) { h.mortar = false; const S = HOLD_SOURCES[plan.src[0]]; h.strike = { x: S.x, z: S.z, t: -MORTAR.delay, n: 0 }; G.fx.smokes.push({ x: S.x, y: top(S.x, S.z), z: S.z, life: 12, color: 0xd03020 });
    for (let i = 0; i < MORTAR.shells; i++) G.audio.play('rec:mortar_fire', null, { g: 0.45, rate: 0.8, t: 0.4 + i * MORTAR.gap }); } // the fire base's tubes, far behind you: reports first, impacts ~2 s later
  G.hud.objective(M.objText(), true);
}
function endWave(M) {
  const h = M.hold; h.cleared = h.wave; h.phase = 'break'; h.t = HOLD_BREAK_S; const bonus = Math.round(100 * h.wave * (G.mods ? G.mods.bonus : 1)); M.stats.score += bonus; h.offer = offerFor(h.wave, h.mods);
  const md = holdNewMedal(Math.max(h.prevBest, h.medal ? h.medal.wave : 0), h.cleared); // first time past a medal wave on this difficulty: the medal is the headline
  if (md) { h.medal = md; G.hud.banner(`${md.label} MEDAL`, `WAVE ${h.wave} CLEARED · +${bonus} PTS · SUPPLY BREAK ${HOLD_BREAK_S}s`); G.audio.play('rec:hold_medal', null, { rate: MEDAL_RATE[md.id], fb: 'ui:ok' }); }
  else { G.hud.banner(`WAVE ${h.wave} CLEARED`, `+${bonus} PTS · SUPPLY BREAK ${HOLD_BREAK_S}s`); G.audio.play('ui:ok'); }
  if (G.player.health < 100) G.player.health = Math.min(100, G.player.health + 25); // a breather heals a little; med kits do the rest
  G.hud.objective(M.objText(), true);
}
/** A FIELD MOD slot at the crate: shows one of this break's offers (config/fieldmods.js offerFor) and buys it with supply points. */
function modItem(M, slot, at, open) {
  const id = () => { const h = M.hold; return (h.offer || offerFor(h.wave, h.mods))[slot]; };
  const price = () => modPrice(M.hold.mods.length);
  return {
    ...at, r: 1.6, hold: 0.9, repeat: 1.2,
    get label() { const m = FIELD_MODS[id()]; return m ? `FIELD MOD: ${m.name} — ${price()} PTS · ${m.line}` : ''; },
    enabled: () => open() && !!id() && supplyLeft(M.stats.score, M.hold.spent) >= price(),
    act: () => {
      const h = M.hold, mid = id(), m = FIELD_MODS[mid]; if (!m) return;
      const fresh = newCombos(h.mods, mid);
      h.spent += price(); h.mods.push(mid); G.mods = computeMods(h.mods);
      h.offer = offerFor(h.wave, h.mods); // the other slot refreshes so you never see an owned mod
      if (m.armorNow) G.player.armor = Math.min(100, G.player.armor + m.armorNow);
      G.hud.toast(`${m.name} INSTALLED · ${h.mods.length} MOD${h.mods.length > 1 ? 'S' : ''}`); G.audio.play('ui:ok');
      for (const c of fresh) { G.hud.banner(`COMBO: ${COMBOS[c].name}`, COMBOS[c].line); G.audio.play('radio'); }
      G.hud.objective(M.objText(), true);
    },
  };
}

function tickMortar(h, dt) {
  const s = h.strike; s.t += dt; if (s.t < 0) return;
  while (s.n < MORTAR.shells && s.t >= s.n * MORTAR.gap) {
    let cx = s.x, cz = s.z, k = 0; for (const e of E().list) if (e.alive && e.group === 'hold' && !e.type.vehicle && Math.hypot(e.home.x - s.x, e.home.z - s.z) < 12) { cx = (cx * k + e.pos.x) / (k + 1); cz = (cz * k + e.pos.z) / (k + 1); k++; } /* walks with the group that came in from the marked entry */
    const a = s.n * 2.1, r = s.n ? 2 + (s.n % 3) * 1.5 : 0, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    G.fx.explode(x, top(x, z), z, MORTAR.radius, 'support', MORTAR.dmg); s.n++;
  }
  if (s.n >= MORTAR.shells) h.strike = null;
}
