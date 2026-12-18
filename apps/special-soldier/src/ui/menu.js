// Front-end: main menu (over a live 3D scene), campaign / operations / armory / operator / settings screens,
// mission briefing, pause, KIA and after-action report. Every button is wired to working behaviour.
import { G } from '../core/ctx.js';
import { fmtTime } from '../core/util.js';
import { storeSave, resetSave, loadSave, DIFFICULTY } from '../core/save.js';
import { WEAPONS, burstDps, effectiveDps, hitChance, timeToKill, cycleTime } from '../config/weapons.js';
import { MISSIONS, unlockedWeapons } from '../game/missions.js';
import { HOLDOUT, holdoutWave, HOLD_MODS, HOLD_BREAK_S, MORTAR, holdPrice, holdRecord, HOLD_MEDALS, holdMedal, holdNextMedal, MEDAL_RATE } from '../game/holdout.js';
/** A HOLDOUT medal chip: disc in the medal's colour + its name. `off` = not earned yet (dark silhouette). */
const medalChip = (m, cls = '') => `<span class="medal ${cls}" style="--mc:${m.color}"><i></i>${m.label}</span>`;
const nextMedalLine = (n) => (n ? `Next medal: ${n.label} — clear wave ${n.wave}` : 'All medals held');
import { GEAR } from '../game/gear.js';
import { ENEMY_TYPES } from '../game/enemies.js';
import { CREDITS } from '../config/credits.js';
import { INTEL, intelTotal } from '../config/intel.js';
import { UNITY_EDITION, unityEditionUrl } from '../config/editions.js';
import { hudSettingsHtml, bindHudSettings } from './hudprefs.js';
import { drawOpMap, objectiveLabels } from './opmap.js';
import { LANGS, applyLanguage } from './i18n.js';
import { shopBody, buyItem, refreshShop, pickCamo, SUPPLY } from './shop.js';
import { missionOpen } from '../config/shop.js';

const MAIN = [['campaign', 'CAMPAIGN', 'Operation: Island Invasion — 5 missions'], ['training', 'BOOT CAMP', 'Firing range · learn the controls · difficulty test'], ['holdout', 'HOLDOUT', 'Wave survival at the airfield LZ · one life'], ['operations', 'OPERATIONS', 'Mission records & intel'], ['weapons', 'WEAPONS', 'Armory, DPS data, loadout'], ['operator', 'OPERATOR', 'Profile, equipment, service record'], ['edition', 'PLAY MODE', 'Classic campaign or the Unity edition'], ['shop', 'PP SHOP', 'BIT PARK points — cosmetics, unlocks, supplies'],['settings', 'SETTINGS', 'Graphics, controls, audio'], ['exit', 'EXIT GAME', '']];
const KEYS = [['W A S D', 'Move'], ['MOUSE', 'Look'], ['SHIFT', 'Sprint'], ['CTRL / C', 'Crouch · slide while sprinting'], ['Z', 'Prone'], ['SPACE', 'Jump / stand'], ['LMB', 'Fire'], ['RMB', 'Aim down sights (peeks from cover)'], ['R', 'Reload'], ['V', 'Fire mode'], ['1 2 3 · Q · WHEEL', 'Switch weapon'], ['G', 'Frag grenade'], ['E', 'Interact (hold where shown)'], ['F · X', 'Use / cycle tactical equipment'], ['N · T · L', 'Night vision · thermal · tac light'], ['B', 'Recon drone'], ['H', 'Med kit'], ['TAB', 'Tactical map'], ['ESC', 'Pause']];
export const TIPS = ['A sentry who survives five seconds after spotting you calls a reaction force. Silence him first.',
  'Crouch [CTRL] to steady your aim; go prone [Z] behind low cover.',
  'Headshots deal 2.6× damage. Body armour soaks half of torso hits.',
  'Your health recovers when you stay out of fire for a few seconds.',
  'The red arrows around the crosshair point at whoever is shooting you.',
  'Thunder covers gunfire during storms — use it.',
  'Launch the recon drone [B] to tag hostiles before you commit.',
  'Explosive barrels and vehicles chain-detonate. Lure enemies past them.',
  'Reload behind cover. A half-empty magazine is the most dangerous kind.',
  'Thermal [T] sees through rain, fog and foliage, but not through walls.'];
const tip = () => `<div class="tip"><b>TIP</b> ${TIPS[Math.floor(Math.random() * TIPS.length)]}</div>`;
const bar = (v, max, cls = '') => `<span class="sb ${cls}"><i style="width:${Math.min(100, (v / max) * 100).toFixed(0)}%"></i></span>`;

