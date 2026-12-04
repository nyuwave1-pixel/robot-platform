// Shared game FX engine (every lab game uses this one copy, synced from tools/game-lab/templates/common/src).
//
//   import { createFx } from './fx.js';
//   const fx = createFx({ slug: 'my-game', shakeTarget: document.querySelector('#board'), toScreen: (x, y) => ({ x, y }) });
//   fx.hit(el, { type: 'critical' }); fx.damageNumber(el, 12, { critical: true }); fx.shake({ intensity: 0.5, duration: 180 });
//   fx.explosion({ x, y }, { type: 'fire' }); fx.freeze({ duration: 80 }); fx.death(el, { type: 'enemy' });
//
// It draws on its own transparent overlay canvas (pointer-events: none) above the game, so it never changes the game's
// DOM, canvas, scene, timers or random numbers. Hit-stop / slow motion only change the FX clock (fx.timeScale()):
// game rules, judgement, scoring, results and the portals' server checks keep their own time.
// A position is an Element (its centre), {x, y} in game units mapped by `toScreen`, or {x, y, screen: true} in CSS px.
import { QUALITY, QUALITY_ORDER, loadSettings, saveSettings } from './fx-config.js';
import { createParticles } from './fx-particles.js';
import { createScreen } from './fx-screen.js';
import { createCombat } from './fx-combat.js';

export { PRESETS, QUALITY } from './fx-config.js';

const TEXT = {
  ko: { fx: '효과', off: '끄기', low: '낮음', medium: '보통', high: '높음', shake: '화면 흔들림', flashes: '번쩍임', auto: '느려지면 자동으로 낮춤' },
  en: { fx: 'FX', off: 'Off', low: 'Low', medium: 'Medium', high: 'High', shake: 'Screen shake', flashes: 'Flashes', auto: 'Lower automatically when slow' },
};

