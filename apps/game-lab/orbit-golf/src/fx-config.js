// FX settings and presets (shared by every lab game). Nothing here touches game rules: quality only decides how much is
// drawn. Settings: localStorage "<slug>.fx" · URL ?fx=off|low|medium|high · prefers-reduced-motion (no shake, soft flashes).
export const QUALITY = {
  off:    { particles: 0,   numbers: 0,  shake: 0,   flash: 0,   dprCap: 1,   glow: false, hitstop: false },
  low:    { particles: 120, numbers: 12, shake: 0.5, flash: 0.5, dprCap: 1,   glow: false, hitstop: true },
  medium: { particles: 320, numbers: 24, shake: 0.8, flash: 0.8, dprCap: 1.5, glow: true,  hitstop: true },
  high:   { particles: 640, numbers: 40, shake: 1,   flash: 1,   dprCap: 2,   glow: true,  hitstop: true },
};
export const QUALITY_ORDER = ['off', 'low', 'medium', 'high'];

const reducedMotion = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const coarse = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };

/** Player settings: { quality, shake (0..1 slider), flashes (0..1), auto (drop quality when frames run slow) }. */
export function loadSettings(slug) {
  let s = {}; try { s = JSON.parse(localStorage.getItem(`${slug}.fx`)) || {}; } catch { /* private mode */ }
  const q = new URLSearchParams(globalThis.location?.search || '').get('fx');
  const rm = reducedMotion();
  return {
    quality: QUALITY[q] ? q : QUALITY[s.quality] ? s.quality : coarse() ? 'medium' : 'high',
    shake: typeof s.shake === 'number' ? s.shake : rm ? 0 : 1,
    flashes: typeof s.flashes === 'number' ? s.flashes : rm ? 0.3 : 1,
    auto: s.auto !== false,
  };
}
export function saveSettings(slug, s) { try { localStorage.setItem(`${slug}.fx`, JSON.stringify(s)); } catch { /* private mode */ } }

// Particle presets. colors: picked per particle · count: base amount (scaled by quality) · speed [min,max] px/s ·
// life [min,max] s · size [start,end] px · gravity px/s² · drag (velocity kept per second) · blend 'lighter' glows ·
// spread: radians around `angle` (default all round) · rise: extra upward speed.
export const PRESETS = {
  fire:      { colors: ['#ffd35a', '#ff8a2b', '#ff4a1c'], count: 26, speed: [40, 140],  life: [0.35, 0.8], size: [14, 2],  gravity: -160, drag: 0.25, blend: 'lighter' },
  ice:       { colors: ['#e6fbff', '#9fe3ff', '#5ab8ff'], count: 22, speed: [60, 180],  life: [0.4, 0.8],  size: [8, 2],   gravity: 120,  drag: 0.3,  blend: 'lighter', shard: true },
  smoke:     { colors: ['#6b6f78', '#8a8f99', '#4b4f57'], count: 14, speed: [15, 60],   life: [0.8, 1.6],  size: [16, 40], gravity: -40,  drag: 0.4,  blend: 'source-over', alpha: 0.45 },
  spark:     { colors: ['#ffffff', '#ffe27a', '#ffb347'], count: 18, speed: [160, 420], life: [0.15, 0.4], size: [5, 1],   gravity: 380,  drag: 0.15, blend: 'lighter', streak: true },
  explosion: { colors: ['#fff3b0', '#ffb347', '#ff5a2a', '#8a2a10'], count: 46, speed: [80, 360], life: [0.3, 0.9], size: [18, 3], gravity: 60, drag: 0.2, blend: 'lighter' },
  energy:    { colors: ['#b58cff', '#7a5cff', '#e0d4ff'], count: 24, speed: [40, 160],  life: [0.4, 0.9],  size: [9, 1],   gravity: -60,  drag: 0.35, blend: 'lighter' },
  heal:      { colors: ['#7dff9a', '#c8ffd2', '#3ad16b'], count: 18, speed: [20, 70],   life: [0.6, 1.1],  size: [8, 2],   gravity: -110, drag: 0.5,  blend: 'lighter', plus: true },
  poison:    { colors: ['#8fff5a', '#5ac83a', '#b05aff'], count: 18, speed: [15, 70],   life: [0.6, 1.2],  size: [10, 4],  gravity: -50,  drag: 0.5,  blend: 'source-over', alpha: 0.7 },
  lightning: { colors: ['#ffffff', '#bfe6ff', '#7ab8ff'], count: 10, speed: [80, 240],  life: [0.12, 0.3], size: [6, 1],   gravity: 0,    drag: 0.1,  blend: 'lighter', bolt: true },
  dust:      { colors: ['#c8b08a', '#a8906a', '#e0cca8'], count: 12, speed: [20, 90],   life: [0.4, 0.9],  size: [6, 12],  gravity: 60,   drag: 0.3,  blend: 'source-over', alpha: 0.6, spread: Math.PI, angle: -Math.PI / 2 },
  confetti:  { colors: ['#ff5a7a', '#ffd35a', '#5ad1ff', '#7dff9a', '#b58cff'], count: 60, speed: [220, 520], life: [1.2, 2.2], size: [7, 7], gravity: 420, drag: 0.55, blend: 'source-over', spread: 0.9, angle: -Math.PI / 2, square: true },
  coin:      { colors: ['#ffd35a', '#ffe9a0', '#d9a520'], count: 12, speed: [120, 260], life: [0.5, 0.9],  size: [7, 3],   gravity: 520,  drag: 0.2,  blend: 'lighter', spread: 1.2, angle: -Math.PI / 2 },
};
/** Combat feel per hit weight (Xyloforge game-detail-bar reference: shake / hit-stop grow with weight). */
export const HIT = {
  light:    { sparks: 0.6, shake: 0.18, stop: 30,  ring: 26 },
  normal:   { sparks: 1,   shake: 0.3,  stop: 45,  ring: 34 },
  heavy:    { sparks: 1.5, shake: 0.5,  stop: 75,  ring: 48 },
  critical: { sparks: 2,   shake: 0.6,  stop: 95,  ring: 60, flash: 0.18 },
};
