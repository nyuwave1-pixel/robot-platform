// @ts-check
// ETERNAL WORLD hero sprites: 4 classes side by side, 3/4 view facing right, on a flat paper at Z.WALL
// (cut out afterwards by the depth view). One cell = 25×33 art px → hero_<class>.png at 2× (50×66).
import { createApp, setFrame, withUrlEnv, bakeScene, Z, rampFrom, buildPalette, registerPalette,
  createBiped, turnaroundView, sheetEnv, actorBoxFrom, actorBoxes } from './engine/pixelcore.js';

const FRAME = { width: 100, height: 33 };                   // px:size
setFrame(FRAME.width, FRAME.height);
const W = FRAME.width, H = FRAME.height, CW = 25, FEET = 32;
const KEY = /** @type {[number, number]} */ ([-0.55, -0.83]);

/** 프레임 ?f=0..3: 0 쉼 · 1 들숨 · 2 공격 준비 (뒤로 젖힘) · 3 공격 (앞으로) → 게임은 4칸 가로 시트로 읽는다 */
const F = Number(new URLSearchParams(location.search).get('f') ?? 0);
const framePose = (/** @type {any} */ p) => {
  p.breath = F === 1 ? 1 : 0;
  p.lean = F === 2 ? -0.25 : F === 3 ? 0.35 : 0;
  if ('crouch' in p) p.crouch = F === 2 ? 1 : 0;
  if ('head' in p) p.head = F === 3 ? 1 : 0;
};

const SKIN = rampFrom([0x2c1810, 0x6e4030, 0xb07858, 0xdcaa84, 0xf6dcc0], 6);
const HAIR = rampFrom([0x0e0a0a, 0x2a1c18, 0x4c3428, 0x74523a], 4);
const LEG = rampFrom([0x0d0d14, 0x23232e, 0x3a3a48, 0x5a5a6a], 5);
const STEEL = rampFrom([0x1c2028, 0x4a5260, 0x8a94a4, 0xc4ccd8, 0xf0f4fa], 7);
const WOOD = rampFrom([0x2a1608, 0x5a3418, 0x8a5a2b, 0xb88850], 5);
const RED = rampFrom([0x2a0808, 0x6a1414, 0xa82828, 0xd85040, 0xf08a70], 6);      // warrior
const VIOLET = rampFrom([0x140a2a, 0x2e1c5a, 0x4a32a0, 0x7058d0, 0xa890f0], 6);   // mage
const GREEN = rampFrom([0x0a1a0a, 0x1e3a1a, 0x30602a, 0x4c8a3c, 0x7cba60], 6);    // ranger
const SHADE = rampFrom([0x08080e, 0x181826, 0x2a2a40, 0x42425e, 0x66668a], 6);    // assassin
const PAPER = rampFrom([0x202020, 0x404040], 2);
registerPalette('heroes', buildPalette({ ramps: [SKIN, HAIR, LEG, STEEL, WOOD, RED, VIOLET, GREEN, SHADE, PAPER] }));
const ENV = withUrlEnv({ palette: 'heroes', ...sheetEnv({ key: KEY }) });

