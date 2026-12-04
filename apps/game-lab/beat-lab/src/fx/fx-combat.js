// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs
// BIT PARK game-lab shared FX — combat and reward effects built from particles + screen effects.
// Every function only draws. Call it AFTER the game has decided the outcome (hit, kill, clear); never decide anything from FX.
import { HITS, RARITY } from './fx-config.js';

/**
 * Hit on a target. opts: type ('normal'|'heavy'|'critical'|'block'|'fire'|'ice'|'poison'|'lightning'), damage (number → damage number),
 * dir (radians, sparks fly that way), color, flash (false to skip the target flash), knockback {dx, dy}, key (canvas sprite key).
 */
export function hit(fx, target, opts = {}) {
  const H = HITS[opts.type] || HITS.normal, p = fx.at(target, opts);
  // Canvas games: target = position, opts.key = sprite key for flash/knockback (read back with fx.mark(key)).
  const who = opts.key ?? target;
  const scale = opts.scale ?? 1;
  if (p) {
    fx.burst(H.burst, p, { scale, color: opts.color });
    if (H.sparks) fx.burst(H.sparks, p, { scale: H.sparkScale * scale, dir: opts.dir, spread: opts.dir === undefined ? undefined : 1.3 });
    if (opts.damage !== undefined) damageNumber(fx, p, opts.damage, { critical: opts.type === 'critical', color: opts.numberColor });
    else if (H.label) fx.text(p.x, p.y - 26, H.label, { size: 15, color: '#ffe08a', rise: 90, life: 0.7 });
  }
  if (H.shake) fx.shake({ intensity: H.shake * scale, duration: H.shakeMs });
  if (H.freeze) fx.freeze({ duration: H.freeze });
  if (H.flash) fx.flash({ color: H.tint, alpha: H.flash, duration: 120 });
  if (opts.flash !== false) hitFlash(fx, who, { color: H.tint });
  if (opts.knockback) knockback(fx, who, opts.knockback);
}

export const critical = (fx, target, opts = {}) => hit(fx, target, { ...opts, type: 'critical' });

/** Just the burst at a point (no target flash, no shake). type = any particle preset, default 'impact'. */
export function impact(fx, pos, opts = {}) {
  const p = fx.at(pos, opts); if (!p) return;
  fx.burst(opts.type || 'impact', p, opts);
  if (opts.sparks !== false) fx.burst('spark', p, { scale: (opts.scale ?? 1) * 0.6, dir: opts.dir, spread: opts.dir === undefined ? undefined : 1.4 });
}

/** Floating number. opts: critical, heal, color, size, prefix, rise (px/s), life (s). Text is drawn even on the 'low' tier (it carries information). */
export function damageNumber(fx, pos, value, opts = {}) {
  const p = fx.at(pos, opts); if (!p) return;
  const crit = !!opts.critical, heal = !!opts.heal;
  const str = (opts.prefix ?? (heal ? '+' : '')) + (typeof value === 'number' ? Math.round(value) : value) + (crit ? '!' : '');
  fx.text(p.x, p.y - 8, str, {
    size: opts.size ?? (crit ? 30 : 22), color: opts.color || (heal ? '#7dffa8' : crit ? '#ffd35a' : '#ffffff'),
    rise: opts.rise ?? (crit ? 95 : 70), life: opts.life ?? (crit ? 1.0 : 0.85), pop: true,
  });
}

/** Brief bright flash on the target itself. DOM element → Web Animations filter; string key → fx.mark(key).flash for canvas games. */
export function hitFlash(fx, target, opts = {}) {
  const ms = opts.duration ?? 140;
  if (typeof target === 'string') { fx.markFlash(target, ms, opts.color); return; }
  if (target && typeof target.animate === 'function' && fx.tier !== 'off') {
    fx.animateEl(target, [{ filter: 'brightness(2.4) saturate(0.5)' }, { filter: 'brightness(1)' }], { duration: ms, easing: 'ease-out' });
  }
}

/** Visual knockback only (the game's real position never moves). DOM → transform animation; key → fx.mark(key).ox/oy. */
export function knockback(fx, target, opts = {}) {
  const dx = opts.dx ?? 8, dy = opts.dy ?? 0, ms = opts.duration ?? 160;
  if (typeof target === 'string') { fx.markOffset(target, dx, dy, ms); return; }
  if (target && typeof target.animate === 'function' && fx.tier !== 'off') {
    fx.animateEl(target, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: ms, easing: 'cubic-bezier(.2,.9,.3,1)', composite: 'add' });
  }
}

