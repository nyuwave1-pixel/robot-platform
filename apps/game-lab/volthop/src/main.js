// VOLTHOP — browser side: fixed-step loop, keyboard / touch buttons, camera, drawing, FX, portal. The per-tick input masks
// are the BIT PARK proof (verify.js) and decide the airobotphysical RP (portal.js). Effects (./fx.js) only draw on top.
import { ROOMS } from './rooms.js';
import { TICK, T, PW, PH, L, R, J, D, newRun, step, encodeInputs, coresGot, ghostTrack, ghostAt, ghostDelta, beatsGhost, padCode } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('volthop', {
  '작은 번개 로봇을 문까지 데려가세요. 달리기·점프·벽 점프·공중 대시로 가시와 구덩이를 넘고 에너지 코어를 모읍니다. 코어를 다 모으고 한 번도 죽지 않고 기준 시간 안에 들어가면 S.':
    'Bring the little volt robot to the door. Run, jump, wall-jump and air-dash past spikes and pits and grab the energy cores. All cores, no deaths and inside the par time is an S.',
  '기준 {p}초': 'par {p}s', '최고 {n}점 ({g})': 'best {n} ({g})', '기록 없음': 'not cleared',
  '←→ 이동 · Z/Space/↑ 점프 · X/Shift 대시 · R 다시 · P 일시정지 · M 소리 · 휴대폰은 화면 버튼': '←→ move · Z/Space/↑ jump · X/Shift dash · R restart · P pause · M sound · on phones use the buttons',
  '🛒 PP 상점': '🛒 PP shop', '처음으로': 'Rooms', '다시': 'Retry', '다음 방': 'Next room', '통과!': 'Cleared!', '시간 초과': 'Out of time',
  '{s}점 · {t}초 · 코어 {c}/{n} · 죽음 {d}': '{s} pts · {t}s · cores {c}/{n} · deaths {d}', 'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}',
  '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points', '연습 판 — 실드를 써서 기록 안 함': 'Practice run — a shield was used, not recorded',
  '실드 ({n})': 'Shield ({n})', '실드를 켜면 이 방은 순위·포인트에서 빠집니다': 'Turning a shield on takes this room out of ranking and points', '실드 켜짐 — 가시 한 번을 막아 줍니다': 'Shield on — it blocks one spike hit',
  '일시정지 — P 또는 탭으로 계속': 'Paused — P or tap to resume', '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)',
  '황금 볼트': 'Gold volt', '로봇이 황금빛으로 빛납니다.': 'Your robot shines gold.', '무지개 대시': 'Rainbow dash', '대시와 점프 자취가 무지갯빛이 됩니다.': 'Dash and jump trails turn rainbow.',
  '👻 고스트 켬': '👻 Ghost on', '👻 고스트 끔': '👻 Ghost off', '고스트 켬 — 내 최고 판과 함께 달립니다 (G)': 'Ghost on — race your best run (G)', '고스트 끔 (G)': 'Ghost off (G)',
  '고스트보다 {d}초 빠름 — 새 고스트로 저장': '{d}s faster than your ghost — saved as the new ghost', '고스트보다 {d}초 빠름': '{d}s faster than your ghost', '고스트보다 {d}초 느림': '{d}s slower than your ghost', '고스트와 같은 시간': 'Same time as your ghost',
  '첫 기록 저장 — 다음 판부터 고스트(내 최고 판)와 함께 달립니다': 'First record saved — your ghost (best run) races with you from now on', '새 고스트로 저장': 'Saved as the new ghost',
  'G 고스트 켬/끔 · 게임패드: 스틱/십자키 이동 · A 점프 · X/B/RB 대시 · Start 일시정지 · Back 다시': 'G ghost on/off · Gamepad: stick/d-pad move · A jump · X/B/RB dash · Start pause · Back restart',
  '게임패드 연결됨': 'Gamepad connected', '{t}초': '{t}s',
  '실드': 'Shield', '한 방에서 가시 한 번을 막아 줍니다 (그 방은 순위·포인트 제외, 구덩이는 못 막음).': 'Blocks one spike hit in a room (that room is unranked, no points; pits still count).',
});
const SLUG = 'volthop', BEST = 'volthop.best', SHIELD = 'volthop-shield', GHOST = 'volthop.ghost', GHOST_OFF = 'volthop.ghostOff';
const en = () => getLang() === 'en', rname = (r) => (en() ? r.en : r.name);
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST]);
let gold = false, rainbow = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'volthop-skin-gold', name: tr('황금 볼트'), about: tr('로봇이 황금빛으로 빛납니다.'), price: 150 },
  { id: 'volthop-trail-rainbow', name: tr('무지개 대시'), about: tr('대시와 점프 자취가 무지갯빛이 됩니다.'), price: 120 },
  { id: SHIELD, name: tr('실드'), about: tr('한 방에서 가시 한 번을 막아 줍니다 (그 방은 순위·포인트 제외, 구덩이는 못 막음).'), price: 40, consumable: true },
], onChange: (o) => { gold = o.has('volthop-skin-gold'); rainbow = o.has('volthop-trail-rainbow'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let manual = false;
let S = null, ri = 0, canvas = null, ctx = null, dpr = 1, codes = [], acc = 0, last = 0, paused = false, cam = { x: 0, s: 2, ox: 0, oy: 0 };
let trail = [], squash = 0, finishing = false, shieldOn = false;
let ghost = null, ghostOn = !store.get(GHOST_OFF), padMask = 0, padPrev = [], padBlock = false, padSeen = false, padAxis = 0;
const keys = { l: false, r: false, j: false, d: false }, touch = { l: false, r: false, j: false, d: false };

// ---- screens ----
function title() {
  fx.clear(); S = null; canvas = null; const best = store.get(BEST) || {};
  app.innerHTML = `<section class="title"><h1>VOLTHOP</h1><p class="dim">${tr('작은 번개 로봇을 문까지 데려가세요. 달리기·점프·벽 점프·공중 대시로 가시와 구덩이를 넘고 에너지 코어를 모읍니다. 코어를 다 모으고 한 번도 죽지 않고 기준 시간 안에 들어가면 S.')}</p>
    <div class="levels">${ROOMS.map((r, i) => `<button data-l="${i}" class="${best[r.id] ? 'done' : ''}"><b>${i + 1}. ${rname(r)}</b><span>${tr('기준 {p}초', { p: r.par })} · ${best[r.id] ? tr('최고 {n}점 ({g})', { n: best[r.id].n, g: best[r.id].g }) + (best[r.id].t ? ` · ${tr('{t}초', { t: best[r.id].t })}` : '') : tr('기록 없음')}</span></button>`).join('')}</div>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-ghost>${tr(ghostOn ? '👻 고스트 켬' : '👻 고스트 끔')}</button><button data-lang>${en() ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('←→ 이동 · Z/Space/↑ 점프 · X/Shift 대시 · R 다시 · P 일시정지 · M 소리 · 휴대폰은 화면 버튼')}<br>${tr('G 고스트 켬/끔 · 게임패드: 스틱/십자키 이동 · A 점프 · X/B/RB 대시 · Start 일시정지 · Back 다시')}</p></section>`;
}
function start(i) {
  fx.clear(); ri = i; S = newRun(ROOMS[i].id); codes = []; acc = 0; last = 0; paused = false; trail = []; finishing = false; shieldOn = false;
  portal.levelStart(i + 1); loadGhost();
  const n = shop.count(SHIELD);
  app.innerHTML = `<div class="play"><div class="hud"></div><canvas id="game"></canvas><div class="tip"></div>
    <div class="pad left"><button data-k="l" aria-label="left">◀</button><button data-k="r" aria-label="right">▶</button></div>
    <div class="pad right"><button data-k="d" aria-label="dash">⚡</button><button data-k="j" aria-label="jump">⤒</button></div>
    ${n ? `<button class="shield" data-shield title="${tr('실드를 켜면 이 방은 순위·포인트에서 빠집니다')}">🛡 ${tr('실드 ({n})', { n })}</button>` : ''}</div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); fit(); bindPad();
  const r = ROOMS[i]; $('.tip').textContent = r.tip ? (en() ? r.tipEn : r.tip) : ''; { const tipEl = $('.tip'); setTimeout(() => tipEl.classList.add('gone'), 6000); }
  requestAnimationFrame(loop);
}
function fit() {
  if (!canvas || !S) return;
  dpr = Math.min(devicePixelRatio || 1, 2);
  const W0 = innerWidth, H0 = innerHeight, top = 34, coarse = matchMedia('(pointer: coarse)').matches, bottom = coarse && W0 < H0 ? 120 : 0;
  const s = Math.min((H0 - top - bottom) / (S.G.h * T), Math.max(1, W0 / (S.G.w * T)) * 6);
  canvas.style.width = `${W0}px`; canvas.style.height = `${H0}px`; canvas.width = Math.round(W0 * dpr); canvas.height = Math.round(H0 * dpr);
  cam.edge = coarse && W0 >= H0 ? (2 * 58 + 8 + 24) / s : 0; cam.s = s; cam.oy = Math.round(top + (H0 - top - bottom - s * S.G.h * T) / 2); cam.vw = W0 / s;
  cam.x = clampCam(S.p.x + PW / 2 - cam.vw / 2);
}
const clampCam = (x) => { const room = S.G.w * T; const e = cam.edge || 0; return room + 2 * e <= cam.vw ? -(cam.vw - room) / 2 : Math.max(-e, Math.min(room - cam.vw + e, x)); };
addEventListener('resize', fit);
const toScreen = (x, y) => ({ x: (x - cam.x) * cam.s, y: cam.oy + y * cam.s });
const fx = createFx({ slug: SLUG, toggle: { css: 'left:8px;top:40px' }, toScreen: (x, y) => { const r = canvas?.getBoundingClientRect(); if (!r) return null; const p = toScreen(x, y); return { x: r.left + p.x, y: r.top + p.y }; } });

// ---- input ----
function bindPad() {
  for (const b of document.querySelectorAll('.pad button')) {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); touch[k] = true; b.classList.add('on'); if (paused) paused = false; };
    const off = (e) => { e.preventDefault(); touch[k] = false; b.classList.remove('on'); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
  }
  canvas.addEventListener('pointerdown', () => { if (paused) paused = false; });
}
const inputCode = () => ((keys.l || touch.l) ? L : 0) | ((keys.r || touch.r) ? R : 0) | ((keys.j || touch.j) ? J : 0) | ((keys.d || touch.d) ? D : 0) | padMask;

// ---- gamepad (polled every frame; the mask joins the keyboard / touch mask, so the proof is the same) ----
function pollPad() {
  requestAnimationFrame(pollPad);
  let gp = null; try { for (const g of navigator.getGamepads?.() || []) if (g && g.connected !== false && g.buttons?.length) { gp = g; break; } } catch { /* blocked */ }
  if (!gp) { padMask = 0; padPrev = []; padAxis = 0; return; }
  const b = Array.from(gp.buttons, (x) => !!(x && (x.pressed || x.value > 0.5))), hit = (i) => b[i] && !padPrev[i];
  if (!padSeen && b.some(Boolean)) { padSeen = true; flash(tr('게임패드 연결됨')); }
  const ax = Math.abs(gp.axes?.[0] || 0) > 0.5 ? Math.sign(gp.axes[0]) : Math.abs(gp.axes?.[1] || 0) > 0.5 ? Math.sign(gp.axes[1]) : 0, axHit = ax && ax !== padAxis ? ax : 0;
  if (shop.isOpen) padMask = 0;
  else if (S && canvas) {
    let m = padCode(b, gp.axes || []);
    if (padBlock) { if (m & (J | D)) m &= ~(J | D); else padBlock = false; }   // the press that picked the room is not a jump
    padMask = m;
    if (hit(9)) paused = !paused; else if (m && paused) paused = false;
    if (hit(8) && !S.result) restart();
  } else {
    padMask = 0;
    const list = [...app.querySelectorAll('button')], at = list.indexOf(document.activeElement);
    const dir = (hit(15) || hit(13) || axHit > 0 ? 1 : 0) - (hit(14) || hit(12) || axHit < 0 ? 1 : 0);
    if (dir && list.length) list[at < 0 ? 0 : (at + dir + list.length) % list.length].focus();
    if (hit(0) && list.length) { padBlock = true; (at < 0 ? app.querySelector('[data-primary]') || list[0] : list[at]).click(); }
  }
  padPrev = b; padAxis = ax;
}

// ---- ghost: the best ranked clear of this room, replayed from its inputs ----
function loadGhost() {
  const g = (store.get(GHOST) || {})[ROOMS[ri].id];
  ghost = ghostOn && g && typeof g.i === 'string' ? ghostTrack(ROOMS[ri].id, g.i) : null;
}
function toggleGhost() {
  ghostOn = !ghostOn; store.set(GHOST_OFF, !ghostOn);
  if (S && canvas) { if (ghostOn) loadGhost(); else ghost = null; }
  flash(tr(ghostOn ? '고스트 켬 — 내 최고 판과 함께 달립니다 (G)' : '고스트 끔 (G)'));
}
function restart() { const keep = S.unranked; start(ri); if (keep) S.unranked = true; }
function drawGhost(t) {
  const g = ghostAt(ghost, Math.max(1, S.t)); if (!g) return;
  ctx.save(); ctx.globalAlpha = 0.7 + 0.1 * Math.sin(t * 5);
  ctx.strokeStyle = '#c9b9ff'; ctx.fillStyle = '#b9a7ff55'; ctx.lineWidth = 1; ctx.setLineDash(g.dash ? [] : [2, 1.5]);
  ctx.beginPath(); ctx.roundRect(g.x, g.y + 2, PW, PH - 2, 3); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#b9a7ff'; ctx.fillRect(g.x + (g.face > 0 ? PW - 5 : 2), g.y + 5, 3, 2);
  ctx.restore();
}

// ---- loop ----
function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
  if (!paused && !S.result && !manual) {
    acc += dt;
    while (acc >= TICK && !S.result) { acc -= TICK; const c = inputCode(); codes.push(c); step(S, c); react(); }
    if (S.result && !finishing) { finishing = true; setTimeout(finish, S.result.won ? 650 : 300); }
  }
  const p = S.p;
  if (p.dash > 0 || !p.ground) trail.push({ x: p.x + PW / 2, y: p.y + PH / 2, a: p.dash > 0 ? 1 : 0.35, h: (now / 4) % 360 });
  trail = trail.filter((t) => (t.a -= dt * 3) > 0).slice(-40);
  squash += (0 - squash) * Math.min(1, dt * 14);
  cam.x += (clampCam(p.x + PW / 2 - cam.vw / 2 + p.face * 24) - cam.x) * Math.min(1, dt * 6);
  draw(now / 1000); hud();
}
function react() {
  for (const e of S.events) {
    if (e.jump || e.walljump) { sfx.play('click'); squash = -0.25; fx.burst({ x: e.x, y: e.y }, 'dust', { count: 0.25 }); }
    if (e.land) { if (e.v > 200) { squash = 0.3; fx.burst({ x: e.x, y: e.y }, 'dust', { count: 0.3 }); } }
    if (e.dash) { sfx.play('hit'); fx.burst({ x: e.x, y: e.y }, 'energy', { count: 0.35, color: '#7ad8ff' }); }
    if (e.spring) { sfx.play('heal'); squash = -0.4; fx.shockwave({ x: e.x, y: e.y }, { radius: 26, ms: 300, color: '#4affb4' }); }
    if (e.core != null) { sfx.play('coin'); fx.burst({ x: e.x, y: e.y }, 'energy', { count: 0.6, color: '#ffe14a' }); }
    if (e.crumbled != null) { const k = e.crumbled; fx.burst({ x: (k % S.G.w) * T + T / 2, y: ((k / S.G.w) | 0) * T + T / 2 }, 'dust', { count: 0.4 }); }
    if (e.died) { sfx.play('hurt'); fx.burst({ x: e.x, y: e.y }, 'spark', { count: 0.8, color: '#7ad8ff' }); fx.shake({ intensity: 0.3 }); fx.vignette({ color: '#400', strength: 0.4, duration: 500 }); }
    if (e.shielded) { sfx.play('deny'); fx.shockwave({ x: e.x, y: e.y }, { radius: 40, ms: 400, color: '#9fd8ff' }); shieldOn = false; }
  }
}

// ---- drawing ----
function draw(t) {
  const W0 = canvas.width / dpr, H0 = canvas.height / dpr, s = cam.s, { w, h, g } = S.G;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, H0); bg.addColorStop(0, '#0b0f2a'); bg.addColorStop(1, '#170b2a'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W0, H0);
  // parallax city
  ctx.fillStyle = '#ffffff08'; for (let i = 0; i < 24; i++) { const bx = ((i * 97 - cam.x * s * 0.3) % (W0 + 120) + W0 + 120) % (W0 + 120) - 60, bh = 40 + ((i * 53) % 90); ctx.fillRect(bx, H0 - bh * s * 0.5 - 40, 34, bh * s * 0.5 + 40); }
  ctx.setTransform(dpr * s, 0, 0, dpr * s, -cam.x * s * dpr, cam.oy * dpr);
  const x0 = Math.max(0, Math.floor(cam.x / T) - 1), x1 = Math.min(w - 1, Math.ceil((cam.x + cam.vw) / T) + 1);
  for (let y = 0; y < h; y++) for (let x = x0; x <= x1; x++) {
    const c = g[y * w + x], px = x * T, py = y * T;
    if (c === '#') {
      const top = y > 0 && g[(y - 1) * w + x] !== '#' && g[(y - 1) * w + x] !== '=';
      ctx.fillStyle = '#1c2450'; ctx.fillRect(px, py, T, T);
      ctx.fillStyle = '#263066'; ctx.fillRect(px + 1, py + 1, T - 2, T - 2);
      if (top) { ctx.fillStyle = '#5a7aff'; ctx.fillRect(px, py, T, 2); }
      if ((x * 7 + y * 3) % 5 === 0) { ctx.fillStyle = '#ffffff10'; ctx.fillRect(px + 4, py + 6, 8, 2); }
    } else if (c === '^' || c === 'v') {
      ctx.fillStyle = '#ff5a7a'; ctx.beginPath();
      for (let k = 0; k < 3; k++) { const bx = px + k * 5.33; if (c === '^') { ctx.moveTo(bx, py + T); ctx.lineTo(bx + 2.66, py + T * 0.45); ctx.lineTo(bx + 5.33, py + T); } else { ctx.moveTo(bx, py); ctx.lineTo(bx + 2.66, py + T * 0.55); ctx.lineTo(bx + 5.33, py); } }
      ctx.fill();
    } else if (c === 'S') {
      ctx.fillStyle = '#1c2450'; ctx.fillRect(px, py + 8, T, 8); ctx.fillStyle = '#4affb4'; ctx.fillRect(px + 1, py + 4, T - 2, 4); ctx.fillStyle = '#2a8a6a'; ctx.fillRect(px + 4, py + 8, 2, 6); ctx.fillRect(px + 10, py + 8, 2, 6);
    } else if (c === '=') {
      const st = S.crumble.get(y * w + x); if (st && st.gone > 0) continue;
      const jig = st && st.fall > 0 ? Math.sin(t * 80 + x) * 0.8 : 0;
      ctx.fillStyle = '#7a5a3a'; ctx.fillRect(px + jig, py, T, T * 0.6); ctx.fillStyle = '#a07a50'; ctx.fillRect(px + jig, py, T, 2);
      ctx.strokeStyle = '#3a2818'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(px + 5 + jig, py + 1); ctx.lineTo(px + 8 + jig, py + 6); ctx.lineTo(px + 6 + jig, py + 9); ctx.stroke();
    }
  }
  // cores
  S.G.cores.forEach((c, i) => {
    if (S.got[i]) return;
    const cx = c.x * T + T / 2, cy = c.y * T + T / 2 + Math.sin(t * 3 + i) * 1.5;
    ctx.fillStyle = '#ffe14a40'; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffe14a'; ctx.beginPath(); ctx.moveTo(cx, cy - 5); ctx.lineTo(cx + 4, cy); ctx.lineTo(cx, cy + 5); ctx.lineTo(cx - 4, cy); ctx.closePath(); ctx.fill();
  });
  // exit
  const ex = S.G.exit.x * T, ey = S.G.exit.y * T;
  const all = coresGot(S) === S.G.cores.length;
  ctx.fillStyle = '#0a0c20'; ctx.fillRect(ex + 2, ey - 6, T - 4, T + 6);
  ctx.strokeStyle = all ? `rgba(122,255,180,${0.6 + 0.4 * Math.sin(t * 5)})` : '#7ad8ff'; ctx.lineWidth = 1.5; ctx.strokeRect(ex + 2, ey - 6, T - 4, T + 6);
  // trail
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of trail) { ctx.fillStyle = rainbow ? `hsla(${p.h},100%,60%,${p.a * 0.5})` : gold ? `rgba(255,210,90,${p.a * 0.4})` : `rgba(122,216,255,${p.a * 0.4})`; ctx.beginPath(); ctx.arc(p.x, p.y, 3 + p.a * 2, 0, 7); ctx.fill(); }
  ctx.restore();
  if (ghost) drawGhost(t);
  // player
  const p = S.p;
  if (p.dead <= 0) {
    const sq = squash, bw = PW * (1 + sq * 0.5), bh = PH * (1 - sq * 0.5), bx = p.x + PW / 2 - bw / 2, by = p.y + PH - bh;
    if (p.inv > 0 && Math.floor(t * 20) % 2) ctx.globalAlpha = 0.4;
    ctx.fillStyle = gold ? '#ffd35a' : '#cfe4ff'; ctx.beginPath(); ctx.roundRect(bx, by + 2, bw, bh - 2, 3); ctx.fill();
    ctx.fillStyle = '#0b0f2a'; ctx.fillRect(bx + (p.face > 0 ? bw - 5 : 2), by + 5, 3, 2);
    ctx.strokeStyle = gold ? '#ffd35a' : '#cfe4ff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(bx + bw / 2, by + 2); ctx.lineTo(bx + bw / 2 - p.face * 2, by - 2); ctx.stroke();
    ctx.fillStyle = p.canDash ? '#7ad8ff' : '#4a5070'; ctx.beginPath(); ctx.arc(bx + bw / 2 - p.face * 2, by - 2.5, 1.6, 0, 7); ctx.fill();
    if (S.shield > 0) { ctx.strokeStyle = `rgba(159,216,255,${0.5 + 0.3 * Math.sin(t * 6)})`; ctx.beginPath(); ctx.arc(p.x + PW / 2, p.y + PH / 2, 10, 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  if (paused) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#000a'; ctx.fillRect(0, 0, W0, H0); ctx.fillStyle = '#fff'; ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'center'; ctx.fillText(tr('일시정지 — P 또는 탭으로 계속'), W0 / 2, H0 / 2); }
}
let hudText = '';
function hud() {
  const h = $('.hud'); if (!h) return;
  const txt = `<span><b>${ri + 1}. ${rname(ROOMS[ri])}</b>${S.unranked ? ' ⓤ' : ''}</span><span>◆ ${coresGot(S)}/${S.G.cores.length} · ☠ ${S.deaths} · ${(S.t * TICK).toFixed(1)}s / ${ROOMS[ri].par}s${ghost ? ` · 👻 ${(ghost.ticks * TICK).toFixed(1)}s` : ''}</span>`;
  if (txt !== hudText) { h.innerHTML = txt; hudText = txt; }
}

// ---- end ----
function finish() {
  if (!S || !canvas || !S.result) return;
  const r = S.result, room = ROOMS[ri];
  let rp = 0, note = '', gnote = '';
  if (r.won) {
    sfx.play('win'); fx.victory({ text: r.grade });
    if (!S.unranked) {
      rp = portal.result({ level: ri + 1, score: r.score, grade: r.grade, mode: room.id, seconds: Math.round(r.seconds), stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { inputs: encodeInputs(codes) }, clear: true });
      const best = store.get(BEST) || {}; if (!best[room.id] || r.score > best[room.id].n) { best[room.id] = { n: r.score, g: r.grade, t: r.seconds }; store.set(BEST, best); cloud.push(); }
      // ghost = inputs of the best-scoring ranked clear (this device only — input lists are too big for the cloud slot)
      const all = store.get(GHOST) || {}, old = all[room.id], oldTrack = ghost || (old && typeof old.i === 'string' ? ghostTrack(room.id, old.i) : null), save = beatsGhost(oldTrack ? old : null, r, S.t);
      if (save) { all[room.id] = { n: r.score, t: S.t, i: encodeInputs(codes) }; store.set(GHOST, all); }
      if (!oldTrack) gnote = tr('첫 기록 저장 — 다음 판부터 고스트(내 최고 판)와 함께 달립니다');
      else { const d = ghostDelta(oldTrack, S.t), a = Math.abs(d).toFixed(2); gnote = d < 0 ? tr(save ? '고스트보다 {d}초 빠름 — 새 고스트로 저장' : '고스트보다 {d}초 빠름', { d: a }) : d > 0 ? tr('고스트보다 {d}초 느림', { d: a }) + (save ? ` — ${tr('새 고스트로 저장')}` : '') : tr('고스트와 같은 시간'); }
    }
    note = S.unranked ? tr('연습 판 — 실드를 써서 기록 안 함') : portal.embedded ? `${tr('BIT PARK에 검증 기록을 보냈습니다. ')}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다');
  } else sfx.play('lose');
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${r.won ? tr('통과!') : tr('시간 초과')}</h1>${r.won ? `<p class="big">${r.grade}</p>` : ''}<p>${tr('{s}점 · {t}초 · 코어 {c}/{n} · 죽음 {d}', { s: r.score, t: r.seconds, c: r.cores, n: r.total, d: r.deaths })}</p>
    ${gnote ? `<p class="ghostnote">👻 ${gnote}</p>` : ''}<p class="dim">${note}</p>
    <div class="row"><button data-l="${ri}"${r.won && ri + 1 < ROOMS.length ? '' : ' data-primary'}>${tr('다시')}</button>${r.won && ri + 1 < ROOMS.length ? `<button data-l="${ri + 1}" data-primary>${tr('다음 방')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div></section>`;
}
async function useShield() {
  if (!S || S.result || shieldOn) return;
  if (!(await shop.use(SHIELD, `${S.room.id}:${S.t}`))) return;
  S.shield = 1; S.unranked = true; shieldOn = true; flash(tr('실드 켜짐 — 가시 한 번을 막아 줍니다'));
  const b = $('.shield'); if (b) b.remove();
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1400); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.l) return start(+d.l);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(en() ? 'ko' : 'en'); return title(); }
  if ('ghost' in d) { toggleGhost(); return title(); }
  if ('title' in d) return title();
  if ('shield' in d) return useShield();
});
const KEYMAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', KeyZ: 'j', Space: 'j', ArrowUp: 'j', KeyW: 'j', KeyX: 'd', ShiftLeft: 'd', ShiftRight: 'd', KeyK: 'd', KeyJ: 'j' };
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (e.code === 'KeyG' && !e.repeat) { toggleGhost(); if (!S) title(); }
  if (!S || !canvas) return;
  const k = KEYMAP[e.code];
  if (k) { keys[k] = true; if (paused) paused = false; }
  else if (e.code === 'KeyP') paused = !paused; else if (e.code === 'KeyR' && !S.result) restart(); else if (e.code === 'Escape') title(); else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; for (const k in touch) touch[k] = false; if (S && canvas && !S.result) paused = true; });
document.addEventListener('visibilitychange', () => { if (document.hidden && S && canvas && !S.result) paused = true; });
cloud.pull().then((changed) => { if (changed && !S) title(); });
if (new URLSearchParams(location.search).get('debug')) { window.__vh = { S: () => S, codes: () => codes, start, keys, ghost: () => ghost,
  // test-only: freeze the clock and advance exactly one tick with the live key state
  manual: (on) => { manual = !!on; },
  tick: () => { if (!S || S.result) return; const c = inputCode(); codes.push(c); step(S, c); react(); if (S.result && !finishing) { finishing = true; setTimeout(finish, S.result.won ? 650 : 300); } } }; window.__fx = fx; }
title(); pollPad();
