// BRICKSTAR — browser side: fixed-step loop, keyboard / drag input, drawing, FX, portal. The per-tick input codes are
// the BIT PARK proof (verify.js) and decide the airobotphysical RP (portal.js). Effects (./fx.js) only draw on top.
import { STAGES, POWERS, TICK, W, H, R, PADDLE_Y, PADDLE_H, BW, BH, newGame, step, pw, encodeInputs, continueRun, newSurvival, progress, nextStarHint, DANGER_Y, MAX_TICKS } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('brickstar', {
  '패들로 공을 튕겨 블록을 모두 부수세요. 회색 금속은 부서지지 않고, 주황 폭발 블록은 주변까지 부숩니다. 떨어지는 캡슐을 받으면 넓은 패들·멀티볼·레이저 같은 힘이 생깁니다. 공을 놓치지 않고 기준 시간 안에 깨면 S.':
    'Bounce the ball with your paddle and break every block. Grey metal never breaks; orange blast blocks take their neighbours with them. Catch falling capsules for a wide paddle, multi-ball, lasers and more. Clear a stage without dropping a ball and inside the par time for an S.',
  '기준 {p}초': 'par {p}s', '최고 {n}점 ({g})': 'best {n} ({g})', '기록 없음': 'not cleared',
  '←→ / A D 이동 · Space 발사 · 끌어서 이동, 탭 발사 · P 일시정지 · M 소리': '←→ / A D move · Space launch · drag to move, tap to launch · P pause · M sound',
  '🛒 PP 상점': '🛒 PP shop', '처음으로': 'Stages', '다시': 'Retry', '다음 스테이지': 'Next stage', '클리어!': 'Cleared!', '게임 오버': 'Game over',
  '{s}점 · {t}초 · 놓친 공 {l}': '{s} pts · {t}s · balls lost {l}', 'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}',
  '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points', '연습 판 — 이어하기를 써서 기록 안 함': 'Practice run — a continue was used, not recorded',
  '이어하기 ({n})': 'Continue ({n})', '이어하면 이 판은 순위·포인트에서 빠집니다': 'Continuing takes this run out of ranking and points', '일시정지 — P 또는 탭으로 계속': 'Paused — P or tap to resume',
  '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', '공을 쏘세요 (Space · 탭)': 'Launch the ball (Space · tap)',
  '불꽃 공': 'Ember ball', '공이 불꽃 꼬리를 끌며 날아갑니다.': 'The ball trails fire.', '네온 패들': 'Neon paddle', '패들이 무지갯빛 네온으로 빛납니다.': 'A rainbow neon paddle.',
  '이어하기': 'Continue', '공을 모두 잃었을 때 공 하나로 이어서 합니다 (그 판은 순위·포인트 제외).': 'After losing every ball, carry on with one more (that run is unranked, no points).',
  '★ {n}/{m}': '★ {n}/{m}', '🔒 앞 스테이지를 깨면 열립니다': '🔒 Clear the stage before it', '∞ 서바이벌 — 오늘의 벽': '∞ Survival — today\'s wall',
  '벽이 한 줄씩 내려옵니다. 빨간 선에 닿기 전에 부수세요. 모두에게 같은 벽, 날마다 새로 바뀝니다.': 'The wall sinks one row at a time — break it before it reaches the red line. Same wall for everyone, new every day.',
  '🔒 스테이지 {n}개를 깨면 열립니다 ({c}/{n})': '🔒 Clear {n} stages to open ({c}/{n})', '오늘 {t} · 최고 {b}': 'today {t} · best {b}', '{n}점 · {r}줄': '{n} pts · {r} rows', '없음': 'none',
  '벽이 내려옵니다 — 빨간 선에 닿기 전에 부수세요': 'The wall is sinking — break it before it reaches the red line', '서바이벌 끝': 'Survival over', '끝까지 버텼습니다!': 'You held the wall to the end!',
  '{s}점 · {r}줄 · {t}초 · 블록 {b}개': '{s} pts · {r} rows · {t}s · {b} blocks', '새 기록!': 'New best!', '오늘의 최고 기록!': 'Best of today!', '서바이벌 기록은 이 기기에만 남고 포인트는 없습니다': 'Survival records stay on this device and give no points',
  '싹쓸이 +500': 'Sweep +500', '다음 ★: 기준 {p}초 안에 깨기': 'Next ★: clear inside {p}s', '다음 ★: 공을 덜 놓치기': 'Next ★: drop fewer balls', '다음 ★: 공을 놓치지 않고 기준 {p}초 안에': 'Next ★: no dropped ball, inside {p}s',
  '관통 공': 'Pierce', '{r}줄': '{r} rows',
  '넓은 패들': 'Wide', '멀티볼': 'Multi-ball', '느린 공': 'Slow', '레이저': 'Laser', '붙잡기': 'Catch', '생명': 'Life',
});
const SLUG = 'brickstar', BEST = 'brickstar.best', SV = 'brickstar.survival', CONT = 'brickstar-continue';
const qs = new URLSearchParams(location.search), openAll = !!(qs.get('unlock') || qs.get('debug'));
const today = () => Math.floor(Date.now() / 86400000), star3 = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
const en = () => getLang() === 'en', sname = (s) => (en() ? s.en : s.name);
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST, SV]);
let ember = false, neon = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'brickstar-ball-ember', name: tr('불꽃 공'), about: tr('공이 불꽃 꼬리를 끌며 날아갑니다.'), price: 150 },
  { id: 'brickstar-paddle-neon', name: tr('네온 패들'), about: tr('패들이 무지갯빛 네온으로 빛납니다.'), price: 120 },
  { id: CONT, name: tr('이어하기'), about: tr('공을 모두 잃었을 때 공 하나로 이어서 합니다 (그 판은 순위·포인트 제외).'), price: 50, consumable: true },
], onChange: (o) => { ember = o.has('brickstar-ball-ember'); neon = o.has('brickstar-paddle-neon'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let S = null, si = 0, canvas = null, ctx = null, dpr = 1, codes = [], acc = 0, last = 0, paused = false, view = { s: 1, ox: 0, oy: 0 };
const keys = { l: false, r: false }, ptr = { x: null, fire: false };
let fireKey = false, trails = [], pops = [];

// ---- screens ----
function title() {
  fx.clear(); S = null; canvas = null; const best = store.get(BEST) || {}, pg = progress(best), sv = store.get(SV) || {};
  const rec = (r) => (r ? tr('{n}점 · {r}줄', r) : tr('없음')), svOpen = pg.survival || openAll;
  app.innerHTML = `<section class="title"><h1>BRICKSTAR</h1><p class="dim">${tr('패들로 공을 튕겨 블록을 모두 부수세요. 회색 금속은 부서지지 않고, 주황 폭발 블록은 주변까지 부숩니다. 떨어지는 캡슐을 받으면 넓은 패들·멀티볼·레이저 같은 힘이 생깁니다. 공을 놓치지 않고 기준 시간 안에 깨면 S.')}</p>
    <p class="stars">${tr('★ {n}/{m}', { n: pg.stars, m: pg.max })}</p>
    <div class="levels">${STAGES.map((s, i) => { const p = pg.stages[i], open = p.open || openAll; return `<button data-l="${i}" class="${p.cleared ? 'done' : ''}${i === pg.next ? ' next' : ''}" ${open ? '' : 'disabled'}><b>${i + 1}. ${sname(s)} <i class="st">${p.cleared ? star3(p.stars) : ''}</i></b><span>${!open ? tr('🔒 앞 스테이지를 깨면 열립니다') : `${tr('기준 {p}초', { p: s.par })} · ${best[s.id] ? tr('최고 {n}점 ({g})', { n: best[s.id].n, g: best[s.id].g }) : tr('기록 없음')}`}</span></button>`; }).join('')}</div>
    <button data-sv class="sv" ${svOpen ? '' : 'disabled'}><b>${tr('∞ 서바이벌 — 오늘의 벽')}</b><span>${svOpen ? `${tr('벽이 한 줄씩 내려옵니다. 빨간 선에 닿기 전에 부수세요. 모두에게 같은 벽, 날마다 새로 바뀝니다.')}<br>${tr('오늘 {t} · 최고 {b}', { t: rec(sv.day === today() ? sv.today : null), b: rec(sv.best) })}` : tr('🔒 스테이지 {n}개를 깨면 열립니다 ({c}/{n})', { n: 3, c: pg.cleared })}</span></button>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${en() ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('←→ / A D 이동 · Space 발사 · 끌어서 이동, 탭 발사 · P 일시정지 · M 소리')}</p></section>`;
}
function start(i) {
  fx.clear(); si = i; S = i < 0 ? newSurvival(today()) : newGame(STAGES[i].id); codes = []; hudText = ''; acc = 0; last = 0; paused = false; trails = []; pops = []; ptr.x = null;
  if (i >= 0) portal.levelStart(i + 1);
  app.innerHTML = `<div class="play"><div class="hud"></div><canvas id="game"></canvas><div class="tip"></div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); fit(); bind();
  const st = S.st; $('.tip').textContent = i < 0 ? tr('벽이 내려옵니다 — 빨간 선에 닿기 전에 부수세요') : st.tip ? (en() ? st.tipEn : st.tip) : tr('공을 쏘세요 (Space · 탭)');
  requestAnimationFrame(loop);
}
function fit() {
  if (!canvas) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  const W0 = innerWidth, H0 = innerHeight, top = 34, s = Math.min(W0 / W, (H0 - top) / H);
  canvas.style.width = `${W0}px`; canvas.style.height = `${H0}px`; canvas.width = Math.round(W0 * dpr); canvas.height = Math.round(H0 * dpr);
  view = { s, ox: Math.round((W0 - s * W) / 2), oy: Math.round(top + (H0 - top - s * H) / 2) };
}
addEventListener('resize', fit);
const toScreen = (x, y) => ({ x: view.ox + x * view.s, y: view.oy + y * view.s });
const fx = createFx({ slug: SLUG, toggle: { css: 'left:8px;bottom:8px' }, toScreen: (x, y) => { const r = canvas?.getBoundingClientRect(); if (!r) return null; const p = toScreen(x, y); return { x: r.left + p.x, y: r.top + p.y }; } });

// ---- input: everything becomes one code per tick (move 0/1/2 + 3 when firing) ----
function bind() {
  const fieldX = (e) => (e.clientX - canvas.getBoundingClientRect().left - view.ox) / view.s;
  canvas.addEventListener('pointerdown', (e) => { if (paused) { paused = false; return; } ptr.x = fieldX(e); ptr.fire = true; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') ptr.x = fieldX(e); });
}
function inputCode() {
  let move = 0;
  if (keys.l !== keys.r) { move = keys.l ? 1 : 2; ptr.x = null; }
  else if (ptr.x != null) { const d = ptr.x - S.px; move = Math.abs(d) < 3 ? 0 : d < 0 ? 1 : 2; }
  const fire = fireKey || ptr.fire; ptr.fire = false;
  return move + (fire ? 3 : 0);
}

// ---- loop ----
function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (!paused && !S.result) {
    acc += dt;
    while (acc >= TICK && !S.result) { acc -= TICK; const c = inputCode(); codes.push(c); step(S, c); react(); }
    if (S.result) setTimeout(finish, S.result.won ? 700 : 500);
  }
  for (const b of S.balls) trails.push({ x: b.x, y: b.y, a: 1 }); trails = trails.filter((t) => (t.a -= dt * 4) > 0).slice(-60);
  pops = pops.filter((p) => (p.a -= dt * 1.4) > 0);
  draw(now / 1000); hud();
}
const COL = { 1: '#4ab4ff', 2: '#8a6aff', 3: '#ff5ab4', X: '#ff8a2a', P: '#4affb4', M: '#8a93a8' };
function react() {
  for (const e of S.events) {
    if (e.broke) {
      fx.burst({ x: e.x, y: e.y }, 'spark', { count: 0.35, speed: 0.5, color: COL[e.broke] }); sfx.play('hit');
      if (e.combo >= 10 && e.combo % 10 === 0) pops.push({ x: e.x, y: e.y, t: `x${e.combo}`, a: 1 });
    } else if (e.hit) { fx.hit({ x: e.x, y: e.y }, { type: 'light', color: COL[e.hit] }); sfx.play('click'); }
    else if (e.clang) sfx.play('deny');
    if (e.blast) { fx.burst({ x: e.x, y: e.y }, 'explosion', { count: 0.4 }); fx.shockwave({ x: e.x, y: e.y }, { radius: 70, ms: 420, color: '#ff8a2a' }); fx.shake({ intensity: 0.3 }); }
    if (e.power) { const P = POWERS[e.power]; sfx.play(e.power === 'life' ? 'heal' : 'coin'); fx.burst({ x: e.x, y: e.y }, 'energy', { count: 0.5, color: '#4affb4' }); pops.push({ x: e.x, y: e.y - 14, t: `${P.icon} ${en() ? P.en : P.ko}`, a: 1 }); }
    if (e.lost) { sfx.play('hurt'); fx.vignette({ color: '#400', strength: 0.45, duration: 600 }); fx.shake({ intensity: 0.25 }); }
    if (e.laser) sfx.play('click');
    if (e.launch) { const t = $('.tip'); if (t && !S.st.tip) t.textContent = ''; }
    if (e.sweep) { sfx.play('coin'); pops.push({ x: e.x, y: e.y, t: tr('싹쓸이 +500'), a: 1.4 }); }
    if (e.crush) { fx.shake({ intensity: 0.4 }); fx.vignette({ color: '#400', strength: 0.5, duration: 700 }); }
  }
}

// ---- drawing ----
function draw(t) {
  const W0 = canvas.width / dpr, H0 = canvas.height / dpr, s = view.s;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#05060d'; ctx.fillRect(0, 0, W0, H0);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.ox, dpr * view.oy);
  // field + stars
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d1030'); g.addColorStop(1, '#070818'); ctx.fillStyle = g; ctx.fillRect(0, 30, W, H - 30);
  ctx.fillStyle = '#ffffff30'; for (let i = 0; i < 40; i++) { const x = (i * 97) % W, y = 40 + ((i * 151 + t * (6 + (i % 3) * 4)) % (H - 50)); ctx.fillRect(x, y, 1.2, 1.2); }
  ctx.strokeStyle = '#3a4a9a'; ctx.lineWidth = 2; ctx.strokeRect(1, 31, W - 2, H - 30);
  // survival: the line the wall must not reach, and how long until the next row
  if (S.mode === 'survival') {
    const low = S.bricks.reduce((m, b) => (b.alive && b.k !== 'M' && b.y + BH > m ? b.y + BH : m), 0), near = low > DANGER_Y - BH * 3;
    ctx.strokeStyle = near ? `rgba(255,70,70,${0.55 + 0.4 * Math.sin(t * 10)})` : '#ff464660'; ctx.lineWidth = near ? 2 : 1; ctx.setLineDash([6, 5]);
    ctx.beginPath(); ctx.moveTo(2, DANGER_Y); ctx.lineTo(W - 2, DANGER_Y); ctx.stroke(); ctx.setLineDash([]);
    const left = Math.max(0, (S.nextSink - S.t) * TICK), k = Math.min(1, left / 8.5);
    ctx.fillStyle = '#ffffff18'; ctx.fillRect(2, 32, W - 4, 3); ctx.fillStyle = left < 2 ? '#ff6a6a' : '#4ab4ff'; ctx.fillRect(2, 32, (W - 4) * k, 3);
  }
  // bricks
  for (const b of S.bricks) {
    if (!b.alive) continue;
    const c = COL[b.k] || '#fff';
    ctx.fillStyle = c; ctx.globalAlpha = b.k === 'M' ? 1 : 0.35 + 0.65 * (b.hp / b.max); ctx.fillRect(b.x + 1, b.y + 1, BW - 2, BH - 2); ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffffff40'; ctx.fillRect(b.x + 1, b.y + 1, BW - 2, 3);
    ctx.fillStyle = '#00000040'; ctx.fillRect(b.x + 1, b.y + BH - 4, BW - 2, 3);
    if (b.k === 'M') { ctx.fillStyle = '#5a6278'; ctx.fillRect(b.x + 4, b.y + 6, 3, 3); ctx.fillRect(b.x + BW - 7, b.y + 6, 3, 3); }
    else if (b.k === 'X') { ctx.fillStyle = `rgba(255,240,180,${0.5 + 0.4 * Math.sin(t * 6 + b.x)})`; ctx.beginPath(); ctx.arc(b.x + BW / 2, b.y + BH / 2, 3.5, 0, 7); ctx.fill(); }
    else if (b.k === 'P') { ctx.fillStyle = '#0a3a28'; ctx.font = 'bold 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('★', b.x + BW / 2, b.y + BH / 2 + 1); }
    else if (b.max > 1 && b.hp < b.max) { ctx.strokeStyle = '#00000080'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(b.x + 8, b.y + 2); ctx.lineTo(b.x + 14, b.y + 9); ctx.lineTo(b.x + 11, b.y + 14); ctx.stroke(); }
  }
  // capsules
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const c of S.caps) { ctx.fillStyle = c.kind === 'life' ? '#ff5a7a' : '#4affb4'; ctx.beginPath(); ctx.roundRect(c.x - 13, c.y - 7, 26, 14, 7); ctx.fill(); ctx.fillStyle = '#04120c'; ctx.font = 'bold 11px system-ui'; ctx.fillText(POWERS[c.kind].icon, c.x, c.y + 1); }
  // laser bolts
  ctx.fillStyle = '#ff6a6a'; for (const z of S.bolts) ctx.fillRect(z.x - 1.5, z.y - 8, 3, 10);
  // trails + balls
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of trails) { ctx.fillStyle = ember ? `rgba(255,${120 + 100 * p.a | 0},40,${p.a * 0.5})` : `rgba(140,200,255,${p.a * 0.3})`; ctx.beginPath(); ctx.arc(p.x, p.y, R * (ember ? 0.4 + p.a : p.a), 0, 7); ctx.fill(); }
  ctx.restore();
  for (const b of S.balls) { const pc = S.fx.pierce > 0; ctx.fillStyle = pc ? '#ffb0f0' : ember ? '#ffe08a' : '#ffffff'; ctx.shadowColor = pc ? '#ff4ad8' : ember ? '#ff8a2a' : '#9fd8ff'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(b.x, b.y, R, 0, 7); ctx.fill(); ctx.shadowBlur = 0; }
  // paddle
  const w = pw(S), x0 = S.px - w / 2;
  const pg = ctx.createLinearGradient(x0, 0, x0 + w, 0);
  if (neon) for (let k = 0; k <= 4; k++) pg.addColorStop(k / 4, `hsl(${(t * 120 + k * 70) % 360},100%,60%)`); else { pg.addColorStop(0, '#4a8aff'); pg.addColorStop(0.5, '#cfe4ff'); pg.addColorStop(1, '#4a8aff'); }
  ctx.fillStyle = pg; ctx.shadowColor = neon ? '#ff4aff' : '#4a8aff'; ctx.shadowBlur = neon ? 14 : 6; ctx.beginPath(); ctx.roundRect(x0, PADDLE_Y, w, PADDLE_H, 5); ctx.fill(); ctx.shadowBlur = 0;
  if (S.fx.laser > 0) { ctx.fillStyle = '#ff6a6a'; ctx.fillRect(x0 + 4, PADDLE_Y - 5, 4, 6); ctx.fillRect(x0 + w - 8, PADDLE_Y - 5, 4, 6); }
  if (S.fx.catch > 0) { ctx.strokeStyle = '#4affb4'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0 + 6, PADDLE_Y - 1); ctx.lineTo(x0 + w - 6, PADDLE_Y - 1); ctx.stroke(); }
  // popups
  ctx.font = 'bold 13px system-ui';
  for (const p of pops) { ctx.globalAlpha = Math.min(1, p.a); ctx.fillStyle = '#ffffff'; ctx.fillText(p.t, p.x, p.y - (1 - p.a) * 24); } ctx.globalAlpha = 1;
  if (paused) { ctx.fillStyle = '#000a'; ctx.fillRect(0, 30, W, H - 30); ctx.fillStyle = '#fff'; ctx.font = 'bold 15px system-ui'; ctx.fillText(tr('일시정지 — P 또는 탭으로 계속'), W / 2, H / 2); }
}
let hudText = '';
function hud() {
  const h = $('.hud'); if (!h) return;
  const act = Object.keys(S.fx).filter((k) => S.fx[k] > 0).map((k) => `${POWERS[k].icon}${Math.ceil(S.fx[k])}`).join(' ');
  const txt = `<span><b>${si < 0 ? `∞ ${tr('{r}줄', { r: S.rows })}` : `${si + 1}. ${sname(S.st)}`}</b> ${'♥'.repeat(Math.max(0, S.lives))}${S.unranked ? ' ⓤ' : ''}</span><span>${act} ${S.score} · ${Math.floor(S.t * TICK)}s</span>`;
  if (txt !== hudText) { h.innerHTML = txt; hudText = txt; }
}

// ---- end ----
function finish() {
  if (!S || !canvas || !S.result) return;
  if (S.mode === 'survival') return finishSurvival();
  const r = S.result, st = STAGES[si];
  let rp = 0, note = '';
  if (r.won) {
    sfx.play('win'); fx.victory({ text: r.grade });
    if (!S.unranked) {
      rp = portal.result({ level: si + 1, score: r.score, grade: r.grade, mode: st.id, seconds: r.seconds, stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { inputs: encodeInputs(codes) }, clear: true });
      const best = store.get(BEST) || {}, old = best[st.id], rank = (g) => ({ S: 3, A: 2, B: 1 }[g] || 0);   // keep the best score and the best grade (stars never go down)
      if (!old || r.score > old.n || rank(r.grade) > rank(old.g)) { best[st.id] = { n: Math.max(r.score, old ? old.n : 0), g: old && rank(old.g) > rank(r.grade) ? old.g : r.grade }; store.set(BEST, best); cloud.push(); }
    }
    note = S.unranked ? tr('연습 판 — 이어하기를 써서 기록 안 함') : portal.embedded ? `${tr('BIT PARK에 검증 기록을 보냈습니다. ')}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다');
  } else sfx.play('lose');
  const n = shop.count(CONT), h = nextStarHint(r, st.par);
  const hint = h === 'par' ? tr('다음 ★: 기준 {p}초 안에 깨기', { p: st.par }) : h === 'miss' ? tr('다음 ★: 공을 덜 놓치기') : h === 'both' ? tr('다음 ★: 공을 놓치지 않고 기준 {p}초 안에', { p: st.par }) : '';
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${r.won ? tr('클리어!') : tr('게임 오버')}</h1>${r.won ? `<p class="big">${r.grade}</p><p class="stars">${star3({ S: 3, A: 2, B: 1 }[r.grade] || 0)}</p>` : ''}<p>${tr('{s}점 · {t}초 · 놓친 공 {l}', { s: r.score, t: r.seconds, l: r.lost })}</p>
    <p class="dim">${note}</p>${hint ? `<p class="dim">${hint}</p>` : ''}
    <div class="row">${!r.won && n && S.t < MAX_TICKS ? `<button data-cont title="${tr('이어하면 이 판은 순위·포인트에서 빠집니다')}">${tr('이어하기 ({n})', { n })}</button>` : ''}<button data-l="${si}">${tr('다시')}</button>${r.won && si + 1 < STAGES.length ? `<button data-l="${si + 1}">${tr('다음 스테이지')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div>
    ${!r.won && n ? `<p class="dim">${tr('이어하면 이 판은 순위·포인트에서 빠집니다')}</p>` : ''}</section>`;
}
function finishSurvival() {
  const r = S.result, sv = store.get(SV) || {}, day = today(), mine = { n: r.score, r: r.rows };
  const newBest = !sv.best || r.score > sv.best.n, newDay = sv.day !== day || !sv.today || r.score > sv.today.n;
  if (newBest) sv.best = mine; if (newDay) { sv.day = day; sv.today = mine; }
  if (newBest || newDay) { store.set(SV, sv); cloud.push(); }
  sfx.play(r.full || newBest ? 'win' : 'lose'); if (newBest) fx.victory({ text: '★' });
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${r.full ? tr('끝까지 버텼습니다!') : tr('서바이벌 끝')}</h1><p class="big">${r.score}</p>
    <p>${tr('{s}점 · {r}줄 · {t}초 · 블록 {b}개', { s: r.score, r: r.rows, t: r.seconds, b: r.bricks })}</p>
    ${newBest ? `<p class="stars">${tr('새 기록!')}</p>` : newDay ? `<p class="stars">${tr('오늘의 최고 기록!')}</p>` : `<p class="dim">${tr('오늘 {t} · 최고 {b}', { t: tr('{n}점 · {r}줄', sv.today), b: tr('{n}점 · {r}줄', sv.best) })}</p>`}
    <p class="dim">${tr('서바이벌 기록은 이 기기에만 남고 포인트는 없습니다')}</p>
    <div class="row"><button data-sv>${tr('다시')}</button><button data-title>${tr('처음으로')}</button></div></section>`;
}
async function cont() {
  if (!S || !S.result || S.result.won) return;
  if (!(await shop.use(CONT, `${S.stage}:${S.t}`))) return;
  if (!continueRun(S)) return;
  const keep = S;
  app.innerHTML = `<div class="play"><div class="hud"></div><canvas id="game"></canvas><div class="tip"></div></div><div id="flash"></div>`;
  S = keep; canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); fit(); bind(); last = 0; acc = 0; hudText = '';
  requestAnimationFrame(loop);
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1400); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.l) return start(+d.l);
  if ('sv' in d) return start(-1);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(en() ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if ('cont' in d) return cont();
});
const KL = ['ArrowLeft', 'KeyA'], KR = ['ArrowRight', 'KeyD'], KF = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (!S || !canvas) return;
  if (KL.includes(e.code)) keys.l = true; else if (KR.includes(e.code)) keys.r = true; else if (KF.includes(e.code)) fireKey = true;
  else if (e.code === 'KeyP') paused = !paused; else if (e.code === 'Escape') title(); else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => { if (KL.includes(e.code)) keys.l = false; else if (KR.includes(e.code)) keys.r = false; else if (KF.includes(e.code)) fireKey = false; });
addEventListener('blur', () => { keys.l = keys.r = fireKey = false; if (S && canvas && !S.result) paused = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden && S && canvas && !S.result) paused = true; });
cloud.pull().then((changed) => { if (changed && !S) title(); });
if (qs.get('debug')) { window.__bs = { S: () => S, codes: () => codes, start, keys, ptr }; window.__fx = fx; }
title();
