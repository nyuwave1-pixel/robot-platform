// SCRAP ARENA — browser side: menus, input, a fixed 60 ticks/s loop and a Canvas 2D renderer. Rules: ./logic.js (the
// Chickenz wasm sim plus seeded bots). Every human input frame is recorded; a won match sends that record as the proof the
// BIT PARK server replays (./verify.js).
import { STAGES, LEVELS, WINS_NEEDED, createRound, matchStatus, encodeRounds, grade, scoreOf, initSim, Button } from './logic.js';
import { createPortal } from './portal.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';

const SLUG = 'scrap-arena', VERSION = '0.1.0', W = 960, H = 540, STEP = 1000 / 60;
const portal = createPortal(SLUG); portal.captureErrors(VERSION);
const sfx = createSfx(SLUG);
const { tr, getLang, setLang } = createLang(SLUG, {
  '총을 줍고, 2단 점프하고, 머리를 밟아라. 먼저 3라운드를 이기면 클리어.': 'Grab guns, double-jump, stomp heads. First to 3 round wins clears the stage.',
  '이동 A/D·←/→ · 점프 W/↑/Space (2단) · 사격 J/X/클릭 · 일시정지 P · 소리 M': 'Move A/D or ←/→ · Jump W/↑/Space (double) · Fire J/X/click · Pause P · Sound M',
  '스테이지 {n}': 'Stage {n}', '봇 {n}명': '{n} bot(s)', '잠김': 'Locked', '소리 켜짐': 'Sound on', '소리 꺼짐': 'Sound off',
  '라운드 {n}': 'Round {n}', '승리!': 'Round won!', '패배': 'Round lost', '무승부': 'Draw', '서든 데스': 'SUDDEN DEATH',
  '클리어!': 'CLEARED!', '실패': 'DEFEATED', '등급 {g} · 점수 {s} · 진 라운드 {l} · {t}초': 'Grade {g} · Score {s} · Rounds lost {l} · {t}s',
  '다시': 'Retry', '일시정지 — 탭하거나 P': 'PAUSED — tap or press P', '다음 스테이지': 'Next stage', '메뉴': 'Menu', '일시정지': 'PAUSED', '나': 'YOU',
});
const $ = (id) => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');

// ---- sprites (Pixel Adventure 1 by Pixel Frog, CC0) ----
const img = (src) => { const i = new Image(); i.src = src; return i; };
const CHARS = ['ninja-frog', 'mask-dude', 'pink-man', 'virtual-guy'];
const ANIMS = { idle: 11, run: 12, jump: 1, fall: 1, hit: 7, 'double-jump': 6 };
const SPR = Object.fromEntries(CHARS.map((c) => [c, Object.fromEntries(Object.keys(ANIMS).map((a) => [a, img(`assets/sprites/characters/${c}-${a}.png`)]))]));
const TERRAIN = img('assets/sprites/terrain.png');
const BGS = ['blue', 'brown', 'gray', 'green', 'pink', 'purple', 'yellow'].map((b) => img(`assets/sprites/bg-${b}.png`));
const COLORS = ['#5ad1ff', '#ff6b6b', '#ff9f43', '#b98cff'];
// guns are drawn as simple shapes (the original gun sprites have no stated source, so they are not used)
const GUNS = { 0: { len: 10, h: 4, c: '#c8d0d8' }, 1: { len: 14, h: 5, c: '#b07a4a' }, 2: { len: 20, h: 3, c: '#7fd3a0' }, 3: { len: 16, h: 6, c: '#6aa84f' }, 4: { len: 13, h: 4, c: '#8a93a6' } };
const SHOT = { 0: ['#ffe9a8', 2], 1: ['#ffcf7a', 2], 2: ['#a8fff0', 2], 3: ['#ff8a3d', 4], 4: ['#fff3b0', 1.5] };

// ---- input ----
const keys = new Set(), touch = new Set();
let mouseFire = false;
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyM') muteLabel(sfx.toggle());
  if (e.code === 'KeyP' && (G.mode === 'play' || G.mode === 'paused')) setPaused(G.mode === 'play');
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); touch.clear(); mouseFire = false; });
canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) mouseFire = true; });
addEventListener('pointerup', () => { mouseFire = false; });
document.querySelectorAll('#touch button').forEach((b) => {
  const k = b.dataset.k, on = (v) => (e) => { e.preventDefault(); v ? touch.add(k) : touch.delete(k); b.classList.toggle('on', v); };
  b.addEventListener('pointerdown', on(true)); b.addEventListener('pointerup', on(false)); b.addEventListener('pointercancel', on(false)); b.addEventListener('pointerleave', on(false));
});
if (matchMedia('(pointer: coarse)').matches) $('touch').classList.add('on');
const any = (...c) => c.some((k) => keys.has(k));
function readInput() {
  const left = any('KeyA', 'ArrowLeft') || touch.has('L'), right = any('KeyD', 'ArrowRight') || touch.has('R');
  let buttons = 0;
  if (left) buttons |= Button.Left;
  if (right) buttons |= Button.Right;
  if (any('KeyW', 'ArrowUp', 'Space') || touch.has('J')) buttons |= Button.Jump;
  if (any('KeyJ', 'KeyX', 'Enter') || mouseFire || touch.has('F')) buttons |= Button.Shoot;
  return { buttons, aimX: left ? -1 : right ? 1 : 0 }; // same aim rule as the original keyboard input
}

