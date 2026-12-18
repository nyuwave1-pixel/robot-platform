// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs
// BIT PARK game-lab shared FX — screen effects: camera shake, flash, vignette, transitions, and the render-only clock
// used by hit stop / slow motion.
//
// The clock here only slows FX (particles, scheduled FX steps) and is offered to games through fx.timeScale for purely
// cosmetic animation. It never changes a game's simulation step, input timing, judgement, score or the server's time:
// a game that ignores fx.timeScale behaves exactly as before.

export class FxClock {
  constructor() { this.freezeLeft = 0; this.slowLeft = 0; this.slowScale = 1; this.scale = 1; this.time = 0; }
  freeze(ms) { this.freezeLeft = Math.max(this.freezeLeft, ms / 1000); }
  slow(scale, ms) { this.slowScale = Math.max(0.05, Math.min(1, scale)); this.slowLeft = Math.max(this.slowLeft, ms / 1000); }
  /** @returns scaled dt (seconds) for FX given real dt (seconds) */
  tick(realDt) {
    if (this.freezeLeft > 0) { this.freezeLeft -= realDt; this.scale = 0; }
    else if (this.slowLeft > 0) { this.slowLeft -= realDt; this.scale = this.slowScale; }
    else this.scale = 1;
    const dt = realDt * this.scale; this.time += dt;
    return dt;
  }
  reset() { this.freezeLeft = 0; this.slowLeft = 0; this.scale = 1; }
  get busy() { return this.freezeLeft > 0 || this.slowLeft > 0; }
}

export class Screen {
  constructor() {
    this.trauma = 0; this.traumaDecay = 0; this.shakeMaxPx = 16; this.shakeT = 0;
    this.targets = []; // { el, base }
    this.flashA = 0; this.flashColor = '#ffffff'; this.flashDecay = 0; this.flashTimes = [];
    this.vigLevel = 0; this.vigPulse = 0; this.vigPulseDecay = 0; this.vigColor = '#000000';
    this.vigCache = null; this.vigKey = '';
    this.trans = null; // { type, color, dur, t, mid, onMid, resolve }
    this.applied = false; this.ox = 0; this.oy = 0; this.or = 0;
  }

  setTargets(els) {
    this.restore();
    this.targets = (els || []).filter(Boolean).map((el) => ({ el, base: el.style.transform || '' }));
  }

  /** intensity 0..1 (squared falloff), duration ms. */
  shake(intensity, ms) {
    if (intensity <= 0) return;
    const tr = Math.min(1, Math.max(this.trauma, intensity));
    this.trauma = tr; this.traumaDecay = Math.max(this.traumaDecay, tr / Math.max(0.03, ms / 1000));
  }
  /** Full-screen flash. Photosensitivity guard (game-detail-bar / create-game-vfx rule): at most 3 full flashes in any
   *  rolling second; further flashes in that second are dimmed to 32%. */
  flash(color, alpha, ms) {
    const now = this.shakeT, f = this.flashTimes;
    while (f.length && now - f[0] > 1) f.shift();
    if (f.length >= 3) alpha *= 0.32; else f.push(now);
    this.flashColor = color; this.flashA = Math.max(this.flashA, alpha); this.flashDecay = this.flashA / Math.max(0.03, ms / 1000);
  }
  vignette(level, color = '#000000') { this.vigLevel = Math.max(0, Math.min(1, level)); this.vigColor = color; }
  vignettePulse(level, ms, color) { this.vigPulse = Math.max(this.vigPulse, level); this.vigPulseDecay = level / Math.max(0.05, ms / 1000); if (color) this.vigColor = color; }

  transition(opts = {}) {
    if (this.trans) this.trans.resolve();
    return new Promise((resolve) => {
      this.trans = { type: opts.type || 'fade', color: opts.color || '#000000', dur: Math.max(0.05, (opts.duration ?? 600) / 1000), t: 0, mid: false, onMid: opts.onMid, resolve };
    });
  }

