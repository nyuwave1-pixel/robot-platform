// SURVIVAL WORLD — browser side (three.js r170, vendored). Rules live in ./logic.js; this file draws the island and turns
// keys and mouse into actions. Controls: click to look (pointer lock) · WASD move · Shift sprint · E gather · F drink ·
// Q eat · left click attack / gather · C craft · B build (R rotate, click place, Esc leave) · ?seed=123 picks the world.
import * as THREE from 'three';
import { newGame, step, heightAt, biomeAt, gather, craft, eat, drink, canDrink, place, canPlace, attack, nearestNode, movePlayer, isNight, dayPhase, nearFire,
  save, load, ITEMS, RECIPES, NODE, WORLD, DAY, REACH, snap } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';
const { tr, getLang, setLang } = createLang('survival-world', {
  '푸른 모닥불': 'Azure campfire', '모닥불 불꽃과 빛이 푸른색으로 바뀝니다 (온기·늑대 규칙은 그대로).': 'Campfire flames and light turn blue (warmth and wolf rules stay the same).',
  '물을 마셨다 (+25)': 'You drank (+25)', '물가에서만 마실 수 있다': 'You can only drink at the water', '{i} 먹음': 'Ate {i}', '먹을 것이 없다': 'Nothing to eat',
  '지을 것이 없다 — C 로 만들기': 'Nothing to build — craft with C', '{i} 설치': 'Placed {i}', '여기에는 놓을 수 없다': 'Cannot place it here', '늑대를 쓰러뜨렸다 (+날고기 2)': 'Wolf down (+2 raw meat)',
  '{d}일째': 'Day {d}', '🌙 밤 — 늑대 주의': '🌙 Night — wolves', ' · 🔥 따뜻함': ' · 🔥 warm', '{i} 짓기 — 클릭 설치 · R 회전 · B 바꾸기 · Esc 그만': 'Build {i} — click to place · R rotate · B switch · Esc stop',
  '클릭: 공격': 'Click: attack', '나무 베기': 'chop tree', '돌 캐기': 'mine rock', '열매 따기': 'pick berries', 'F: 물 마시기': 'F: drink', '화면을 클릭하면 둘러볼 수 있습니다': 'Click the screen to look around', '빈손': 'Empty-handed',
  '제작': 'Crafting', '필요한 재료가 있으면 만들 수 있습니다. 도구는 하나씩, 고기는 모닥불 옆에서.': 'Craft when you have the materials. One of each tool; cook meat next to a campfire.',
  ' · 모닥불 옆': ' · at a campfire', ' · 공격 {n}': ' · attack {n}', '만들기': 'Craft', '닫기 (C)': 'Close (C)', '{i} 제작': 'Crafted {i}', '재료가 부족하다': 'Not enough materials',
  '기술 프로토타입 · 시드로 만들어지는 섬에서 살아남으세요. 나무·돌·열매를 모아 도구와 모닥불을 만들고, 밤에는 불 곁에서 늑대를 피하세요.': 'Technical prototype · survive on an island grown from a seed. Gather wood, stone and berries, make tools and a campfire, and stay by the fire when wolves come at night.',
  '클릭 둘러보기 · WASD 이동 · Shift 달리기 · E 채집 · 클릭 공격/채집 · F 물 마시기(물가) · Q 먹기 · C 제작 · B 짓기(R 회전)': 'Click to look · WASD move · Shift sprint · E gather · click attack/gather · F drink (at water) · Q eat · C craft · B build (R rotate) · L 한국어',
  '왼쪽 손가락 이동(끝까지 밀면 달리기) · 오른쪽 끌어서 둘러보기 · 오른쪽 짧게 탭 채집/공격/설치 · 아래 버튼 물·먹기·제작·짓기': 'Left thumb moves (push to the edge to sprint) · drag on the right to look · quick tap on the right to gather/attack/place · buttons for drink, eat, craft, build',
  '채집·공격': 'Act', '물': 'Drink', '먹기': 'Eat', '회전': 'Rotate', '짓기': 'Build',
  '새 섬': 'New island', '이어 하기': 'Continue', 'PP 상점': 'PP shop', '섬 시드 (숫자)': 'Island seed (number)', '저장을 읽지 못했습니다': 'Could not read the save',
  '{d}일째 — 섬 #{s}': 'Day {d} — island #{s}', '쓰러졌다': 'You fell', '{d}일째 · 생존 {n}일 · 늑대 {k}마리 · 등급 {g}': 'Day {d} · survived {n} days · {k} wolves · grade {g}',
  '굶주림': 'hunger', '목마름': 'thirst', '추위': 'cold', '늑대': 'wolves', '{c}에 쓰러졌습니다.': 'Taken by {c}.', '처음으로': 'Back to title',
});
const iname = (k) => (getLang() === 'en' ? ITEMS[k].en : ITEMS[k].name);

