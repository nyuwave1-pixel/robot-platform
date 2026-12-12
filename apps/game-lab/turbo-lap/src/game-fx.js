// TURBO LAP visual effects: drift sparks, boost kick, lap and finish callouts. Reads the race state once per drawn frame
// and never writes to it — physics, inputs, the replay proof and the result are exactly as without it. No hit stop or
// slow motion here (the race runs on fixed ticks and must stay real-time for the player).
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import { createFx, safeFx } from './fx/fx.js';
import { driftTier } from './logic.js';

function createGameFxRaw({ canvas, scale }) {
  let race = null, cam = null;
  // world metres → viewport px, the same chase-camera transform draw() uses
  const toScreen = (p) => {
    if (!cam) return null;
    const dx = (p.x - cam.x) * scale, dy = (p.y - cam.y) * scale, r = -cam.heading - Math.PI / 2, c = Math.cos(r), s = Math.sin(r);
    return { x: dx * c - dy * s + innerWidth / 2, y: dx * s + dy * c + innerHeight * 0.68 };
  };
  const fx = createFx({ game: 'turbo-lap', shake: canvas, toScreen, timeFx: false });
  let tier = 0, boost = 0, lap = 0, go = false, done = false, sparkAcc = 0;
  const rear = (c) => ({ x: c.x - Math.cos(c.heading) * 1.8, y: c.y - Math.sin(c.heading) * 1.8 });
  return {
    fx,
    frame(r, result, dt, countdownLeft) {
      if (r !== race) { race = r; fx.clear(); tier = 0; boost = 0; lap = 0; go = false; done = false; }
      const p = r.player; cam = { x: p.x, y: p.y, heading: p.heading };
      if (fx.tier === 'off') return;
      if (!go && countdownLeft === 0) { go = true; fx.text(innerWidth / 2, innerHeight * 0.4, 'GO!', { size: 54, color: '#7dff9a', rise: 20, life: 0.8 }); }
      const t = p.drifting ? driftTier(p.driftT) : 0;
      if (p.drifting) {
        sparkAcc += dt;
        if (sparkAcc > 0.06) { sparkAcc = 0; fx.burst(t === 2 ? 'spark' : 'dust', rear(p), { scale: t ? 0.35 : 0.25, colors: t === 2 ? ['#5ad1ff', '#ffffff'] : t === 1 ? ['#ffb347', '#ffe08a'] : undefined }); }
      }
      if (t > tier) fx.burst('spark', rear(p), { scale: 0.8, colors: t === 2 ? ['#5ad1ff', '#ffffff'] : ['#ffb347', '#ffffff'] });
      tier = t;
      if (p.boostT > 0 && boost <= 0) { fx.burst('energy', rear(p), { scale: 0.6, colors: p.boostV > 10 ? ['#5ad1ff', '#ffffff'] : ['#ffb347', '#ffffff'] }); fx.shake({ intensity: 0.25, duration: 160 }); }
      boost = p.boostT;
      if (p.lap > lap && !p.finished) fx.text(innerWidth / 2, innerHeight * 0.3, `LAP ${p.lap + 1}`, { size: 30, color: '#ffffff', rise: 25, life: 1 });
      lap = p.lap;
      if (result && !done) { done = true; if (result.pos <= 3) fx.victory({ text: `P${result.pos}` }); }
    },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'turbo-lap');
