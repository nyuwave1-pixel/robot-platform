// HARBOR REEL — screen, input and sound. Rules live in logic.js (fixed 1/60 s ticks, one input bit per tick).
import { STAGES, newGame, step, encodeInputs, castDistance, chargePower, depthAt, spotAt, fishName, BITE_WINDOW, TPS, DT } from './logic.js';
import { createPortal } from './portal.js';

const VERSION = '0.1.0', SLUG = 'harbor-reel';
const portal = createPortal(SLUG); portal.captureErrors(VERSION);
const $ = (s) => document.querySelector(s);
document.querySelector('#app').innerHTML = `
  <canvas id="cv"></canvas>
  <div id="hud" hidden>
    <div class="chip" id="h-stage"></div><div class="chip" id="h-time"></div>
    <div class="chip money"><span id="h-money"></span><div class="bar"><i id="h-bar"></i></div></div>
  </div>
  <div id="msg"></div>
  <div id="card" hidden></div>
  <div id="overlay"><div class="panel" id="panel"></div></div>`;
const cv = $('#cv'), ctx = cv.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() { DPR = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * DPR; cv.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
addEventListener('resize', resize); resize();

// ------------------------------------------------------------ progress
const KEY = 'harbor-reel.best';
const best = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const saveBest = () => { try { localStorage.setItem(KEY, JSON.stringify(best)); } catch { /* private mode */ } };
const unlocked = (i) => i === 0 || (best[STAGES[i - 1].id] || 0) >= STAGES[i - 1].goal;

// ------------------------------------------------------------ sound (synthesised, nothing loaded)
let ac = null, muted = false;
function tone(f, d = 0.12, type = 'sine', v = 0.12, slide = 0) {
  if (muted) return; ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const t = ac.currentTime;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
}
function noise(d = 0.25, v = 0.15, freq = 900) {
  if (muted) return; ac = ac || new (window.AudioContext || window.webkitAudioContext)(); const t = ac.currentTime, n = Math.floor(ac.sampleRate * d);
  const b = ac.createBuffer(1, n, ac.sampleRate), ch = b.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = v;
  s.buffer = b; s.connect(f).connect(g).connect(ac.destination); s.start(t);
}
const SFX = { cast: () => noise(0.3, 0.12, 1800), plop: () => { tone(420, 0.1, 'sine', 0.15, -260); noise(0.12, 0.08, 600); }, bite: () => tone(880, 0.09, 'square', 0.07),
  hook: () => tone(300, 0.15, 'sawtooth', 0.08, 300), tick: () => tone(1500, 0.02, 'square', 0.025), snap: () => { tone(1200, 0.05, 'square', 0.1); noise(0.2, 0.12, 3000); },
  coin: () => { tone(988, 0.08, 'square', 0.06); setTimeout(() => tone(1319, 0.16, 'square', 0.06), 70); }, lose: () => tone(330, 0.3, 'triangle', 0.1, -150) };

// ------------------------------------------------------------ input (one button: pointer anywhere, or Space)
let held = false;
cv.addEventListener('pointerdown', (e) => { e.preventDefault(); held = true; });
addEventListener('pointerup', () => { held = false; }); addEventListener('pointercancel', () => { held = false; });
addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); held = true; } if (e.code === 'KeyM') muted = !muted; });
addEventListener('keyup', (e) => { if (e.code === 'Space') held = false; });
addEventListener('blur', () => { held = false; });

// ------------------------------------------------------------ trip flow
let S = null, si = 0, codes = [], running = false, acc = 0, last = 0, msgT = 0;
function say(text, cls = '', sec = 1.4) { const m = $('#msg'); m.textContent = text; m.className = 'show ' + cls; msgT = sec; }

function startStage(i) {
  si = i; S = newGame(STAGES[i].id); codes = []; held = false; acc = 0; last = performance.now(); running = true;
  $('#overlay').hidden = true; $('#hud').hidden = false; $('#card').hidden = true;
  say(STAGES[i].tip, 'tip', 3.5); portal.levelStart(i + 1); hud();
}

