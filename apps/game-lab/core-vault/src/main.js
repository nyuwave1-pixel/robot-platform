// CORE VAULT — screen, input and the frame loop. Rules live in logic.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { setupFloor, canStand, lineOfSight, score, grade, CELL, FLOORS, HEARTS, CORE_PICK, GATE_REACH, PULSE, PLAYER_R } from './logic.js';
import { WALL, POOL } from './generator.js';
import { createPortal } from './portal.js';

const SLUG = 'core-vault', VERSION = '0.1.0';
const portal = createPortal(SLUG); portal.captureErrors(VERSION);
const PALETTE = {   // BitPark's own colours per floor theme: wall, floor, fog, light
  ancient: [0x6b6153, 0x2e2a25, 0x0d0b09, 0xffc27a], frost: [0x8aa6c1, 0x26323f, 0x070b12, 0x9fd8ff],
  verdant: [0x5d7a4f, 0x23301f, 0x070d06, 0xc9ff9a], molten: [0x7a4636, 0x2a1713, 0x120604, 0xff8a4a], grim: [0x585466, 0x1d1b24, 0x060509, 0xc8a8ff],
};
const WALL_H = 3.2, EYE = 1.55, WALK = 3.4, RUN = 5.4;
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- renderer
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 80);
camera.rotation.order = 'YXZ';
const lamp = new THREE.PointLight(0xffffff, 14, 12, 1.8); camera.add(lamp); scene.add(camera);
scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x201810, 0.35));
const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- surfaces: drawn in code (no image files), tinted per theme
function stoneTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  let seed = kind === 'wall' ? 7 : 13; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, 256, 256);
  const rows = kind === 'wall' ? 8 : 4, cols = kind === 'wall' ? 4 : 4, h = 256 / rows, w = 256 / cols;
  for (let r = 0; r < rows; r++) for (let k = -1; k < cols; k++) {
    const x = k * w + (kind === 'wall' && r % 2 ? w / 2 : 0), v = 150 + rnd() * 70;
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x + 3, r * h + 3, w - 6, h - 6);
    for (let i = 0; i < 30; i++) { const a = 110 + rnd() * 120; g.fillStyle = `rgba(${a},${a},${a},.35)`; g.fillRect(x + 3 + rnd() * (w - 8), r * h + 3 + rnd() * (h - 8), 2 + rnd() * 5, 2 + rnd() * 4); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const TEX = { wall: stoneTexture('wall'), floor: stoneTexture('floor') };

// ---------------------------------------------------------------- models (KayKit skeletons, CC0)
const gltf = new GLTFLoader();
const MODELS = {};
const loadModel = (k, url) => gltf.loadAsync(url).then((g) => { MODELS[k] = g; });
const modelsReady = Promise.all([loadModel(1, 'assets/skeleton_minion.glb'), loadModel(2, 'assets/skeleton_warrior.glb')]).catch((e) => { portal.reportError(e, VERSION); });

// ---------------------------------------------------------------- state
let S = null;              // current floor run
let world = null;          // THREE.Group of the floor
let running = false, last = 0;
const input = { f: 0, s: 0, run: false, yaw: 0, pitch: 0 };

function buildWorld(F) {
  if (world) { scene.remove(world); world.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); }); }
  world = new THREE.Group(); scene.add(world);
  const [wallC, floorC, fogC, lightC] = PALETTE[F.theme];
  scene.background = new THREE.Color(fogC); scene.fog = new THREE.Fog(fogC, 4, 26); lamp.color.set(lightC);
  const { d } = F;
  const walls = [], floors = [], pools = [];
  for (let y = 0; y < d.H; y++) for (let x = 0; x < d.W; x++) {
    const g = d.grid[y * d.W + x]; if (!g) continue;
    const p = [(x - d.W / 2 + 0.5) * CELL, (y - d.H / 2 + 0.5) * CELL];
    (g === WALL ? walls : g === POOL ? pools : floors).push(p);
  }
  const inst = (geo, mat, list, yOf) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D();
    list.forEach(([x, z], i) => { o.position.set(x, yOf, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    world.add(m); return m;
  };
  inst(new THREE.BoxGeometry(CELL, WALL_H, CELL), new THREE.MeshStandardMaterial({ color: wallC, map: TEX.wall, roughness: 0.9 }), walls, WALL_H / 2);
  inst(new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: floorC, map: TEX.floor, roughness: 1 }), [...floors, ...pools], 0);
  inst(new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2fb8ff, emissive: 0x0a3a66, transparent: true, opacity: 0.8 }), pools, 0.02);
  inst(new THREE.PlaneGeometry(CELL, CELL).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: wallC, roughness: 1 }), [...floors, ...pools], WALL_H);
  // Bit Cores
  const coreGeo = new THREE.OctahedronGeometry(0.28), coreMat = new THREE.MeshStandardMaterial({ color: 0x6ff7ff, emissive: 0x18d6ff, emissiveIntensity: 1.6 });
  F.coreMeshes = F.cores.map((c) => {
    const m = new THREE.Mesh(coreGeo, coreMat); m.position.set(c.x, 1.1, c.z);
    const l = new THREE.PointLight(0x5ff0ff, 5, 5, 2); m.add(l); world.add(m); return m;
  });
  // Vault gate: a ring that lights up when every core is in
  F.gateMesh = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 12, 40), new THREE.MeshStandardMaterial({ color: 0x555566, emissive: 0x000000 }));
  F.gateMesh.position.set(F.gate.x, 1.3, F.gate.z); world.add(F.gateMesh);
  // Sentries
  F.mobs = F.sentries.map((s, i) => {
    const src = MODELS[s.tier >= 2 ? 2 : 1];
    const root = src ? cloneSkinned(src.scene) : new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1, 4, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd }));
    root.position.set(s.x, 0, s.z); world.add(root);
    const mix = src ? new THREE.AnimationMixer(root) : null;
    const clip = (n) => src?.animations.find((a) => a.name === n);
    const play = (n) => { if (!mix || !clip(n)) return; mix.stopAllAction(); mix.clipAction(clip(n)).play(); };
    play('Skeletons_Idle');
    const speed = 1.6 + F.floor * 0.25 + (s.tier >= 2 ? 0.4 : 0);
    return { root, mix, play, home: { x: s.x, z: s.z }, x: s.x, z: s.z, speed, stun: 0, mode: 'idle', wander: i * 1.7 };
  });
}

