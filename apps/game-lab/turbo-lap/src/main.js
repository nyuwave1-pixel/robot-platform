// TURBO LAP — browser side: top-down Canvas view with a chase camera that turns with your car, three AI rivals, 3-lap race.
// Rules live in ./logic.js and run in fixed 1/60 s ticks (createRace / raceTick), so every race can be replayed exactly:
// the recorded inputs are the proof the portals check with ./verify.js.
// Controls: W/↑ throttle, S/↓ brake/reverse, A D/← → steer, Space/Shift drift (let go = boost), R restart.
import { createRace, raceTick, finishOrder, gradeFor, driftTier, maskOf, locate, TICK, COUNTDOWN_TICKS } from './logic.js';
import { LEVELS } from './levels.js';
import { encodeInputs } from './verify.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';
const { tr, getLang } = createLang('turbo-lap', { '크롬 도색': 'Chrome paint', '내 차가 은빛 크롬과 검은 줄무늬로 바뀝니다.': 'Your car in silver chrome with a black stripe.',
  '불꽃 부스트': 'Flame boost', '내 차의 부스트가 붉은 불꽃 꼬리로 나옵니다.': 'Your boost comes out as a red flame trail.', '   [P] PP 상점': '   [P] PP shop' });

const SCALE = 3.2;   // pixels per metre
const COLORS = ['#ffd35a', '#ff5a5a', '#5ad1ff', '#7dff9a'];
const canvas = document.getElementById('game'), ctx = canvas.getContext('2d'), hud = document.getElementById('hud');
const keys = new Set(), portal = createPortal('turbo-lap');
// PP shop (cosmetics only, never in the input proof): [P] during the countdown or after the flag
let paint = null, flameTrail = false;
const shop = createShop({ portal, slug: 'turbo-lap', lang: getLang, catalog: [
  { id: 'turbo-lap-paint-chrome', name: tr('크롬 도색'), about: tr('내 차가 은빛 크롬과 검은 줄무늬로 바뀝니다.'), price: 200 },
  { id: 'turbo-lap-trail-flame', name: tr('불꽃 부스트'), about: tr('내 차의 부스트가 붉은 불꽃 꼬리로 나옵니다.'), price: 150 },
], onChange: (owned) => { paint = owned.has('turbo-lap-paint-chrome') ? '#dfe6ee' : null; flameTrail = owned.has('turbo-lap-trail-flame'); } });
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let race, masks, skids, acc, result;

function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); }
addEventListener('resize', resize); resize();

