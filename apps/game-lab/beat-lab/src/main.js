// BEAT LAB — browser side: Web Audio clock + synthesized backing track, four lanes (D F J K), falling notes.
// Rules live in ./logic.js. Audio-to-visual sync uses AudioContext.currentTime (never Date.now), and a calibration
// offset ([ - ] / [ = ], saved) shifts the judgement clock, as in osu! / StepMania. Notes are drawn on a SmoothClock over the
// audio clock (no stutter); [1] [2] [3] pick EASY / NORMAL / HARD; hold notes: keep the key down to the tail; best per level saved.
import { makeChart, Session, LANES, LEVELS, SmoothClock } from './logic.js';
import { encodeEvents } from './verify.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';
const { tr, getLang } = createLang('beat-lab', { '네온 노트': 'Neon notes', '노트가 분홍·보라 네온 색으로 바뀝니다.': 'Notes glow in pink and violet neon.',
  '황금 판정선': 'Golden judge line', '판정선이 금빛으로 빛나고 누를 때 더 밝게 번집니다.': 'The judge line shines gold and flares brighter when you hit.', '[P] PP 상점': '[P] PP shop' });
const portal = createPortal('beat-lab'); portal.ready(); portal.captureErrors('beat-lab');
const cloud = createCloud(portal, 'beat-lab', ['beat-lab.best.EASY', 'beat-lab.best.NORMAL', 'beat-lab.best.HARD', 'beat-lab.offset', 'beat-lab.level']);
cloud.pull();
// PP shop (cosmetics only, never in the proof): [P] on the start / result screen
const COLORS = ['#5ad1ff', '#ffd35a', '#ffd35a', '#5ad1ff'];   // the shop may swap these (neon notes)
const SKIN = { base: ['#5ad1ff', '#ffd35a', '#ffd35a', '#5ad1ff'], neon: ['#ff5ad1', '#b58cff', '#b58cff', '#ff5ad1'] };
let flare = false;
const shop = createShop({ portal, slug: 'beat-lab', lang: getLang, catalog: [
  { id: 'beat-lab-notes-neon', name: tr('네온 노트'), about: tr('노트가 분홍·보라 네온 색으로 바뀝니다.'), price: 200 },
  { id: 'beat-lab-line-flare', name: tr('황금 판정선'), about: tr('판정선이 금빛으로 빛나고 누를 때 더 밝게 번집니다.'), price: 150 },
], onChange: (owned) => { COLORS.splice(0, 4, ...(owned.has('beat-lab-notes-neon') ? SKIN.neon : SKIN.base)); flare = owned.has('beat-lab-line-flare'); } });
const LEVEL_IDS = ['EASY', 'NORMAL', 'HARD'];   // BIT PARK level n = LEVEL_IDS[n - 1] (src/levels.js)