export function createFx({ slug = 'game', host = document.body, shakeTarget = null, toScreen = null, z = 40, toggle = false, lang } = {}) {
  const settings = loadSettings(slug);
  const canvas = document.createElement('canvas');
  canvas.className = 'fx-layer'; canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:${z}`;
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const particles = createParticles(QUALITY.high.particles);
  const screen = createScreen();
  if (shakeTarget) screen.setTarget(shakeTarget);

  // ---- positions (one scratch object: no allocation per call) ----
  const pt = { x: 0, y: 0 };
  function at(target) {
    if (target == null) return null;
    if (target instanceof Element) { if (!target.isConnected) return null; const r = target.getBoundingClientRect(); pt.x = r.left + r.width / 2; pt.y = r.top + r.height / 2; return pt; }
    if (typeof target.x === 'number') {
      if (!target.screen && toScreen) { const s = toScreen(target.x, target.y, target.z); if (!s) return null; pt.x = s.x; pt.y = s.y; return pt; }
      pt.x = target.x; pt.y = target.y; return pt;
    }
    return null;
  }

  // ---- FX-clock timers (boss chains etc.); they follow hit-stop/slow-mo and are cleared by clear() ----
  const timers = []; let fxTime = 0;
  const schedule = (delay, fn) => { if (timers.length < 64) timers.push({ at: fxTime + delay, fn }); };

  const combat = createCombat({ particles, screen, q: () => Q, at, schedule });

  // ---- quality ----
  let Q = QUALITY[settings.quality], dpr = 1, W = 0, H = 0;
  function applyQuality() {
    Q = QUALITY[settings.quality] || QUALITY.medium;
    particles.setLimit(Q.particles, Q.glow); combat.setLimit(Q.numbers);
    screen.configure({ shake: Q.shake * settings.shake, flashes: Q.flash * settings.flashes });
    resize();
  }
  function resize() {
    dpr = Math.min(devicePixelRatio || 1, Q.dprCap); W = innerWidth; H = innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
  }
  addEventListener('resize', resize);

  // ---- loop: runs only while something is on screen ----
  let raf = 0, last = 0, destroyed = false;
  const perf = { fps: 0, frameMs: 0, slowFrames: 0, frames: 0, downgrades: 0, worstMs: 0 };
  let acc = 0, accN = 0, lastDowngrade = 0;
  const busy = () => particles.count > 0 || combat.texts.live.length > 0 || screen.busy || timers.length > 0;
  function wake() { if (!raf && !destroyed) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    raf = 0;
    const realDt = Math.min(0.05, Math.max(0, (now - last) / 1000)); const ms = now - last; last = now;
    // frame-time watch: when the page runs slow while effects play, step quality down (never below low)
    perf.frames++; acc += ms; accN++; if (ms > perf.worstMs) perf.worstMs = ms; if (ms > 34) perf.slowFrames++;
    if (accN >= 30) {
      perf.frameMs = acc / accN; perf.fps = 1000 / perf.frameMs;
      if (settings.auto && perf.frameMs > 26 && now - lastDowngrade > 4000) {
        const i = QUALITY_ORDER.indexOf(settings.quality);
        if (i > 1) { settings.quality = QUALITY_ORDER[i - 1]; perf.downgrades++; lastDowngrade = now; applyQuality(); }
      }
      acc = 0; accN = 0;
    }
    const dt = realDt * screen.timeScale();
    fxTime += dt;
    for (let i = timers.length - 1; i >= 0; i--) if (timers[i].at <= fxTime) { const t = timers[i]; timers.splice(i, 1); try { t.fn(); } catch { /* effect callback */ } }
    particles.update(dt); combat.update(dt); screen.update(realDt);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (Q.particles > 0) { particles.draw(ctx, W, H); combat.draw(ctx, dpr); }
    screen.draw(ctx, W, H);
    if (busy()) raf = requestAnimationFrame(frame);
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); }
  }
  const on = () => settings.quality !== 'off';
  // every public effect: skip entirely when FX are off, otherwise run and make sure the loop is awake
  const fxCall = (fn) => (...a) => { if (!on() || destroyed) return; try { fn(...a); } catch (e) { console.warn('[fx]', e); } wake(); };

  applyQuality();

  const api = {
    // combat & rewards
    hit: fxCall((t, o) => combat.hit(t, o)),
    damageNumber: fxCall((t, v, o) => combat.damageNumber(t, v, o)),
    knockback: fxCall((t, o) => combat.knockback(t, o)),
    death: fxCall((t, o) => combat.death(t, o)),
    bossDefeat: fxCall((t, o) => combat.bossDefeat(t, o)),
    explosion: fxCall((t, o) => combat.explosion(t, o)),
    victory: fxCall((o) => combat.victory(o)),
    levelUp: fxCall((t, o) => combat.levelUp(t, o)),
    itemDrop: fxCall((t, o) => combat.itemDrop(t, o)),
    reward: fxCall((t, label, o) => combat.reward(t, label, o)),
    heal: fxCall((t, n) => combat.heal(t, n)),
    text: fxCall((t, str, o) => { const p = at(t); if (p) combat.text(p.x, p.y, str, o); }),
    /** Any particle preset (fire, ice, smoke, spark, explosion, energy, heal, poison, lightning, dust, confetti, coin). */
    burst: fxCall((t, preset, o) => { const p = at(t); if (p) particles.emit(p.x, p.y, preset, o); }),
    lightning: fxCall((t, o = {}) => { const p = at(t); if (!p) return; const x = p.x, y = p.y; const f = o.from ? at(o.from) : null; particles.bolt(x, y, f ? { from: { x: f.x, y: f.y }, color: o.color } : o); particles.emit(x, y, 'spark', { count: 0.6, color: '#bfe6ff' }); }),
    // screen
    shake: fxCall(({ intensity = 0.4, duration } = {}) => screen.shake(duration ? intensity * Math.min(1.5, duration / 200) : intensity)),
    flash: fxCall(({ color = '#fff', alpha = 0.35, duration = 160 } = {}) => screen.flash(color, alpha, duration)),
    vignette: fxCall(({ color = '#a00', strength = 0.5, duration = 600 } = {}) => screen.vignette(color, strength, duration)),
    shockwave: fxCall((t, o) => { const p = at(t); if (p) screen.shockwave(p.x, p.y, o); }),
    freeze: fxCall(({ duration = 60 } = {}) => { if (Q.hitstop) screen.hitStop(Math.min(160, duration)); }),
    slowMo: fxCall(({ scale = 0.4, duration = 600 } = {}) => screen.slowMo(scale, duration)),
    /** Cover → mid() → uncover. With FX off, mid() still runs at once so the game flow never depends on the effect. */
    transition({ color = '#000', duration = 500, mid } = {}) {
      if (!on() || destroyed) { try { mid?.(); } catch { /* game callback */ } return Promise.resolve(); }
      const p = screen.transition({ color, ms: duration, mid }); wake(); return p;
    },
    /** FX clock rate this frame (0 in hit-stop). Only for purely visual animation, never for game rules. */
    timeScale: () => (on() ? screen.timeScale() : 1),
    setShakeTarget(el) { screen.setTarget(el); },
    // settings
    get settings() { return { ...settings }; },
    setQuality(q) { if (!QUALITY[q]) return; settings.quality = q; saveSettings(slug, settings); applyQuality(); if (q === 'off') api.clear(); },
    set(patch) { Object.assign(settings, patch); saveSettings(slug, settings); applyQuality(); },
    stats() {
      return { quality: settings.quality, particles: particles.count, texts: combat.texts.live.length, timers: timers.length, pool: { ...particles.pool.stats }, textPool: { ...combat.texts.stats }, fps: Math.round(perf.fps), frameMs: +perf.frameMs.toFixed(1), worstMs: +perf.worstMs.toFixed(1), slowFrames: perf.slowFrames, downgrades: perf.downgrades, running: !!raf };
    },
    /** Drop every live effect (restart, pause screens, leaving a level). */
    clear() { particles.clear(); combat.clear(); screen.clear(); timers.length = 0; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); },
    destroy() { destroyed = true; api.clear(); if (raf) cancelAnimationFrame(raf); raf = 0; removeEventListener('resize', resize); canvas.remove(); panel?.remove(); btn?.remove(); },
    canvas,
  };

  // ---- optional small settings control (games opt in; nothing is added unless `toggle` is set) ----
  let btn = null, panel = null;
  if (toggle) {
    const L = TEXT[(lang || document.documentElement.lang || navigator.language || 'ko').slice(0, 2) === 'ko' ? 'ko' : 'en'];
    const pos = typeof toggle === 'object' ? toggle : {};
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fx-toggle'; btn.textContent = '✦'; btn.title = L.fx; btn.setAttribute('aria-label', L.fx);
    btn.style.cssText = `position:fixed;${pos.css || 'left:8px;bottom:8px'};z-index:${z + 2};width:30px;height:30px;border-radius:50%;border:1px solid #fff4;background:#0008;color:#fff;font:14px system-ui;cursor:pointer;opacity:.7;padding:0`;
    panel = document.createElement('div');
    panel.className = 'fx-panel';
    panel.style.cssText = `position:fixed;${pos.css || 'left:8px;bottom:8px'};transform:translateY(-38px);z-index:${z + 3};background:#111d;color:#fff;border:1px solid #fff3;border-radius:10px;padding:10px 12px;font:13px system-ui;display:none;gap:8px;min-width:200px`;
    const render = () => {
      panel.innerHTML = `<b>${L.fx}</b><div style="display:flex;gap:4px">${QUALITY_ORDER.map((q) => `<button type="button" data-q="${q}" style="flex:1;padding:4px 0;border-radius:6px;border:1px solid #fff4;background:${settings.quality === q ? '#ffd35a' : '#fff1'};color:${settings.quality === q ? '#000' : '#fff'};font:12px system-ui;cursor:pointer">${L[q]}</button>`).join('')}</div>`
        + `<label style="display:grid;gap:2px">${L.shake}<input type="range" min="0" max="1" step="0.1" value="${settings.shake}" data-k="shake"></label>`
        + `<label style="display:grid;gap:2px">${L.flashes}<input type="range" min="0" max="1" step="0.1" value="${settings.flashes}" data-k="flashes"></label>`
        + `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-k="auto" ${settings.auto ? 'checked' : ''}>${L.auto}</label>`;
    };
    for (const ev of ['pointerdown', 'pointerup', 'click', 'keydown', 'touchstart', 'mousedown']) { panel.addEventListener(ev, (e) => e.stopPropagation()); btn.addEventListener(ev, (e) => e.stopPropagation()); }
    btn.addEventListener('click', () => { const open = panel.style.display === 'none'; panel.style.display = open ? 'grid' : 'none'; if (open) { render(); panel.style.transform = btn.getBoundingClientRect().top < innerHeight / 2 ? 'translateY(38px)' : 'translateY(-38px)'; } });   // opens away from the nearer screen edge
    panel.addEventListener('click', (e) => { const q = e.target.closest?.('[data-q]')?.dataset.q; if (q) { api.setQuality(q); render(); } });
    panel.addEventListener('input', (e) => { const k = e.target.dataset?.k; if (!k) return; api.set({ [k]: k === 'auto' ? e.target.checked : +e.target.value }); });
    host.appendChild(panel); host.appendChild(btn);
  }
  return api;
}