const $ = (s) => document.querySelector(s);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private */ } } };
const SAVE = 'survival-world.save';
const portal = createPortal('survival-world'); portal.ready(); portal.captureErrors('survival-world');
const cloud = createCloud(portal, 'survival-world', ['survival-world.save']);   // the island in progress follows the account
let lastCloud = 0;
// PP shop (cosmetic only; warmth and wolves follow the rules, not the colour)
let azure = false;
const shop = createShop({ portal, slug: 'survival-world', lang: () => getLang(), catalog: [
  { id: 'survival-world-fire-azure', name: tr('푸른 모닥불'), about: tr('모닥불 불꽃과 빛이 푸른색으로 바뀝니다 (온기·늑대 규칙은 그대로).'), price: 150 },
], onChange: (owned) => { azure = owned.has('survival-world-fire-azure'); try { for (const m of fireMeshes.values()) tintFire(m); } catch { /* first call runs before the scene exists */ } } });
function tintFire(m) { m.userData.flame.material.color.set(azure ? 0x5ac8ff : 0xffa040); m.userData.light.color.set(azure ? 0x6ab8ff : 0xff9a40); }

// ------------------------------------------------------------ renderer, sky, light
const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, 0.1, 600);
scene.fog = new THREE.Fog(0x9cc4d8, 60, 260);
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a5a32, 0.9), sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
scene.add(hemi, sun, sun.target);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// FX (presentation only, own overlay canvas above the WebGL view): gather / attack sparks, damage numbers, red vignette when
// hurt, player death, item drops, crafting and new-day popups. The game has no camera shake of its own, so the small FX
// shake moves the WebGL canvas (the HUD stays still). World points go through the camera (one scratch vector).
const _fxV = new THREE.Vector3(), _fxP = { x: 0, y: 0 };
function toScreen(x, y, z) {
  _fxV.set(x, y, z).project(camera);
  if (_fxV.z > 1 || _fxV.z < -1 || Math.abs(_fxV.x) > 1.1 || Math.abs(_fxV.y) > 1.1) return null;   // behind the camera / off screen
  _fxP.x = (_fxV.x + 1) / 2 * innerWidth; _fxP.y = (1 - _fxV.y) / 2 * innerHeight; return _fxP;
}
const fx = createFx({ slug: 'survival-world', shakeTarget: canvas, toScreen, toggle: { css: 'right:8px;bottom:8px' } });
const NODE_FX = { tree: '#c8a070', rock: '#e6e2da', bush: '#7dff9a' };
const fxCentre = { x: 0, y: 0, screen: true };
const centre = (dy = 0) => { fxCentre.x = innerWidth / 2; fxCentre.y = innerHeight / 2 + dy; return fxCentre; };
let fxHp = null, fxHurt = 0, fxDay = 0;

let G = null, world = null, inst = {}, fireMeshes = new Map(), wallMeshes = new Map(), wolfMeshes = new Map(), ghost = null;
let yaw = 0, pitch = 0, keys = new Set(), buildKind = null, buildRot = 0, lastSave = 0, ended = false, msgs = [];

