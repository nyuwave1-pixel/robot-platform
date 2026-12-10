// BIT PARK FX library for games — generated from src/fx/core.js by scripts/build-fx-sdk.mjs. Do not edit here.
// Visual effects only: never grants points, never touches scores or verification. docs/VFX_GAME_GUIDE.md
// BIT PARK FX core — engine-agnostic visual-effects runtime shared by the portal (src/fx/index.js) and by games
// (copied verbatim to public/sdk/bitpark-fx.js by `npm run fx:sdk`; keep this file import-free and browser/Node safe).
//
// Rules (docs/VFX_ENGINE.md): effects are presentation only. Nothing here reads or writes scores, wallets, rankings
// or verification state; callers fire an effect only after the server has confirmed the event it celebrates.
// One Canvas 2D overlay, one particle pool, hard caps per quality level, no per-frame allocation on the hot path,
// idempotent cleanup, paused while the tab is hidden, honours prefers-reduced-motion and the player's own settings.

export const FX_VERSION = '1.0.0';
export const PREFS_KEY = 'bp_fx';
export const QUALITIES = ['auto', 'high', 'medium', 'low', 'minimal'];

// Per-quality budgets: max live particles, DPR ceiling, whether shake/flash/trails run at all, particle multiplier.
export const QUALITY = {
  high:    { particles: 900, dpr: 2,   shake: true,  flash: true,  trails: true,  mul: 1 },
  medium:  { particles: 450, dpr: 1.5, shake: true,  flash: true,  trails: true,  mul: 0.7 },
  low:     { particles: 180, dpr: 1,   shake: true,  flash: false, trails: false, mul: 0.4 },
  minimal: { particles: 40,  dpr: 1,   shake: false, flash: false, trails: false, mul: 0.15 },
};
export const DEFAULT_PREFS = Object.freeze({ enabled: true, quality: 'auto', shake: true, flash: true, particles: 1, lowSpec: false, reduced: 'system' });

const hasWindow = typeof window !== 'undefined' && typeof document !== 'undefined';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// ---------------------------------------------------------------------------------------------- prefs
/** Detect a sensible quality for this device (used when prefs.quality === 'auto'). Pure given its inputs. */
export function detectQuality(env = {}) {
  const mem = env.deviceMemory ?? (hasWindow ? navigator.deviceMemory : undefined);
  const cores = env.hardwareConcurrency ?? (hasWindow ? navigator.hardwareConcurrency : undefined);
  const small = hasWindow && (Math.min(screen.width || Infinity, innerWidth) < 900 || Math.min(innerWidth, innerHeight) < 500);
  const mobile = env.mobile ?? (hasWindow ? (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 0 && small)) : false);
  const saveData = env.saveData ?? (hasWindow ? !!navigator.connection?.saveData : false);
  if (saveData) return 'low';
  if ((mem && mem <= 2) || (cores && cores <= 2)) return 'low';
  if (mobile || (mem && mem <= 4) || (cores && cores <= 4)) return 'medium';
  return 'high';
}

/** Merge stored prefs + system reduced-motion into the effective settings every effect reads. Pure. */
export function resolvePrefs(stored = {}, env = {}) {
  const p = { ...DEFAULT_PREFS, ...(stored || {}) };
  if (!QUALITIES.includes(p.quality)) p.quality = 'auto';
  p.particles = clamp(Number(p.particles) || 0, 0, 1);
  const systemReduced = env.systemReduced ?? (hasWindow ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false);
  const reduced = p.reduced === 'system' ? systemReduced : !!p.reduced;
  let quality = p.quality === 'auto' ? detectQuality(env) : p.quality;
  if (p.lowSpec) quality = quality === 'minimal' ? 'minimal' : 'low';
  if (reduced) quality = 'minimal';
  const q = QUALITY[quality];
  return {
    ...p, reduced, qualityResolved: quality,
    enabled: !!p.enabled,
    shake: p.shake && q.shake && !reduced,
    flash: p.flash && q.flash && !reduced,
    trails: q.trails && !reduced,
    maxParticles: reduced ? 0 : Math.round(q.particles * p.particles),
    mul: reduced ? 0 : q.mul * p.particles,
    dpr: q.dpr,
  };
}

function loadStored() {
  if (!hasWindow) return {};
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {}; } catch { return {}; }
}

