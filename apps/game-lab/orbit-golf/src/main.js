// ORBIT GOLF — browser side: runs ./logic.js in real time (240 Hz ticks), slingshot / keyboard aiming, canvas drawing,
// FX, portal. Each shot is two integers; the shot list is the BIT PARK proof (verify.js) and decides the
// airobotphysical RP (portal.js). Effects (./fx.js) only draw on top — they read the tick's events and never feed back.
import { newHole, shoot, tick, snapshot, mulligan, moverPos, shotDir, newRound, roundRecord, roundUndo, scorecard, toParText, HOLES, COURSE_PAR, MAX_STROKES, TICK, BALL, CUP } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('orbit-golf', {
  '우주에 떠 있는 작은 코스에서 퍼팅하세요. 행성은 공을 끌어당기고, 블랙홀은 1타 벌점, 웜홀은 공을 건너편으로 보냅니다. 확률 없음 — 같은 샷이면 언제나 같은 결과.':
    'Putt on small courses floating in space. Planets pull the ball, black holes cost a stroke and wormholes send it across. No dice — the same shots always play out the same.',
  '파 {p}': 'par {p}', '최고 {n}타 ({g})': 'best {n} ({g})', '기록 없음': 'not played', '코스 파 {p} · 내 최고 합계 {b}': 'course par {p} · your best total {b}',
  '끌어서 조준 · 놓으면 샷 · ←→ 방향 · ↑↓ 세기 · Space 샷 · M 소리': 'Drag to aim · release to putt · ←→ aim · ↑↓ power · Space putt · M sound',
  '🛒 PP 상점': '🛒 PP shop', '처음으로': 'Holes', '다시': 'Retry', '다음 홀': 'Next hole', '홀인!': 'In the cup!', '홀아웃 실패': 'Out of strokes',
  '홀인원': 'Hole in one', '알바트로스': 'Albatross', '이글': 'Eagle', '버디': 'Birdie', '파': 'Par', '보기': 'Bogey', '더블 보기': 'Double bogey', '+{n}': '+{n}',
  '{s}타 (벌점 {p}) · 파 {par}': '{s} strokes ({p} penalty) · par {par}', '{s}타 · 파 {par}': '{s} strokes · par {par}',
  'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}', '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points',
  '연습 홀 — 기록 안 함': 'Practice hole — not recorded', '멀리건 (남은 {n})': 'Mulligan ({n} left)', '멀리건을 쓴 홀은 순위·포인트에 들어가지 않습니다': 'A hole with a mulligan is not ranked and earns no points',
  '블랙홀! +1타': 'Black hole! +1 stroke', '웜홀': 'Wormhole', '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', '세기': 'power', '타': 'strokes',
  '혜성 공': 'Comet ball', '공이 푸른 혜성처럼 빛납니다.': 'Your ball glows like a blue comet.', '오로라 꼬리': 'Aurora trail', '굴러가는 공 뒤로 오로라 꼬리가 남습니다.': 'An aurora trail follows the rolling ball.',
  '멀리건': 'Mulligan', '방금 친 샷 하나를 무릅니다 (그 홀은 순위·포인트 제외).': 'Take your last shot back (that hole is unranked, no points).',
  '⛳ 9홀 라운드': '⛳ 9-hole round', '최고 라운드 {n}타 ({d})': 'Best round {n} ({d})', '라운드': 'Round', '라운드 {n}타 ({d})': 'round {n} ({d})', '라운드 완료': 'Round complete',
  '합계 {n}타 · 코스 파 {p} · {d}': 'Total {n} · course par {p} · {d}', '새 최고 라운드!': 'New best round!', '새 라운드': 'New round', '라운드 그만두기': 'Quit round',
  '홀': 'Hole', '합계': 'Total', '타수': 'Score', '{k}홀까지 {n}타 ({d})': 'Thru {k}: {n} ({d})',
  '멀리건을 쓴 라운드 — 최고 기록에 들어가지 않습니다': 'Mulligan used — this round is not kept as a best', '못 넣은 홀이 있어 최고 기록에 들어가지 않습니다': 'A hole was not finished — this round is not kept as a best',
  '9홀을 이어서 치고 합계 타수를 겨룹니다. 홀을 다시 칠 수 없습니다.': 'Play all 9 holes in a row for a total score. No retries.',
  '게임패드 연결됨 — 스틱 조준 · A 샷': 'Gamepad connected — stick to aim · A to putt', '게임패드: 왼쪽 스틱/십자키 조준·세기 · LB/RB 미세 · A 샷 · B 홀 목록': 'Gamepad: left stick / d-pad aim and power · LB/RB fine · A putt · B holes',
});
const SLUG = 'orbit-golf', BEST = 'orbit-golf.best', ROUND = 'orbit-golf.round', MULL = 'orbit-golf-mulligan';
const en = () => getLang() === 'en', hname = (h) => (en() ? h.en : h.name);
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST, ROUND]);
let comet = false, aurora = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'orbit-golf-ball-comet', name: tr('혜성 공'), about: tr('공이 푸른 혜성처럼 빛납니다.'), price: 150 },
  { id: 'orbit-golf-trail-aurora', name: tr('오로라 꼬리'), about: tr('굴러가는 공 뒤로 오로라 꼬리가 남습니다.'), price: 120 },
  { id: MULL, name: tr('멀리건'), about: tr('방금 친 샷 하나를 무릅니다 (그 홀은 순위·포인트 제외).'), price: 40, consumable: true },
], onChange: (o) => { comet = o.has('orbit-golf-ball-comet'); aurora = o.has('orbit-golf-trail-aurora'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let S = null, hi = 0, canvas = null, ctx = null, dpr = 1, acc = 0, last = 0, started = 0, snap = null, trail = [], usedMull = false;
let aim = { a: 540, p: 40 }, drag = null, view = { s: 1, ox: 0, oy: 0, rot: false, b: [0, 0, 400, 700] };
const keys = new Set();
let R = null, roundTxt = '';            // the 9-hole round in play (null = single hole) and its HUD text
const ghost = new Map();               // last shot taken from each spot this session — drawn faintly so you can adjust from it
const spot = () => `${S.hole}:${S.ball.x.toFixed(1)}:${S.ball.y.toFixed(1)}`;

// ---- course ↔ screen (portrait: as drawn; landscape: turned so the tee is on the left) ----
function fit() {
  if (!canvas || !S) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  const W0 = innerWidth, H0 = innerHeight, narrow = W0 < 560, top = narrow ? 62 : 46, bottom = narrow ? 70 : 34, pad = 10;
  canvas.style.width = `${W0}px`; canvas.style.height = `${H0}px`; canvas.width = Math.round(W0 * dpr); canvas.height = Math.round(H0 * dpr);
  const xs = S.h.walls[0].map((p) => p[0]), ys = S.h.walls[0].map((p) => p[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const cw = b[2] - b[0], ch = b[3] - b[1], rot = W0 > H0 * 1.15, aw = W0 - pad * 2, ah = H0 - top - bottom;
  const s = rot ? Math.min(aw / ch, ah / cw) : Math.min(aw / cw, ah / ch);
  const w = (rot ? ch : cw) * s, h = (rot ? cw : ch) * s;
  view = { s, rot, b, ox: (W0 - w) / 2, oy: top + (ah - h) / 2 };
}
const toScreen = (x, y) => (view.rot ? { x: view.ox + (view.b[3] - y) * view.s, y: view.oy + (x - view.b[0]) * view.s } : { x: view.ox + (x - view.b[0]) * view.s, y: view.oy + (y - view.b[1]) * view.s });
const toCourse = (sx, sy) => (view.rot ? { x: view.b[0] + (sy - view.oy) / view.s, y: view.b[3] - (sx - view.ox) / view.s } : { x: view.b[0] + (sx - view.ox) / view.s, y: view.b[1] + (sy - view.oy) / view.s });
addEventListener('resize', fit);

// ---- FX (presentation only) ----
const fx = createFx({ slug: SLUG, toggle: { css: 'left:8px;bottom:8px' }, toScreen: (x, y) => { const r = canvas?.getBoundingClientRect(); if (!r) return null; const p = toScreen(x, y); return { x: r.left + p.x, y: r.top + p.y }; } });
function eventFx(e) {
  if (e.bump) { const big = e.v > 500; if (e.bump === 'bumper') { fx.burst({ x: e.x, y: e.y }, 'spark', { count: 0.4, speed: 0.6, color: '#ff5adc' }); sfx.play('coin'); } else { fx.hit({ x: e.x, y: e.y }, { type: big ? 'normal' : 'light', color: e.bump === 'asteroid' ? '#c8a27a' : '#9fd8ff' }); sfx.play('hit'); } }
  else if (e.worm) { for (const p of [{ x: e.x, y: e.y }, { x: e.tx, y: e.ty }]) { fx.burst(p, 'energy', { count: 0.5, color: '#b07aff' }); fx.shockwave(p, { radius: 40, ms: 360, color: '#b07aff' }); } sfx.play('heal'); }
  else if (e.void) { fx.shockwave({ x: e.x, y: e.y }, { radius: 90, ms: 520, width: 5, color: '#ff5a7a' }); fx.vignette({ color: '#400', strength: 0.45, duration: 600 }); fx.shake({ intensity: 0.25 }); flash(tr('블랙홀! +1타')); sfx.play('hurt'); }
  else if (e.holed) { fx.burst({ x: e.x, y: e.y }, 'energy', { count: 1, color: '#ffd35a' }); fx.shockwave({ x: e.x, y: e.y }, { radius: 70, ms: 500, color: '#ffd35a' }); }
}

// ---- screens ----
const bestOf = () => store.get(BEST) || {};
function title() {
  fx.clear(); S = null; canvas = null; R = null; const best = bestOf(), br = bestRound();
  const total = HOLES.every((h) => best[h.id]) ? HOLES.reduce((a, h) => a + best[h.id].n, 0) : '—';
  app.innerHTML = `<section class="title"><h1>ORBIT GOLF</h1><p class="dim">${tr('우주에 떠 있는 작은 코스에서 퍼팅하세요. 행성은 공을 끌어당기고, 블랙홀은 1타 벌점, 웜홀은 공을 건너편으로 보냅니다. 확률 없음 — 같은 샷이면 언제나 같은 결과.')}</p>
    <div class="levels">${HOLES.map((h, i) => `<button data-h="${i}"><b>${i + 1}. ${hname(h)}</b><span>${tr('파 {p}', { p: h.par })} · ${best[h.id] ? tr('최고 {n}타 ({g})', { n: best[h.id].n, g: best[h.id].g }) : tr('기록 없음')}</span></button>`).join('')}</div>
    <p class="dim">${tr('코스 파 {p} · 내 최고 합계 {b}', { p: COURSE_PAR, b: total })}</p>
    <div class="row"><button class="go" data-newround data-pad>${tr('⛳ 9홀 라운드')}<small>${br ? tr('최고 라운드 {n}타 ({d})', { n: br.n, d: toParText(br.n - COURSE_PAR) }) : tr('9홀을 이어서 치고 합계 타수를 겨룹니다. 홀을 다시 칠 수 없습니다.')}</small></button></div>
    ${br ? cardHtml(br.s.map((n, i) => ({ strokes: n, diff: n - HOLES[i].par, holed: true }))) : ''}
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${en() ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('끌어서 조준 · 놓으면 샷 · ←→ 방향 · ↑↓ 세기 · Space 샷 · M 소리')}<br>${tr('게임패드: 왼쪽 스틱/십자키 조준·세기 · LB/RB 미세 · A 샷 · B 홀 목록')}</p></section>`;
}
function bestRound() { const b = store.get(ROUND); return b && Number.isInteger(b.n) && Array.isArray(b.s) && b.s.length === HOLES.length && b.s.every(Number.isInteger) ? b : null; }
// scorecard table: under par is circled, over par is boxed (as on a paper card); holes not played yet show a dot
function cardHtml(rows, now = -1) {
  const cell = (r, i) => (r ? `<td class="${i === now ? 'now' : ''}"><i class="${!r.holed ? 'x' : r.diff < 0 ? 'u' : r.diff > 0 ? 'o' : ''}">${r.strokes}</i></td>` : '<td class="dim">·</td>');
  const sum = rows.reduce((a, r) => a + r.strokes, 0), par = rows.reduce((a, r, i) => a + HOLES[i].par, 0);
  return `<div class="cardwrap"><table class="card"><tr><th>${tr('홀')}</th>${HOLES.map((h, i) => `<th>${i + 1}</th>`).join('')}<th>${tr('합계')}</th></tr>
    <tr><th>${tr('파')}</th>${HOLES.map((h) => `<td>${h.par}</td>`).join('')}<td>${COURSE_PAR}</td></tr>
    <tr><th>${tr('타수')}</th>${HOLES.map((h, i) => cell(rows[i], i)).join('')}<td><b>${rows.length ? `${sum} (${toParText(sum - par)})` : '·'}</b></td></tr></table></div>`;
}
function start(i, round = null) {
  R = round; if (R) { const sc = scorecard(R); roundTxt = sc.played ? tr('라운드 {n}타 ({d})', { n: sc.strokes, d: toParText(sc.toPar) }) : tr('라운드'); }
  fx.clear(); hi = i; S = newHole(HOLES[i].id); acc = 0; started = Date.now(); snap = null; trail = []; usedMull = false; drag = null;
  aim = { a: aimAtCup(), p: 40 };
  portal.levelStart(i + 1);
  app.innerHTML = `<div class="play"><canvas id="game"></canvas><div class="hud"></div><div class="tip"></div><div class="acts"></div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); fit(); bindPointer(); acts();
  const h = HOLES[i]; $('.tip').textContent = h.tip ? (en() ? h.tipEn : h.tip) : '';
  last = performance.now(); requestAnimationFrame(loop);
}
function aimAtCup() { const ex = S.h.cup[0] - S.ball.x, ey = S.h.cup[1] - S.ball.y; return ((Math.round((Math.atan2(ey, ex) * 360) / Math.PI) % 720) + 720) % 720; }

// ---- aiming: drag back from anywhere like a slingshot; the arrow only shows direction and power, never the path ----
const MAXDRAG = 150;
function bindPointer() {
  canvas.addEventListener('pointerdown', (e) => { if (!ready()) return; e.preventDefault(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch { /* old browsers */ } });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const a = toCourse(drag.x, drag.y), b = toCourse(e.clientX, e.clientY), dx = a.x - b.x, dy = a.y - b.y, L = Math.hypot(dx, dy);
    drag.live = L > 6; if (!drag.live) return;
    aim = { a: ((Math.round((Math.atan2(dy, dx) * 360) / Math.PI) % 720) + 720) % 720, p: Math.max(1, Math.min(100, Math.round((L / MAXDRAG) * 100))) };
  });
  const up = (e) => { if (!drag || e.pointerId !== drag.id) return; const live = drag.live; drag = null; if (live) fire(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) drag = null; });
}
const ready = () => S && !S.result && !S.moving && canvas;
function fire() {
  if (!ready()) return;
  snap = snapshot(S); const at = spot();
  if (!shoot(S, aim.a, aim.p)) return;
  ghost.set(at, { a: aim.a, p: aim.p });
  trail = []; sfx.play('click'); fx.burst(S.ball, 'spark', { count: 0.2 + aim.p / 250, speed: 0.4, color: '#e8f4ff' }); acts();
}
async function useMulligan() {
  if (!snap || S.moving || S.result?.holed) return;
  if (!(await shop.use(MULL, `${S.hole}:${S.shots.length}`))) return flash('—');
  if (!mulligan(S, snap)) return; snap = null; usedMull = true; trail = []; fx.clear(); acts();
  if (!canvas) { if (R) roundUndo(R); start2(); }   // from the result screen: the hole is open again, so its card comes back off the round
}
function start2() {   // back to the hole after a mulligan from the result screen
  app.innerHTML = `<div class="play"><canvas id="game"></canvas><div class="hud"></div><div class="tip"></div><div class="acts"></div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); fit(); bindPointer(); acts(); last = performance.now(); requestAnimationFrame(loop);
}
function acts() {
  const a = $('.acts'); if (!a) return; const n = shop.count(MULL);
  a.innerHTML = `${snap && !S.moving && n ? `<button data-mull>↶ ${tr('멀리건 (남은 {n})', { n })}</button>` : ''}<button data-title>${tr('처음으로')}</button>`;
}

// ---- loop ----
function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!S.result) {
    // keyboard aim
    if (ready()) {
      const fine = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 3;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) aim.a = (aim.a - fine + 720) % 720;
      if (keys.has('ArrowRight') || keys.has('KeyD')) aim.a = (aim.a + fine) % 720;
      if (keys.has('ArrowUp') || keys.has('KeyW')) aim.p = Math.min(100, aim.p + 1);
      if (keys.has('ArrowDown') || keys.has('KeyS')) aim.p = Math.max(1, aim.p - 1);
    }
    if (S.moving) {
      acc += dt; let n = 0;
      while (acc >= TICK && n++ < 60) {
        acc -= TICK; tick(S); for (const e of S.events) eventFx(e);
        if (!S.moving) break;
      }
      if ((aurora || comet) && (trail.length === 0 || Math.hypot(trail[trail.length - 1].x - S.ball.x, trail[trail.length - 1].y - S.ball.y) > 5)) { trail.push({ x: S.ball.x, y: S.ball.y, t: now / 1000 }); if (trail.length > 40) trail.shift(); }
      if (!S.moving) { acc = 0; if (!S.result) { aim.a = aimAtCup(); acts(); } }
    }
    if (S.result) return finish();
  }
  draw(now / 1000);
}

