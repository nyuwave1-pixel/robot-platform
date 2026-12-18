// HEARTHVALE visual effects — a calm farm, so no shake, no hit stop: soft bursts on the plot you worked, coins when you
// sell, hearts when a villager warms to you, and a fade between days. Reads S before/after each action; never writes it.
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';

const HEART = { count: 8, speed: [40, 110], life: [700, 1100], size: [4, 6], shape: 'glyph', glyph: '♥', colors: ['#ff7aa8', '#ffb3cb'], gravity: -60, drag: 1.2, dir: -Math.PI / 2, spread: 1.6, blend: 'normal' };
const WATER = { count: 12, speed: [50, 140], life: [300, 600], size: [1.5, 3], shape: 'dot', colors: ['#8fd3ff', '#cdeeff'], gravity: 420, drag: 0.6, dir: -Math.PI / 2, spread: 1.8, blend: 'normal' };

function createGameFxRaw() {
  const fx = createFx({ game: 'hearthvale', timeFx: false });
  let pre = null;
  const el = (sel) => document.querySelector(sel);
  return {
    fx,
    before(S, a) { pre = { a, coins: S.coins, hearts: a.v ? S.hearts[a.v] : 0, day: S.day }; },
    /** After render(). */
    after(S) {
      if (!pre) return; const { a, coins, hearts, day } = pre; pre = null;
      const plot = a.i != null ? el(`[data-plot="${a.i}"]`) : null;
      if (a.a === 'till' && plot) fx.dust(plot, { scale: 0.7 });
      else if (a.a === 'plant' && plot) fx.burst('sparkle', plot, { scale: 0.5, colors: ['#9be37a', '#e6ffd0'] });
      else if (a.a === 'water' && plot) fx.burst(WATER, plot);
      else if (a.a === 'harvest' && plot) { fx.burst('sparkle', plot, { scale: 1 }); fx.burst('dust', plot, { scale: 0.4, colors: ['#c9a36a'] }); }
      else if (a.a === 'sell') { const b = el(`[data-sell="${a.c}"]`); if (b && S.coins > coins) fx.reward(`+${S.coins - coins}G`, { pos: b, coins: 0.5, size: 20 }); }
      if (a.v && S.hearts[a.v] > hearts) { const b = el(`[data-talk="${a.v}"]`) || el('.villager'); if (b) fx.burst(HEART, b); }
      if (S.day !== day) { fx.transition({ type: 'fade', color: '#0b1020', duration: 520 }); fx.text(innerWidth / 2, innerHeight * 0.35, `☀ ${S.day}`, { size: 34, color: '#ffe8a8', rise: 15, life: 1.1 }); }
    },
    result(won) { if (won) fx.victory(); },
    clear() { fx.clear(); pre = null; },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'hearthvale');