// ---------------------------------------------------------------- floor flow
function startFloor(n) {
  const F = setupFloor(n);
  Object.assign(F, { hearts: HEARTS, got: 0, t: 0, pulseCd: 0, hurt: 0, px: F.start.x, pz: F.start.z, over: false });
  S = F; buildWorld(F);
  // face the most open of the four directions, so the first view is a room, not a wall
  input.pitch = 0; input.yaw = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((y) => {
    let n = 0; while (n < 30 && canStand(F.d, F.px - Math.sin(y) * n * 0.4, F.pz - Math.cos(y) * n * 0.4)) n++; return [n, y];
  }).sort((a, b) => b[0] - a[0])[0][1];
  portal.levelStart(n);
  hud(); $('#overlay').hidden = true; running = true; last = performance.now();
}

function endFloor(cleared) {
  running = false; S.over = true;
  const sec = Math.round(S.t), run = { floor: S.floor, cores: S.got, seconds: sec, hearts: S.hearts, cleared };
  const sc = cleared ? score(run) : 0, g = grade(run);
  portal.result({ level: S.floor, score: sc, grade: g, mode: `floor-${S.floor}`, seconds: sec, clear: cleared, proof: null });
  const best = Math.max(+localStorage.getItem(`${SLUG}-best`) || 0, cleared ? S.floor : 0); localStorage.setItem(`${SLUG}-best`, best);
  document.exitPointerLock?.();
  showOverlay(cleared ? `FLOOR ${S.floor} CLEAR` : 'SIGNAL LOST',
    cleared ? `점수 ${sc.toLocaleString()} · 등급 ${g} · ${sec}초 · 남은 하트 ${S.hearts}` : `코어 ${S.got}/${S.cores.length} · ${sec}초`,
    cleared && S.floor < FLOORS ? [['다음 층', () => startFloor(S.floor + 1)], ['다시', () => startFloor(S.floor)]] : [['다시', () => startFloor(S.floor)], ['1층부터', () => startFloor(1)]]);
}

function showOverlay(title, text, buttons) {
  $('#ov-t').textContent = title; $('#ov-p').textContent = text;
  const box = $('#ov-b'); box.replaceChildren(...buttons.map(([label, fn], i) => {
    const b = document.createElement('button'); b.textContent = label; b.className = i ? 'ghost' : '';
    b.onclick = () => { fn(); lockPointer(); }; return b;
  }));
  $('#overlay').hidden = false; box.firstChild?.focus();
}

