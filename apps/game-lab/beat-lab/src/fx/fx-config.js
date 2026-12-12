// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs
// BIT PARK game-lab shared FX — settings, quality tiers and effect presets.
// Pure data + small helpers (no DOM), so node tests can import it.
// Single source: tools/game-lab/templates/common/src/fx/  (copied into each game by tools/game-lab/sync-fx.mjs — edit here, not in a game).

export const FX_VERSION = '1.0.0';
export const QUALITY_ORDER = ['off', 'minimal', 'low', 'medium', 'high'];

// Budgets per tier. maxParticles is a hard cap (emits beyond it are dropped, counted in stats.dropped).
// scale multiplies particle counts of every preset; dpr caps the overlay canvas pixel ratio (fill-rate is the main mobile cost).
export const QUALITY = {
  off:    { maxParticles: 0,   scale: 0,    dpr: 1,   shake: 0,    flash: false, vignette: false, shockwave: false, glow: false, text: true },
  // minimal: for very weak devices - a few particles and text only, no shake, no full-screen flash, no overlays
  minimal: { maxParticles: 40, scale: 0.2,  dpr: 1,   shake: 0,    flash: false, vignette: false, shockwave: false, glow: false, text: true },
  low:    { maxParticles: 140, scale: 0.4,  dpr: 1,   shake: 0.6,  flash: true,  vignette: false, shockwave: false, glow: false, text: true },
  medium: { maxParticles: 380, scale: 0.7,  dpr: 1.5, shake: 0.85, flash: true,  vignette: true,  shockwave: true,  glow: true,  text: true },
  high:   { maxParticles: 800, scale: 1,    dpr: 2,   shake: 1,    flash: true,  vignette: true,  shockwave: true,  glow: true,  text: true },
};

// Auto-degrade: when the rendered frame time stays above `slowMs` for `slowFor` ms the tier steps down one level;
// when it stays under `fastMs` for `fastFor` ms it steps back up (never above the tier the player/game chose).
export const AUTO = { slowMs: 1000 / 42, slowFor: 1500, fastMs: 1000 / 56, fastFor: 6000 };

export const STORAGE_KEY = 'bitpark.fx';

/** Settings shared by every game on the same origin: { enabled, quality: 'auto'|'minimal'|'low'|'medium'|'high', shake: 0..1, flash: bool }. */
export function defaultSettings(env = {}) {
  const reduced = !!env.reducedMotion;
  const mobile = !!env.mobile;
  return { enabled: true, quality: 'auto', autoCeiling: mobile ? 'medium' : 'high', shake: reduced ? 0 : 1, flash: !reduced, reducedMotion: reduced };
}

export function normalizeSettings(s, env = {}) {
  const d = defaultSettings(env), o = { ...d, ...(s && typeof s === 'object' ? s : {}) };
  o.enabled = o.enabled !== false;
  if (!['auto', 'minimal', 'low', 'medium', 'high', 'off'].includes(o.quality)) o.quality = d.quality;
  if (o.quality === 'off') { o.quality = d.quality; o.enabled = false; }
  o.shake = Math.max(0, Math.min(1, Number(o.shake)));
  if (!Number.isFinite(o.shake)) o.shake = d.shake;
  o.flash = o.flash !== false;
  if (!QUALITY_ORDER.includes(o.autoCeiling) || o.autoCeiling === 'off') o.autoCeiling = d.autoCeiling;
  return o;
}

/** ?fx=off|minimal|low|medium|high|auto in the page URL overrides the stored setting (handy for testing a tier on a phone). */
export function settingsFromQuery(search, base) {
  const m = /[?&]fx=(off|minimal|low|medium|high|auto)\b/.exec(search || '');
  if (!m) return base;
  return m[1] === 'off' ? { ...base, enabled: false } : { ...base, enabled: true, quality: m[1] };
}

