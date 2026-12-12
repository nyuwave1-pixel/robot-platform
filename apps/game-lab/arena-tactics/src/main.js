// ARENA TACTICS — browser side: DOM grid over the rules in ./logic.js. Every click becomes a command (apply), so a won
// mission is a replay proof for BIT PARK (verify.js) and an RP grade for airobotphysical.com (portal.js).
// Click a hero → blue squares to move, red foes to attack (medic: green allies to heal). Z undo (this turn) · E end turn.
// G guard (경계: hit the first enemy that walks into range during the enemy phase) · T danger zone (all enemies' reach).
import { newGame, apply, canDo, decode, reach, canHit, damage, rangeOf, def, dangerZone, MISSIONS, UNITS, TURN_LIMIT, grade } from './logic.js';
import { LEVELS } from './levels.js';
import { createPortal } from './portal.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { createSfx } from './sfx.js';
import { tr, getLang, setLang, unitName, missionName, logLine } from './i18n.js';
import { createFx } from './fx.js';
const sfx = createSfx('arena-tactics');   // M: mute

const SLUG = 'arena-tactics', BEST = 'arena-tactics.best', GUIDE_OFF = 'arena-tactics.guideOff';
const portal = createPortal(SLUG); portal.ready(); portal.captureErrors('arena-tactics');
const cloud = createCloud(portal, SLUG, ['arena-tactics.best', 'arena-tactics.guideOff']);   // records follow the BIT PARK account
cloud.pull().then((changed) => { if (changed && !S) title(); });
const shop = createShop({ portal, slug: SLUG, catalog: [
  { id: 'arena-tactics-banner-crimson', name: tr('진홍 분대 깃발'), about: tr('내 분대의 표시 색이 진홍빛으로 바뀝니다.'), price: 200 },
  { id: 'arena-tactics-board-night', name: tr('야간 전장'), about: tr('전장 보드가 달빛 야간 테마로 바뀝니다.'), price: 150 },
], lang: getLang, onChange: (owned) => { document.body.classList.toggle('crimson', owned.has('arena-tactics-banner-crimson')); document.body.classList.toggle('night', owned.has('arena-tactics-board-night')); } });

const $ = (s) => document.querySelector(s), app = $('#app');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
let S = null, sel = null, started = 0, mi = 0, showDanger = false;
// Shared VFX engine (docs/game-dev/VFX_GUIDE.md): presentation only, called after a command is applied, never read back.
// Shake moves the board only (render() re-points it at the new .board); the existing hurt/mend flashes and −n pops stay.
const fx = createFx({ slug: SLUG, toggle: { css: 'right:8px;bottom:8px' } });
if (new URLSearchParams(location.search).has('debug')) window.__fx = fx;
const cellEl = (x, y) => app.querySelector(`.cell[data-x="${x}"][data-y="${y}"]`);
const unitEl = (x, y) => { const c = cellEl(x, y); return c && (c.querySelector('.unit') || c); };
const centre = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, screen: true }; };

function title() {
  fx.clear(); S = null; sel = null; const best = store.get(BEST) || {};
  app.innerHTML = `<section class="title"><h1>ARENA TACTICS</h1><p class="sub">${tr('세 명의 분대로 AI 적과 싸우는 턴제 전술. 확률 없음 — 같은 명령이면 언제나 같은 결과.')}</p>
    <div class="missions">${MISSIONS.map((m, i) => `<button data-m="${i}"><b>${i + 1}. ${missionName(m)}</b><span>${tr('기준 {par}턴 이내', { par: m.par })} · ${best[m.id] ? tr('최고 {g} ({t}턴)', { g: best[m.id].grade, t: best[m.id].turns }) : tr('기록 없음')}</span></button>`).join('')}</div>
    <div class="row"><button data-shop>${tr('🛒 PP 상점')}</button><button data-lang>${getLang() === 'en' ? '한국어' : 'English'}</button></div>
    <p class="dim">${tr('🛡️ 선봉 체력 14·근접 5 · 🏹 사수 체력 10·사거리 4·4 피해 · ✚ 의무병 체력 9·치료 4 — 상자(▣) 위는 원거리 피해 −2, 고지(▲)에서 쏘면 사거리·피해 +1')}<br>
    ${tr('👁 경계(G): 공격 대신 지켜보다가 적 턴에 사거리 안으로 들어온 첫 적을 먼저 공격 · ⚠ 위험 범위(T): 모든 적이 다음 턴에 닿는 칸')}<br>
    ${tr('등급: 전원 생존 + 기준 턴 이내 S · 전원 생존 A · 2명 B · 1명 C')} · M ♪ · L ${getLang() === 'en' ? 'KO' : 'EN'}</p></section>`;
}
function start(i) { fx.clear(); mi = i; S = newGame(MISSIONS[i].id); sel = null; started = Date.now(); portal.levelStart(i + 1); render(); }