// ------------------------------------------------------------ world meshes
const BIOME_COL = { water: [0.83, 0.77, 0.55], beach: [0.86, 0.79, 0.56], grass: [0.36, 0.56, 0.24], forest: [0.24, 0.42, 0.18], rock: [0.5, 0.48, 0.44] };
function buildWorld() {
  for (const o of [...scene.children]) if (o.userData.world) scene.remove(o);
  const seed = G.seed, seg = 168, geo = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = heightAt(seed, x, z); pos.setY(i, h);
    const c = BIOME_COL[biomeAt(seed, x, z, h)], shade = 0.9 + 0.1 * Math.sin(x * 0.7) * Math.cos(z * 0.6);
    col.set([c[0] * shade, c[1] * shade, c[2] * shade], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })); ground.userData.world = true; ground.name = 'ground';
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2b6f8c, transparent: true, opacity: 0.82 }));
  sea.position.y = 0.05; sea.userData.world = true;
  scene.add(ground, sea);
  // instanced resource nodes: trees = trunk + canopy, rocks, bushes
  const byKind = { tree: [], rock: [], bush: [] }; for (const n of G.world.nodes) byKind[n.kind].push(n);
  const mk = (g, m, list) => { const im = new THREE.InstancedMesh(g, m, list.length); im.userData.world = true; scene.add(im); return im; };
  inst = {
    trunk: mk(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0), new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), byKind.tree),
    canopy: mk(new THREE.ConeGeometry(1.5, 3.6, 7).translate(0, 3.6, 0), new THREE.MeshLambertMaterial({ color: 0x2f6a2c }), byKind.tree),
    rock: mk(new THREE.DodecahedronGeometry(0.9, 0).translate(0, 0.4, 0), new THREE.MeshLambertMaterial({ color: 0x8a8680, flatShading: true }), byKind.rock),
    bush: mk(new THREE.IcosahedronGeometry(0.75, 0).translate(0, 0.55, 0), new THREE.MeshLambertMaterial({ color: 0x4f8a3a, flatShading: true }), byKind.bush),
  };
  inst.lists = byKind; refreshNodes();
  ghost = new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 0.3).translate(0, 1.1, 0), new THREE.MeshBasicMaterial({ color: 0x8fe08a, transparent: true, opacity: 0.45 }));
  ghost.visible = false; ghost.userData.world = true; scene.add(ghost);
  for (const m of [...fireMeshes.values(), ...wallMeshes.values(), ...wolfMeshes.values()]) scene.remove(m);
  fireMeshes.clear(); wallMeshes.clear(); wolfMeshes.clear();
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function refreshNodes() {
  const set = (im, list, scaleOf) => { list.forEach((n, i) => { const k = n.hp > 0 ? scaleOf(n) : 0.0001; _q.setFromAxisAngle(_up, n.id * 1.7); _s.set(k, k, k); _p.set(n.x, n.y - 0.1, n.z); im.setMatrixAt(i, _m.compose(_p, _q, _s)); }); im.instanceMatrix.needsUpdate = true; };
  const size = (n) => 0.8 + ((n.id * 37) % 10) / 20;
  set(inst.trunk, inst.lists.tree, size); set(inst.canopy, inst.lists.tree, size); set(inst.rock, inst.lists.rock, size); set(inst.bush, inst.lists.bush, size);
}
function syncStructures() {
  for (const s of G.structures) {
    const key = `${s.kind}:${s.x}:${s.z}`, map = s.kind === 'campfire' ? fireMeshes : wallMeshes; if (map.has(key)) continue;
    const y = heightAt(G.seed, s.x, s.z); let m;
    if (s.kind === 'campfire') {
      m = new THREE.Group(); const stones = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.15, 5, 10).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x77736c }));
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 7).translate(0, 0.45, 0), new THREE.MeshBasicMaterial({ color: 0xffa040 }));
      const light = new THREE.PointLight(0xff9a40, 18, 14, 1.6); light.position.y = 1; m.add(stones, flame, light); m.userData.flame = flame; m.userData.light = light; tintFire(m);
    } else m = new THREE.Mesh(new THREE.BoxGeometry(2, 2.2, 0.3).translate(0, 1.1, 0), new THREE.MeshLambertMaterial({ color: 0x8a6440 }));
    m.position.set(s.x, y, s.z); m.rotation.y = s.rot || 0; scene.add(m); map.set(key, m);
  }
}
function syncWolves() {
  const alive = new Set(G.wolves.map((w) => w.id));
  for (const [id, m] of wolfMeshes) if (!alive.has(id)) { scene.remove(m); wolfMeshes.delete(id); }
  for (const w of G.wolves) {
    let m = wolfMeshes.get(w.id);
    if (!m) {
      m = new THREE.Group(); const mat = new THREE.MeshLambertMaterial({ color: 0x4a4a52 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.2), mat); body.position.y = 0.6;
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 5).rotateX(Math.PI / 2), mat); head.position.set(0, 0.8, 0.75);
      const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.05), new THREE.MeshBasicMaterial({ color: 0xffe066 })); eyes.position.set(0, 0.88, 0.62);
      m.add(body, head, eyes); scene.add(m); wolfMeshes.set(w.id, m);
    }
    const y = heightAt(G.seed, w.x, w.z); m.rotation.y = Math.atan2(G.player.x - w.x, G.player.z - w.z); m.position.set(w.x, Math.max(0, y), w.z);
  }
}