const KEYS = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], LABELS = ['D', 'F', 'J', 'K'];
const SCROLL = 520;   // pixels per second
const canvas = document.getElementById('game'), ctx = canvas.getContext('2d'), hud = document.getElementById('hud');
let actx = null, start = 0, chart = null, session = null, seed = 0, events = [], pressed = new Array(LANES).fill(0);
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let offset = Number(store.get('beat-lab.offset', 0)), level = store.get('beat-lab.level', 'NORMAL'), saved = false;
if (!LEVELS[level]) level = 'NORMAL';
const clock = new SmoothClock(); let lastFrame = performance.now(), drawT = 0;
const best = () => JSON.parse(store.get('beat-lab.best.' + level, 'null'));
// FX (presentation only, on its own overlay canvas): sparks at the judge line, combo milestones, miss dust, clear confetti.
// No hit-stop and no shake in a rhythm game. Hits are queued in laneDown (one push, after judgement) and drawn in draw().
const fx = createFx({ slug: 'beat-lab', toggle: { css: 'right:8px;bottom:8px' } });
if (new URLSearchParams(location.search).has('debug')) window.__fx = fx;
const fxHits = [], fxAt = { x: 0, y: 0 };
let fxMiss = 0, fxCombo = 0;
function playFx(W, H) {
  const laneW = Math.min(110, W / 6), x0 = (W - laneW * LANES) / 2, hitY = H - 120;
  const lanePt = (l) => { fxAt.x = x0 + l * laneW + laneW / 2; fxAt.y = hitY; return fxAt; };
  for (const r of fxHits) {
    if (r.grade === 'PERFECT') { fx.burst(lanePt(r.lane), 'spark', { count: 0.5, color: COLORS[r.lane] }); fx.shockwave(lanePt(r.lane), { radius: 34, ms: 220, width: 2, color: COLORS[r.lane] }); }
    else if (r.grade === 'GREAT') fx.burst(lanePt(r.lane), 'spark', { count: 0.3, color: COLORS[r.lane] });
  }
  fxHits.length = 0;
  if (session.counts.MISS > fxMiss) { const L = session.last; if (L && L.grade === 'MISS') fx.burst(lanePt(L.lane), 'dust', { count: 0.25 }); }
  fxMiss = session.counts.MISS;
  if (session.combo >= 25 && Math.floor(session.combo / 25) > Math.floor(fxCombo / 25)) { fxAt.x = W / 2; fxAt.y = hitY - 210; fx.text(fxAt, `${session.combo} COMBO`, { color: '#ffd35a', size: 1.5, life: 0.9, rise: 40, big: true }); }
  fxCombo = session.combo;
}

function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); }
addEventListener('resize', resize); resize();

const now = () => (actx ? actx.currentTime - start : 0);

/** Backing track: kick on beats, hat on eighths, a bass note per bar — scheduled ahead on the audio clock. */
function scheduleMusic(c) {
  const beat = 60 / c.bpm, bars = Math.round((c.length - c.lead) / (4 * beat));
  const tone = (t, f, dur, type = 'sine', gain = 0.3) => {
    const o = actx.createOscillator(), g = actx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (type === 'sine' && f < 200) o.frequency.exponentialRampToValueAtTime(40, t + dur);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(actx.destination); o.start(t); o.stop(t + dur);
  };
  const roots = [110, 87.3, 98, 82.4];
  for (let i = 0; i < bars * 8; i++) {
    const t = start + c.lead + i * beat / 2;
    if (i % 2 === 0) tone(t, 150, 0.18, 'sine', 0.55);                 // kick
    tone(t, 8000, 0.03, 'square', 0.025);                                 // hat
    if (i % 8 === 0) tone(t, roots[(i / 8) % 4], beat * 3.5, 'triangle', 0.18);   // bass
  }
}

function begin() {
  actx = actx || new AudioContext();
  const L = LEVELS[level];
  seed = Math.floor(Math.random() * 1e6); events = [];
  chart = makeChart({ ...L, bars: 16, seed });
  session = new Session(chart, { difficulty: L.difficulty }); saved = false; clock.time = null;
  fx.clear(); fxHits.length = 0; fxMiss = 0; fxCombo = 0;
  portal.levelStart(LEVEL_IDS.indexOf(level) + 1);
  start = actx.currentTime + 0.3;
  scheduleMusic(chart);
}

