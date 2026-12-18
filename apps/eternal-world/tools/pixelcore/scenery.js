// @ts-check
// ETERNAL WORLD 지역 배경 (pixelcore). ?set=props → 장식 12칸 (46×56, 발끝 51행) · ?set=tiles → 바닥 타일 15칸 (36×18 마름모,
// 지역 5곳 × 3가지). 실제 픽셀을 2배 하면 게임 텍스처: 장식 92×112, 타일 72×36. 배경은 Z.WALL 종이: cutout.py 로 잘라낸다.
import { createApp, setFrame, withUrlEnv, bakeScene, Z, rampFrom, buildPalette, registerPalette, sheetEnv,
  treeTrunk, crownMass, hash2 } from './engine/pixelcore.js';

const SET = new URLSearchParams(location.search).get('set') ?? 'props';
const KEY = /** @type {[number, number]} */ ([-0.55, -0.83]);

/** 한 색에서 어두움 → 밝음 단계: k < 1 은 검정 쪽, k > 1 은 흰색 쪽으로 섞는다 */
const tone = (/** @type {number} */ c, /** @type {number} */ k) => {
  const ch = (/** @type {number} */ s) => { const v = (c >> s) & 255; return Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1)); };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
/** @type {any[]} */ const RAMPS = [];
const R6 = (/** @type {number} */ c) => { const r = rampFrom([tone(c, 0.22), tone(c, 0.5), tone(c, 0.78), c, tone(c, 1.35), tone(c, 1.65)], 6); RAMPS.push(r); return r; };
const OUT = 0x0b0a0e, PAPER = rampFrom([0x202020, 0x404040], 2);
const BARK = R6(0x6b4423), OLDBARK = R6(0x4a2f1a), LEAF = R6(0x3f8a42), OLDLEAF = R6(0x2a6234), PINE = R6(0x3d6e64), SNOW = R6(0xe4f2fa),
  STONE = R6(0x7d7f88), DIRT = R6(0x5f5a52), GOLD = R6(0xd9a441), ICE = R6(0x8fd4f2), WATER = R6(0x3a82bc), FIRE = R6(0xff9a3a),
  PINK = R6(0xff8fb1), YEL = R6(0xffd85e), LILAC = R6(0xb7a1ff), HERB = R6(0x2f8a3a);
RAMPS.push(rampFrom([OUT, OUT], 2));

/** 테두리 한 겹 + 몸 + 위쪽 밝은 면 + 반짝임: 둥근 덩어리 하나 */
const blob = (/** @type {any} */ P, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {any} */ R) => {
  P.ellipse(x, y, rx + 1, ry + 1, OUT); P.ellipse(x, y, rx, ry, R[2]);
  P.ellipse(x - rx * 0.2, y - ry * 0.25, rx * 0.72, ry * 0.62, R[3]); P.ellipse(x - rx * 0.4, y - ry * 0.5, Math.max(1, rx * 0.25), Math.max(1, ry * 0.2), R[4]);
};
/** 뾰족한 결정: 테두리 + 어두운 면 + 밝은 면 (왼쪽이 빛을 받는다) */
const shard = (/** @type {any} */ P, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {any} */ R) => {
  P.poly([[x - w - 1, y + 1], [x, y - h - 2], [x + w + 1, y + 1]], OUT);
  P.poly([[x - w, y], [x, y - h], [x + w, y]], R[2]); P.poly([[x - w, y], [x, y - h], [x, y]], R[4]); P.line(x, y - h + 1, x, y - 1, R[5]);
};

