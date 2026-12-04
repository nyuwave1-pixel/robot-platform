// GEARHOP visual effects: dust on jumps and landings, sparks off walls, a burst of bolts when the robot breaks, a gold
// spin for every cog, a stomp pop, the checkpoint lamp lighting up and confetti at the exit door.
// It only READS the events the rules produced this tick (S.events) and the camera; it never writes to the run, so the
// inputs, the replay proof and the result are exactly the same with effects on, off or broken. No hit stop or slow motion:
// the run is real-time and the server checks its clock.
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';

function createGameFxRaw({ canvas, toScreen }) {
  const fx = createFx({ game: 'gearhop', shake: canvas, toScreen, timeFx: false });
  const at = (e) => ({ x: e.x, y: e.y });
  return {
    fx,
    /** One rules tick's events (world sub-pixel coordinates). */
    events(list, { trail = false } = {}) {
      if (fx.tier === 'off') return;
      for (const e of list) {
        switch (e.t) {
          case 'jump': fx.burst('dust', at(e), { scale: 0.22, dir: -Math.PI / 2, spread: 1.2 }); break;
          case 'walljump': fx.burst('spark', at(e), { scale: 0.35, colors: ['#ffe08a', '#ffffff'] }); break;
          case 'land': fx.burst('dust', at(e), { scale: e.hard ? 0.5 : 0.25 }); if (e.hard) fx.shake({ intensity: 0.12, duration: 90 }); break;
          case 'die': fx.death(at(e), { color: '#9fd8ff', scale: 0.8 }); fx.burst('spark', at(e), { scale: 0.5, colors: ['#c9d4de', '#ffd35a'] }); break;
          case 'respawn': fx.burst(trail ? 'energy' : 'sparkle', at(e), { scale: 0.45, colors: trail ? ['#ff4dff', '#5ad1ff'] : undefined }); break;
          case 'stomp': fx.burst('impact', at(e), { scale: 0.5 }); fx.shake({ intensity: 0.15, duration: 100 }); break;
          case 'spring': fx.burst('energy', at(e), { scale: 0.4, dir: -Math.PI / 2, spread: 0.5, colors: ['#7dff9a', '#ffffff'] }); break;
          case 'cog': {
            fx.burst('coin', at(e), { scale: 0.5 }); fx.burst('sparkle', at(e), { scale: 0.5 });
            const p = toScreen(at(e)); if (p) fx.text(p.x, p.y - 18, `${e.n}/3`, { size: 18, color: '#ffd35a', rise: 30, life: 0.8 });
            break;
          }
          case 'checkpoint': fx.shockwave(at(e), { radius: 50, color: '#7dff9a', duration: 380 }); fx.burst('sparkle', at(e), { scale: 0.6, colors: ['#7dff9a', '#ffffff'] }); break;
          case 'crumble': fx.burst('dust', at(e), { scale: 0.35, colors: ['#8a6a4a', '#5a4632'] }); break;
          case 'win': fx.shockwave(at(e), { radius: 110, color: '#ffe27a' }); break;
        }
      }
    },
    victory(text) { fx.victory({ text }); },
    clear() { fx.clear(); },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'gearhop');