// ---------------------------------------------------------------- frame
function step(dt) {
  const F = S; F.t += dt; F.pulseCd = Math.max(0, F.pulseCd - dt); F.hurt = Math.max(0, F.hurt - dt);
  // player
  const sp = input.run ? RUN : WALK, sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
  let mx = (-sin * input.f + cos * input.s), mz = (-cos * input.f - sin * input.s); const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const nx = F.px + mx * sp * dt, nz = F.pz + mz * sp * dt;
  if (canStand(F.d, nx, F.pz)) F.px = nx;   // per axis, so you slide along walls
  if (canStand(F.d, F.px, nz)) F.pz = nz;
  camera.position.set(F.px, EYE + (len ? Math.sin(F.t * (input.run ? 13 : 9)) * 0.04 : 0), F.pz);
  camera.rotation.set(input.pitch, input.yaw, 0);
  // cores
  F.coreMeshes.forEach((m, i) => {
    if (!m.visible) return; m.rotation.y += dt * 1.8; m.position.y = 1.1 + Math.sin(F.t * 2 + i) * 0.1;
    if (Math.hypot(m.position.x - F.px, m.position.z - F.pz) < CORE_PICK) { m.visible = false; F.got++; flash('#5ff0ff'); beep(880, 0.12); hud(); }
  });
  const open = F.got === F.cores.length;
  F.gateMesh.rotation.z += dt * (open ? 2 : 0.3);
  F.gateMesh.material.emissive.set(open ? 0x7a5cff : 0x000000);
  if (open && Math.hypot(F.gate.x - F.px, F.gate.z - F.pz) < GATE_REACH) { beep(660, 0.3); return endFloor(true); }
  // sentries
  for (const m of F.mobs) {
    m.mix?.update(dt);
    if (m.stun > 0) { m.stun -= dt; if (m.stun <= 0) { m.mode = 'idle'; m.play('Skeletons_Idle'); } continue; }
    const dx = F.px - m.x, dz = F.pz - m.z, dist = Math.hypot(dx, dz);
    const sees = dist < 9 && lineOfSight(F.d, m.x, m.z, F.px, F.pz);
    let tx = 0, tz = 0, v = 0;
    if (sees) { tx = dx / dist; tz = dz / dist; v = m.speed; if (m.mode !== 'chase') { m.mode = 'chase'; m.play('Skeletons_Walking'); } }
    else {
      m.wander += dt * 0.5; const gx = m.home.x + Math.cos(m.wander) * 1.4 - m.x, gz = m.home.z + Math.sin(m.wander * 1.3) * 1.4 - m.z, gl = Math.hypot(gx, gz);
      if (gl > 0.2) { tx = gx / gl; tz = gz / gl; v = 0.9; }
      if (m.mode !== 'patrol') { m.mode = 'patrol'; m.play('Skeletons_Walking'); }
    }
    const ax = m.x + tx * v * dt, az = m.z + tz * v * dt;
    if (canStand(F.d, ax, m.z, 0.3)) m.x = ax; if (canStand(F.d, m.x, az, 0.3)) m.z = az;
    m.root.position.set(m.x, 0, m.z); if (v) m.root.rotation.y = Math.atan2(tx, tz);
    if (dist < PLAYER_R + 0.45 && F.hurt <= 0) {
      F.hearts--; F.hurt = 1.5; flash('#ff3b5c'); beep(140, 0.25); hud();
      const kx = F.px + (dx / (dist || 1)) * 0.9, kz = F.pz + (dz / (dist || 1)) * 0.9;
      if (canStand(F.d, kx, kz)) { F.px = kx; F.pz = kz; }
      if (F.hearts <= 0) return endFloor(false);
    }
  }
  if (Math.floor(F.t * 4) !== Math.floor((F.t - dt) * 4)) hud();
}

function pulse() {
  if (!running || S.pulseCd > 0) return;
  S.pulseCd = PULSE.cooldown; flash('#a98bff'); beep(320, 0.2);
  for (const m of S.mobs) if (Math.hypot(m.x - S.px, m.z - S.pz) < PULSE.radius) { m.stun = PULSE.stun; m.mode = 'stun'; m.play('Hit_A'); }
  hud();
}

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (running && !document.hidden) step(dt);
  renderer.render(scene, camera);
  if (S) drawMap();
}

// ---------------------------------------------------------------- HUD, minimap, feedback
function hud() {
  if (!S) return;
  $('#h-floor').textContent = `FLOOR ${S.floor}/${FLOORS}`;
  $('#h-hearts').textContent = '♥'.repeat(Math.max(0, S.hearts)) + '♡'.repeat(Math.max(0, HEARTS - S.hearts));
  $('#h-cores').textContent = `CORE ${S.got}/${S.cores.length}`;
  $('#h-time').textContent = `${Math.floor(S.t)}s`;
  $('#h-pulse').textContent = S.pulseCd > 0 ? `PULSE ${Math.ceil(S.pulseCd)}s` : 'PULSE READY';
  $('#h-pulse').classList.toggle('ready', S.pulseCd <= 0);
  $('#h-hint').textContent = S.got === S.cores.length ? '게이트가 열렸습니다 — 보라색 링으로' : '';
}
const map = $('#map'), mctx = map.getContext('2d');
function drawMap() {
  const { d } = S, s = Math.min(map.width / d.W, map.height / d.H);
  mctx.clearRect(0, 0, map.width, map.height);
  mctx.fillStyle = 'rgba(255,255,255,.13)';
  for (let y = 0; y < d.H; y++) for (let x = 0; x < d.W; x++) if (d.walkable[y * d.W + x]) mctx.fillRect(x * s, y * s, s, s);
  const dot = (wx, wz, c, r) => { mctx.fillStyle = c; mctx.beginPath(); mctx.arc((wx / CELL + d.W / 2) * s, (wz / CELL + d.H / 2) * s, r, 0, 7); mctx.fill(); };
  S.coreMeshes.forEach((m) => m.visible && dot(m.position.x, m.position.z, '#5ff0ff', 3));
  dot(S.gate.x, S.gate.z, S.got === S.cores.length ? '#a98bff' : '#555', 4);
  dot(S.px, S.pz, '#ffd23f', 3.5);
}
let fl = 0;
function flash(c) { const e = $('#flash'); e.style.background = c; e.style.opacity = 0.35; clearTimeout(fl); fl = setTimeout(() => { e.style.opacity = 0; }, 90); }
let ac = null;
function beep(f, dur) {
  if (localStorage.getItem(`${SLUG}-mute`) === '1') return;
  try { ac ||= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.type = 'triangle';
    g.gain.setValueAtTime(0.12, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur); o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur); } catch { /* no audio */ }
}

