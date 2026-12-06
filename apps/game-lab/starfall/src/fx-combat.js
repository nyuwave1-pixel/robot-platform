// Combat and reward feedback built from particles + screen effects: hits, damage numbers, knockback, deaths, boss
// defeat, victory, level up, item drops, reward popups. All of it is presentation: none of these functions return
// anything a game should feed back into its rules.
import { createPool } from './fx-pool.js';
import { HIT } from './fx-config.js';
import { rand } from './fx-particles.js';

export function createCombat({ particles, screen, q, at, schedule }) {
  const texts = createPool(() => ({ x: 0, y: 0, vy: 0, t: 0, life: 1, text: '', color: '#fff', size: 1, pop: 0, big: false }), 48);
  let textLimit = 40;

  function text(x, y, str, { color = '#fff', size = 1, life = 0.9, rise = 70, pop = 0.25, big = false } = {}) {
    if (textLimit <= 0) return;
    if (texts.live.length >= textLimit) texts.cap(textLimit - 1);   // full: drop the oldest number
    const n = texts.acquire(); if (!n) return;
    n.x = x + (rand() - 0.5) * 14; n.y = y; n.vy = -rise; n.t = 0; n.life = life; n.text = String(str); n.color = color; n.size = size; n.pop = pop; n.big = big;
  }
  /** Brighten a DOM element for a moment (visual only, Web Animations so nothing in the game's CSS is overwritten). */
  function flashEl(el, ms = 110) {
    try { el.animate([{ filter: 'brightness(2.6) saturate(0.4)' }, { filter: 'none' }], { duration: ms, easing: 'ease-out' }); } catch { /* old browsers */ }
  }
  return {
    texts,
    setLimit(n) { textLimit = n; texts.cap(n); },
    text,
    /** Hit feedback. opts.type light|normal|heavy|critical · opts.color · opts.element (e.g. 'fire'|'ice'|'poison'|'lightning'|'energy') */
    hit(target, opts = {}) {
      const p = at(target); if (!p) return;
      const H = HIT[opts.type] || HIT.normal, Q = q();
      particles.emit(p.x, p.y, 'spark', { count: H.sparks, color: opts.color });
      if (opts.element) particles.emit(p.x, p.y, opts.element, { count: 0.5 * H.sparks });
      screen.shockwave(p.x, p.y, { radius: H.ring, ms: 220, width: 3, color: opts.color || '#ffffff' });
      if (target instanceof Element) flashEl(target);
      screen.shake(H.shake);
      if (Q.hitstop) screen.hitStop(H.stop);
      if (H.flash) screen.flash('#fff', H.flash, 120);
    },
    damageNumber(target, value, { critical = false, heal = false, color } = {}) {
      const p = at(target); if (!p) return;
      text(p.x, p.y - 10, heal ? `+${value}` : critical ? `${value}!` : value, {
        color: color || (heal ? '#7dff9a' : critical ? '#ffd35a' : '#ffffff'), size: critical ? 1.6 : 1, life: critical ? 1.1 : 0.85, rise: critical ? 90 : 65, pop: critical ? 0.45 : 0.2, big: critical,
      });
    },
    /** Knockback feel: a dust puff opposite the push and (for DOM targets) a short visual nudge. dir {x,y} in screen px. */
    knockback(target, { dir = { x: 1, y: 0 }, power = 1 } = {}) {
      const p = at(target); if (!p) return;
      const a = Math.atan2(-dir.y, -dir.x);
      particles.emit(p.x, p.y, 'dust', { count: 0.8 * power, angle: a, spread: 0.6 });
      screen.shake(0.15 * power);
      if (target instanceof Element) {
        const l = Math.hypot(dir.x, dir.y) || 1, dx = (dir.x / l) * 10 * power, dy = (dir.y / l) * 10 * power;
        try { target.animate([{ translate: '0 0' }, { translate: `${dx.toFixed(1)}px ${dy.toFixed(1)}px` }, { translate: '0 0' }], { duration: 180, easing: 'ease-out' }); } catch { /* old browsers */ }
      }
    },
    /** Death burst. opts.type 'enemy' | 'player' | 'boss' · opts.color (the body colour). */
    death(target, opts = {}) {
      const p = at(target); if (!p) return;
      if (opts.type === 'boss') return this.bossDefeat(target, opts);
      const color = opts.color || '#ff6a5a';
      particles.emit(p.x, p.y, 'explosion', { count: 0.45, speed: 0.7 });
      particles.emit(p.x, p.y, { colors: [color], count: 14, speed: [60, 220], life: [0.3, 0.7], size: [7, 1], gravity: 240, drag: 0.3, blend: 'source-over' });
      particles.emit(p.x, p.y, 'smoke', { count: 0.5 });
      screen.shockwave(p.x, p.y, { radius: 46, ms: 320, color });
      screen.shake(opts.type === 'player' ? 0.55 : 0.25);
      if (opts.type === 'player') { screen.vignette('#600', 0.7, 900); screen.slowMo(0.35, 500); }
    },
    /** Boss defeat: a chain of explosions over ~1 s, slow motion, big shake, flash and a wide shockwave. */
    bossDefeat(target, opts = {}) {
      const p = at(target); if (!p) return; const x = p.x, y = p.y, r = opts.radius || 60;
      screen.slowMo(0.3, 900); screen.shake(0.8); screen.flash('#fff', 0.5, 260);
      screen.shockwave(x, y, { radius: r * 4, ms: 800, width: 8, color: opts.color || '#ffd35a' });
      for (let i = 0; i < 6; i++) schedule(i * 0.13, () => { particles.emit(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2, 'explosion', { count: 0.6 }); screen.shake(0.45); });
      schedule(0.85, () => { particles.emit(x, y, 'explosion', { count: 1.4, speed: 1.4 }); particles.emit(x, y, 'smoke', { count: 1.2 }); screen.shockwave(x, y, { radius: r * 3, ms: 600, width: 6 }); });
    },
    /** Explosion of a kind: fire (default), ice, poison, energy, lightning — chained calls are capped by the pools. */
    explosion(target, { type = 'fire', size = 1 } = {}) {
      const p = at(target); if (!p) return;
      particles.emit(p.x, p.y, type === 'fire' ? 'explosion' : type, { count: size * (type === 'fire' ? 1 : 1.6), speed: size });
      if (type === 'fire') particles.emit(p.x, p.y, 'smoke', { count: 0.6 * size });
      screen.shockwave(p.x, p.y, { radius: 70 * size, ms: 380, color: type === 'ice' ? '#bfeaff' : type === 'poison' ? '#9fff6a' : type === 'energy' ? '#c8a8ff' : '#ffd8a0' });
      screen.shake(0.35 * Math.min(2, size));
    },
    victory({ text: label } = {}) {
      const w = innerWidth, h = innerHeight;
      particles.emit(w * 0.1, h, 'confetti', { angle: -Math.PI / 2 + 0.45, spread: 0.35 });
      particles.emit(w * 0.9, h, 'confetti', { angle: -Math.PI / 2 - 0.45, spread: 0.35 });
      schedule(0.35, () => particles.emit(w * 0.5, h, 'confetti', { count: 0.8, spread: 0.5 }));
      screen.flash('#fff', 0.25, 300);
      if (label) text(w / 2, h * 0.4, label, { color: '#ffd35a', size: 2.4, life: 1.6, rise: 30, pop: 0.5, big: true });
    },
    levelUp(target, { text: label = 'LEVEL UP' } = {}) {
      const p = at(target) || { x: innerWidth / 2, y: innerHeight / 2 };
      particles.emit(p.x, p.y, 'energy', { count: 1.4, angle: -Math.PI / 2, spread: 0.7 });
      particles.emit(p.x, p.y, 'heal', { count: 0.8, color: '#ffd35a' });
      screen.shockwave(p.x, p.y, { radius: 90, ms: 520, color: '#ffd35a', width: 5 });
      text(p.x, p.y - 24, label, { color: '#ffd35a', size: 1.7, life: 1.3, rise: 50, pop: 0.4, big: true });
    },
    itemDrop(target, { color } = {}) {
      const p = at(target); if (!p) return;
      particles.emit(p.x, p.y, 'coin', { color });
      screen.shockwave(p.x, p.y, { radius: 30, ms: 300, color: color || '#ffd35a', width: 2 });
    },
    /** A reward popup ("+120 PP", "+1 ★") rising from a point (default: screen centre). */
    reward(target, label, { color = '#ffd35a' } = {}) {
      const p = at(target) || { x: innerWidth / 2, y: innerHeight * 0.45 };
      particles.emit(p.x, p.y, 'coin', { count: 1.2 });
      text(p.x, p.y, label, { color, size: 1.5, life: 1.4, rise: 45, pop: 0.35, big: true });
    },
    heal(target, amount) {
      const p = at(target); if (!p) return;
      particles.emit(p.x, p.y, 'heal');
      if (amount != null) text(p.x, p.y - 10, `+${amount}`, { color: '#7dff9a' });
    },
    update(dt) { for (const n of texts.live) { n.t += dt; n.y += n.vy * dt; n.vy *= Math.pow(0.15, dt); } texts.sweep((n) => n.t >= n.life); },
    draw(ctx, d) {
      if (!texts.live.length) return;
      ctx.font = '800 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      for (const n of texts.live) {
        const k = n.t / n.life, popK = n.t < n.pop ? 1 + 0.6 * Math.sin((n.t / n.pop) * Math.PI) : 1, s = n.size * popK;
        ctx.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        ctx.setTransform(s * d, 0, 0, s * d, n.x * d, n.y * d);
        ctx.strokeText(n.text, 0, 0); ctx.fillStyle = n.color; ctx.fillText(n.text, 0, 0);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0); ctx.globalAlpha = 1;
    },
    clear() { texts.clear(); },
  };
}
