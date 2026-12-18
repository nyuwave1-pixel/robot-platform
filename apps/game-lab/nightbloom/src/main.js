// NIGHTBLOOM — browser side: fixed 30 Hz steps of ./logic.js, keyboard / touch-stick input, canvas drawing, FX, portal.
// Every tick's input (moves and level-up picks) is recorded; that list is the BIT PARK proof (verify.js) and decides the
// airobotphysical RP (portal.js). Effects (./fx.js) only draw on top — they read the tick's events and never feed back.
import { newGame, step, encodeInputs, continueRun, NIGHTS, FOES, WEAPONS, CHARMS, EVOLVES, weaponStats, canEvolve, MAX_LV, TICK, BOSS_DAWN, BOSS_ENRAGE } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('nightbloom', {
  '등불지기가 되어 밤의 정원을 지키세요. 무기는 저절로 공격합니다 — 움직여서 피하고 이슬 보석을 모아 레벨을 올리세요. 밤이 끝나면 보스가 옵니다. 확률 없음 — 같은 조작이면 언제나 같은 결과.':
    'Be the lantern keeper and hold the night garden. Your weapons fire on their own — move to dodge and gather dew gems to level up. When the night ends, the boss comes. No dice — the same inputs always play out the same.',
  '보스 {b} · 최고 {g} ({s}점)': 'boss {b} · best {g} ({s} pts)', '보스 {b} · 기록 없음': 'boss {b} · not cleared yet', '{m}분 + 보스': '{m} min + boss',
  '이동 ←↑→↓ / WASD · 레벨업 1·2·3 · P 일시정지 · M 소리': 'Move ←↑→↓ / WASD · level-up 1·2·3 · P pause · M sound',
  '게임패드: 스틱·십자키 이동 · 레벨업 ←→ 고르고 A · Start 일시정지': 'Gamepad: stick / d-pad move · level-up ←→ then A · Start pause',
  '터치: 화면 어디든 누르고 끌면 그 방향으로 이동': 'Touch: press anywhere and drag toward where you want to go',
  '🛒 PP 상점': '🛒 PP shop', '일시정지': 'Paused', '계속': 'Resume', '처음으로': 'Nights', '다시': 'Retry', '다음 밤': 'Next night',
  '새벽이 밝았습니다!': 'Dawn has come!', '등불이 꺼졌습니다': 'The lantern went out', '보스를 놓쳤습니다 — 새벽': 'The boss got away — dawn',
  '{s}점 · 처치 {k} · 레벨 {l} · 체력 {h}': '{s} pts · {k} defeated · level {l} · {h} HP',
  'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}', '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points',
  '되살리기 (남은 {n})': 'Revive ({n} left)', '되살린 판은 순위·포인트에 들어가지 않습니다': 'A revived night is not ranked and earns no points', '연습 판 — 기록 안 함': 'Practice night — not recorded',
  '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)', '보스 등장! {b}': 'Boss! {b}', '보스가 분노했습니다!': 'The boss is enraged!', '정예 출현': 'Elite incoming',
  '레벨 업! 하나를 고르세요': 'Level up! Pick one', '새로 얻음': 'NEW', '무기': 'weapon', '부적': 'charm',
  '달빛 등불': 'Moonlight lantern', '등불이 달빛으로 빛나고 꽃잎 자국이 남습니다.': 'Your lantern glows with moonlight and leaves a trail of petals.',
  '반딧불 불티': 'Firefly sparks', '불티 지팡이의 탄이 반딧불로 바뀝니다.': 'Spark Wand shots turn into fireflies.',
  '새벽 씨앗': 'Dawn seed', '쓰러진 밤을 체력 절반으로 이어 합니다 (그 판은 순위·포인트 제외).': 'Revive a lost night at half health (that night is unranked, no points).',
  '보스까지 {t}': 'boss in {t}', '새벽까지 {t}': 'dawn in {t}',
  '진화': 'EVOLUTION', '진화! {n}': 'Evolved! {n}', '진화 준비 완료': 'ready to evolve', '진화 짝: {a}': 'evolves with {a}', '{w} 진화 재료': 'evolves {w}',
  '진화 도감': 'Evolutions', '무기를 Lv {m}까지 올리고 짝 부적을 가지면 다음 레벨업에 진화가 반드시 나옵니다.': 'Raise a weapon to Lv {m} and own its paired charm: the evolution is then always offered at the next level-up.',
  '무기별 피해': 'Damage by weapon', '진화 {n}개': '{n} evolved',
});
const SLUG = 'nightbloom', BEST = 'nightbloom.best', SEED = 'nightbloom-dawn-seed';
const en = () => getLang() === 'en';
const nname = (n) => (en() ? n.en : n.name), bname = (n) => (en() ? n.boss.en : n.boss.name);
const wname = (k) => (en() ? WEAPONS[k].en : WEAPONS[k].name), cname = (k) => (en() ? CHARMS[k].en : CHARMS[k].name), ename = (k) => (en() ? EVOLVES[k].en : EVOLVES[k].name);
const pairOf = (charm) => Object.keys(EVOLVES).find((k) => EVOLVES[k].charm === charm);
// Evolution book: every recipe, with the current night's progress when a night is running.
function recipes(G) {
  return `<div class="evo-book"><h3>${tr('진화 도감')}</h3><p class="dim">${tr('무기를 Lv {m}까지 올리고 짝 부적을 가지면 다음 레벨업에 진화가 반드시 나옵니다.', { m: MAX_LV })}</p><ul>${Object.keys(EVOLVES).map((k) => {
    const E = EVOLVES[k], wl = G ? G.weapons[k] || 0 : 0, has = G ? (G.charms[E.charm] || 0) > 0 : false, done = G && G.evolved[k];
    return `<li class="${done ? 'done' : G && canEvolve(G, k) ? 'ready' : ''}"><span class="${wl >= MAX_LV ? 'ok' : ''}">${WEAPONS[k].icon} ${wname(k)}${G ? ` Lv ${wl}/${MAX_LV}` : ` Lv ${MAX_LV}`}</span> + <span class="${has ? 'ok' : ''}">${CHARMS[E.charm].icon} ${cname(E.charm)}</span> → <b>${E.icon} ${ename(k)}</b>${done ? ' ✓' : ''}</li>`;
  }).join('')}</ul></div>`;
}
const sfx = createSfx(SLUG);
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors(SLUG);
const cloud = createCloud(portal, SLUG, [BEST]);
let moon = false, firefly = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'nightbloom-lantern-moon', name: tr('달빛 등불'), about: tr('등불이 달빛으로 빛나고 꽃잎 자국이 남습니다.'), price: 200 },
  { id: 'nightbloom-sparks-firefly', name: tr('반딧불 불티'), about: tr('불티 지팡이의 탄이 반딧불로 바뀝니다.'), price: 150 },
  { id: SEED, name: tr('새벽 씨앗'), about: tr('쓰러진 밤을 체력 절반으로 이어 합니다 (그 판은 순위·포인트 제외).'), price: 60, consumable: true },
], onChange: (o) => { moon = o.has('nightbloom-lantern-moon'); firefly = o.has('nightbloom-sparks-firefly'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let S = null, ni = 0, codes = [], canvas = null, ctx = null, scale = 1, dpr = 1, vw = 800, vh = 600, acc = 0, last = 0, paused = false, started = 0, rect = null;
let camX = 0, camY = 0, pick = null, trail = [];
const keys = new Set(); let stick = null;

// ---- FX (presentation only) ----
const toScreen = (x, y) => { const r = rect || canvas?.getBoundingClientRect(); return r ? { x: r.left + (x - camX) * scale, y: r.top + (y - camY) * scale } : null; };
const fx = createFx({ slug: SLUG, toggle: { css: 'left:8px;bottom:8px' }, toScreen });
let killFx = 0;
function eventFx(e) {
  if (e.kill) {
    const p = { x: e.x, y: e.y }, big = e.kill === 'elite' || e.kill === 'golem';
    if (e.kill === 'boss') return;
    if (big) { fx.burst(p, 'explosion', { count: e.kill === 'elite' ? 1 : 0.5, speed: 0.8 }); fx.shockwave(p, { radius: e.kill === 'elite' ? 120 : 60, ms: 380, color: FOES[e.kill].color }); if (e.kill === 'elite') { fx.shake({ intensity: 0.3 }); sfx.play('hit'); } }
    else if (killFx++ < 6) fx.burst(p, 'spark', { count: 0.25, speed: 0.5, color: FOES[e.kill].color });
  } else if (e.blast) { fx.burst({ x: e.x, y: e.y }, 'fire', { count: 0.4, speed: 0.7 }); fx.shockwave({ x: e.x, y: e.y }, { radius: e.r * 1.2, ms: 320, color: '#ffb35a' }); fx.shake({ intensity: 0.12 }); }
  else if (e.hurt) { fx.hit({ x: e.x, y: e.y }, { type: 'light', color: '#ff5a7a' }); fx.vignette({ color: '#a00', strength: 0.35, duration: 300 }); sfx.play('hurt'); }
  else if (e.heal) { fx.heal({ x: e.x, y: e.y }, e.heal); sfx.play('heal'); }
  else if (e.levelUp) { fx.burst({ x: S.p.x, y: S.p.y }, 'energy', { count: 0.8, color: '#5affd1' }); fx.shockwave({ x: S.p.x, y: S.p.y }, { radius: 90, ms: 420, color: '#5affd1' }); sfx.play('coin'); }   // no big text: the level-up cards already say it
  else if (e.evolve) { const E = EVOLVES[e.evolve]; fx.burst({ x: e.x, y: e.y }, 'energy', { count: 1, color: '#ffd35a' }); fx.shockwave({ x: e.x, y: e.y }, { radius: 180, ms: 600, width: 5, color: '#ffd35a' }); fx.flash({ color: '#ffd35a', alpha: 0.25, duration: 260 }); flash(tr('진화! {n}', { n: `${E.icon} ${en() ? E.en : E.name}` })); sfx.play('win'); }
  else if (e.elite) flash(tr('정예 출현'));
  else if (e.boss === 'enter') { const n = NIGHTS[ni]; fx.vignette({ color: '#a00', strength: 0.5, duration: 1400 }); flash(tr('보스 등장! {b}', { b: bname(n) })); sfx.play('deny'); }
  else if (e.enrage) { fx.flash({ color: '#ff3a3a', alpha: 0.3, duration: 240 }); fx.shockwave({ x: e.x, y: e.y }, { radius: 220, ms: 600, width: 6, color: '#ff5a5a' }); flash(tr('보스가 분노했습니다!')); }
  else if (e.bossFire) { fx.burst({ x: e.x, y: e.y }, 'energy', { count: 0.3, speed: 0.6, color: '#ffd35a' }); }
}

// ---- screens ----
function title() {
  fx.clear(); S = null; canvas = null; const best = store.get(BEST) || {};
  app.innerHTML = `<section class="title"><h1>NIGHTBLOOM</h1><p class="dim">${tr('등불지기가 되어 밤의 정원을 지키세요. 무기는 저절로 공격합니다 — 움직여서 피하고 이슬 보석을 모아 레벨을 올리세요. 밤이 끝나면 보스가 옵니다. 확률 없음 — 같은 조작이면 언제나 같은 결과.')}</p>
    <div class="levels">${NIGHTS.map((n, i) => `<button data-n="${i}"><b>${i + 1}. ${nname(n)}</b><span>${tr('{m}분 + 보스', { m: n.minutes })} · ${best[n.id] ? tr('보스 {b} · 최고 {g} ({s}점)', { b: bname(n), g: best[n.id].grade, s: best[n.id].score }) : tr('보스 {b} · 기록 없음', { b: bname(n) })}</span></button>`).join('')}</div>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${en() ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('이동 ←↑→↓ / WASD · 레벨업 1·2·3 · P 일시정지 · M 소리')}<br>${tr('터치: 화면 어디든 누르고 끌면 그 방향으로 이동')}<br>${tr('게임패드: 스틱·십자키 이동 · 레벨업 ←→ 고르고 A · Start 일시정지')}</p>${recipes(null)}</section>`;
}
function playScreen() {
  app.innerHTML = `<div class="play"><div id="view"><canvas id="game"></canvas><div class="hud"></div></div></div><div id="flash"></div>`;
  canvas = $('#game'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); layout(); bindTouch();
  last = performance.now(); requestAnimationFrame(loop);
}
function start(i) {
  fx.clear(); ni = i; S = newGame(NIGHTS[i].id); codes = []; acc = 0; paused = false; started = Date.now(); stick = null; pick = null; trail = [];
  portal.levelStart(i + 1); playScreen();
}
function layout() {
  if (!canvas) return;
  scale = Math.max(innerWidth, innerHeight) / 860; dpr = Math.min(devicePixelRatio || 1, 2);
  vw = innerWidth / scale; vh = innerHeight / scale;
  canvas.style.width = `${innerWidth}px`; canvas.style.height = `${innerHeight}px`; canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  $('#view').style.width = `${innerWidth}px`;
}
addEventListener('resize', layout);

// ---- input → one code per tick ----
function inputCode() {
  let dx = 0, dy = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) dx--; if (keys.has('ArrowRight') || keys.has('KeyD')) dx++;
  if (keys.has('ArrowUp') || keys.has('KeyW')) dy--; if (keys.has('ArrowDown') || keys.has('KeyS')) dy++;
  if (stick && !dx && !dy) {   // touch stick: 8 directions from the drag vector
    const ex = stick.x - stick.ox, ey = stick.y - stick.oy;
    if (ex * ex + ey * ey > 14 * 14) { const a = Math.atan2(ey, ex), o = Math.round(a / (Math.PI / 4)); dx = Math.round(Math.cos(o * Math.PI / 4)); dy = Math.round(Math.sin(o * Math.PI / 4)); }
  }
  if (!dx && !dy) { const g = pad(); if (g) { dx = g.dx; dy = g.dy; } }
  return [[8, 1, 2], [7, 0, 3], [6, 5, 4]][dy + 1][dx + 1];
}
// ---- gamepad (standard mapping): left stick / d-pad move · on level-up ←→ (or ↑↓) choose a card, A takes it · Start pauses.
// It only produces the same recorded codes as the keyboard, so the proof does not care which device was used.
let padPrev = {}, padFocus = 0;
function pad() {
  const g = [...(navigator.getGamepads?.() || [])].find((q) => q && q.connected); if (!g) return null;
  const b = (i) => !!g.buttons[i]?.pressed, ax = g.axes[0] || 0, ay = g.axes[1] || 0;
  let dx = b(14) ? -1 : b(15) ? 1 : 0, dy = b(12) ? -1 : b(13) ? 1 : 0;
  if (!dx && !dy && ax * ax + ay * ay > 0.35 * 0.35) { const o = Math.round(Math.atan2(ay, ax) / (Math.PI / 4)); dx = Math.round(Math.cos(o * Math.PI / 4)); dy = Math.round(Math.sin(o * Math.PI / 4)); }
  return { dx, dy, a: b(0), start: b(9) };
}
function padMenu() {   // edge-triggered buttons: called once per frame while a night is on screen
  const g = pad(); if (!g) { padPrev = {}; return; }
  const hit = (k, v) => v && !padPrev[k], step2 = g.dx || g.dy;
  if (hit('start', g.start)) pause(!paused);
  else if (S.offer && !paused) {
    if (hit('mv', step2)) padFocus = (padFocus + (step2 > 0 ? 1 : S.offer.length - 1)) % S.offer.length;
    if (hit('a', g.a)) choose(padFocus);
    document.querySelectorAll('.lvl button').forEach((el, i) => el.classList.toggle('focus', i === padFocus));
  } else if (paused && hit('a', g.a)) pause(false);
  padPrev = { start: g.start, mv: step2, a: g.a };
}
function bindTouch() {
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; e.preventDefault(); stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch { /* old browsers */ } });
  canvas.addEventListener('pointermove', (e) => { if (stick && e.pointerId === stick.id) { stick.x = e.clientX; stick.y = e.clientY; } });
  const up = (e) => { if (stick && e.pointerId === stick.id) stick = null; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
}