addEventListener('keydown', (e) => {
  if (e.repeat || shop.isOpen) return;
  if (e.code === 'KeyP' && (!session || session.done)) { fx.clear(); shop.open(); return; }
  const pick = { Digit1: 'EASY', Digit2: 'NORMAL', Digit3: 'HARD' }[e.code];
  if (pick && (!session || session.done)) { level = pick; store.set('beat-lab.level', level); return; }
  if (e.code === 'Minus' || e.code === 'Equal') { offset += e.code === 'Minus' ? -0.005 : 0.005; store.set('beat-lab.offset', offset); return; }
  if (!session || session.done) { begin(); return; }
  const lane = KEYS.indexOf(e.code); if (lane < 0) return;
  laneDown(lane);
});
addEventListener('keyup', (e) => { const lane = KEYS.indexOf(e.code); if (lane >= 0) laneUp(lane); });
function laneDown(lane) {
  if (!session || session.done) return;
  pressed[lane] = now();
  const ms = songMs(); if (ms == null) return;
  events.push({ lane, ms }); session.update(ms / 1000); const r = session.hit(lane, ms / 1000);
  if (r) fxHits.push(r);   // FX are drawn on the next frame, never here
}
function laneUp(lane) {
  if (!session || session.done) return;
  const ms = songMs(); if (ms == null) return;
  events.push({ lane, ms, up: true }); session.update(ms / 1000); session.release(lane, ms / 1000);
}
/** The song clock in whole ms (the replay proof stores exactly these, so verify.js judges the same times). */
function songMs() { const ms = Math.round((now() - offset) * 1000); return ms >= 0 ? Math.max(ms, events.length ? events.at(-1).ms : 0) : null; }
// Touch / mouse: tap a lane to hit it (hold for long notes); on the start screen tap a difficulty chip, the shop chip, or anywhere to start.
const touches = new Map();   // pointerId → lane
let chips = [];              // start-screen buttons drawn on the canvas: { x, y, w, h, act }
const laneAt = (x) => { const W = innerWidth, laneW = Math.min(110, W / 6), x0 = (W - laneW * LANES) / 2, l = Math.floor((x - x0) / laneW); return l >= 0 && l < LANES ? l : -1; };
addEventListener('pointerdown', (e) => {
  if (shop.isOpen) return;
  if (!session || session.done) {
    const c = chips.find((k) => e.clientX >= k.x && e.clientX <= k.x + k.w && e.clientY >= k.y && e.clientY <= k.y + k.h);
    if (c) return c.act();
    return begin();
  }
  const lane = laneAt(e.clientX); if (lane < 0) return;
  touches.set(e.pointerId, lane); laneDown(lane);
});
const lift = (e) => { const lane = touches.get(e.pointerId); if (lane == null) return; touches.delete(e.pointerId); laneUp(lane); };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);