function command(c) {
  const why = canDo(S, c); if (why) return flash(tr({ far: '거기까지 갈 수 없습니다', range: '사거리 밖이거나 벽에 가립니다', moved: '이미 움직였습니다', acted: '이미 행동했습니다', heal: '치료할 수 없습니다' }[why] || why), sfx.play('deny'));
  const before = c.a === 'end' ? structuredClone(S.units) : null;
  const pre = (c.a === 'attack' || c.a === 'heal') ? { c, hp: S.units[c.t].hp, x: S.units[c.t].x, y: S.units[c.t].y, at: centre(cellEl(S.units[c.t].x, S.units[c.t].y)), from: centre(cellEl(S.units[c.u].x, S.units[c.u].y)) } : null;
  apply(S, c);
  sfx.play({ move: 'move', attack: 'hit', heal: 'heal', wait: 'click', guard: 'click', end: 'click' }[c.a]);
  if (c.a === 'guard') flash(tr('경계 태세 — 적 턴에 사거리 안으로 들어오는 첫 적을 공격합니다'));
  if (c.a !== 'move') sel = null;
  if (before && S.events?.length) return playEnemyTurn(before);
  if (S.result) { finish(); return fxCommand(pre); }
  render();
  fxCommand(pre);
}
/** Player attack / heal feedback: sparks, a damage number (the board shows none for the player's own hits), death burst. */
function fxCommand(pre) {
  if (!pre) return;
  const t = S.units[pre.c.t], spot = (S.result ? null : unitEl(pre.x, pre.y)) || pre.at;
  if (pre.c.a === 'heal') { if (t.hp > pre.hp) fx.heal(spot, t.hp - pre.hp); return; }
  const dmg = pre.hp - t.hp; if (dmg <= 0) return;
  fx.hit(spot, { type: t.hp <= 0 ? 'heavy' : 'normal', color: '#ff6a5a' });
  fx.damageNumber(spot, dmg);
  if (t.hp > 0 && spot instanceof Element && pre.from && pre.at) fx.knockback(spot, { dir: { x: pre.at.x - pre.from.x, y: pre.at.y - pre.from.y }, power: 0.5 });
  if (t.hp <= 0) fx.death(pre.at, { type: 'enemy', color: '#ff6a5a' });
}
/** Show the enemy phase one enemy at a time (the rules already resolved it; this only replays S.events on a copy). */
let playing = false;
async function playEnemyTurn(before) {
  const final = S.units, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  playing = true; S.units = before;
  for (const ev of S.events) {
    const u = S.units[ev.u]; u.x = ev.to[0]; u.y = ev.to[1]; marks = { [`${ev.to[0]},${ev.to[1]}`]: 'act' };
    if (ev.ow) {   // a guarding hero shoots first; a kill ends this enemy's step
      const g = S.units[ev.ow.by], k = `${u.x},${u.y}`; render(); sfx.play('move'); await wait(260);
      g.guard = false; u.hp = Math.max(0, u.hp - ev.ow.dmg); marks = { [k]: 'hurt', [`${g.x},${g.y}`]: 'watch', pop: { at: k, n: ev.ow.dmg } };
      sfx.play('hit'); render();
      fx.hit(unitEl(u.x, u.y) || cellEl(u.x, u.y), { type: u.hp <= 0 ? 'heavy' : 'normal', color: '#ff6a5a' });
      if (u.hp <= 0) fx.death(cellEl(u.x, u.y), { type: 'enemy', color: '#ff6a5a' });
      await wait(520);
      if (u.hp <= 0) continue;
      marks = { [k]: 'act' };
    }
    if (ev.t != null) { const t = S.units[ev.t]; t.hp = Math.max(0, t.hp - ev.dmg); marks[`${t.x},${t.y}`] = 'hurt'; marks.pop = { at: `${t.x},${t.y}`, n: ev.dmg }; }
    if (ev.healed != null) { const t = S.units[ev.healed]; t.hp += ev.n; marks[`${t.x},${t.y}`] = 'mend'; marks.pop = { at: `${t.x},${t.y}`, n: ev.n, heal: true }; }
    sfx.play(ev.t != null ? 'hurt' : ev.healed != null ? 'heal' : 'move'); render();
    if (ev.t != null) { const t = S.units[ev.t]; fx.hit(unitEl(t.x, t.y), { type: ev.dmg >= 5 ? 'normal' : 'light', color: '#ff6a5a' }); if (t.hp <= 0) fx.death(cellEl(t.x, t.y), { type: 'player', color: '#4fb0ff' }); }
    if (ev.healed != null) { const t = S.units[ev.healed]; fx.burst(unitEl(t.x, t.y), 'heal'); }   // the +n pop is already on the board
    await wait(ev.t != null || ev.healed != null ? 520 : 300);
  }
  S.units = final; marks = {}; playing = false;
  if (S.result) return finish();
  render();
}
let marks = {};
function undo() {   // rebuild without the last command of this turn (never past an end-turn)
  if (!S || !S.actions.length || S.actions.at(-1) === 'e') return;
  const keep = S.actions.slice(0, -1); fx.clear(); S = newGame(MISSIONS[mi].id); for (const t of keep) apply(S, decode(t)); sel = null; render();
}

