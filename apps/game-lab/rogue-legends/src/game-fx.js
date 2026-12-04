// ROGUE LEGENDS visual effects. The game already shows its own damage floats (.float dmg/blk/burn/rot) and a CSS hit
// wobble, so this adds no numbers — only particles under them, kill bursts, a boss-defeat chain and a red edge when the
// hero takes a big hit. It reads S.combat.fx after the rules resolved an action and never writes to S (proof untouched).
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';
import { ENEMIES } from './logic.js';

function createGameFxRaw() {
  const fx = createFx({ game: 'rogue-legends' });
  const spots = new Map(), alive = new Set();
  let combat = null, hp = 0;
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.45, space: 'client' }; };
  return {
    fx,
    /** Before apply(): remember the fight and where every unit is (the last kill re-renders the board away). */
    before(S) {
      spots.clear(); alive.clear(); combat = S.combat; hp = S.combat ? S.combat.P.hp : S.hp;
      for (const el of document.querySelectorAll('.unit[id^="u-"]')) { spots.set(el.id.slice(2), center(el)); if (!el.classList.contains('dead')) alive.add(el.id.slice(2)); }
    },
    /** After render() + the game's own showFx. */
    after(S) {
      const c = S.combat || combat; combat = null; if (!c) return;
      fx.shakeTargets(document.querySelector('.combat .field'));   // the hand / dock stays still
      const at = (who) => { const el = document.getElementById('u-' + who); return el && el.isConnected && el.getBoundingClientRect().width ? center(el) : spots.get(String(who)); };
      for (const f of c.fx) {
        const p = at(f.who); if (!p) continue;
        if (f.burn) fx.burst('fire', p, { scale: 0.7 });
        else if (f.rot) fx.burst('poison', p, { scale: 0.7 });
        else if (f.n) fx.impact(p, { scale: f.n >= 12 ? 1 : 0.6 });
        else if (f.blocked) fx.burst('spark', p, { scale: 0.4, colors: ['#bcd3ff', '#ffffff'] });
        if (f.echo) fx.burst('energy', p, { scale: 0.6 });
      }
      for (const e of c.enemies) if (e.hp <= 0 && alive.has(String(e.id))) {
        const p = at(e.id); if (!p) continue;
        if (ENEMIES[e.kind]?.boss) fx.bossDefeat(p, { radius: 70 });
        else fx.death(p, { type: 'enemy', scale: ENEMIES[e.kind]?.elite ? 1.4 : 1 });
      }
      const now = S.combat ? S.combat.P.hp : S.hp, lost = hp - now;
      if (lost > 0) { fx.vignettePulse({ level: Math.min(0.7, 0.2 + lost / 30), duration: 420, color: '#7a0010' }); if (lost >= 10) fx.shake({ intensity: 0.45, duration: 200 }); }
    },
    result(won) { if (won) fx.victory(); },   // the result screen already shows the outcome: confetti only, no text over its buttons
    clear() { fx.clear(); combat = null; },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'rogue-legends');
