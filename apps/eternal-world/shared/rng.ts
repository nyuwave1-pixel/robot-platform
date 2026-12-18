/**
 * 결정론적 난수 (mulberry32). 같은 시드면 서버 · 테스트 어디서든 같은 결과가 나온다.
 * 정산 시드는 서버가 정한다 (캐릭터 ID + 정산 순번) — 클라이언트는 결과에 관여하지 못한다.
 */
export interface Rng {
  next(): number; // [0, 1)
  int(min: number, max: number): number; // [min, max] 정수
  chance(p: number): boolean;
}

export function hashSeed(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function createRng(seed: string | number): Rng {
  let a = typeof seed === "number" ? seed >>> 0 : hashSeed(seed);
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
  };
}

/** 가중치 표에서 하나 고르기 */
export function pickWeighted<T extends { weight: number }>(rng: Rng, rows: readonly T[]): T {
  const total = rows.reduce((s, r) => s + r.weight, 0);
  let x = rng.next() * total;
  for (const r of rows) {
    x -= r.weight;
    if (x < 0) return r;
  }
  return rows[rows.length - 1];
}