function cellClick(x, y) {
  const u = S.units.find((v) => v.hp > 0 && v.x === x && v.y === y), me = sel != null ? S.units[sel] : null;
  if (me && u && u.side === 'e') return command({ a: 'attack', u: me.id, t: u.id });
  if (me && u && u.side === 'p' && u !== me && def(me).heal && !canDo(S, { a: 'heal', u: me.id, t: u.id })) return command({ a: 'heal', u: me.id, t: u.id });
  if (u) { sel = u.id; return render(); }
  if (me) return command({ a: 'move', u: me.id, x, y });
}

/** First-mission walkthrough: one hint for whatever the player should do next. Off after the first win or with 안내 끄기. */
function guide(me, mine) {
  if (mi !== 0 || store.get(GUIDE_OFF)) return '';
  const heroes = S.units.filter((u) => u.side === 'p' && u.hp > 0);
  if (S.turn >= 3) return tr('상자(▣) 위에 서면 원거리 피해 −2, 고지(▲)에서 쏘면 +1 · 실수하면 Z 로 되돌리기');
  if (!me || me.side !== 'p') return heroes.every((u) => u.acted || u.moved) ? tr('모두 움직였습니다 — 턴 종료(E)를 누르면 적이 움직입니다') : S.turn === 2 ? tr('적을 눌러 보세요 — 붉은 칸이 다음 턴에 적이 닿는 범위입니다') : tr('파란 테두리 아군(선봉·사수·의무병)을 눌러 선택하세요');
  if (!mine) return tr('이 아군은 행동을 마쳤습니다 — 다른 아군을 고르거나 턴 종료(E)');
  const canHitNow = S.units.some((t) => t.side === 'e' && t.hp > 0 && canHit(S, me, t));
  if (canHitNow) return tr('붉은 적을 눌러 공격하세요 — 숫자가 줄 피해입니다');
  if (!me.moved) return tr('파란 칸을 눌러 이동하세요 ({u} {n}칸) — 이동한 뒤에도 공격할 수 있습니다', { u: unitName(me.kind), n: def(me).move });
  return tr('닿는 적이 없습니다 — 대기를 누르거나 다른 아군을 고르세요');
}
function render() {
  const me = sel != null ? S.units[sel] : null, mine = me && me.side === 'p' && !me.acted;
  const moves = new Set(mine && !me.moved ? reach(S, me).map(([x, y]) => `${x},${y}`) : []);
  const zone = showDanger ? dangerZone(S) : new Set();
  const foeReach = new Set(me && me.side === 'e' ? reach(S, me).flatMap(([x, y]) => { const out = []; for (let ty = 0; ty < 8; ty++) for (let tx = 0; tx < 8; tx++) if (Math.abs(tx - x) + Math.abs(ty - y) <= rangeOf(S, me, { x, y })) out.push(`${tx},${ty}`); return out; }) : []);
  let cells = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const t = S.map[y][x], u = S.units.find((v) => v.hp > 0 && v.x === x && v.y === y), k = `${x},${y}`;
    const target = mine && u && u.side === 'e' && canHit(S, me, u), healable = mine && u && def(me).heal && !canDo(S, { a: 'heal', u: me.id, t: u.id });
    cells += `<button class="cell t${t === '#' ? 'w' : t} ${moves.has(k) && !u ? 'mv' : ''} ${foeReach.has(k) ? 'danger' : ''} ${zone.has(k) ? 'zone' : ''} ${target ? 'tg' : ''} ${healable ? 'hl' : ''} ${u && u.id === sel ? 'sel' : ''} ${marks[k] || ''}" data-x="${x}" data-y="${y}">
      ${t === 'c' ? '<i class="deco">▣</i>' : t === 'h' ? '<i class="deco">▲</i>' : ''}
      ${u ? `<span class="unit ${u.side} ${u.side === 'p' && u.acted ? 'done' : ''}" title="${unitName(u.kind)} ${u.hp}/${def(u).hp}">${def(u).icon}<em style="width:${(100 * u.hp) / def(u).hp}%"></em>${u.guard ? '<b class="eye">👁</b>' : ''}${target ? `<b class="dmg">−${damage(S, me, u)}</b>` : ''}${marks.pop && marks.pop.at === k ? `<b class="dmg pop ${marks.pop.heal ? 'plus' : ''}">${marks.pop.heal ? '+' : '−'}${marks.pop.n}</b>` : ''}</span>` : ''}</button>`;
  }
  const M = MISSIONS[mi], tip = guide(me, mine);
  app.innerHTML = `${tip ? `<div class="guide">💡 ${tip} <button data-noguide>${tr('안내 끄기')}</button></div>` : ''}<header class="bar"><b>${mi + 1}. ${missionName(M)}</b><span>${tr('턴 {t}/{n} · 기준 {par}', { t: S.turn, n: TURN_LIMIT, par: M.par })}</span>
      <span class="dim">${me ? `${def(me).icon} ${unitName(me.kind)} ${tr('체력')} ${me.hp}/${def(me).hp} · ${tr('이동')} ${def(me).move} · ${tr('사거리')} ${rangeOf(S, me)} · ${tr('피해')} ${def(me).dmg}${def(me).heal ? ` · ${tr('치료')} ${def(me).heal}` : ''}${me.side === 'e' ? tr(' — 붉은 칸: 다음 턴에 닿는 범위') : ''}` : tr('아군을 눌러 선택하세요')}</span></header>
    <main class="field"><div class="board">${cells}</div>
      <aside><div class="roster">${S.units.filter((u) => u.side === 'p').map((u) => `<button data-u="${u.id}" class="${u.hp ? '' : 'dead'} ${u.id === sel ? 'on' : ''}">${def(u).icon} ${unitName(u.kind)} ${u.hp}/${def(u).hp}<small>${tr(u.hp ? (u.guard ? '경계 중' : u.acted ? '행동 끝' : u.moved ? '이동함' : '대기') : '쓰러짐')}</small></button>`).join('')}</div>
        <div class="row"><button data-guard ${mine ? '' : 'disabled'} title="${tr('공격 대신 지켜보다가 적 턴에 사거리 안으로 들어온 첫 적을 먼저 공격')}">${tr('👁 경계 (G)')}</button><button data-wait ${mine ? '' : 'disabled'}>${tr('대기 ').trim()}</button><button data-undo>${tr('되돌리기 (Z)')}</button><button class="end" data-end>${tr('턴 종료 (E)')}</button></div>
        <button data-danger class="wide ${showDanger ? 'on' : ''}" aria-pressed="${showDanger}">${tr(showDanger ? '⚠ 위험 범위 끄기 (T)' : '⚠ 위험 범위 보기 (T)')}</button>
        <div class="log">${S.log.slice(-8).reverse().map((l) => `<div>${tr('{t}턴', { t: l.turn })} · ${logLine(l.msg)}</div>`).join('')}</div>
        <button data-title class="dim">${tr('임무 선택')}</button></aside></main><div id="flash"></div>`;
  fx.setShakeTarget(app.querySelector('.board'));
}

