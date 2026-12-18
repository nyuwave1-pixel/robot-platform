// Particles on the FX overlay canvas: pooled plain objects, pre-rendered glow sprites (no shadowBlur / filters per frame),
// two draw passes (normal, then additive) so blend state changes twice a frame, culling outside the view.
// Cosmetic randomness has its own generator, so effects never touch a game's seeded rules.
import { createPool } from './fx-pool.js';
import { PRESETS } from './fx-config.js';

let seed = (Date.now() ^ 0x9e3779b9) >>> 0;
export const rand = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const between = (a, b) => a + (b - a) * rand();

const spriteCache = new Map();
/** A soft round glow (or hard dot) of one colour, rendered once and stamped with drawImage. */
function sprite(color, glow) {
  const key = color + (glow ? 'g' : 'd'); let c = spriteCache.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  if (glow) { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, color); r.addColorStop(0.35, color); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }
  else { g.fillStyle = color; g.beginPath(); g.arc(16, 16, 15, 0, Math.PI * 2); g.fill(); }
  spriteCache.set(key, c); return c;
}

export function createParticles(maxSize = 640) {
  const pool = createPool(() => ({ x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, s0: 1, s1: 1, g: 0, drag: 1, img: null, add: false, alpha: 1, streak: false, square: false, color: '', rot: 0, vr: 0 }), maxSize);
  const bolts = createPool(() => ({ pts: new Float32Array(24), n: 0, t: 0, life: 0.2, color: '#fff' }), 24);
  let limit = maxSize, glow = true;
  return {
    pool, bolts,
    setLimit(n, useGlow) { limit = n; glow = useGlow; pool.cap(n); },
    get count() { return pool.live.length + bolts.live.length; },
    /** Emit a preset (or an inline preset object) at x,y. opts: count (multiplier), color (override), angle, spread, speed (multiplier). */
    emit(x, y, name, opts = {}) {
      const P = typeof name === 'string' ? PRESETS[name] : name; if (!P || limit <= 0) return 0;
      const n = Math.max(1, Math.round(P.count * (opts.count ?? 1) * Math.min(1, limit / 320)));
      const ang = opts.angle ?? P.angle, spread = opts.spread ?? P.spread ?? Math.PI;
      for (let i = 0; i < n; i++) {
        if (pool.live.length >= limit) pool.cap(limit - 1);
        const p = pool.acquire(); if (!p) break;
        const a = ang == null ? rand() * Math.PI * 2 : ang + (rand() * 2 - 1) * spread, v = between(P.speed[0], P.speed[1]) * (opts.speed ?? 1);
        p.x = x; p.y = y; p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.t = 0; p.life = between(P.life[0], P.life[1]);
        p.s0 = P.size[0] * (0.7 + rand() * 0.6); p.s1 = P.size[1]; p.g = P.gravity; p.drag = P.drag; p.add = P.blend === 'lighter';
        p.alpha = P.alpha ?? 1; p.streak = !!P.streak; p.square = !!P.square; p.rot = rand() * 6.28; p.vr = (rand() - 0.5) * 12;
        p.color = opts.color || P.colors[(rand() * P.colors.length) | 0]; p.img = p.square || p.streak ? null : sprite(p.color, glow && P.blend === 'lighter');
      }
      if (P.bolt) this.bolt(x, y, opts);
      return n;
    },
    /** A jagged lightning bolt from above down to x,y (or from opts.from). */
    bolt(x, y, opts = {}) {
      const b = bolts.acquire(); if (!b) return;
      const fx = opts.from ? opts.from.x : x + (rand() - 0.5) * 60, fy = opts.from ? opts.from.y : y - 160;
      b.n = 12; for (let i = 0; i < b.n; i++) { const k = i / (b.n - 1); b.pts[i * 2] = fx + (x - fx) * k + (i && i < b.n - 1 ? (rand() - 0.5) * 26 : 0); b.pts[i * 2 + 1] = fy + (y - fy) * k; }
      b.t = 0; b.life = 0.22; b.color = opts.color || '#dff3ff';
    },
    update(dt) {
      for (const p of pool.live) {
        p.t += dt; const d = Math.pow(p.drag, dt); p.vx *= d; p.vy = p.vy * d + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      }
      pool.sweep((p) => p.t >= p.life);
      for (const b of bolts.live) b.t += dt;
      bolts.sweep((b) => b.t >= b.life);
    },
    draw(ctx, w, h) {
      for (let pass = 0; pass < 2; pass++) {
        ctx.globalCompositeOperation = pass ? 'lighter' : 'source-over';
        for (const p of pool.live) {
          if (p.add !== !!pass) continue;
          if (p.x < -40 || p.y < -40 || p.x > w + 40 || p.y > h + 40) continue;   // off screen: skip the draw
          const k = p.t / p.life, s = p.s0 + (p.s1 - p.s0) * k, a = p.alpha * (1 - k * k);
          if (a <= 0.01 || s <= 0.3) continue;
          ctx.globalAlpha = a;
          if (p.streak) { ctx.strokeStyle = p.color; ctx.lineWidth = Math.max(1, s * 0.5); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke(); }
          else if (p.square) { ctx.fillStyle = p.color; const c = Math.cos(p.rot) * s * 0.5; ctx.fillRect(p.x - Math.abs(c), p.y - s * 0.3, Math.max(1, Math.abs(c) * 2), s * 0.6); }
          else ctx.drawImage(p.img, p.x - s, p.y - s, s * 2, s * 2);
        }
      }
      if (bolts.live.length) {
        ctx.globalCompositeOperation = 'lighter';
        for (const b of bolts.live) {
          ctx.globalAlpha = 1 - b.t / b.life; ctx.strokeStyle = b.color; ctx.lineWidth = 3; ctx.beginPath();
          for (let i = 0; i < b.n; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, b.pts[i * 2], b.pts[i * 2 + 1]);
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    },
    clear() { pool.clear(); bolts.clear(); },
  };
}