// ---- game flow ----
const G = { mode: 'menu', stage: 1, round: null, rounds: [], frames: [], winners: [], timer: 0, ticks: 0, prev: null, fx: [], hitT: [0, 0, 0, 0], bannerText: '' };
const clearedKey = `${SLUG}.cleared`;
const cleared = () => { try { return +localStorage.getItem(clearedKey) || 0; } catch { return 0; } };
const banner = (t) => { if (G.bannerText !== t) { G.bannerText = t; $('banner').textContent = t; } };

function startStage(stage) {
  initSim();
  G.stage = stage; G.rounds = []; G.winners = []; G.ticks = 0;
  $('menu').hidden = true; $('result').hidden = true;
  portal.levelStart(stage);
  startRound();
}
function startRound() {
  G.round = createRound(G.stage, G.winners.length); G.frames = []; G.prev = G.round.state; G.fx = []; G.hitT = [0, 0, 0, 0];
  G.mode = 'countdown'; G.timer = 150;
}
function endRound() {
  G.rounds.push(G.frames); G.winners.push(G.round.winner); G.ticks += G.round.ticks;
  const w = G.round.winner;
  banner(w === 0 ? tr('승리!') : w < 0 ? tr('무승부') : tr('패배'));
  sfx.play(w === 0 ? 'win' : 'lose');
  G.mode = 'roundEnd'; G.timer = 120;
}
function afterRound() {
  const m = matchStatus(G.stage, G.winners);
  if (!m.over) return startRound();
  banner('');
  const won = m.won, g = grade(m.lostRounds), score = won ? scoreOf(m.lostRounds, G.ticks) : 0, sec = Math.floor(G.ticks / 60);
  if (won && G.stage > cleared()) try { localStorage.setItem(clearedKey, String(G.stage)); } catch { /* private */ }
  portal.result({ level: G.stage, score, grade: won ? g : 'C', mode: `stage-${G.stage}`, seconds: sec, stars: won ? (m.lostRounds === 0 ? 3 : m.lostRounds === 1 ? 2 : 1) : 0, clear: won, proof: won ? { rounds: encodeRounds(G.rounds) } : null });
  $('resTitle').textContent = won ? tr('클리어!') : tr('실패');
  $('resBody').textContent = won ? tr('등급 {g} · 점수 {s} · 진 라운드 {l} · {t}초', { g, s: score, l: m.lostRounds, t: sec }) : `${STAGES[G.stage - 1].name} · ${m.wins.join(' : ')}`;
  $('next').hidden = !won || G.stage >= LEVELS;
  $('result').hidden = false; G.mode = 'result';
}
function tick() {
  if (G.mode === 'countdown') {
    const n = Math.ceil(G.timer / 50);
    banner(G.timer > 0 ? `${tr('라운드 {n}', { n: G.winners.length + 1 })} · ${n}` : '');
    if (G.timer % 50 === 0 && G.timer > 0) sfx.play('click');
    if (--G.timer <= 0) { banner(''); G.mode = 'play'; }
    return;
  }
  if (G.mode === 'roundEnd') { if (--G.timer <= 0) afterRound(); return; }
  if (G.mode !== 'play') return;
  const f = readInput(); G.frames.push(f);
  const before = G.round.state, after = G.round.step(f);
  events(before, after);
  if (G.round.over) endRound();
}
function events(a, b) {
  const known = new Set(a.projectiles.map((p) => p.id));
  for (const p of b.projectiles) if (!known.has(p.id)) { if (p.owner_id === 0 || p.ownerId === 0) sfx.play('move'); }
  b.players.forEach((p, i) => {
    const q = a.players[i]; if (!q) return;
    if (p.health < q.health) { G.hitT[i] = 20; if (i === 0) sfx.play('hurt'); }
    if ((q.stateFlags & 1) && !(p.stateFlags & 1)) { sfx.play('hit'); for (let k = 0; k < 14; k++) G.fx.push({ x: q.x + 12, y: q.y + 16, vx: Math.cos(k) * (2 + k % 3), vy: Math.sin(k) * (2 + k % 3) - 1, t: 40, c: COLORS[i] }); }
    if (i === 0 && p.weapon !== q.weapon && p.weapon >= 0) sfx.play('coin');
  });
}