/** Death burst. opts.type 'enemy' | 'boss'; color tints the burst. */
export function death(fx, target, opts = {}) {
  const p = fx.at(target, opts); if (!p) return;
  if (opts.type === 'boss') return bossDefeat(fx, p, opts);
  fx.burst('explosion', p, { scale: 0.45 * (opts.scale ?? 1), colors: opts.color ? [opts.color, '#ffffff'] : undefined, size: 0.7 });
  fx.burst('dust', p, { scale: 0.6 });
  fx.shake({ intensity: 0.22, duration: 140 });
}

/** Boss defeat: a short chain of explosions, shockwave, slow motion and a white flash. */
export function bossDefeat(fx, pos, opts = {}) {
  const p = fx.at(pos, opts); if (!p) return;
  const r = opts.radius ?? 60, rng = fx.rng;
  for (let i = 0; i < 6; i++) {
    fx.after(i * 130, () => {
      const q = { x: p.x + (rng() - 0.5) * r * 2, y: p.y + (rng() - 0.5) * r * 1.4 };
      fx.burst('explosion', q, { scale: 0.6, size: 0.8 });
      fx.shake({ intensity: 0.35, duration: 160 });
    });
  }
  fx.after(820, () => {
    fx.burst('explosion', p, { scale: 1.4, size: 1.5 });
    fx.shockwave(p, { radius: Math.max(160, r * 3), color: '#ffe2a0' });
    fx.flash({ color: '#ffffff', alpha: 0.55, duration: 380 });
    fx.shake({ intensity: 0.8, duration: 520 });
    fx.slowmo({ scale: 0.35, duration: 600 });
  });
}

/** Stage clear / win: confetti from both lower corners, gold flash, optional title text. */
export function victory(fx, opts = {}) {
  const w = fx.width, h = fx.height;
  fx.burst('confetti', { x: w * 0.12, y: h * 0.95, space: 'overlay' }, { dir: -Math.PI / 2 + 0.45, spread: 0.6 });
  fx.burst('confetti', { x: w * 0.88, y: h * 0.95, space: 'overlay' }, { dir: -Math.PI / 2 - 0.45, spread: 0.6 });
  fx.after(350, () => fx.burst('confetti', { x: w * 0.5, y: h * 0.9, space: 'overlay' }, { scale: 0.6 }));
  fx.flash({ color: '#fff2c0', alpha: 0.3, duration: 400 });
  if (opts.text) fx.text(w / 2, h * 0.38, opts.text, { size: 40, color: '#ffe27a', rise: 18, life: 1.8, pop: true, space: 'overlay' });
}

/** Level up at a point (or screen centre). */
export function levelUp(fx, pos, opts = {}) {
  const p = (pos && fx.at(pos, opts)) || { x: fx.width / 2, y: fx.height / 2 };
  fx.shockwave(p, { radius: 90, color: '#ffe27a' });
  fx.burst('sparkle', p, { scale: 1.6 });
  fx.burst('energy', p, { scale: 0.8, colors: ['#fff6c8', '#ffd35a'] });
  fx.text(p.x, p.y - 30, opts.text || 'LEVEL UP', { size: 26, color: '#ffe27a', rise: 50, life: 1.3, space: 'overlay' });
}

/** Item drop: a short light column and sparkles in the rarity colour (common | rare | epic | legendary). */
export function itemDrop(fx, pos, opts = {}) {
  const p = fx.at(pos, opts); if (!p) return;
  const c = RARITY[opts.rarity] || opts.color || RARITY.common;
  fx.burst('sparkle', p, { colors: [c, '#ffffff'], scale: 1.2 });
  fx.burst('energy', p, { colors: [c], scale: 0.6, dir: -Math.PI / 2, spread: 0.25, speed: 1.4 });
  if (opts.rarity === 'epic' || opts.rarity === 'legendary') fx.shockwave(p, { radius: 60, color: c });
}

/** Reward popup: big floating text (e.g. "+50 PP") with a coin burst. Pure decoration — the amount must come from the server/game. */
export function reward(fx, text, opts = {}) {
  const p = (opts.pos && fx.at(opts.pos, opts)) || { x: fx.width / 2, y: fx.height * 0.45 };
  fx.burst('coin', p, { scale: opts.coins ?? 1 });
  fx.text(p.x, p.y - 20, text, { size: opts.size ?? 30, color: opts.color || '#ffe27a', rise: 40, life: 1.6, pop: true, space: 'overlay' });
}
