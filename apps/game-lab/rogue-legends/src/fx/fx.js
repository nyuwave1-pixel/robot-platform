// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs
// BIT PARK game-lab shared FX engine — the one entry point games import.
//
//   import { createFx } from './fx/fx.js';
//   const fx = createFx({ shake: [canvas], toScreen: (p) => ({ x: rect.left + p.x * cell, y: rect.top + p.y * cell }) });
//   fx.hit(enemyElOrPoint, { type: 'critical', damage: 42 });
//   fx.explosion(point, { type: 'fire' }); fx.shake({ intensity: 0.5, duration: 180 }); fx.freeze({ duration: 80 });
//   fx.death(point, { type: 'enemy' }); fx.victory({ text: 'CLEAR' });
//
// Design rules (docs/game-dev/VFX_SYSTEM.md):
// - FX only draws. It reads nothing from and writes nothing to game state, score, RNG, input or timing.
// - Everything renders on ONE transparent overlay <canvas> (pointer-events: none) above the page, so the same code serves
//   Canvas 2D, DOM and Three.js games. Shake moves only the elements the game hands in (the play field, not the HUD).
// - Hit stop / slow motion run on the FX clock. fx.timeScale is offered to games for cosmetic animation only.
// - Pooled particles, a hard per-tier cap, off-screen culling, a loop that stops when idle, auto quality step-down on slow frames.
// - Settings (on/off, tier, shake strength, flashes) are shared by all games on the origin (localStorage 'bitpark.fx'),
//   ?fx=off|low|medium|high|auto overrides, prefers-reduced-motion turns shake and flashes down by default.
import { FX_VERSION, QUALITY, QUALITY_ORDER, AUTO, STORAGE_KEY, PRESETS, normalizeSettings, settingsFromQuery } from './fx-config.js';
import { ParticleSystem } from './fx-particles.js';
import { Screen, FxClock } from './fx-screen.js';
import { Pool, LiveList } from './fx-pool.js';
import * as combat from './fx-combat.js';

const hasDom = typeof window !== 'undefined' && typeof document !== 'undefined';

function env() {
  if (!hasDom) return {};
  const mm = (q) => { try { return window.matchMedia(q).matches; } catch { return false; } };
  return { reducedMotion: mm('(prefers-reduced-motion: reduce)'), mobile: mm('(pointer: coarse)') || Math.min(screen.width, screen.height) < 600 };
}
function loadSettings() {
  let s = null;
  if (hasDom) { try { s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { s = null; } }
  const e = env(); let o = normalizeSettings(s, e);
  if (hasDom) o = normalizeSettings(settingsFromQuery(location.search, o), e);
  return o;
}

/**
 * @param {object} o
 * @param {Element|Element[]} [o.shake]   elements moved by camera shake (the play field; keep the HUD out)
 * @param {(p:any)=>{x:number,y:number}|null} [o.toScreen]  game coords → viewport (client) px; default: p is already client px
 * @param {boolean} [o.timeFx=true]  allow hit stop / slow motion (rhythm games pass false — their timing is the gameplay)
 * @param {number} [o.zIndex=50]
 * @param {boolean} [o.headless]  no canvas, no rAF (node tests): drive with fx.step(ms)
 * @param {object} [o.settings]   override stored settings (tests, preview page)
 * @param {string} [o.game]       game id (for stats/debug only)
 */
/**
 * Wrap an object's methods so an error inside an effect is logged once and swallowed: effects must never stop the game's own
 * code after them (result submission, saving). Getters and plain values are kept as they are.
 *   export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'my-game');
 */
export function safeFx(obj, label = 'fx') {
  const out = {}; let warned = false;
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(obj))) {
    if (typeof d.value === 'function') {
      const fn = d.value;
      d.value = function (...args) { try { return fn.apply(obj, args); } catch (e) { if (!warned) { warned = true; try { console.warn(`[${label}] effect error ignored:`, e); } catch { /* no console */ } } return undefined; } };
    }
    Object.defineProperty(out, k, d);
  }
  return out;
}