export class Menu {
  constructor() {
    this.el = document.getElementById('menu'); this.screen = null; this.sel = 'm4';
    this.el.addEventListener('click', (e) => { const t = e.target.closest('[data-a]'); if (!t || t.classList.contains('locked')) return; G.audio.init(); G.audio.play('ui:ok'); this.act(t.dataset.a, t.dataset.v); });
    this.el.addEventListener('mouseover', (e) => { const t = e.target.closest('[data-a]'); if (t && t !== this.hov) { this.hov = t; G.audio.play('ui:hover'); } });
    bindHudSettings(this.el);
    this.el.addEventListener('input', (e) => { const t = e.target; if (t.dataset.set) this.setting(t.dataset.set, t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value, t); if (t.dataset.cs !== undefined) { G.save.callsign = t.value.toUpperCase().slice(0, 14) || 'GHOST 0-7'; storeSave(G.save); } });
  }
  open(html, cls = '') { this.el.className = 'on ' + cls; this.el.innerHTML = html; }
  hide() { this.el.className = ''; this.el.innerHTML = ''; this.screen = null; }
  frame(title, body, back = 'main') { return `<div class="panel"><header><h2>${title}</h2><button data-a="${back}">◂ BACK</button></header><div class="body">${body}</div></div>`; }
  act(a, v) {
    switch (a) {
      case 'main': return this.main(); case 'campaign': return this.campaign(); case 'operations': return this.operations(); case 'weapons': return this.weapons(); case 'operator': return this.operator(); case 'settings': return this.settings(v || 'main'); case 'attrib': return this.attributions(v || 'main'); case 'multiplayer': return this.multiplayer(); case 'edition': return this.edition();
      case 'shop': return this.shop(); case 'buy': return buyItem(v); case 'shopRefresh': return refreshShop();
      case 'camo': pickCamo(v); storeSave(G.save); return this.shop();
      case 'supply': G.shop.supplyPick = !G.shop.supplyPick; return this.briefing(+v);
      case 'revive': return G.reviveHere();
      case 'playUnity': return this.playUnity(); case 'exit': return this.exit(); case 'pauseBack': return this.pause();
      case 'brief': return this.briefing(+v); case 'deploy': if (+v === 0 && !G.save.training && !G.save.skipTraining && !G.test) return this.firstRun(); return G.startMission(+v);
      case 'training': return G.startMission('training');
      case 'holdout': return this.holdout(); case 'holdGo': return G.startMission('holdout'); case 'endRun': G.menu.hide(); return G.onHoldoutEnd('quit');
      case 'intel': return this.intelArchive();
      case 'skipTraining': G.save.skipTraining = true; storeSave(G.save); return G.startMission(0);
      case 'trainApply': G.settings.difficulty = v; storeSave(G.save); return this.campaign();
      case 'diff': G.settings.difficulty = v; storeSave(G.save); return this.campaign();
      case 'holdDiff': G.settings.difficulty = v; storeSave(G.save); return this.holdout();
      case 'wsel': this.sel = v; return this.weapons();
      case 'equip': { const L = G.save.loadout, w = WEAPONS[this.sel]; if (w.slot === 'sidearm') L.sidearm = this.sel; else if (v === 'secondary') { if (L.primary === this.sel) L.primary = L.secondary; L.secondary = this.sel; } else { if (L.secondary === this.sel) L.secondary = L.primary; L.primary = this.sel; } storeSave(G.save); return this.weapons(); }
      case 'resume': return G.resume(); case 'restart': return G.respawn(); case 'restartMission': return G.startMission(G.mission.idx, true); case 'quit': return G.toMenu();
      case 'next': return G.mission.idx + 1 < MISSIONS.length ? this.briefing(G.mission.idx + 1) : this.credits();
      case 'wipe': if (v === 'yes') { resetSave(); G.save = loadSave(); G.settings = G.save.settings; G.applySettings(); return this.operator(); } return this.operator(true);
      case 'exitYes': G.audio.stopLoops(); window.close(); return this.open(`<div class="panel small"><h2>SESSION ENDED</h2><p>Your progress is saved. You can close this window.</p><button data-a="main">RETURN TO MAIN MENU</button></div>`);
    }
  }
  main() {
    this.screen = 'main'; const p = G.save.progress;
    this.open(`<div class="title"><div class="kicker">INTERNATIONAL SPECIAL OPERATIONS COMMAND · SQUAD 07</div><h1>SPECIAL<br><span>SOLDIER</span></h1><div class="sub">OPERATION: ISLAND INVASION</div></div>
      <nav>${MAIN.map(([a, t, d], i) => `<button data-a="${a}"><em>${String(i + 1).padStart(2, '0')}</em><b>${t}</b><small>${d}</small></button>`).join('')}</nav>
      <div class="status"><div><b style="${G.shop.fx.callsignColor ? 'color:' + G.shop.fx.callsignColor : ''}">${G.save.callsign}</b> · CAMPAIGN ${Math.min(p, 5)}/5 · ${DIFFICULTY[G.settings.difficulty].label}</div><div>PLAYABLE PROTOTYPE v0.23 · THREE.JS / WEBGL2 · CHARACTERS: HIGGSFIELD · WORLD: BLENDER 5.3 · TEXTURES & AUDIO: CC0</div></div>`, 'main');
  }
  campaign() {
    const p = G.save.progress;
    this.open(this.frame('CAMPAIGN — OPERATION: ISLAND INVASION', `<p class="lead">2029. An unregistered island in the outer Pacific hides a bio-chemical research facility run by the armed organisation <b>BLACK COBRA</b>. SQUAD 07 goes in by boat, before dawn.</p>
      <div class="diff">DIFFICULTY ${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-a="diff" data-v="${k}" class="${G.settings.difficulty === k ? 'on' : ''}">${d.label}</button>`).join('')}<small>Scales enemy detection range, reaction time, accuracy and damage.</small></div>
      <div class="missions">${MISSIONS.map((m, i) => { const locked = !missionOpen(i, p, G.shop.fx), best = G.save.best[i]; return `<button data-a="brief" data-v="${i}" class="mcard ${locked ? 'locked' : ''} ${i === Math.min(p, 4) ? 'cur' : ''}"><em>${m.code}</em><b>${m.name}</b><small>${m.zone}</small><span>${locked ? '🔒 LOCKED' : best ? `GRADE ${best.grade} · ${fmtTime(best.time)}` : 'AVAILABLE'}</span></button>`; }).join('')}</div>`));
  }
  /** Title card: logo over the live menu scene; any key or click opens the main menu. */
  title() {
    this.screen = 'title';
    this.open(`<div class="titlecard"><div class="kicker">SQUAD 07 · OPERATION: ISLAND INVASION</div><h1>SPECIAL<br><span>SOLDIER</span></h1><div class="press">PRESS ANY KEY</div><div class="foot">Mouse + keyboard · headphones recommended</div></div>`, 'title');
    const go = (e) => { if (this.screen !== 'title') return; if (e && e.type === 'keydown' && (e.repeat || e.code === 'F12')) return; removeEventListener('keydown', go); this.el.removeEventListener('click', go); G.audio.init(); G.audio.play('ui:ok'); this.main(); };
    addEventListener('keydown', go); this.el.addEventListener('click', go);
  }
  /** First deployment for a new operator: suggest boot camp (it recommends a difficulty). */
  firstRun() {
    this.open(`<div class="panel small"><h2>NEW OPERATOR</h2><p>First time on the island? <b>BOOT CAMP</b> takes about three minutes: movement, firing, grenades and a timed run that recommends your difficulty.</p><div class="col"><button class="primary" data-a="training">▶ START BOOT CAMP</button><button data-a="skipTraining">SKIP — DEPLOY NOW</button><button data-a="campaign">BACK</button></div></div>`);
  }
  trainingResult(t) {
    const R = DIFFICULTY[t.rec].label, cur = DIFFICULTY[G.settings.difficulty].label;
    this.open(`<div class="panel small"><h2>BOOT CAMP — RESULTS</h2><table class="tbl"><tr><td>Timed run (8 targets)</td><td>${t.time.toFixed(1)} s</td></tr><tr><td>Accuracy</td><td>${t.acc}% (${t.shots} shots)</td></tr><tr><td>Total time on the range</td><td>${fmtTime(t.total)}</td></tr><tr><td><b>Recommended difficulty</b></td><td><b>${R}</b></td></tr></table>
      <p><small>Under 16 s with 55 % accuracy → VETERAN · under 32 s with 30 % → REGULAR · otherwise RECRUIT. Current: ${cur}.</small></p>
      <div class="col"><button class="primary" data-a="trainApply" data-v="${t.rec}">USE ${R} · GO TO CAMPAIGN</button><button data-a="campaign">KEEP ${cur} · GO TO CAMPAIGN</button><button data-a="training">RETRY BOOT CAMP</button><button data-a="main">MAIN MENU</button></div></div>`);
  }
  briefing(i) {
    const m = MISSIONS[i];
    const lab = objectiveLabels(m);
    this.open(this.frame(`${m.code} — ${m.name}`, `<div class="brief"><div><h3>${m.zone}</h3><canvas id="opMap" class="opmap" width="640" height="300"></canvas>${m.brief.map((b) => `<p>${b}</p>`).join('')}<h3>OBJECTIVES</h3><ol class="objs">${m.objectives.map((o, k) => `<li><em>${lab[k]}</em>${o.type === 'any' ? `${o.text}: ${o.parts.map((q, j) => `<b>${'AB'[j]}</b> ${q.text}`).join(' · ')}` : o.text}</li>`).join('')}</ol></div>
      <aside><h3>LOADOUT</h3><ul>${['primary', 'secondary', 'sidearm'].map((s, k) => `<li><em>${k + 1}</em> ${WEAPONS[G.save.loadout[s]].name}</li>`).join('')}</ul><button data-a="weapons">CHANGE LOADOUT</button><h3>REWARD</h3><ul>${m.unlocks.map((u) => `<li>${u}</li>`).join('')}</ul><h3>DIFFICULTY</h3><p>${DIFFICULTY[G.settings.difficulty].label}</p>${this.supplyHtml(i)}</aside></div>
      <div class="actions">${tip()}<button class="primary" data-a="deploy" data-v="${i}">▶ DEPLOY</button></div>`, 'campaign'));
    drawOpMap(document.getElementById('opMap'), m); // insertion point, numbered objectives and route on the real island
  }
  operations() {
    const iv = G.save.intel || {}, ig = Object.values(iv).reduce((n, a) => n + a.length, 0);
    this.open(this.frame('OPERATIONS — MISSION RECORDS', `<div class="actions" style="justify-content:flex-start;margin:0 0 12px"><button data-a="intel">INTEL ARCHIVE — ${ig}/${intelTotal()}</button><button data-a="multiplayer">MULTIPLAYER — DESIGN STATUS</button></div><table class="tbl"><tr><th>OPERATION</th><th>ZONE</th><th>STATUS</th><th>GRADE</th><th>TIME</th><th>KILLS</th><th>ACCURACY</th><th>ALARMS</th></tr>${MISSIONS.map((m, i) => { const b = G.save.best[i]; return `<tr><td><b>${m.code}</b> ${m.name}</td><td>${m.zone}</td><td>${b ? 'COMPLETE' : i <= G.save.progress ? 'AVAILABLE' : 'LOCKED'}</td><td>${b ? b.grade : '—'}</td><td>${b ? fmtTime(b.time) : '—'}</td><td>${b ? b.kills : '—'}</td><td>${b ? b.acc + '%' : '—'}</td><td>${b ? b.alarms : '—'}</td></tr>`; }).join('')}</table>
      <h3>THREAT INTEL — BLACK COBRA ORDER OF BATTLE</h3><table class="tbl"><tr><th>TYPE</th><th>HEALTH</th><th>ARMOR</th><th>BEHAVIOUR</th><th>BURST DPS</th></tr>${Object.values(ENEMY_TYPES).map((t) => `<tr><td><b>${t.name}</b></td><td>${t.hp}</td><td>${t.armor}</td><td>${{ cover: 'Holds cover, peeks to fire, falls back when hurt', push: 'Advances cover to cover', hold: t.vehicle ? 'Turret; immune to small arms (10% damage)' : 'Static overwatch, laser-aimed single shots', suppress: 'Slow advance, long suppressive bursts', flank: t.boss ? 'Flanks, grenades, calls reserves at 50% health' : 'Flanks wide, throws grenades at cover' }[t.behavior]}</td><td>${((t.gun.dmg * t.rpm) / 60).toFixed(0)}</td></tr>`).join('')}</table>`));
  }
  weapons() {
    const p = G.save.progress, un = G.shop.fx.allWeapons ? Object.keys(WEAPONS) : unlockedWeapons(p), w = WEAPONS[this.sel], L = G.save.loadout, locked = !un.includes(this.sel), tk = timeToKill(w, 100, 0, 15), ta = timeToKill(w, 150, 90, 15), near = w.cls === 'SHOTGUN' || w.cls === 'SMG' || w.cls === 'SIDEARM' ? 12 : w.cls === 'SNIPER RIFLE' ? 150 : 40;
    this.open(this.frame('WEAPONS — ARMORY', `<div class="armory"><div class="wlist">${Object.entries(WEAPONS).map(([id, x]) => `<button data-a="wsel" data-v="${id}" class="${id === this.sel ? 'on' : ''} ${un.includes(id) ? '' : 'dim'}"><b>${x.name}</b><small>${x.cls}${un.includes(id) ? (Object.values(L).includes(id) ? ' · EQUIPPED' : '') : ` · UNLOCK: MISSION 0${x.unlock}`}</small></button>`).join('')}</div>
      <div class="wdetail"><h3>${w.name} <small>${w.cls}</small></h3><p>${w.desc}</p>
      <div class="stats"><label>DAMAGE</label>${bar(w.dmg * w.pellets, 190)}<b>${w.dmg}${w.pellets > 1 ? '×' + w.pellets : ''}</b><label>FIRE RATE</label>${bar(w.rpm, 1000)}<b>${w.rpm} rpm</b><label>RECOIL</label>${bar(w.recoilV, 5.5, 'neg')}<b>${w.recoilV.toFixed(2)}°</b><label>ACCURACY (ADS)</label>${bar(1 / (w.adsSpread + 0.05), 17)}<b>${w.adsSpread}°</b><label>HIP SPREAD</label>${bar(w.spread, 5.5, 'neg')}<b>${w.spread}°</b><label>RANGE</label>${bar(w.range[0], 200)}<b>${w.range[0]}–${w.range[1]} m</b><label>MAGAZINE</label>${bar(w.mag, 100)}<b>${w.mag} / ${w.reserve}</b><label>RELOAD</label>${bar(cycleTime(w) - ((w.mag - 1) * 60) / w.rpm, 6, 'neg')}<b>${(cycleTime(w) - ((w.mag - 1) * 60) / w.rpm).toFixed(1)} s</b><label>ADS SPEED</label>${bar(w.ads, 0.45, 'neg')}<b>${(w.ads * 1000).toFixed(0)} ms</b><label>WEIGHT</label>${bar(w.weight, 8.5, 'neg')}<b>${w.weight} kg</b><label>MUZZLE VELOCITY</label>${bar(w.vel, 950)}<b>${w.vel} m/s</b></div>
      <div class="dps"><div><em>BURST DPS</em><b>${burstDps(w).toFixed(0)}</b><small>damage × pellets × rpm ÷ 60</small></div><div><em>FIELD DPS @ ${near} m</em><b>${effectiveDps(w, near).toFixed(0)}</b><small>incl. reload, falloff, ${(hitChance(w, near) * 100).toFixed(0)}% hit chance</small></div><div><em>TTK · SENTRY</em><b>${tk.time.toFixed(2)} s</b><small>${tk.shots} shot${tk.shots > 1 ? 's' : ''} to body</small></div><div><em>TTK · ELITE (ARMOR)</em><b>${ta.time.toFixed(2)} s</b><small>${ta.shots} shots to body</small></div></div>
      <div class="actions">${locked ? `<span class="lock">🔒 Complete MISSION 0${w.unlock} to unlock</span>` : w.slot === 'sidearm' ? `<button class="primary" data-a="equip" data-v="sidearm">EQUIP AS SIDEARM [3]</button>` : `<button class="primary" data-a="equip" data-v="primary">EQUIP AS PRIMARY [1]</button><button data-a="equip" data-v="secondary">EQUIP AS SECONDARY [2]</button>`}</div>
      <p class="note">Loadout: <b>1</b> ${WEAPONS[L.primary].name} · <b>2</b> ${WEAPONS[L.secondary].name} · <b>3</b> ${WEAPONS[L.sidearm].name}</p></div></div>`));
  }
  operator(confirmWipe) {
    const s = G.save.stats, acc = s.shots ? ((s.hits / s.shots) * 100).toFixed(0) : 0;
    this.open(this.frame('OPERATOR — SQUAD 07 COMMANDER', `<div class="brief"><div><h3>CALLSIGN</h3><input data-cs maxlength="14" value="${G.save.callsign}"><h3>SERVICE RECORD</h3><table class="tbl"><tr><td>Missions completed</td><td>${Object.keys(G.save.best).length} / 5</td></tr><tr><td>Hostiles neutralised</td><td>${s.kills}</td></tr><tr><td>Headshots</td><td>${s.headshots}</td></tr><tr><td>Accuracy</td><td>${acc}%</td></tr><tr><td>KIA (restarts)</td><td>${s.deaths}</td></tr><tr><td>Time in the field</td><td>${fmtTime(s.time)}</td></tr></table>
      <div class="actions">${confirmWipe ? `<span class="lock">Erase all progress and settings?</span><button data-a="wipe" data-v="yes">YES, ERASE</button><button data-a="operator">CANCEL</button>` : `<button data-a="wipe">RESET PROFILE</button>`}</div></div>
      <aside><h3>TACTICAL EQUIPMENT</h3><ul>${GEAR.map((g) => `<li class="${G.save.progress >= g.unlock ? '' : 'dim'}"><em>${g.key}</em> ${g.name} ${G.save.progress >= g.unlock ? '' : `— unlock: MISSION 0${g.unlock}`}</li>`).join('')}<li><em>—</em> BALLISTIC VEST (100 armor, absorbs 60%)</li><li><em>—</em> SQUAD RADIO (team-mate call-outs)</li></ul></aside></div>`));
  }
  settings(back = 'main') {
    const s = G.settings, sl = (k, min, max, step, fmt) => `<input type="range" data-set="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"><b id="sv_${k}">${fmt(s[k])}</b>`;
    this.settingsBack = back;
    this.open(this.frame('SETTINGS', `<div class="set"><h3>LANGUAGE</h3><label>Language / 언어</label><select data-set="lang">${LANGS.map(([k, n]) => `<option value="${k}" ${s.lang === k ? 'selected' : ''}>${n}</option>`).join('')}</select><b></b><h3>GRAPHICS</h3>
      <label>Quality preset</label><select data-set="quality">${['low', 'medium', 'high', 'ultra'].map((q) => `<option ${s.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select><b></b>
      <label>Resolution scale</label>${sl('scale', 0.5, 1.5, 0.05, (v) => `${(v * 100).toFixed(0)}% → ${Math.round(innerWidth * G.pixelRatio())}×${Math.round(innerHeight * G.pixelRatio())}`)}
      <label>Field of view</label>${sl('fov', 60, 100, 1, (v) => v + '°')}
      <label>Shadows</label><input type="checkbox" data-set="shadows" ${s.shadows ? 'checked' : ''}><b></b>
      <label>Ambient occlusion (GTAO · High/Ultra)</label><input type="checkbox" data-set="ssao" ${s.ssao ? 'checked' : ''}><b>experimental</b>
      <label>Frame limit</label><select data-set="fpsCap">${[[0, 'Unlimited (v-sync)'], [30, '30'], [60, '60'], [120, '120']].map(([v, t]) => `<option value="${v}" ${+s.fpsCap === v ? 'selected' : ''}>${t}</option>`).join('')}</select><b></b>
      <label>Show performance counter</label><input type="checkbox" data-set="showFps" ${s.showFps ? 'checked' : ''}><b></b>
      ${hudSettingsHtml()}
      <h3>CONTROLS</h3><label>Mouse sensitivity</label>${sl('sens', 0.2, 3, 0.05, (v) => v.toFixed(2))}<label>Invert Y</label><input type="checkbox" data-set="invertY" ${s.invertY ? 'checked' : ''}><b></b>
      <h3>AUDIO</h3><label>Master volume</label>${sl('volume', 0, 1, 0.05, (v) => (v * 100).toFixed(0) + '%')}<label>Music volume</label>${sl('music', 0, 1, 0.05, (v) => (v * 100).toFixed(0) + '%')}<label>Radio voice (speech synthesis)</label><input type="checkbox" data-set="voice" ${s.voice ? 'checked' : ''}><b></b></div>
      <h3>KEY BINDINGS</h3><div class="keys">${KEYS.map(([k, d]) => `<div><kbd>${k}</kbd>${d}</div>`).join('')}</div><p class="note"><button data-a="attrib" data-v="${back}">THIRD-PARTY CREDITS</button></p>`, back));
  }
  setting(k, v, el) {
    const s = G.settings; s[k] = k === 'fpsCap' ? +v : v; storeSave(G.save); G.applySettings(); if (k === 'lang') { applyLanguage(); return this.settings(this.settingsBack || 'main'); }
    const out = document.getElementById('sv_' + k); if (out) out.textContent = k === 'scale' ? `${(v * 100).toFixed(0)}% → ${Math.round(innerWidth * G.pixelRatio())}×${Math.round(innerHeight * G.pixelRatio())}` : k === 'fov' ? v + '°' : k === 'sens' ? v.toFixed(2) : (v * 100).toFixed(0) + '%';
  }
  intelArchive() {
    const iv = G.save.intel || {};
    this.open(this.frame('INTEL ARCHIVE — BLACK COBRA FILES', `<p class="lead">Laptops hidden on each mission. Walk over one to collect it; every file adds to the story of the island.</p>${INTEL.map((m, i) => `<h3>${MISSIONS[i].code} — ${MISSIONS[i].name} · ${(iv[i] || []).length}/${m.docs.length}</h3>${m.docs.map(([t, b], k) => (iv[i] || []).includes(k) ? `<div class="intel"><b>${t}</b><p>${b}</p></div>` : `<div class="intel locked"><b>██████ CLASSIFIED</b><p>Not yet recovered — search ${MISSIONS[i].zone}.</p></div>`).join('')}`).join('')}`, 'operations'));
  }
  multiplayer() { G.mp.lobby(); } // v0.22: real online play — lobby in src/ui/mp.js, rules in src/net/authority.js