// ------------------------------------------------------------ sky / time of day
const SKY_DAY = new THREE.Color(0x9cc4d8), SKY_DUSK = new THREE.Color(0xd8895a), SKY_NIGHT = new THREE.Color(0x0b1424);
function lightFor(dt) {
  const k = dayPhase(G), a = (k - 0.25) * Math.PI * 2, elev = Math.sin(a + Math.PI / 2);   // noon at 0.5
  const day = Math.max(0, Math.min(1, (Math.cos((k - 0.5) * Math.PI * 2) + 0.35) / 1.0));
  const glow = Math.max(0, 1 - Math.abs(k - 0.77) / 0.06, 1 - Math.abs(k - 0.24) / 0.05);   // sunset ~18:30, sunrise ~05:45
  const c = new THREE.Color().copy(SKY_NIGHT).lerp(SKY_DAY, day).lerp(SKY_DUSK, glow * 0.7);
  scene.background = c; scene.fog.color.copy(c);
  sun.intensity = 0.15 + 1.6 * day; hemi.intensity = 0.25 + 0.75 * day;
  sun.position.set(G.player.x + Math.cos(a) * 80, 20 + Math.max(0, elev) * 90, G.player.z + 40); sun.target.position.set(G.player.x, 0, G.player.z);
  for (const m of fireMeshes.values()) { const f = m.userData.flame; f.scale.y = 0.85 + Math.sin(performance.now() * 0.02 + m.position.x) * 0.15; }
}

// ------------------------------------------------------------ input
const TOUCH = matchMedia('(pointer: coarse)').matches || !!new URLSearchParams(location.search).get('touch');   // phones/tablets: on-screen stick + buttons instead of pointer lock
canvas.addEventListener('click', () => { if (TOUCH || !G || ended || !$('#panel').hidden) return; if (document.pointerLockElement !== canvas) canvas.requestPointerLock(); else primary(); });
addEventListener('mousemove', (e) => { if (document.pointerLockElement !== canvas) return; yaw -= e.movementX * 0.0025; pitch = Math.max(-1.4, Math.min(1.4, pitch - e.movementY * 0.0025)); });
addEventListener('keydown', (e) => { keys.add(e.code); action(e.code); });
function action(code) {
  if (!G || ended) return;
  const e = { code };
  if (e.code === 'KeyE') gatherNearest();
  if (e.code === 'KeyF') toast(tr(drink(G).ok ? '물을 마셨다 (+25)' : '물가에서만 마실 수 있다'));
  if (e.code === 'KeyQ') { const f = ['cooked', 'berry', 'meat'].find((k) => G.inv[k] > 0); toast(f && eat(G, f).ok ? tr('{i} 먹음', { i: iname(f) }) : tr('먹을 것이 없다')); }
  if (e.code === 'KeyC') openCraft();
  if (e.code === 'KeyB') { const opts = ['campfire', 'wall'].filter((k) => G.inv[k] > 0); buildKind = opts.length ? opts[(opts.indexOf(buildKind) + 1) % (opts.length + 1)] || null : null; if (!opts.length) toast(tr('지을 것이 없다 — C 로 만들기')); }
  if (e.code === 'KeyR') buildRot = buildRot ? 0 : Math.PI / 2;
  if (e.code === 'Escape') buildKind = null;
}
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// ------------------------------------------------------------ touch (phones): left half = move stick, right half = drag to look, tap = act
const stick = { f: 0, r: 0 };
if (TOUCH) {
  document.body.classList.add('touch');
  const pad = document.createElement('div'); pad.id = 'tpad';
  pad.innerHTML = `<div class="knob" hidden><i></i></div><div class="btns">
    ${[['KeyE', '✋', '채집·공격'], ['KeyF', '💧', '물'], ['KeyQ', '🍖', '먹기'], ['KeyC', '🛠️', '제작'], ['KeyB', '🧱', '짓기'], ['KeyR', '↻', '회전']].map(([k, ic, t]) => `<button data-k="${k}" aria-label="${tr(t)}">${ic}<small>${tr(t)}</small></button>`).join('')}</div>`;
  document.body.appendChild(pad);
  const knob = pad.querySelector('.knob'), dot = knob.querySelector('i');
  let moveId = null, lookId = null, ox = 0, oy = 0, lx = 0, ly = 0, t0 = 0, travel = 0;
  canvas.addEventListener('pointerdown', (e) => {
    if (!G || ended || !$('#panel').hidden) return;
    if (e.clientX < innerWidth / 2 && moveId == null) { moveId = e.pointerId; ox = e.clientX; oy = e.clientY; knob.hidden = false; knob.style.left = ox + 'px'; knob.style.top = oy + 'px'; dot.style.transform = ''; }
    else if (lookId == null) { lookId = e.pointerId; lx = e.clientX; ly = e.clientY; t0 = performance.now(); travel = 0; }
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerId === moveId) {
      const dx = e.clientX - ox, dy = e.clientY - oy, R = 56, L = Math.min(R, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      stick.r = (Math.cos(a) * L) / R; stick.f = -(Math.sin(a) * L) / R; dot.style.transform = `translate(${Math.cos(a) * L}px, ${Math.sin(a) * L}px)`;
    } else if (e.pointerId === lookId) {
      const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; travel += Math.abs(dx) + Math.abs(dy);
      yaw -= dx * 0.006; pitch = Math.max(-1.4, Math.min(1.4, pitch - dy * 0.006));
    }
  });
  const up = (e) => {
    if (e.pointerId === moveId) { moveId = null; stick.f = stick.r = 0; knob.hidden = true; }
    if (e.pointerId === lookId) { lookId = null; if (performance.now() - t0 < 250 && travel < 12 && G && !ended && $('#panel').hidden) primary(); }   // a quick tap acts (gather / attack / place)
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  for (const b of pad.querySelectorAll('[data-k]')) b.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (b.dataset.k === 'KeyE') { if (G && !ended && $('#panel').hidden) primary(); } else action(b.dataset.k); });
}