// ---- level-up choice (the night waits; the pick is a recorded input code 9..11) ----
function showOffer() {
  const v = $('#view'); if (!v || v.querySelector('.lvl')) return;
  const cards = S.offer.map((o, i) => {
    if (o.kind === 'e') { const E = EVOLVES[o.k]; return `<button data-pick="${i}" class="evo"><i>${E.icon}</i><b>${ename(o.k)}</b><em>★ ${tr('진화')} · ${WEAPONS[o.k].icon} ${wname(o.k)} + ${CHARMS[E.charm].icon} ${cname(E.charm)}</em><span>${en() ? E.aboutEn : E.about}</span><kbd>${i + 1}</kbd></button>`; }
    const D = o.kind === 'w' ? WEAPONS[o.k] : CHARMS[o.k], cur = o.kind === 'w' ? S.weapons[o.k] || 0 : S.charms[o.k] || 0;
    const pw = o.kind === 'c' ? pairOf(o.k) : null;   // the evolution this card works toward (shown only where it is still possible)
    const hint = o.kind === 'w' ? (S.evolved[o.k] ? '' : tr('진화 짝: {a}', { a: `${CHARMS[EVOLVES[o.k].charm].icon} ${cname(EVOLVES[o.k].charm)}` })) : pw && S.weapons[pw] && !S.evolved[pw] ? tr('{w} 진화 재료', { w: `${WEAPONS[pw].icon} ${wname(pw)}` }) : '';
    return `<button data-pick="${i}"><i>${D.icon}</i><b>${en() ? D.en : D.name}</b><em>${cur ? `Lv ${cur} → ${cur + 1}` : tr('새로 얻음')} · ${tr(o.kind === 'w' ? '무기' : '부적')}</em><span>${en() ? D.aboutEn : D.about}</span>${hint ? `<small class="pair">★ ${hint}</small>` : ''}<kbd>${i + 1}</kbd></button>`;
  }).join('');
  padFocus = 0;
  v.insertAdjacentHTML('beforeend', `<div class="lvl"><div><h2>${tr('레벨 업! 하나를 고르세요')}</h2><div class="cards">${cards}</div></div></div>`);
}
function choose(i) { if (S?.offer && S.offer[i]) pick = 9 + i; }