// ------------------------------------------------------------------ particle presets
// Every field is optional; see fx-particles.js `emit` for meaning. Colors are picked per particle.
// shape: dot | spark (streak along velocity) | square | ring | bolt | text | glyph
// blend: 'add' (light-like, additive) | 'normal'
export const PRESETS = {
  spark:     { count: 14, speed: [160, 420], life: [180, 420], size: [1.5, 3], shape: 'spark', colors: ['#fff6c8', '#ffd35a', '#ff9d2e'], drag: 4, gravity: 300, blend: 'add' },
  impact:    { count: 10, speed: [80, 260], life: [160, 320], size: [2, 4], shape: 'dot', colors: ['#ffffff', '#ffe9a8'], drag: 6, blend: 'add', shrink: true },
  fire:      { count: 18, speed: [30, 120], life: [380, 760], size: [4, 9], shape: 'dot', colors: ['#fff3b0', '#ffb43a', '#ff6a1f', '#c8321a'], drag: 2, gravity: -180, spread: 0.9, dir: -Math.PI / 2, blend: 'add', shrink: true },
  ice:       { count: 16, speed: [90, 260], life: [320, 650], size: [2, 4.5], shape: 'square', colors: ['#e8fbff', '#9fe6ff', '#5cc6ff'], drag: 3, gravity: 120, spin: 8, blend: 'add' },
  smoke:     { count: 10, speed: [20, 70], life: [700, 1300], size: [8, 16], grow: 2.2, shape: 'dot', colors: ['#6b6f78', '#8a8f99', '#4d5059'], drag: 1.5, gravity: -40, alpha: 0.45, blend: 'normal' },
  explosion: { count: 34, speed: [120, 480], life: [260, 620], size: [3, 7], shape: 'dot', colors: ['#fff6d0', '#ffcf4a', '#ff7a1f', '#d63a16'], drag: 4.5, gravity: 60, blend: 'add', shrink: true, then: [['smoke', 0.5], ['spark', 0.6]], ring: '#ffb65c' },
  energy:    { count: 20, speed: [60, 200], life: [300, 620], size: [2, 4], shape: 'spark', colors: ['#c9b6ff', '#8a7dff', '#5ad1ff'], drag: 3, gravity: 0, swirl: 6, blend: 'add' },
  healing:   { count: 14, speed: [20, 70], life: [600, 1000], size: [3, 6], shape: 'glyph', glyph: '+', colors: ['#9dffb5', '#4fe08a', '#d4ffe0'], drag: 1, gravity: -90, spread: 0.7, dir: -Math.PI / 2, blend: 'add' },
  poison:    { count: 14, speed: [20, 80], life: [600, 1100], size: [3, 7], grow: 1.6, shape: 'dot', colors: ['#a6ff5a', '#6fd23c', '#3f8f2a', '#9b5ad6'], drag: 1.5, gravity: -50, alpha: 0.7, blend: 'normal' },
  lightning: { count: 2, life: [140, 240], size: [2, 3], shape: 'bolt', colors: ['#ffffff', '#cfe9ff', '#8fd0ff'], blend: 'add', length: [60, 140], then: [['spark', 0.4]] },
  dust:      { count: 10, speed: [30, 110], life: [380, 760], size: [3, 7], grow: 1.8, shape: 'dot', colors: ['#cdb89a', '#a9947a', '#e4d6bf'], drag: 3.5, gravity: 40, spread: 1.2, dir: -Math.PI / 2, alpha: 0.6, blend: 'normal' },
  confetti:  { count: 60, speed: [240, 560], life: [1400, 2200], size: [3, 6], shape: 'square', colors: ['#ff5a7a', '#ffd35a', '#5ad1ff', '#8affb0', '#c9a0ff'], drag: 1.2, gravity: 420, spin: 10, spread: 0.55, dir: -Math.PI / 2, blend: 'normal' },
  coin:      { count: 12, speed: [140, 320], life: [600, 1000], size: [3.5, 5], shape: 'dot', colors: ['#ffe27a', '#ffc93a', '#fff2b8'], drag: 1.5, gravity: 620, spread: 0.6, dir: -Math.PI / 2, blend: 'add' },
  sparkle:   { count: 10, speed: [10, 60], life: [500, 900], size: [2, 3.5], shape: 'glyph', glyph: '✦', colors: ['#fff6c8', '#ffe27a', '#ffffff'], drag: 1, gravity: -30, blend: 'add' },
};

// Combat look per hit type (fx-combat.js). shake/freeze are in 0..1 and ms; preset names refer to PRESETS.
export const HITS = {
  normal:   { burst: 'impact', sparks: 'spark', sparkScale: 0.6, shake: 0.18, shakeMs: 120, freeze: 0, flash: 0, tint: '#ffffff' },
  heavy:    { burst: 'impact', sparks: 'spark', sparkScale: 1, shake: 0.35, shakeMs: 180, freeze: 50, flash: 0, tint: '#ffffff' },
  critical: { burst: 'impact', sparks: 'spark', sparkScale: 1.4, shake: 0.5, shakeMs: 220, freeze: 80, flash: 0.18, tint: '#ffe08a', label: 'CRITICAL' },
  block:    { burst: 'impact', sparks: 'spark', sparkScale: 0.4, shake: 0.1, shakeMs: 90, freeze: 0, flash: 0, tint: '#9fd3ff' },
  fire:     { burst: 'fire', sparks: 'spark', sparkScale: 0.5, shake: 0.2, shakeMs: 140, freeze: 0, flash: 0, tint: '#ffb43a' },
  ice:      { burst: 'ice', sparks: 'ice', sparkScale: 0.4, shake: 0.18, shakeMs: 120, freeze: 30, flash: 0, tint: '#9fe6ff' },
  poison:   { burst: 'poison', sparks: null, sparkScale: 0, shake: 0.1, shakeMs: 100, freeze: 0, flash: 0, tint: '#a6ff5a' },
  lightning:{ burst: 'lightning', sparks: 'spark', sparkScale: 0.5, shake: 0.3, shakeMs: 160, freeze: 40, flash: 0.12, tint: '#cfe9ff' },
};

export const RARITY = { common: '#d9dde4', rare: '#5ab4ff', epic: '#c084fc', legendary: '#ffd35a' };
