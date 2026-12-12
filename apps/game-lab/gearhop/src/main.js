// GEARHOP — browser side: menu, fixed 60 Hz loop, input (keyboard, gamepad, touch), drawing and the portal calls.
// Rules live in ./logic.js (integer physics, one input code per tick). Every tick's code is recorded; a cleared stage sends
// that list as the proof the portals replay with ./verify.js. Nothing drawn here (camera, effects, cosmetics, ghost) feeds
// back into the rules.
// All art is drawn in code (no image files): brass blocks, girders, the wind-up robot and its key.
import { LEVELS as STAGES, newGame, step, codeOf, encodeInputs, decodeInputs, TICK, FPS, SUB, TS, PW, PH, SIZES } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createLang } from './lang.js';
import { createSfx } from './sfx.js';
import { createGameFx } from './game-fx.js';

const SLUG = 'gearhop', VERSION = '1.0.0';
const { tr, getLang, setLang } = createLang(SLUG, {
  '태엽 로봇을 움직여 시계탑 꼭대기까지 올라가세요. 스테이지마다 톱니 3개와 기준 시간이 있습니다.': 'Guide the wind-up robot to the top of the clock tower. Every stage has 3 cogs and a par time.',
  '←→/A D 이동 · Space/Z/↑ 점프(길게 누르면 더 높이) · ↓ 발판 아래로 · 벽에 붙어 점프 · P 일시정지 · R 다시 · G 고스트 · L 언어 · M 소리 · V 효과':
    '←→/A D move · Space/Z/↑ jump (hold for higher) · ↓ drop through girders · jump off walls · P pause · R restart · G ghost · L language · M sound · V effects',
  'PP 상점': 'PP shop', '일시정지': 'Paused', '계속': 'Resume', '다시 시작': 'Restart', '스테이지 선택': 'Stages', '다음 스테이지': 'Next stage', '다시 도전': 'Try again',
  '스테이지 클리어!': 'STAGE CLEAR!', '연습 완료': 'Practice clear', '시간 초과': 'Out of time', '시간': 'Time', '기준': 'Par', '톱니': 'Cogs', '넘어짐': 'Falls', '최고 기록': 'Best', '등급': 'Grade',
  '새 기록!': 'New best!', '연습 모드 기록은 순위와 보상에 제출되지 않습니다.': 'Practice runs are not sent to rankings or rewards.',
  '기록을 BIT PARK에 보냈습니다. 서버가 입력을 다시 재생해 확인합니다.': 'Run sent to BIT PARK. Its server replays your inputs to check it.',
  '포털 밖에서 플레이 중이라 기록은 이 기기에만 저장됩니다.': 'Playing outside a portal: the record is kept on this device only.',
  '연습': 'PRACTICE', '고스트': 'GHOST', '고스트: 켬': 'Ghost: on', '고스트: 끔': 'Ghost: off', '소리: 켬': 'Sound: on', '소리: 끔': 'Sound: off', '효과': 'Effects',
  '연습 모드: 켬 (0.6×, 기록 미제출)': 'Practice: on (0.6×, not submitted)', '연습 모드: 끔': 'Practice: off', '잠김': 'Locked', '기록 없음': 'No record',
  '구리 도색': 'Copper paint', '로봇 몸체가 반짝이는 구리색으로 바뀝니다.': 'Your robot in polished copper.',
  '네온 잔상': 'Neon trail', '달릴 때 로봇 뒤로 네온 잔상이 남습니다.': 'A neon afterimage follows your robot.',
  '연습 태엽': 'Practice key', '0.6배 속도로 연습합니다. 연습 기록은 순위·보상에 제출되지 않습니다.': 'Practise at 0.6× speed. Practice runs are never sent to rankings or rewards.',
});