function events(prev) {
  if (prev.phase === S.phase && prev.spooked === S.spooked) return;
  if (S.spooked > prev.spooked) say('헛챔질! 물고기가 놀랐어요', 'bad');
  switch (S.phase) {
    case 'fly': SFX.cast(); break;
    case 'wait': if (prev.phase === 'fly') SFX.plop(); else if (prev.phase === 'bite') { say('놓쳤다… 다시 기다려요', 'bad', 1); SFX.lose(); } break;
    case 'bite': SFX.bite(); say('입질! 지금!', 'hot', BITE_WINDOW); break;
    case 'fight': SFX.hook(); say(`걸렸다! ${fishName(S.species)}`, 'hot', 1.2); break;
    case 'landed': SFX.coin(); showCard(S.last); break;
    case 'lost':
      if (S.last.kind === 'snapped') { SFX.snap(); say('줄이 끊어졌다!', 'bad'); }
      else if (S.last.kind === 'escaped') { SFX.lose(); say('바늘이 빠졌다…', 'bad'); }
      else say('여기엔 고기가 없네요', 'bad');
      break;
  }
  hud();
}

function endTrip() {
  running = false; const st = STAGES[si], r = S.result;
  if (r.score > (best[st.id] || 0)) { best[st.id] = r.score; saveBest(); }
  const rp = portal.result({ level: si + 1, score: r.score, grade: r.grade, mode: st.id, seconds: r.seconds, stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { inputs: encodeInputs(codes) }, clear: r.won });
  const list = S.catches.map((c) => `<li><b>${fishName(c.species)}</b> ${c.kg < 1 ? Math.round(c.kg * 1000) + 'g' : c.kg.toFixed(1) + 'kg'} · ${c.cm}cm <span>${c.value} 코인</span></li>`).join('') || '<li>잡은 물고기가 없어요</li>';
  const next = si + 1 < STAGES.length && unlocked(si + 1);
  panel(`<h1>${r.won ? '목표 달성!' : '시간 종료'}</h1>
    <p class="big">${r.score} <small>/ ${st.goal} 코인</small> · 등급 <b class="g${r.grade}">${r.grade}</b></p>
    <p class="sub">잡은 고기 ${r.fish}마리 · 놓친 고기 ${r.lost}마리${rp ? ` · RP ${rp}` : ''}</p>
    <ul class="catch">${list}</ul>
    <div class="row"><button data-go="${si}">다시 하기</button>${next ? `<button class="primary" data-go="${si + 1}">다음: ${STAGES[si + 1].name}</button>` : ''}<button data-menu>스테이지</button></div>`);
}

function menu() {
  running = false; $('#hud').hidden = true; $('#card').hidden = true;
  const rows = STAGES.map((st, i) => { const b = best[st.id] || 0, ok = unlocked(i);
    return `<button class="stage" data-go="${i}" ${ok ? '' : 'disabled'}><b>${i + 1}. ${st.name}</b><span>${ok ? `목표 ${st.goal} 코인 · ${clock(st.hour)} · ${st.limit}초` : '이전 스테이지 목표를 달성하면 열려요'}</span>${b ? `<em>최고 ${b}</em>` : ''}</button>`; }).join('');
  panel(`<h1>HARBOR REEL</h1>
    <p class="sub">항구 끝에서 낚싯대를 던져 정해진 시간 안에 목표 코인을 모으세요.</p>
    <div class="how"><b>버튼 하나로</b> · 누르고 있다가 떼면 던지기 · 찌가 잠기면 바로 누르기 · 누르고 있으면 감기, 장력이 초록 칸을 넘지 않게!</div>
    <div class="stages">${rows}</div>
    <p class="credit">BIT PARK 오리지널 · 어종·입질·줄 장력 로직 Tidewater(Dan Greenheck, MIT) · <a href="THIRD_PARTY.md" target="_blank" rel="noopener">출처</a> · M 소리</p>`);
}
function panel(html) { $('#panel').innerHTML = html; $('#overlay').hidden = false; }
$('#panel').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.menu !== undefined) menu(); else if (b.dataset.go) startStage(Number(b.dataset.go)); });