// ---- loop ----
function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; killFx = 0;
  if (!S.result) padMenu();
  if (!paused && !S.result) {
    rect = canvas.getBoundingClientRect();
    if (S.offer) {
      acc = 0;
      if (pick != null) { const c = pick; pick = null; codes.push(c); step(S, c); for (const e of S.events) eventFx(e); $('.lvl')?.remove(); sfx.play('click'); }
      if (S.offer) showOffer();
    } else {
      acc += dt; let n = 0;
      while (acc >= TICK && n++ < 4) {
        acc -= TICK; const c = inputCode(); codes.push(c); step(S, c);
        for (const e of S.events) eventFx(e);
        if (S.result || S.offer) break;
      }
      if (S.offer) showOffer();
    }
    rect = null;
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
function draw(t) {
  const p = S.p; camX = p.x - vw / 2; camY = p.y - vh / 2;
  const k = scale * dpr; ctx.setTransform(k, 0, 0, k, -camX * k, -camY * k);
  ctx.fillStyle = NIGHTS[ni].id === 'n2' ? '#100c0c' : NIGHTS[ni].id === 'n3' ? '#070c14' : '#081009'; ctx.fillRect(camX, camY, vw, vh);
  // garden tiles: grass tufts and night flowers, fixed per tile
  const T = 64, x0 = Math.floor(camX / T), y0 = Math.floor(camY / T);
  for (let ty = y0; ty <= y0 + vh / T + 1; ty++) for (let tx = x0; tx <= x0 + vw / T + 1; tx++) {
    const h = hash(tx, ty), x = tx * T + h * 40, y = ty * T + hash(ty, tx) * 40;
    if (h < 0.5) { ctx.fillStyle = '#ffffff0c'; ctx.fillRect(x, y, 3, 8); ctx.fillRect(x + 5, y + 2, 3, 6); }
    else if (h < 0.58) { const pulse = 0.45 + 0.35 * Math.sin(t * 1.5 + h * 40); ctx.fillStyle = `rgba(${NIGHTS[ni].id === 'n2' ? '255,150,90' : '170,140,255'},${pulse})`; for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 2.6, 0, 7); ctx.fill(); } ctx.fillStyle = '#ffd35acc'; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 7); ctx.fill(); }
  }
  // gems
  for (const g of S.gems) {
    if (g.heal) { ctx.fillStyle = '#ff5a7a'; ctx.font = '16px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('❤', g.x, g.y); continue; }
    const big = g.xp >= 6; ctx.fillStyle = big ? '#ffd35a' : g.xp >= 2 ? '#5affd1' : '#5ab8ff';
    ctx.beginPath(); const r = big ? 6 : 4; ctx.moveTo(g.x, g.y - r); ctx.lineTo(g.x + r * 0.7, g.y); ctx.lineTo(g.x, g.y + r); ctx.lineTo(g.x - r * 0.7, g.y); ctx.closePath(); ctx.fill();
  }
  // aura ring (drawn under foes)
  if (S.weapons.aura) { const R = weaponStats(S, 'aura').r; ctx.fillStyle = S.evolved.aura ? 'rgba(255,220,120,0.13)' : 'rgba(255,200,90,0.08)'; ctx.strokeStyle = `rgba(255,200,90,${0.25 + 0.1 * Math.sin(t * 6)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.fill(); ctx.stroke(); }
  // comet shadows
  for (const b of S.blasts) { ctx.strokeStyle = '#ffb35a'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.stroke(); ctx.setLineDash([]); const k2 = b.t / 0.35; ctx.drawImage(glow('#ff8a3a', 10), b.x - 30 + k2 * 120, b.y - 30 - k2 * 220, 60, 60); }
  // foes
  for (const f of S.foes) {
    const F = FOES[f.kind], R = F.r, wob = Math.sin(t * 8 + f.id) * 2;
    if (f.kind === 'boss') continue;
    ctx.fillStyle = F.color; ctx.beginPath();
    if (f.kind === 'bat') { ctx.moveTo(f.x - R - 4, f.y - 4 + wob); ctx.lineTo(f.x, f.y - 2); ctx.lineTo(f.x + R + 4, f.y - 4 + wob); ctx.lineTo(f.x + 4, f.y + 5); ctx.lineTo(f.x - 4, f.y + 5); }
    else if (f.kind === 'golem') { ctx.roundRect(f.x - R, f.y - R, R * 2, R * 2, 5); }
    else if (f.kind === 'wisp') { ctx.drawImage(glow(F.color, R), f.x - R * 3, f.y - R * 3, R * 6, R * 6); continue; }
    else { ctx.arc(f.x, f.y, R, 0, 7); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(f.x - 4, f.y - 2, 2, 2); ctx.fillRect(f.x + 2, f.y - 2, 2, 2);
    if (f.kind === 'elite') { ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#0008'; ctx.fillRect(f.x - 24, f.y - R - 10, 48, 4); ctx.fillStyle = '#ff5a7a'; ctx.fillRect(f.x - 24, f.y - R - 10, 48 * f.hp / f.max, 4); }
  }
  const B = S.boss;
  if (B && B.hp > 0) {
    const R = FOES.boss.r; ctx.save(); ctx.translate(B.x, B.y);
    ctx.fillStyle = B.angry ? '#5a1020' : '#2a1450'; ctx.strokeStyle = B.angry ? '#ff5a5a' : '#ffd35a'; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + t * 0.6, rr = i % 2 ? R * 0.7 : R + Math.sin(t * 3 + i) * 3; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.arc(-10, -6, 5, 0, 7); ctx.arc(10, -6, 5, 0, 7); ctx.fill(); ctx.restore();
  }
  // keeper's shots
  for (const s of S.shots) {
    if (s.k === 'spark') { const h = s.evo ? 18 : 12; ctx.drawImage(glow(firefly ? '#c8ff5a' : s.evo ? '#fff1b0' : '#ffb35a', 4), s.x - h, s.y - h, h * 2, h * 2); }
    else { ctx.fillStyle = s.evo ? '#ffb35a' : '#7aff9a'; ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.atan2(s.vy, s.vx)); ctx.fillRect(-6, -1.5, 12, 3); ctx.restore(); }
  }
  // moths
  if (S.weapons.moths) { const W = weaponStats(S, 'moths'); for (let i = 0; i < W.n; i++) { const a = S.orbitA + (2 * Math.PI * i) / W.n, x = p.x + Math.cos(a) * W.r, y = p.y + Math.sin(a) * W.r, fl = Math.abs(Math.sin(t * 20 + i)) * 5 + 2; ctx.fillStyle = W.evo ? '#ffe9a8' : '#e8e4ff'; ctx.beginPath(); ctx.ellipse(x - 3, y, fl, 4, 0, 0, 7); ctx.ellipse(x + 3, y, fl, 4, 0, 0, 7); ctx.fill(); } }
  // keeper
  if (moon && (trail.length === 0 || Math.hypot(trail[trail.length - 1].x - p.x, trail[trail.length - 1].y - p.y) > 14)) { trail.push({ x: p.x, y: p.y + 10, t }); if (trail.length > 18) trail.shift(); }
  for (const q of trail) { const a = Math.max(0, 1 - (t - q.t) / 1.6); if (a > 0) { ctx.fillStyle = `rgba(210,225,255,${a * 0.6})`; ctx.beginPath(); ctx.ellipse(q.x, q.y, 3, 1.6, q.x, 0, 7); ctx.fill(); } }
  if (p.inv <= 0 || (S.t >> 1) % 2) {
    ctx.drawImage(glow(moon ? '#bfe0ff' : '#ffd35a', 18), p.x + p.face * 9 - 54, p.y - 6 - 54, 108, 108);
    ctx.fillStyle = '#3a2f5a'; ctx.beginPath(); ctx.moveTo(p.x, p.y - 14); ctx.lineTo(p.x + 9, p.y + 12); ctx.lineTo(p.x - 9, p.y + 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2d7b0'; ctx.beginPath(); ctx.arc(p.x, p.y - 14, 5, 0, 7); ctx.fill();
    ctx.fillStyle = moon ? '#eaf4ff' : '#fff1b0'; ctx.fillRect(p.x + p.face * 9 - 3, p.y - 9, 6, 7);
  }
  // boss seeds last, so they are never hidden
  for (const b of S.bolts) ctx.drawImage(glow('#ff4a8a', 5), b.x - 15, b.y - 15, 30, 30);
  // touch stick
  if (stick) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.strokeStyle = '#fff4'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(stick.ox, stick.oy, 44, 0, 7); ctx.stroke(); const ex = stick.x - stick.ox, ey = stick.y - stick.oy, l = Math.min(44, Math.hypot(ex, ey)) / (Math.hypot(ex, ey) || 1); ctx.fillStyle = '#fff6'; ctx.beginPath(); ctx.arc(stick.ox + ex * l, stick.oy + ey * l, 18, 0, 7); ctx.fill(); }
  hud();
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function hud() {
  const h = $('.hud'); if (!h) return; const B = S.boss && S.boss.hp > 0 ? S.boss : null, N = NIGHTS[ni], sec = S.t / 30;
  const timer = B ? tr('새벽까지 {t}', { t: mmss(BOSS_DAWN - (S.t - S.bossAt) / 30) }) : tr('보스까지 {t}', { t: mmss(N.minutes * 60 - sec) });
  h.innerHTML = `<div class="xp"><i style="width:${(100 * S.xp / S.need).toFixed(1)}%"></i></div>
    <span>Lv ${S.level} · ✦${S.kills}</span><span>${timer}${S.unranked ? ' ⓤ' : ''}</span>
    <div class="hp"><i style="width:${Math.max(0, 100 * S.p.hp / S.p.max).toFixed(1)}%"></i><b>${Math.max(0, Math.ceil(S.p.hp))}/${S.p.max}</b></div>
    <div class="weps">${Object.entries(S.weapons).map(([k, l]) => (S.evolved[k] ? `<span class="e">${EVOLVES[k].icon}★</span>` : `<span${canEvolve(S, k) ? ' class="r"' : ''}>${WEAPONS[k].icon}${l}</span>`)).join('')}${Object.entries(S.charms).map(([k, l]) => `<span class="c">${CHARMS[k].icon}${l}</span>`).join('')}</div>`
    + (B ? `<div class="boss${(S.t - S.bossAt) / 30 >= BOSS_ENRAGE ? ' angry' : ''}"><i style="width:${(100 * B.hp / B.max).toFixed(1)}%"></i><b>${bname(N)}</b></div>` : '');
}

// ---- end ----
function finish() {
  const r = S.result, N = NIGHTS[ni];
  sfx.play(r.won ? 'win' : 'lose');
  if (r.won) { const B = S.boss; fx.bossDefeat(B ? { x: B.x, y: B.y } : { x: S.p.x, y: S.p.y }, { radius: 60, color: '#ffd35a' }); fx.victory({ text: r.grade }); } else fx.vignette({ color: '#400', strength: 0.6, duration: 1200 });
  let rp = 0;
  if (!S.unranked) {
    rp = portal.result({ level: ni + 1, score: r.score, grade: r.grade, mode: N.id, seconds: Math.round((Date.now() - started) / 1000), stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { inputs: encodeInputs(codes) }, clear: r.won });
    const best = store.get(BEST) || {}; if (r.won && (!best[N.id] || r.score > best[N.id].score)) { best[N.id] = { score: r.score, grade: r.grade }; store.set(BEST, best); cloud.push(); }
  }
  const by = Object.entries(r.dmgBy || {}).sort((a, b) => b[1] - a[1]), top = by.length ? by[0][1] : 1;
  const dmgRows = by.map(([k, d]) => `<li><span>${S.evolved[k] ? `${EVOLVES[k].icon} ${ename(k)}` : `${WEAPONS[k].icon} ${wname(k)}`}</span><i><u style="width:${(100 * d / top).toFixed(1)}%"></u></i><b>${d.toLocaleString()}</b></li>`).join('');
  const dawn = !r.won && S.p.hp > 0, seeds = !r.won && !dawn ? shop.count(SEED) : 0;
  canvas = null;
  app.innerHTML = `<section class="title"><h1>${tr(r.won ? '새벽이 밝았습니다!' : dawn ? '보스를 놓쳤습니다 — 새벽' : '등불이 꺼졌습니다')}</h1><p class="big">${r.grade}</p>
    <p>${tr('{s}점 · 처치 {k} · 레벨 {l} · 체력 {h}', { s: r.score.toLocaleString(), k: r.kills, l: r.level, h: r.hp })}${r.evolved ? ` · ${tr('진화 {n}개', { n: r.evolved })}` : ''}</p>
    ${dmgRows ? `<div class="dmg"><h3>${tr('무기별 피해')}</h3><ul>${dmgRows}</ul></div>` : ''}
    <p class="dim">${S.unranked ? tr('연습 판 — 기록 안 함') : portal.embedded ? `${r.won ? tr('BIT PARK에 검증 기록을 보냈습니다. ') : ''}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    <div class="row">${seeds ? `<button data-revive>${tr('되살리기 (남은 {n})', { n: seeds })}<small>${tr('되살린 판은 순위·포인트에 들어가지 않습니다')}</small></button>` : ''}
    <button data-n="${ni}">${tr('다시')}</button>${r.won && ni + 1 < NIGHTS.length ? `<button data-n="${ni + 1}">${tr('다음 밤')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div></section>`;
}
async function revive() {
  const ref = `${S.night}:${S.t}:${codes.length}`;
  if (!(await shop.use(SEED, ref)) || !continueRun(S)) return flash('—');
  fx.clear(); playScreen();
}
function pause(on) {
  paused = on; const v = $('#view'); if (!v) return; v.querySelector('.pause')?.remove();
  if (on) v.insertAdjacentHTML('beforeend', `<div class="pause"><div><h2>${tr('일시정지')}</h2><div class="row"><button data-resume>${tr('계속')}</button><button data-title>${tr('처음으로')}</button></div>${recipes(S)}</div></div>`);
  else last = performance.now();
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1600); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.n) return start(+d.n);
  if (d.pick) return choose(+d.pick);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(en() ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if ('resume' in d) return pause(false);
  if ('revive' in d) return revive();
});
addEventListener('keydown', (e) => {
  if (shop.isOpen) return;
  if (e.code === 'KeyM') flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (!S || S.result) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyP' || e.code === 'Escape') return pause(!paused);
  if (S.offer && /^Digit[123]$/.test(e.code)) return choose(+e.code.slice(5) - 1);
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); stick = null; if (S && !S.result && canvas) pause(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S && !S.result && canvas) pause(true); });
cloud.pull().then((changed) => { if (changed && !S) title(); });
if (new URLSearchParams(location.search).get('debug')) { window.__nb = { S: () => S, codes: () => codes, start, keys, choose }; window.__fx = fx; }
title();