// ---- drawing ----
function resize() { canvas.width = Math.round(innerWidth * devicePixelRatio); canvas.height = Math.round(innerHeight * devicePixelRatio); }
addEventListener('resize', resize); resize();
function terrainTile(cx, cy) { return [(6 + cx) * 16, cy * 16]; } // Pixel Adventure grass 9-slice at column 6
function draw() {
  const s = Math.min(canvas.width / W, canvas.height / H), ox = (canvas.width - W * s) / 2, oy = (canvas.height - H * s) / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0b0f14'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, ox, oy); ctx.imageSmoothingEnabled = false;
  const R = G.round;
  const bg = BGS[(G.stage * 3 + G.winners.length) % BGS.length];
  if (bg.complete && bg.naturalWidth) { const pat = ctx.createPattern(bg, 'repeat'); ctx.fillStyle = pat; } else ctx.fillStyle = '#21314a';
  ctx.fillRect(0, 0, W, H);
  if (!R) return;
  const st = R.state, t = st.tick;
  for (const p of R.map.platforms) {
    const tw = Math.max(1, Math.round(p.width / 16)), th = Math.max(1, Math.round(p.height / 16));
    for (let ty = 0; ty < th; ty++) for (let tx = 0; tx < tw; tx++) {
      const cx = tw === 1 ? 1 : tx === 0 ? 0 : tx === tw - 1 ? 2 : 1, cy = ty === 0 ? 0 : ty === th - 1 ? 2 : 1, [sx, sy] = terrainTile(cx, cy);
      if (TERRAIN.complete && TERRAIN.naturalWidth) ctx.drawImage(TERRAIN, sx, sy, 16, 16, p.x + tx * 16, p.y + ty * 16, 16, 16);
      else { ctx.fillStyle = '#5b8c3a'; ctx.fillRect(p.x + tx * 16, p.y + ty * 16, 16, 16); }
    }
  }
  // closing walls (sudden death)
  ctx.fillStyle = '#000a'; if (st.arenaLeft > 0) ctx.fillRect(0, 0, st.arenaLeft, H); if (st.arenaRight < W) ctx.fillRect(st.arenaRight, 0, W - st.arenaRight, H);
  for (const w of st.weaponPickups) {
    if (w.respawnTimer > 0) continue;
    const bob = Math.sin((t + w.id * 20) / 12) * 3;
    ctx.fillStyle = '#ffffff22'; ctx.beginPath(); ctx.arc(w.x, w.y - 8 + bob, 13, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(w.x, w.y - 10 + bob); ctx.scale(1.6, 1.6); gun(-GUNS[w.weapon].len / 2, -2, w.weapon, 1); ctx.restore();
  }
  for (const p of st.projectiles) {
    const [c, r] = SHOT[p.weapon] || SHOT[0], sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1;
    ctx.strokeStyle = c; ctx.lineWidth = r * 1.6; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - (p.vx / sp) * 10, p.y - (p.vy / sp) * 10); ctx.stroke();
  }
  st.players.forEach((p, i) => {
    if (!(p.stateFlags & 1)) return;
    if ((p.stateFlags & 2) && (t >> 2) % 2) return; // invincible blink
    const anim = G.hitT[i] > 0 ? 'hit' : !p.grounded ? (p.vy < 0 ? (p.jumpsLeft === 0 ? 'double-jump' : 'jump') : 'fall') : Math.abs(p.vx) > 0.5 ? 'run' : 'idle';
    const sheet = SPR[CHARS[i]][anim], frames = ANIMS[anim], fr = Math.floor(t / 3) % frames;
    ctx.save(); ctx.translate(p.x + 12, p.y); if (p.facing < 0) ctx.scale(-1, 1);
    if (sheet.complete && sheet.naturalWidth) ctx.drawImage(sheet, fr * 32, 0, 32, 32, -16, 0, 32, 32); else { ctx.fillStyle = COLORS[i]; ctx.fillRect(-12, 0, 24, 32); }
    if (p.weapon >= 0) gun(4, 16, p.weapon, 1);
    ctx.restore();
    ctx.fillStyle = '#000a'; ctx.fillRect(p.x - 2, p.y - 9, 28, 5); ctx.fillStyle = COLORS[i]; ctx.fillRect(p.x - 1, p.y - 8, 26 * Math.max(0, p.health) / 100, 3);
    if (i === 0) { ctx.fillStyle = COLORS[0]; ctx.font = 'bold 10px system-ui'; ctx.textAlign = 'center'; ctx.fillText(tr('나'), p.x + 12, p.y - 12); }
  });
  for (const f of G.fx) { ctx.globalAlpha = f.t / 40; ctx.fillStyle = f.c; ctx.fillRect(f.x, f.y, 4, 4); }
  ctx.globalAlpha = 1;
  if (G.mode === 'paused') { ctx.fillStyle = '#0008'; ctx.fillRect(0, 0, W, H); }
}
function gun(x, y, w, dir) { const g = GUNS[w] || GUNS[0]; ctx.fillStyle = '#111'; ctx.fillRect(x - 1, y - 1, g.len + 2, g.h + 2); ctx.fillStyle = g.c; ctx.fillRect(x, y, g.len, g.h); ctx.fillRect(x + 1, y + g.h, 3, 3); }
function hud() {
  if (!G.round || G.mode === 'menu') { $('hud').innerHTML = ''; return; }
  const st = G.round.state, m = matchStatus(G.stage, G.winners), left = Math.max(0, st.cfgMatchDuration - st.tick) / 60;
  const pips = (n, c) => `<span style="color:${c}">${Array.from({ length: WINS_NEEDED }, (_, k) => `<i class="pip${k < n ? ' on' : ''}"></i>`).join('')}</span>`;
  const me = st.players[0], wn = ['PISTOL', 'SHOTGUN', 'SNIPER', 'ROCKET', 'SMG'][me.weapon];
  const html = `<span>${STAGES[G.stage - 1].name}</span><span>${tr('라운드 {n}', { n: G.winners.length + 1 })}</span>` +
    m.wins.map((n, i) => pips(n, COLORS[i])).join('') +
    `<span>${st.tick >= st.cfgSuddenDeath ? tr('서든 데스') : left.toFixed(0) + 's'}</span><span>${wn ? `${wn} ${me.ammo}` : '—'}</span>` + (G.mode === 'paused' ? `<span>${tr('일시정지')}</span>` : '');
  if ($('hud').innerHTML !== html) $('hud').innerHTML = html;
}
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  acc += Math.min(250, now - last); last = now;
  while (acc >= STEP) {
    tick(); acc -= STEP;
    for (const f of G.fx) { f.x += f.vx; f.y += f.vy; f.vy += 0.15; f.t--; }
    G.fx = G.fx.filter((f) => f.t > 0); G.hitT = G.hitT.map((v) => Math.max(0, v - 1));
  }
  draw(); hud();
}
function setPaused(on) { if (on && G.mode === 'play') { G.mode = 'paused'; banner(tr('일시정지 — 탭하거나 P')); keys.clear(); touch.clear(); mouseFire = false; } else if (!on && G.mode === 'paused') { G.mode = 'play'; banner(''); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });
addEventListener('pointerdown', () => setPaused(false)); // phones have no P key: any tap resumes

