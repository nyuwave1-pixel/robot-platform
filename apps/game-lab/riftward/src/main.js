// RIFTWARD — browser side: canvas board + DOM side panel over the rules in ./logic.js. Between waves the player taps an
// empty square to build, a tower to upgrade or sell; ▶ starts the wave, which plays out tick by tick on screen. The command
// list is the BIT PARK proof (verify.js); the grade earns airobotphysical RP (portal.js). Works with mouse or touch.
import { newGame, apply, canDo, tick, decode, posAt, stats, upgradeCost, sellValue, towerAt, canBuildAt, TOWERS, TOWER_IDS, FOES, LEVELS, COLS, ROWS, MAX_LEVEL, TICK, AIMS, AIM_IDS, aimOf, wavePreview } from './logic.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { createLang } from './lang.js';
import { createFx } from './fx.js';

const { tr, getLang, setLang } = createLang('riftward', {
  '균열에서 나온 괴물이 길을 따라 옵니다. 웨이브 사이에 탑을 짓고 강화해서 막으세요. 확률 없음 — 같은 배치면 언제나 같은 결과.': 'Creatures from the rift walk the road. Build and upgrade towers between waves to stop them. No dice — the same build always plays out the same.',
  '목숨 {l} · 시작 골드 {g} · 웨이브 {w}': 'lives {l} · start gold {g} · {w} waves', '최고 {g} ({s}점)': 'best {g} ({s} pts)', '기록 없음': 'not cleared yet', '🛒 PP 상점': '🛒 PP shop',
  '빈 칸을 눌러 탑을 짓고, 탑을 눌러 강화·판매하세요. ▶ 로 웨이브 시작 · 2× 빠르게': 'Tap an empty square to build, a tower to upgrade or sell. ▶ starts the wave · 2× speeds it up',
  '등급: 목숨을 모두 지키면 S · 75% A · 40% B · 그 아래 C': 'Grades: no lives lost S · 75% A · 40% B · below C',
  '웨이브 {w}/{n}': 'Wave {w}/{n}', '▶ 웨이브 {w} 시작': '▶ Start wave {w}', '진행 중…': 'Wave in progress…', '빈 칸을 눌러 탑을 지으세요': 'Tap an empty square to build',
  '이 칸에 짓기': 'Build here', '강화 (Lv {l}) {c}G': 'Upgrade (Lv {l}) {c}G', '최대 강화': 'Max level', '판매 +{g}G': 'Sell +{g}G', '피해 {d} · 사거리 {r} · 간격 {t}s': 'damage {d} · range {r} · every {t}s',
  ' · 둔화 {s}%': ' · slows {s}%', ' · 범위 피해': ' · splash', '골드가 부족합니다': 'Not enough gold', '길에는 지을 수 없습니다': 'Cannot build on the road', '처음으로': 'Levels',
  '방어 성공!': 'Defended!', '균열이 무너뜨렸습니다': 'The rift broke through', '{s}점 · 목숨 {l} · 처치 {k} · 놓침 {x}': '{s} pts · {l} lives · {k} kills · {x} leaks',
  'BIT PARK에 검증 기록을 보냈습니다. ': 'Sent to BIT PARK for verification. ', '등급 RP {rp}': 'grade RP {rp}', '포털에서 플레이하면 기록과 포인트가 쌓입니다': 'Play on a portal to keep records and earn points',
  '다시': 'Retry', '다음 맵': 'Next map', '소리 끔 (M)': 'Sound off (M)', '소리 켬 (M)': 'Sound on (M)',
  '웨이브 {w} 클리어': 'Wave {w} clear',
  '다음 웨이브 {w}': 'Next wave {w}', '적 {n}마리 · 체력 합 {h} · 약 {t}초': '{n} foes · {h} total HP · about {t}s', '모두 잡으면 +{b}G · 클리어 +{c}G · 다 놓치면 ❤️ −{l}': 'kill all +{b}G · clear +{c}G · all leak ❤️ −{l}',
  '🛡 방어 {a}: 한 방이 센 탑(대포·강화)이 유리': '🛡 Armor {a}: big single hits (cannon, upgrades) work best', '🪲 떼: 범위 피해가 유리': '🪲 Swarm: splash damage helps', '⚡ 빠른 적: 서리탑으로 늦추세요': '⚡ Fast foes: slow them with frost',
  '👹 보스: "강한 적" 조준으로 집중 사격': '👹 Boss: focus it with the "Strong" priority', '조준 우선순위 (T)': 'Target priority (T)', '조준: {m}': 'Aim: {m}',
  '체력 {h} · 속도 {s}': 'HP {h} · speed {s}', ' · 방어 {a}': ' · armor {a}', '일시정지 (P)': 'Pause (P)', '계속 (P)': 'Resume (P)', '일시정지': 'Paused',
  '방향키로 칸 이동 · 1·2·3 짓기 · U 강화 · X 판매 · T 조준 · Space 웨이브 · F 2× · P 일시정지': 'Arrows move the cursor · 1·2·3 build · U upgrade · X sell · T aim · Space wave · F 2× · P pause',
  '황금 탑': 'Golden towers', '모든 탑이 금빛 테두리로 빛납니다.': 'Every tower gets a golden glow.', '별빛 전장': 'Starlit board', '전장이 밤하늘 테마로 바뀝니다.': 'The board turns to a starry night theme.',
});
const tname = (k) => (getLang() === 'en' ? TOWERS[k].en : TOWERS[k].name);
const aname = (m) => (getLang() === 'en' ? AIMS[m].en : AIMS[m].name);
const fname = (k) => (getLang() === 'en' ? FOES[k].en : FOES[k].name);
const lname = (L) => (getLang() === 'en' ? L.en : L.name);
const sfx = createSfx('riftward');
const SLUG = 'riftward', BEST = 'riftward.best';
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors('riftward');
const cloud = createCloud(portal, SLUG, ['riftward.best']);
cloud.pull().then((changed) => { if (changed && !S) title(); });
let gilded = false, starlit = false;
const shop = createShop({ portal, slug: SLUG, lang: getLang, catalog: [
  { id: 'riftward-towers-gilded', name: tr('황금 탑'), about: tr('모든 탑이 금빛 테두리로 빛납니다.'), price: 200 },
  { id: 'riftward-board-starlit', name: tr('별빛 전장'), about: tr('전장이 밤하늘 테마로 바뀝니다.'), price: 150 },
], onChange: (o) => { gilded = o.has('riftward-towers-gilded'); starlit = o.has('riftward-board-starlit'); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let S = null, li = 0, sel = null, speed = 1, started = 0, canvas = null, ctx = null, shots = [], acc = 0, last = 0, paused = false, hoverKind = null;
// Presentation-only FX overlay (shared engine, ./fx.js). Board coordinates are in cells; the board's screen rect is read
// once per frame (fxRect) so the many shot impacts of a wave don't each force a layout read. Nothing here feeds the rules.
let fxRect = null;
const fx = createFx({ slug: SLUG, shakeTarget: null, toggle: { css: 'right:8px;bottom:8px' },
  toScreen: (x, y) => { if (!canvas) return null; const r = fxRect || canvas.getBoundingClientRect(), c = +canvas.dataset.cell; return { x: r.left + x * c, y: r.top + y * c }; } });
const FOE_COLOR = { runner: '#7ad15a', swarm: '#5a4a3a', brute: '#9a9a9a', armor: '#4f9a6a', boss: '#c03a4a' };
function shotFx(e) {   // one impact per tower shot: arrows a few sparks, frost a puff of ice, cannons a small blast sized to their splash
  const p = { x: e.at[0], y: e.at[1] };
  if (e.kind === 'cannon') { fx.burst(p, 'explosion', { count: 0.3, speed: 0.45 }); fx.burst(p, 'smoke', { count: 0.25 }); fx.shockwave(p, { radius: 1.1 * (+canvas.dataset.cell), ms: 260, width: 2, color: '#ffb347' }); }
  else if (e.kind === 'frost') fx.burst(p, 'ice', { count: 0.3, speed: 0.6 });
  else fx.burst(p, 'spark', { count: 0.15, speed: 0.6 });
}
function deathFx(f) {   // foes that died this tick (not leaked): small burst for the small ones, a full death for heavies, bossDefeat for the boss
  const q = posAt(S.P, f.d), p = { x: q.x, y: q.y };
  if (f.kind === 'boss') fx.bossDefeat(p, { radius: 0.8 * (+canvas.dataset.cell), color: '#ffd35a' });
  else if (f.kind === 'brute' || f.kind === 'armor') fx.death(p, { type: 'enemy', color: FOE_COLOR[f.kind] });
  else { fx.burst(p, 'explosion', { count: 0.18, speed: 0.4 }); fx.burst(p, 'dust', { count: 0.5, color: FOE_COLOR[f.kind] }); }
}
function leakFx(f) {   // a foe reached the castle: a red edge and a small shake (bigger for the boss)
  const end = S.P.pts.at(-1), big = f && f.kind === 'boss';
  fx.vignette({ color: '#b00', strength: big ? 0.6 : 0.3, duration: big ? 900 : 450 });
  fx.shake({ intensity: big ? 0.5 : 0.2 });
  fx.burst({ x: end.x, y: end.y }, 'dust', { count: 0.6, color: '#ff6a5a' });
}

function title() {
  fx.clear(); S = null; const best = store.get(BEST) || {};
  app.innerHTML = `<section class="title"><h1>RIFTWARD</h1><p class="sub">${tr('균열에서 나온 괴물이 길을 따라 옵니다. 웨이브 사이에 탑을 짓고 강화해서 막으세요. 확률 없음 — 같은 배치면 언제나 같은 결과.')}</p>
    <div class="levels">${LEVELS.map((L, i) => `<button data-l="${i}"><b>${i + 1}. ${lname(L)}</b><span>${tr('목숨 {l} · 시작 골드 {g} · 웨이브 {w}', { l: L.lives, g: L.gold, w: L.waves.length })}<br>${best[L.id] ? tr('최고 {g} ({s}점)', { g: best[L.id].grade, s: best[L.id].score }) : tr('기록 없음')}</span></button>`).join('')}</div>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${getLang() === 'en' ? '한국어' : 'English'}</button></div>
    <p class="dim">${TOWER_IDS.map((k) => `${TOWERS[k].icon} ${tname(k)} ${TOWERS[k].cost}G`).join(' · ')}<br>${tr('빈 칸을 눌러 탑을 짓고, 탑을 눌러 강화·판매하세요. ▶ 로 웨이브 시작 · 2× 빠르게')}<br>${tr('등급: 목숨을 모두 지키면 S · 75% A · 40% B · 그 아래 C')} · M ♪<br>${tr('방향키로 칸 이동 · 1·2·3 짓기 · U 강화 · X 판매 · T 조준 · Space 웨이브 · F 2× · P 일시정지')}</p></section>`;
}
function start(i) {
  fx.clear(); li = i; S = newGame(LEVELS[i].id); sel = null; speed = 1; paused = false; hoverKind = null; shots = []; started = Date.now(); portal.levelStart(i + 1);
  app.innerHTML = `<header class="bar"></header><main class="field"><canvas id="board"></canvas><aside id="side"></aside></main><div id="flash"></div>`;
  canvas = $('#board'); ctx = canvas.getContext('2d'); fx.setShakeTarget(canvas); layout(); side(); last = performance.now(); requestAnimationFrame(loop);
}
function layout() { if (!canvas) return; const w = Math.min(innerWidth - 24, 760), cell = Math.floor(w / COLS); canvas.width = cell * COLS * devicePixelRatio; canvas.height = cell * ROWS * devicePixelRatio; canvas.style.width = `${cell * COLS}px`; canvas.style.height = `${cell * ROWS}px`; canvas.dataset.cell = cell; }
addEventListener('resize', layout);

function cmd(c) {
  const why = canDo(S, c); if (why) { sfx.play('deny'); return flash(tr({ gold: '골드가 부족합니다', place: '길에는 지을 수 없습니다', max: '최대 강화' }[why] || why)); }
  apply(S, c); sfx.play({ build: 'plant', up: 'heal', sell: 'coin', wave: 'click', aim: 'click' }[c.a]); side();
}
/** Next-wave card for the build phase: who comes (in spawn order), how much, and one line of advice per threat. */
function previewHtml() {
  const w = wavePreview(S); if (!w) return '';
  const tips = [];
  if (w.boss) tips.push(tr('👹 보스: "강한 적" 조준으로 집중 사격'));
  if (w.armor) tips.push(tr('🛡 방어 {a}: 한 방이 센 탑(대포·강화)이 유리', { a: w.armor }));
  if (w.groups.some((g) => g.kind === 'swarm')) tips.push(tr('🪲 떼: 범위 피해가 유리'));
  else if (w.fastest >= 1.6) tips.push(tr('⚡ 빠른 적: 서리탑으로 늦추세요'));
  return `<div class="next"><b>${tr('다음 웨이브 {w}', { w: w.index + 1 })}</b>
    <ul>${w.groups.map((g) => `<li><span class="ico">${FOES[g.kind].icon}</span><span><b>${fname(g.kind)} ×${g.count}</b><small>${tr('체력 {h} · 속도 {s}', { h: g.hp, s: g.speed })}${g.armor ? tr(' · 방어 {a}', { a: g.armor }) : ''}</small></span></li>`).join('')}</ul>
    <small>${tr('적 {n}마리 · 체력 합 {h} · 약 {t}초', { n: w.count, h: w.hp, t: Math.round(w.seconds) })}<br>${tr('모두 잡으면 +{b}G · 클리어 +{c}G · 다 놓치면 ❤️ −{l}', { b: w.bounty, c: w.clearBonus, l: w.leak })}</small>
    ${tips.map((t) => `<small class="tip">${t}</small>`).join('')}</div>`;
}
function side() {
  const L = LEVELS[li], el = $('#side'); if (!el) return;
  $('.bar').innerHTML = `<b>${li + 1}. ${lname(L)}</b><span>❤️ ${S.lives}</span><span>💰 ${S.gold}G</span><span>${tr('웨이브 {w}/{n}', { w: Math.min(S.wave + (S.phase === 'wave' ? 1 : 0), L.waves.length), n: L.waves.length })}</span>`;
  let html = '';
  if (S.phase === 'wave') html = `<p>${tr(paused ? '일시정지' : '진행 중…')}</p><div class="pair"><button data-speed>${speed === 1 ? '2×' : '1×'}</button><button data-pause>${tr(paused ? '계속 (P)' : '일시정지 (P)')}</button></div>`;
  else {
    const t = sel && towerAt(S, sel.x, sel.y);
    if (t) {
      const st = stats(t), T = TOWERS[t.kind];
      html = `<p><b>${T.icon} ${tname(t.kind)} Lv ${t.level}</b><br><small>${tr('피해 {d} · 사거리 {r} · 간격 {t}s', { d: st.dmg, r: st.range.toFixed(1), t: st.rate })}${st.slow ? tr(' · 둔화 {s}%', { s: st.slow * 100 }) : ''}${st.splash ? tr(' · 범위 피해') : ''}</small></p>
        ${t.level < MAX_LEVEL ? `<button data-up>${tr('강화 (Lv {l}) {c}G', { l: t.level + 1, c: upgradeCost(t) })}</button>` : `<p class="dim">${tr('최대 강화')}</p>`}<button data-sell>${tr('판매 +{g}G', { g: sellValue(t) })}</button>
        <p class="dim">${tr('조준 우선순위 (T)')}</p><div class="aims">${AIM_IDS.map((m) => `<button data-aim="${m}" class="${aimOf(t) === m ? 'on' : ''}" aria-pressed="${aimOf(t) === m}">${aname(m)}</button>`).join('')}</div>`;
    } else if (sel && canBuildAt(S, sel.x, sel.y)) {
      html = `<p>${tr('이 칸에 짓기')}</p>${TOWER_IDS.map((k) => { const st = stats({ kind: k, level: 1 }); return `<button data-build="${k}" ${S.gold < TOWERS[k].cost ? 'disabled' : ''}>${TOWERS[k].icon} ${tname(k)} ${TOWERS[k].cost}G<small>${tr('피해 {d} · 사거리 {r} · 간격 {t}s', { d: st.dmg, r: st.range.toFixed(1), t: st.rate })}</small></button>`; }).join('')}`;
    } else html = `<p class="dim">${tr('빈 칸을 눌러 탑을 지으세요')}</p>`;
    html += previewHtml() + `<button class="go" data-wave>${tr('▶ 웨이브 {w} 시작', { w: S.wave + 1 })}</button>`;
  }
  el.innerHTML = html + `<button data-title class="dim">${tr('처음으로')}</button>`;
}

function loop(now) {
  if (!S || !canvas || !document.body.contains(canvas)) return;
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.phase === 'wave' && !paused) {
    acc += dt * speed; let n = 0; fxRect = canvas.getBoundingClientRect();
    while (acc >= TICK && S.phase === 'wave' && n++ < 20) {
      acc -= TICK; const before = S.events.length, prev = S.foes; tick(S);
      for (const e of S.events.slice(before)) { if (e.shot) { shots.push({ ...e, life: 0.18 }); shotFx(e); if (Math.random() < 0.25) sfx.play(e.kind === 'cannon' ? 'hit' : 'click'); } if (e.leak) { sfx.play('hurt'); leakFx(prev.find((f) => f.id === e.leak)); } }
      for (const f of prev) if (f.hp <= 0 && !f.leaked) deathFx(f);   // read-only look at the foes the tick removed
    }
    fxRect = null;
    if (S.phase !== 'wave') { acc = 0; paused = false; side(); if (S.result) return finish(); sfx.play('coin'); fx.text({ x: COLS / 2, y: ROWS / 2 }, tr('웨이브 {w} 클리어', { w: S.wave }), { color: '#ffd35a', size: 1.5, life: 1.2, rise: 30, big: true }); fx.burst({ x: COLS / 2, y: ROWS / 2 }, 'confetti', { count: 0.35 }); }
    else if (n) side();
  }
  shots = shots.filter((s) => (s.life -= dt) > 0);
  draw();
}
function draw() {
  const c = +canvas.dataset.cell, dpr = devicePixelRatio; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const road = S.P.cells.has(`${x},${y}`);
    ctx.fillStyle = road ? (starlit ? '#2b2850' : '#7a6448') : starlit ? ((x + y) % 2 ? '#141a33' : '#171e3a') : (x + y) % 2 ? '#3d5a34' : '#41603a';
    ctx.fillRect(x * c, y * c, c, c);
    if (sel && sel.x === x && sel.y === y) { ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 2; ctx.strokeRect(x * c + 1, y * c + 1, c - 2, c - 2); }
  }
  if (starlit) { ctx.fillStyle = '#ffffffaa'; for (let i = 0; i < 40; i++) ctx.fillRect(((i * 97) % (COLS * c)), ((i * 53) % (ROWS * c)), 1.5, 1.5); }
  const end = S.P.pts.at(-1); ctx.font = `${c * 0.7}px serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🏰', end.x * c, end.y * c);
  ctx.fillText('🌀', S.P.pts[0].x * c, S.P.pts[0].y * c);
  const t = sel && towerAt(S, sel.x, sel.y);
  if (t) { ctx.strokeStyle = '#ffffff55'; ctx.beginPath(); ctx.arc((t.x + 0.5) * c, (t.y + 0.5) * c, stats(t).range * c, 0, 7); ctx.stroke(); }
  else if (sel && S.phase === 'build' && hoverKind && canBuildAt(S, sel.x, sel.y)) {   // range of the tower you are about to place
    ctx.fillStyle = '#ffd35a18'; ctx.strokeStyle = '#ffd35a99'; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc((sel.x + 0.5) * c, (sel.y + 0.5) * c, TOWERS[hoverKind].range * c, 0, 7); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = 0.6; ctx.font = `${c * 0.5}px serif`; ctx.fillText(TOWERS[hoverKind].icon, (sel.x + 0.5) * c, (sel.y + 0.5) * c); ctx.globalAlpha = 1;
  }
  for (const tw of S.towers) {
    const x = (tw.x + 0.5) * c, y = (tw.y + 0.5) * c;
    ctx.fillStyle = gilded ? '#5a4410' : '#22303c'; ctx.beginPath(); ctx.arc(x, y, c * 0.42, 0, 7); ctx.fill();
    if (gilded) { ctx.strokeStyle = '#ffd35a'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.font = `${c * 0.5}px serif`; ctx.fillText(TOWERS[tw.kind].icon, x, y);
    ctx.fillStyle = '#ffd35a'; for (let i = 0; i < tw.level; i++) ctx.fillRect(x - c * 0.3 + i * c * 0.22, y + c * 0.3, c * 0.16, c * 0.08);
    if (aimOf(tw) !== 'first') { ctx.font = `bold ${Math.max(9, c * 0.2)}px system-ui, sans-serif`; ctx.fillStyle = '#9fe3ff'; ctx.fillText(aname(aimOf(tw))[0], x + c * 0.32, y - c * 0.3); }
  }
  for (const s of shots) { ctx.strokeStyle = s.kind === 'frost' ? '#9fe3ff' : s.kind === 'cannon' ? '#ffb347' : '#fff'; ctx.lineWidth = s.kind === 'cannon' ? 3 : 1.5; ctx.beginPath(); ctx.moveTo((s.shot[0] + 0.5) * c, (s.shot[1] + 0.5) * c); ctx.lineTo(s.at[0] * c, s.at[1] * c); ctx.stroke(); }
  for (const f of S.foes) {
    const p = posAt(S.P, f.d), F = FOES[f.kind], x = p.x * c, y = p.y * c, r = f.kind === 'boss' ? 0.8 : f.kind === 'brute' ? 0.6 : 0.45;
    ctx.font = `${c * r}px serif`; ctx.fillText(F.icon, x, y);
    if (f.slowT > 0) { ctx.strokeStyle = '#9fe3ff'; ctx.beginPath(); ctx.arc(x, y, c * r * 0.6, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#000a'; ctx.fillRect(x - c * 0.3, y - c * r * 0.7, c * 0.6, 4); ctx.fillStyle = '#ff5a5a'; ctx.fillRect(x - c * 0.3, y - c * r * 0.7, c * 0.6 * Math.max(0, f.hp / F.hp), 4);
  }
}

function finish() {
  const r = S.result, L = LEVELS[li];
  sfx.play(r.won ? 'win' : 'lose');
  if (r.won) fx.victory(); else fx.vignette({ color: '#600', strength: 0.6, duration: 1200 });
  const rp = portal.result({ level: li + 1, score: r.score, grade: r.grade, mode: L.id, seconds: Math.round((Date.now() - started) / 1000), stars: { S: 3, A: 2, B: 1 }[r.grade] || 0, proof: { actions: S.actions.join(',') }, clear: r.won });
  const best = store.get(BEST) || {}; if (r.won && (!best[L.id] || r.score > best[L.id].score)) { best[L.id] = { score: r.score, grade: r.grade }; store.set(BEST, best); }
  canvas = null; cloud.push();
  app.innerHTML = `<section class="title"><h1>${tr(r.won ? '방어 성공!' : '균열이 무너뜨렸습니다')}</h1><p class="big">${r.grade}</p>
    <p>${tr('{s}점 · 목숨 {l} · 처치 {k} · 놓침 {x}', { s: r.score, l: r.lives, k: r.kills, x: r.leaks })}</p>
    <p class="dim">${portal.embedded ? `${r.won ? tr('BIT PARK에 검증 기록을 보냈습니다. ') : ''}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    <div class="row"><button data-l="${li}">${tr('다시')}</button>${r.won && li + 1 < LEVELS.length ? `<button data-l="${li + 1}">${tr('다음 맵')}</button>` : ''}<button data-title>${tr('처음으로')}</button></div></section>`;
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1600); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.l) return start(+d.l);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(getLang() === 'en' ? 'ko' : 'en'); return title(); }
  if ('title' in d) { canvas = null; return title(); }
  if (!S || S.result) return;
  if (d.build) return cmd({ a: 'build', x: sel.x, y: sel.y, k: d.build });
  if ('up' in d) return cmd({ a: 'up', x: sel.x, y: sel.y });
  if ('sell' in d) { cmd({ a: 'sell', x: sel.x, y: sel.y }); sel = null; return side(); }
  if ('wave' in d) { sel = null; return cmd({ a: 'wave' }); }
  if (d.aim) { if (aimOf(towerAt(S, sel.x, sel.y)) !== d.aim) cmd({ a: 'aim', x: sel.x, y: sel.y, m: d.aim }); return; }
  if ('speed' in d) { speed = speed === 1 ? 2 : 1; return side(); }
  if ('pause' in d) return togglePause();
});
function togglePause() { if (!S || S.phase !== 'wave') return; paused = !paused; side(); }
// Hovering or focusing a build button shows that tower's range on the board (the first tower type is shown by default).
const hover = (e) => { const b = e.target.closest?.('button[data-build]'); if (b && hoverKind !== b.dataset.build) hoverKind = b.dataset.build; };
document.addEventListener('pointerover', hover); document.addEventListener('focusin', hover);
document.addEventListener('pointerdown', (e) => {
  if (!S || !canvas || e.target !== canvas || S.phase !== 'build') return;
  const r = canvas.getBoundingClientRect(), c = +canvas.dataset.cell, x = Math.floor((e.clientX - r.left) / c), y = Math.floor((e.clientY - r.top) / c);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
  sel = { x, y }; hoverKind = TOWER_IDS[0]; sfx.play('click'); side();
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !shop.isOpen) flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)'));
  if (!S || S.result || shop.isOpen) return;
  if (e.code === 'Space' && S.phase === 'build') { e.preventDefault(); sel = null; cmd({ a: 'wave' }); }
  const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (n >= 0 && sel && S.phase === 'build') cmd({ a: 'build', x: sel.x, y: sel.y, k: TOWER_IDS[n] });
  if (e.code === 'KeyP') togglePause();
  if (e.code === 'KeyF' && S.phase === 'wave') { speed = speed === 1 ? 2 : 1; side(); }
  if (S.phase !== 'build') return;
  const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
  if (mv) { e.preventDefault(); const o = sel || { x: 0, y: 0 }; sel = sel ? { x: Math.max(0, Math.min(COLS - 1, o.x + mv[0])), y: Math.max(0, Math.min(ROWS - 1, o.y + mv[1])) } : o; hoverKind = TOWER_IDS[0]; return side(); }
  const t = sel && towerAt(S, sel.x, sel.y); if (!t) return;
  if (e.code === 'KeyT') cmd({ a: 'aim', x: t.x, y: t.y, m: AIM_IDS[(AIM_IDS.indexOf(aimOf(t)) + 1) % AIM_IDS.length] });
  if (e.code === 'KeyU') cmd({ a: 'up', x: t.x, y: t.y });
  if (e.code === 'KeyX') { cmd({ a: 'sell', x: t.x, y: t.y }); side(); }
});
if (new URLSearchParams(location.search).get('debug')) { window.__rw = { S: () => S, cmd, start }; window.__fx = fx; }
title();
