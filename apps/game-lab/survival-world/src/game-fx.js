// SURVIVAL WORLD visual effects (Three.js game, effects on the shared 2D overlay). World points are projected with the
// game's own camera. Called only after the rules returned a result (gather / attack / craft / place) or after a step;
// it never writes to G, so survival rules, the score and the portal result are exactly as without it.
// Shared engine: ./fx/ (generated copy — edit tools/game-lab/templates/common/src/fx, run node tools/game-lab/sync-fx.mjs).
import * as THREE from 'three';
import { createFx, safeFx } from './fx/fx.js';

const CHIPS = { tree: ['#8a5a32', '#c49a6c'], rock: ['#bdb8ae', '#ffffff'], bush: ['#5fae4a', '#d84a6a'] };

function createGameFxRaw({ camera, canvas }) {
  const v = new THREE.Vector3();
  const toScreen = (p) => {
    v.set(p.x, p.y ?? 0, p.z).project(camera);
    if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.3 || Math.abs(v.y) > 1.3) return null;   // behind the camera / far off screen
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  };
  const fx = createFx({ game: 'survival-world', shake: canvas, toScreen });
  let hp = null;
  return {
    fx,
    gather(node, r, groundY) {
      const p = { x: node.x, y: groundY + (node.kind === 'tree' ? 1.2 : 0.5), z: node.z };
      fx.burst(node.kind === 'rock' ? 'spark' : 'dust', p, { scale: 0.6, colors: CHIPS[node.kind] });
      if (r.drop) fx.burst('sparkle', p, { scale: 0.8 });
    },
    attack(wolf, hpBefore, killed, groundY) {
      const p = { x: wolf.x, y: groundY + 0.7, z: wolf.z };
      fx.hit(p, { type: killed ? 'heavy' : 'normal', damage: Math.max(0, hpBefore - Math.max(0, wolf.hp)) });
      if (killed) fx.death(p, { type: 'enemy', color: '#6a6a74' });
    },
    placed(t, groundY) { fx.dust({ x: t.x, y: groundY + 0.2, z: t.z }, { scale: 1 }); },
    crafted() { fx.levelUp(null, { text: '✦' }); },
    /** Once per frame after step(). */
    frame(G) {
      const now = G.player.hp;
      if (hp != null && now < hp - 0.5) { fx.vignettePulse({ level: Math.min(0.7, 0.25 + (hp - now) / 40), duration: 380, color: '#7a0010' }); fx.shake({ intensity: 0.3, duration: 160 }); }
      hp = now;
    },
    died() { hp = null; fx.vignettePulse({ level: 0.9, duration: 1200, color: '#400008' }); },
    clear() { fx.clear(); hp = null; },
  };
}
// Every effect method is wrapped: an error in an effect is logged and ignored, so the game's own code after it
// (finishing a run, sending the proof, saving) always runs.
export const createGameFx = (...a) => safeFx(createGameFxRaw(...a), 'survival-world');
