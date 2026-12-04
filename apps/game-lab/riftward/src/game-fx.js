// RIFTWARD visual effects — reads the rules' state before and after each tick and draws what changed.
// It never writes to the game state: rules, gold, score, grade and the BIT PARK proof are exactly as without it.
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';
import { FOES, posAt } from './logic.js';

function createGameFxRaw() {
  let board = null;
  const fx = createFx({
    game: 'riftward',
    // board cells → viewport px (positions in the rules are in cell units)
    toScreen: (p) => { if (!board || !board.isConnected) return null; const r = board.getBoundingClientRect(), c = +board.dataset.cell; return { x: r.left + p.x * c, y: r.top + p.y * c }; },
  });
  const prev = new Map();

  return {
    fx,
    /** New board canvas (each map start). */
    attach(canvas) { fx.clear(); board = canvas; fx.shakeTargets(canvas); prev.clear(); },
    detach() { fx.clear(); board = null; fx.shakeTargets([]); prev.clear(); },
    /** Call right before tick(S). */
    before(S) { prev.clear(); for (const f of S.foes) prev.set(f.id, { hp: f.hp, d: f.d, kind: f.kind }); },
    /** Call right after tick(S) with the event index from before it. */
    after(S, from) {
      if (fx.tier === 'off') return;
      const now = new Map(); for (const f of S.foes) now.set(f.id, f);
      const leaked = new Set();
      for (let i = from; i < S.events.length; i++) {
        const e = S.events[i];
        if (e.leak) leaked.add(e.leak);
        else if (e.shot) {
          const at = { x: e.at[0], y: e.at[1] };
          if (e.kind === 'cannon') fx.explosion(at, { scale: 0.3, size: 0.5 });
          else if (e.kind === 'frost') fx.burst('ice', at, { scale: 0.35 });
          else fx.burst('spark', at, { scale: 0.3 });
        }
      }
      for (const [id, p] of prev) {
        const f = now.get(id), pos = posAt(S.P, p.d);
        if (leaked.has(id)) { fx.vignettePulse({ level: 0.55, duration: 450, color: '#a00010' }); fx.shake({ intensity: FOES[p.kind].leak >= 5 ? 0.7 : 0.3, duration: 220 }); continue; }
        if (!f) fx.death(pos, { type: p.kind === 'boss' ? 'boss' : 'enemy', scale: p.kind === 'brute' ? 1.3 : 0.8 });
        else if (f.hp < p.hp) fx.damageNumber({ x: pos.x, y: pos.y - 0.3 }, p.hp - f.hp, { size: 13, rise: 30, life: 0.6 });
      }
    },
    waveClear(label) { fx.reward(label, { pos: board || undefined, coins: 0.6, size: 24 }); },
    result(won) { if (won) fx.victory(); else { fx.vignettePulse({ level: 0.8, duration: 900, color: '#600010' }); fx.shake({ intensity: 0.6, duration: 400 }); } },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'riftward');