const clock = (h) => { const hh = Math.floor(h), mm = Math.round((h - hh) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };
function hud() {
  const st = STAGES[si], left = Math.max(0, st.limit - S.t / TPS);
  $('#h-stage').textContent = st.name; $('#h-time').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
  $('#h-time').classList.toggle('low', left < 15);
  $('#h-money').textContent = `${S.money} / ${st.goal} 코인`; $('#h-bar').style.width = Math.min(100, (S.money / st.goal) * 100) + '%';
  $('#h-bar').classList.toggle('done', S.money >= st.goal);
}

// fish colours (ours): body, belly, fin
const PAL = { silverside: ['#b8c4c8', '#eef2f2', '#8aa'], mullet: ['#6f7f86', '#d9dfdf', '#566'], needlefish: ['#3f7f8a', '#cfe6e6', '#2a5a63'], sergeant: ['#e2d46a', '#f4f0d0', '#333'],
  grunt: ['#d6b24a', '#f0e6c0', '#3b6fa8'], yellowtail: ['#4b78b8', '#e8e0c8', '#f2c230'], chromis: ['#2f7fd0', '#8fc0f0', '#1f4f90'], tang: ['#2a52c8', '#4a72e0', '#f0d040'],
  wrasse: ['#d88a6a', '#f2d2c0', '#a45a40'], parrot: ['#3faa78', '#a8e0c0', '#e04a40'], angel: ['#3a8ad0', '#f2d040', '#f2a020'], jack: ['#7a9aa8', '#e2eaea', '#e0c040'],
  barracuda: ['#5f7480', '#dfe6e8', '#3a4a55'], grouper: ['#8a6a50', '#d8c4a8', '#5a4030'], redSnapper: ['#d85a4a', '#f4c0b0', '#c04030'], tuna: ['#2a3a5a', '#c8d0d8', '#e0c040'],
  mahi: ['#3aa86a', '#f0e04a', '#2a7ad0'], tarpon: ['#9aaab8', '#f2f4f6', '#5a6a78'] };
function drawFish(g, x, y, len, id, t = 0) {
  const [body, belly, fin] = PAL[id] || PAL.grunt, h = len * (id === 'needlefish' || id === 'barracuda' ? 0.16 : id === 'angel' || id === 'tang' || id === 'chromis' ? 0.5 : 0.3);
  const w = Math.sin(t * 9) * len * 0.05;
  g.save(); g.translate(x, y);
  g.fillStyle = fin; g.beginPath(); g.moveTo(-len * 0.42, 0); g.lineTo(-len * 0.62, -h * 0.55 + w); g.lineTo(-len * 0.56, 0); g.lineTo(-len * 0.62, h * 0.55 + w); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(-len * 0.1, -h * 0.42); g.quadraticCurveTo(len * 0.05, -h * 0.85, len * 0.18, -h * 0.4); g.fill();
  const gr = g.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, body); gr.addColorStop(1, belly);
  g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, len * 0.46, h / 2, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(len * 0.3, -h * 0.1, Math.max(1.5, len * 0.045), 0, 7); g.fill();
  g.fillStyle = '#111'; g.beginPath(); g.arc(len * 0.31, -h * 0.1, Math.max(1, len * 0.025), 0, 7); g.fill();
  g.restore();
}
function showCard(c) {
  const el = $('#card'); el.innerHTML = `<canvas width="240" height="110"></canvas><b>${fishName(c.species)}</b><span>${c.kg < 1 ? Math.round(c.kg * 1000) + 'g' : c.kg.toFixed(2) + 'kg'} · ${c.cm}cm</span><em>+${c.value} 코인</em>`;
  const g = el.querySelector('canvas').getContext('2d'); drawFish(g, 125, 55, 190, c.species); el.hidden = false; clearTimeout(showCard.t); showCard.t = setTimeout(() => { el.hidden = true; }, 2200);
}

