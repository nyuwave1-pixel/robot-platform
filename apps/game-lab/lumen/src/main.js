// LUMEN — browser side: board drawing, tap / keyboard input, undo, hints, FX, portal. The tap list is the BIT PARK
// proof (verify.js) and decides the airobotphysical RP (portal.js). Effects (./fx.js) only draw on top.
import { newPuzzle, tap, trace, solve, grade, score, COLORS, DX, DY, stars, progress, betterThan, colorTag, BEAM_DASH } from './logic.js';
import { PUZZLES } from './levels.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('lumen', {
  '빛을 과녁으로 보내는 퍼즐입니다. 거울·반거울·발사기를 눌러 돌리세요. 과녁마다 정확히 그 색이 닿아야 합니다 — 빨강 + 파랑 = 자홍, 빨강 + 초록 = 노랑, 초록 + 파랑 = 청록. 최소 횟수로 풀면 S.':
    'Send light to the targets. Tap mirrors, splitters and emitters to turn them. Each target needs exactly its colour — red + blue = magenta, red + green = yellow, green + blue = cyan. Solve it in the fewest taps for an S.',
  '최소 {p}번': 'best possible {p}', '최고 {n}번 ({g})': 'best {n} ({g})', '기록 없음': 'not solved',
  '누르기 · ↶ Z 되돌리기 · R 처음부터 · 방향키 + Space 로도 됩니다 · M 소리': 'Tap · ↶ Z undo · R restart · arrow keys + Space work too · M sound',
  '🛒 PP 상점': '🛒 PP shop', '처음으로': 'Puzzles', '다시': 'Retry', '다음 퍼즐': 'Next puzzle', '풀었습니다!': 'Solved!',
  '{n}번 · 최소 {p}번': '{n} taps · best possible {p}', '{n} / 최소 {p}': '{n} / best {p}', '되돌리기': 'Undo', '처음부터': 'Restart', '힌트 ({n})': 'Hint ({n})',
  'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}', '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points',
  '연습 퍼즐 — 힌트를 써서 기록 안 함': 'Practice puzzle — a hint was used, not recorded', '힌트를 쓰면 이 퍼즐은 순위·포인트에서 빠집니다': 'Using a hint takes this puzzle out of ranking and points',
  '이미 풀린 모양입니다': 'Already solved', '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', '고정된 칸입니다': 'That piece is fixed',
  '프리즘 빛줄기': 'Prism beams', '빛줄기가 무지갯빛으로 반짝입니다.': 'Beams shimmer like a prism.', '황금 테': 'Golden frame', '판과 거울에 황금 테가 둘러집니다.': 'A golden frame for the board and mirrors.',
  '이어하기 — {n}. {name}': 'Continue — {n}. {name}', '모든 퍼즐을 풀었습니다 — 별 3개에 도전해 보세요': 'Every puzzle solved — now go for three stars',
  '별 {s} / {m} · 푼 퍼즐 {n} / {t}': 'Stars {s} / {m} · solved {n} / {t}', '앞 퍼즐 {n}개를 더 풀면 열립니다': 'Solve {n} more earlier puzzle(s) to open',
  '잠긴 퍼즐입니다': 'That puzzle is locked', '색 글자 표시: 켬': 'Colour letters: on', '색 글자 표시: 끔': 'Colour letters: off', '색 글자': 'Letters',
  '다시 하기': 'Redo', '새 최고 기록!': 'New best!', '누르기 · ↶ Z 되돌리기 · ↷ Y 다시 하기 · R 처음부터 · 방향키 + Space · C 색 글자 · M 소리': 'Tap · ↶ Z undo · ↷ Y redo · R restart · arrow keys + Space · C colour letters · M sound',
  '색을 구별하기 어렵다면 색 글자 표시를 켜세요 — R 빨강 · G 초록 · B 파랑 · Y 노랑 · M 자홍 · C 청록, 빛줄기 무늬도 색마다 다릅니다.': 'Hard to tell the colours apart? Turn colour letters on — R red · G green · B blue · Y yellow · M magenta · C cyan, and each beam colour gets its own line pattern.',
  '힌트': 'Hint', '다음에 누를 칸 하나를 알려 줍니다 (그 퍼즐은 순위·포인트 제외).': 'Shows one piece to tap next (that puzzle is unranked, no points).',
});
const SLUG = 'lumen', BEST = 'lumen.best', HINT = 'lumen-hint', CB = 'lumen.cb';
const en = () => getLang() === 'en', pname = (L) => (en() ? L.en : L.name);
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST]);
let prism = false, gold = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'lumen-beam-prism', name: tr('프리즘 빛줄기'), about: tr('빛줄기가 무지갯빛으로 반짝입니다.'), price: 150 },
  { id: 'lumen-board-gold', name: tr('황금 테'), about: tr('판과 거울에 황금 테가 둘러집니다.'), price: 120 },
  { id: HINT, name: tr('힌트'), about: tr('다음에 누를 칸 하나를 알려 줍니다 (그 퍼즐은 순위·포인트 제외).'), price: 30, consumable: true },
], onChange: (o) => { prism = o.has('lumen-beam-prism'); gold = o.has('lumen-board-gold'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let P = null, li = 0, canvas = null, ctx = null, dpr = 1, started = 0, cur = null, hintCell = -1, unranked = false, ang = [], view = { s: 40, ox: 0, oy: 0 }, beams = null, redoStack = [], cb = false;

// ---- screens ----
const starStr = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);
function title() {
  fx.clear(); P = null; canvas = null; const best = store.get(BEST) || {}, pr = progress(best, PUZZLES);
  app.innerHTML = `<section class="title"><h1>LUMEN</h1><p class="dim">${tr('빛을 과녁으로 보내는 퍼즐입니다. 거울·반거울·발사기를 눌러 돌리세요. 과녁마다 정확히 그 색이 닿아야 합니다 — 빨강 + 파랑 = 자홍, 빨강 + 초록 = 노랑, 초록 + 파랑 = 청록. 최소 횟수로 풀면 S.')}</p>
    <div class="prog"><div class="bar"><i style="width:${Math.round((pr.stars / pr.maxStars) * 100)}%"></i></div><span>${tr('별 {s} / {m} · 푼 퍼즐 {n} / {t}', { s: pr.stars, m: pr.maxStars, n: pr.solved, t: PUZZLES.length })}</span></div>
    <div class="row">${pr.next >= 0 ? `<button class="go" data-l="${pr.next}">▶ ${tr('이어하기 — {n}. {name}', { n: pr.next + 1, name: pname(PUZZLES[pr.next]) })}</button>` : `<span class="dim">${tr('모든 퍼즐을 풀었습니다 — 별 3개에 도전해 보세요')}</span>`}</div>
    <div class="levels">${PUZZLES.map((L, i) => (pr.unlocked[i]
      ? `<button data-l="${i}" class="${best[L.id] ? 'done' : ''}${i === pr.next ? ' next' : ''}"><b>${i + 1}. ${pname(L)}</b>${best[L.id] ? `<em class="stars">${starStr(stars(best[L.id].g))}</em>` : ''}<span>${tr('최소 {p}번', { p: L.par })} · ${best[L.id] ? tr('최고 {n}번 ({g})', { n: best[L.id].n, g: best[L.id].g }) : tr('기록 없음')}</span></button>`
      : `<button class="locked" disabled><b>🔒 ${i + 1}. ${pname(L)}</b><span>${tr('앞 퍼즐 {n}개를 더 풀면 열립니다', { n: pr.need[i] })}</span></button>`)).join('')}</div>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-cb aria-pressed="${cb}">◐ ${tr(cb ? '색 글자 표시: 켬' : '색 글자 표시: 끔')}</button><button data-lang>${en() ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('색을 구별하기 어렵다면 색 글자 표시를 켜세요 — R 빨강 · G 초록 · B 파랑 · Y 노랑 · M 자홍 · C 청록, 빛줄기 무늬도 색마다 다릅니다.')}</p>
    <p class="dim">${tr('누르기 · ↶ Z 되돌리기 · ↷ Y 다시 하기 · R 처음부터 · 방향키 + Space · C 색 글자 · M 소리')}</p></section>`;
}
function setCb(on) { cb = !!on; store.set(CB, cb); if (P && canvas) { acts(); flash(tr(cb ? '색 글자 표시: 켬' : '색 글자 표시: 끔')); } else if (!P) title(); }
function start(i) {
  if (!PUZZLES[i] || !progress(store.get(BEST) || {}, PUZZLES).unlocked[i]) { title(); return flash(tr('잠긴 퍼즐입니다')); }
  fx.clear(); li = i; redoStack = []; P = newPuzzle(PUZZLES[i]); started = Date.now(); hintCell = -1; unranked = false; cur = null;
  ang = P.G.cells.map((c) => baseAngle(c, c.s)); shown.length = 0; beams = trace(P.G, P.states);
  portal.levelStart(i + 1);
  app.innerHTML = `<div class="play"><div class="hud"></div><canvas id="game"></canvas><div class="tip"></div><div class="acts"></div></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); bind(); acts(); fit();
  const L = PUZZLES[i]; $('.tip').textContent = L.tip ? (en() ? L.tipEn : L.tip) : '';
  requestAnimationFrame(loop);
}
const baseAngle = (c, s) => (c.k === 'emit' ? s * 90 : c.k === 'mirror' || c.k === 'split' ? (s ? 45 : -45) : 0);
function fit() {
  if (!canvas || !P) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  const W0 = innerWidth, H0 = innerHeight, side = W0 > H0 && H0 < 560, ah = $('.acts')?.offsetHeight || 36, top = side ? 36 : 52, bottom = side ? 8 : Math.max(92, ah + 56), pad = side ? 150 : 12;   // short landscape: buttons go to the side
  const s = Math.floor(Math.min((W0 - pad * 2) / P.G.w, (H0 - top - bottom) / P.G.h, 84));
  const tip = $('.tip'); if (tip) tip.style.bottom = side ? '' : `${ah + 16}px`;   // the button row may wrap on narrow screens
  canvas.style.width = `${W0}px`; canvas.style.height = `${H0}px`; canvas.width = Math.round(W0 * dpr); canvas.height = Math.round(H0 * dpr);
  view = { s, ox: Math.round((W0 - s * P.G.w) / 2), oy: Math.round(top + (H0 - top - bottom - s * P.G.h) / 2) };
}
addEventListener('resize', fit);
const toScreen = (x, y) => ({ x: view.ox + x * view.s, y: view.oy + y * view.s });
const fx = createFx({ slug: SLUG, toggle: { css: 'left:8px;bottom:8px' }, toScreen: (x, y) => { const r = canvas?.getBoundingClientRect(); if (!r) return null; const p = toScreen(x, y); return { x: r.left + p.x, y: r.top + p.y }; } });

// ---- input ----
function bind() {
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect(), x = Math.floor((e.clientX - r.left - view.ox) / view.s), y = Math.floor((e.clientY - r.top - view.oy) / view.s);
    if (x < 0 || y < 0 || x >= P.G.w || y >= P.G.h) return;
    cur = null; press(y * P.G.w + x);
  });
}
function press(i) {
  if (!P || P.solved) return;
  const c = P.G.cells[i];
  if (!c.rot) { if (c.k !== 'empty') { sfx.play('deny'); flash(tr('고정된 칸입니다')); } return; }
  const before = beams.recv;
  tap(P, i); redoStack = []; ang[i] += 90; if (hintCell === i) hintCell = -1;
  sfx.play('click'); beams = trace(P.G, P.states);
  // a target that just became right lights up
  P.G.cells.forEach((t, k) => { if (t.k === 'target' && beams.recv.get(k) === t.mask && before.get(k) !== t.mask) { fx.burst({ x: (k % P.G.w) + 0.5, y: ((k / P.G.w) | 0) + 0.5 }, 'energy', { count: 0.4, color: COLORS[t.mask] }); sfx.play('coin'); } });
  acts(); if (P.solved) setTimeout(finish, 650);
}
function undo() {
  if (!P || P.solved || !P.taps.length) return;
  const taps = P.taps.slice(0, -1), last = P.taps[P.taps.length - 1];
  P = Object.assign(newPuzzle(PUZZLES[li]), {}); for (const i of taps) tap(P, i);
  ang[last] -= 90; redoStack.push(last); beams = trace(P.G, P.states); sfx.play('click'); acts();
}
function redo() {
  if (!P || P.solved || !redoStack.length) return;
  const i = redoStack.pop(), keep = redoStack; press(i); redoStack = keep;   // press() clears the stack for a fresh tap; a redo keeps the rest
  acts();
}
function restart() { if (!P || P.solved) return; const keep = unranked; start(li); unranked = keep; acts(); }   // a hint already seen keeps the puzzle unranked
async function hint() {
  if (!P || P.solved) return;
  const r = solve(P.G, P.states); if (!r || !r.path.length) return flash(tr('이미 풀린 모양입니다'));
  if (!(await shop.use(HINT, `${P.id}:${P.taps.length}`))) return flash('—');
  unranked = true; hintCell = r.path[0]; acts();
}
function acts() {
  const a = $('.acts'); if (!a) return; const n = shop.count(HINT);
  a.innerHTML = `<button data-undo ${P.taps.length ? '' : 'disabled'}>↶ ${tr('되돌리기')}</button><button data-redo ${redoStack.length ? '' : 'disabled'}>↷ ${tr('다시 하기')}</button><button data-restart>⟲ ${tr('처음부터')}</button><button data-cb aria-pressed="${cb}" class="${cb ? 'on' : ''}">◐ ${tr('색 글자')}</button>${n ? `<button data-hint title="${tr('힌트를 쓰면 이 퍼즐은 순위·포인트에서 빠집니다')}">💡 ${tr('힌트 ({n})', { n })}</button>` : ''}<button data-title>${tr('처음으로')}</button>`;
  const h = $('.hud'); if (h) h.innerHTML = `<span><b>${li + 1}. ${pname(PUZZLES[li])}</b></span><span>${tr('{n} / 최소 {p}', { n: P.taps.length, p: P.par })}${unranked ? ' ⓤ' : ''}</span>`;
  if (canvas && a.offsetHeight !== a._h) { a._h = a.offsetHeight; fit(); }
}

// ---- drawing ----
function loop(now) {
  if (!P || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop); draw(now / 1000);
}
const shown = [];
function draw(t) {
  const { w, h, cells } = P.G, s = view.s, W0 = canvas.width / dpr, H0 = canvas.height / dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#07080f'; ctx.fillRect(0, 0, W0, H0);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * view.ox, dpr * view.oy);
  // board
  ctx.fillStyle = '#10142a'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ffffff10'; ctx.lineWidth = 1 / s; for (let x = 0; x <= w; x++) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); } for (let y = 0; y <= h; y++) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  ctx.strokeStyle = gold ? '#e8c060' : '#3a4a8a'; ctx.lineWidth = (gold ? 4 : 2) / s; ctx.strokeRect(0, 0, w, h);
  // beams (additive)
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt';   // butt ends: segments meet at cell centres without bright overlap dots
  for (const [x1, y1, x2, y2, col] of beams.segs) {
    const c = prism ? `hsl(${((x1 + y1) * 40 + t * 90 + col * 60) % 360},100%,62%)` : COLORS[col];
    ctx.strokeStyle = c; ctx.globalAlpha = 0.22; ctx.lineWidth = 0.32; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.globalAlpha = 0.95; ctx.lineWidth = cb ? 0.09 : 0.07; if (cb) ctx.setLineDash(BEAM_DASH[col] || []); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
  // pieces
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i], x = (i % w) + 0.5, y = ((i / w) | 0) + 0.5;
    shown[i] = shown[i] == null ? ang[i] : shown[i] + (ang[i] - shown[i]) * 0.3;
    if (c.k === 'wall') { ctx.fillStyle = '#2a2f48'; ctx.fillRect(x - 0.46, y - 0.46, 0.92, 0.92); ctx.fillStyle = '#ffffff10'; ctx.fillRect(x - 0.46, y - 0.46, 0.92, 0.12); }
    else if (c.k === 'gate') { ctx.fillStyle = COLORS[c.mask]; ctx.globalAlpha = 0.25; ctx.fillRect(x - 0.42, y - 0.42, 0.84, 0.84); ctx.globalAlpha = 1; ctx.strokeStyle = COLORS[c.mask]; ctx.lineWidth = 0.06; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(x + k * 0.22, y - 0.38); ctx.lineTo(x + k * 0.22, y + 0.38); ctx.stroke(); } }
    else if (c.k === 'target') {
      const got = beams.recv.get(i) || 0, ok = got === c.mask, parts = [1, 2, 4].filter((b) => c.mask & b);
      if (ok) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = COLORS[c.mask]; ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 5); ctx.beginPath(); ctx.arc(x, y, 0.48, 0, 7); ctx.fill(); ctx.restore(); }
      parts.forEach((b, k) => { ctx.strokeStyle = COLORS[b]; ctx.lineWidth = 0.08; ctx.beginPath(); ctx.arc(x, y, 0.34, -Math.PI / 2 + (k * 2 * Math.PI) / parts.length + 0.08, -Math.PI / 2 + ((k + 1) * 2 * Math.PI) / parts.length - 0.08); ctx.stroke(); });
      ctx.fillStyle = got ? COLORS[got] : '#000'; ctx.beginPath(); ctx.arc(x, y, 0.2, 0, 7); ctx.fill();
      if (got && !ok) { ctx.strokeStyle = '#ff5a5a'; ctx.lineWidth = 0.05; ctx.beginPath(); ctx.moveTo(x - 0.1, y - 0.1); ctx.lineTo(x + 0.1, y + 0.1); ctx.moveTo(x + 0.1, y - 0.1); ctx.lineTo(x - 0.1, y + 0.1); ctx.stroke(); }
    }
    else if (c.k === 'emit') {
      ctx.save(); ctx.translate(x, y); ctx.rotate((shown[i] * Math.PI) / 180);
      ctx.fillStyle = '#1c2140'; ctx.strokeStyle = c.rot ? '#e8f0ff' : '#4a5480'; ctx.lineWidth = c.rot ? 0.06 : 0.04; ctx.beginPath(); ctx.roundRect(-0.36, -0.36, 0.72, 0.72, 0.12); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COLORS[c.c]; ctx.beginPath(); ctx.moveTo(-0.16, 0.05); ctx.lineTo(0, -0.42); ctx.lineTo(0.16, 0.05); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    else if (c.k === 'mirror' || c.k === 'split') {
      ctx.save(); ctx.translate(x, y); ctx.rotate((shown[i] * Math.PI) / 180);
      if (c.rot) { ctx.fillStyle = '#ffffff08'; ctx.beginPath(); ctx.arc(0, 0, 0.42, 0, 7); ctx.fill(); }
      ctx.lineCap = 'round'; ctx.strokeStyle = c.k === 'split' ? '#b8e8ff' : gold ? '#f0d48a' : '#dfe6f4'; ctx.lineWidth = c.k === 'split' ? 0.07 : 0.11;
      if (c.k === 'split') ctx.setLineDash([0.12, 0.08]);
      ctx.beginPath(); ctx.moveTo(0, -0.44); ctx.lineTo(0, 0.44); ctx.stroke(); ctx.setLineDash([]);
      if (!c.rot) { ctx.fillStyle = '#6a7090'; ctx.fillRect(-0.06, -0.06, 0.12, 0.12); }
      ctx.restore();
    }
    if (cb) {   // colour-blind cues: a letter for every colour that matters
      if (c.k === 'emit') label(x + 0.3, y + 0.3, colorTag(c.c), 0.3, COLORS[c.c]);
      else if (c.k === 'gate') label(x, y, colorTag(c.mask), 0.36, '#fff');
      else if (c.k === 'target') { const got = beams.recv.get(i) || 0; label(x - 0.33, y - 0.33, colorTag(c.mask), 0.3, COLORS[c.mask]); if (got) label(x, y, colorTag(got), 0.26, '#000', false); }
    }
    if (i === hintCell) { ctx.strokeStyle = `rgba(255,211,90,${0.5 + 0.5 * Math.sin(t * 8)})`; ctx.lineWidth = 0.07; ctx.strokeRect(x - 0.47, y - 0.47, 0.94, 0.94); }
  }
  if (cur != null) { const x = cur % w, y = (cur / w) | 0; ctx.strokeStyle = '#7ad8ff'; ctx.lineWidth = 0.05; ctx.setLineDash([0.1, 0.08]); ctx.strokeRect(x + 0.04, y + 0.04, 0.92, 0.92); ctx.setLineDash([]); }
}
/** Text in screen pixels at a board position (cell units), with a dark outline so it reads on beams. */
function label(x, y, txt, size, color, outline = true) {
  if (!txt) return; const px = Math.max(9, Math.round(size * view.s));
  ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.font = `700 ${px}px ui-monospace, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const p = toScreen(x, y);
  if (outline) { ctx.lineWidth = Math.max(2, px / 4); ctx.strokeStyle = '#07080fe0'; ctx.lineJoin = 'round'; ctx.strokeText(txt, p.x, p.y); }
  ctx.fillStyle = color; ctx.fillText(txt, p.x, p.y + 0.5); ctx.restore();
}

// ---- end ----
function finish() {
  if (!P || !canvas) return;
  const n = P.taps.length, g = grade(n, P.par), L = PUZZLES[li];
  sfx.play('win'); fx.victory({ text: g });
  let rp = 0, isBest = false;
  if (!unranked) {
    rp = portal.result({ level: li + 1, score: score(n, P.par), grade: g, mode: L.id, seconds: Math.round((Date.now() - started) / 1000), stars: { S: 3, A: 2, B: 1 }[g] || 0, proof: { taps: P.taps.slice() }, clear: true });
    const best = store.get(BEST) || {}; if (betterThan(n, best[L.id])) { isBest = true; best[L.id] = { n, g }; store.set(BEST, best); cloud.push(); }
  }
  canvas = null; const pr = progress(store.get(BEST) || {}, PUZZLES), nextOk = li + 1 < PUZZLES.length && pr.unlocked[li + 1];
  app.innerHTML = `<section class="title"><h1>${tr('풀었습니다!')}</h1><p class="big">${g}</p><p class="stars lg">${starStr(stars(g))}</p><p>${tr('{n}번 · 최소 {p}번', { n, p: P.par })}${isBest ? ` · <b class="gold">${tr('새 최고 기록!')}</b>` : ''}</p>
    <p class="dim">${tr('별 {s} / {m} · 푼 퍼즐 {n} / {t}', { s: pr.stars, m: pr.maxStars, n: pr.solved, t: PUZZLES.length })}</p>
    <p class="dim">${unranked ? tr('연습 퍼즐 — 힌트를 써서 기록 안 함') : portal.embedded ? `${tr('BIT PARK에 검증 기록을 보냈습니다. ')}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    <div class="row"><button data-l="${li}">${tr('다시')}</button>${nextOk ? `<button class="go" data-l="${li + 1}">${tr('다음 퍼즐')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div></section>`;
}
function flash(t) { let f = $('#flash'); if (!f) { f = document.createElement('div'); f.id = 'flash'; document.body.appendChild(f); } f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1400); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.l) return start(+d.l);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(en() ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if ('cb' in d) return setCb(!cb);
  if ('undo' in d) return undo();
  if ('redo' in d) return redo();
  if ('restart' in d) return restart();
  if ('hint' in d) return hint();
});
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (e.code === 'KeyC' && !e.ctrlKey && !e.metaKey) setCb(!cb);
  if (!P || !canvas) return;
  const { w, h } = P.G;
  const mv = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 }[e.code];
  if (mv != null) { e.preventDefault(); if (cur == null) cur = P.rot[0] ?? 0; else { const x = Math.min(w - 1, Math.max(0, (cur % w) + DX[mv])), y = Math.min(h - 1, Math.max(0, ((cur / w) | 0) + DY[mv])); cur = y * w + x; } }
  else if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (cur != null) press(cur); }
  else if (e.code === 'KeyZ' && e.shiftKey) redo();
  else if (e.code === 'KeyZ' || e.code === 'Backspace') undo();
  else if (e.code === 'KeyY') redo();
  else if (e.code === 'KeyR') restart();
  else if (e.code === 'Escape') title();
});
cb = store.get(CB) === true;
cloud.pull().then((changed) => { if (changed && !P) title(); });
if (new URLSearchParams(location.search).get('debug')) { window.__lm = { P: () => P, start, press, undo, redo, setCb, solve: () => solve(P.G, P.states) }; window.__fx = fx; }
title();
