// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs
// BIT PARK game-lab shared FX — pooled 2D particles drawn on the FX overlay canvas.
// Positions are overlay CSS pixels. Time is the FX render clock (seconds), never the game's simulation time.
import { PRESETS } from './fx-config.js';
import { Pool, LiveList, makeRng } from './fx-pool.js';

const SHAPES = { dot: 0, spark: 1, square: 2, ring: 3, bolt: 4, text: 5, glyph: 6 };
const BOLT_POINTS = 9;
const TAU = Math.PI * 2;

function makeParticle() {
  return { x: 0, y: 0, vx: 0, vy: 0, drag: 0, gravity: 0, swirl: 0, age: 0, life: 1, size0: 1, size1: 1, color: '#fff', alpha: 1,
    shape: 0, add: false, rot: 0, vr: 0, text: '', font: '', stroke: '', pts: new Float32Array(BOLT_POINTS * 2), pop: false };
}
function resetParticle(p) { p.text = ''; p.font = ''; p.stroke = ''; }

const lerp = (a, b, t) => a + (b - a) * t;
const pickRange = (rng, r, fallback) => (Array.isArray(r) ? rng.range(r[0], r[1]) : r ?? fallback);

export class ParticleSystem {
  /** @param {{ maxParticles: number, scale: number, shockwave: boolean, glow: boolean }} budget */
  constructor(budget, seed) {
    this.pool = new Pool(makeParticle, resetParticle, 2000);
    this.live = new LiveList();
    this.rng = makeRng(seed);
    this.budget = budget;
    this.dropped = 0;
    this.drawn = 0; this.culled = 0;
    this.fonts = new Map();
  }
  setBudget(b) {
    this.budget = b;
    while (this.live.length > b.maxParticles) this.pool.release(this.live.removeAt(this.live.length - 1));
    this.pool.trim(Math.max(32, b.maxParticles >> 2));
  }
  get count() { return this.live.length; }

  _take() {
    if (this.live.length >= this.budget.maxParticles) { this.dropped++; return null; }
    const p = this.pool.acquire();
    if (!p) { this.dropped++; return null; }
    this.live.push(p);
    return p;
  }