const FOOT = 51;
/** @type {Record<string, (P: any, x: number, s: number) => void>} */
const PROPS = {
  tree: (P, x, s) => { treeTrunk(P, { x, y: FOOT, h: 20, w: 4, ramp: BARK, seed: s, limbs: 2, lean: 1 }); crownMass(P, { x, y: FOOT - 26, rx: 13, ry: 11, ramp: LEAF, seed: s }); },
  oldtree: (P, x, s) => { treeTrunk(P, { x, y: FOOT, h: 26, w: 6, ramp: OLDBARK, seed: s, limbs: 3, flare: 4, knees: 2, lean: -2 }); crownMass(P, { x: x - 1, y: FOOT - 34, rx: 17, ry: 14, ramp: OLDLEAF, seed: s, clumps: 5 }); },
  pine: (P, x, s) => { treeTrunk(P, { x, y: FOOT, h: 12, w: 3, ramp: BARK, seed: s });
    for (const [y, w] of [[FOOT - 9, 12], [FOOT - 19, 10], [FOOT - 29, 8], [FOOT - 38, 5]]) { P.poly([[x - w - 1, y + 1], [x, y - 12], [x + w + 1, y + 1]], OUT); P.poly([[x - w, y], [x, y - 11], [x + w, y]], PINE[2]); P.poly([[x - w, y], [x, y - 11], [x, y]], PINE[3]); P.poly([[x - w * 0.5, y - 5], [x, y - 11], [x + w * 0.4, y - 6]], SNOW[3]); } },
  rock: (P, x) => { blob(P, x + 3, FOOT - 5, 7, 5, STONE); blob(P, x - 2, FOOT - 7, 9, 7, STONE); },
  ore: (P, x) => { blob(P, x, FOOT - 8, 11, 8, DIRT); for (const [u, v] of [[-4, -10], [3, -6], [2, -13], [-6, -5]]) { P.rect(x + u, FOOT + v, 2, 2, GOLD[3]); P.rect(x + u, FOOT + v, 1, 1, GOLD[5]); } },
  crystal: (P, x) => { shard(P, x + 5, FOOT - 1, 3, 13, ICE); shard(P, x - 4, FOOT - 1, 3, 16, ICE); shard(P, x, FOOT, 4, 24, ICE); },
  flower: (P, x) => { for (const [u, v, R] of [[-4, -3, PINK], [3, -4, YEL], [0, -1, LILAC], [5, 0, PINK]]) { P.line(x + u, FOOT + v + 1, x + u, FOOT, HERB[2]); P.rect(x + u - 1, FOOT + v - 1, 3, 2, R[3]); P.rect(x + u, FOOT + v - 1, 1, 1, R[5]); } },
  herb: (P, x) => { for (const [u, h] of [[-6, 9], [6, 9], [0, 13], [-3, 11], [3, 11]]) { P.capsule(x + u, FOOT, x + u * 1.3, FOOT - h, 1.6, 0.6, HERB[u === 0 ? 4 : 3]); } P.rect(x - 1, FOOT - 15, 3, 2, YEL[4]); },
  pond: (P, x) => { P.ellipse(x, FOOT - 9, 23, 11, OUT); P.ellipse(x, FOOT - 9, 22, 10, DIRT[2]); P.ellipse(x, FOOT - 10, 20, 8, WATER[2]); P.ellipse(x - 3, FOOT - 11, 13, 4, WATER[3]); P.rect(x - 9, FOOT - 13, 6, 1, WATER[5]); P.rect(x + 6, FOOT - 9, 4, 1, WATER[4]); },
  torch: (P, x) => { P.rect(x - 2, FOOT - 18, 4, 19, OUT); P.rect(x - 1, FOOT - 17, 2, 17, BARK[3]); P.ellipse(x, FOOT - 20, 4, 3, OUT); P.ellipse(x, FOOT - 21, 3, 4, FIRE[3]); P.ellipse(x, FOOT - 20, 1.5, 2, FIRE[5]); },
  ice: (P, x) => { shard(P, x - 5, FOOT, 5, 18, SNOW); shard(P, x + 5, FOOT, 5, 13, ICE); },
  camp: (P, x) => { P.capsule(x - 9, FOOT - 1, x + 9, FOOT - 3, 1.6, 1.6, BARK[2]); P.capsule(x - 9, FOOT - 3, x + 9, FOOT - 1, 1.6, 1.6, BARK[3]); P.poly([[x - 6, FOOT - 3], [x, FOOT - 16], [x + 6, FOOT - 3]], FIRE[3]); P.poly([[x - 3, FOOT - 3], [x, FOOT - 10], [x + 3, FOOT - 3]], FIRE[5]); },
};

