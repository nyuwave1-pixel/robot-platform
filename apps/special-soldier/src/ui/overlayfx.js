// BIT PARK FX overlay (src/vendor/bitpark-fx.js — copied from the portal's public/sdk/bitpark-fx.js 1.0.0, portal docs/VFX_GAME_GUIDE.md).
// Presentation only: hit sparks, headshot crits and explosions drawn on a 2D canvas over the 3D view. Nothing here reads or
// writes scores, rewards, proofs or server state. The player's portal settings (effects off, shake off, quality, reduced motion)
// arrive through fx.connect(portal) and also switch off the game's own camera shake.
import { fx } from '../vendor/bitpark-fx.js';
import { G } from '../core/ctx.js';

// portal src/fx/presets.js GAME_PRESETS['special-soldier'] = shooting genre + these colours (explosion already matches the default)
const PRESET = {
  hit: { kind: 'hit', count: 10, colors: ['#ffe08a', '#ffffff'], speed: 260, size: 3, ttl: 0.35, shake: 0 },
  'hit.crit': { kind: 'hit', count: 18, color: '#ffd166', speed: 420, size: 4, ttl: 0.45, shake: 0, flash: 0.15 },
  explosion: { kind: 'explosion', count: 60, colors: ['#ffb347', '#ff6b35', '#ffe08a', '#ffffff'], speed: 520, size: 6, ttl: 0.9, ring: true, shake: 0, flash: 0.35, smoke: true },
};   // shake 0: the 3D camera already shakes (player.js) — two shakes would double it

let ready = false;
export function initOverlayFx(portal) {
  if (ready || typeof window === 'undefined') return;
  ready = true;
  fx.importPresets(PRESET);
  fx.connect(portal);   // portal settings: no-op outside BIT PARK
  const c = document.querySelector('canvas'); if (c) c.addEventListener('webglcontextlost', () => fx.clear());
}

/** The game's own camera shake follows the portal setting (VFX guide §1: "shake false → camera shake off too"). */
export function shakeAllowed() { const p = fx.getPrefs(); return p.enabled !== false && p.shake !== false; }

const _v = { x: 0, y: 0, z: 0 };
/** World point → CSS pixels, or null when behind the camera / off screen. */
function toScreen(x, y, z) {
  const cam = G.camera; if (!cam) return null;
  const v = cam.position.clone().set(x, y, z).project(cam);   // THREE.Vector3 from the camera's own class
  if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) return null;
  _v.x = (v.x * 0.5 + 0.5) * innerWidth; _v.y = (-v.y * 0.5 + 0.5) * innerHeight; return _v;
}

/** Player hit an enemy (enemies.js after the hit marker): sparks at the body, gold crit on a headshot. */
export function fxHit(x, y, z, head) {
  if (!ready || G.state !== 'playing') return;
  const s = toScreen(x, y, z); if (!s) return;
  fx.play(head ? 'hit.crit' : 'hit', { x: s.x, y: s.y });
}

/** An explosion went off (fx.js explode): the overlay burst, only when it is on screen and near enough to read. */
export function fxExplosion(x, y, z) {
  if (!ready || G.state !== 'playing' || !G.camera) return;
  const cp = G.camera.position; if (Math.hypot(cp.x - x, cp.y - y, cp.z - z) > 140) return;
  const s = toScreen(x, y, z); if (!s) return;
  fx.play('explosion', { x: s.x, y: s.y });
}

/** Mission change, restart, menu: nothing left on screen. */
export function fxClear() { if (ready) fx.clear(); }
export const fxStats = () => fx.stats();
