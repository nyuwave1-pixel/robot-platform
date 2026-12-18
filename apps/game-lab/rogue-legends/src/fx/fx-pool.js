// GENERATED from tools/game-lab/templates/common/src/fx — edit there, then run: node tools/game-lab/sync-fx.mjs
// BIT PARK game-lab shared FX — object pool. Objects are created once and reused, so a burst of 300 particles
// allocates nothing after warm-up (no GC hitches mid-fight on phones).

export class Pool {
  /**
   * @param {() => object} create  makes a fresh object
   * @param {(o: object) => void} [reset]  called on release (clear references so nothing is kept alive)
   * @param {number} [max]  hard cap of objects ever created; acquire() returns null beyond it
   */
  constructor(create, reset = null, max = Infinity) {
    this.create = create; this.reset = reset; this.max = max;
    this.free = []; this.created = 0; this.inUse = 0; this.peak = 0; this.misses = 0;
  }
  acquire() {
    let o = this.free.pop();
    if (!o) {
      if (this.created >= this.max) { this.misses++; return null; }
      o = this.create(); this.created++;
    }
    this.inUse++; if (this.inUse > this.peak) this.peak = this.inUse;
    return o;
  }
  release(o) {
    if (!o) return;
    if (this.reset) this.reset(o);
    this.inUse--; this.free.push(o);
  }
  /** Pre-create n objects (call at load, not during play). */
  warm(n) {
    const tmp = [];
    for (let i = 0; i < n; i++) { const o = this.acquire(); if (!o) break; tmp.push(o); }
    for (const o of tmp) this.release(o);
    return this;
  }
  /** Shrink the free list (e.g. after a quality drop) so memory goes back down. */
  trim(keep = 0) {
    while (this.free.length > keep) { this.free.pop(); this.created--; }
  }
  stats() { return { created: this.created, inUse: this.inUse, free: this.free.length, peak: this.peak, misses: this.misses }; }
}

/**
 * Dense list of live objects with O(1) swap-remove. Iterate backwards when removing during a pass:
 * for (let i = list.length - 1; i >= 0; i--) if (dead(list.items[i])) list.removeAt(i);
 */
export class LiveList {
  constructor() { this.items = []; this.length = 0; }
  push(o) { this.items[this.length++] = o; }
  removeAt(i) {
    const last = --this.length, o = this.items[i];
    this.items[i] = this.items[last]; this.items[last] = undefined;
    return o;
  }
  clear(release) {
    for (let i = 0; i < this.length; i++) { if (release) release(this.items[i]); this.items[i] = undefined; }
    this.length = 0;
  }
}

/** Small seeded PRNG for FX only. FX never calls Math.random and never touches a game's own RNG or simulation. */
export function makeRng(seed = 0x9e3779b9) {
  let s = seed >>> 0 || 1;
  const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  next.range = (a, b) => a + (b - a) * next();
  next.pick = (arr) => arr[(next() * arr.length) | 0];
  return next;
}