// ---- menus ----
function muteLabel(m = sfx.muted) { $('muteBtn').textContent = m ? tr('소리 꺼짐') : tr('소리 켜짐'); }
function menu() {
  G.mode = 'menu'; G.round = null; banner(''); $('result').hidden = true; $('menu').hidden = false;
  $('intro').textContent = tr('총을 줍고, 2단 점프하고, 머리를 밟아라. 먼저 3라운드를 이기면 클리어.');
  $('keys').textContent = tr('이동 A/D·←/→ · 점프 W/↑/Space (2단) · 사격 J/X/클릭 · 일시정지 P · 소리 M');
  const done = cleared();
  $('stages').innerHTML = '';
  STAGES.forEach((s, i) => {
    const b = document.createElement('button'); b.disabled = i > done;
    b.textContent = `${tr('스테이지 {n}', { n: i + 1 })} · ${s.name} · ${tr('봇 {n}명', { n: s.bots.length })}${b.disabled ? ' · ' + tr('잠김') : ''}`;
    b.onclick = () => { sfx.play('click'); startStage(i + 1); };
    $('stages').appendChild(b);
  });
  muteLabel();
}
$('langBtn').onclick = () => { setLang(getLang() === 'ko' ? 'en' : 'ko'); menu(); };
$('muteBtn').onclick = () => muteLabel(sfx.toggle());
$('again').textContent = tr('다시'); $('next').textContent = tr('다음 스테이지'); $('toMenu').textContent = tr('메뉴');
$('again').onclick = () => startStage(G.stage);
$('next').onclick = () => startStage(Math.min(LEVELS, G.stage + 1));
$('toMenu').onclick = menu;
const qs = new URLSearchParams(location.search), q = +qs.get('stage');
if (qs.has('qa')) window.__scrap = G; // browser tests read the match state; nothing else changes
menu();
if (q >= 1 && q <= Math.min(LEVELS, cleared() + 1)) startStage(q);
requestAnimationFrame(frame);
portal.ready();
