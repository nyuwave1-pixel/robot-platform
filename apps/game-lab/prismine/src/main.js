// PRISMINE — browser side: board drawing, swap input (drag, two taps, keyboard), phase animation, HUD, FX, portal and shop.
// The rules live in logic.js; each swap returns phase snapshots that are animated here. The swap list is the BIT PARK proof
// (verify.js) and decides the airobotphysical RP (portal.js). Effects (./fx.js) only draw on top.
import { newRun, move, canSwap, listMoves, goalState, starsFor, encodeLog, addMoves, isUnlocked, totalStars, LEVELS, BOULDER, PRISM, RELIC } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('prismine', {
  '광부 로봇과 함께 결정을 캐세요. 이웃한 두 결정을 바꿔 같은 색 3개 이상을 한 줄로 맞춥니다. 4개는 광선, ㄱ·ㅗ 모양은 폭탄, 5개는 프리즘 — 특수 결정끼리 바꾸면 더 크게 터집니다.':
    'Mine crystals with the miner robot. Swap two neighbours to line up 3 or more of a colour. 4 makes a beam, an L or T makes a bomb, 5 makes a prism — swap two specials together for a bigger blast.',
  '이동 {n}': '{n} moves', '최고 {n}점 {s}': 'best {n} {s}', '기록 없음': 'not cleared', '🛒 PP 상점': '🛒 PP shop',
  '끌거나 두 번 눌러 바꾸기 · 키보드: 방향키로 고르고 Space 후 방향키 · H 힌트 · R 다시 · M 소리 · Esc 처음': 'Drag or tap two crystals to swap · keyboard: arrows to move, Space then an arrow to swap · H hint · R restart · M sound · Esc back',
  '처음으로': 'Levels', '다시': 'Retry', '다음 단계': 'Next level', '클리어!': 'Cleared!', '이동 소진': 'Out of moves',
  '{s}점 · 별 {st} · 남은 이동 {m}': '{s} pts · {st} stars · {m} moves left', 'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}',
  '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points', '연습 판 — 이동 +5를 써서 기록 안 함': 'Practice run — +5 moves was used, not recorded',
  '이동 +5 ({n})': '+5 moves ({n})', '이동 +5를 쓰면 이 판은 순위·포인트에서 빠집니다': 'Using +5 moves takes this run out of ranking and points', '이동 +5!': '+5 moves!',
  '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', '목표': 'Goal', '점수': 'Score', '얼음': 'Ice', '바위': 'Boulders', '보너스!': 'Bonus!', '섞는 중…': 'Shuffling…',
  '오로라 결정': 'Aurora crystals', '결정에 오로라 빛과 반짝임이 돕니다.': 'Crystals shimmer with aurora light.', '심층 광산 보드': 'Deep-core board', '보드가 용암빛 심층 광산으로 바뀝니다.': 'The board becomes a lava-lit deep mine.',
  '이동 +5': '+5 moves', '이동이 다 떨어졌을 때 5번 더 (그 판은 순위·포인트 제외).': 'Five more swaps when you run out (that run is unranked, no points).',
  '점수 {n}': 'score {n}', '이동': 'moves', '한 번 더 맞추면 클리어!': 'One more and it is cleared!',
  '유물 {n}': '{n} relics', '유물': 'Relics', '유물 발굴!': 'Relic out!', '연쇄 ×{n}!': 'Chain ×{n}!', '별 {n} / {m}': '{n} / {m} stars', '🔒 앞 단계를 먼저 클리어': '🔒 clear the level before',
  '잠긴 단계입니다': 'This level is locked',
});
const SLUG = 'prismine', BEST = 'prismine.best', EXTRA = 'prismine-moves5';
const en = () => getLang() === 'en', lname = (l) => (en() ? l.en : l.name);
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST]);
let aurora = false, deep = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'prismine-skin-aurora', name: tr('오로라 결정'), about: tr('결정에 오로라 빛과 반짝임이 돕니다.'), price: 150 },
  { id: 'prismine-board-deep', name: tr('심층 광산 보드'), about: tr('보드가 용암빛 심층 광산으로 바뀝니다.'), price: 120 },
  { id: EXTRA, name: tr('이동 +5'), about: tr('이동이 다 떨어졌을 때 5번 더 (그 판은 순위·포인트 제외).'), price: 40, consumable: true },
], onChange: (o) => { aurora = o.has('prismine-skin-aurora'); deep = o.has('prismine-board-deep'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
const COLORS = ['#ff4d6d', '#4d8dff', '#3ddc84', '#ffc93d', '#b46bff', '#e8f4ff'];
const NAMES = ['루비', '사파이어', '에메랄드', '토파즈', '자수정', '다이아'], NAMES_EN = ['Ruby', 'Sapphire', 'Emerald', 'Topaz', 'Amethyst', 'Diamond'];

let S = null, li = 0, canvas = null, ctx = null, dpr = 1, geo = { x: 0, y: 0, cs: 48 };
let disp = new Map(), ice = [], queue = [], phase = null, phaseT0 = 0, shownScore = 0, sel = -1, cursor = -1, drag = null, idleT = 0, finishing = false, banner = null;

// ---- screens ----
function title() {
  fx.clear(); S = null; canvas = null; const best = store.get(BEST) || {};
  app.innerHTML = `<section class="title"><h1>PRISMINE</h1><p class="dim">${tr('광부 로봇과 함께 결정을 캐세요. 이웃한 두 결정을 바꿔 같은 색 3개 이상을 한 줄로 맞춥니다. 4개는 광선, ㄱ·ㅗ 모양은 폭탄, 5개는 프리즘 — 특수 결정끼리 바꾸면 더 크게 터집니다.')}</p>
    <div class="levels">${LEVELS.map((l, i) => { const b = best[l.id]; const open = canPlay(i, best);
      return `<button data-l="${i}" class="${b ? 'done' : ''}${open ? '' : ' locked'}"${open ? '' : ' disabled'}><b>${i + 1}. ${lname(l)}</b><span>${goalText(l)} · ${tr('이동 {n}', { n: l.moves })}</span><span>${!open ? tr('🔒 앞 단계를 먼저 클리어') : b ? tr('최고 {n}점 {s}', { n: b.n, s: '★'.repeat(b.st) }) : tr('기록 없음')}</span></button>`; }).join('')}</div>
    <p class="total">★ ${tr('별 {n} / {m}', { n: totalStars(best), m: LEVELS.length * 3 })}</p>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${en() ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('끌거나 두 번 눌러 바꾸기 · 키보드: 방향키로 고르고 Space 후 방향키 · H 힌트 · R 다시 · M 소리 · Esc 처음')}</p></section>`;
}
const DEBUG = !!new URLSearchParams(location.search).get('debug');
const canPlay = (i, best = store.get(BEST) || {}) => DEBUG || isUnlocked(i, best);
function goalText(l) {
  const g = l.goals, out = [];
  if (g.score) out.push(tr('점수 {n}', { n: g.score }));
  if (g.gem) for (const [c, n] of g.gem) out.push(`${(en() ? NAMES_EN : NAMES)[c]} ${n}`);
  if (g.relic) out.push(tr('유물 {n}', { n: g.relic }));
  if (g.ice) out.push(tr('얼음'));
  if (g.boulder) out.push(tr('바위'));
  return out.join(' · ');
}
function start(i) {
  if (!canPlay(i)) { flash(tr('잠긴 단계입니다')); return; }
  fx.clear(); li = i; S = newRun(LEVELS[i].id); finishing = false; sel = -1; cursor = -1; drag = null; banner = null; queue = []; phase = null;
  portal.levelStart(i + 1);
  const n = shop.count(EXTRA), L = LEVELS[i];
  app.innerHTML = `<div class="play"><div class="hud"></div><canvas id="game"></canvas>
    <div class="bar">${L.tip ? `<span class="tip">${en() ? L.tipEn : L.tip}</span>` : ''}${n ? `<button class="extra" data-extra title="${tr('이동 +5를 쓰면 이 판은 순위·포인트에서 빠집니다')}">➕ ${tr('이동 +5 ({n})', { n })}</button>` : ''}</div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); hudText = ''; hud(); fit(); bind();
  disp = new Map(); applySnap(S.phases[0], true); ice = S.phases[0].ice.slice(); shownScore = 0; idleT = performance.now();
  requestAnimationFrame(loop);
}
function fit() {
  if (!canvas || !S) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  const W0 = innerWidth, H0 = innerHeight;
  canvas.style.width = `${W0}px`; canvas.style.height = `${H0}px`; canvas.width = Math.round(W0 * dpr); canvas.height = Math.round(H0 * dpr);
  // wide and short screens (phones held sideways, small laptop windows): the HUD becomes a column on the left
  const side = W0 > H0 * 1.25 && H0 < 720; $('.play')?.classList.toggle('side', side);
  if (side) {
    const left = Math.min(240, W0 * 0.3), bottom = 8, cs = Math.floor(Math.min((W0 - left - 24) / S.w, (H0 - bottom - 16) / S.h, 76));
    geo = { cs, x: Math.round(left + (W0 - left - cs * S.w) / 2), y: Math.round((H0 - cs * S.h) / 2) };
  } else {
    const top = ($('.hud')?.offsetHeight || 64) + 4, bottom = 52, cs = Math.floor(Math.min((W0 - 16) / S.w, (H0 - top - bottom - 12) / S.h, 76));
    geo = { cs, x: Math.round((W0 - cs * S.w) / 2), y: Math.round(top + 6 + (H0 - top - bottom - 12 - cs * S.h) / 2) };
  }
}
addEventListener('resize', fit);
const fx = createFx({ slug: SLUG, toggle: { css: 'right:8px;bottom:8px' }, toScreen: (x, y) => { const r = canvas?.getBoundingClientRect(); if (!r) return null; return { x: r.left + geo.x + (x + 0.5) * geo.cs, y: r.top + geo.y + (y + 0.5) * geo.cs }; } });

// ---- animation: every phase snapshot from logic.js becomes tweens on `disp` (id → drawn gem) ----
const busy = () => !!phase || queue.length > 0;
function applySnap(p, instant) {
  const seen = new Set(), now = performance.now(), newPerCol = new Map();
  p.cells.forEach((g, i) => { if (g && !disp.has(g.id)) newPerCol.set(i % S.w, (newPerCol.get(i % S.w) || 0) + 1); });
  p.cells.forEach((g, i) => {
    if (!g) return; seen.add(g.id);
    const x = i % S.w, y = (i / S.w) | 0, d = disp.get(g.id);
    if (d) Object.assign(d, { fx: d.x, fy: d.y, tx: x, ty: y, c: g.c, sp: g.sp, hp: g.hp, t0: now });
    else {
      // new gems drop in from above their column, stacked in order
      const y0 = instant ? y : y - newPerCol.get(x);
      disp.set(g.id, { x, y: y0, fx: x, fy: y0, tx: x, ty: y, c: g.c, sp: g.sp, hp: g.hp, t0: now, pop: 0 });
    }
  });
  for (const [id, d] of disp) if (!seen.has(id) && !d.dying) { d.dying = now; }
}
function startPhase(p) {
  phase = p; phaseT0 = performance.now();
  const before = new Map([...disp].map(([id, d]) => [id, d.sp]));
  applySnap(p, false);
  ice = p.ice.slice();
  phase.dur = { swap: 150, convert: 320, clear: 260, fall: 0, shuffle: 420, finale: 520, start: 0 }[p.kind] ?? 200;
  if (p.kind === 'fall') {
    let far = 0; for (const d of disp.values()) far = Math.max(far, d.ty - d.fy);
    phase.dur = far ? Math.min(420, 110 + far * 45) : 0;
  }
  if (p.kind === 'clear') {
    const n = p.hit.length;
    sfx.play(p.fired?.length ? 'hit' : n >= 5 ? 'harvest' : 'coin');
    for (const i of p.hit) fx.burst({ x: i % S.w, y: (i / S.w) | 0 }, 'spark', { count: 0.25, color: COLORS[Math.max(0, prevColor(i))] || '#fff' });
    for (const f of p.fired || []) {
      const at = { x: f.i % S.w, y: (f.i / S.w) | 0 };
      if (f.sp === 'b') { fx.shockwave(at, { radius: geo.cs * 1.6, ms: 380, color: '#ffd35a' }); fx.shake({ intensity: 0.25 }); }
      else if (f.sp === 'p') { fx.burst(at, 'energy', { count: 1, color: '#ffffff' }); fx.flash({ color: '#fff', alpha: 0.2, duration: 160 }); }
      else beams.push({ i: f.i, sp: f.sp, t0: performance.now() });
    }
    for (const k of p.created || []) { const id = p.cells[k.at]?.id; const d = disp.get(id); if (d) d.pop = performance.now(); sfx.play('heal'); }
    const gain = p.score - shownScore;
    if (gain > 0 && n) { const mid = p.hit[(n / 2) | 0]; fx.text({ x: mid % S.w, y: (mid / S.w) | 0 }, `+${gain}${p.mult > 1 ? ` ×${p.mult}` : ''}`, { color: p.mult > 2 ? '#ffd35a' : '#fff', size: p.mult > 2 ? 1.3 : 1 }); }
    if (p.mult >= 4) fx.shake({ intensity: 0.15 });
    if (p.mult >= 3 && !p.finale && n) banner = { text: tr('연쇄 ×{n}!', { n: p.mult }), t0: performance.now(), small: true };
    shownScore = p.score;
  }
  if (p.kind === 'fall' && p.relics) {
    for (const i of p.relics) { const at = { x: i % S.w, y: (i / S.w) | 0 }; fx.burst(at, 'energy', { count: 0.8, color: '#ffb84d' }); fx.text(at, '+200', { color: '#ffb84d', size: 1.3 }); }
    banner = { text: tr('유물 발굴!'), t0: performance.now(), small: true }; sfx.play('harvest'); shownScore = p.score;
  }
  if (p.kind === 'finale') { banner = { text: tr('보너스!'), t0: performance.now() }; sfx.play('win'); }
  if (p.kind === 'shuffle') { banner = { text: tr('섞는 중…'), t0: performance.now() }; sfx.play('move'); }
  if (p.kind === 'convert') { sfx.play('heal'); for (const [id, d] of disp) if (d.sp && before.get(id) !== d.sp) d.pop = performance.now(); }
}
let lastCells = null;
const prevColor = (i) => lastCells?.[i]?.c ?? -1;
let beams = [];
function stepAnim(now) {
  if (!phase && queue.length) { lastCells = currentCells(); startPhase(queue.shift()); }
  if (phase && now - phaseT0 >= phase.dur) {
    for (const d of disp.values()) { d.x = d.tx; d.y = d.ty; d.fx = d.tx; d.fy = d.ty; }
    phase = null;
    if (!queue.length) { for (const [id, d] of disp) if (d.dying) disp.delete(id); onSettled(); }
  }
  if (phase) {
    const k = phase.dur ? Math.min(1, (now - phaseT0) / phase.dur) : 1;
    const e = phase.kind === 'fall' ? k * k * (1.6 - 0.6 * k) : 1 - (1 - k) * (1 - k);
    for (const d of disp.values()) { d.x = d.fx + (d.tx - d.fx) * e; d.y = d.fy + (d.ty - d.fy) * e; }
  }
  for (const [id, d] of disp) if (d.dying && now - d.dying > 260) disp.delete(id);
}
function currentCells() { const out = []; for (const d of disp.values()) if (!d.dying) out[d.ty * S.w + d.tx] = d; return out; }
function onSettled() {
  idleT = performance.now();
  if (S.result && !finishing) { finishing = true; setTimeout(finish, S.result.won ? 700 : 500); }
  else if (!S.result) { const g = goalState(S); if (S.movesLeft <= 3 && S.movesLeft > 0) flash(`${tr('이동')} ${S.movesLeft}`); void g; }
}

// ---- input ----
function cellAt(clientX, clientY) {
  const r = canvas.getBoundingClientRect(), x = Math.floor((clientX - r.left - geo.x) / geo.cs), y = Math.floor((clientY - r.top - geo.y) / geo.cs);
  if (x < 0 || y < 0 || x >= S.w || y >= S.h) return -1;
  return y * S.w + x;
}
function bind() {
  canvas.addEventListener('pointerdown', (e) => {
    if (!S || S.result || busy()) return;
    const i = cellAt(e.clientX, e.clientY); if (i < 0) { sel = -1; return; }
    cursor = -1; idleT = performance.now();
    if (sel >= 0 && sel !== i && neighbours(sel, i)) { const a = sel; sel = -1; trySwap(a, i); return; }
    sel = i; drag = { i, x: e.clientX, y: e.clientY }; canvas.setPointerCapture?.(e.pointerId); sfx.play('click');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || busy()) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, far = geo.cs * 0.35;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < far) return;
    const { i } = drag, x = i % S.w, y = (i / S.w) | 0; drag = null;
    const j = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? (x < S.w - 1 ? i + 1 : -1) : (x > 0 ? i - 1 : -1)) : (dy > 0 ? (y < S.h - 1 ? i + S.w : -1) : (y > 0 ? i - S.w : -1));
    if (j >= 0) { sel = -1; trySwap(i, j); }
  });
  const up = () => { drag = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}
const neighbours = (a, b) => (Math.abs(a - b) === 1 && ((a / S.w) | 0) === ((b / S.w) | 0)) || Math.abs(a - b) === S.w;
const wobbles = [];
function trySwap(a, b) {
  if (!S || S.result || busy()) return;
  if (!canSwap(S, a, b)) {
    sfx.play('deny');
    const ga = disp.get(S.cell[a]?.id), gb = disp.get(S.cell[b]?.id);
    if (ga && gb) wobbles.push({ ga, gb, ax: a % S.w, ay: (a / S.w) | 0, bx: b % S.w, by: (b / S.w) | 0, t0: performance.now() });
    return;
  }
  move(S, a, b); sfx.play('move');
  queue.push(...S.phases);
}

// ---- drawing ----
function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  stepAnim(now); draw(now); hud();
}
function gemPath(c, r) {
  ctx.beginPath();
  if (c === 0) { for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } }
  else if (c === 1) { ctx.moveTo(0, -r); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.8, 0); }
  else if (c === 2) { const q = r * 0.42; ctx.moveTo(-q, -r); ctx.lineTo(q, -r); ctx.lineTo(r, -q); ctx.lineTo(r, q); ctx.lineTo(q, r); ctx.lineTo(-q, r); ctx.lineTo(-r, q); ctx.lineTo(-r, -q); }
  else if (c === 3) { ctx.moveTo(0, -r); ctx.lineTo(r * 0.95, r * 0.75); ctx.lineTo(-r * 0.95, r * 0.75); }
  else if (c === 4) ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  else { for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.5 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } }
  ctx.closePath();
}
function drawGem(d, t) {
  const cs = geo.cs, cx = geo.x + (d.x + 0.5) * cs, cy = geo.y + (d.y + 0.5) * cs;
  let s = 1, a = 1;
  if (d.dying) { const k = Math.min(1, (t - d.dying) / 240); s = 1 + k * 0.4; a = 1 - k; }
  if (d.pop) { const k = (t - d.pop) / 300; if (k < 1) s *= 1 + Math.sin(k * Math.PI) * 0.35; }
  if (d.y < -0.9) return;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.globalAlpha = a;
  const r = cs * 0.36;
  if (d.c === BOULDER) {
    ctx.fillStyle = '#5b5f6e'; ctx.beginPath(); ctx.moveTo(-r, r * 0.2); ctx.lineTo(-r * 0.6, -r * 0.8); ctx.lineTo(r * 0.4, -r); ctx.lineTo(r, -r * 0.1); ctx.lineTo(r * 0.7, r * 0.85); ctx.lineTo(-r * 0.5, r); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff18'; ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.8); ctx.lineTo(r * 0.4, -r); ctx.lineTo(0, -r * 0.2); ctx.closePath(); ctx.fill();
    if (d.hp >= 2) { ctx.strokeStyle = '#9aa0b4'; ctx.lineWidth = 2; ctx.strokeRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6); }
    else { ctx.strokeStyle = '#1d1f28'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-r * 0.2, -r * 0.7); ctx.lineTo(0, -r * 0.1); ctx.lineTo(-r * 0.3, r * 0.3); ctx.lineTo(r * 0.1, r * 0.8); ctx.stroke(); }
    ctx.restore(); return;
  }
  if (d.c === RELIC) {
    // an amber tablet with a carved spiral: reads as "not a crystal" by shape as well as colour
    const bob = Math.sin(t / 300 + d.tx) * 0.04;
    ctx.rotate(bob); ctx.shadowColor = '#ffb84d'; ctx.shadowBlur = 10;
    const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, '#ffe2a8'); g.addColorStop(0.5, '#e09a3a'); g.addColorStop(1, '#8a4f12');
    ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-r * 0.8, -r, r * 1.6, r * 2, r * 0.35); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = '#4a2a08'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); for (let k = 0; k <= 26; k++) { const a = k * 0.5, q = r * 0.045 * k * 0.5; ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q); } ctx.stroke();
    ctx.fillStyle = '#4a2a08'; tri(0, r * 0.72, 0, 1);
    ctx.restore(); return;
  }
  if (d.c === PRISM || d.sp === 'p') {
    const g = ctx.createConicGradient ? ctx.createConicGradient(t / 600, 0, 0) : null;
    if (g) { ['#ff4d6d', '#ffc93d', '#3ddc84', '#4d8dff', '#b46bff', '#ff4d6d'].forEach((c, k) => g.addColorStop(k / 5, c)); ctx.fillStyle = g; } else ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffffcc'; ctx.beginPath(); ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  const col = COLORS[d.c] || '#888';
  if (d.sp === 'b') { ctx.shadowColor = col; ctx.shadowBlur = 14 + Math.sin(t / 120) * 4; }
  const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, col); g.addColorStop(1, shade(col));
  ctx.fillStyle = g; gemPath(d.c, r); ctx.fill(); ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#ffffff70'; ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.35, r * 0.25, r * 0.12, -0.6, 0, Math.PI * 2); ctx.fill();
  if (aurora) { const k = (Math.sin(t / 400 + d.tx + d.ty * 1.7) + 1) / 2; ctx.globalAlpha = a * 0.35 * k; ctx.fillStyle = `hsl(${(t / 15 + d.tx * 40) % 360},90%,70%)`; gemPath(d.c, r); ctx.fill(); ctx.globalAlpha = a;
    if (k > 0.92) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(r * 0.4, -r * 0.5, 2, 0, 7); ctx.fill(); } }
  if (d.sp === 'h' || d.sp === 'v') {
    ctx.fillStyle = '#ffffffd0';
    if (d.sp === 'h') { ctx.fillRect(-r * 0.85, -2, r * 1.7, 4); tri(-r * 0.95, 0, -1, 0); tri(r * 0.95, 0, 1, 0); }
    else { ctx.fillRect(-2, -r * 0.85, 4, r * 1.7); tri(0, -r * 0.95, 0, -1); tri(0, r * 0.95, 0, 1); }
  }
  if (d.sp === 'b') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}
function tri(x, y, dx, dy) { const k = 6; ctx.beginPath(); ctx.moveTo(x + dx * k, y + dy * k); ctx.lineTo(x - dy * k * 0.6, y + dx * k * 0.6); ctx.lineTo(x + dy * k * 0.6, y - dx * k * 0.6); ctx.fill(); }
function shade(hex) { const n = parseInt(hex.slice(1), 16), f = (v) => Math.round(v * 0.45); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }
function draw(t) {
  const W0 = canvas.width / dpr, H0 = canvas.height / dpr, cs = geo.cs;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W0, H0);
  // board
  for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) {
    const i = y * S.w + x; if (S.hole[i]) continue;
    const px = geo.x + x * cs, py = geo.y + y * cs;
    ctx.fillStyle = deep ? ((x + y) % 2 ? '#2a120c' : '#33170e') : ((x + y) % 2 ? '#141a36' : '#19203f'); ctx.fillRect(px, py, cs, cs);
    if (ice[i] > 0) {
      ctx.fillStyle = ice[i] > 1 ? '#8fd8ff66' : '#8fd8ff33'; ctx.fillRect(px + 2, py + 2, cs - 4, cs - 4);
      ctx.strokeStyle = '#cfefff88'; ctx.lineWidth = ice[i] > 1 ? 2.5 : 1.2; ctx.strokeRect(px + 3, py + 3, cs - 6, cs - 6);
      if (ice[i] === 1) { ctx.beginPath(); ctx.moveTo(px + cs * 0.2, py + cs * 0.3); ctx.lineTo(px + cs * 0.45, py + cs * 0.5); ctx.lineTo(px + cs * 0.4, py + cs * 0.75); ctx.stroke(); }
    }
  }
  if (deep) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(W0 / 2, geo.y + S.h * cs, 10, W0 / 2, geo.y + S.h * cs, S.h * cs); g.addColorStop(0, `rgba(255,90,30,${0.16 + 0.05 * Math.sin(t / 500)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(geo.x, geo.y, S.w * cs, S.h * cs); ctx.restore(); }
  // relic levels: the lowest cell of every column is an exit
  if (S.L.goals.relic) for (let x = 0; x < S.w; x++) {
    let y = S.h - 1; while (y >= 0 && S.hole[y * S.w + x]) y--; if (y < 0) continue;
    const px = geo.x + x * cs, py = geo.y + y * cs, k = 0.5 + 0.5 * Math.sin(t / 400 + x);
    ctx.fillStyle = `rgba(255,184,77,${0.1 + 0.08 * k})`; ctx.fillRect(px + 2, py + cs * 0.72, cs - 4, cs * 0.28 - 2);
    ctx.fillStyle = `rgba(255,184,77,${0.45 + 0.3 * k})`; tri(px + cs / 2, py + cs - 9, 0, 1);
  }
  // board frame (clips the gems that drop in from above)
  ctx.save(); ctx.beginPath(); ctx.rect(geo.x, geo.y, S.w * cs, S.h * cs); ctx.clip();
  // wobble for refused swaps
  for (let k = wobbles.length - 1; k >= 0; k--) {
    const w = wobbles[k], e = (t - w.t0) / 260; if (e >= 1) { w.ga.x = w.ax; w.ga.y = w.ay; w.gb.x = w.bx; w.gb.y = w.by; wobbles.splice(k, 1); continue; }
    const m = Math.sin(e * Math.PI) * 0.3; w.ga.x = w.ax + (w.bx - w.ax) * m; w.ga.y = w.ay + (w.by - w.ay) * m; w.gb.x = w.bx + (w.ax - w.bx) * m; w.gb.y = w.by + (w.ay - w.by) * m;
  }
  for (const d of disp.values()) drawGem(d, t);
  // beams from fired line specials
  for (let k = beams.length - 1; k >= 0; k--) {
    const b = beams[k], e = (t - b.t0) / 320; if (e >= 1) { beams.splice(k, 1); continue; }
    const x = b.i % S.w, y = (b.i / S.w) | 0; ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - e)})`;
    if (b.sp === 'h') ctx.fillRect(geo.x, geo.y + (y + 0.5) * cs - cs * 0.18 * (1 - e), S.w * cs, cs * 0.36 * (1 - e));
    else ctx.fillRect(geo.x + (x + 0.5) * cs - cs * 0.18 * (1 - e), geo.y, cs * 0.36 * (1 - e), S.h * cs);
  }
  ctx.restore();
  // selection, keyboard cursor, idle hint
  if (sel >= 0) ring(sel, '#ffffff', 3);
  if (cursor >= 0) ring(cursor, '#ffd35a', 2);
  if (!busy() && !S.result && t - idleT > 6000) { const m = listMoves(S)[0]; if (m) { const p = 0.5 + 0.5 * Math.sin(t / 180); ctx.globalAlpha = p; ring(m[0], '#4affb4', 2); ring(m[1], '#4affb4', 2); ctx.globalAlpha = 1; } }
  if (banner) { const e = (t - banner.t0) / 1100; if (e >= 1) banner = null; else { ctx.globalAlpha = Math.min(1, (1 - e) * 2); ctx.fillStyle = '#ffd35a'; ctx.font = `800 ${Math.round(cs * (banner.small ? 0.55 : 0.8))}px system-ui`; ctx.textAlign = 'center'; ctx.lineWidth = 4; ctx.strokeStyle = '#000a'; ctx.lineJoin = 'round'; ctx.strokeText(banner.text, geo.x + S.w * cs / 2, geo.y + S.h * cs / 2); ctx.textAlign = 'center'; ctx.fillText(banner.text, geo.x + S.w * cs / 2, geo.y + S.h * cs / 2); ctx.globalAlpha = 1; } }
}
function ring(i, color, w) { const cs = geo.cs, x = geo.x + (i % S.w) * cs, y = geo.y + ((i / S.w) | 0) * cs; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.roundRect(x + 3, y + 3, cs - 6, cs - 6, 8); ctx.stroke(); }

let hudText = '';
function hud() {
  const h = $('.hud'); if (!h) return;
  const L = LEVELS[li], score = busy() ? shownScore : S.score, st = starsFor(L, score);
  const goals = goalState(S).map((g) => {
    const icon = g.kind === 'score' ? '◎' : g.kind === 'ice' ? '❄' : g.kind === 'boulder' ? '⛰' : g.kind === 'relic' ? '<i class="relic"></i>' : `<i class="gem" style="background:${COLORS[g.c]}"></i>`;
    const val = g.kind === 'score' ? `${Math.min(score, g.need)}/${g.need}` : g.kind === 'gem' ? `${g.have}/${g.need}` : `${g.have}`;
    return `<span class="goal ${g.done ? 'done' : ''}">${icon} ${g.done ? '✓' : val}</span>`;
  }).join('');
  const next = L.stars.find((s) => s > score) || L.stars[2], pct = Math.min(100, Math.round((score / L.stars[2]) * 100));
  const txt = `<div class="top"><b>${li + 1}. ${lname(L)}${S.unranked ? ' ⓤ' : ''}</b><span class="moves">${tr('이동')} <b>${S.movesLeft}</b></span></div>
    <div class="goals">${goals}</div>
    <div class="score"><span>${score}</span><div class="meter"><i style="width:${pct}%"></i>${L.stars.slice(1).map((s) => `<em style="left:${Math.round((s / L.stars[2]) * 100)}%"></em>`).join('')}</div><span class="stars">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</span></div>`;
  void next;
  if (txt !== hudText) { h.innerHTML = txt; hudText = txt; }
}

// ---- end ----
function finish() {
  if (!S || !canvas || !S.result) return;
  const r = S.result, L = LEVELS[li];
  let rp = 0, note = '';
  if (r.won) {
    sfx.play('win'); fx.victory({});
    if (!S.unranked) {
      rp = portal.result({ level: li + 1, score: r.score, grade: r.grade, mode: L.id, seconds: r.moves, stars: r.stars, proof: { moves: encodeLog(S) }, clear: true });
      const best = store.get(BEST) || {}; if (!best[L.id] || r.score > best[L.id].n) { best[L.id] = { n: r.score, g: r.grade, st: r.stars }; store.set(BEST, best); cloud.push(); }
    }
    note = S.unranked ? tr('연습 판 — 이동 +5를 써서 기록 안 함') : portal.embedded ? `${tr('BIT PARK에 검증 기록을 보냈습니다. ')}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다');
  } else sfx.play('lose');
  const n = shop.count(EXTRA);
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${r.won ? tr('클리어!') : tr('이동 소진')}</h1>${r.won ? `<p class="big">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</p>` : ''}<p>${tr('{s}점 · 별 {st} · 남은 이동 {m}', { s: r.score, st: r.stars, m: r.movesLeft })}</p>
    <p class="dim">${note}</p>
    <div class="row"><button data-l="${li}">${tr('다시')}</button>${r.won && li + 1 < LEVELS.length ? `<button data-l="${li + 1}">${tr('다음 단계')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div></section>`;
  void n;
}
async function useExtra() {
  if (!S || S.result || busy()) return;
  if (!(await shop.use(EXTRA, `${S.L.id}:${S.moves}`))) return;
  addMoves(S, 5); flash(tr('이동 +5!')); sfx.play('heal');
  const b = $('.extra'); if (b) b.remove();
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1300); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.l) return start(+d.l);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(en() ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if ('extra' in d) return useExtra();
});
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') { flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)')); return; }
  if (!S || !canvas) return;
  const a = ARROWS[e.code];
  if (a) {
    idleT = performance.now();
    if (cursor < 0) cursor = sel >= 0 ? sel : ((S.h / 2) | 0) * S.w + ((S.w / 2) | 0);
    const x = cursor % S.w + a[0], y = ((cursor / S.w) | 0) + a[1];
    if (x >= 0 && y >= 0 && x < S.w && y < S.h) {
      const j = y * S.w + x;
      if (sel >= 0) { const i = sel; sel = -1; trySwap(i, j); } else cursor = j;
    }
  } else if (e.code === 'Space' || e.code === 'Enter') { if (cursor >= 0) { sel = sel === cursor ? -1 : cursor; sfx.play('click'); } }
  else if (e.code === 'KeyH') idleT = -1e9;
  else if (e.code === 'KeyR' && !busy()) start(li);
  else if (e.code === 'Escape') title();
  else return;
  e.preventDefault();
});
cloud.pull().then((changed) => { if (changed && !S) title(); });
if (DEBUG) { window.__pm = { S: () => S, busy, start, trySwap, geo: () => geo }; window.__fx = fx; }
title();