// 바닥 타일: 지역 5곳 × 3가지. 2:1 픽셀 마름모라 72×36 칸에 틈 없이 맞물린다
const ZONES = [
  { id: 'aether_plains', c: 0x6fae5a, mark: 'grass' }, { id: 'ancient_forest', c: 0x3f7a45, mark: 'moss' },
  { id: 'deep_mine', c: 0x5b5148, mark: 'stone' }, { id: 'frost_canyon', c: 0xaecde0, mark: 'snow' }, { id: 'world_boss', c: 0x4a3a5a, mark: 'rune' },
].map((z) => { const R = rampFrom([0.45, 0.72, 0.86, 1, 1.1, 1.24].map((k) => tone(z.c, k)), 6); RAMPS.push(R); return { ...z, R }; });   // 바닥은 단계를 좁게: 격자가 튀지 않게
const TILE = [36, 18];
/** (x, y) 가 칸 안 마름모에 있나: 2:1 계단 모양 */
const inDiamond = (/** @type {number} */ x, /** @type {number} */ y) => { const half = y < 9 ? (y + 1) * 2 : (18 - y) * 2; return Math.abs(x - 17.5) < half; };
const paintTile = (/** @type {any} */ P, /** @type {number} */ ox, /** @type {any} */ z, /** @type {number} */ v) => {
  const R = z.R, s = v * 97 + ox;
  for (let y = 0; y < 18; y++) for (let x = 0; x < 36; x++) {
    if (!inDiamond(x, y)) continue;
    const h = hash2(x, y, s), edge = !inDiamond(x, y - 1) || !inDiamond(x - 1, y);   // 위 · 왼쪽 가장자리는 한 단계 밝게
    P.put(ox + x, y, R[edge ? 4 : h < 0.07 ? 2 : 3]);
  }
  const at = (/** @type {number} */ k) => { for (let t = 0; t < 40; t++) { const x = Math.floor(hash2(k, t, s) * 36), y = Math.floor(hash2(t, k, s + 1) * 18); if (inDiamond(x - 2, y) && inDiamond(x + 2, y + 2) && inDiamond(x, y - 2)) return [ox + x, y]; } return [ox + 18, 9]; };
  if (z.mark === 'grass' || z.mark === 'moss') for (let k = 0; k < 6 + v * 2; k++) { const [x, y] = at(k); P.put(x, y, R[5]); P.put(x + 1, y - 1, R[z.mark === 'moss' ? 4 : 5]); P.put(x - 1, y - 1, R[4]); }
  if (z.mark === 'moss' && v > 0) { const [x, y] = at(30); P.put(x, y, YEL[4]); }
  if (z.mark === 'grass' && v === 2) { const [x, y] = at(31); P.put(x, y, PINK[4]); P.put(x + 3, y + 1, YEL[4]); }
  if (z.mark === 'stone') for (let k = 0; k < 3 + v; k++) { const [x, y] = at(k); P.rect(x, y, 3, 2, R[2]); P.put(x, y, R[4]); }
  if (z.mark === 'snow') for (let k = 0; k < 4 + v * 2; k++) { const [x, y] = at(k); P.put(x, y, R[5]); P.put(x + 1, y, R[2]); }
  if (z.mark === 'rune') { if (v === 0) { const [x, y] = at(1); P.put(x, y, LILAC[5]); } else for (let k = 0; k < 5; k++) P.put(ox + 13 + k * 2, 9 + (k % 2) * (v === 1 ? 1 : -1), LILAC[3 + (k % 2)]); }
};

const CELLS = SET === 'tiles' ? ZONES.flatMap((z) => [0, 1, 2].map((v) => ({ z, v }))) : Object.keys(PROPS);
const [CW, CH] = SET === 'tiles' ? TILE : [46, 56];
const W = CW * CELLS.length, H = CH, FRAME = { width: W, height: H };
setFrame(W, H);
registerPalette('scenery', buildPalette({ ramps: [PAPER, ...RAMPS] }));
const ENV = withUrlEnv({ palette: 'scenery', ...sheetEnv({ key: KEY }) });

/** @param {any} app */
const scene = (app) => ({
  camera: { x: 0, y: 0 },
  enter() {
    const baked = bakeScene({ seed: 1, view: [W, H], size: [W, H], layers: [{ name: 'surface', z: Z.SURFACE, parallax: 1 }],
      stages: [{ name: 'paper', paint(/** @type {any} */ ctx) { const P = ctx.layers.surface; P.brush({ z: Z.WALL, occ: 0 }); P.rect(0, 0, W, H, PAPER[0]); } },
        { name: 'scenery', paint(/** @type {any} */ ctx) {
          const P = ctx.layers.surface; P.brush({ z: Z.PROP, occ: 0 });
          CELLS.forEach((c, i) => {
            if (typeof c === 'string') PROPS[c](P, i * CW + 23, i + 1);
            else paintTile(P, i * CW, c.z, c.v);
          });
        } }] });
    app.renderer.setEnvironment(ENV);
    app.renderer.preloadPalette('scenery');
    app.setLayers(baked);
  },
  render() {},
  time() {},
  inspect: () => ({ warnings: [], set: SET, cells: CELLS.length }),
});

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: 1,
  scenes: { main: scene }, initial: 'main' });
app.start();