export function createFx(o = {}) {
  const headless = o.headless || !hasDom;
  const settings = o.settings ? normalizeSettings(o.settings) : loadSettings();
  const timeFx = o.timeFx !== false;
  let ceilingTier = () => (!settings.enabled ? 'off' : settings.quality === 'auto' ? settings.autoCeiling : settings.quality);
  let tier = ceilingTier();
  const particles = new ParticleSystem(QUALITY[tier], o.seed);
  const screenFx = new Screen();
  const clock = new FxClock();
  const marks = new Map(); // canvas-game sprite keys → { flash, flashMax, color, ox, oy, okx, oky, ot, otMax }
  const taskPool = new Pool(() => ({ at: 0, fn: null }), (t) => { t.fn = null; }, 256);
  const tasks = new LiveList();
  const anims = new Set();
  let canvas = null, ctx = null, w = 0, h = 0, dpr = 1, raf = 0, last = 0, paused = false, destroyed = false, drewLast = false;
  let frameEma = 1000 / 60, slowAcc = 0, fastAcc = 0, fps = 60, frames = 0, fpsT = 0, autoSteps = 0;
  const listeners = [];
  const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); listeners.push(() => t.removeEventListener(ev, fn, opt)); };

  function resize() {
    if (headless) return;
    const B = QUALITY[tier] || QUALITY.low;
    dpr = Math.min(window.devicePixelRatio || 1, B.dpr || 1);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  if (!headless) {
    canvas = document.createElement('canvas');
    canvas.className = 'bp-fx-layer'; canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:${o.zIndex ?? 50};contain:strict;`;
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    resize();
    on(window, 'resize', resize);
    on(document, 'visibilitychange', () => { if (document.hidden) api.clear(); });
  } else { w = o.width ?? 800; h = o.height ?? 600; }
  screenFx.setTargets(headless ? [] : [].concat(o.shake || []));

  function setTier(t) {
    if (t === tier) return;
    tier = t; particles.setBudget(QUALITY[t]);
    if (!headless) resize();
    if (t === 'off') api.clear();
  }

  // ------------------------------------------------------------------ loop (runs only while something is alive)
  function busy() { return particles.count > 0 || screenFx.busy || clock.busy || tasks.length > 0 || marks.size > 0; }
  function wake() { if (!headless && !raf && !paused && !destroyed) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  function step(realMs) {
    const realDt = Math.min(realMs, 50) / 1000;
    const dt = clock.tick(realDt);
    // scheduled FX steps (FX clock — a freeze pauses them too)
    for (let i = tasks.length - 1; i >= 0; i--) {
      const t = tasks.items[i]; t.at -= dt * 1000;
      if (t.at <= 0) { const fn = t.fn; taskPool.release(tasks.removeAt(i)); try { fn(); } catch (e) { console.error(e); } }
    }
    particles.update(dt);
    screenFx.update(realDt, (QUALITY[tier].shake || 0) * settings.shake);
    for (const [k, m] of marks) {
      if (m.flash > 0) m.flash = Math.max(0, m.flash - realDt * 1000);
      if (m.ot > 0) { m.ot = Math.max(0, m.ot - realDt * 1000); const e = m.ot / m.otMax; m.ox = m.okx * e * e; m.oy = m.oky * e * e; }
      if (m.flash <= 0 && m.ot <= 0) marks.delete(k);
    }
  }

  function draw() {
    if (!ctx) return;
    const any = particles.count > 0 || screenFx.busy;
    if (!any && !drewLast) return;
    ctx.clearRect(0, 0, w, h);
    if (any) { particles.draw(ctx, w, h); screenFx.draw(ctx, w, h, QUALITY[tier]); }
    drewLast = any;
  }

  function autoQuality(ms) {
    frameEma += (ms - frameEma) * 0.1;
    frames++; fpsT += ms; if (fpsT >= 500) { fps = Math.round(frames * 1000 / fpsT); frames = 0; fpsT = 0; }
    if (settings.autoDegrade === false || tier === 'off' || particles.count < 20) { slowAcc = fastAcc = 0; return; }
    if (frameEma > AUTO.slowMs) { slowAcc += ms; fastAcc = 0; } else if (frameEma < AUTO.fastMs) { fastAcc += ms; slowAcc = 0; } else { slowAcc = fastAcc = 0; }
    const i = QUALITY_ORDER.indexOf(tier), cap = QUALITY_ORDER.indexOf(ceilingTier());
    if (slowAcc > AUTO.slowFor && i > 1) { setTier(QUALITY_ORDER[i - 1]); autoSteps++; slowAcc = 0; }
    else if (fastAcc > AUTO.fastFor && i < cap) { setTier(QUALITY_ORDER[i + 1]); fastAcc = 0; }
  }

  function frame(now) {
    raf = -1;   // "inside a frame": effects started from this frame (e.g. fx.after callbacks) must not wake a second loop
    if (paused || destroyed) { raf = 0; return; }
    const ms = now - last; last = now;
    autoQuality(Math.min(ms, 100));
    step(ms); draw();
    if (busy() || drewLast) raf = requestAnimationFrame(frame);
    else { raf = 0; ctx.clearRect(0, 0, w, h); }
  }

  // ------------------------------------------------------------------ positions
  function at(p, opts) {
    if (p == null) return null;
    if (hasDom && typeof Element !== 'undefined' && p instanceof Element) {
      const r = p.getBoundingClientRect(); if (!r.width && !r.height) return null;
      return { x: r.left + r.width / 2, y: r.top + r.height * (opts?.anchorY ?? 0.5) };
    }
    if (Array.isArray(p)) p = { x: p[0], y: p[1] };
    if (typeof p === 'string') { const m = marks.get(p); return m?.pos || null; }
    if (p.space === 'overlay' || p.space === 'client' || !o.toScreen) return { x: p.x, y: p.y };
    return o.toScreen(p);
  }

  const live = () => !paused && !destroyed && tier !== 'off';

  // ------------------------------------------------------------------ public API
  const api = {
    version: FX_VERSION,
    get tier() { return tier; },
    get width() { return w; }, get height() { return h; },
    get rng() { return particles.rng; },
    /** 1 normally, 0 during hit stop, <1 during slow motion. Cosmetic use only — never feed it into game logic. */
    get timeScale() { return clock.scale; },
    at,

    // primitives
    burst(type, pos, opts = {}) { if (!live()) return 0; const p = at(pos, opts); if (!p) return 0; const n = particles.emit(p.x, p.y, type, opts); wake(); return n; },
    emit(type, pos, opts) { return api.burst(type, pos, opts); },
    /** Floating text in overlay px. Shown on every tier except off (the game's own HUD must still carry the information). */
    text(x, y, str, opts = {}) { if (!live()) return 0; const n = particles.text(x, y, str, opts); wake(); return n; },
    shockwave(pos, opts = {}) { if (!live() || !QUALITY[tier].shockwave) return 0; const p = at(pos, opts); if (!p) return 0; particles.ring(p.x, p.y, { radius: opts.radius ?? 120, color: opts.color || '#ffffff', width: opts.width ?? 5, life: (opts.duration ?? 420) / 1000 }); wake(); return 1; },
    explosion(pos, opts = {}) {
      if (!live()) return; const p = at(pos, opts); if (!p) return;
      const t = opts.type && opts.type !== 'normal' ? opts.type : null;
      particles.emit(p.x, p.y, 'explosion', { scale: opts.scale, size: opts.size, colors: t && PRESETS[t] ? PRESETS[t].colors : undefined });
      if (t && PRESETS[t] && t !== 'explosion') particles.emit(p.x, p.y, t, { scale: (opts.scale ?? 1) * 0.6 });
      api.shake({ intensity: 0.4 * (opts.scale ?? 1), duration: 220 });
      wake();
    },
    fire: (pos, opts) => api.burst('fire', pos, opts), ice: (pos, opts) => api.burst('ice', pos, opts), smoke: (pos, opts) => api.burst('smoke', pos, opts),
    spark: (pos, opts) => api.burst('spark', pos, opts), energy: (pos, opts) => api.burst('energy', pos, opts), healing: (pos, opts) => api.burst('healing', pos, opts),
    poison: (pos, opts) => api.burst('poison', pos, opts), dust: (pos, opts) => api.burst('dust', pos, opts),
    lightning(pos, opts = {}) { if (!live()) return 0; const p = at(pos, opts); if (!p) return 0; const tgt = opts.to ? at(opts.to, opts) : null; const n = particles.emit(p.x, p.y, 'lightning', { ...opts, target: tgt }); if (QUALITY[tier].flash && settings.flash) screenFx.flash('#cfe9ff', 0.12, 90); wake(); return n; },

    // screen
    shake(opts = {}) { if (!live()) return; screenFx.shake(opts.intensity ?? 0.4, opts.duration ?? 180); wake(); },
    flash(opts = {}) { if (!live() || !QUALITY[tier].flash || !settings.flash) return; screenFx.flash(opts.color || '#ffffff', Math.min(0.8, opts.alpha ?? 0.35), opts.duration ?? 160); wake(); },
    freeze(opts = {}) { if (!live() || !timeFx) return; clock.freeze(Math.min(200, opts.duration ?? 70)); wake(); },
    hitStop(opts) { api.freeze(opts); },
    slowmo(opts = {}) { if (!live() || !timeFx) return; clock.slow(opts.scale ?? 0.4, Math.min(2000, opts.duration ?? 500)); wake(); },
    vignette(opts = {}) { if (destroyed) return; screenFx.vignette(opts.level ?? 0, opts.color); wake(); },
    vignettePulse(opts = {}) { if (!live()) return; screenFx.vignettePulse(opts.level ?? 0.5, opts.duration ?? 400, opts.color); wake(); },
    /** Always completes (instantly when FX is off) so a game can rely on onMid / the promise for its own flow. */
    transition(opts = {}) {
      if (!live() || headless) { try { opts.onMid?.(); } catch (e) { console.error(e); } return Promise.resolve(); }
      const pr = screenFx.transition(opts); wake(); return pr;
    },

    // combat + rewards (fx-combat.js)
    hit: (t, opts) => live() && combat.hit(api, t, opts),
    critical: (t, opts) => live() && combat.critical(api, t, opts),
    impact: (p, opts) => live() && combat.impact(api, p, opts),
    damageNumber: (p, v, opts) => !paused && !destroyed && combat.damageNumber(api, p, v, opts),
    hitFlash: (t, opts) => live() && combat.hitFlash(api, t, opts),
    knockback: (t, opts) => live() && combat.knockback(api, t, opts),
    death: (t, opts) => live() && combat.death(api, t, opts),
    bossDefeat: (p, opts) => live() && combat.bossDefeat(api, p, opts),
    victory: (opts) => live() && combat.victory(api, opts),
    levelUp: (p, opts) => live() && combat.levelUp(api, p, opts),
    itemDrop: (p, opts) => live() && combat.itemDrop(api, p, opts),
    reward: (text, opts) => !paused && !destroyed && combat.reward(api, text, opts),

    // canvas-game sprite channel: the game asks fx.mark(key) when drawing a sprite and applies flash/offset itself
    mark(key) { return marks.get(key) || null; },
    setMarkPos(key, pos) { const m = marks.get(key); if (m) m.pos = pos; },
    markFlash(key, ms = 140, color = '#ffffff') { if (!live()) return; const m = getMark(key); m.flash = m.flashMax = ms; m.color = color; wake(); },
    markOffset(key, dx, dy, ms = 160) { if (!live()) return; const m = getMark(key); m.okx = dx; m.oky = dy; m.ot = m.otMax = ms; m.ox = dx; m.oy = dy; wake(); },
    animateEl(el, frames, opts) {
      if (!live() || typeof el.animate !== 'function') return null;
      const a = el.animate(frames, opts); anims.add(a);
      const done = () => anims.delete(a); a.onfinish = done; a.oncancel = done; return a;
    },

    /** Run fn after ms on the FX clock (cleared by clear/pause/destroy). */
    after(ms, fn) { if (!live()) return; const t = taskPool.acquire(); if (!t) return; t.at = ms; t.fn = fn; tasks.push(t); wake(); },

    /** Replace the elements camera shake moves (e.g. after a game rebuilds its board). Their transforms are restored first. */
    shakeTargets(els) { screenFx.setTargets(headless ? [] : [].concat(els || []).filter(Boolean)); },

    // control
    settings() { return { ...settings, tier }; },
    setEnabled(v) { settings.enabled = !!v; save(); setTier(ceilingTier()); },
    setQuality(q) { if (q === 'off') return api.setEnabled(false); settings.enabled = true; settings.quality = q; save(); setTier(ceilingTier()); },
    setShake(v) { settings.shake = Math.max(0, Math.min(1, +v || 0)); save(); },
    setFlash(v) { settings.flash = !!v; save(); },
    setAutoDegrade(v) { settings.autoDegrade = !!v; save(); },
    /** Cycle off → low → medium → high → auto (for a settings key/button). Returns the new label. */
    cycleQuality() {
      const seq = ['auto', 'high', 'medium', 'low', 'minimal', 'off'];
      const cur = !settings.enabled ? 'off' : settings.quality, nx = seq[(seq.indexOf(cur) + 1) % seq.length];
      api.setQuality(nx); return nx;
    },
    pause() { paused = true; api.clear(); },
    resume() { paused = false; },
    clear() {
      particles.clear(); screenFx.clear(); clock.reset(); marks.clear();
      tasks.clear((t) => taskPool.release(t));
      for (const a of anims) { try { a.cancel(); } catch { /* gone */ } } anims.clear();
      if (raf > 0) cancelAnimationFrame(raf); raf = 0;
      if (ctx) ctx.clearRect(0, 0, w, h); drewLast = false;
    },
    destroy() {
      if (destroyed) return;
      api.clear(); destroyed = true;
      for (const off of listeners.splice(0)) off();
      canvas?.remove(); canvas = ctx = null;
      particles.pool.trim(0); taskPool.trim(0);
    },
    /** For tests and headless use: advance FX by ms of real time. */
    step(ms) { step(ms); autoQuality(ms); },
    stats() {
      return { game: o.game || null, tier, settings: { ...settings }, fps, frameMs: +frameEma.toFixed(2), particles: particles.count, drawn: particles.drawn, culled: particles.culled,
        dropped: particles.dropped, pool: particles.pool.stats(), tasks: tasks.length, marks: marks.size, anims: anims.size, timeScale: clock.scale, autoSteps, running: !!raf };
    },
    get canvas() { return canvas; },
  };
  function getMark(key) { let m = marks.get(key); if (!m) { m = { flash: 0, flashMax: 1, color: '#fff', ox: 0, oy: 0, okx: 0, oky: 0, ot: 0, otMax: 1, pos: null }; marks.set(key, m); } return m; }
  function save() { if (!hasDom || o.settings) return; try { const { reducedMotion, ...keep } = settings; localStorage.setItem(STORAGE_KEY, JSON.stringify(keep)); } catch { /* private mode */ } }

  return api;
}
