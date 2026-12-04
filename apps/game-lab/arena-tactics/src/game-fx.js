// ARENA TACTICS visual effects. The rules resolve every command at once; this compares unit HP before and after and
// draws hits, kills and heals on the DOM grid cells. It never writes to S — the proof, score and grade are untouched.
// The enemy phase already shows its own damage pop (.dmg.pop) and hurt animation, so there it adds only particles.
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';

function createGameFxRaw() {
  const fx = createFx({ game: 'arena-tactics' });
  let hp = null;
  const cellEl = (u) => document.querySelector(`.cell[data-x="${u.x}"][data-y="${u.y}"]`);
  return {
    fx,
    before(S) { hp = S.units.map((u) => ({ hp: u.hp, x: u.x, y: u.y })); },
    /** After the grid was re-rendered. numbers:false when the game already shows its own pop. */
    after(S, { numbers = true } = {}) {
      fx.shakeTargets(document.querySelector('.board'));
      if (!hp) return; const was = hp; hp = null;
      S.units.forEach((u, i) => {
        const p = was[i]; if (!p || u.hp === p.hp) return;
        const el = cellEl(u.hp > 0 ? u : p); if (!el) return;
        if (u.hp < p.hp) {
          const n = p.hp - u.hp;
          if (u.hp <= 0) { fx.death(el, { type: 'enemy', color: u.side === 'p' ? '#5ad1ff' : '#ff6a5a' }); if (numbers) fx.damageNumber(el, n); }
          else fx.hit(el, { type: n >= 6 ? 'heavy' : 'normal', damage: numbers ? n : undefined, flash: false });
        } else { fx.healing(el); if (numbers) fx.damageNumber(el, u.hp - p.hp, { heal: true }); }
      });
    },
    result(won) { if (won) fx.victory(); else fx.vignettePulse({ level: 0.7, duration: 900, color: '#500010' }); },
    clear() { fx.clear(); hp = null; },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'arena-tactics');