  /** One game, two editions: the player picks how to play. CLASSIC is this game; UNITY opens the Unity WebGL build with
   *  the current difficulty and a link back (config/editions.js). */
  edition() {
    const d = DIFFICULTY[G.settings.difficulty].label;
    this.open(this.frame('PLAY MODE — CHOOSE YOUR EDITION', `<p class="lead">SPECIAL SOLDIER comes in two editions built from the same rules. Pick the one you want to play; your difficulty (<b>${d}</b>) carries over.</p>
      <div class="missions editions"><div class="mcard cur"><em>CLASSIC</em><b>Operation: Island Invasion</b><small>Three.js · runs here, no extra download</small>
        <ul class="plain"><li>Full campaign — 5 missions, boot camp</li><li>Armory, gear, drone, night vision, intel files</li><li>Squad, vehicles, cinematics</li></ul>
        <button class="primary" data-a="campaign">▶ PLAY CLASSIC</button></div>
      <div class="mcard"><em>UNITY EDITION</em><b>Island Slice</b><small>Unity 6 · WebGL · ${UNITY_EDITION.download} · opens in this tab</small>
        <ul class="plain">${UNITY_EDITION.features.map((f) => `<li>${f}</li>`).join('')}</ul>
        <button class="primary" data-a="playUnity">▶ PLAY UNITY EDITION</button></div></div>
      <p class="note">The Unity edition has a <b>CLASSIC EDITION</b> button in its pause menu (Esc) that brings you back here. Progress in each edition is saved separately.</p>`));
  }
  playUnity() {
    const url = unityEditionUrl(G.settings.difficulty);
    G.audio.stopLoops();
    if (/Electron/i.test(navigator.userAgent) || location.protocol === 'file:') { window.open(url, '_blank'); return this.edition(); }   // desktop build: open in the browser
    location.assign(url);
  }
  /** PP SHOP (src/ui/shop.js): the portal sells; the game shows, remembers and applies. */
  shop() { this.screen = 'shop'; this.open(this.frame('PP SHOP — BIT PARK POINTS', shopBody())); }
  supplyHtml(i) {
    const n = G.shop.own.counts['special-soldier-supply'] || 0; if (!n) return '';
    return `<h3>SUPPLY DROP</h3><p>${n} left · +${SUPPLY.medkits} med kits, +${SUPPLY.grenades} grenades</p><button data-a="supply" data-v="${i}" class="${G.shop.supplyPick ? 'on' : ''}">${G.shop.supplyPick ? 'TAKING ONE ✓' : 'TAKE ONE ON THIS MISSION'}</button>`;
  }
  reviveHtml() {
    const n = G.shop.own.counts['special-soldier-revive'] || 0;
    return n > 0 && G.mission.idx !== 'training' && G.mission.idx !== 'holdout' ? `<button class="primary" data-a="revive">FIELD REVIVE — GET UP HERE (${n} LEFT)</button>` : '';
  }
  exit() { this.open(`<div class="panel small"><h2>EXIT GAME</h2><p>Progress is saved automatically.</p><div class="actions"><button class="primary" data-a="exitYes">EXIT</button><button data-a="main">CANCEL</button></div></div>`); }
  pause() { const m = G.mission; if (m.def.holdout) return this.open(`<div class="panel small"><h2>PAUSED</h2><p>${m.def.code} — ${m.def.name}<br><small>${m.objText()}</small></p><div class="col"><button class="primary" data-a="resume">RESUME</button><button data-a="endRun">END RUN — SEE RESULTS</button><button data-a="restartMission">RESTART RUN</button><button data-a="settings" data-v="pauseBack">SETTINGS</button><button data-a="quit">ABORT TO MAIN MENU (NO RECORD)</button></div></div>`, 'dim'); this.open(`<div class="panel small"><h2>PAUSED</h2><p>${m.def.code} — ${m.def.name}<br><small>${m.objText()}</small></p><div class="col"><button class="primary" data-a="resume">RESUME</button><button data-a="restart">RESTART FROM CHECKPOINT</button><button data-a="restartMission">RESTART MISSION</button><button data-a="settings" data-v="pauseBack">SETTINGS</button><button data-a="quit">ABORT TO MAIN MENU</button></div></div>`, 'dim'); }
  death(kind) { this.open(`<div class="panel small kia"><h2>K.I.A.</h2><p>${{ bullet: 'You were shot.', explosion: 'You were killed by an explosion.', fall: 'You fell.' }[kind] || 'You were killed.'} SQUAD 07 falls back to the last checkpoint.</p>${tip()}<div class="col">${this.reviveHtml()}<button class="primary" data-a="restart">RESTART FROM CHECKPOINT</button><button data-a="restartMission">RESTART MISSION</button><button data-a="quit">ABORT TO MAIN MENU</button></div></div>`, 'red'); }
  /** HOLDOUT briefing: the rule changes, the supply break, the operator's records. */
  holdout() {
    const dk = G.settings.difficulty, H = holdRecord(G.save.holdout, dk); // records are per difficulty
    this.open(this.frame('HOLDOUT — LANDING ZONE', `<div class="brief"><div><h3>SURVIVAL · AIRFIELD HELIPAD · DUSK</h3>${HOLDOUT.brief.map((b) => `<p>${b}</p>`).join('')}
      <h3>WAVE RULES</h3><table class="tbl hrules">${[1, 3, 4, 5].map((n) => { const w = holdoutWave(n); return `<tr><td><b>${HOLD_MODS[w.mod].name}</b></td><td>${n === 1 ? 'most waves' : 'waves ' + n + ', ' + (n + 5) + ', ' + (n + 10) + '…'}</td><td>${HOLD_MODS[w.mod].line}</td></tr>`; }).join('')}</table>
      <h3>SUPPLY BREAK (${HOLD_BREAK_S} s)</h3><ul class="objs"><li><em>AMMO</em> — free, once per break</li><li><em>MED KIT</em> — ${holdPrice('medkit', 1)} pts after wave 1, +${holdPrice('medkit', 2) - holdPrice('medkit', 1)} each wave</li><li><em>MORTAR</em> — ${holdPrice('mortar', 1)} pts after wave 1, +${holdPrice('mortar', 2) - holdPrice('mortar', 1)} each wave: red smoke marks the next entry, ${MORTAR.shells} shells follow that group</li></ul></div>
      <aside><h3>RECORDS — ${DIFFICULTY[dk].label}</h3><ul><li>Best wave: <b>${H.best}</b></li><li>Best score: <b>${H.bestScore}</b></li><li>Runs: ${H.runs}</li></ul><div class="medals">${HOLD_MEDALS.map((m) => medalChip(m, H.best >= m.wave ? '' : 'off')).join('')}</div><p><small>${nextMedalLine(holdNextMedal(H.best))}</small></p><h3>LOADOUT</h3><ul>${['primary', 'secondary', 'sidearm'].map((s, k) => `<li><em>${k + 1}</em> ${WEAPONS[G.save.loadout[s]].name}</li>`).join('')}</ul><button data-a="weapons">CHANGE LOADOUT</button><h3>DIFFICULTY</h3><div class="diff">${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-a="holdDiff" data-v="${k}" class="${dk === k ? 'on' : ''}">${d.label}</button>`).join('')}</div><p><small>Each difficulty keeps its own records.</small></p></aside></div>
      <div class="actions"><button class="primary" data-a="holdGo">▶ HOLD THE LZ</button></div>`));
  }
  holdoutResult(r) {
    this.open(`<div class="panel"><header><h2>HOLDOUT — ${r.kind === 'quit' ? 'RUN ENDED' : 'OPERATOR DOWN'}</h2></header><div class="body"><div class="result"><div class="gcol"><div class="grade gW">${r.cleared}<small>WAVES</small></div>${r.medal ? medalChip(r.medal, 'won') + '<b class="newm">NEW MEDAL</b>' : r.held ? medalChip(r.held) : ''}</div><table class="tbl"><tr><td>Waves cleared</td><td>${r.cleared}${r.newBest && !r.medal ? ' <b class="new">NEW BEST</b>' : ` (best ${Math.max(r.prevBest, r.cleared)})`}</td></tr><tr><td>Difficulty</td><td>${DIFFICULTY[r.diff] ? DIFFICULTY[r.diff].label : '—'}</td></tr><tr><td>Fell on wave</td><td>${r.kind === 'quit' ? '—' : r.reached}</td></tr><tr><td>Time held</td><td>${fmtTime(r.time)}</td></tr><tr><td>Hostiles neutralised</td><td>${r.kills}</td></tr><tr><td>Headshots</td><td>${r.headshots}</td></tr><tr><td>Accuracy</td><td>${r.acc}% (${r.hits}/${r.shots})</td></tr><tr><td>Score</td><td>${r.score}${r.newScore ? ' <b class="new">NEW BEST</b>' : ''}</td></tr></table></div><p class="nextm">${nextMedalLine(r.next)}</p>
      <div class="actions"><button class="primary" data-a="holdGo">▶ RUN IT AGAIN</button><button data-a="weapons">ARMORY</button><button data-a="main">MAIN MENU</button></div></div></div>`, 'dim');
    if (r.medal) G.audio.play('rec:hold_medal', null, { rate: MEDAL_RATE[r.medal.id], t: 0.45, fb: 'ui:ok' }); // rings as the medal pops in
  }
  result(r) {
    this.open(`<div class="panel"><header><h2>AFTER-ACTION REPORT — ${r.code} ${r.name}</h2></header><div class="body"><div class="result"><div class="grade g${r.grade}">${r.grade}</div><table class="tbl"><tr><td>Mission time</td><td>${fmtTime(r.time)}</td></tr><tr><td>Hostiles neutralised</td><td>${r.kills}</td></tr><tr><td>Headshots</td><td>${r.headshots}</td></tr><tr><td>Accuracy</td><td>${r.acc}% (${r.hits}/${r.shots})</td></tr><tr><td>Alarms raised</td><td>${r.alarms}</td></tr><tr><td>Times KIA</td><td>${r.deaths}</td></tr>${r.intelMax ? `<tr><td>Intel collected</td><td>${r.intel} this run · ${((G.save.intel || {})[MISSIONS.findIndex((m) => m.code === r.code)] || []).length}/${r.intelMax} total</td></tr>` : ''}<tr><td>Score</td><td>${r.score}</td></tr></table></div>
      ${r.unlocks.length ? `<h3>UNLOCKED</h3><div class="unl">${r.unlocks.map((u) => `<span>${u}</span>`).join('')}</div>` : ''}
      <div class="actions"><button class="primary" data-a="next">${r.last ? 'CONTINUE' : 'NEXT MISSION ▸'}</button><button data-a="weapons">ARMORY</button><button data-a="main">MAIN MENU</button></div></div></div>`, 'dim');
  }
  credits() { this.open(`<div class="panel small"><h2>OPERATION COMPLETE</h2><p>The BLACK COBRA facility is neutralised and the bio-sample is in friendly hands. SQUAD 07 is going home.</p><p class="note">SPECIAL SOLDIER — playable prototype. Models are built in code (Blender scripts); photo textures, recorded sounds and music are free CC0 assets — see THIRD-PARTY CREDITS.</p><div class="col"><button class="primary" data-a="campaign">REPLAY MISSIONS</button><button data-a="attrib">THIRD-PARTY CREDITS</button><button data-a="main">MAIN MENU</button></div></div>`, 'dim'); }
  attributions(back = 'main') { this.open(this.frame('THIRD-PARTY CREDITS', `<div class="credits">${CREDITS.map((c) => `<h3>${c.group}</h3><p>${c.items.join(' · ')}</p>`).join('')}<p class="note">Full licence ledger: docs/ASSET_LICENSES.md · CC0 assets need no attribution; they are listed as thanks.</p></div>`, back)); }
}