// ------------------------------------------------------------------ services
const portal = createPortal(SLUG), sfx = createSfx(SLUG);
const canvas = document.getElementById('game'), ctx = canvas.getContext('2d'), hud = document.getElementById('hud');
const $ = (id) => document.getElementById(id);
const store = { get: (k, d = null) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const BEST_KEY = `${SLUG}.best`;
const readBest = () => { try { return JSON.parse(store.get(BEST_KEY, '{}')) || {}; } catch { return {}; } };
let best = readBest();
const cloud = createCloud(portal, SLUG, [BEST_KEY]);

// ------------------------------------------------------------------ run state
let mode = 'menu', idx = 0, S = null, codes = [], acc = 0, practice = false, armed = false, feed = null;
let ghost = null, ghostOn = store.get(`${SLUG}.ghostOn`, '1') === '1';
const trail = [];
const cam = { x: 0, y: 0, z: 3 };
const anim = { spring: new Map(), land: 0 };
let W = innerWidth, H = innerHeight, DPR = 1;

const toScreen = (p) => ({ x: (p.x / SUB - cam.x) * cam.z + W / 2, y: (p.y / SUB - cam.y) * cam.z + H / 2 });
const gfx = createGameFx({ canvas, toScreen });

// PP shop: cosmetics + one unranked practice item. None of them enters the rules or the proof.
const ITEM = { paint: 'gearhop-paint-copper', trail: 'gearhop-trail-neon', practice: 'gearhop-practice-slow' };
let owned = new Set(), practiceOn = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: ITEM.paint, name: tr('구리 도색'), about: tr('로봇 몸체가 반짝이는 구리색으로 바뀝니다.'), price: 200 },
  { id: ITEM.trail, name: tr('네온 잔상'), about: tr('달릴 때 로봇 뒤로 네온 잔상이 남습니다.'), price: 150 },
  { id: ITEM.practice, name: tr('연습 태엽'), about: tr('0.6배 속도로 연습합니다. 연습 기록은 순위·보상에 제출되지 않습니다.'), price: 120 },
], onChange: (o) => { owned = o; if (!o.has(ITEM.practice)) practiceOn = false; renderMenuButtons(); } });


function resize() {
  W = innerWidth; H = innerHeight; DPR = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  cam.z = Math.max(1.25, Math.min(H / (14.5 * 16), W / (17 * 16), 4.5));
  layer = null;
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ input
const keys = new Set(), pad = { left: false, right: false, jump: false, down: false, start: false, a: false };
const held = (...c) => c.some((k) => keys.has(k));
const TOUCH = matchMedia('(pointer: coarse)').matches || !!new URLSearchParams(location.search).get('touch');
if (TOUCH) document.body.classList.add('touch');
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) && mode === 'play') e.preventDefault();
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code);
  if (e.code === 'KeyM') { sfx.toggle(); renderMenuButtons(); }
  if (e.code === 'KeyV') { gfx.fx.cycleQuality(); renderMenuButtons(); }
  if (e.code === 'KeyG') toggleGhost();
  if (mode === 'play') {
    if (e.code === 'KeyP' || e.code === 'Escape') setPause(true);
    else if (e.code === 'KeyR') startStage(idx);
  } else if (mode === 'pause') {
    if (e.code === 'KeyP' || e.code === 'Escape') setPause(false);
    else if (e.code === 'KeyR') startStage(idx);
  } else if (mode === 'menu') {
    if (e.code === 'KeyL') { setLang(getLang() === 'ko' ? 'en' : 'ko'); renderTexts(); }
    const n = /^Digit([1-8])$/.exec(e.code); if (n && unlocked(+n[1] - 1)) startStage(+n[1] - 1);
  } else if (mode === 'result' && e.code === 'KeyR') startStage(idx);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (mode === 'play') setPause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') setPause(true); });
