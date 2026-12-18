// Object pool: objects are made once up front and reused, so effects never allocate in the frame loop (no GC stutter).
// When the pool is full, acquire() hands back the OLDEST live object (a big moment drops its oldest sparks, it never
// grows without bound).
export function createPool(make, size) {
  const items = Array.from({ length: size }, make);
  const live = [];          // live objects in birth order (oldest first)
  const free = items.slice().reverse();
  const stats = { size, used: 0, peak: 0, recycled: 0 };
  return {
    stats, live,
    acquire() {
      let o = free.pop();
      if (!o) { if (!live.length) return null; o = live.shift(); stats.recycled++; }   // full: reuse the oldest
      live.push(o); stats.used = live.length; if (stats.used > stats.peak) stats.peak = stats.used;
      return o;
    },
    /** Release every live object for which done(o) is true; keeps birth order, no allocation. */
    sweep(done) {
      let w = 0;
      for (let r = 0; r < live.length; r++) { const o = live[r]; if (done(o)) free.push(o); else live[w++] = o; }
      live.length = w; stats.used = w;
    },
    clear() { while (live.length) free.push(live.pop()); stats.used = 0; },
    /** Shrink how many may be live at once (quality change): extra live objects are released oldest first. */
    cap(n) { while (live.length > n) { free.push(live.shift()); stats.recycled++; } stats.used = live.length; },
  };
}
