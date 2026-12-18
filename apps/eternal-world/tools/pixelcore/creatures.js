// @ts-check
// ETERNAL WORLD 몬스터 · 월드 보스 · 펫 스프라이트 (pixelcore). ?set=mon|boss|pet 으로 한 줄씩 그린다.
// 칸 크기(실제 픽셀)를 2배 하면 게임 텍스처 크기: mon 30×28 → 60×56, boss 80×80 → 160×160, pet 20×20 → 40×40.
// 배경은 Z.WALL 의 평평한 종이: 촬영 후 depth 로 잘라낸다 (tools/pixelcore/cutout.py).
import { createApp, setFrame, withUrlEnv, bakeScene, Z, rampFrom, buildPalette, registerPalette,
  createBiped, createQuadruped, createPlan, turnaroundView, sheetEnv, actorBoxFrom, actorBoxes } from './engine/pixelcore.js';

const SET = new URLSearchParams(location.search).get('set') ?? 'mon';
const CELL = { mon: [30, 28], boss: [80, 80], pet: [20, 20] }[SET] ?? [30, 28];
const KEY = /** @type {[number, number]} */ ([-0.55, -0.83]);

/** 프레임 ?f=0..3: 0 쉼 · 1 들숨 · 2 공격 준비 (뒤로 젖힘) · 3 공격 (앞으로) → 게임은 4칸 가로 시트로 읽는다 */
const F = Number(new URLSearchParams(location.search).get('f') ?? 0);
const framePose = (/** @type {any} */ p) => {
  p.breath = F === 1 ? 1 : 0;
  p.lean = F === 2 ? -0.25 : F === 3 ? 0.35 : 0;
  if ('crouch' in p) p.crouch = F === 2 ? 1 : 0;
  if ('head' in p) p.head = F === 3 ? 1 : 0;
};

/** 한 색에서 어두움 → 밝음 단계: k < 1 은 검정 쪽, k > 1 은 흰색 쪽으로 섞는다 */
const tone = (/** @type {number} */ c, /** @type {number} */ k) => {
  const ch = (/** @type {number} */ s) => { const v = (c >> s) & 255; return Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1)); };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
/** @type {any[]} */ const RAMPS = [];
const R6 = (/** @type {number} */ c) => { const r = rampFrom([tone(c, 0.22), tone(c, 0.5), tone(c, 0.78), c, tone(c, 1.35), tone(c, 1.65)], 6); RAMPS.push(r); return r; };
const OUT = 0x0b0a0e;
const BONE = R6(0xe8dcc0), STEEL = R6(0xb8c0cc), WOOD = R6(0x8a5a2b), DARK = R6(0x3a3440), PAPER = rampFrom([0x202020, 0x404040], 2);
const EYE = { glint: 0xfff4d0 };