// ---------------------------------------------------------------------------------------------- particle pool
// A particle is a plain object reused forever; `alive` marks the slot. Fields are fixed so V8 keeps one shape.
function makeParticle() {
  return { alive: false, x: 0, y: 0, vx: 0, vy: 0, ax: 0, ay: 0, life: 0, ttl: 1, size: 4, size1: 0, r: 0, vr: 0,
    color: '#fff', shape: 0, alpha: 1, drag: 1, trail: 0, glow: 0, text: null, font: 0, born: 0 };
}
export class Pool {
  constructor(cap = 900) { this.items = []; this.cap = cap; this.live = 0; this.peak = 0; this.spawned = 0; this.dropped = 0; this.cursor = 0; }
  setCap(cap) { this.cap = Math.max(0, cap | 0); }
  /** Take a free slot or null when the cap is reached (the effect degrades instead of growing the pool). */
  take() {
    if (this.live >= this.cap) { this.dropped++; return null; }
    let p = null;
    const n = this.items.length;
    for (let k = 0; k < n; k++) { const i = (this.cursor + k) % n; if (!this.items[i].alive) { p = this.items[i]; this.cursor = i + 1; break; } }
    if (!p) { if (n >= this.cap) { this.dropped++; return null; } p = makeParticle(); this.items.push(p); }
    p.alive = true; p.life = 0; p.born = now(); p.text = null; p.trail = 0; p.glow = 0; p.ax = 0; p.ay = 0; p.drag = 1; p.r = 0; p.vr = 0; p.alpha = 1; p.size1 = 0; p.shape = 0;
    this.live++; this.spawned++; if (this.live > this.peak) this.peak = this.live;
    return p;
  }
  release(p) { if (p.alive) { p.alive = false; this.live--; } }
  clear() { for (const p of this.items) p.alive = false; this.live = 0; }
}