function draw() {
  requestAnimationFrame(draw);
  const f = performance.now(), dt = Math.min(0.1, (f - lastFrame) / 1000); lastFrame = f;
  drawT = actx ? clock.tick(now(), dt) : 0;
  const W = innerWidth, H = innerHeight, laneW = Math.min(110, W / 6), x0 = (W - laneW * LANES) / 2, hitY = H - 120, t = drawT;
  ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 0, W, H);
  for (let l = 0; l < LANES; l++) {
    ctx.fillStyle = l % 2 ? '#121a22' : '#0f161d'; ctx.fillRect(x0 + l * laneW, 0, laneW, H);
    const glow = Math.max(0, 1 - (t - pressed[l]) * 6);
    ctx.fillStyle = flare ? `rgba(255,211,90,${0.22 + glow * 0.55})` : `rgba(255,255,255,${0.08 + glow * 0.25})`; ctx.fillRect(x0 + l * laneW + 4, hitY - 10, laneW - 8, 20);
    ctx.fillStyle = '#8fa3b5'; ctx.font = '600 16px system-ui'; ctx.textAlign = 'center'; ctx.fillText(LABELS[l], x0 + l * laneW + laneW / 2, hitY + 50);
  }
  if (!session) { ctx.fillStyle = '#e8ecef'; ctx.font = '600 22px system-ui'; ctx.textAlign = 'center'; ctx.fillText('PRESS ANY KEY / CLICK TO START', W / 2, H / 2); ctx.font = '500 16px system-ui'; ctx.fillText(levelLine(), W / 2, H / 2 + 34); drawChips(W, H); hud.textContent = 'BEAT LAB'; return; }
  session.update(now() - offset);   // judge on the real audio clock; draw on the smooth one
  playFx(W, H);
  for (const n of session.notes) {
    const head = hitY - (n.t - (t - offset)) * SCROLL, x = x0 + n.lane * laneW;
    if (n.len && n.tail !== 'OK') {   // hold body: from the head (or the judge line while held) up to the tail
      const top = hitY - (n.t + n.len - (t - offset)) * SCROLL, bottom = n.held ? hitY : head;
      if (bottom > -30 && top < H + 30) { ctx.fillStyle = n.tail === 'BREAK' ? '#3a2424' : n.held ? '#ffffffaa' : COLORS[n.lane] + '88'; ctx.fillRect(x + laneW / 2 - 12, top, 24, Math.max(0, bottom - top)); }
    }
    if (n.result && n.result !== 'MISS') continue;
    if (head < -30 || head > H + 30) continue;
    ctx.fillStyle = n.result === 'MISS' ? '#5a2a2a' : COLORS[n.lane]; ctx.fillRect(x + 8, head - 9, laneW - 16, 18);
  }
  const L = session.last;
  if (L && t - L.at < 0.6) { ctx.fillStyle = { PERFECT: '#7dff9a', GREAT: '#5ad1ff', GOOD: '#ffd35a', MISS: '#ff5a5a', HOLD: '#c8a2ff', BREAK: '#ff5a5a' }[L.grade]; ctx.font = '700 32px system-ui'; ctx.textAlign = 'center'; ctx.fillText(L.grade, W / 2, hitY - 160); }
  const c = session.counts;
  if (session.done && !saved) {
    saved = true; const b = best(), r = { score: Math.round(session.score), acc: +session.accuracy.toFixed(1), rank: session.rank };
    if (!b || r.score > b.score) { store.set('beat-lab.best.' + level, JSON.stringify(r)); session.newBest = true; }
    cloud.push();
    if (r.rank !== 'D') fx.victory({ text: `CLEAR ${r.rank}` }); else { fxAt.x = W / 2; fxAt.y = H * 0.4; fx.text(fxAt, 'CLEAR', { size: 1.8, life: 1.2 }); }
    if (session.newBest) { fxAt.x = W / 2; fxAt.y = H * 0.52; fx.reward(fxAt, 'NEW BEST'); }
    session.rp = portal.result({ level: LEVEL_IDS.indexOf(level) + 1, score: r.score, grade: r.rank, mode: level, seconds: chart.length,
      stars: { S: 3, A: 2, B: 1 }[r.rank] || 0, proof: { seed, events: encodeEvents(events) } });
  }
  hud.textContent = `BEAT LAB   ${level} · ${chart.bpm} BPM\nSCORE ${Math.round(session.score)}   COMBO ${session.combo}   ACC ${session.accuracy.toFixed(1)}%\nPERFECT ${c.PERFECT}  GREAT ${c.GREAT}  GOOD ${c.GOOD}  MISS ${c.MISS}  HOLD ${session.holds.OK}/${session.holds.OK + session.holds.BREAK}\nOFFSET ${(offset * 1000).toFixed(0)} ms  [ - / = ]` + (session.done ? `\n\nRANK ${session.rank} — MAX COMBO ${session.maxCombo}${session.newBest ? ' — NEW BEST!' : ''}${portal.embedded && session.rp ? ` — +${session.rp} RP` : ''}\n${levelLine()}\npress any key` : '');
}
function drawChips(W, H) {
  const list = [...['EASY', 'NORMAL', 'HARD'].map((id) => ({ label: id, on: level === id, act: () => { level = id; store.set('beat-lab.level', level); } })),
    { label: tr('[P] PP 상점').replace('[P] ', ''), act: () => shop.open() }];
  const w = Math.min(120, (W - 40) / 4 - 8), y = H / 2 + 56, x0 = (W - (w + 8) * list.length + 8) / 2;
  chips = list.map((c, i) => ({ x: x0 + i * (w + 8), y, w, h: 34, act: c.act, label: c.label, on: c.on }));
  ctx.font = '600 14px system-ui'; ctx.textAlign = 'center';
  for (const c of chips) { ctx.fillStyle = c.on ? '#5ad1ff' : '#1c2733'; ctx.fillRect(c.x, c.y, c.w, c.h); ctx.fillStyle = c.on ? '#071422' : '#cfd8e3'; ctx.fillText(c.label, c.x + c.w / 2, c.y + 22); }
}
function levelLine() { const b = best(); return `[1] EASY  [2] NORMAL  [3] HARD  —  ${level}` + (b ? `   BEST ${b.score} (${b.rank}, ${b.acc}%)` : ''); }
draw();
