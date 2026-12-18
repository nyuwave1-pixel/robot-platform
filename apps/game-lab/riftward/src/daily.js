// Daily challenge: one seed per game per day (Korea time), the same for every player, so a day's runs are comparable.
// No server needed — the seed is part of the replay proof, and verify.js checks the run as usual.
//   const d = daily('rogue-legends'); d.key → '2026-12-04', d.seed → uint32, d.best() / d.record(score)
export function kstDate(now = Date.now()) { return new Date(now + 9 * 3600e3).toISOString().slice(0, 10); }
export function dailySeed(slug, key) {   // FNV-1a over "slug:YYYY-MM-DD"
  let h = 0x811c9dc5; for (const ch of `${slug}:${key}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export function daily(slug, now = Date.now()) {
  const key = kstDate(now), seed = dailySeed(slug, key), KEY = `${slug}.daily`;
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return v && v.key === key ? v : { key, best: null, tries: 0 }; } catch { return { key, best: null, tries: 0 }; } };
  return {
    key, seed,
    best: () => load().best, tries: () => load().tries,
    /** Store a finished daily run; returns true for a new personal best today. */
    record(score) { const v = load(); v.tries++; const better = v.best == null || score > v.best; if (better) v.best = score; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private */ } return better; },
  };
}