for (const b of document.querySelectorAll('#pad [data-k]')) {
  const k = b.dataset.k, on = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } keys.add(k); b.classList.add('on'); }, off = () => { keys.delete(k); b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
document.querySelector('#pad [data-act="pause"]').addEventListener('click', () => mode === 'play' && setPause(true));

function pollPad() {
  const gp = [...(navigator.getGamepads?.() || [])].find(Boolean);
  const was = { start: pad.start, a: pad.a };
  if (!gp) { Object.assign(pad, { left: false, right: false, jump: false, down: false, start: false, a: false }); return; }
  const b = (i) => !!gp.buttons[i]?.pressed, ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
  Object.assign(pad, { left: b(14) || ax < -0.4, right: b(15) || ax > 0.4, down: b(13) || ay > 0.6, jump: b(0) || b(1), start: b(9), a: b(0) });
  if (pad.start && !was.start) { if (mode === 'play') setPause(true); else if (mode === 'pause') setPause(false); }
  if (pad.a && !was.a && mode !== 'play') document.activeElement?.click?.();
}

function readCode() {
  if (feed) return feed.length ? feed.shift() : 0;        // debug replay (?debug=1): the same loop, fed from a proof
  const left = held('ArrowLeft', 'KeyA', 'PadLeft') || pad.left, right = held('ArrowRight', 'KeyD', 'PadRight') || pad.right;
  const down = held('ArrowDown', 'KeyS', 'PadDown') || pad.down;
  let jump = held('Space', 'KeyZ', 'KeyW', 'ArrowUp', 'KeyK', 'PadJump') || pad.jump;
  if (!armed) { if (jump) jump = false; else armed = true; }  // a jump key still held from the menu does not jump at the start
  return codeOf({ left, right, jump, down });
}

// ------------------------------------------------------------------ flow
const unlocked = (i) => i === 0 || !!best[STAGES[i - 1]?.id] || !!best[STAGES[i]?.id];
const fmt = (ticks) => { if (ticks == null) return '—'; const s = ticks / FPS; return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`; };
const starStr = (n) => '★'.repeat(n) + `<i>${'★'.repeat(3 - n)}</i>`;

function startStage(i) {
  idx = i; const L = STAGES[i];
  S = newGame(L.id); codes = []; acc = 0; armed = false; trail.length = 0; anim.spring.clear();
  practice = practiceOn && owned.has(ITEM.practice);
  const g = store.get(`${SLUG}.ghost.${L.id}`);
  ghost = null;
  if (g) { try { ghost = { S: newGame(L.id), codes: decodeInputs(g), i: 0 }; } catch { ghost = null; } }
  const c = playerCenter(S); cam.x = c.x; cam.y = c.y; clampCam(); layer = null;
  gfx.clear(); setPanels(null); mode = 'play'; document.body.classList.remove('menu');
  if (!practice) portal.levelStart(i + 1);
  sfx.play('click');
}
function setPause(on) {
  if (on && mode === 'play') { mode = 'pause'; keys.clear(); setPanels('pause'); $('b-resume').focus(); }
  else if (!on && mode === 'pause') { mode = 'play'; armed = false; setPanels(null); }
}
function toMenu() { mode = 'menu'; S = null; feed = null; gfx.clear(); renderMenu(); setPanels('menu'); document.body.classList.add('menu'); }
function setPanels(which) { for (const id of ['menu', 'pause', 'result']) $(id).hidden = id !== which; }

function finishRun() {
  const r = S.result, L = STAGES[idx];
  mode = 'result'; feed = null;
  let rp = 0, newBest = false;
  if (r.won) {
    const b = best[L.id];
    newBest = !b || r.ticks < b.t;
    if (!practice) {
      best[L.id] = { t: newBest ? r.ticks : b.t, s: Math.max(r.stars, b?.s || 0), c: Math.max(r.cogs, b?.c || 0) };
      store.set(BEST_KEY, JSON.stringify(best));
      if (newBest) store.set(`${SLUG}.ghost.${L.id}`, encodeInputs(codes));
      rp = portal.result({ level: idx + 1, score: Math.max(0, 100000 - r.ticks * 20) + r.cogs * 1000, grade: r.grade, mode: `STAGE ${idx + 1}`, seconds: +r.seconds.toFixed(2),
        stars: r.stars, proof: { inputs: encodeInputs(codes) } });
      cloud.push();
    }
    gfx.victory(practice ? tr('연습 완료') : 'CLEAR!'); sfx.play('win');
  } else sfx.play('lose');
  const showIn = r.won ? 1000 : 300;
  setTimeout(() => { if (mode === 'result' && S?.result === r) showResult(r, rp, newBest && !practice); }, showIn);
}
function showResult(r, rp, newBest) {
  const L = STAGES[idx], b = best[L.id];
  $('r-title').textContent = !r.won ? tr('시간 초과') : practice ? tr('연습 완료') : tr('스테이지 클리어!');
  $('r-stars').innerHTML = r.won ? starStr(r.stars) : '';
  $('r-stats').innerHTML = `<dt>${tr('시간')}</dt><dd>${fmt(r.ticks)}${newBest ? ` <span class="best">${tr('새 기록!')}</span>` : ''}</dd>
    <dt>${tr('기준')}</dt><dd>${fmt(L.par * FPS)}</dd><dt>${tr('톱니')}</dt><dd>${r.cogs} / ${r.cogsTotal}</dd><dt>${tr('넘어짐')}</dt><dd>${r.deaths}</dd>
    ${r.won ? `<dt>${tr('등급')}</dt><dd>${r.grade}${rp && portal.embedded ? ` · +${rp} RP` : ''}</dd>` : ''}<dt>${tr('최고 기록')}</dt><dd>${fmt(b?.t)}</dd>`;
  $('r-note').textContent = !r.won ? '' : practice ? tr('연습 모드 기록은 순위와 보상에 제출되지 않습니다.')
    : portal.embedded ? tr('기록을 BIT PARK에 보냈습니다. 서버가 입력을 다시 재생해 확인합니다.') : tr('포털 밖에서 플레이 중이라 기록은 이 기기에만 저장됩니다.');
  const hasNext = r.won && idx + 1 < STAGES.length && unlocked(idx + 1);
  $('b-next').hidden = !hasNext;
  setPanels('result'); (hasNext ? $('b-next') : $('b-again')).focus();
}

// ------------------------------------------------------------------ menu
function renderTexts() {
  for (const el of document.querySelectorAll('[data-t]')) {
    el.textContent = tr({ sub: '태엽 로봇을 움직여 시계탑 꼭대기까지 올라가세요. 스테이지마다 톱니 3개와 기준 시간이 있습니다.',
      keys: '←→/A D 이동 · Space/Z/↑ 점프(길게 누르면 더 높이) · ↓ 발판 아래로 · 벽에 붙어 점프 · P 일시정지 · R 다시 · G 고스트 · L 언어 · M 소리 · V 효과',
      shop: 'PP 상점', paused: '일시정지', resume: '계속', restart: '다시 시작', stages: '스테이지 선택', next: '다음 스테이지', again: '다시 도전' }[el.dataset.t]);
  }
  renderMenu();
}
function renderMenu() {
  const box = $('stages'); box.innerHTML = '';
  STAGES.forEach((L, i) => {
    const b = best[L.id], el = document.createElement('button');
    el.className = 'stage'; el.disabled = !unlocked(i);
    el.innerHTML = `<b>STAGE ${i + 1}</b><span class="n">${getLang() === 'en' ? L.en : L.name}</span><span class="s">${starStr(b?.s || 0)}</span>
      <small>${!el.disabled ? (b ? `${fmt(b.t)} · ⚙${b.c}/3` : tr('기록 없음')) : tr('잠김')} · ${tr('기준')} ${L.par}s</small>`;
    el.onclick = () => startStage(i);
    box.appendChild(el);
  });
  renderMenuButtons();
}
function renderMenuButtons() {
  const p = $('b-practice'); p.hidden = !owned.has(ITEM.practice);
  p.textContent = tr(practiceOn ? '연습 모드: 켬 (0.6×, 기록 미제출)' : '연습 모드: 끔');
  $('b-ghost').textContent = tr(ghostOn ? '고스트: 켬' : '고스트: 끔');
  $('b-mute').textContent = tr(sfx.muted ? '소리: 끔' : '소리: 켬');
  $('b-fx').textContent = `${tr('효과')}: ${String(gfx.fx.tier || '').toUpperCase()}`;
}
function toggleGhost() { ghostOn = !ghostOn; store.set(`${SLUG}.ghostOn`, ghostOn ? '1' : '0'); renderMenuButtons(); }
$('b-shop').onclick = () => shop.open();
$('b-practice').onclick = () => { practiceOn = !practiceOn && owned.has(ITEM.practice); renderMenuButtons(); };
$('b-ghost').onclick = toggleGhost;
$('b-lang').onclick = () => { setLang(getLang() === 'ko' ? 'en' : 'ko'); renderTexts(); };
$('b-mute').onclick = () => { sfx.toggle(); renderMenuButtons(); };
$('b-fx').onclick = () => { gfx.fx.cycleQuality(); renderMenuButtons(); };
$('b-resume').onclick = () => setPause(false);
$('b-restart').onclick = () => startStage(idx);
$('b-stages').onclick = toMenu; $('b-list').onclick = toMenu;
$('b-again').onclick = () => startStage(idx);
$('b-next').onclick = () => startStage(idx + 1);

// ------------------------------------------------------------------ loop
const SOUND = { jump: 'move', walljump: 'click', die: 'hurt', respawn: 'heal', stomp: 'hit', spring: 'water', cog: 'coin', checkpoint: 'heart', crumble: 'plant' };
function tick() {
  const c = readCode(); codes.push(c);
  step(S, c);
  for (const e of S.events) {
    if (SOUND[e.t]) sfx.play(SOUND[e.t]); else if (e.t === 'land' && e.hard) sfx.play('plant');
    if (e.t === 'spring') anim.spring.set(`${Math.floor(e.x / TS)}`, 12);
    if (e.t === 'land') anim.land = 6;
  }
  gfx.events(S.events, { trail: owned.has(ITEM.trail) });
  if (ghost && ghost.i < ghost.codes.length && !ghost.S.result) step(ghost.S, ghost.codes[ghost.i++]);
  if (owned.has(ITEM.trail) && !S.p.dead) { trail.push({ x: S.p.x / SUB, y: S.p.y / SUB, f: S.p.face }); if (trail.length > 14) trail.shift(); }
  else if (trail.length) trail.shift();
  for (const [k, v] of anim.spring) v > 1 ? anim.spring.set(k, v - 1) : anim.spring.delete(k);
  if (anim.land) anim.land--;
}
let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - prev) / 1000); prev = now;
  pollPad();
  if (mode === 'play') {
    acc += dt * (practice ? 0.6 : 1);
    while (acc >= TICK && mode === 'play') { acc -= TICK; tick(); if (S.result) { finishRun(); break; } }
  }
  draw(dt);
}

// ------------------------------------------------------------------ camera
const playerCenter = (s) => ({ x: (s.p.x + PW / 2) / SUB, y: (s.p.y + PH / 2) / SUB });
function clampCam() {
  const L = S.L, lw = L.w * 16, lh = L.h * 16, hw = W / 2 / cam.z, hh = H / 2 / cam.z;
  cam.x = lw <= hw * 2 ? lw / 2 : Math.max(hw, Math.min(lw - hw, cam.x));
  cam.y = lh <= hh * 2 ? lh / 2 : Math.max(hh, Math.min(lh - hh, cam.y));
}
function moveCam(dt) {
  if (!S) return;
  const c = playerCenter(S), tx = c.x + S.p.face * 18 + S.p.vx / SUB * 4, ty = c.y + (TOUCH ? 22 : -10);   // touch: keep the robot above the thumb buttons
  const k = 1 - Math.exp(-dt * (S.p.dead ? 3 : 7));
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k * 0.8; clampCam();
}

// ------------------------------------------------------------------ art
const THEMES = [
  { sky: ['#2b1d3f', '#e0915a'], far: '#3d2a3f', near: '#5a3b38', block: '#9b7440', hi: '#e8c06a', lo: '#5b3f1f', trim: '#ffd77a', rivet: '#f6e3a8' },
  { sky: ['#1a2638', '#c56a42'], far: '#2a3346', near: '#4a3a3e', block: '#8a5238', hi: '#d98b5c', lo: '#4c2a1c', trim: '#f0a070', rivet: '#f7c9a2' },
  { sky: ['#0a1222', '#2b4766'], far: '#18263a', near: '#243650', block: '#5d6c7e', hi: '#a6b8cc', lo: '#2c3542', trim: '#c7dcf0', rivet: '#e3eef8' },
  { sky: ['#160e2c', '#5a3478'], far: '#2a1d44', near: '#3d2a5c', block: '#6e5c92', hi: '#b6a4dc', lo: '#3a2c55', trim: '#e2d0ff', rivet: '#f3eaff' },
];
const rr = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
function gearPath(c, x, y, r, teeth, a, depth = 0.22) {
  c.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const t0 = a + (i / (teeth * 2)) * Math.PI * 2, t1 = a + ((i + 1) / (teeth * 2)) * Math.PI * 2, rad = i % 2 ? r * (1 - depth) : r;
    c.arc(x, y, rad, t0, t1);
  }
  c.closePath();
}

// static tiles → one offscreen canvas per stage at the current zoom (crisp at any size, cheap to draw)
let layer = null;
function buildLayer() {
  const L = S.L, th = THEMES[L.theme], R = Math.min(4, Math.max(1, Math.ceil(cam.z * DPR)));
  const cv = document.createElement('canvas'); cv.width = L.w * 16 * R; cv.height = L.h * 16 * R;
  const c = cv.getContext('2d'); c.scale(R, R);
  const solid = (x, y) => (y < 0 ? false : y >= L.h || x < 0 || x >= L.w ? true : L.grid[y][x] === '#');
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {
    const ch = L.grid[y][x], px = x * 16, py = y * 16;
    if (ch === '#') {
      const top = !solid(x, y - 1), inner = !top && solid(x - 1, y) && solid(x + 1, y) && solid(x, y + 1);
      c.fillStyle = th.block; c.fillRect(px, py, 16, 16);
      if (inner) {                                                   // inside a wall: same metal, flatter, no rivets
        c.fillStyle = '#00000038'; c.fillRect(px, py, 16, 16);
        c.fillStyle = '#ffffff14'; c.fillRect(px, py, 16, 1); c.fillStyle = '#00000030'; c.fillRect(px + ((y % 2) ? 8 : 0), py, 1, 16); continue;
      }
      c.fillStyle = th.hi; c.fillRect(px, py, 16, 1.5); c.fillRect(px, py, 1.5, 16);
      c.fillStyle = th.lo; c.fillRect(px, py + 14.5, 16, 1.5); c.fillRect(px + 14.5, py, 1.5, 16);
      c.fillStyle = th.rivet; for (const [dx, dy] of [[3.5, 3.5], [12.5, 3.5], [3.5, 12.5], [12.5, 12.5]]) { c.beginPath(); c.arc(px + dx, py + dy, 0.9, 0, 7); c.fill(); }
      if (top) { c.fillStyle = th.trim; c.fillRect(px, py, 16, 3); c.fillStyle = '#00000033'; c.fillRect(px, py + 3, 16, 1); }
    } else if (ch === '-') {
      c.fillStyle = '#3e4a58'; c.fillRect(px, py, 16, 6);
      c.fillStyle = '#9fb2c6'; c.fillRect(px, py, 16, 1.5); c.fillRect(px, py + 4.5, 16, 1.5);
      c.strokeStyle = '#7f93a8'; c.lineWidth = 1; c.beginPath(); c.moveTo(px, py + 4.5); c.lineTo(px + 8, py + 1.5); c.lineTo(px + 16, py + 4.5); c.stroke();
    } else if (ch === '^') {
      c.fillStyle = '#c9d4de';
      for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(px + k * 4, py + 16); c.lineTo(px + k * 4 + 2, py + 7); c.lineTo(px + k * 4 + 4, py + 16); c.fill(); }
      c.fillStyle = '#5b6672'; c.fillRect(px, py + 14.5, 16, 1.5);
    }
  }
  layer = { cv, R, id: L.id, z: cam.z, dpr: DPR };
}

function drawBackground(L) {
  const th = THEMES[L.theme], g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const t = S ? S.tick : performance.now() / 16;
  for (const [depth, color, size, n] of [[0.15, th.far, 1, 5], [0.35, th.near, 0.6, 7]]) {
    const span = W + 400;
    for (let i = 0; i < n; i++) {
      const r = (60 + ((i * 53) % 70)) * size * Math.max(1, cam.z / 2), gx = ((i * 431 + 97) % span) - cam.x * cam.z * depth;
      const x = ((gx % span) + span) % span - 200, y = H * (0.25 + ((i * 37) % 60) / 100) - cam.y * cam.z * depth * 0.4;
      ctx.fillStyle = color; gearPath(ctx, x, y, r, 10 + (i % 4) * 2, (i % 2 ? 1 : -1) * t * 0.004 / size, 0.14); ctx.fill();
      ctx.fillStyle = th.sky[0]; ctx.beginPath(); ctx.arc(x, y, r * 0.28, 0, 7); ctx.fill();
    }
  }
}

function drawRobot(c, x, y, o) {
  const run = o.ground && Math.abs(o.vx) > 4, ph = run ? Math.sin(o.t * 0.45) : 0;
  const sq = o.ground ? (o.land ? 0.9 : 1) : Math.max(0.88, Math.min(1.14, 1 - o.vy / 900));
  c.save(); c.globalAlpha = o.alpha ?? 1; c.translate(x + 5, y + 14); c.scale(o.face / Math.sqrt(sq), sq);
  c.fillStyle = '#2a3340';                                                     // legs
  if (o.ground) { c.fillRect(-4, -3 - Math.max(0, ph) * 1.5, 3, 3 + Math.max(0, ph) * 1.5); c.fillRect(1, -3 - Math.max(0, -ph) * 1.5, 3, 3 + Math.max(0, -ph) * 1.5); }
  else { c.fillRect(-4, -4, 3, 2.5); c.fillRect(1, -3.5, 3, 2.5); }
  c.fillStyle = o.body; rr(c, -5, -13, 10, 10.5, 3); c.fill();                 // body
  c.fillStyle = '#00000026'; c.fillRect(-5, -5.5, 10, 2);
  c.fillStyle = '#1b2430'; rr(c, -3, -11, 7.5, 4, 1.5); c.fill();               // visor + eye
  c.fillStyle = o.eye; c.fillRect(1.5, -10.2, 2.2, 2.4);
  c.strokeStyle = o.body; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -13); c.lineTo(0, -15); c.stroke();
  c.fillStyle = '#ffd35a'; c.beginPath(); c.arc(0, -15.4, 1, 0, 7); c.fill();
  const k = Math.abs(Math.cos(o.t * 0.12)) * 1.6 + 0.35;                        // wind-up key on the back
  c.fillStyle = '#d9a63a'; c.fillRect(-7.5, -8.6, 2.5, 1.2);
  c.fillStyle = '#ffd35a'; c.beginPath(); c.ellipse(-8.5, -10.4, k, 1.7, 0, 0, 7); c.ellipse(-8.5, -6.8, k, 1.7, 0, 0, 7); c.fill();
  c.fillStyle = '#00000040'; c.fillRect(-1, -6.5, 4, 1.5);                       // arm
  c.restore();
}

function draw(dt) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (!S) { drawBackground(STAGES[0]); return; }
  const L = S.L, th = THEMES[L.theme], t = S.tick;
  moveCam(dt);
  drawBackground(L);
  if (!layer || layer.id !== L.id || layer.z !== cam.z || layer.dpr !== DPR) buildLayer();
  const z = cam.z, ox = Math.round((W / 2 - cam.x * z) * DPR) / DPR, oy = Math.round((H / 2 - cam.y * z) * DPR) / DPR;
  ctx.setTransform(DPR * z, 0, 0, DPR * z, ox * DPR, oy * DPR);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(layer.cv, 0, 0, L.w * 16, L.h * 16);
  ctx.fillStyle = '#07080c'; ctx.fillRect(-W, L.h * 16, L.w * 16 + 2 * W, H);   // below the tower: the drop

  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) {           // crumbling blocks
    if (L.grid[y][x] !== 'B') continue;
    const k = S.crumble[x + ',' + y], px = x * 16, py = y * 16;
    if (k && k.t < 0) { ctx.globalAlpha = k.t > -24 && (t >> 2) % 2 ? 0.5 : 0.14; ctx.strokeStyle = '#d9b48a'; ctx.setLineDash([2, 2]); ctx.strokeRect(px + 0.5, py + 0.5, 15, 15); ctx.setLineDash([]); ctx.globalAlpha = 1; continue; }
    const sh = k && k.t > 0 ? ((t >> 1) % 2 ? 0.7 : -0.7) : 0;
    ctx.fillStyle = '#86603c'; ctx.fillRect(px + sh, py, 16, 16);
    ctx.fillStyle = '#b48a5a'; ctx.fillRect(px + sh, py, 16, 2);
    ctx.strokeStyle = '#4a321c'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px + sh + 4, py + 2); ctx.lineTo(px + sh + 7, py + 8); ctx.lineTo(px + sh + 5, py + 15); ctx.moveTo(px + sh + 7, py + 8); ctx.lineTo(px + sh + 12, py + 11); ctx.stroke();
  }
  for (const [x, y] of L.ents.springs) {                                    // springs
    const a = anim.spring.get(`${x}`) || 0, top = py0(y) + 7 + (a > 8 ? 4 : 0) - (a && a <= 8 ? 2 : 0), px = x * 16;
    ctx.strokeStyle = '#c9d4de'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px + 8, py0(y) + 15);
    for (let i = 1; i <= 4; i++) ctx.lineTo(px + (i % 2 ? 4 : 12), py0(y) + 15 - ((py0(y) + 15 - top) * i) / 4);
    ctx.stroke(); ctx.fillStyle = '#3e4a58'; ctx.fillRect(px + 2, py0(y) + 14, 12, 2); ctx.fillStyle = '#7dff9a'; rr(ctx, px + 2, top - 2, 12, 3, 1); ctx.fill();
  }
  L.ents.cps.forEach(([x, y], i) => {                                       // checkpoint lamps
    const px = x * 16 + 8, lit = i <= S.cp.i;
    ctx.fillStyle = '#3e4a58'; ctx.fillRect(px - 1, y * 16 - 8, 2, 24); ctx.fillRect(px - 4, y * 16 + 14, 8, 2);
    if (lit) { const g = ctx.createRadialGradient(px, y * 16 - 10, 0, px, y * 16 - 10, 12); g.addColorStop(0, '#7dff9a88'); g.addColorStop(1, '#7dff9a00'); ctx.fillStyle = g; ctx.fillRect(px - 12, y * 16 - 22, 24, 24); }
    ctx.fillStyle = lit ? '#7dff9a' : '#55606c'; ctx.beginPath(); ctx.arc(px, y * 16 - 10, 3, 0, 7); ctx.fill();
  });
  {                                                                         // exit door with a clock
    const [gx, gy] = L.ents.goal, px = gx * 16, py = (gy - 1) * 16, all = S.cogs.every(Boolean);
    if (all) { const g = ctx.createRadialGradient(px + 8, py + 14, 2, px + 8, py + 14, 26); g.addColorStop(0, '#ffe27a66'); g.addColorStop(1, '#ffe27a00'); ctx.fillStyle = g; ctx.fillRect(px - 20, py - 14, 56, 56); }
    ctx.fillStyle = th.lo; rr(ctx, px, py, 16, 32, [8, 8, 0, 0]); ctx.fill();
    ctx.fillStyle = '#120d0a'; rr(ctx, px + 2.5, py + 2.5, 11, 29.5, [6, 6, 0, 0]); ctx.fill();
    ctx.fillStyle = '#f3ead2'; ctx.beginPath(); ctx.arc(px + 8, py + 9, 4.2, 0, 7); ctx.fill();
    ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(px + 8, py + 9); ctx.lineTo(px + 8 + Math.cos(t * 0.05) * 3.2, py + 9 + Math.sin(t * 0.05) * 3.2);
    ctx.moveTo(px + 8, py + 9); ctx.lineTo(px + 8 + Math.cos(t * 0.004) * 2.2, py + 9 + Math.sin(t * 0.004) * 2.2); ctx.stroke();
    ctx.fillStyle = all ? '#ffd35a' : '#6b5a3a'; ctx.fillRect(px + 10, py + 20, 2, 2);
  }
  L.ents.cogs.forEach(([x, y], i) => {                                      // cogs
    if (S.cogs[i]) return;
    const cx = x * 16 + 8, cy = y * 16 + 8 + Math.sin(t * 0.08 + i) * 1.5;
    ctx.fillStyle = '#ffd35a'; gearPath(ctx, cx, cy, 5.5, 8, t * 0.05); ctx.fill();
    ctx.fillStyle = '#b07d1a'; ctx.beginPath(); ctx.arc(cx, cy, 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6c8'; ctx.fillRect(cx - 3, cy - 4, 1.4, 1.4);
  });
  for (const m of S.plats) {                                                // moving girders
    const x = m.x / SUB, y = m.y / SUB, w = SIZES.PLAT.w / SUB;
    ctx.fillStyle = '#3e4a58'; ctx.fillRect(x, y, w, 6); ctx.fillStyle = '#ffb347'; ctx.fillRect(x, y, w, 1.5);
    ctx.fillStyle = '#9fb2c6'; ctx.fillRect(x, y + 4.5, w, 1.5);
    for (const gx of [x + 3, x + w - 3]) { ctx.fillStyle = '#c9d4de'; gearPath(ctx, gx, y + 3, 2.6, 6, t * 0.2 * Math.sign(m.vx)); ctx.fill(); }
  }
  for (const w of S.walkers) {                                              // walker bots
    if (!w.alive) continue;
    const x = w.x / SUB, y = w.y / SUB, f = w.vx < 0 ? -1 : 1;
    ctx.fillStyle = '#2a3340'; rr(ctx, x, y + 7, 12, 3, 1.5); ctx.fill();
    ctx.fillStyle = '#d0503a'; rr(ctx, x + 1, y + 1, 10, 7, [4, 4, 1, 1]); ctx.fill();
    ctx.fillStyle = '#1b2430'; ctx.fillRect(x + (f > 0 ? 6 : 2), y + 3, 4, 2.5);
    ctx.fillStyle = (t >> 3) % 4 ? '#ffe27a' : '#ff8a5a'; ctx.fillRect(x + (f > 0 ? 8 : 2.5), y + 3.5, 1.5, 1.5);
    ctx.fillStyle = '#c9d4de'; for (let k = 0; k < 3; k++) ctx.fillRect(x + 1.5 + k * 4 + ((t >> 2) % 2), y + 8, 1.2, 1.2);
  }
  for (const s of S.saws) {                                                 // saws
    const x = s.x / SUB, y = s.y / SUB, r = SIZES.SAW.r / SUB;
    ctx.fillStyle = '#d7dde3'; gearPath(ctx, x, y, r, 12, t * 0.35, 0.3); ctx.fill();
    ctx.fillStyle = '#e0503a'; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, 7); ctx.fill();
  }
  if (ghost && ghostOn && !ghost.S.result && !ghost.S.p.dead)
    drawRobot(ctx, ghost.S.p.x / SUB, ghost.S.p.y / SUB, { ...ghost.S.p, t: ghost.S.tick, alpha: 0.32, body: '#bcd7ff', eye: '#ffffff' });
  trail.forEach((q, i) => { ctx.globalAlpha = (i / trail.length) * 0.35; ctx.fillStyle = i % 2 ? '#ff4dff' : '#5ad1ff'; rr(ctx, q.x, q.y + 1, 10, 11, 3); ctx.fill(); });
  ctx.globalAlpha = 1;
  if (!S.p.dead) drawRobot(ctx, S.p.x / SUB, S.p.y / SUB, { ...S.p, t, land: anim.land, body: owned.has(ITEM.paint) ? '#d98a4e' : '#e3ebf2', eye: '#7df3ff' });

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);                                    // soft vignette
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, '#00000000'); v.addColorStop(1, '#00000066'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  drawHud();
}
const py0 = (y) => y * 16;

let hudText = '';
function drawHud() {
  const L = STAGES[idx], n = S.cogs.filter(Boolean).length, over = S.tick > L.par * FPS;
  const html = `<span class="name">${idx + 1}. ${getLang() === 'en' ? L.en : L.name}</span><span class="t">${fmt(S.tick)}</span>` +
    `<span class="${over ? 'warn tag' : ''}">${tr('기준')} ${L.par}s</span><span>⚙ ${S.cogs.map((c) => `<span class="cog${c ? ' on' : ''}">●</span>`).join('')} ${n}/3</span>` +
    `<span>✖ ${S.deaths}</span>${practice ? `<span class="tag">${tr('연습')} 0.6×</span>` : ''}${ghost && ghostOn ? `<span class="tag">${tr('고스트')}</span>` : ''}`;
  if (html !== hudText) { hud.innerHTML = html; hudText = html; }
}

// ------------------------------------------------------------------ boot
resize(); renderTexts(); toMenu();
portal.ready(); portal.captureErrors(VERSION);
cloud.pull().then((changed) => { if (changed) { best = readBest(); if (mode === 'menu') renderMenu(); } }).catch(() => {});
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).get('debug')) {
  window.__gh = {
    fx: gfx.fx, state: () => ({ mode, idx, tick: S?.tick, result: S?.result, deaths: S?.deaths, codes: codes.length }),
    /** Play stage i from a proof through the real loop (same inputs path as the keyboard). */
    play(i, inputs) { startStage(i); feed = decodeInputs(inputs); },
  };
}