// ------------------------------------------------------------ world drawing
function skyColors(h) {
  // night / dawn / day / dusk keyframes
  const K = [[0, '#0b1230', '#1b2550'], [5.5, '#141c44', '#3a3060'], [6.5, '#ffb070', '#ff8a6a'], [8, '#7ec0ee', '#cfe9ff'], [17, '#7ec0ee', '#cfe9ff'], [18.5, '#ff9a5a', '#ff6a80'], [19.6, '#2a2a5a', '#6a4a7a'], [24, '#0b1230', '#1b2550']];
  for (let i = 1; i < K.length; i++) if (h <= K[i][0]) { const t = (h - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return [mix(K[i - 1][1], K[i][1], t), mix(K[i - 1][2], K[i][2], t)]; }
  return [K[0][1], K[0][2]];
}
function mix(a, b, t) { const p = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); const A = p(a), B = p(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
const night = (h) => h < 5.8 || h > 19.8;

function draw(now) {
  const st = STAGES[si], tt = now / 1000, g = ctx;
  const horizon = H * 0.4, x0 = W * 0.2, xr = W * 0.95, sx = (xr - x0) / st.maxCast;
  const maxD = Math.max(...st.depth.map((p) => p[1])) * 1.1, dy = (H * 0.94 - horizon) / maxD;
  const wave = (x) => Math.sin(x * 0.02 + tt * 1.6) * 3 + Math.sin(x * 0.051 - tt * 2.3) * 1.5;
  // sky
  const [s0, s1] = skyColors(st.hour), sk = g.createLinearGradient(0, 0, 0, horizon); sk.addColorStop(0, s0); sk.addColorStop(1, s1);
  g.fillStyle = sk; g.fillRect(0, 0, W, horizon + 4);
  if (night(st.hour)) { g.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 70; i++) { const x = (i * 137.5) % W, y = (i * 59.3) % (horizon * 0.9); g.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(tt * 0.7 + i)); g.fillRect(x, y, 1.6, 1.6); } g.globalAlpha = 1;
    g.fillStyle = '#f4f0d8'; g.beginPath(); g.arc(W * 0.78, horizon * 0.3, 22, 0, 7); g.fill(); }
  else { const sp = (st.hour - 6) / 13, sxp = W * (0.1 + 0.8 * sp), syp = horizon - Math.sin(Math.PI * sp) * horizon * 0.8; g.fillStyle = st.hour < 8 || st.hour > 17 ? '#ffd08a' : '#fff6c8'; g.beginPath(); g.arc(sxp, syp, 26, 0, 7); g.fill(); }
  // distant island
  g.fillStyle = mix(s1, '#203040', 0.6); g.beginPath(); g.moveTo(W * 0.55, horizon); g.quadraticCurveTo(W * 0.68, horizon - 46, W * 0.82, horizon); g.fill();
  // water
  const deep = night(st.hour) ? '#06142a' : '#0b3a5e', shallow = night(st.hour) ? '#123a52' : '#1f8aa8';
  const wg = g.createLinearGradient(0, horizon, 0, H); wg.addColorStop(0, shallow); wg.addColorStop(1, deep);
  g.fillStyle = wg; g.beginPath(); g.moveTo(0, horizon); for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, horizon + wave(x)); g.lineTo(W, H); g.lineTo(0, H); g.fill();
  // light rays
  g.fillStyle = 'rgba(255,255,255,.035)'; for (let i = 0; i < 5; i++) { const x = W * (0.25 + i * 0.16) + Math.sin(tt * 0.3 + i) * 30; g.beginPath(); g.moveTo(x, horizon); g.lineTo(x + 60, horizon); g.lineTo(x - 40, H); g.lineTo(x - 110, H); g.fill(); }
  // seabed + reef
  const bedY = (d) => horizon + depthAt(st, d) * dy;
  g.fillStyle = night(st.hour) ? '#3a3424' : '#cdb27a'; g.beginPath(); g.moveTo(0, H); g.lineTo(0, bedY(0));
  for (let d = 0; d <= st.maxCast; d += 0.5) g.lineTo(x0 + d * sx, bedY(d)); g.lineTo(W, bedY(st.maxCast)); g.lineTo(W, H); g.fill();
  if (st.reef) { const cols = ['#e0607a', '#f0a040', '#b070d0', '#40c0a0', '#f07050'];
    for (let d = st.reef[0]; d <= st.reef[1]; d += 0.7) { const x = x0 + d * sx, y = bedY(d), r = 7 + ((d * 7.3) % 1) * 10; g.fillStyle = cols[Math.floor(d * 3.1) % cols.length]; g.beginPath(); g.arc(x, y - r * 0.5, r, Math.PI, 0); g.fill(); } }
  // pier
  const deck = horizon - H * 0.05;
  g.fillStyle = '#4a3424'; for (let x = 14; x < x0; x += 48) g.fillRect(x, deck, 9, bedY(0) - deck + 10);
  g.fillStyle = '#7a5a3a'; g.fillRect(0, deck - 8, x0 + 6, 12); g.fillStyle = '#5a4028'; g.fillRect(0, deck + 4, x0 + 6, 4);
  // angler
  const ax = x0 - 26, ay = deck - 8; g.fillStyle = '#26323e'; g.fillRect(ax - 8, ay - 44, 16, 30); g.fillRect(ax - 7, ay - 14, 5, 14); g.fillRect(ax + 2, ay - 14, 5, 14);
  g.fillStyle = '#f0c8a0'; g.beginPath(); g.arc(ax, ay - 52, 8, 0, 7); g.fill(); g.fillStyle = '#e0b040'; g.fillRect(ax - 12, ay - 60, 24, 4); g.fillRect(ax - 7, ay - 66, 14, 7);
  // rod
  let ang = -0.9; const F = S.fight;
  if (S.phase === 'aim' && S.charge > 0) ang = -0.9 - chargePower(S.charge) * 1.3;
  if (S.phase === 'fight' && F) ang = -0.45 + Math.min(1.2, F.tension) * 0.35;
  const hx = ax + 6, hy = ay - 34, rl = 62, tx = hx + Math.cos(ang) * rl, ty = hy + Math.sin(ang) * rl;
  g.strokeStyle = '#2a1a10'; g.lineWidth = 3; g.beginPath(); g.moveTo(hx, hy);
  g.quadraticCurveTo(hx + Math.cos(ang) * rl * 0.6, hy + Math.sin(ang) * rl * 0.6 + (S.phase === 'fight' ? 10 * Math.min(1.2, F.tension) : 0), tx, ty); g.stroke();
  // bobber / line / fish
  if (S.phase === 'aim') {
    if (S.charge > 0) { const p = chargePower(S.charge), d = castDistance(st, p), x = x0 + d * sx;
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.setLineDash([4, 6]); g.beginPath(); g.moveTo(x, horizon - 30); g.lineTo(x, bedY(d)); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#fff'; g.font = '600 13px system-ui'; g.textAlign = 'center'; g.fillText(`${d.toFixed(0)}m · ${zone(st, d)}`, x, horizon - 38);
      // power meter
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(ax - 40, ay - 110, 80, 10); g.fillStyle = '#ffd24a'; g.fillRect(ax - 40, ay - 110, 80 * p, 10); }
  } else {
    let bx = x0 + S.dist * sx, by = horizon + wave(bx);
    if (S.phase === 'fly') { const k = Math.min(1, S.pt / (0.7 * TPS)); bx = tx + (bx - tx) * k; by = ty + (by - ty) * k - Math.sin(Math.PI * k) * 80; }
    if (S.phase === 'fight' && F) { bx = x0 + Math.min(st.maxCast + 6, F.distance) * sx; by = horizon + wave(bx) + 4; }
    if (S.phase === 'bite') by += 7 + Math.sin(tt * 30) * 2;
    const taut = S.phase === 'fight' && F ? Math.min(1, F.tension) : 0;
    g.strokeStyle = taut > 0.85 ? '#ff5a5a' : 'rgba(255,255,255,.75)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(tx, ty);
    g.quadraticCurveTo((tx + bx) / 2, Math.max(ty, by) + 30 * (1 - taut), bx, by); g.stroke();
    if (S.phase === 'fight' && F) {
      drawFish(g, bx + 10, horizon + Math.min(depthAt(st, Math.max(0, F.distance)) * dy * 0.5, 60) + Math.sin(tt * 3) * 6, Math.max(26, Math.min(110, 18 + S.kg * 9)), S.species, tt * (1 + F.surge));
      if (F.surge > 0.4) { g.strokeStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.arc(bx, horizon, 10 + F.surge * 16, Math.PI, 0); g.stroke(); }
    } else if (S.phase !== 'landed') {
      g.fillStyle = '#e8403a'; g.beginPath(); g.arc(bx, by - 2, 5, Math.PI, 0); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by - 2, 5, 0, Math.PI); g.fill();
      if (S.phase === 'bite') { g.strokeStyle = 'rgba(255,255,255,.8)'; for (let r = 0; r < 2; r++) { g.beginPath(); g.ellipse(bx, horizon + 2, 10 + ((tt * 40 + r * 14) % 28), 4, 0, 0, 7); g.stroke(); } }
    }
  }
  if (S.phase === 'fight' && F) gauge(g, F);
}
function zone(st, d) { const h = spotAt(st, d); const k = Object.entries(h).sort((a, b) => b[1] - a[1])[0]; return { shallows: '얕은 곳', reef: '산호초', pier: '부두 기둥', bay: '만', deep: '깊은 바다' }[k[0]] || ''; }
function gauge(g, F) {
  const x = W - 46, y = H * 0.18, h = H * 0.5, v = (t) => y + h - Math.min(1.25, t) / 1.25 * h;
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x - 6, y - 26, 34, h + 50);
  g.fillStyle = '#7a1e1e'; g.fillRect(x, v(1.25), 22, v(1) - v(1.25));
  g.fillStyle = '#2f9a56'; g.fillRect(x, v(F.band[1]), 22, v(F.band[0]) - v(F.band[1]));
  g.fillStyle = '#ffffff22'; g.fillRect(x, v(F.band[0]), 22, y + h - v(F.band[0]));
  g.fillStyle = F.tension > 1 ? '#ff4040' : '#fff'; g.fillRect(x - 4, v(F.tension) - 2, 30, 4);
  g.fillStyle = '#fff'; g.font = '700 11px system-ui'; g.textAlign = 'center'; g.fillText('장력', x + 11, y - 10);
  g.fillStyle = '#ffd24a'; g.fillRect(x, y + h + 8, 22 * F.stamina, 5); g.fillStyle = '#fff'; g.fillText(`${F.distance.toFixed(0)}m`, x + 11, y + h + 26);
}

// ------------------------------------------------------------ loop
function frame(now) {
  requestAnimationFrame(frame);
  if (running) {
    acc += Math.min(0.25, (now - last) / 1000); last = now;
    while (acc >= DT && running) {
      acc -= DT; const prev = { phase: S.phase, spooked: S.spooked }, c = held ? 1 : 0;
      codes.push(c); step(S, c); events(prev);
      if (S.phase === 'fight' && held && S.t % 9 === 0) SFX.tick();
      if (S.t % TPS === 0) hud();
      if (S.result) endTrip();
    }
  } else last = now;
  if (msgT > 0) { msgT -= 1 / 60; if (msgT <= 0) $('#msg').className = ''; }
  if (S) draw(now);
}
S = newGame(STAGES[0].id); menu(); portal.ready(); requestAnimationFrame(frame);
window.__harborReel = { get state() { return S; }, startStage, get codes() { return codes; }, setHeld: (v) => { held = v; } };