// ---------------------------------------------------------------------------------------------- canvas layer
export const SHAPE = { dot: 0, square: 1, spark: 2, ring: 3, star: 4, text: 5, confetti: 6, shard: 7 };
class CanvasLayer {
  constructor(fx) {
    this.fx = fx; this.pool = new Pool(); this.canvas = null; this.ctx = null; this.raf = 0; this.last = 0; this.running = false;
    this.w = 0; this.h = 0; this.dpr = 1; this.shakes = []; this.flashes = []; this.frames = 0; this.frameMs = 0; this.worst = 0;
    this.tick = (t) => this.frame(t);
    this.onVis = () => { if (document.hidden) this.stop(false); else if (this.pool.live || this.shakes.length || this.flashes.length) this.start(); };
    this.onResize = () => this.resize();
  }
  ensure() {
    if (this.canvas || !hasWindow) return this.canvas;
    const c = document.createElement('canvas');
    c.className = 'bp-fx-canvas'; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000;';
    (this.fx.layerEl || document.body).appendChild(c);
    this.canvas = c; this.ctx = c.getContext('2d', { alpha: true, desynchronized: true });
    window.addEventListener('resize', this.onResize, { passive: true });
    document.addEventListener('visibilitychange', this.onVis);
    this.resize();
    return c;
  }
  mount(el) { if (this.canvas && el && this.canvas.parentNode !== el) el.appendChild(this.canvas); }
  resize() {
    if (!this.canvas) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, this.fx.prefs.dpr);
    this.w = innerWidth; this.h = innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }
  start() { if (this.running || !hasWindow) return; this.ensure(); this.running = true; this.last = now(); this.raf = requestAnimationFrame(this.tick); }
  stop(clear = true) { this.running = false; if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; if (clear && this.ctx) this.ctx.clearRect(0, 0, this.w, this.h); }
  frame(t) {
    if (!this.running) return;
    const t0 = now();
    const dt = clamp((t - this.last) / 1000, 0, 0.05); this.last = t; // never simulate a jump after a hidden tab
    const ctx = this.ctx, pool = this.pool;
    ctx.clearRect(0, 0, this.w, this.h);
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.t += dt; const k = 1 - f.t / f.d;
      if (k <= 0) { this.flashes.splice(i, 1); continue; }
      ctx.globalAlpha = f.a * k * k; ctx.fillStyle = f.color; ctx.fillRect(0, 0, this.w, this.h);
    }
    ctx.globalAlpha = 1;
    const items = pool.items; let live = 0;
    const glowOk = this.fx.prefs.qualityResolved === 'high';
    for (let i = 0; i < items.length; i++) {
      const p = items[i]; if (!p.alive) continue;
      p.life += dt;
      // expire by wall clock too: on a slow renderer the clamped dt would otherwise stretch every effect
      if (p.life >= p.ttl || t - p.born >= p.ttl * 1000 + 150) { pool.release(p); continue; }
      live++;
      const k = p.life / p.ttl;
      p.vx += p.ax * dt; p.vy += p.ay * dt; p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      const a = p.alpha * (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
      const s = p.size1 ? p.size + (p.size1 - p.size) * k : p.size;
      ctx.globalAlpha = clamp(a, 0, 1); ctx.fillStyle = p.color; ctx.strokeStyle = p.color;
      if (p.glow && glowOk) { ctx.shadowBlur = p.glow; ctx.shadowColor = p.color; } else ctx.shadowBlur = 0;
      switch (p.shape) {
        case 0: ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.1, s), 0, 6.2832); ctx.fill(); break;
        case 1: ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillRect(-s, -s, s * 2, s * 2); ctx.restore(); break;
        case 2: {
          ctx.lineWidth = Math.max(1, s * 0.5); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.03 * (p.trail || 1), p.y - p.vy * 0.03 * (p.trail || 1)); ctx.stroke(); break; }
        case 3: ctx.lineWidth = Math.max(1, s * 0.12); ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.1, s), 0, 6.2832); ctx.stroke(); break;
        case 4: { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.beginPath();
          for (let j = 0; j < 10; j++) { const rr = j % 2 ? s * 0.45 : s; const an = (j / 10) * 6.2832; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
          ctx.closePath(); ctx.fill(); ctx.restore(); break; }
        case 5: { ctx.font = `${p.font}px Sora, Pretendard, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = Math.max(2, p.font * 0.12); ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.strokeText(p.text, p.x, p.y); ctx.fillText(p.text, p.x, p.y); break; }
        case 6: { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.max(0.15, Math.abs(Math.cos(p.life * 9 + p.size)))); ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2); ctx.restore(); break; }
        default: { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.5, s * 0.6); ctx.lineTo(-s * 0.5, s * 0.6); ctx.closePath(); ctx.fill(); ctx.restore(); }
      }
    }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    this.applyShake(dt);
    const ms = now() - t0; this.frames++; this.frameMs += ms; if (ms > this.worst) this.worst = ms;
    if (live === 0 && !this.flashes.length && !this.shakes.length) { this.stop(); return; }
    this.raf = requestAnimationFrame(this.tick);
  }
  applyShake(dt) {
    const target = this.fx.shakeTarget(); if (!target) { this.shakes.length = 0; return; }
    let dx = 0, dy = 0;
    for (let i = this.shakes.length - 1; i >= 0; i--) {
      const s = this.shakes[i]; s.t += dt; const k = 1 - s.t / s.d;
      if (k <= 0) { this.shakes.splice(i, 1); continue; }
      const amp = s.amp * k * k; s.phase += dt * s.freq;
      dx += Math.sin(s.phase * 6.2832) * amp; dy += Math.cos(s.phase * 6.2832 * 1.3) * amp * 0.8;
    }
    if (this.shakes.length) { target.style.transform = `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0)`; this.shaking = true; }
    else if (this.shaking) { target.style.transform = ''; this.shaking = false; }
  }
  clear() { this.pool.clear(); this.shakes.length = 0; this.flashes.length = 0; const t = this.fx.shakeTarget(); if (t && this.shaking) { t.style.transform = ''; this.shaking = false; } this.stop(); }
  destroy() {
    this.clear();
    if (this.canvas) { window.removeEventListener('resize', this.onResize); document.removeEventListener('visibilitychange', this.onVis); this.canvas.remove(); }
    this.canvas = null; this.ctx = null;
  }
}

// ---------------------------------------------------------------------------------------------- DOM layer (CSS effects)
class DomLayer {
  constructor(fx) { this.fx = fx; this.root = null; this.timers = new Set(); }
  ensure() {
    if (this.root || !hasWindow) return this.root;
    const r = document.createElement('div'); r.className = 'bp-fx-dom'; r.setAttribute('aria-hidden', 'true');
    r.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483001;overflow:hidden;';
    (this.fx.layerEl || document.body).appendChild(r); this.root = r; return r;
  }
  mount(el) { if (this.root && el && this.root.parentNode !== el) el.appendChild(this.root); }
  later(fn, ms) { const id = setTimeout(() => { this.timers.delete(id); fn(); }, ms); this.timers.add(id); return id; }
  /** Floating text (damage numbers, +PP, titles). Pure DOM so fonts and emoji render crisply. */
  float(text, { x, y, color = '#fff', size = 22, duration = 900, rise = 60, cls = '' } = {}) {
    const r = this.ensure(); if (!r) return null;
    if (r.childElementCount > 60) r.firstElementChild.remove(); // cap floating nodes
    const el = document.createElement('div'); el.className = `bp-fx-float ${cls}`; el.textContent = text;
    el.style.cssText = `position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%);color:${color};font:800 ${size}px/1 Sora,Pretendard,system-ui,sans-serif;` +
      `text-shadow:0 2px 0 rgba(0,0,0,.6),0 0 12px rgba(0,0,0,.5);white-space:nowrap;will-change:transform,opacity;` +
      `transition:transform ${duration}ms cubic-bezier(.2,.8,.2,1),opacity ${duration}ms ease-in;`;
    r.appendChild(el);
    requestAnimationFrame(() => { el.style.transform = `translate(-50%,calc(-50% - ${rise}px)) scale(1.1)`; el.style.opacity = '0'; });
    this.later(() => el.remove(), duration + 50);
    return el;
  }
  /** Full-screen transition curtain: 'wipe' | 'fade' | 'iris'. Resolves at the covered midpoint. */
  transition({ kind = 'wipe', color = '#07080d', duration = 520, hold = 60 } = {}) {
    const r = this.ensure(); if (!r) return Promise.resolve();
    const el = document.createElement('div'); el.className = `bp-fx-curtain bp-fx-${kind}`;
    const half = duration / 2;
    el.style.cssText = `position:absolute;inset:0;background:${color};will-change:transform,opacity,clip-path;` +
      (kind === 'fade' ? `opacity:0;transition:opacity ${half}ms ease;` : kind === 'iris' ? `clip-path:circle(0% at 50% 50%);transition:clip-path ${half}ms cubic-bezier(.7,0,.3,1);`
        : `transform:translateX(-101%);transition:transform ${half}ms cubic-bezier(.7,0,.3,1);`);
    r.appendChild(el);
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        if (kind === 'fade') el.style.opacity = '1'; else if (kind === 'iris') el.style.clipPath = 'circle(75% at 50% 50%)'; else el.style.transform = 'translateX(0)';
        this.later(() => {
          resolve();
          this.later(() => {
            if (kind === 'fade') el.style.opacity = '0'; else if (kind === 'iris') el.style.clipPath = 'circle(0% at 50% 50%)'; else el.style.transform = 'translateX(101%)';
            this.later(() => el.remove(), half + 40);
          }, hold);
        }, half + 10);
      });
    });
  }
  clear() { for (const id of this.timers) clearTimeout(id); this.timers.clear(); if (this.root) this.root.replaceChildren(); }
  destroy() { this.clear(); this.root?.remove(); this.root = null; }
}

// ---------------------------------------------------------------------------------------------- presets
// Named looks: a preset is default options for one primitive (`kind`). Games and the portal share the names.
export const PRESETS = {
  'hit':         { kind: 'hit', count: 10, color: '#ffffff', speed: 260, size: 3, ttl: 0.35, shake: 0.25 },
  'hit.crit':    { kind: 'hit', count: 18, color: '#ffd166', speed: 420, size: 4, ttl: 0.45, shake: 0.55, flash: 0.15 },
  'impact':      { kind: 'impact', count: 22, color: '#ffffff', speed: 380, size: 4, ttl: 0.5, ring: true, shake: 0.4 },
  'explosion':   { kind: 'explosion', count: 60, colors: ['#ffb347', '#ff6b35', '#ffe08a', '#ffffff'], speed: 520, size: 6, ttl: 0.9, ring: true, shake: 0.8, flash: 0.35, smoke: true },
  'explosion.small': { kind: 'explosion', count: 28, colors: ['#ffb347', '#ff6b35', '#ffffff'], speed: 360, size: 4, ttl: 0.6, ring: true, shake: 0.4, flash: 0.15 },
  'reward':      { kind: 'reward', count: 36, colors: ['#ffd166', '#fff3b0', '#ffffff', '#7bdff2'], speed: 300, size: 5, ttl: 1.1, glow: 10, stars: true },
  'reward.pp':   { kind: 'reward', count: 24, colors: ['#ffd166', '#fff3b0'], speed: 240, size: 4, ttl: 0.9, stars: true, text: '+{n}P' },
  'levelUp':     { kind: 'levelUp', count: 70, colors: ['#7bdff2', '#b2f7ef', '#ffffff', '#ffd166'], speed: 420, size: 5, ttl: 1.4, ring: true, glow: 12, flash: 0.2 },
  'victory':     { kind: 'victory', count: 160, colors: ['#ffd166', '#ff6b6b', '#7bdff2', '#b2f7ef', '#c77dff', '#ffffff'], ttl: 2.6, confetti: true, flash: 0.12 },
  'victory.lite': { kind: 'victory', count: 60, colors: ['#ffd166', '#7bdff2', '#ffffff'], ttl: 1.8, confetti: true },
  'defeat':      { kind: 'defeat', count: 24, colors: ['#5b6478', '#2f3545'], speed: 120, size: 6, ttl: 1.4, flash: 0.25, flashColor: '#1a1d2b' },
  'achievement': { kind: 'achievement', count: 40, colors: ['#ffd166', '#ffffff', '#ffb347'], speed: 260, size: 4, ttl: 1.2, ring: true, stars: true, glow: 8 },
  'rankUp':      { kind: 'rankUp', count: 44, colors: ['#7bdff2', '#ffffff', '#ffd166'], speed: 380, size: 4, ttl: 1.0, ring: true, glow: 10 },
  'rankDown':    { kind: 'rankDown', count: 14, colors: ['#8a93a8'], speed: 100, size: 4, ttl: 0.9 },
  'notify':      { kind: 'notify', count: 12, colors: ['#7bdff2', '#ffffff'], speed: 160, size: 3, ttl: 0.7 },
  'heart':       { kind: 'notify', count: 14, colors: ['#ff6b8a', '#ffb3c6', '#ffffff'], speed: 180, size: 5, ttl: 1.0, stars: true },
  'coin':        { kind: 'reward', count: 16, colors: ['#ffd166', '#ffe9a8'], speed: 220, size: 4, ttl: 0.8, glow: 6 },
  'sparkle':     { kind: 'sparkle', count: 8, colors: ['#ffffff', '#fff3b0'], speed: 60, size: 3, ttl: 0.8, stars: true },
  'freeze':      { kind: 'freeze', ms: 90 },
  'shake.light': { kind: 'shake', intensity: 0.3, duration: 0.25 },
  'shake.heavy': { kind: 'shake', intensity: 1, duration: 0.5 },
  'transition.launch': { kind: 'transition', mode: 'wipe', color: '#07080d', duration: 560 },
  'transition.exit':   { kind: 'transition', mode: 'fade', color: '#07080d', duration: 360 },
  'transition.pause':  { kind: 'transition', mode: 'iris', color: 'rgba(7,8,13,.9)', duration: 420 },
};

// ---------------------------------------------------------------------------------------------- manager
export class FXManager {
  constructor() {
    this.stored = loadStored(); this.prefs = resolvePrefs(this.stored);
    this.canvas = new CanvasLayer(this); this.dom = new DomLayer(this);
    this.canvas.pool.setCap(this.prefs.maxParticles);
    this.layerEl = null; this._shakeEl = null; this.listeners = new Set(); this.presets = { ...PRESETS }; this.calls = 0; this.frozenUntil = 0;
    this.sounds = null; // optional: fx.sounds = { hit: () => play(...) } — the engine never ships audio itself
    if (hasWindow) {
      try { window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => this.refresh()); } catch { /* old Safari */ }
      window.addEventListener('storage', (e) => { if (e.key === PREFS_KEY) { this.stored = loadStored(); this.refresh(); } });
      document.documentElement.dataset.fxQuality = this.prefs.enabled ? this.prefs.qualityResolved : 'off';
    }
  }
  // ---- settings
  getPrefs() { return { ...this.prefs }; }
  setPrefs(patch, { persist = true } = {}) {
    this.stored = { ...this.stored, ...patch };
    if (persist && hasWindow) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.stored)); } catch { /* private mode */ } }
    this.refresh();
    return this.getPrefs();
  }
  resetPrefs() { this.stored = {}; if (hasWindow) { try { localStorage.removeItem(PREFS_KEY); } catch { /* ignore */ } } this.refresh(); return this.getPrefs(); }
  refresh() {
    this.prefs = resolvePrefs(this.stored);
    this.canvas.pool.setCap(this.prefs.maxParticles);
    if (this.canvas.canvas) this.canvas.resize();
    if (!this.prefs.enabled || this.prefs.reduced) this.clear();
    for (const fn of this.listeners) { try { fn(this.getPrefs()); } catch { /* a listener error must not break the engine */ } }
    if (hasWindow) document.documentElement.dataset.fxQuality = this.prefs.enabled ? this.prefs.qualityResolved : 'off';
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  /** Where overlays live (document.body by default). Pass the open <dialog> so effects render above the top layer. */
  setLayer(el) { this.layerEl = el || null; const target = el || (hasWindow ? document.body : null); this.canvas.mount(target); this.dom.mount(target); }
  /** Element the screen shake moves (default: the layer element or document.body). Never the game's own canvas. */
  setShakeTarget(el) { this._shakeEl = el || null; }
  shakeTarget() { if (this._shakeEl) return this._shakeEl; if (!hasWindow) return null; return this.layerEl || document.body; }
  /** Live counters for VFX LAB and tests. */
  stats() {
    const c = this.canvas;
    return { version: FX_VERSION, calls: this.calls, live: c.pool.live, pooled: c.pool.items.length, cap: c.pool.cap, peak: c.pool.peak, spawned: c.pool.spawned, dropped: c.pool.dropped,
      running: c.running, frames: c.frames, avgFrameMs: c.frames ? +(c.frameMs / c.frames).toFixed(3) : 0, worstFrameMs: +c.worst.toFixed(2),
      domNodes: this.dom.root ? this.dom.root.childElementCount : 0, quality: this.prefs.qualityResolved, enabled: this.prefs.enabled, reduced: this.prefs.reduced };
  }
  resetStats() { const c = this.canvas; c.pool.peak = c.pool.live; c.pool.spawned = 0; c.pool.dropped = 0; c.frames = 0; c.frameMs = 0; c.worst = 0; this.calls = 0; }
  /** Idempotent: remove every live effect (call on game reset, reconnect, dialog close, page hide). */
  clear() { this.canvas.clear(); this.dom.clear(); this.frozenUntil = 0; }
  destroy() { this.canvas.destroy(); this.dom.destroy(); this.listeners.clear(); }

  // ---- helpers
  /** Resolve {x,y} from options: explicit coords, an element (its centre), an event, or the viewport centre. */
  at(o = {}) {
    if (typeof o.x === 'number' && typeof o.y === 'number') return { x: o.x, y: o.y };
    const el = o.el || o.target;
    if (el?.getBoundingClientRect) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    if (o.event?.clientX != null) return { x: o.event.clientX, y: o.event.clientY };
    return hasWindow ? { x: innerWidth / 2, y: innerHeight / 2.6 } : { x: 0, y: 0 };
  }
  can() { return hasWindow && this.prefs.enabled && !this.prefs.reduced; }
  pick(colors, color) { return color || (Array.isArray(colors) ? colors[(Math.random() * colors.length) | 0] : colors || '#fff'); }
  spawn(n, fn) {
    const pool = this.canvas.pool; const count = Math.round(n * this.prefs.mul); let made = 0;
    for (let i = 0; i < count; i++) { const p = pool.take(); if (!p) break; fn(p, i, count); made++; }
    if (made) this.canvas.start();
    return made;
  }
  preset(name, patch) { if (patch) this.presets[name] = { ...(this.presets[name] || {}), ...patch }; return this.presets[name]; }
  exportPresets() { return JSON.stringify(this.presets, null, 2); }
  importPresets(json) { const o = typeof json === 'string' ? JSON.parse(json) : json; if (!o || typeof o !== 'object') throw new Error('invalid_presets'); for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') this.presets[k] = { ...v }; return Object.keys(this.presets).length; }
  sound(name) { try { this.sounds?.[name]?.(); } catch { /* audio is the caller's problem */ } }

  /** Play a preset by name with overrides: fx.play('explosion', { x, y, intensity: .5 }). */
  play(name, o = {}) {
    const p = this.presets[name]; if (!p) throw new Error(`unknown_preset:${name}`);
    const opts = { ...p, ...o };
    switch (p.kind) {
      case 'hit': return this.hit(opts);
      case 'impact': return this.impact(opts);
      case 'explosion': return this.explosion(opts);
      case 'reward': return this.reward(opts);
      case 'levelUp': return this.levelUp(opts);
      case 'victory': return this.victory(opts);
      case 'defeat': return this.defeat(opts);
      case 'achievement': return this.achievement(opts);
      case 'rankUp': return this.rankChange({ ...opts, up: true });
      case 'rankDown': return this.rankChange({ ...opts, up: false });
      case 'notify': return this.notify(opts);
      case 'sparkle': return this.sparkle(opts);
      case 'freeze': return this.freeze(opts.ms);
      case 'shake': return this.shake(opts.intensity, opts.duration);
      case 'transition': return this.transition(opts.mode, opts);
      default: return this.burst(opts);
    }
  }

  // ---- primitives (every one is a no-op when effects are off / reduced; floating text still shows under reduced motion)
  /** Radial burst of particles. */
  burst(o = {}) {
    this.calls++; if (!this.can()) return 0;
    const { x, y } = this.at(o); const I = clamp(o.intensity ?? 1, 0, 2);
    const speed = (o.speed ?? 300) * I, size = (o.size ?? 4) * (0.8 + I * 0.3), ttl = o.ttl ?? 0.8, spread = o.spread ?? 6.2832, dir = o.dir ?? -1.5708;
    const n = this.spawn(o.count ?? 20, (p) => {
      const a = dir + (Math.random() - 0.5) * spread, v = speed * rnd(0.35, 1);
      p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.ay = o.gravity ?? 320; p.drag = o.drag ?? 0.985;
      p.ttl = ttl * rnd(0.6, 1.1); p.size = size * rnd(0.6, 1.3); p.size1 = o.shrink === false ? 0 : 0.2; p.color = this.pick(o.colors, o.color);
      p.shape = o.stars ? (Math.random() < 0.35 ? SHAPE.star : SHAPE.dot) : o.confetti ? SHAPE.confetti : o.shape != null ? (SHAPE[o.shape] ?? 0) : (Math.random() < 0.3 ? SHAPE.square : SHAPE.dot);
      p.r = Math.random() * 6.28; p.vr = rnd(-8, 8); p.glow = o.glow || 0; p.trail = this.prefs.trails ? 1 : 0;
    });
    if (o.ring) this.ring({ x, y, color: o.ringColor || this.pick(o.colors, o.color), size: (o.ringSize ?? 90) * I, ttl: 0.45 });
    return n;
  }
  /** Expanding ring. */
  ring(o = {}) {
    this.calls++; if (!this.can()) return 0; const { x, y } = this.at(o);
    return this.spawn(1 / Math.max(this.prefs.mul, 0.01), (p, i) => { if (i) { this.canvas.pool.release(p); return; } p.x = x; p.y = y; p.vx = p.vy = 0; p.ay = 0; p.ttl = o.ttl ?? 0.5; p.size = 4; p.size1 = o.size ?? 90; p.color = o.color || '#fff'; p.shape = SHAPE.ring; p.alpha = o.alpha ?? 0.9; });
  }
  /** Fast directional sparks (melee hits, bullet impacts). `dir` in radians points away from the attacker. */
  hit(o = {}) {
    const n = this.burst({ ...o, count: o.count ?? 10, speed: o.speed ?? 260, ttl: o.ttl ?? 0.35, gravity: o.gravity ?? 200, spread: o.spread ?? 1.6, dir: o.dir ?? -1.5708, shape: 'spark', shrink: false });
    if (o.shake) this.shake(o.shake * (o.intensity ?? 1), 0.18);
    if (o.flash) this.flash(o.flash, o.flashColor || '#fff', 0.12);
    this.sound('hit'); return n;
  }
  impact(o = {}) {
    const n = this.burst({ ...o, count: o.count ?? 22, ring: o.ring ?? true, shape: 'spark', shrink: false });
    if (o.shake) this.shake(o.shake * (o.intensity ?? 1), 0.25); this.sound('impact'); return n;
  }
  explosion(o = {}) {
    const I = clamp(o.intensity ?? 1, 0, 2);
    const n = this.burst({ ...o, count: o.count ?? 60, ring: o.ring ?? true, ringSize: 140, gravity: 120, drag: 0.97 });
    if (o.smoke !== false) this.burst({ ...o, count: Math.round((o.count ?? 60) / 4), colors: ['rgba(60,60,70,.55)', 'rgba(90,90,100,.45)'], color: null, speed: 90 * I, size: 14 * I, ttl: 1.3, gravity: -40, ring: false, shape: 'dot', glow: 0, shrink: false });
    if (o.shake) this.shake(o.shake * I, 0.45); if (o.flash) this.flash(o.flash, o.flashColor || '#ffe6c2', 0.22);
    this.sound('explosion'); return n;
  }
  /** Screen shake on the mounted layer (never on the game's own canvas). Intensity 0..1 → up to ~14px. */
  shake(intensity = 0.5, duration = 0.35) {
    this.calls++; if (!this.can() || !this.prefs.shake) return false;
    const c = this.canvas; c.ensure(); if (c.shakes.length >= 4) c.shakes.shift();
    c.shakes.push({ t: 0, d: duration, amp: 14 * clamp(intensity, 0, 1), freq: 22 + 10 * intensity, phase: Math.random() });
    c.start(); return true;
  }
  /** Full-screen flash tint (alpha 0..1). Off under the "flash" setting and on low quality. */
  flash(alpha = 0.2, color = '#fff', duration = 0.18) {
    this.calls++; if (!this.can() || !this.prefs.flash) return false;
    const c = this.canvas; c.ensure(); if (c.flashes.length >= 3) c.flashes.shift(); c.flashes.push({ t: 0, d: duration, a: clamp(alpha, 0, 0.6), color }); c.start(); return true;
  }
  /** Hitstop as presentation-only time: resolves after the pause and tells callers how long THEY may hold their render.
   *  It never touches game timers; a game that uses it must keep its authoritative clock running. */
  freeze(ms = 90) { this.calls++; const d = this.can() ? clamp(ms, 0, 250) : 0; this.frozenUntil = now() + d; return new Promise((r) => setTimeout(() => r(d), d)); }
  get frozen() { return now() < this.frozenUntil; }
  /** Floating damage/score number. `crit` scales it up. Reduced motion: still shows (static, short). */
  damageNumber(value, o = {}) {
    this.calls++; if (!hasWindow || !this.prefs.enabled) return null;
    const { x, y } = this.at(o); const crit = !!o.crit; const text = typeof value === 'number' ? (value > 0 && o.signed ? `+${value}` : String(value)) : String(value);
    return this.dom.float(text, { x: x + rnd(-10, 10), y, color: o.color || (crit ? '#ffd166' : '#fff'), size: (o.size ?? 22) * (crit ? 1.5 : 1), duration: this.prefs.reduced ? 500 : (o.duration ?? 900), rise: this.prefs.reduced ? 0 : (o.rise ?? (crit ? 90 : 60)), cls: crit ? 'crit' : '' });
  }
  /** Points / item reward: gold burst + optional "+N P" float. Call only after the server paid. */
  reward(o = {}) {
    const { x, y } = this.at(o);
    const n = this.burst({ ...o, x, y, count: o.count ?? 36, gravity: 260, stars: o.stars ?? true, glow: o.glow ?? 10 });
    if (o.text || o.amount != null) this.damageNumber(o.text ? o.text.replace('{n}', o.amount ?? '') : `+${o.amount}${o.unit ?? 'P'}`, { x, y: y - 10, color: '#ffd166', size: 24, duration: 1200 });
    this.sound('reward'); return n;
  }
  levelUp(o = {}) {
    const { x, y } = this.at(o);
    const n = this.burst({ ...o, x, y, count: o.count ?? 70, gravity: 60, drag: 0.975, ring: true, ringSize: 180 });
    this.ring({ x, y, color: '#fff', size: 260, ttl: 0.8, alpha: 0.5 });
    if (o.flash) this.flash(o.flash, '#bff3ff', 0.25);
    if (o.text) this.damageNumber(o.text, { x, y: y - 20, color: '#7bdff2', size: 30, duration: 1400 });
    this.sound('levelUp'); return n;
  }
  /** Confetti rain from the top edge + optional flash. */
  victory(o = {}) {
    this.calls++; if (!this.can()) return 0;
    this.canvas.ensure(); const w = this.canvas.w || innerWidth; const colors = o.colors || PRESETS.victory.colors;
    const n = this.spawn(o.count ?? 160, (p, i, c) => {
      p.x = (i / c) * w + rnd(-30, 30); p.y = -20 - Math.random() * 160; p.vx = rnd(-60, 60); p.vy = rnd(120, 260); p.ay = 160; p.drag = 0.995;
      p.ttl = (o.ttl ?? 2.6) * rnd(0.7, 1.1); p.size = rnd(4, 8); p.color = colors[i % colors.length]; p.shape = SHAPE.confetti; p.r = Math.random() * 6.28; p.vr = rnd(-6, 6);
    });
    if (o.flash) this.flash(o.flash, '#fff8dc', 0.3);
    if (o.text) this.damageNumber(o.text, { x: w / 2, y: (this.canvas.h || innerHeight) * 0.3, color: '#ffd166', size: 40, duration: 1800, rise: 30 });
    this.sound('victory'); return n;
  }
  defeat(o = {}) {
    const n = this.burst({ ...o, count: o.count ?? 24, gravity: 120, speed: 120, size: 6, ttl: 1.4, shrink: false });
    if (o.flash) this.flash(o.flash, o.flashColor || '#1a1d2b', 0.6); this.sound('defeat'); return n;
  }
  achievement(o = {}) {
    const { x, y } = this.at(o);
    const n = this.burst({ ...o, x, y, count: o.count ?? 40, gravity: 180, ring: true, stars: true, glow: o.glow ?? 8 });
    if (o.title) this.damageNumber(`${o.icon ? o.icon + ' ' : '🏆 '}${o.title}`, { x, y: y - 16, color: '#ffd166', size: 22, duration: 1600, rise: 40 });
    this.sound('achievement'); return n;
  }
  rankChange(o = {}) {
    const { x, y } = this.at(o);
    const n = this.burst({ ...o, x, y, count: o.count ?? (o.up ? 44 : 14), dir: o.up ? -1.5708 : 1.5708, spread: 2.2, gravity: o.up ? 120 : -60, ring: !!o.up });
    if (o.text) this.damageNumber(o.text, { x, y: y - 12, color: o.up ? '#7bdff2' : '#8a93a8', size: 20, rise: o.up ? 60 : -30 });
    this.sound(o.up ? 'rankUp' : 'rankDown'); return n;
  }
  notify(o = {}) { return this.burst({ ...o, count: o.count ?? 12, gravity: 80, speed: o.speed ?? 160, ttl: o.ttl ?? 0.7 }); }
  sparkle(o = {}) { return this.burst({ ...o, count: o.count ?? 8, gravity: -30, speed: o.speed ?? 60, ttl: o.ttl ?? 0.8, stars: true, shrink: false }); }
  /** Page/scene transition curtain. Resolves when the screen is fully covered (swap content then). */
  transition(mode = 'wipe', o = {}) {
    this.calls++; if (!hasWindow || !this.prefs.enabled) return Promise.resolve();
    if (this.prefs.reduced) return this.dom.transition({ kind: 'fade', color: o.color, duration: 200, hold: o.hold ?? 40 });
    return this.dom.transition({ kind: mode, color: o.color, duration: o.duration, hold: o.hold });
  }
  /** Pulse an element (CSS transform), e.g. a counter that changed. */
  pulse(el, { scale = 1.18, duration = 380 } = {}) {
    this.calls++; if (!el || !this.can()) return;
    el.style.transition = 'none'; el.style.transform = `scale(${scale})`;
    requestAnimationFrame(() => { el.style.transition = `transform ${duration}ms cubic-bezier(.2,1.6,.3,1)`; el.style.transform = ''; this.dom.later(() => { el.style.transition = ''; }, duration + 20); });
  }

  // ---- portal bridge for games (public/sdk/bitpark-fx.js): mirror the player's portal FX settings inside the iframe.
  /** Pass a BitPark SDK instance (1.7+) or the game slug. Asks the portal for the player's FX prefs and follows later changes. */
  connect(bpOrSlug) {
    if (!hasWindow) return false;
    let parentWin = null; try { parentWin = window.parent !== window ? window.parent : null; } catch { parentWin = null; }
    if (!parentWin) return false;
    const slug = typeof bpOrSlug === 'string' ? bpOrSlug : bpOrSlug?.gameId;
    const apply = (p) => { if (p && typeof p === 'object') this.setPrefs(p, { persist: false }); };
    window.addEventListener('message', (e) => { const m = e.data; if (m && m.source === 'bitpark-portal' && m.event === 'fxPrefs') apply(m.prefs); });
    if (bpOrSlug && typeof bpOrSlug.call === 'function') bpOrSlug.call('getFxPrefs', {}).then(apply).catch(() => {});
    else if (slug) {
      const id = `fx:${slug}:${Date.now()}`;
      const on = (e) => { const m = e.data; if (m && m.source === 'bitpark-portal' && m.id === id) { window.removeEventListener('message', on); if (m.ok) apply(m.result); } };
      window.addEventListener('message', on);
      try { parentWin.postMessage({ source: 'bitpark-game', slug, sdk: 'fx', call: 'getFxPrefs', id, args: {} }, '*'); } catch { /* ignore */ }
    }
    return true;
  }
}

export const fx = new FXManager();
if (hasWindow && !window.BitParkFX) window.BitParkFX = fx;
export default fx;