/** a straight tool from the near hand: len px along dir (du, dv), plus a crossguard */
function tool(/** @type {any} */ fig, /** @type {any} */ J, /** @type {number} */ len, /** @type {number} */ du, /** @type {number} */ dv, /** @type {any} */ part, w = 0.9) {
  const k = len / Math.hypot(du, dv), u = J.handU[0], v = J.handV[0];
  fig.capsule(u, v, u + du * k, v + dv * k, w, w * 0.7, part);
}
const CLASSES = [
  { id: 'warrior', top: RED, over: STEEL, build: 1.2, hem: 0.36, hair: HAIR,
    add(/** @type {any} */ fig, /** @type {any} */ J) { tool(fig, J, 14, 0.35, 1, fig.part.blade, 1.4); fig.capsule(J.handU[0] - 2, J.handV[0] + 1.5, J.handU[0] + 2, J.handV[0] + 1.5, 0.6, 0.6, fig.part.grip); } },
  { id: 'mage', top: VIOLET, build: 0.9, hem: 0.08, hair: HAIR,
    add(/** @type {any} */ fig, /** @type {any} */ J) { fig.capsule(J.handU[0] + 1, J.handV[0] - 9, J.handU[0] + 1, J.handV[0] + 11, 0.8, 0.8, fig.part.grip); fig.capsule(J.handU[0] + 1, J.handV[0] + 12, J.handU[0] + 1, J.handV[0] + 12, 1.8, 1.8, fig.part.blade);
      fig.capsule(J.headU - 4, J.headV + 3, J.headU + 4, J.headV + 3, 1.2, 1.2, fig.part.hat); fig.capsule(J.headU - 1, J.headV + 3, J.headU - 3, J.headV + 10, 2.6, 0.5, fig.part.hat); } },
  { id: 'ranger', top: GREEN, build: 1, hem: 0.3, hair: HAIR,
    add(/** @type {any} */ fig, /** @type {any} */ J) { const u = J.handU[0] + 1, v = J.handV[0]; fig.capsule(u, v - 9, u + 3, v - 3, 1, 1, fig.part.grip); fig.capsule(u + 3, v - 3, u + 3, v + 3, 1, 1, fig.part.grip); fig.capsule(u + 3, v + 3, u, v + 9, 1, 1, fig.part.grip); fig.capsule(u, v - 9, u, v + 9, 0.3, 0.3, fig.part.blade); } },
  { id: 'assassin', top: SHADE, build: 0.95, hem: 0.34, hair: SHADE,
    add(/** @type {any} */ fig, /** @type {any} */ J) { tool(fig, J, 7, 1, 0.6, fig.part.blade, 1.1); const u = J.handU[1], v = J.handV[1]; fig.capsule(u, v, u - 6, v + 3, 1.1, 0.6, fig.part.blade); } },
];
const RIGS = CLASSES.map((c) => createBiped({ H: 28, skin: SKIN, top: c.top, legs: LEG, hair: c.hair, over: c.over, hem: c.hem, build: c.build,
  outline: 0x0b0a0e, belt: true, light: KEY, z: Z.ACTOR, shadow: false, face: true,
  parts: { blade: { ramp: STEEL, layer: 'front', base: 4 }, grip: { ramp: WOOD, layer: 'front' }, hat: { ramp: c.top, layer: 'head' } },
  add(/** @type {any} */ fig, /** @type {any} */ J, /** @type {string} */ layer) { if (layer === 'front' || layer === 'head') c.add(fig, J); } }));
const V = { yaw: 0, label: '' };

/** @param {any} app */
const scene = (app) => ({
  camera: { x: 0, y: 0 },
  enter() {
    const baked = bakeScene({ seed: 1, view: [W, H], size: [W, H], layers: [{ name: 'surface', z: Z.SURFACE, parallax: 1 }],
      stages: [{ name: 'paper', paint(/** @type {any} */ ctx) { const P = ctx.layers.surface; P.brush({ z: Z.WALL, occ: 0 }); P.rect(0, 0, W, H, PAPER[0]); } }] });
    app.renderer.setEnvironment(ENV);
    app.renderer.preloadPalette('heroes');
    app.setLayers(baked);
  },
  /** @param {any} r */
  render(r) {
    RIGS.forEach((R, i) => {
      const p = R.pose; p.yaw = turnaroundView(1, 4, V).yaw; p.legs = 'stand'; p.stride = 0; p.hands = [7, 12, -4, 12]; framePose(p);
      R.build(); R.draw(r, i * CW + 11, FEET);
      actorBoxFrom(`hero:${CLASSES[i].id}`, R.fig, i * CW + 11, FEET, r.time);
    });
  },
  time() {},
  inspect: () => ({ warnings: [] }),
  boxes: () => actorBoxes(),
});

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: 1,
  scenes: { main: scene }, initial: 'main' });
app.start();