function primary() {
  if (buildKind) { const t = aimPoint(); if (t && place(G, buildKind, t.x, t.z, buildRot).ok) { toast(tr('{i} 설치', { i: iname(buildKind) })); syncStructures(); fx.burst({ x: snap(t.x), y: heightAt(G.seed, snap(t.x), snap(t.z)) + 0.2, z: snap(t.z) }, 'dust', { count: 0.8 }); if (!(G.inv[buildKind] > 0)) buildKind = null; } else toast(tr('여기에는 놓을 수 없다')); return; }
  const w = G.wolves.filter((x) => Math.hypot(x.x - G.player.x, x.z - G.player.z) < 2.4).sort((a, b) => Math.hypot(a.x - G.player.x, a.z - G.player.z) - Math.hypot(b.x - G.player.x, b.z - G.player.z))[0];
  if (w) { const hp0 = w.hp, r = attack(G, w); if (r.killed) toast(tr('늑대를 쓰러뜨렸다 (+날고기 2)')); if (r.ok) attackFx(w, hp0 - w.hp, r.killed); return; }
  gatherNearest();
}
function gatherNearest() {
  const n = nearestNode(G); if (!n) return;
  const r = gather(G, n); if (r.drop) { toast('+ ' + Object.entries(r.drop).map(([k, v]) => `${iname(k)} ${v}`).join(', ')); refreshNodes(); }
  if (r.ok) gatherFx(n, r);
}
function gatherFx(n, r) {
  const at = { x: n.x, y: n.y + (n.kind === 'tree' ? 1.3 : 0.6), z: n.z };
  fx.hit(at, { type: 'light', color: NODE_FX[n.kind] });
  if (r.drop) { fx.itemDrop(at); fx.burst(at, n.kind === 'bush' ? 'heal' : 'dust', { count: 0.6 }); }
}
function attackFx(w, dmg, killed) {
  const at = { x: w.x, y: Math.max(0, heightAt(G.seed, w.x, w.z)) + 0.7, z: w.z };
  fx.hit(at, { type: dmg >= 15 ? 'heavy' : 'normal', color: '#ff8a6a' });
  fx.damageNumber(at, dmg, { critical: !!killed });
  if (killed) { fx.death(at, { type: 'enemy', color: '#4a4a52' }); fx.itemDrop(at, { color: '#e07a6a' }); }
}
const ray = new THREE.Raycaster();
function aimPoint() {
  const ground = scene.getObjectByName('ground'); ray.setFromCamera({ x: 0, y: 0 }, camera); ray.far = 9;
  const hit = ray.intersectObject(ground)[0]; return hit ? { x: hit.point.x, z: hit.point.z } : null;
}