// ---- drawing ----
function hash(x, y) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const sprites = new Map();
function glow(color, r) {
  const k = color + r; let c = sprites.get(k); if (c) return c;
  c = document.createElement('canvas'); const s = Math.ceil(r * 3); c.width = c.height = s * 2; const g = c.getContext('2d');
  const rg = g.createRadialGradient(s, s, 0, s, s, s); rg.addColorStop(0, '#fff'); rg.addColorStop(0.3, color); rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, s * 2, s * 2); sprites.set(k, c); return c;
}
const poly = (p) => { ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath(); };
function draw(t) {
  const h = S.h, W0 = canvas.width / dpr, H0 = canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#05060d'; ctx.fillRect(0, 0, W0, H0);
  for (let i = 0; i < 140; i++) { const x = hash(i, 7) * W0, y = hash(7, i) * H0, a = 0.25 + 0.5 * Math.abs(Math.sin(t * 0.7 + i)); ctx.fillStyle = `rgba(200,220,255,${a * 0.7})`; ctx.fillRect(x, y, i % 9 ? 1 : 2, i % 9 ? 1 : 2); }
  const s = view.s * dpr;
  if (view.rot) ctx.setTransform(0, s, -s, 0, (view.ox + (view.b[3]) * view.s) * dpr, (view.oy - view.b[0] * view.s) * dpr);
  else ctx.setTransform(s, 0, 0, s, (view.ox - view.b[0] * view.s) * dpr, (view.oy - view.b[1] * view.s) * dpr);
  // turf with blocks cut out
  ctx.beginPath(); poly(h.walls[0]); for (const b of h.blocks || []) poly(b);
  const g = ctx.createLinearGradient(0, h.tee[1], 0, h.cup[1]); g.addColorStop(0, '#123a3a'); g.addColorStop(1, '#16304a'); ctx.fillStyle = g; ctx.fill('evenodd');
  ctx.save(); ctx.clip('evenodd'); ctx.strokeStyle = '#ffffff08'; ctx.lineWidth = 1; for (let y = 0; y < 720; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(420, y); ctx.stroke(); } ctx.restore();
  for (const z of h.sand || []) { ctx.fillStyle = '#6a5a3a'; ctx.beginPath(); ctx.roundRect(z.x, z.y, z.w, z.h, 10); ctx.fill(); ctx.fillStyle = '#ffffff10'; for (let i = 0; i < 30; i++) ctx.fillRect(z.x + hash(i, z.x) * z.w, z.y + hash(z.y, i) * z.h, 2, 2); }
  ctx.lineJoin = 'round'; ctx.strokeStyle = '#7ad8ff'; ctx.lineWidth = 3; ctx.shadowColor = '#5ab8ff'; ctx.shadowBlur = 8;
  ctx.beginPath(); poly(h.walls[0]); ctx.stroke(); for (const b of h.blocks || []) { ctx.beginPath(); poly(b); ctx.fillStyle = '#1c2440'; ctx.fill(); ctx.stroke(); }
  ctx.shadowBlur = 0;
  // gravity fields and bodies
  for (const P of h.planets || []) {
    ctx.strokeStyle = '#ffffff14'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(P.x, P.y, P.pull, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    const pg = ctx.createRadialGradient(P.x - P.r * 0.4, P.y - P.r * 0.4, P.r * 0.1, P.x, P.y, P.r); pg.addColorStop(0, '#ffcf8a'); pg.addColorStop(0.6, '#d0702a'); pg.addColorStop(1, '#5a2410');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(P.x, P.y, P.r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffd3a066'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(P.x, P.y, P.r * 1.5, P.r * 0.35, -0.4, 0, 7); ctx.stroke();
  }
  for (const P of h.holes || []) {
    ctx.save(); ctx.translate(P.x, P.y); ctx.rotate(t * 1.6);
    for (let i = 0; i < 3; i++) { ctx.strokeStyle = `rgba(255,90,140,${0.5 - i * 0.14})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, P.r * (0.7 + i * 0.35), i, i + 3.6); ctx.stroke(); }
    ctx.restore(); ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(P.x, P.y, P.r * 0.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ff5a8a22'; ctx.setLineDash([3, 6]); ctx.beginPath(); ctx.arc(P.x, P.y, P.pull, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const w of h.worms || []) {
    ctx.strokeStyle = '#b07aff33'; ctx.setLineDash([2, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(w.ax, w.ay); ctx.lineTo(w.bx, w.by); ctx.stroke(); ctx.setLineDash([]);
    for (const [x, y, k] of [[w.ax, w.ay, 1], [w.bx, w.by, -1]]) { ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 * k); ctx.strokeStyle = '#c89aff'; ctx.lineWidth = 3; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(0, 0, w.r - i * 4, i * 2, i * 2 + 4); ctx.stroke(); } ctx.restore(); }
  }
  for (const B of h.bumpers || []) { ctx.drawImage(glow('#ff5adc', B.r), B.x - B.r * 3, B.y - B.r * 3, B.r * 6, B.r * 6); ctx.fillStyle = '#3a1040'; ctx.beginPath(); ctx.arc(B.x, B.y, B.r * 0.7, 0, 7); ctx.fill(); }
  for (const M of h.movers || []) {
    const [mx, my] = moverPos(M, S.clock); ctx.fillStyle = '#6a5a4a'; ctx.beginPath();
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, rr = M.r * (0.85 + hash(i, M.r) * 0.25); ctx.lineTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.fillStyle = '#4a3e34'; ctx.beginPath(); ctx.arc(mx - M.r * 0.3, my - M.r * 0.2, M.r * 0.25, 0, 7); ctx.fill();
  }
  // cup and flag
  const [cx, cy] = h.cup; ctx.drawImage(glow('#ffd35a', CUP), cx - CUP * 3, cy - CUP * 3, CUP * 6, CUP * 6);
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(cx, cy, CUP, 0, 7); ctx.fill();
  const [ux, uy] = view.rot ? [-1, 0] : [0, -1], [rx, ry] = view.rot ? [0, -1] : [1, 0], fl = 16 + Math.sin(t * 4) * 2;   // the flag stands up on screen in both layouts
  ctx.strokeStyle = '#e8ecef'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + ux * 34, cy + uy * 34); ctx.stroke();
  ctx.fillStyle = '#ff5a7a'; ctx.beginPath(); ctx.moveTo(cx + ux * 34, cy + uy * 34); ctx.lineTo(cx + ux * 29 + rx * fl, cy + uy * 29 + ry * fl); ctx.lineTo(cx + ux * 24, cy + uy * 24); ctx.fill();
  // tee
  ctx.strokeStyle = '#ffffff33'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(h.tee[0], h.tee[1], 12, 0, 7); ctx.stroke();
  // trail (cosmetic)
  for (let i = 0; i < trail.length; i++) { const q = trail[i], a = Math.max(0, 1 - (t - q.t) / 1.2); if (a <= 0) continue; ctx.fillStyle = aurora ? `hsla(${(i * 9 + t * 120) % 360},90%,65%,${a * 0.6})` : `rgba(120,200,255,${a * 0.5})`; ctx.beginPath(); ctx.arc(q.x, q.y, BALL * (0.4 + 0.6 * (i / trail.length)), 0, 7); ctx.fill(); }
  // aim arrow (direction and power only)
  const b = S.ball;
  if (ready()) {
    const gh = ghost.get(spot());
    if (gh) { const [gx, gy] = shotDir(gh.a), GL = 18 + gh.p * 0.9; ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(b.x + gx * 10, b.y + gy * 10); ctx.lineTo(b.x + gx * GL, b.y + gy * GL); ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(b.x + gx * GL, b.y + gy * GL, 3, 0, 7); ctx.stroke(); }
    const [dx, dy] = shotDir(aim.a), L = 18 + aim.p * 0.9, col = `hsl(${120 - aim.p * 1.2},90%,60%)`;
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(b.x + dx * 10, b.y + dy * 10); ctx.lineTo(b.x + dx * L, b.y + dy * L); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(b.x + dx * (L + 9), b.y + dy * (L + 9)); ctx.lineTo(b.x + dx * L - dy * 6, b.y + dy * L + dx * 6); ctx.lineTo(b.x + dx * L + dy * 6, b.y + dy * L - dx * 6); ctx.fill();
    if (drag?.live) { ctx.strokeStyle = '#ffffff40'; ctx.setLineDash([3, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - dx * aim.p * 1.5, b.y - dy * aim.p * 1.5); ctx.stroke(); ctx.setLineDash([]); }
  }
  // ball
  if (!S.result?.holed) {
    if (comet) ctx.drawImage(glow('#5ad8ff', BALL * 1.6), b.x - BALL * 4.8, b.y - BALL * 4.8, BALL * 9.6, BALL * 9.6);
    ctx.fillStyle = comet ? '#dff6ff' : '#f4f6f8'; ctx.beginPath(); ctx.arc(b.x, b.y, BALL, 0, 7); ctx.fill();
    ctx.fillStyle = '#0002'; ctx.beginPath(); ctx.arc(b.x + 1.5, b.y + 1.5, BALL * 0.55, 0, 7); ctx.fill();
  }
  hud();
}
function hud() {
  const el = $('.hud'); if (!el) return; const h = HOLES[hi];
  el.innerHTML = `<span><b>${hi + 1}. ${hname(h)}</b> · ${tr('파 {p}', { p: h.par })}${R ? ` · ${roundTxt}` : ''}</span><span>${S.strokes + S.penalties}${S.penalties ? ` (+${S.penalties})` : ''} / ${MAX_STROKES} ${tr('타')}${S.unranked ? ' ⓤ' : ''}</span>
    <span class="pw">${tr('세기')} <i><u style="width:${aim.p}%"></u></i> ${aim.p}</span>`;
}

// ---- end ----
function label(r) {
  if (!r.holed) return tr('홀아웃 실패');
  if (r.strokes === 1) return tr('홀인원');
  return { '-3': tr('알바트로스'), '-2': tr('이글'), '-1': tr('버디'), 0: tr('파'), 1: tr('보기'), 2: tr('더블 보기') }[r.diff] || tr('+{n}', { n: r.diff });
}
function finish() {
  const r = S.result, H = HOLES[hi];
  sfx.play(r.holed ? 'win' : 'lose');
  if (r.holed) fx.victory({ text: label(r) }); else fx.vignette({ color: '#400', strength: 0.6, duration: 1200 });
  let rp = 0, sc = null, newBest = false, dirty = false;
  if (R) {
    if (S.unranked) R.unranked = true;
    if (roundRecord(R, S.shots)) {
      sc = scorecard(R);
      if (sc.ranked) { const b = bestRound(); if (!b || sc.strokes < b.n) { store.set(ROUND, { n: sc.strokes, s: sc.rows.map((x) => x.strokes) }); newBest = dirty = true; } }
    } else R = null;   // should not happen (the card is the same replay the game just played) — fall back to a single hole
  }
  if (!S.unranked && r.holed) {
    const score = Math.max(100, 1000 + (r.par - r.strokes) * 250);
    rp = portal.result({ level: hi + 1, score, grade: r.grade, mode: H.id, seconds: Math.round((Date.now() - started) / 1000), stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { shots: S.shots }, clear: true });
    const best = bestOf(); if (!best[H.id] || r.strokes < best[H.id].n) { best[H.id] = { n: r.strokes, g: r.grade }; store.set(BEST, best); dirty = true; }
  }
  if (dirty) cloud.push();
  const n = !r.holed && snap ? shop.count(MULL) : 0;
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${sc?.done ? tr('라운드 완료') : tr(r.holed ? '홀인!' : '홀아웃 실패')}</h1><p class="big">${label(r)}</p><p class="grade">${r.grade}</p>
    <p>${S.penalties ? tr('{s}타 (벌점 {p}) · 파 {par}', { s: r.strokes, p: S.penalties, par: r.par }) : tr('{s}타 · 파 {par}', { s: r.strokes, par: r.par })}</p>
    <p class="dim">${S.unranked ? tr('연습 홀 — 기록 안 함') : portal.embedded ? `${r.holed ? tr('BIT PARK에 검증 기록을 보냈습니다. ') : ''}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    <div class="row">${n ? `<button data-mull>↶ ${tr('멀리건 (남은 {n})', { n })}<small>${tr('멀리건을 쓴 홀은 순위·포인트에 들어가지 않습니다')}</small></button>` : ''}
    ${sc ? (sc.done ? `<button class="go" data-newround data-pad>${tr('새 라운드')}</button><button data-title>${tr('처음으로')}</button>` : `<button class="go" data-h="${hi + 1}" data-round data-pad>${tr('다음 홀')}</button><button data-title>${tr('라운드 그만두기')}</button>`)
    : `<button data-h="${hi}" ${hi + 1 < HOLES.length && r.holed ? '' : 'data-pad'}>${tr('다시')}</button>${hi + 1 < HOLES.length ? `<button data-h="${hi + 1}" ${r.holed ? 'data-pad' : ''}>${tr('다음 홀')}</button>` : ''}<button data-title>${tr('처음으로')}</button>`}</div>
    ${sc ? `${cardHtml(sc.rows, hi)}<p class="${sc.done ? 'big2' : 'dim'}">${sc.done ? tr('합계 {n}타 · 코스 파 {p} · {d}', { n: sc.strokes, p: sc.par, d: toParText(sc.toPar) }) : tr('{k}홀까지 {n}타 ({d})', { k: sc.played, n: sc.strokes, d: toParText(sc.toPar) })}</p>
    ${sc.done ? `<p class="dim">${newBest ? tr('새 최고 라운드!') : R.unranked ? tr('멀리건을 쓴 라운드 — 최고 기록에 들어가지 않습니다') : !sc.clean ? tr('못 넣은 홀이 있어 최고 기록에 들어가지 않습니다') : ''}</p>` : ''}` : ''}</section>`;
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1600); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.h) return start(+d.h, 'round' in d ? R : null);
  if ('newround' in d) return start(0, newRound());
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(en() ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if ('mull' in d) return useMulligan();
});
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (!S || S.result) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' || e.code === 'Enter') return fire();
  if (e.code === 'Escape') return title();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); drag = null; });

// ---- gamepad (standard mapping): left stick / d-pad ←→ aim, ↑↓ power, LB/RB fine, A putt or the screen's main button, B / Start back to the holes ----
const pad = { on: false, prev: [], t: 0, fa: 0, fp: 0 };
const firstPad = () => { try { return [...(navigator.getGamepads?.() || [])].find((g) => g && g.connected) || null; } catch { return null; } };
function padLoop(now) {
  const g = firstPad(); if (!g) { pad.on = false; return; }
  requestAnimationFrame(padLoop);
  const dt = Math.min(0.1, (now - pad.t) / 1000); pad.t = now;
  const down = (i) => (g.buttons[i]?.pressed ? 1 : 0), hit = (i) => down(i) && !pad.prev[i], dead = (v) => (Math.abs(v || 0) > 0.25 ? v : 0);
  if (!shop.isOpen) {
    if (canvas && S && !S.result) {
      if (ready()) {
        const fine = down(4) || down(5) ? 0.2 : 1;
        pad.fa += (dead(g.axes[0]) * 200 + (down(15) - down(14)) * 120) * fine * dt;      // half degrees per second
        pad.fp += (-dead(g.axes[1]) * 60 + (down(12) - down(13)) * 45) * fine * dt;       // power points per second
        const da = Math.trunc(pad.fa), dp = Math.trunc(pad.fp); pad.fa -= da; pad.fp -= dp;
        if (da) aim.a = (((aim.a + da) % 720) + 720) % 720;
        if (dp) aim.p = Math.max(1, Math.min(100, aim.p + dp));
        if (hit(0)) fire();
      }
      if (hit(1) || hit(9)) title();
    } else if (!canvas) {
      if (hit(0)) document.querySelector('#app [data-pad]')?.click();
      else if (hit(1) && S) title();
    }
  }
  pad.prev = g.buttons.map((b) => b.pressed);
}
function padStart() { if (pad.on || !firstPad()) return; pad.on = true; pad.t = performance.now(); pad.prev = firstPad().buttons.map((b) => b.pressed); requestAnimationFrame(padLoop); flash(tr('게임패드 연결됨 — 스틱 조준 · A 샷')); }
addEventListener('gamepadconnected', padStart);
cloud.pull().then((changed) => { if (changed && !S) title(); });
if (new URLSearchParams(location.search).get('debug')) { window.__og = { S: () => S, R: () => R, start, fire, aim: (a, p) => { aim = { a, p }; }, getAim: () => aim }; window.__fx = fx; }
title();