// FX (presentation only, own overlay canvas): grass dust, drift-tier and boost sparks, GO / lap / best-lap popups, finish
// confetti. They read the race after each frame's ticks (never feed back into it) and only fire on changes, never per frame.
// toScreen = the chase camera in draw(): world metres → CSS px (one scratch object).
const fxPt = { x: 0, y: 0 };
function toScreen(x, y) {
  const p = race.player, a = -p.heading - Math.PI / 2, dx = (x - p.x) * SCALE, dy = (y - p.y) * SCALE;
  fxPt.x = innerWidth / 2 + dx * Math.cos(a) - dy * Math.sin(a); fxPt.y = innerHeight * 0.68 + dx * Math.sin(a) + dy * Math.cos(a); return fxPt;
}
const fx = createFx({ slug: 'turbo-lap', shakeTarget: canvas, toScreen, toggle: { css: 'right:8px;top:45%' } });
if (new URLSearchParams(location.search).has('debug')) window.__fx = fx;
const fxWas = { go: false, lap: 0, best: null, tier: 0, boost: false, onTrack: true, dustAt: 0 };
const fxRear = { x: 0, y: 0 };
function playFx(now) {
  const p = race.player, W = innerWidth, H = innerHeight;
  const go = race.tick >= COUNTDOWN_TICKS;
  if (go && !fxWas.go) fx.text({ x: W / 2, y: H * 0.4, screen: true }, 'GO!', { color: '#7dff9a', size: 2.2, life: 0.8, rise: 20, big: true });
  fxWas.go = go;
  if (result) return;
  fxRear.x = p.x - Math.cos(p.heading) * 2.2; fxRear.y = p.y - Math.sin(p.heading) * 2.2;
  const tier = p.drifting ? driftTier(p.driftT) : 0;
  if (tier > fxWas.tier) fx.burst(fxRear, 'spark', { count: 0.35 * tier, color: tier === 2 ? '#5ad1ff' : '#ffb347' });
  fxWas.tier = tier;
  const boost = p.boostT > 0;
  if (boost && !fxWas.boost) { fx.burst(fxRear, 'spark', { count: 0.6, color: flameTrail ? '#ff3a1a' : p.boostV > 10 ? '#5ad1ff' : '#ffb347', angle: Math.PI / 2, spread: 0.6 }); fx.shake({ intensity: 0.12 }); }
  fxWas.boost = boost;
  if (go && Math.abs(p.speed) > 12) {
    const onTrack = locate(race.track, p.x, p.y).onTrack;
    if (!onTrack && fxWas.onTrack && now - fxWas.dustAt > 600) { fxWas.dustAt = now; fx.burst(p, 'dust', { count: 0.8 }); fx.shake({ intensity: 0.15 }); }
    fxWas.onTrack = onTrack;
  } else fxWas.onTrack = true;
  if (p.lap > fxWas.lap && !p.finished) {
    const improved = fxWas.best != null && p.bestLap < fxWas.best;
    fx.text({ x: W / 2, y: H * 0.36, screen: true }, `LAP ${p.lap + 1}/${race.laps}`, { color: '#ffffff', size: 1.6, life: 1.1, rise: 25, big: true });
    if (improved) fx.reward({ x: W / 2, y: H * 0.5, screen: true }, `BEST LAP ${p.bestLap.toFixed(2)}s`, { color: '#ffd35a' });
  }
  fxWas.lap = p.lap; fxWas.best = p.bestLap;
}
addEventListener('keydown', (e) => { if (shop.isOpen) return; if (e.code === 'KeyP' && race && (result || race.tick < COUNTDOWN_TICKS)) { keys.clear(); fx.clear(); shop.open(); return; } keys.add(e.code); if (e.code === 'KeyR') reset(); if (e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
// Touch pad (index.html #pad): each button holds a key while pressed, so the race reads it exactly like the keyboard.
if (matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).get('touch')) document.body.classList.add('touch');
for (const b of document.querySelectorAll('#pad [data-k]')) {
  const k = b.dataset.k, on = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ } keys.add(k); b.classList.add('on'); }, off = () => { keys.delete(k); b.classList.remove('on'); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
document.querySelector('#pad [data-act="restart"]').addEventListener('click', () => reset());
document.querySelector('#pad [data-act="shop"]').addEventListener('click', () => { if (race && (result || race.tick < COUNTDOWN_TICKS)) { keys.clear(); fx.clear(); shop.open(); } });

function reset() {
  race = createRace(LEVELS[0]); masks = []; skids = []; acc = 0; result = null;
  fx.clear(); Object.assign(fxWas, { go: false, lap: 0, best: null, tier: 0, boost: false, onTrack: true, dustAt: 0 });
  portal.levelStart(1);
}
portal.ready(); portal.captureErrors('turbo-lap'); reset();
const cloud = createCloud(portal, 'turbo-lap', ['turbo-lap.best']); cloud.pull();

const held = (...c) => c.some((k) => keys.has(k));
function playerMask() {
  return maskOf({ throttle: held('KeyW', 'ArrowUp'), brake: held('KeyS', 'ArrowDown'), left: held('KeyA', 'ArrowLeft'), right: held('KeyD', 'ArrowRight'), drift: held('Space', 'ShiftLeft', 'ShiftRight') });
}

function finish() {
  const pos = finishOrder(race).indexOf(race.player) + 1, grade = gradeFor(pos), time = race.time;
  const best = Number(store.get('turbo-lap.best', 0)) || null, newBest = !best || time < best;
  if (newBest) store.set('turbo-lap.best', time.toFixed(2));
  const rp = portal.result({ level: 1, score: Math.max(0, Math.round(10000 - time * 50)) + (5 - pos) * 1000, grade, mode: 'CIRCUIT', seconds: +time.toFixed(2),
    stars: Math.max(0, 4 - pos), proof: { inputs: encodeInputs(masks) } });
  result = { pos, grade, time, newBest, rp }; cloud.push();
  if (pos <= 3) fx.victory({ text: `P${pos} FINISH` }); else fx.text({ x: innerWidth / 2, y: innerHeight * 0.4, screen: true }, 'FINISH', { size: 1.8, life: 1.2 });
  if (newBest) fx.reward({ x: innerWidth / 2, y: innerHeight * 0.52, screen: true }, 'NEW RECORD');
}

let prev = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(0.25, (now - prev) / 1000); prev = now;
  while (acc >= TICK) {
    acc -= TICK;
    if (result) { raceTick(race, 2); continue; }   // after the flag: coast and brake while the others finish
    const m = race.tick < COUNTDOWN_TICKS ? 0 : playerMask();
    masks.push(m); raceTick(race, m);
    const p = race.player;
    if (p.drifting) for (const side of [-1, 1]) {   // rear-wheel skid marks (last 1500 dabs)
      skids.push(p.x - Math.cos(p.heading) * 1.6 - Math.sin(p.heading) * side, p.y - Math.sin(p.heading) * 1.6 + Math.cos(p.heading) * side);
      if (skids.length > 3000) skids.splice(0, 2);
    }
    if (p.finished) finish();
  }
  draw(); playFx(now);
}
requestAnimationFrame(frame);

function draw() {
  const W = innerWidth, H = innerHeight, { track, cars, player } = race;
  ctx.fillStyle = '#25482c'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H * 0.68); ctx.rotate(-player.heading - Math.PI / 2); ctx.scale(SCALE, SCALE); ctx.translate(-player.x, -player.y);
  const path = () => { ctx.beginPath(); track.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
  ctx.lineJoin = 'round';
  path(); ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = track.width + 2; ctx.stroke();                 // kerbs
  path(); ctx.strokeStyle = '#3a3d42'; ctx.lineWidth = track.width; ctx.stroke();                     // asphalt
  path(); ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 0.4; ctx.stroke(); ctx.setLineDash([]);
  const a = track.pts[0], b = track.pts[1], h = Math.atan2(b.y - a.y, b.x - a.x);                     // start line
  ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(h); ctx.fillStyle = '#fff'; ctx.fillRect(-0.6, -track.width / 2, 1.2, track.width); ctx.restore();
  ctx.fillStyle = 'rgba(15,15,18,.55)'; for (let i = 0; i < skids.length; i += 2) ctx.fillRect(skids[i] - 0.25, skids[i + 1] - 0.25, 0.5, 0.5);
  cars.forEach((c, i) => {
    ctx.save(); ctx.translate(c.x, c.y);
    if (c.drifting && driftTier(c.driftT)) { ctx.globalAlpha = 0.25; ctx.fillStyle = driftTier(c.driftT) === 2 ? '#5ad1ff' : '#ffb347'; ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.rotate(c.heading);
    if (c.boostT > 0) { const mine = c === player && flameTrail; ctx.fillStyle = mine ? (Math.random() < 0.5 ? '#ff3a1a' : '#ffb21a') : c.boostV > 10 ? '#5ad1ff' : '#ffb347'; ctx.fillRect(-3.6 - Math.random() * (mine ? 2.4 : 1), mine ? -0.8 : -0.5, mine ? 2.2 : 1.4, mine ? 1.6 : 1); }
    ctx.fillStyle = c === player && paint ? paint : COLORS[i]; ctx.fillRect(-2.2, -1.1, 4.4, 2.2); if (c === player && paint) { ctx.fillStyle = '#1a1d22'; ctx.fillRect(-2.2, -0.25, 4.4, 0.5); } ctx.fillStyle = '#111'; ctx.fillRect(0.6, -0.9, 1.1, 1.8);
    ctx.restore();
  });
  ctx.restore();
  const order = finishOrder(race), pos = order.indexOf(player) + 1, fmt = (t) => (t == null ? '—' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`);
  const count = race.tick < COUNTDOWN_TICKS ? Math.ceil((COUNTDOWN_TICKS - race.tick) * TICK) : 0, best = Number(store.get('turbo-lap.best', 0)) || null;
  hud.textContent = `TURBO LAP\nLAP ${Math.min(race.laps, player.lap + 1)}/${race.laps}   POS ${pos}/${cars.length}   ${Math.round(Math.abs(player.speed) * 3.6)} km/h\n` +
    `TIME ${fmt(race.time)}   LAP BEST ${fmt(player.bestLap)}   RECORD ${fmt(best)}\n${player.boostT > 0 ? 'BOOST!' : player.drifting ? 'DRIFT ' + '▮'.repeat(driftTier(player.driftT) + 1) : '[SPACE] drift → boost'}${race.tick < COUNTDOWN_TICKS || result ? tr('   [P] PP 상점') : ''}\n` +
    (count ? `\n${count}` : result ? `\nFINISHED — P${result.pos} · GRADE ${result.grade} · ${fmt(result.time)}${result.newBest ? ' · NEW RECORD!' : ''}${portal.embedded && result.rp ? ` · +${result.rp} RP` : ''}   [R] race again` : '') +
    `\n\n${order.map((c, i) => `${i + 1}. ${c.name}`).join('\n')}`;
}