  /**
   * Emit a preset at (x, y). opts: scale (count multiplier), colors, color, dir (radians), spread (radians, full cone = 2π default),
   * speed (multiplier), size (multiplier), life (multiplier), target {x,y} (lightning end point). Returns particles emitted.
   */
  emit(x, y, preset, opts = {}) {
    const P = typeof preset === 'string' ? PRESETS[preset] : preset;
    if (!P || !this.budget.maxParticles) return 0;
    const rng = this.rng;
    let n = Math.round((P.count ?? 10) * this.budget.scale * (opts.scale ?? 1));
    if (n < 1 && (P.count ?? 10) > 0 && this.budget.scale > 0) n = 1;
    const colors = opts.colors || (opts.color ? [opts.color] : P.colors || ['#ffffff']);
    const shape = SHAPES[P.shape] ?? 0;
    const dir = opts.dir ?? P.dir, spread = opts.spread ?? P.spread ?? TAU;
    const sm = opts.speed ?? 1, zm = opts.size ?? 1, lm = opts.life ?? 1;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const p = this._take(); if (!p) break;
      const ang = dir === undefined ? rng() * TAU : dir + (rng() - 0.5) * spread;
      const sp = pickRange(rng, P.speed, 0) * sm;
      p.x = x; p.y = y; p.vx = Math.cos(ang) * sp; p.vy = Math.sin(ang) * sp;
      p.drag = P.drag ?? 0; p.gravity = P.gravity ?? 0; p.swirl = P.swirl ? (rng() < 0.5 ? -1 : 1) * P.swirl : 0;
      p.age = 0; p.life = pickRange(rng, P.life, 500) * lm / 1000;
      p.size0 = pickRange(rng, P.size, 3) * zm; p.size1 = P.shrink ? 0 : p.size0 * (P.grow ?? 1);
      p.color = rng.pick(colors); p.alpha = P.alpha ?? 1; p.shape = shape; p.add = P.blend !== 'normal';
      p.rot = rng() * TAU; p.vr = P.spin ? (rng() - 0.5) * 2 * P.spin : 0; p.pop = false;
      if (shape === SHAPES.glyph) { p.text = P.glyph || '+'; p.font = this._font(Math.round(p.size0 * 3), 800); }
      if (shape === SHAPES.bolt) this._bolt(p, x, y, opts.target, pickRange(rng, P.length, 100));
      made++;
    }
    if (P.ring && this.budget.shockwave) this.ring(x, y, { color: P.ring, radius: 70 * (opts.size ?? 1), life: 0.35 });
    if (P.then) for (const [name, k] of P.then) made += this.emit(x, y, name, { ...opts, scale: (opts.scale ?? 1) * k, colors: undefined, color: undefined, dir: undefined, spread: undefined });
    return made;
  }

  /** Expanding ring (shockwave). opts: color, radius (px), width, life (s). */
  ring(x, y, opts = {}) {
    const p = this._take(); if (!p) return 0;
    p.x = x; p.y = y; p.vx = p.vy = 0; p.drag = 0; p.gravity = 0; p.swirl = 0;
    p.age = 0; p.life = opts.life ?? 0.4; p.size0 = opts.start ?? 4; p.size1 = opts.radius ?? 80;
    p.color = opts.color || '#ffffff'; p.alpha = opts.alpha ?? 0.9; p.shape = SHAPES.ring; p.add = true; p.rot = opts.width ?? 4; p.vr = 0;
    return 1;
  }

  /** Floating text (damage numbers, labels). opts: color, size (px), stroke, life (s), rise (px/s), pop (scale-in). */
  text(x, y, str, opts = {}) {
    const p = this._take(); if (!p) return 0;
    const size = Math.round(opts.size ?? 22);
    p.x = x + (this.rng() - 0.5) * (opts.jitter ?? 10); p.y = y;
    p.vx = (this.rng() - 0.5) * (opts.drift ?? 30); p.vy = -(opts.rise ?? 70);
    p.drag = 1.6; p.gravity = opts.gravity ?? 0; p.swirl = 0;
    p.age = 0; p.life = opts.life ?? 0.9; p.size0 = p.size1 = size;
    p.color = opts.color || '#ffffff'; p.stroke = opts.stroke ?? 'rgba(0,0,0,0.75)'; p.alpha = 1; p.shape = SHAPES.text; p.add = false;
    p.text = String(str); p.font = this._font(size, opts.weight ?? 900); p.pop = opts.pop !== false; p.rot = 0; p.vr = 0;
    return 1;
  }

  _font(px, weight) {
    const k = px * 10 + (weight >= 800 ? 1 : 0);
    let f = this.fonts.get(k);
    if (!f) { f = `${weight} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`; this.fonts.set(k, f); }
    return f;
  }

  _bolt(p, x, y, target, length) {
    const rng = this.rng, pts = p.pts;
    let x0 = x, y0 = y - length, x1 = x, y1 = y;
    if (target) { x0 = x; y0 = y; x1 = target.x; y1 = target.y; }
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    for (let i = 0; i < BOLT_POINTS; i++) {
      const t = i / (BOLT_POINTS - 1), j = i === 0 || i === BOLT_POINTS - 1 ? 0 : (rng() - 0.5) * len * 0.28;
      pts[i * 2] = x0 + dx * t + nx * j; pts[i * 2 + 1] = y0 + dy * t + ny * j;
    }
  }

  update(dt) {
    const live = this.live;
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live.items[i];
      p.age += dt;
      if (p.age >= p.life) { this.pool.release(live.removeAt(i)); continue; }
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; }
      if (p.swirl) { const a = p.swirl * dt, c = Math.cos(a), s = Math.sin(a), vx = p.vx; p.vx = vx * c - p.vy * s; p.vy = vx * s + p.vy * c; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
  }

  /** Draw every live particle; particles outside [0,w]x[0,h] (with margin) are skipped. */
  draw(ctx, w, h) {
    const live = this.live, cheap = this.budget.scale < 0.5, glow = this.budget.glow;
    let drawn = 0, culled = 0;
    for (let pass = 0; pass < 2; pass++) {
      const add = pass === 1;
      ctx.globalCompositeOperation = add ? 'lighter' : 'source-over';
      for (let i = 0; i < live.length; i++) {
        const p = live.items[i];
        if (p.add !== add) continue;
        const m = p.shape === SHAPES.ring ? p.size1 : p.shape === SHAPES.text ? 200 : 40;
        if (p.x < -m || p.y < -m || p.x > w + m || p.y > h + m) { culled++; continue; }
        const t = p.age / p.life, a = p.alpha * (1 - t * t), s = lerp(p.size0, p.size1, t);
        if (a <= 0.01) continue;
        ctx.globalAlpha = a; drawn++;
        switch (p.shape) {
          case 0: // dot
            if (cheap || s < 1.6) { ctx.fillStyle = p.color; ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2); break; }
            if (glow && add) { ctx.globalAlpha = a * 0.25; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, s * 2.2, 0, TAU); ctx.fill(); ctx.globalAlpha = a; }
            ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, TAU); ctx.fill(); break;
          case 1: { // spark: streak along velocity
            const k = 0.045; ctx.strokeStyle = p.color; ctx.lineWidth = s; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * k, p.y - p.vy * k); ctx.stroke(); break; }
          case 2: // square (rotating)
            ctx.fillStyle = p.color;
            if (cheap || !p.vr) { ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2); break; }
            ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2); ctx.restore(); break;
          case 3: // ring
            ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(0.5, p.rot * (1 - t)); ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, TAU); ctx.stroke(); break;
          case 4: { // bolt
            const pts = p.pts; ctx.strokeStyle = p.color; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            for (let k = glow ? 0 : 1; k < 2; k++) {
              ctx.globalAlpha = k ? a : a * 0.3; ctx.lineWidth = k ? s : s * 4;
              ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
              for (let j = 1; j < BOLT_POINTS; j++) ctx.lineTo(pts[j * 2], pts[j * 2 + 1]);
              ctx.stroke();
            }
            break; }
          case 5: { // text
            const sc = p.pop && t < 0.15 ? 1 + (0.15 - t) / 0.15 * 0.6 : 1;
            ctx.font = p.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            if (sc !== 1) { ctx.save(); ctx.translate(p.x, p.y); ctx.scale(sc, sc); ctx.translate(-p.x, -p.y); }
            if (p.stroke) { ctx.lineWidth = Math.max(2, p.size0 / 7); ctx.strokeStyle = p.stroke; ctx.lineJoin = 'round'; ctx.strokeText(p.text, p.x, p.y); }
            ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y);
            if (sc !== 1) ctx.restore();
            break; }
          case 6: // glyph
            ctx.font = p.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y); break;
        }
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    this.drawn = drawn; this.culled = culled;
  }

  clear() { this.live.clear((p) => this.pool.release(p)); }
}