// ------------------------------------------------------------ HUD and panels
function toast(t) { msgs.push({ t, at: performance.now() }); if (msgs.length > 5) msgs.shift(); }
function hud() {
  const P = G.player, bar = (ic, v, c) => `<div class="bar"><span>${ic}</span><span class="t"><i style="width:${Math.max(0, v)}%;background:${c}"></i></span></div>`;
  $('#bars').innerHTML = bar('❤️', P.hp, 'var(--hp)') + bar('🍖', P.hunger, 'var(--food)') + bar('💧', P.thirst, 'var(--water)') + bar('🔥', P.warmth, 'var(--warm)') + bar('⚡', P.stamina, 'var(--stam)');
  const k = dayPhase(G), hh = Math.floor((k * 24 + 0) % 24), mm = Math.floor(((k * 24) % 1) * 60);
  $('#clock').textContent = `${tr('{d}일째', { d: G.day })} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${isNight(G) ? tr('🌙 밤 — 늑대 주의') : '☀️'}${nearFire(G) ? tr(' · 🔥 따뜻함') : ''}`;
  const n = nearestNode(G), wolfNear = G.wolves.some((w) => Math.hypot(w.x - P.x, w.z - P.z) < 2.4);
  $('#hint').textContent = buildKind ? tr('{i} 짓기 — 클릭 설치 · R 회전 · B 바꾸기 · Esc 그만', { i: iname(buildKind) }) : wolfNear ? tr('클릭: 공격') : n ? `E: ${tr({ tree: '나무 베기', rock: '돌 캐기', bush: '열매 따기' }[n.kind])} (${NODE[n.kind].hp - n.hp + 1}/${NODE[n.kind].hp})` : canDrink(G) ? tr('F: 물 마시기') : TOUCH ? '' : document.pointerLockElement !== canvas ? tr('화면을 클릭하면 둘러볼 수 있습니다') : '';
  const shown = Object.entries(G.inv).filter(([, v]) => v > 0);
  $('#hotbar').innerHTML = shown.map(([k, v]) => `<div class="slot ${buildKind === k ? 'sel' : ''}"><b>${v}</b>${iname(k)}</div>`).join('') || `<div class="slot">${tr('빈손')}</div>`;
  const now = performance.now(); msgs = msgs.filter((m) => now - m.at < 3500);
  $('#log').innerHTML = msgs.map((m) => `<div>${m.t}</div>`).join('');
}
function panel(html) { const p = $('#panel'); p.hidden = false; p.innerHTML = `<div class="card">${html}</div>`; if (document.pointerLockElement) document.exitPointerLock(); return p; }
function closePanel() { $('#panel').hidden = true; }
function openCraft() {
  if ($('#panel').hidden) fx.clear();   // opening the panel pauses the game
  const need = (r) => Object.entries(RECIPES[r].need).map(([k, v]) => `${iname(k)} ${G.inv[k] || 0}/${v}`).join(' · ');
  const p = panel(`<h2>${tr('제작')}</h2><p>${tr('필요한 재료가 있으면 만들 수 있습니다. 도구는 하나씩, 고기는 모닥불 옆에서.')}</p><div class="recipes">${Object.keys(RECIPES).map((r) => {
    const okFire = !RECIPES[r].nearFire || nearFire(G), ok = okFire && Object.entries(RECIPES[r].need).every(([k, v]) => (G.inv[k] || 0) >= v) && !(ITEMS[r].tool && G.inv[r]);
    return `<div class="recipe"><div><b>${iname(r)}</b><br/><small>${need(r)}${RECIPES[r].nearFire ? tr(' · 모닥불 옆') : ''}${ITEMS[r].tool ? tr(' · 공격 {n}', { n: ITEMS[r].dmg }) : ''}</small></div><button class="btn" data-craft="${r}" ${ok ? '' : 'disabled'}>${tr('만들기')}</button></div>`; }).join('')}</div>
    <div class="row"><button class="btn primary" data-close>${tr('닫기 (C)')}</button></div>`);
  p.querySelectorAll('[data-craft]').forEach((b) => (b.onclick = () => { const id = b.dataset.craft, r = craft(G, id); toast(r.ok ? tr('{i} 제작', { i: iname(id) }) : tr('재료가 부족하다')); openCraft();
    if (r.ok) { if (ITEMS[id].tool) fx.levelUp(centre(-60), { text: iname(id) }); else fx.reward(centre(-60), `+1 ${iname(id)}`); } }));
  p.querySelector('[data-close]').onclick = closePanel;
  const k = (e) => { if (e.code === 'KeyC' || e.code === 'Escape') { removeEventListener('keydown', k); closePanel(); } }; setTimeout(() => addEventListener('keydown', k), 0);
}

