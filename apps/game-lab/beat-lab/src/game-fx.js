// BEAT LAB visual effects. Rhythm timing IS the gameplay, so hit stop / slow motion are disabled (timeFx:false) and nothing
// shakes the lanes. Effects read session.last / counts after the rules judged a press; they never touch the judgement,
// the audio clock, score or the BIT PARK proof.
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';

const TINT = { PERFECT: '#7dff9a', GREAT: '#5ad1ff', GOOD: '#ffd35a', HOLD: '#c8a2ff' };

function createGameFxRaw() {
  const fx = createFx({ game: 'beat-lab', timeFx: false });
  let seen = null, session = null, combo = 0, ended = false;
  return {
    fx,
    /** Call once per drawn frame after session.update(). x0 / laneW / hitY are the lane layout in viewport px. */
    frame(s, x0, laneW, hitY) {
      if (s !== session) { session = s; seen = s && s.last; combo = 0; ended = false; fx.clear(); }
      if (!s) return;
      const L = s.last;
      if (L && L !== seen) {
        seen = L;
        const p = { x: x0 + (L.lane + 0.5) * laneW, y: hitY, space: 'client' };
        if (L.grade === 'MISS' || L.grade === 'BREAK') fx.vignettePulse({ level: 0.25, duration: 260, color: '#5a0010' });
        else {
          fx.burst(L.grade === 'PERFECT' ? 'spark' : 'impact', p, { scale: L.grade === 'PERFECT' ? 0.8 : 0.5, color: TINT[L.grade], dir: -Math.PI / 2, spread: 2.2 });
          if (L.grade === 'PERFECT') fx.shockwave(p, { radius: laneW * 0.6, color: TINT.PERFECT, duration: 220 });
        }
      }
      if (s.combo && s.combo !== combo && s.combo % 50 === 0) fx.text(innerWidth / 2, hitY - 210, `${s.combo} COMBO`, { size: 26, color: '#ffe27a', rise: 30, life: 0.9 });
      combo = s.combo;
      if (s.done && !ended) { ended = true; if (s.rank === 'S' || s.rank === 'A') fx.victory(); }
    },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'beat-lab');
