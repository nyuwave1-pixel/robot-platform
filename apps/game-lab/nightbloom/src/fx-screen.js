// Screen effects: trauma shake on the game layer only (the HUD and overlay stay still), flashes (at most 3 a second),
// vignette, shockwave rings and transitions — plus the FX clock. Hit-stop and slow motion change ONLY this clock, which
// drives effect animation (and any purely visual animation a game chooses to tie to it). Game rules, judgement, scores
// and the portals' server time never read it.
import { createPool } from './fx-pool.js';
import { rand } from './fx-particles.js';

export function createScreen() {
  const rings = createPool(() => ({ x: 0, y: 0, t: 0, life: 0.4, r0: 0, r1: 60, w: 4, color: '#fff' }), 24);
  let trauma = 0, shakeScale = 1, flashScale = 1, target = null;
  let flashA = 0, flashColor = '#fff', flashDecay = 6, flashTimes = [];
  let vig = 0, vigColor = '#000', vigDecay = 2, vigCanvas = null, vigKey = '';
  let stopUntil = 0, slowScale = 1, slowUntil = 0;
  let trans = null;   // { t, ms, color, phase: 'in'|'out', resolve, mid }
  const now = () => performance.now();
  return {
    rings,
    configure({ shake, flashes }) { shakeScale = shake; flashScale = flashes; },
    setTarget(el) { if (target && target !== el) target.style.transform = ''; target = el; },
    /** Trauma shake: amount 0..1, the biggest event wins (max, not sum); offset grows with trauma². */
    shake(amount = 0.3) { trauma = Math.min(1, Math.max(trauma, amount * shakeScale)); },
    flash(color = '#fff', alpha = 0.35, ms = 160) {
      const t = now(); flashTimes = flashTimes.filter((x) => t - x < 1000);
      if (flashTimes.length >= 3 || flashScale <= 0) return false;   // never more than 3 full-screen flashes a second
      flashTimes.push(t); flashColor = color; flashA = Math.max(flashA, alpha * flashScale); flashDecay = 1000 / ms; return true;
    },
    vignette(color = '#a00', strength = 0.5, ms = 600) { vigColor = color; vig = Math.max(vig, strength * Math.max(0.3, flashScale)); vigDecay = 1000 / ms; vigKey = ''; },
    shockwave(x, y, { radius = 80, ms = 420, color = '#ffffff', width = 4 } = {}) {
      const r = rings.acquire(); if (!r) return; r.x = x; r.y = y; r.t = 0; r.life = ms / 1000; r.r0 = radius * 0.15; r.r1 = radius; r.w = width; r.color = color;
    },
    /** Freeze FX time for ms (render-only hit-stop). */
    hitStop(ms = 60) { stopUntil = Math.max(stopUntil, now() + ms); },
    /** Slow FX time to `scale` for ms (render-only slow motion). */
    slowMo(scale = 0.4, ms = 600) { slowScale = Math.min(slowScale, scale); slowUntil = Math.max(slowUntil, now() + ms); },
    /** FX time scale for this frame: 0 during hit-stop, `slowScale` during slow motion, else 1. */
    timeScale() { const t = now(); if (t < stopUntil) return 0; if (t < slowUntil) return slowScale; slowScale = 1; return 1; },
    /** Cover the screen, run mid() at full cover, then uncover. Resolves when done. */
    transition({ color = '#000', ms = 500, mid } = {}) { return new Promise((resolve) => { if (trans) trans.resolve(); trans = { t: 0, ms, color, phase: 'in', resolve, mid }; }); },
    get busy() { return trauma > 0.001 || flashA > 0.005 || vig > 0.005 || rings.live.length > 0 || !!trans || now() < stopUntil || now() < slowUntil; },
    /** Advance with REAL time (screen effects keep moving during hit-stop, like UI). */
    update(dtReal) {
      trauma = Math.max(0, trauma - dtReal * 1.6);
      if (target) {
        if (trauma > 0.001) { const m = 14 * trauma * trauma; target.style.transform = `translate(${((rand() * 2 - 1) * m).toFixed(1)}px, ${((rand() * 2 - 1) * m).toFixed(1)}px)`; }
        else if (target.style.transform) target.style.transform = '';
      }
      flashA = Math.max(0, flashA - dtReal * flashDecay * flashA - dtReal * 0.2);
      vig = Math.max(0, vig - dtReal * vigDecay * 0.5);
      for (const r of rings.live) r.t += dtReal; rings.sweep((r) => r.t >= r.life);
      if (trans) {
        trans.t += dtReal * 1000;
        if (trans.phase === 'in' && trans.t >= trans.ms / 2) { trans.phase = 'out'; try { trans.mid?.(); } catch { /* the game's own callback */ } }
        if (trans.t >= trans.ms) { const r = trans.resolve; trans = null; r(); }
      }
    },
    draw(ctx, w, h) {
      for (const r of rings.live) {
        const k = r.t / r.life; ctx.globalAlpha = 1 - k; ctx.strokeStyle = r.color; ctx.lineWidth = r.w * (1 - k) + 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - (1 - k) * (1 - k)), 0, Math.PI * 2); ctx.stroke();
      }
      if (vig > 0.005) {
        const key = `${w}x${h}${vigColor}`;
        if (key !== vigKey || !vigCanvas) {   // pre-render the vignette once per size/colour, then stamp it
          vigCanvas = vigCanvas || document.createElement('canvas'); vigCanvas.width = Math.max(1, w >> 2); vigCanvas.height = Math.max(1, h >> 2);
          const g = vigCanvas.getContext('2d'), cw = vigCanvas.width, ch = vigCanvas.height, rg = g.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.3, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
          rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, vigColor); g.clearRect(0, 0, cw, ch); g.fillStyle = rg; g.fillRect(0, 0, cw, ch); vigKey = key;
        }
        ctx.globalAlpha = Math.min(1, vig); ctx.drawImage(vigCanvas, 0, 0, w, h);
      }
      if (flashA > 0.005) { ctx.globalAlpha = flashA; ctx.fillStyle = flashColor; ctx.fillRect(0, 0, w, h); }
      if (trans) { const k = trans.phase === 'in' ? trans.t / (trans.ms / 2) : 1 - (trans.t - trans.ms / 2) / (trans.ms / 2); ctx.globalAlpha = Math.max(0, Math.min(1, k)); ctx.fillStyle = trans.color; ctx.fillRect(0, 0, w, h); }
      ctx.globalAlpha = 1;
    },
    clear() { trauma = 0; flashA = 0; vig = 0; rings.clear(); if (target) target.style.transform = ''; if (trans) { const r = trans.resolve; trans = null; r(); } stopUntil = 0; slowUntil = 0; slowScale = 1; },
  };
}