// ---------------------------------------------------------------- input: keyboard + mouse
const KEYS = { KeyW: ['f', 1], ArrowUp: ['f', 1], KeyS: ['f', -1], ArrowDown: ['f', -1], KeyA: ['s', -1], ArrowLeft: ['s', -1], KeyD: ['s', 1], ArrowRight: ['s', 1] };
addEventListener('keydown', (e) => {
  if (KEYS[e.code]) { input[KEYS[e.code][0]] = KEYS[e.code][1]; e.preventDefault(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.run = true;
  if (e.code === 'Space') { pulse(); e.preventDefault(); }
  if (e.code === 'KeyM') { const m = localStorage.getItem(`${SLUG}-mute`) === '1'; localStorage.setItem(`${SLUG}-mute`, m ? '0' : '1'); }
});
addEventListener('keyup', (e) => {
  if (KEYS[e.code] && input[KEYS[e.code][0]] === KEYS[e.code][1]) input[KEYS[e.code][0]] = 0;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') input.run = false;
});
addEventListener('blur', () => { input.f = input.s = 0; input.run = false; });
const look = (dx, dy, k) => { input.yaw -= dx * k; input.pitch = Math.max(-1.2, Math.min(1.2, input.pitch - dy * k)); };
function lockPointer() { if (matchMedia('(pointer: fine)').matches) canvas.requestPointerLock?.()?.catch?.(() => {}); }
canvas.addEventListener('click', () => { if (running && document.pointerLockElement !== canvas) lockPointer(); else if (running) pulse(); });
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, 0.0024); });

// ---------------------------------------------------------------- input: touch (left half moves, right half looks, button pulses)
const touches = new Map();
canvas.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY, ox: t.clientX, oy: t.clientY, move: t.clientX < innerWidth / 2 }); e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) { const p = touches.get(t.identifier); if (!p) continue;
    if (p.move) { input.s = Math.max(-1, Math.min(1, (t.clientX - p.ox) / 50)); input.f = Math.max(-1, Math.min(1, -(t.clientY - p.oy) / 50)); input.run = Math.hypot(t.clientX - p.ox, t.clientY - p.oy) > 90; }
    else look(t.clientX - p.x, t.clientY - p.y, 0.005);
    p.x = t.clientX; p.y = t.clientY; }
  e.preventDefault();
}, { passive: false });
const endTouch = (e) => { for (const t of e.changedTouches) { const p = touches.get(t.identifier); if (p?.move) { input.f = input.s = 0; input.run = false; } touches.delete(t.identifier); } };
canvas.addEventListener('touchend', endTouch); canvas.addEventListener('touchcancel', endTouch);
$('#pulse-btn').addEventListener('click', pulse);

// ---------------------------------------------------------------- boot
document.addEventListener('visibilitychange', () => { last = performance.now(); });
requestAnimationFrame(loop);
const best = +localStorage.getItem(`${SLUG}-best`) || 0;
$('#ov-b').replaceChildren(Object.assign(document.createElement('button'), { textContent: '불러오는 중…', disabled: true }));
modelsReady.then(() => {
  portal.ready();
  showOverlay('CORE VAULT', `봉인된 금고의 비트 코어를 모두 모으고 게이트로 탈출하세요. 해골 파수꾼에게 닿으면 하트를 잃습니다.${best ? ` 최고 기록: ${best}층` : ''}`,
    [['1층 시작', () => startFloor(1)], ...(best && best < FLOORS ? [[`${best + 1}층부터`, () => startFloor(best + 1)]] : [])]);
});
window.__coreVault = { get state() { return S; }, input, startFloor };   // for automated play tests