function title() {
  fx.clear(); ended = false; const saved = store.get(SAVE);
  const p = panel(`<h1>SURVIVAL WORLD</h1><p>${tr('기술 프로토타입 · 시드로 만들어지는 섬에서 살아남으세요. 나무·돌·열매를 모아 도구와 모닥불을 만들고, 밤에는 불 곁에서 늑대를 피하세요.')}</p>
    <p class="keys">${TOUCH ? tr('왼쪽 손가락 이동(끝까지 밀면 달리기) · 오른쪽 끌어서 둘러보기 · 오른쪽 짧게 탭 채집/공격/설치 · 아래 버튼 물·먹기·제작·짓기') : tr('클릭 둘러보기 · WASD 이동 · Shift 달리기 · E 채집 · 클릭 공격/채집 · F 물 마시기(물가) · Q 먹기 · C 제작 · B 짓기(R 회전)')}</p>
    <div class="row"><button class="btn primary" data-new>${tr('새 섬')}</button>${saved ? `<button class="btn" data-resume>${tr('이어 하기')}</button>` : ''}<button class="btn" data-shop>${tr('PP 상점')}</button><button class="btn" data-lang>${getLang() === 'en' ? '한국어' : 'English'}</button><input id="seed" placeholder="${tr('섬 시드 (숫자)')}" inputmode="numeric" /></div>`);
  p.querySelector('[data-new]').onclick = () => { const v = +$('#seed').value; start(newGame(Number.isFinite(v) && v > 0 ? v >>> 0 : (Date.now() % 1e9) >>> 0)); };
  p.querySelector('[data-shop]').onclick = () => shop.open();
  p.querySelector('[data-lang]').onclick = () => { setLang(getLang() === 'en' ? 'ko' : 'en'); title(); };
  const r = p.querySelector('[data-resume]'); if (r) r.onclick = () => { try { start(load(saved)); } catch { toast(tr('저장을 읽지 못했습니다')); start(newGame(1)); } };
}
function start(g) {
  G = g; ended = false; buildKind = null; closePanel(); fx.clear(); fxHp = null; fxHurt = 0; fxDay = G.day; $('#hud').hidden = false; buildWorld(); syncStructures(); portal.levelStart(1);
  yaw = 0; pitch = -0.05; toast(tr('{d}일째 — 섬 #{s}', { d: G.day, s: G.seed }));
}
function died() {
  fx.death(centre(), { type: 'player', color: '#c0392b' });
  ended = true; store.set(SAVE, ''); cloud.push(); const P = G.player, days = G.day - 1 + dayPhase(G);
  const grade = days >= 5 ? 'S' : days >= 3 ? 'A' : days >= 2 ? 'B' : days >= 1 ? 'C' : 'D';
  const rp = portal.result({ level: 1, score: Math.round(days * 100 + G.kills * 20), grade, mode: `seed ${G.seed}`, seconds: Math.round(G.time - DAY * 0.25), clear: false });
  const p = panel(`<h2>${tr('쓰러졌다')}</h2><p>${tr('{d}일째 · 생존 {n}일 · 늑대 {k}마리 · 등급 {g}', { d: G.day, n: days.toFixed(1), k: G.kills, g: grade })}${portal.embedded && rp ? ` · +${rp} RP` : ''}</p>
    <p>${tr('{c}에 쓰러졌습니다.', { c: tr(P.hunger <= 0 ? '굶주림' : P.thirst <= 0 ? '목마름' : P.warmth <= 0 ? '추위' : '늑대') })}</p><div class="row"><button class="btn primary" data-again>${tr('처음으로')}</button></div>`);
  p.querySelector('[data-again]').onclick = title;
}