function finish() {
  const r = S.result, g = grade(S), M = MISSIONS[mi], seconds = Math.round((Date.now() - started) / 1000);
  sfx.play(r.won ? 'win' : 'lose');
  const rp = portal.result({ level: mi + 1, score: r.score, grade: g, mode: M.id, seconds, stars: { S: 3, A: 2, B: 1 }[g] || 0, proof: { actions: S.actions.join(',') }, clear: r.won });
  if (r.won && mi === 0) store.set(GUIDE_OFF, true);
  queueMicrotask(() => cloud.push());
  const best = store.get(BEST) || {}; if (r.won && (!best[M.id] || r.turns < best[M.id].turns)) { best[M.id] = { turns: r.turns, grade: g }; store.set(BEST, best); }
  app.innerHTML = `<section class="title"><h1>${tr(r.won ? '임무 완료' : '임무 실패')}</h1><p class="big">${g} <span class="dim">${tr('{n}점', { n: r.score })}</span></p>
    <p>${tr('{t}턴 · 생존 {a}/3 · 남은 체력 {h}', { t: r.turns, a: r.alive, h: r.hpLeft })}</p>
    <p class="dim">${portal.embedded ? `${r.won ? tr('BIT PARK에 검증 기록을 보냈습니다. ') : ''}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    <div class="row"><button data-m="${mi}">${tr('다시')}</button>${r.won && mi + 1 < MISSIONS.length ? `<button data-m="${mi + 1}">${tr('다음 임무')}</button>` : ''}<button data-title>${tr('임무 선택')}</button></div></section>`;
  fx.setShakeTarget(null);
  if (r.won) {   // mission clear: confetti, the grade's stars, and the RP line the page shows when embedded
    fx.victory();   // no banner text: the page heading already says 임무 완료
    const stars = { S: 3, A: 2, B: 1 }[g] || 0;
    if (stars) fx.reward(app.querySelector('.big'), '★'.repeat(stars));
    if (portal.embedded && rp) fx.reward(null, `+${rp} RP`);
  } else fx.vignette({ color: '#600', strength: 0.6, duration: 900 });
}
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.className = 'on'; clearTimeout(f._t); f._t = setTimeout(() => (f.className = ''), 1600); }

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.m) return start(+d.m);
  if ('shop' in d) return shop.open();
  if ('lang' in d) { setLang(getLang() === 'en' ? 'ko' : 'en'); return title(); }
  if ('title' in d) return title();
  if (!S || S.result || playing) return;
  if (d.x) return cellClick(+d.x, +d.y);
  if (d.u) { sel = +d.u; return render(); }
  if ('wait' in d && sel != null) return command({ a: 'wait', u: sel });
  if ('guard' in d && sel != null) return command({ a: 'guard', u: sel });
  if ('danger' in d) { showDanger = !showDanger; return render(); }
  if ('noguide' in d) { store.set(GUIDE_OFF, true); return render(); }
  if ('undo' in d) return undo();
  if ('end' in d) { sel = null; return command({ a: 'end' }); }
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !shop.isOpen) { flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)')); return; }
  if (e.code === 'KeyL' && !shop.isOpen) { setLang(getLang() === 'en' ? 'ko' : 'en'); return S ? render() : title(); }
  if (!S || S.result || shop.isOpen || playing) return;
  if (e.code === 'KeyE') { sel = null; command({ a: 'end' }); }
  if (e.code === 'KeyZ') undo();
  if (e.code === 'KeyT') { showDanger = !showDanger; render(); }
  if (e.code === 'KeyG' && sel != null && S.units[sel].side === 'p') command({ a: 'guard', u: sel });
  const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code); if (n >= 0) { const h = S.units.filter((u) => u.side === 'p')[n]; if (h && h.hp) { sel = h.id; render(); } }
});
if (new URLSearchParams(location.search).get('debug')) window.__at = { S: () => S, command, start, busy: () => playing };
title();
