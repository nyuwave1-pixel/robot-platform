// STARFALL — browser side: fixed 60 Hz steps of ./logic.js, keyboard / touch input, canvas drawing, FX, portal.
// Every tick's input is recorded; that list is the BIT PARK proof (verify.js) and decides airobotphysical RP (portal.js).
// Effects (./fx.js) only draw on top — they read the tick's events and never feed anything back into the rules.
import { newGame, step, codeOf, encodeInputs, continueRun, STAGES, RUN, MODES, BOSSES, FOES, W, H, PLAYER, TICK } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('starfall', {
  '무너지는 별의 바다를 뚫고 세 보스를 쓰러뜨리세요. 탄을 스치면(그레이즈) 점수, 아이템은 화면 위쪽에서 한꺼번에 모입니다. 확률 없음 — 같은 조작이면 언제나 같은 결과.':
    'Fly through a falling sea of stars and bring down three bosses. Grazing bullets scores, and items all fly to you near the top. No dice — the same inputs always play out the same.',
  '보스 {b} · 최고 {g} ({s}점)': 'boss {b} · best {g} ({s} pts)', '보스 {b} · 기록 없음': 'boss {b} · not cleared yet',
  '이동 ←↑→↓ / WASD · Shift 집중(느리게) · X 폭탄 · P 일시정지 · M 소리': 'Move ←↑→↓ / WASD · Shift focus (slow) · X bomb · P pause · M sound',
  '터치: 화면 어디든 끌어서 이동 · 오른쪽 버튼 폭탄·집중': 'Touch: drag anywhere to move · right buttons bomb and focus',
  '🛒 PP 상점': '🛒 PP shop', '일시정지': 'Paused', '계속': 'Resume', '처음으로': 'Stages', '다시': 'Retry', '다음 스테이지': 'Next stage',
  '스테이지 클리어!': 'Stage clear!', '격추되었습니다': 'Shot down', '{s}점 · 목숨 {l} · 미스 {m} · 그레이즈 {g} · 격추 {k}': '{s} pts · {l} lives · {m} misses · {g} graze · {k} kills',
  'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}', '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points',
  '이어하기 (남은 {n})': 'Continue ({n} left)', '이어한 판은 순위·포인트에 들어가지 않습니다': 'A continued run is not ranked and earns no points', '연습 판 — 기록 안 함': 'Practice run — not recorded',
  '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', '경고! 보스 접근': 'WARNING! Boss approaching', '페이즈 돌파 +{b}': 'Phase break +{b}',
  '오로라 기체': 'Aurora ship', '기체가 오로라 빛으로 바뀌고 꼬리빛이 남습니다.': 'Your ship glows in aurora colours and leaves a trail.',
  '플라즈마 탄': 'Plasma shots', '내 탄이 푸른 플라즈마로 바뀝니다.': 'Your shots turn into blue plasma.',
  '이어하기 토큰': 'Continue token', '격추된 판을 이어서 합니다 (그 판은 순위·포인트 제외).': 'Continue a lost run (that run is unranked, no points).',
  '집중': 'Focus', '폭탄': 'Bomb',
  '아케이드 런': 'Arcade Run', '세 스테이지를 목숨 한 벌로 이어서 · 12만·26만 점에 목숨 +1': 'All three stages on one set of lives · extra life at 120k and 260k',
  '최고 {g} ({s}점)': 'best {g} ({s} pts)', '기록 없음': 'not cleared yet', '스테이지 {n} · {name}': 'Stage {n} · {name}', '스테이지 클리어 +{b}': 'Stage clear +{b}', '노미스!': 'No miss!',
  '목숨 +1': 'Extra life', '런 클리어!': 'Run clear!', '스테이지 {n}에서 격추': 'Shot down on stage {n}', '{name} {s}점 · 미스 {m}': '{name} {s} pts · {m} misses', '페이즈 {a}/{b} · {t}초': 'Phase {a}/{b} · {t}s',
  '게임패드: 스틱/십자키 이동 · A/RB 집중 · X/B 폭탄 · Start 일시정지': 'Gamepad: stick / d-pad move · A / RB focus · X / B bomb · Start pause', '게임패드 연결됨': 'Gamepad connected',
});
const SLUG = 'starfall', BEST = 'starfall.best', CONT = 'starfall-continue';
const modeOf = (i) => (i < STAGES.length ? STAGES[i] : RUN), stageOf = (id) => STAGES.find((s) => s.id === id);
const sname = (s) => (getLang() === 'en' ? s.en : s.name), bname = (k) => (getLang() === 'en' ? BOSSES[k].en : BOSSES[k].name);
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST]);
let aurora = false, plasma = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'starfall-ship-aurora', name: tr('오로라 기체'), about: tr('기체가 오로라 빛으로 바뀌고 꼬리빛이 남습니다.'), price: 200 },
  { id: 'starfall-shots-plasma', name: tr('플라즈마 탄'), about: tr('내 탄이 푸른 플라즈마로 바뀝니다.'), price: 150 },
  { id: CONT, name: tr('이어하기 토큰'), about: tr('격추된 판을 이어서 합니다 (그 판은 순위·포인트 제외).'), price: 60, consumable: true },
], onChange: (o) => { aurora = o.has('starfall-ship-aurora'); plasma = o.has('starfall-shots-plasma'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let S = null, si = 0, codes = [], canvas = null, ctx = null, scale = 1, dpr = 1, acc = 0, last = 0, paused = false, started = 0, rect = null;
const keys = new Set(); let bombPress = false, focusLock = false, drag = null;

// ---- FX (presentation only) ----
const fx = createFx({ slug: SLUG, toggle: { css: 'left:8px;bottom:8px' }, toScreen: (x, y) => { const r = rect || canvas?.getBoundingClientRect(); return r ? { x: r.left + x * scale, y: r.top + y * scale } : null; } });
const KILL_COLOR = { drone: '#ff7a9a', weaver: '#ffb35a', dart: '#7ad1ff', turret: '#c88cff', carrier: '#ff5a5a' };
let grazeN = 0;
function eventFx(e) {
  if (e.kill) {
    const p = { x: e.x, y: e.y };
    if (e.kill === 'carrier' || e.kill === 'turret') { const big = e.kill === 'carrier'; fx.burst(p, 'explosion', { count: big ? 1.1 : 0.6, speed: big ? 1.1 : 0.8 }); fx.burst(p, 'spark', { count: 0.6, color: KILL_COLOR[e.kill] }); fx.shockwave(p, { radius: big ? 110 : 70, ms: 420, color: KILL_COLOR[e.kill] }); fx.shake({ intensity: big ? 0.35 : 0.2 }); sfx.play('hit'); }   // no smoke: it would hide bullets
    else { fx.burst(p, 'explosion', { count: 0.22, speed: 0.5 }); fx.burst(p, 'spark', { count: 0.3, color: KILL_COLOR[e.kill] }); }
  } else if (e.graze) { if (grazeN++ % 3 === 0) fx.burst({ x: e.x, y: e.y }, 'spark', { count: 0.12, speed: 0.4, color: '#bfe6ff' }); }
  else if (e.bomb) { fx.shockwave({ x: e.x, y: e.y }, { radius: 260, ms: 700, width: 8, color: '#bfe6ff' }); fx.flash({ color: '#cfe8ff', alpha: 0.45, duration: 260 }); fx.shake({ intensity: 0.45 }); fx.burst({ x: e.x, y: e.y }, 'energy', { count: 1.5, speed: 1.6 }); sfx.play('heal'); }
  else if (e.miss) { fx.death({ x: e.x, y: e.y }, { type: 'player', color: '#9fe3ff' }); sfx.play('hurt'); }
  else if (e.item) { if (e.item === 'p' || e.item === 'b') { fx.text({ x: e.x, y: e.y }, e.item === 'p' ? 'POWER' : 'BOMB', { color: e.item === 'p' ? '#ff9a5a' : '#7ad1ff', life: 0.7 }); sfx.play('coin'); } }
  else if (e.boss === 'enter') { fx.vignette({ color: '#a00', strength: 0.5, duration: 1400 }); flash(tr('경고! 보스 접근')); sfx.play('deny'); }
  else if (e.phase != null) { const b = S.boss; fx.shockwave({ x: b.x, y: b.y }, { radius: 200, ms: 600, width: 6, color: '#ffd35a' }); fx.flash({ alpha: 0.3 }); fx.freeze({ duration: 90 }); fx.shake({ intensity: 0.5 }); if (e.killed) fx.text({ x: b.x, y: b.y + 40 }, tr('페이즈 돌파 +{b}', { b: e.bonus.toLocaleString() }), { color: '#ffd35a', size: 1.2, life: 1 }); sfx.play('win'); }
  else if (e.stage != null) { const st = S.ST; flash(`${tr('스테이지 클리어 +{b}', { b: e.bonus.toLocaleString() })}${e.noMiss ? ' · ' + tr('노미스!') : ''} → ${tr('스테이지 {n} · {name}', { n: e.stage + 1, name: sname(st) })}`); fx.flash({ color: '#bfe6ff', alpha: 0.25, duration: 300 }); sfx.play('win'); }
  else if (e.extend) { fx.text({ x: e.x, y: e.y - 20 }, '1UP', { color: '#7dff9a', size: 1.4, life: 1.2 }); fx.shockwave({ x: e.x, y: e.y }, { radius: 90, ms: 500, color: '#7dff9a' }); flash(tr('목숨 +1')); sfx.play('coin'); }
  else if (e.boss === 'down') { fx.bossDefeat({ x: e.x, y: e.y }, { radius: 50, color: '#ffd35a' }); }
}

// ---- screens ----
function title() {
  fx.clear(); S = null; canvas = null; const best = store.get(BEST) || {};
  app.innerHTML = `<section class="title"><h1>STARFALL</h1><p class="dim">${tr('무너지는 별의 바다를 뚫고 세 보스를 쓰러뜨리세요. 탄을 스치면(그레이즈) 점수, 아이템은 화면 위쪽에서 한꺼번에 모입니다. 확률 없음 — 같은 조작이면 언제나 같은 결과.')}</p>
    <div class="levels"><button class="run" data-s="${STAGES.length}"><b>★ ${sname(RUN)}</b><span>${tr('세 스테이지를 목숨 한 벌로 이어서 · 12만·26만 점에 목숨 +1')} — ${best.run ? tr('최고 {g} ({s}점)', { g: best.run.grade, s: best.run.score.toLocaleString() }) : tr('기록 없음')}</span></button>
    ${STAGES.map((s, i) => `<button data-s="${i}"><b>${i + 1}. ${sname(s)}</b><span>${best[s.id] ? tr('보스 {b} · 최고 {g} ({s}점)', { b: bname(s.boss), g: best[s.id].grade, s: best[s.id].score }) : tr('보스 {b} · 기록 없음', { b: bname(s.boss) })}</span></button>`).join('')}</div>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${getLang() === 'en' ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('이동 ←↑→↓ / WASD · Shift 집중(느리게) · X 폭탄 · P 일시정지 · M 소리')}<br>${tr('터치: 화면 어디든 끌어서 이동 · 오른쪽 버튼 폭탄·집중')}<br>${tr('게임패드: 스틱/십자키 이동 · A/RB 집중 · X/B 폭탄 · Start 일시정지')}</p></section>`;
}
function start(i) {
  fx.clear(); si = i; S = newGame(MODES[i]); codes = []; acc = 0; paused = false; started = Date.now(); focusLock = false; drag = null; grazeN = 0;
  portal.levelStart(i + 1);
  app.innerHTML = `<div class="play"><div id="view"><canvas id="game"></canvas><div class="hud"></div>
    <div class="pad right"><button data-focus>${tr('집중')}</button><button data-bomb>${tr('폭탄')}</button></div></div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); layout(); bindTouch();
  last = performance.now(); requestAnimationFrame(loop);
}
function layout() {
  if (!canvas) return;
  scale = Math.min(innerWidth / W, innerHeight / H); dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.style.width = `${W * scale}px`; canvas.style.height = `${H * scale}px`; canvas.width = Math.round(W * scale * dpr); canvas.height = Math.round(H * scale * dpr);
  $('#view').style.width = `${W * scale}px`;
}
addEventListener('resize', layout);

// ---- input → one code per tick ----
function inputCode() {
  let dx = 0, dy = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) dx--; if (keys.has('ArrowRight') || keys.has('KeyD')) dx++;
  if (keys.has('ArrowUp') || keys.has('KeyW')) dy--; if (keys.has('ArrowDown') || keys.has('KeyS')) dy++;
  if (!dx && pad.dx) dx = pad.dx; if (!dy && pad.dy) dy = pad.dy;
  let focus = focusHeld();
  if (drag && drag.tx != null && !dx && !dy) {   // touch: head for the finger's target point, one 8-way step at a time
    const ex = drag.tx - S.p.x, ey = drag.ty - S.p.y, stepLen = (focus ? PLAYER.focus : PLAYER.speed) * TICK;
    if (Math.abs(ex) > stepLen * 0.6) dx = Math.sign(ex); if (Math.abs(ey) > stepLen * 0.6) dy = Math.sign(ey);
  }
  const dir = [[8, 1, 2], [7, 0, 3], [6, 5, 4]][dy + 1][dx + 1];
  const bomb = bombPress || keys.has('KeyX') || pad.bomb; bombPress = false;
  return codeOf(dir, focus, bomb);
}
const focusHeld = () => keys.has('ShiftLeft') || keys.has('ShiftRight') || focusLock || pad.focus;
// Gamepad (standard mapping), read once per frame: left stick or d-pad moves, A / RB / RT focus, X / B bomb, Start pauses.
const pad = { dx: 0, dy: 0, focus: false, bomb: false, start: false, seen: false };
function pollPad() {
  let g = null; try { g = [...(navigator.getGamepads?.() || [])].find((x) => x && x.connected); } catch { /* blocked */ }
  if (!g) { pad.dx = pad.dy = 0; pad.focus = pad.bomb = false; pad.start = false; return; }
  const B = (i) => !!g.buttons[i]?.pressed, ax = g.axes[0] || 0, ay = g.axes[1] || 0;
  pad.dx = B(14) || ax < -0.4 ? -1 : B(15) || ax > 0.4 ? 1 : 0; pad.dy = B(12) || ay < -0.4 ? -1 : B(13) || ay > 0.4 ? 1 : 0;
  pad.focus = B(0) || B(5) || B(7); pad.bomb = B(2) || B(1);
  const st = B(9); if (st && !pad.start && S && !S.result && canvas) pause(!paused); pad.start = st;
  if (!pad.seen) { pad.seen = true; flash(tr('게임패드 연결됨')); }
}
function bindTouch() {
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; e.preventDefault(); drag = { id: e.pointerId, fx: e.clientX, fy: e.clientY, sx: S.p.x, sy: S.p.y, tx: S.p.x, ty: S.p.y }; try { canvas.setPointerCapture(e.pointerId); } catch { /* old browsers */ } });
  canvas.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; drag.tx = drag.sx + (e.clientX - drag.fx) / scale; drag.ty = drag.sy + (e.clientY - drag.fy) / scale; });
  const up = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

// ---- loop ----
function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; pollPad();
  if (!paused && !S.result) {
    acc += dt; let n = 0; rect = canvas.getBoundingClientRect();
    while (acc >= TICK && n++ < 5) {
      acc -= TICK; const c = inputCode(); codes.push(c); step(S, c);
      for (const e of S.events) eventFx(e);
      if (S.result) break;
    }
    rect = null;
    if (S.result) return finish();
  }
  draw(now / 1000);
}

// ---- drawing ----
const sprites = new Map();
function glow(color, r) {   // pre-rendered bullet sprite: white core + coloured halo
  const k = color + r; let c = sprites.get(k); if (c) return c;
  c = document.createElement('canvas'); const s = Math.ceil(r * 4); c.width = c.height = s * 2; const g = c.getContext('2d');
  const rg = g.createRadialGradient(s, s, 0, s, s, s); rg.addColorStop(0, '#fff'); rg.addColorStop(0.25, '#fff'); rg.addColorStop(0.4, color); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, s * 2, s * 2); sprites.set(k, c); return c;
}
const STAR = Array.from({ length: 70 }, (_, i) => ({ x: (i * 131) % W, y: (i * 277) % H, z: 0.3 + ((i * 37) % 10) / 10 }));
function draw(t) {
  const k = scale * dpr; ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, W, H);
  for (const s of STAR) { const y = (s.y + t * 40 * s.z) % H; ctx.fillStyle = `rgba(200,215,255,${0.25 + s.z * 0.5})`; ctx.fillRect(s.x, y, s.z * 1.6, s.z * 1.6); }
  // items
  for (const it of S.items) {
    const col = it.kind === 'p' ? '#ff8a3a' : it.kind === 'b' ? '#3aa8ff' : it.kind === 's' ? '#ffd35a' : '#a8c8ff', r = it.kind === 'm' ? 3 : 7;
    ctx.fillStyle = col; ctx.fillRect(it.x - r, it.y - r, r * 2, r * 2);
    if (r > 3) { ctx.fillStyle = '#000'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(it.kind === 'p' ? 'P' : it.kind === 'b' ? 'B' : '★', it.x, it.y + 0.5); }
  }
  // foes
  for (const f of S.foes) {
    const R = FOES[f.kind].r; ctx.fillStyle = KILL_COLOR[f.kind]; ctx.strokeStyle = '#fff6'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (f.kind === 'dart') { ctx.moveTo(f.x + Math.sign(f.vx) * R, f.y); ctx.lineTo(f.x - Math.sign(f.vx) * R, f.y - R * 0.7); ctx.lineTo(f.x - Math.sign(f.vx) * R, f.y + R * 0.7); }
    else if (f.kind === 'turret') { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + f.t / 40; ctx.lineTo(f.x + Math.cos(a) * R, f.y + Math.sin(a) * R); } }
    else if (f.kind === 'carrier') { ctx.roundRect(f.x - R, f.y - R * 0.6, R * 2, R * 1.2, 6); }
    else { ctx.moveTo(f.x, f.y + R); ctx.lineTo(f.x + R, f.y - R * 0.6); ctx.lineTo(f.x - R, f.y - R * 0.6); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  const b = S.boss;
  if (b && !b.dead) {
    const R = BOSSES[b.kind].r; ctx.save(); ctx.translate(b.x, b.y);
    ctx.fillStyle = '#3a1450'; ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + b.t / 60, rr = i % 2 ? R * 0.6 : R; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#ff5a7a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.3, 0, 7); ctx.fill(); ctx.restore();
  }
  // player shots
  ctx.fillStyle = plasma ? '#7ad1ff' : '#fff3b0';
  for (const s of S.shots) ctx.fillRect(s.x - 1.5, s.y - 7, 3, 14);
  // player
  const p = S.p;
  if (S.p.inv === 0 || (S.t >> 2) % 2) {
    if (aurora) { ctx.fillStyle = `hsla(${(t * 120) % 360},90%,65%,0.35)`; ctx.beginPath(); ctx.ellipse(p.x, p.y + 16, 5, 12, 0, 0, 7); ctx.fill(); }
    ctx.fillStyle = aurora ? `hsl(${(t * 120) % 360},85%,70%)` : '#cfe8ff'; ctx.strokeStyle = '#5ab8ff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(p.x, p.y - 13); ctx.lineTo(p.x + 10, p.y + 9); ctx.lineTo(p.x, p.y + 4); ctx.lineTo(p.x - 10, p.y + 9); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (focusHeld()) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER.r + 1, 0, 7); ctx.fill(); ctx.strokeStyle = '#ff5a7a'; ctx.stroke(); }
  }
  // enemy bullets (drawn last so they are never hidden)
  for (const q of S.bullets) { const img = glow(q.kind === 'big' ? '#b05aff' : '#ff4a8a', q.r); ctx.drawImage(img, q.x - q.r * 2, q.y - q.r * 2, q.r * 4, q.r * 4); }
  hud();
}
function hud() {
  const h = $('.hud'); if (!h) return; const b = S.boss, B = b && !b.dead ? BOSSES[b.kind] : null;
  const R = S.run, P = B ? B.phases[b.phase] : null;
  h.innerHTML = `<span>${S.score.toLocaleString()}${R ? ` <em>${R.index + 1}/${RUN.stages.length}${R.ext < RUN.extends.length ? ` · 1UP ${(RUN.extends[R.ext] / 1000) | 0}k` : ''}</em>` : ''}</span><span>${'❤'.repeat(Math.max(0, S.p.lives))} ✦${S.p.bombs} P${S.p.power}${S.unranked ? ' ⓤ' : ''}</span>`
    + (B ? `<div class="boss"><i style="width:${Math.max(0, 100 * b.hp / B.phases[b.phase].hp)}%"></i></div><div class="bossinfo"><span>${bname(b.kind)}</span><span>${tr('페이즈 {a}/{b} · {t}초', { a: b.phase + 1, b: B.phases.length, t: Math.max(0, Math.ceil((P.time * 60 - b.pt) / 60)) })}</span></div>` : '');
}

// ---- end ----
async function finish() {
  const r = S.result, st = modeOf(si), isRun = !!S.run;
  sfx.play(r.won ? 'win' : 'lose');
  if (r.won) fx.victory({ text: r.grade }); else fx.vignette({ color: '#400', strength: 0.6, duration: 1200 });
  let rp = 0;
  if (!S.unranked) {
    rp = portal.result({ level: si + 1, score: r.score, grade: r.grade, mode: st.id, seconds: Math.round((Date.now() - started) / 1000), stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { inputs: encodeInputs(codes) }, clear: r.won });
    const best = store.get(BEST) || {}; if (r.won && (!best[st.id] || r.score > best[st.id].score)) { best[st.id] = { score: r.score, grade: r.grade }; store.set(BEST, best); cloud.push(); }
  }
  const conts = !r.won ? shop.count(CONT) : 0;
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${isRun ? (r.won ? tr('런 클리어!') : tr('스테이지 {n}에서 격추', { n: r.stages + 1 })) : tr(r.won ? '스테이지 클리어!' : '격추되었습니다')}</h1><p class="big">${r.grade}</p>
    <p>${tr('{s}점 · 목숨 {l} · 미스 {m} · 그레이즈 {g} · 격추 {k}', { s: r.score.toLocaleString(), l: r.lives, m: r.misses, g: r.graze, k: r.kills })}</p>
    ${isRun ? `<ul class="splits">${r.splits.map((x) => `<li class="${x.cleared ? 'ok' : 'no'}">${tr('{name} {s}점 · 미스 {m}', { name: sname(stageOf(x.stage)), s: x.score.toLocaleString(), m: x.misses })}</li>`).join('')}</ul>` : ''}
    <p class="dim">${S.unranked ? tr('연습 판 — 기록 안 함') : portal.embedded ? `${r.won ? tr('BIT PARK에 검증 기록을 보냈습니다. ') : ''}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    <div class="row">${conts ? `<button data-cont>${tr('이어하기 (남은 {n})', { n: conts })}<small>${tr('이어한 판은 순위·포인트에 들어가지 않습니다')}</small></button>` : ''}
    <button data-s="${si}">${tr('다시')}</button>${!isRun && r.won && si + 1 < STAGES.length ? `<button data-s="${si + 1}">${tr('다음 스테이지')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div></section>`;
}
async function doContinue() {
  const ref = `${S.stage}:${S.t}:${codes.length}`;
  if (!(await shop.use(CONT, ref)) || !continueRun(S)) return flash('—');
  fx.clear(); app.innerHTML = `<div class="play"><div id="view"><canvas id="game"></canvas><div class="hud"></div><div class="pad right"><button data-focus>${tr('집중')}</button><button data-bomb>${tr('폭탄')}</button></div></div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); layout(); bindTouch(); last = performance.now(); requestAnimationFrame(loop);
}
function pause(on) {
  paused = on; const v = $('#view'); if (!v) return; v.querySelector('.pause')?.remove();
  if (on) v.insertAdjacentHTML('beforeend', `<div class="pause"><div><h2>${tr('일시정지')}</h2><div class="row"><button data-resume>${tr('계속')}</button><button data-title>${tr('처음으로')}</button></div></div></div>`);
  else last = performance.now();
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1600); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.s) return start(+d.s);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(getLang() === 'en' ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if ('resume' in d) return pause(false);
  if ('cont' in d) return doContinue();
});
document.addEventListener('pointerdown', (e) => {   // pad buttons act on press (a click would wait for release)
  const b = e.target.closest?.('.pad button'); if (!b || !S) return; e.preventDefault();
  if ('bomb' in b.dataset) bombPress = true;
  if ('focus' in b.dataset) { focusLock = !focusLock; b.classList.toggle('on', focusLock); }
});
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (!S || S.result) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' || e.code === 'Escape') return pause(!paused);
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (S && !S.result && canvas) pause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S && !S.result && canvas) pause(true); });
cloud.pull().then((changed) => { if (changed && !S) title(); });
if (new URLSearchParams(location.search).get('debug')) { window.__sf = { S: () => S, codes: () => codes, start, keys }; window.__fx = fx; }
title();