// ------------------------------------------------------------ loop
let prev = performance.now(), hudT = 0;
function frame(now) {
  requestAnimationFrame(frame);
// ?debug=1: hooks for automated browser tests (teleport, time) — not used by the game itself
if (q.get('debug')) window.__sw = { G: () => G, primary, gatherNearest, openCraft, setBuild: (k) => { buildKind = k; }, aim: (p) => { pitch = p; }, turn: (y) => { yaw = y; } };
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  if (G && !ended && $('#panel').hidden) {
    const P = G.player, sprint = (keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.f, stick.r) > 0.95) && P.stamina > 5;
    let f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), r = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), gain = 1;
    if (!f && !r && Math.hypot(stick.f, stick.r) > 0.15) { f = stick.f; r = stick.r; gain = Math.min(1, Math.hypot(f, r)); }   // touch stick: analog
    if (f || r) { const sp = (sprint ? 7 : 4.2) * dt * gain, L = Math.hypot(f, r); movePlayer(G, ((-Math.sin(yaw) * f + Math.cos(yaw) * r) / L) * sp, ((-Math.cos(yaw) * f - Math.sin(yaw) * r) / L) * sp); }
    step(G, dt, { sprinting: sprint && (f || r) });
    hurtFx();
    syncWolves();
    if (!G.player.alive) died();
    if (now - lastSave > 10000) { store.set(SAVE, save(G)); lastSave = now; if (now - lastCloud > 60000) { lastCloud = now; cloud.push(); } }
  }
  if (G) {
    const P = G.player, y = Math.max(0.3, heightAt(G.seed, P.x, P.z)) + 1.7;
    camera.position.set(P.x, y, P.z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); lightFor(dt);
    if (buildKind && ghost) { const t = aimPoint(); ghost.visible = !!t; if (t) { ghost.position.set(snap(t.x), heightAt(G.seed, snap(t.x), snap(t.z)), snap(t.z)); ghost.rotation.y = buildRot; ghost.material.color.set(canPlace(G, buildKind, t.x, t.z) ? 0x8fe08a : 0xe08a8a); ghost.scale.set(buildKind === 'wall' ? 1 : 0.6, buildKind === 'wall' ? 1 : 0.3, buildKind === 'wall' ? 1 : 3); } }
    else if (ghost) ghost.visible = false;
    if ((hudT -= dt) <= 0) { hudT = 0.1; hud(); }
  }
  renderer.render(scene, camera);
}
/** Red vignette when hp drops: a bite (or raw meat) at once, slow hunger / thirst / cold drain every 3 hp. Reads G only. */
function hurtFx() {
  const hp = G.player.hp;
  if (fxHp != null && hp < fxHp) {
    const d = fxHp - hp;
    if (d >= 3) { fx.vignette({ color: '#a00', strength: Math.min(0.8, 0.35 + d * 0.04), duration: 650 }); fx.shake({ intensity: 0.22 }); fx.damageNumber(centre(40), Math.round(d), { color: '#ff6a5a' }); }
    else if ((fxHurt += d) >= 3) { fxHurt = 0; fx.vignette({ color: '#a00', strength: 0.25, duration: 500 }); }
  }
  fxHp = hp;
  if (G.day > fxDay) { if (fxDay) fx.levelUp(centre(-120), { text: tr('{d}일째', { d: G.day }) }); fxDay = G.day; }
}
// regrowth is detected by comparing hp against what was drawn
setInterval(() => { if (!G) return; let changed = false; for (const n of G.world.nodes) { const v = n.hp > 0 ? 1 : 0; if (n._drawn !== v) { n._drawn = v; changed = true; } } if (changed) refreshNodes(); }, 1000);

// a world to look at behind the title, then the title
const q = new URLSearchParams(location.search);
G = newGame(+q.get('seed') || 2026); buildWorld(); yaw = Math.PI * 0.8; pitch = -0.12;
if (q.get('seed')) start(newGame(+q.get('seed') >>> 0)); else { title(); cloud.pull().then((changed) => { if (changed && document.querySelector('#panel:not([hidden]) [data-new]')) title(); }); }   // still on the title: show 이어 하기
requestAnimationFrame(frame);
// ?debug=1: hooks for automated browser tests (teleport, time) — not used by the game itself
if (q.get('debug')) window.__sw = { G: () => G, primary, gatherNearest, openCraft, setBuild: (k) => { buildKind = k; }, aim: (p) => { pitch = p; }, turn: (y) => { yaw = y; } };
if (q.get('debug')) window.__fx = fx;