  get busy() { return this.trauma > 0 || this.flashA > 0 || this.vigPulse > 0 || this.vigLevel > 0 || !!this.trans || this.applied; }

  /** realDt seconds; shakeScale = settings × tier (0 disables) */
  update(realDt, shakeScale) {
    this.shakeT += realDt;
    if (this.trauma > 0) this.trauma = Math.max(0, this.trauma - this.traumaDecay * realDt);
    if (this.trauma <= 0) this.traumaDecay = 0;
    if (this.flashA > 0) this.flashA = Math.max(0, this.flashA - this.flashDecay * realDt);
    if (this.vigPulse > 0) this.vigPulse = Math.max(0, this.vigPulse - this.vigPulseDecay * realDt);
    const tr = this.trans;
    if (tr) {
      tr.t += realDt;
      if (!tr.mid && tr.t >= tr.dur / 2) { tr.mid = true; try { tr.onMid?.(); } catch (e) { console.error(e); } }
      if (tr.t >= tr.dur) { this.trans = null; tr.resolve(); }
    }
    const k = this.trauma * this.trauma * shakeScale;
    if (k > 0.001 && this.targets.length) {
      const t = this.shakeT * 38;
      this.ox = this.shakeMaxPx * k * (Math.sin(t * 1.7) * 0.6 + Math.sin(t * 3.3 + 1.3) * 0.4);
      this.oy = this.shakeMaxPx * k * (Math.sin(t * 2.1 + 0.7) * 0.6 + Math.sin(t * 2.9 + 2.1) * 0.4);
      this.or = 1.2 * k * Math.sin(t * 1.3 + 0.4);
      const tf = `translate3d(${this.ox.toFixed(2)}px, ${this.oy.toFixed(2)}px, 0) rotate(${this.or.toFixed(3)}deg)`;
      for (const g of this.targets) g.el.style.transform = g.base ? `${g.base} ${tf}` : tf;
      this.applied = true;
    } else if (this.applied) this.restore();
  }

  restore() {
    for (const g of this.targets) g.el.style.transform = g.base;
    this.applied = false; this.ox = this.oy = this.or = 0;
  }

  draw(ctx, w, h, budget) {
    const vig = budget.vignette ? Math.min(1, this.vigLevel + this.vigPulse) : 0;
    if (vig > 0.01) {
      const key = `${w}|${h}|${this.vigColor}`;
      if (key !== this.vigKey) {
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.56);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, this.vigColor);
        this.vigCache = g; this.vigKey = key;
      }
      ctx.globalAlpha = vig; ctx.fillStyle = this.vigCache; ctx.fillRect(0, 0, w, h);
    }
    if (this.flashA > 0.005) { ctx.globalAlpha = this.flashA; ctx.fillStyle = this.flashColor; ctx.fillRect(0, 0, w, h); }
    const tr = this.trans;
    if (tr) {
      const p = tr.t / tr.dur, cover = p < 0.5 ? p * 2 : (1 - p) * 2; // 0 → 1 → 0
      ctx.globalAlpha = 1; ctx.fillStyle = tr.color;
      if (tr.type === 'wipe') { const x = p < 0.5 ? 0 : w * (1 - cover); ctx.fillRect(x, 0, w * cover, h); }
      else if (tr.type === 'iris') {
        const r = Math.hypot(w, h) / 2 * (1 - cover);
        ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(w / 2, h / 2, Math.max(0, r), 0, Math.PI * 2, true); ctx.fill('evenodd');
      } else { ctx.globalAlpha = cover; ctx.fillRect(0, 0, w, h); }
    }
    ctx.globalAlpha = 1;
  }

  clear() {
    this.trauma = 0; this.traumaDecay = 0; this.flashA = 0; this.vigPulse = 0;
    if (this.trans) { const tr = this.trans; this.trans = null; if (!tr.mid) try { tr.onMid?.(); } catch (e) { console.error(e); } tr.resolve(); }
    this.restore();
  }
}