/** @typedef {{ id: string, rig: any, x?: number }} Mob */
/** @type {Record<string, () => Mob[]>} */
const SETS = {
  mon: () => {
    const c = (/** @type {number} */ h) => R6(h);
    const slime = c(0x6fdc6f), boar = c(0x9b6a43), gob = c(0x7fa34a), wolf = c(0x8d8f99), tree = c(0x4f7d3a), bark = c(0x6a4a2a),
      shade = c(0x5a4a7a), bat = c(0x5c4b5f), kob = c(0xb08a4a), golem = c(0x8a8a7a), fw = c(0xbfe3ff), troll = c(0x8fc3e0), wyrm = c(0x6fa8dc);
    return [
      { id: 'slime', rig: createPlan({ outline: OUT, body: { ramp: slime, v: 8, ru: 10, rv: 8, across: 1.2 }, eyes: { u: 6, v: 2, spread: 3, w: 2, h: 3, ...EYE } }) },
      { id: 'boar', rig: createQuadruped({ L: 16, coat: boar, dark: c(0x5a3a22), legs: 0.26, girth: 0.66, snout: 0.5, headSize: 0.26, ears: 'up', tailLen: 0.15, outline: OUT,
        parts: { tusk: { ramp: BONE, layer: 'front' } }, add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'front') f.capsule(J.headU + 4, J.headV - 2, J.headU + 6, J.headV + 1, 0.8, 0.5, f.part.tusk); } }) },
      { id: 'goblin', rig: createBiped({ H: 21, head: 0.38, skin: gob, top: c(0x6a4a2a), legs: DARK, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false, face: true, belt: true,
        parts: { ear: { ramp: gob, layer: 'head' }, blade: { ramp: STEEL, layer: 'front' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'head') f.capsule(J.headU - 2, J.headV + 1, J.headU - 6, J.headV + 4, 1.2, 0.4, f.part.ear);
          if (l === 'front') f.capsule(J.handU[0], J.handV[0], J.handU[0] + 3, J.handV[0] + 5, 0.9, 0.5, f.part.blade); } }) },
      { id: 'wolf', rig: createQuadruped({ L: 16, coat: wolf, belly: c(0xc8c8d0), legs: 0.4, girth: 0.5, headSize: 0.22, snout: 1.1, ears: 'up', tailLen: 0.45, tailW: 0.08, outline: OUT }) },
      { id: 'treant', rig: createBiped({ H: 24, head: 0.3, build: 1.3, skin: bark, top: bark, legs: bark, hem: 0.2, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false,
        parts: { leaf: { ramp: tree, layer: 'head' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'head') { f.capsule(J.headU - 3, J.headV + 4, J.headU + 3, J.headV + 4, 4, 4, f.part.leaf); f.capsule(J.headU, J.headV + 7, J.headU, J.headV + 7, 3, 3, f.part.leaf); } } }) },
      { id: 'shade_archer', rig: createBiped({ H: 22, skin: c(0xb8a8d8), top: shade, legs: DARK, hair: shade, hairLen: 0.25, hem: 0.12, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false, face: true,
        parts: { bow: { ramp: WOOD, layer: 'front' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l !== 'front') return; const u = J.handU[0] + 1, v = J.handV[0];
          f.capsule(u, v - 7, u + 3, v - 2, 0.8, 0.8, f.part.bow); f.capsule(u + 3, v - 2, u + 3, v + 2, 0.8, 0.8, f.part.bow); f.capsule(u + 3, v + 2, u, v + 7, 0.8, 0.8, f.part.bow); } }) },
      { id: 'cave_bat', rig: createPlan({ outline: OUT, body: { ramp: bat, v: 15, ru: 5, rv: 5, across: 1 }, head: { ramp: bat, u: 4, v: 3, ru: 3.5, rv: 3.5 },
        eyes: { u: 2, v: 1, spread: 1.5, w: 1, h: 1, color: 0xff5040, ...EYE },
        parts: { wing: { ramp: c(0x3a2c3c), layer: 'back' }, earB: { ramp: bat, layer: 'head' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) {
          if (l === 'back') { f.poly([J.bodyU - 2, J.bodyU - 13, J.bodyU - 10, J.bodyU - 4], [J.bodyV + 2, J.bodyV + 8, J.bodyV - 2, J.bodyV - 3], 4, f.part.wing);
            f.poly([J.bodyU + 2, J.bodyU + 13, J.bodyU + 10, J.bodyU + 4], [J.bodyV + 2, J.bodyV + 8, J.bodyV - 2, J.bodyV - 3], 4, f.part.wing); }
          if (l === 'head') { f.capsule(J.headU - 1, J.headV + 2, J.headU - 2, J.headV + 6, 1, 0.3, f.part.earB); f.capsule(J.headU + 2, J.headV + 2, J.headU + 3, J.headV + 6, 1, 0.3, f.part.earB); } } }) },
      { id: 'kobold', rig: createBiped({ H: 20, head: 0.36, skin: kob, top: c(0x7a4a2a), legs: DARK, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false, face: true,
        parts: { helm: { ramp: c(0xd0a030), layer: 'head' }, pick: { ramp: STEEL, layer: 'front' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'head') f.capsule(J.headU - 3, J.headV + 3, J.headU + 3, J.headV + 3, 1.6, 1.6, f.part.helm);
          if (l === 'front') { f.capsule(J.handU[0], J.handV[0], J.handU[0] + 1, J.handV[0] + 8, 0.6, 0.6, f.part.pick); f.capsule(J.handU[0] - 2, J.handV[0] + 8, J.handU[0] + 4, J.handV[0] + 7, 0.8, 0.5, f.part.pick); } } }) },
      { id: 'golem', rig: createBiped({ H: 24, head: 0.28, build: 1.5, skin: golem, top: golem, legs: c(0x6a6a5a), hem: 0.45, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false,
        parts: { core: { ramp: c(0x9ff3ff), layer: 'body' } }, add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'body') f.capsule(0, 15, 0, 15, 1.6, 1.6, f.part.core); } }) },
      { id: 'frost_wolf', rig: createQuadruped({ L: 17, coat: fw, belly: R6(0xf0f8ff), dark: c(0x7aa0c8), legs: 0.4, girth: 0.52, headSize: 0.22, snout: 1.1, ears: 'up', tailLen: 0.5, tailW: 0.1, outline: OUT }) },
      { id: 'ice_troll', rig: createBiped({ H: 25, head: 0.26, build: 1.5, skin: troll, top: c(0x5a7a9a), legs: c(0x3a4a5a), hem: 0.3, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false,
        parts: { club: { ramp: WOOD, layer: 'front' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'front') f.capsule(J.handU[0], J.handV[0], J.handU[0] + 3, J.handV[0] + 9, 0.9, 2, f.part.club); } }) },
      { id: 'frost_wyrm', rig: createQuadruped({ L: 14, coat: wyrm, belly: R6(0xd8ecf7), legs: 0.3, girth: 0.55, neck: 0.32, headSize: 0.17, snout: 1.2, ears: 'up', earLen: 1.2, tailLen: 0.7, tailW: 0.09, outline: OUT,
        parts: { wing: { ramp: R6(0x9fd0f0), layer: 'back' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'back') f.poly([J.bodyU + 3, J.bodyU, J.bodyU - 6, J.bodyU - 3], [J.backV - 1, J.backV + 8, J.backV + 6, J.backV - 1], 4, f.part.wing); } }) },
    ];
  },
  boss: () => {
    const stone = R6(0x9a8a6a), ice = R6(0x8fd3ff), abyss = R6(0x6a3a8a);
    return [
      { id: 'ancient_colossus', rig: createBiped({ H: 70, head: 0.22, build: 1.3, skin: stone, top: stone, legs: R6(0x6a5a44), hem: 0.44, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false,
        parts: { horn: { ramp: BONE, layer: 'head' }, gem: { ramp: R6(0xffc04a), layer: 'body' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) {
          if (l === 'head') { f.capsule(J.headU - 4, J.headV + 4, J.headU - 9, J.headV + 13, 2.2, 0.6, f.part.horn); f.capsule(J.headU + 4, J.headV + 4, J.headU + 9, J.headV + 13, 2.2, 0.6, f.part.horn); }
          if (l === 'body') f.capsule(0, 50, 0, 50, 3, 3, f.part.gem); } }) },
      { id: 'frost_queen', rig: createBiped({ H: 66, head: 0.2, skin: R6(0xdcecf8), top: ice, legs: ice, hair: R6(0xe8f4ff), hairLen: 0.35, hem: 0.04, outline: OUT, light: KEY, z: Z.ACTOR, shadow: false, face: true,
        parts: { crown: { ramp: R6(0xc8f0ff), layer: 'head' }, staff: { ramp: R6(0xa8d8f0), layer: 'front' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) {
          if (l === 'head') for (let i = -1; i <= 1; i++) f.capsule(J.headU + i * 3, J.headV + 6, J.headU + i * 3, J.headV + 10 + (i === 0 ? 3 : 0), 1.2, 0.4, f.part.crown);
          if (l === 'front') { f.capsule(J.handU[0] + 2, J.handV[0] - 14, J.handU[0] + 2, J.handV[0] + 20, 1.2, 1.2, f.part.staff); f.capsule(J.handU[0] + 2, J.handV[0] + 23, J.handU[0] + 2, J.handV[0] + 23, 3.2, 3.2, f.part.crown); } } }) },
      { id: 'abyss_wyrm', rig: createQuadruped({ L: 38, coat: abyss, belly: R6(0xb08ac8), dark: R6(0x2a1440), legs: 0.36, neck: 0.36, headSize: 0.15, snout: 1.3, ears: 'up', earLen: 1.4, tailLen: 0.55, tailW: 0.07, outline: OUT,
        parts: { wing: { ramp: R6(0x4a2a6a), layer: 'back' } },
        add(/** @type {any} */ f, /** @type {any} */ J, /** @type {string} */ l) { if (l === 'back') f.poly([J.bodyU + 8, J.bodyU + 2, J.bodyU - 6, J.bodyU - 9, J.bodyU - 16, J.bodyU - 8], [J.backV - 1, J.backV + 24, J.backV + 14, J.backV + 19, J.backV + 9, J.backV - 1], 6, f.part.wing); } }) },
    ];
  },
  pet: () => [
    { id: 'ember_fox', rig: createQuadruped({ L: 10, coat: R6(0xff8a3d), belly: R6(0xfff0e0), legs: 0.28, girth: 0.6, snout: 0.7, headSize: 0.32, ears: 'up', tailLen: 0.5, tailW: 0.2, outline: OUT }) },
    { id: 'moss_turtle', rig: createPlan({ outline: OUT, body: { ramp: R6(0x5fae6a), v: 6, ru: 7, rv: 4.5, across: 1.3 }, head: { ramp: R6(0xa8c878), u: 7, v: -1, ru: 2.5, rv: 2.5 },
      eyes: { u: 1, v: 0.5, spread: 1, w: 1, h: 1, ...EYE },
      limbs: [{ kind: 'leg', ramp: R6(0xa8c878), at: [4, -3, 3], len: [1.5, 1.5], bend: 1, r: [1.4, 1.2, 1.2] }, { kind: 'leg', ramp: R6(0xa8c878), at: [-4, -3, 3], len: [1.5, 1.5], bend: 1, r: [1.4, 1.2, 1.2] }] }) },
    { id: 'honey_bear', rig: createQuadruped({ L: 10, coat: R6(0xc28a4a), belly: R6(0xe8c890), legs: 0.3, girth: 0.72, snout: 0.4, headSize: 0.34, ears: 'round', tailLen: 0.1, outline: OUT }) },
    { id: 'night_owl', rig: createPlan({ outline: OUT, body: { ramp: R6(0x7d6bd6), v: 7, ru: 5, rv: 6, across: 1 }, head: { ramp: R6(0x7d6bd6), u: 1, v: 6, ru: 4, rv: 3.5 },
      eyes: { u: 3, v: 0, spread: 1.6, w: 2, h: 2, color: 0xffe060, ...EYE },
      limbs: [{ kind: 'leg', ramp: R6(0xd0a040), at: [0, -5, 2], len: [1, 1], bend: 1, r: [0.8, 0.7, 0.7], foot: [2, 0.6] }] }) },
    { id: 'jelly_pup', rig: createPlan({ outline: OUT, body: { ramp: R6(0x6fdcc8), v: 6, ru: 7, rv: 6, across: 1.2 }, eyes: { u: 4, v: 1, spread: 2, w: 1, h: 2, ...EYE } }) },
    { id: 'lucky_cat', rig: createQuadruped({ L: 10, coat: R6(0xf2d16b), belly: R6(0xfff6e0), legs: 0.28, girth: 0.6, snout: 0.35, headSize: 0.34, ears: 'up', tailLen: 0.5, tailW: 0.08, outline: OUT }) },
  ],
};
const MOBS = SETS[SET](), V = { yaw: 0, label: '' };
const [CW, CH] = CELL, W = CW * MOBS.length, H = CH, FEET = Math.round(CH * 0.9);
const FRAME = { width: W, height: H };
setFrame(W, H);
registerPalette('mobs', buildPalette({ ramps: [PAPER, ...RAMPS] }));
const ENV = withUrlEnv({ palette: 'mobs', ...sheetEnv({ key: KEY }) });

/** @param {any} app */
const scene = (app) => ({
  camera: { x: 0, y: 0 },
  enter() {
    const baked = bakeScene({ seed: 1, view: [W, H], size: [W, H], layers: [{ name: 'surface', z: Z.SURFACE, parallax: 1 }],
      stages: [{ name: 'paper', paint(/** @type {any} */ ctx) { const P = ctx.layers.surface; P.brush({ z: Z.WALL, occ: 0 }); P.rect(0, 0, W, H, PAPER[0]); } }] });
    app.renderer.setEnvironment(ENV);
    app.renderer.preloadPalette('mobs');
    app.setLayers(baked);
  },
  /** @param {any} r */
  render(r) {
    MOBS.forEach((m, i) => {
      const R = m.rig, p = R.pose, x = i * CW + Math.round(CW / 2);
      p.yaw = NaN; p.turn = -1;
      if ('hands' in p && 'legs' in p) { p.yaw = turnaroundView(1, 4, V).yaw; p.legs = 'stand'; p.stride = 0; p.hands = [7, 12, -4, 12]; }
      if ('mode' in p) p.mode = 'stand';
      framePose(p);
      R.build(); R.draw(r, x, FEET);
      actorBoxFrom(`${SET}:${m.id}`, R.fig, x, FEET, r.time);
    });
  },
  time() {},
  inspect: () => ({ warnings: [], set: SET, ids: MOBS.map((m) => m.id) }),
  boxes: () => actorBoxes(),
});

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: 1,
  scenes: { main: scene }, initial: 'main' });
app.start();
