// ROGUE LEGENDS — browser side (DOM + CSS + Web Audio). The rules are in ./logic.js; this file only draws the state and turns
// clicks / keys into actions. The run is saved as its action list (localStorage) and replayed on load — the same list is the
// replay proof the portals check with ./verify.js. Keys: 1–9 play a card · Tab next target · E end turn · D deck · Esc cancel.
// Flasks: Z / X / C drink belt slot 1–3 (free; an aimed flask goes to the highlighted foe) · A draw pile · S discard pile.
// Gamepad (Steam Deck): D-pad / stick move the focus · A select · B cancel · X end turn · Y deck · LB / RB change target.
import { canRevive, newRun, apply, legal, choices, cardDef, HEROES, RELICS, EVENT_TEXT, ENEMIES, FLOORS, ACTS, RULES_VERSION, VARIANTS, SWELL, ECHO_EVERY, depth, enemyBonus, encode, decode, grade, FLASKS, FLASK_SLOTS, flaskActions, incoming } from './logic.js';
import { LEVELS } from './levels.js';
import { ENEMY_ART, HERO_ART, CARD_ICON, cardIcon, RELIC_ICON, NODE_ICON } from './art.js';
import { createPortal } from './portal.js';
import { daily } from './daily.js';
import { createShop } from './shop.js';
import { createCloud } from './cloud.js';
import { music, toggleMusic, musicOn } from './music.js';
import { tr, getLang, setLang, cardName, cardText, enemyName, relicName, relicText, heroTitle, heroDesc, eventText, stLabel, stTip } from './i18n.js';
import { createFx } from './fx.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const SAVE = 'rogue-legends.run', BEST = 'rogue-legends.best', HISTORY = 'rogue-legends.history', FEATHER = 'rogue-legends-feather';
// Point shop (docs/game-dev/PORTAL_ECONOMY.md) through the shared shop.js: cosmetics, plus one unranked consumable (the feather).
// None of them enter the action log, so verified scores are untouched. Same list as game.json "items".
const SHOP = [
  { id: 'rogue-legends-skin-warden-frost', name: '수호자 스킨: 서리 갑주', about: '수호자의 갑옷이 차가운 서리빛으로 바뀝니다.', price: 300 },
  { id: 'rogue-legends-skin-arcanist-void', name: '비전술사 스킨: 공허', about: '비전술사의 불꽃이 보랏빛 공허로 바뀝니다.', price: 300 },
  { id: 'rogue-legends-cards-gilded', name: '황금 카드 테두리', about: '모든 카드에 금박 테두리와 빛이 들어갑니다.', price: 250 },
  { id: FEATHER, name: '부활의 깃털', about: '원정에서 쓰러졌을 때 체력 절반으로 다시 일어섭니다. 쓴 원정은 순위·포인트에서 빠집니다 (연습용).', price: 80, consumable: true },
];
let interacted = false;   // music may start only after a click / key / pad press (browser autoplay rules)
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { if (!interacted) { interacted = true; music(moodNow()); } }, { capture: true });
const moodNow = () => (S && S.phase === 'combat' ? (S.combat.enemies.some((e) => ENEMIES[e.kind].boss) ? 'boss' : 'combat') : 'map');


let S = null, run = null, armed = -1, target = 0, overlay = null, started = 0, reported = false;
const portal = createPortal('rogue-legends'); portal.ready(); portal.captureErrors('rogue-legends');
const shop = createShop({ portal, slug: 'rogue-legends', lang: getLang, catalog: SHOP.map((c) => ({ ...c, name: tr(c.name), about: tr(c.about) })),
  onChange: (owned) => { for (const it of SHOP) if (!it.consumable) document.body.classList.toggle(it.id, owned.has(it.id)); if (S?.result && !S.result.won) render(); } });
const cloud = createCloud(portal, 'rogue-legends', [BEST, HISTORY, 'rogue-legends.daily']);   // records follow the BIT PARK account
cloud.pull().then((changed) => { if (changed && !S) render(); });
let pickHero = 'warden', pickLevel = 0, pickVariant = 'classic';
// Shared VFX engine (docs/game-dev/VFX_GUIDE.md): presentation only, it reads the state after a rule step and never feeds back.
// Shake moves the play screen only (#screen), never the top HUD. The existing .float numbers and .hit wobble stay as they are.
const fx = createFx({ slug: 'rogue-legends', shakeTarget: $('#screen'), toggle: { css: 'left:8px;bottom:8px' } });
if (new URLSearchParams(location.search).has('debug')) window.__fx = fx;

// ------------------------------------------------------------ audio (tiny synth, no files)
let ac = null;
function sfx(kind) {
  try {
    ac = ac || new AudioContext(); const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    const P = { hit: [140, 60, 'square', 0.12, 0.12], block: [520, 380, 'triangle', 0.1, 0.1], card: [660, 880, 'sine', 0.06, 0.08], win: [440, 880, 'triangle', 0.12, 0.5], die: [200, 50, 'sawtooth', 0.12, 0.6], burn: [300, 120, 'sawtooth', 0.06, 0.15] }[kind];
    if (!P) return; o.type = P[2]; o.frequency.setValueAtTime(P[0], t); o.frequency.exponentialRampToValueAtTime(P[1], t + P[4]);
    g.gain.setValueAtTime(P[3], t); g.gain.exponentialRampToValueAtTime(0.0001, t + P[4]); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + P[4]);
  } catch { /* no audio */ }
}

// ------------------------------------------------------------ run lifecycle
function startRun(hero, levelIdx, fixedSeed = null, variant = 'classic', dailyKey = null) {
  if (variant !== 'classic') levelIdx = 0;   // the rule-twist variants exist at difficulty 0 only
  const L = LEVELS.find((l) => l.hero === hero && l.level === levelIdx && (l.variant || 'classic') === variant);
  const seed = fixedSeed != null ? fixedSeed >>> 0 : (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  run = { seed, hero, level: levelIdx, variant, li: LEVELS.indexOf(L), tokens: [], daily: dailyKey };
  S = newRun({ seed, hero, level: levelIdx, variant }); started = Date.now(); reported = false; armed = -1; target = 0; fx.clear();
  store.set(SAVE, run); portal.levelStart(run.li + 1); render();
}
function resume() {
  const r = store.get(SAVE); if (!r) return false;
  try { const s = newRun({ seed: r.seed, hero: r.hero, level: r.level, variant: r.variant || 'classic' }); for (const t of r.tokens) apply(s, decode(t)); run = r; S = s; started = Date.now(); reported = !!s.result; fx.clear(); return true; }
  catch { store.set(SAVE, null); return false; }
}

function act(a) {
  if (!S || S.result) return;
  const beforeHp = S.combat ? S.combat.P.hp : S.hp, pre = fxBefore();
  try { apply(S, a); } catch (e) { toast(tr('할 수 없는 행동입니다')); console.warn(e.message); return; }
  run.tokens.push(encode(a)); store.set(SAVE, run);
  if (a.a === 'play' || a.a === 'flask' || a.a === 'buyflask') sfx('card');
  armed = -1;
  if (S.combat && target >= S.combat.enemies.length) target = 0;
  if (S.combat && S.combat.enemies[target]?.hp <= 0) target = S.combat.enemies.findIndex((e) => e.hp > 0);
  render();
  if (S.combat) showFx(S.combat.fx, beforeHp);
  fxAfter(pre);
  if (S.result) finishRun();
}

/** Spend one feather through the portal, then stand up (rules: apply 'revive'); the run becomes practice from here on. */
async function revive() {
  if (!S?.result || S.result.won || !canRevive(S)) return;
  if (!(await shop.use(FEATHER, `${run.seed}:${run.tokens.length}`))) return toast(tr('깃털을 쓰지 못했습니다'));
  apply(S, { a: 'revive' }); run.tokens.push('rv'); run.unranked = true; reported = false; store.set(SAVE, run);
  sfx('win'); toast(tr('다시 일어섰다! 이 원정은 연습 기록이 됩니다')); render();
  fx.heal($('#u-p') || $('#top .stat'), S.hp);
}
function finishRun() {
  if (reported) return; reported = true;
  const g = grade(S), r = S.result;
  if (run.unranked) {   // revived with a feather: no ranked score, no RP, no daily record — history only
    r.unranked = true;
    const hist = store.get(HISTORY) || []; hist.push({ rules: RULES_VERSION, at: new Date().toISOString(), hero: run.hero, level: run.level, variant: run.variant || 'classic', seed: run.seed, actions: run.tokens.join(','), unranked: true, won: r.won, score: r.score, grade: g });
    store.set(HISTORY, hist.slice(-60)); cloud.push(); sfx(r.won ? 'win' : 'die'); render(); return;
  }
  const best = store.get(BEST) || {}, key = `${run.hero}-${run.level}`;
  if (!best[key] || r.score > best[key].score) { best[key] = { score: r.score, won: r.won, grade: g }; store.set(BEST, best); r.newBest = true; }
  if (run.daily) { const d = daily('rogue-legends'); if (d.key === run.daily) { r.dailyBest = d.record(r.score); r.dailyTop = d.best(); } }
  r.rp = portal.result({ level: run.li + 1, score: r.score, grade: g, mode: `${run.hero.toUpperCase()} L${run.level}${run.variant && run.variant !== 'classic' ? ' ' + run.variant : ''}${run.daily ? ' daily ' + run.daily : ''}`, seconds: Math.round((Date.now() - started) / 1000),
    stars: { S: 3, A: 2, B: 1 }[g] || 0, proof: { seed: run.seed, actions: run.tokens.join(',') }, clear: r.won });
  // play history for playtests: the run itself (seed + actions) — tools/playtest-report.mjs replays it for every statistic
  const hist = store.get(HISTORY) || [];
  hist.push({ rules: RULES_VERSION, at: new Date().toISOString(), hero: run.hero, level: run.level, variant: run.variant || 'classic', seed: run.seed, actions: run.tokens.join(','),
    seconds: Math.round((Date.now() - started) / 1000), won: r.won, act: r.act, floor: r.floor + 1, score: r.score, grade: g });
  store.set(HISTORY, hist.slice(-60)); cloud.push();
  sfx(r.won ? 'win' : 'die');
  render();
  if (r.won) {   // run cleared: confetti, then the stars / RP the end panel reports
    fx.victory();   // no banner text: the end panel's heading already says it
    const stars = { S: 3, A: 2, B: 1 }[g] || 0;
    if (stars) fx.reward($('#overlay .end .big'), '★'.repeat(stars));
    if (portal.embedded && r.rp) fx.reward(null, `+${r.rp} RP`);
  }
}

// ------------------------------------------------------------ rendering
function render() {
  const top = $('#top'), scr = $('#screen');
  if (!S) { fx.clear(); top.hidden = true; scr.innerHTML = titleHtml(); bindTitle(); closeOverlay(); applyFocus(); if (interacted) music('map'); return; }
  top.hidden = false; top.innerHTML = topHtml();
  top.querySelector('[data-deck]').onclick = () => showDeck();
  top.querySelector('[data-music]').onclick = () => { toggleMusic(); render(); };
  top.querySelector('[data-quit]').onclick = () => { if (S.result || confirm(tr('이번 원정을 포기하고 처음 화면으로 갈까요?'))) { store.set(SAVE, null); S = null; render(); } };
  closeOverlay();
  if (interacted) music(moodNow());
  if (S.phase === 'map') { scr.innerHTML = mapHtml(); bindMap(); }
  else if (S.phase === 'combat') { scr.innerHTML = combatHtml(); bindCombat(); }
  else { if (!['reward', 'rest', 'shop', 'event', 'pick', 'victory', 'defeat'].includes(S.phase)) return; scr.innerHTML = mapHtml(); openPanel(); }
  applyFocus();
}

const VARIANT_NAME = { classic: '규칙: 기본', echo: '규칙: 메아리', tide: '규칙: 밀물' };
const VARIANT_TIP = { classic: '덱빌딩 로그라이크 기본 규칙', echo: '전투에서 4번째 카드마다 피해·방어·상태 효과가 한 번 더 (대신 적 체력 +25%)', tide: '손패가 턴을 넘어 남고, 남은 카드는 턴마다 피해·방어 +2 (최대 +6). 새 카드는 손패 5장까지만' };
function titleHtml() {
  const saved = store.get(SAVE), best = store.get(BEST) || {}, hist = store.get(HISTORY) || [];
  const hero = (id) => { const H = HEROES[id]; return `<button class="heroCard ${pickHero === id ? 'sel' : ''}" data-hero="${id}" style="--hc:${H.color}">
      <span class="heroArt hero-${id}">${HERO_ART[id]()}</span><h3>${H.name}</h3><p>${esc(heroTitle(id, H.title))} · ${tr('체력')} ${H.hp}</p>
      <p>${esc(heroDesc(id, id === 'warden' ? '방어를 쌓고 그 방어로 친다. 힘·가시·판금으로 버티며 밀어붙이는 전사.' : '적을 불태우고(화상) 한 번에 터뜨린다. 카드를 많이 뽑고 에너지를 끌어 쓰는 마도사.'))}</p>
      <p style="color:var(--ink3)">${tr('최고 기록')} ${[0, 1, 2].map((l) => best[`${id}-${l}`] ? `L${l} ${best[`${id}-${l}`].score}` : '').filter(Boolean).join(' · ') || tr('없음')}</p></button>`; };
  return `<div class="title"><div>
    <h1>ROGUE LEGENDS</h1><div class="sub">DECKBUILDING ROGUELIKE</div>
    <div class="heroes">${hero('warden')}${hero('arcanist')}</div>
    <div class="levels">${VARIANTS.map((v) => `<button class="btn ${pickVariant === v ? 'sel' : ''}" data-variant="${v}" data-tip="${esc(tr(VARIANT_TIP[v]))}">${tr(VARIANT_NAME[v])}</button>`).join('')}</div>
    <div class="levels">${[0, 1, 2].map((l) => `<button class="btn ${pickLevel === l ? 'sel' : ''}" data-level="${l}" ${pickVariant !== 'classic' && l ? 'disabled' : ''}>${tr('난이도 {l}', { l })}${l ? tr(' (+{p}% 체력·+{l} 피해)', { p: l * 8, l }) : tr(' (기본)')}</button>`).join('')}</div>
    <div class="row"><button class="btn primary" data-start>${tr('원정 시작')}</button><button class="btn" data-daily title="${esc(tr('오늘은 모두가 같은 지도·같은 카드로 겨룹니다 (난이도 0, 기본 규칙)'))}">📅 ${tr('오늘의 도전')} ${daily('rogue-legends').key.slice(5)}${daily('rogue-legends').best() != null ? ` · ${tr('최고')} ${daily('rogue-legends').best()}` : ''}</button>${saved && !saved.done ? `<button class="btn" data-resume>${tr('이어 하기')}</button>` : ''}<button class="btn" data-lang>${getLang() === 'en' ? '한국어' : 'English'}</button><button class="btn" data-shop>🛒 ${tr('PP 상점')}</button></div>
    ${hist.length ? `<p class="note">${tr('플레이 기록 {n}판 · 승리 {w}', { n: hist.length, w: hist.filter((h) => h.won).length })} · <button class="btn" data-export>${tr('기록 내보내기 (JSON)')}</button></p>` : ''}
    <p class="note">${tr('두 개의 탑(각 13층)을 올라 잿불 거상과 심연의 조수룡을 쓰러뜨리세요 · 카드 숫자키 1–9 · Tab 대상 · E 턴 종료 · D 덱 보기 · M 음악')}<br/>${tr('비약(🧪)은 전투 중 에너지 없이 마십니다: Z · X · C · 뽑을 카드 A · 버린 카드 S 로 더미 확인')}<br/>${tr('모든 원정은 행동 기록으로 저장되고, 같은 기록으로 결과를 다시 계산해 확인할 수 있습니다.')}</p>
  </div></div>`;
}
function bindTitle() {
  $('[data-shop]').onclick = () => shop.open();
  document.querySelectorAll('[data-hero]').forEach((b) => (b.onclick = () => { pickHero = b.dataset.hero; render(); }));
  document.querySelectorAll('[data-level]').forEach((b) => (b.onclick = () => { pickLevel = +b.dataset.level; render(); }));
  document.querySelectorAll('[data-variant]').forEach((b) => (b.onclick = () => { pickVariant = b.dataset.variant; if (pickVariant !== 'classic') pickLevel = 0; render(); }));
  $('[data-start]').onclick = () => startRun(pickHero, pickLevel, null, pickVariant);
  $('[data-daily]').onclick = () => { const d = daily('rogue-legends'); startRun(pickHero, 0, d.seed, 'classic', d.key); };
  const r = $('[data-resume]'); if (r) r.onclick = () => { if (resume()) render(); };
  $('[data-lang]').onclick = () => { setLang(getLang() === 'en' ? 'ko' : 'en'); render(); };
  const ex = $('[data-export]');
  if (ex) ex.onclick = () => {   // a file the tester sends back; tools/playtest-report.mjs reads it
    const blob = new Blob([JSON.stringify({ game: 'rogue-legends', exported: new Date().toISOString(), lang: getLang(), runs: store.get(HISTORY) || [] }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `rogue-legends-playtest-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}

function topHtml() {
  const H = HEROES[S.hero], hp = S.combat ? S.combat.P.hp : S.hp;
  return `<span class="hero" style="color:${H.color}">${H.name}</span>
    <span class="stat">❤️ <b>${Math.max(0, hp)}/${S.maxHp}</b></span><span class="stat">🪙 <b>${S.gold}</b></span>
    <span class="stat">${tr('{a}막', { a: S.act + 1 })} <b>${tr('{f}/{n}층', { f: Math.max(1, S.floor + 1), n: FLOORS })}</b></span><span class="stat">${tr('난이도')} <b>${S.level}</b></span>${S.variant !== 'classic' ? `<span class="stat"><b>${tr(VARIANT_NAME[S.variant])}</b></span>` : ''}
    <span class="relics">${S.relics.map((r) => `<span class="relic" data-tip="${esc(relicName(r, RELICS[r].name))}\n${esc(relicText(r, RELICS[r].text))}">${RELIC_ICON[r]}</span>`).join('')}</span>
    ${S.combat ? '' : `<span class="relics belt" aria-label="${esc(tr('비약'))}">${beltHtml(false)}</span>`}
    <span class="grow"></span><button class="btn" data-music title="M">${musicOn() ? '🔊' : '🔇'}</button><button class="btn" data-deck>${tr('덱 {n}', { n: S.deck.length })}</button><button class="btn danger" data-quit>${S.result ? tr('처음으로') : tr('포기')}</button>`;
}

// map
function walked() { return S.path; }
function mapHtml() {
  const rows = FLOORS - 1, W = 7, cx = (x) => 50 + x * 76, cy = (f) => 40 + (rows - f) * 70;
  const pos = (k) => (k === 'boss' ? [cx(3), 40 - 10] : [cx(S.map[k].x), cy(S.map[k].f)]);
  const path = walked(), can = new Set(choices(S)); let edges = '', nodes = '';
  for (const [k, n] of Object.entries(S.map)) for (const nk of n.next) {
    const [x1, y1] = pos(k), [x2, y2] = pos(nk), w = path.includes(k) && path.includes(nk) && path.indexOf(nk) === path.indexOf(k) + 1;
    edges += `<line class="medge ${w ? 'walked' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  for (const [k, n] of Object.entries(S.map)) {
    const [x, y] = pos(k), r = k === 'boss' ? 30 : 22;
    nodes += `<g class="mnode ${can.has(k) ? 'can' : ''} ${path.includes(k) ? 'done' : ''} ${S.node === k ? 'here' : ''}" data-node="${k}">
      <circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y}">${NODE_ICON[n.type]}</text></g>`;
  }
  return `<div class="mapWrap"><svg viewBox="0 0 ${50 * 2 + (W - 1) * 76} ${cy(0) + 50}">${edges}${nodes}</svg></div>
    <div class="legend">${tr('⚔️ 전투 · 💀 정예 · 🔥 모닥불 · 🪙 상점')}<br/>${tr('❔ 사건 · 🎁 보물 · 👑 보스 — 빛나는 칸으로 이동')}</div>`;
}
function bindMap() {
  document.querySelectorAll('.mnode.can').forEach((g) => (g.onclick = () => act({ a: 'go', k: g.dataset.node })));
  const here = document.querySelector('.mnode.can') || document.querySelector('.mnode.here');
  if (here) here.scrollIntoView({ block: 'center' });
}

// combat
// Flask belt. In combat the flasks are buttons (data-flask = belt slot); elsewhere they are a read-only row in the top bar.
const FLASK_ICON = { fire: '💥', iron: '🛡️', vigor: '⚡', mend: '💚', haze: '🌫️', sight: '👁️' };
function beltHtml(live) {
  let h = '';
  for (let i = 0; i < FLASK_SLOTS; i++) {
    const id = S.flasks[i], F = id && FLASKS[id];
    if (!F) { h += `<span class="flask empty" data-tip="${esc(tr('빈 비약 칸'))}">·</span>`; continue; }
    const tip = `${esc(tr(F.name))}\n${esc(tr(F.text))}${live ? `\n${esc(tr('에너지 없이 사용 · 키 {k}', { k: 'ZXC'[i] }))}` : ''}`;
    h += live ? `<button class="flask f-${id}" data-flask="${i}" data-tip="${tip}" aria-label="${esc(tr(F.name))}">${FLASK_ICON[id]}<i>${'ZXC'[i]}</i></button>`
      : `<span class="flask f-${id}" data-tip="${tip}">${FLASK_ICON[id]}</span>`;
  }
  return h;
}
function useFlask(s) {
  if (!S || S.phase !== 'combat' || overlay) return;
  const id = S.flasks[s]; if (!id) return;
  const opts = flaskActions(S).filter((x) => x.a === 'flask' && x.s === s); if (!opts.length) return;
  act(opts.find((x) => x.t === target) || opts[0]);
}
/** Draw / discard / exhaust pile viewer. The draw pile is shown sorted, so the order of the next draws stays hidden. */
function showPile(kind) {
  const c = S.combat; if (!c) return;
  const list = (kind === 'draw' ? c.draw.slice().sort() : kind === 'discard' ? c.discard.slice() : c.exhaust.slice());
  const name = kind === 'draw' ? tr('뽑을 카드') : kind === 'discard' ? tr('버린 카드') : tr('소멸한 카드');
  const o = panel(`<h2>${name} (${list.length})</h2>${kind === 'draw' ? `<p class="lead">${tr('이름순으로 보여 줍니다 — 뽑히는 순서는 알 수 없습니다.')}</p>` : ''}
    <div class="deckGrid">${list.map((id) => cardHtml(id)).join('') || `<p class="lead">${tr('비어 있습니다')}</p>`}</div><div class="actions"><button class="btn" data-close>${tr('닫기')}</button></div>`);
  o.querySelector('[data-close]').onclick = () => render();
  applyFocus();
}

function intentOf(e, inc) {
  const m = e.intent; if (!m) return '';
  if (m.t === 'atk' || m.t === 'atkdeb') {
    const d = inc ? inc.hit : 0;   // logic.incoming(): the damage this hit will really do when the turn ends
    return `<div class="intent atk" data-tip="${tr('공격')}${m.hits ? ` ${tr('{n}회', { n: m.hits })}` : ''}${m.st ? ` + ${stLabel(m.st)} ${m.k}` : ''}">⚔️ ${Math.max(0, d)}${m.hits ? `×${m.hits}` : ''}${m.st ? ' ✦' : ''}</div>`;
  }
  if (m.t === 'drain') { const d = inc ? inc.hit : 0;
    return `<div class="intent atk" data-tip="${tr('흡혈 공격 — 준 피해만큼 회복')}">🩸 ${Math.max(0, d)}</div>`; }
  if (m.t === 'def') return `<div class="intent def" data-tip="${tr('방어 {n}', { n: m.n })}">🛡️ ${m.n}</div>`;
  if (m.t === 'buff') return `<div class="intent buff" data-tip="${stLabel(m.st)} +${m.n}">⬆️ ${stLabel(m.st)}</div>`;
  return `<div class="intent debuff" data-tip="${tr('당신에게 {s} {n}', { s: stLabel(m.st), n: m.n })}">🌀 ${stLabel(m.st)}</div>`;
}
const stsHtml = (o) => Object.entries(o.st).map(([k, v]) => `<span class="st" data-tip="${esc(stTip(k))}">${stLabel(k)} ${v}</span>`).join('');
const bar = (o) => `<div class="bar"><i style="width:${Math.max(0, (100 * o.hp) / o.maxHp)}%"></i><span>${Math.max(0, o.hp)} / ${o.maxHp}</span></div>`;

function cardHtml(id, i = -1, opts = {}) {
  const d = cardDef(id), H = d.hero ? HEROES[d.hero].color : '#9aa3ad';
  const off = opts.off ? 'off' : '', type = tr({ attack: '공격', skill: '기술', power: '능력' }[d.type]);
  return `<div class="card ${off} ${d.upgraded ? 'up' : ''} ${armed === i && i >= 0 ? 'armed' : ''}" style="--cc:${H}" ${i >= 0 ? `data-card="${i}"` : ''} ${opts.attr || ''}>
    <div class="cost">${d.cost}</div>${opts.swell ? `<div class="swell" title="${esc(tr('밀물: 피해·방어 +{n}', { n: opts.swell * SWELL }))}">+${opts.swell * SWELL}</div>` : ''}<div class="cname">${esc(cardName(id, d))}</div><div class="cart">${CARD_ICON[cardIcon(d)](H)}</div>
    <div class="ctype">${type}${d.exhaust ? tr(' · 소멸') : ''}</div><div class="ctext">${esc(cardText(id, d))}</div>${i >= 0 && i < 9 ? `<span class="key">${i + 1}</span>` : ''}</div>`;
}

function combatHtml() {
  const c = S.combat, P = c.P, inc = incoming(S);
  const threat = inc.total > 0 ? `<div class="intent incoming ${inc.lethal ? 'lethal' : inc.loss ? 'atk' : 'def'}" data-tip="${esc(tr('지금 턴을 끝내면: 적의 공격 합계 {t}, 방어로 {b} 막고 체력 {l} 잃음', { t: inc.total, b: inc.blocked, l: inc.loss }))}">⚔️ ${inc.total} → ${inc.lethal ? `☠️ ${tr('치명상')}` : inc.loss ? `❤️ −${inc.loss}` : `🛡️ ${tr('모두 막음')}`}</div>` : '';
  const enemies = c.enemies.map((e, i) => `<div class="unit enemy ${e.hp <= 0 ? 'dead' : ''} ${i === target ? 'target' : ''}" data-enemy="${i}" id="u-${e.id}">
      ${intentOf(e, inc.per[i])}${e.block ? `<div class="blockPip"><b>${e.block}</b></div>` : ''}${ENEMY_ART[ENEMIES[e.kind].art]()}
      <div class="name">${esc(enemyName(e.kind, e.name))}${ENEMIES[e.kind].elite ? tr(' · 정예') : ENEMIES[e.kind].boss ? tr(' · 보스') : ''}</div>${bar(e)}<div class="sts">${stsHtml(e)}</div></div>`).join('');
  const hand = c.hand.map((id, i) => cardHtml(id, i, { off: cardDef(id).cost > c.energy, swell: S.variant === 'tide' ? c.swell[i] || 0 : 0 })).join('');
  return `<div class="combat">
    <div class="field">
      <div class="unit" id="u-p">${threat}${P.block ? `<div class="blockPip"><b>${P.block}</b></div>` : ''}<span class="heroArt hero-${S.hero}">${HERO_ART[S.hero]()}</span><div class="name">${HEROES[S.hero].name}</div>${bar({ hp: P.hp, maxHp: S.maxHp })}<div class="sts">${stsHtml(P)}</div></div>
      <div style="display:flex;gap:3vw">${enemies}</div>
    </div>
    ${armed >= 0 ? `<div class="hint">${tr('대상을 고르세요 (클릭 · Tab 후 같은 숫자키) · Esc 취소')}</div>` : ''}
    <div class="dock">
      <div class="pile"><div class="belt live">${beltHtml(true)}</div><div class="energy" title="${tr('에너지')}">${c.energy}</div>${S.variant === 'echo' ? `<div class="echo">${tr('메아리까지 {n}장', { n: ECHO_EVERY - (c.played % ECHO_EVERY) })}</div>` : ''}<button class="pileBtn" data-pile="draw" title="A">${tr('뽑을 카드')} <b>${c.draw.length}</b></button></div>
      <div class="hand">${hand}</div>
      <div class="pile"><button class="btn primary endTurn" data-end>${tr('턴 종료 (E)')}</button><button class="pileBtn" data-pile="discard" title="S">${tr('버린 카드')} <b>${c.discard.length}</b></button>${c.exhaust.length ? `<button class="pileBtn" data-pile="exhaust">${tr('소멸 {n}', { n: c.exhaust.length })}</button>` : ''}</div>
    </div></div>`;
}
function bindCombat() {
  document.querySelectorAll('[data-card]').forEach((el) => (el.onclick = () => playCard(+el.dataset.card)));
  document.querySelectorAll('[data-enemy]').forEach((el) => (el.onclick = () => { target = +el.dataset.enemy; if (armed >= 0) playCard(armed, true); else render(); }));
  $('[data-end]').onclick = () => act({ a: 'end' });
  document.querySelectorAll('[data-flask]').forEach((el) => (el.onclick = () => useFlask(+el.dataset.flask)));
  document.querySelectorAll('[data-pile]').forEach((el) => (el.onclick = () => showPile(el.dataset.pile)));
}
function playCard(i, confirmTarget = false) {
  const c = S.combat, id = c.hand[i]; if (id == null) return;
  const d = cardDef(id); if (d.cost > c.energy) { toast(tr('에너지가 부족합니다')); return; }
  if (d.target !== 'enemy') { act({ a: 'play', i, t: -1 }); return; }
  const live = c.enemies.map((e, k) => (e.hp > 0 ? k : -1)).filter((k) => k >= 0);
  if (live.length === 1) { act({ a: 'play', i, t: live[0] }); return; }
  if (confirmTarget || armed === i) { act({ a: 'play', i, t: live.includes(target) ? target : live[0] }); return; }
  armed = i; render();
}

function showFx(fx, beforeHp) {
  for (const f of fx) {
    const el = document.getElementById('u-' + f.who); if (!el) continue;
    const span = document.createElement('div');
    if (f.heal != null && !f.heal) continue;
    span.className = 'float ' + (f.burn ? 'burn' : f.rot ? 'rot' : f.n ? 'dmg' : 'blk');
    span.textContent = f.heal ? `+${f.heal}` : f.n ? `-${f.n}` : f.blocked ? `🛡 ${f.blocked}` : '0';
    el.appendChild(span); setTimeout(() => span.remove(), 900);
    if (f.n) { el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
  }
  if (fx.some((f) => f.n && f.who !== 'p')) sfx(fx.some((f) => f.burn) ? 'burn' : 'hit');
  if (S.combat && S.combat.P.hp < beforeHp) sfx('hit'); else if (fx.some((f) => f.blocked && f.who === 'p')) sfx('block');
}

// ------------------------------------------------------------ VFX (shared engine; reads state only)
const centre = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, screen: true }; };
/** Where every unit is on screen and how it stands, taken just before a rule step (dead / finished units leave the DOM after it). */
function fxBefore() {
  if (!S) return null;
  const c = S.combat;
  if (!c) return { hp: S.hp };
  return { hp: c.P.hp, block: c.P.block, combat: c, p: centre($('#u-p')),
    enemies: c.enemies.map((e) => ({ e, hp: e.hp, at: centre(document.getElementById('u-' + e.id)), boss: !!ENEMIES[e.kind].boss, elite: !!ENEMIES[e.kind].elite })) };
}
function fxAfter(pre) {
  if (!pre || !S) return;
  const c = pre.combat, live = c && S.combat === c;
  if (!c) {   // out of combat: campfire rest / events that heal
    if (S.hp > pre.hp && !S.combat) fx.heal($('#top .stat'), S.hp - pre.hp);
    return;
  }
  const spot = (who) => (live && document.getElementById('u-' + who)) || (who === 'p' ? pre.p : pre.enemies.find((x) => x.e.id === who)?.at);
  for (const f of c.fx) {
    const t = spot(f.who); if (!t) continue;
    if (f.echo) fx.burst(t, 'energy', { count: 0.6 });
    else if (f.n > 0) fx.hit(t, { type: f.n >= 20 ? 'heavy' : f.burn || f.rot || f.thorns ? 'light' : 'normal', element: f.burn ? 'fire' : f.rot ? 'poison' : undefined, color: f.who === 'p' ? '#ff6a5a' : undefined });
    else if (f.blocked) fx.burst(t, 'spark', { count: 0.5, color: '#63b4e6' });
  }
  for (const x of pre.enemies) if (x.hp > 0 && x.e.hp <= 0 && x.at) {
    if (x.boss) fx.bossDefeat(x.at, { radius: 70 });
    else fx.death(x.at, { type: 'enemy', color: x.elite ? '#b58cff' : '#ff6a5a' });
  }
  if (live) {
    if (c.P.hp > pre.hp) fx.heal($('#u-p'), c.P.hp - pre.hp);
    if (c.P.block > pre.block) fx.burst($('#u-p'), 'spark', { count: 0.6, color: '#63b4e6' });
  } else if (S.result && !S.result.won) fx.death(pre.p, { type: 'player' });
  else if (S.phase === 'reward' && S.reward) {   // combat won → reward panel
    // act clear: a burst on the panel heading (it already names the act); otherwise the gold popup
    if (S.reward.actClear) fx.levelUp($('#overlay .panel h2'), { text: '' });
    else if (S.reward.gold) fx.reward(null, tr('골드 +{n}', { n: S.reward.gold }));
  }
}

// panels
function closeOverlay() { const o = $('#overlay'); o.hidden = true; o.innerHTML = ''; overlay = null; }
function panel(html) { const o = $('#overlay'); o.hidden = false; o.innerHTML = `<div class="panel">${html}</div>`; overlay = o; return o; }
function openPanel() {
  if (S.phase === 'reward') {
    const R = S.reward;
    const o = panel(`<h2>${R.actClear ? tr('{h} — {a}막 돌파! {b}막의 탑이 열린다', { h: HEROES[S.hero].name, a: R.actClear, b: R.actClear + 1 }) : R.cards.length ? tr('승리!') : tr('보물')}</h2>${R.actClear ? `<p class="lead">${tr('잃은 체력의 60%를 회복했습니다.')}</p>` : ''}<p class="lead">${R.gold ? tr('골드 +{n}', { n: R.gold }) : ''}${R.relic ? `${tr(' · 유물: ')}<b>${esc(relicName(R.relic, RELICS[R.relic].name))}</b> — ${esc(relicText(R.relic, RELICS[R.relic].text))}` : ''}</p>
      ${R.flask ? `<p class="lead flaskLine"><span class="flask f-${R.flask.id}">${FLASK_ICON[R.flask.id]}</span> ${R.flask.kept ? tr('비약 획득: ') : tr('비약 칸이 가득 차서 두고 갑니다: ')}<b>${esc(tr(FLASKS[R.flask.id].name))}</b> — ${esc(tr(FLASKS[R.flask.id].text))}</p>` : ''}
      ${R.cards.length ? `<p class="lead">${tr('덱에 넣을 카드 1장을 고르세요.')}</p><div class="row">${R.cards.map((id, i) => cardHtml(id, -1, { attr: `data-take="${i}"` })).join('')}</div>` : ''}
      <div class="actions"><button class="btn" data-skip>${R.cards.length ? tr('건너뛰기') : tr('계속')}</button></div>`);
    o.querySelectorAll('[data-take]').forEach((el) => (el.onclick = () => act({ a: 'take', i: +el.dataset.take })));
    o.querySelector('[data-skip]').onclick = () => act({ a: 'skip' });
  } else if (S.phase === 'rest') {
    const o = panel(`<h2>${tr('모닥불')}</h2><p class="lead">${tr('잠시 숨을 돌립니다.')}</p><div class="opts">
      <button class="btn" data-o="heal">${tr('🔥 쉬기 — 체력 {n} 회복', { n: Math.round(S.maxHp * 0.3) })}</button><button class="btn" data-o="smith">${tr('⚒️ 벼리기 — 카드 1장 강화')}</button></div>`);
    o.querySelectorAll('[data-o]').forEach((el) => (el.onclick = () => act({ a: 'rest', o: el.dataset.o })));
  } else if (S.phase === 'shop') {
    const sh = S.shop;
    const o = panel(`<h2>${tr('떠돌이 상인')}</h2><p class="lead">${tr('가진 골드 {n}', { n: S.gold })}</p>
      <div class="row">${sh.cards.map((c, i) => (c ? `<div>${cardHtml(c.id, -1, { attr: `data-buy="${i}"`, off: S.gold < c.price })}<div class="price">🪙 ${c.price}</div></div>` : '')).join('')}</div>
      <div class="opts">${sh.relic ? `<button class="btn" data-buy="-1" ${S.gold < sh.relic.price ? 'disabled' : ''}>${RELIC_ICON[sh.relic.id]} ${esc(relicName(sh.relic.id, RELICS[sh.relic.id].name))} — ${esc(relicText(sh.relic.id, RELICS[sh.relic.id].text))} · 🪙 ${sh.relic.price}</button>` : ''}
      ${sh.flask ? `<button class="btn" data-buyflask ${flaskActions(S).length ? '' : 'disabled'}>${FLASK_ICON[sh.flask.id]} ${esc(tr(FLASKS[sh.flask.id].name))} — ${esc(tr(FLASKS[sh.flask.id].text))} · 🪙 ${sh.flask.price}${S.flasks.length >= FLASK_SLOTS ? ` (${tr('비약 칸 가득')})` : ''}</button>` : ''}
      <button class="btn" data-remove ${sh.removed || S.gold < sh.removePrice || S.deck.length <= 5 ? 'disabled' : ''}>${tr('✂️ 카드 1장 제거 · 🪙 {n}', { n: sh.removePrice })}</button></div>
      <div class="actions"><button class="btn primary" data-leave>${tr('떠나기')}</button></div>`);
    o.querySelectorAll('[data-buy]').forEach((el) => (el.onclick = () => { const i = +el.dataset.buy; if (i >= 0 && S.gold < sh.cards[i].price) return toast(tr('골드가 부족합니다')); act({ a: 'buy', i }); }));
    o.querySelector('[data-remove]').onclick = () => act({ a: 'remove' });
    const bf = o.querySelector('[data-buyflask]'); if (bf) bf.onclick = () => act({ a: 'buyflask' });
    o.querySelector('[data-leave]').onclick = () => act({ a: 'leave' });
  } else if (S.phase === 'event') {
    const E = eventText(S.event, EVENT_TEXT[S.event]);
    const o = panel(`<h2>${esc(E.name)}</h2><p class="lead">${esc(E.text)}</p><div class="opts">${E.options.map((t, i) => `<button class="btn" data-opt="${i}" ${S.event === 'smith' && i === 1 && S.gold < 40 ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div>`);
    o.querySelectorAll('[data-opt]').forEach((el) => (el.onclick = () => act({ a: 'opt', i: +el.dataset.opt })));
  } else if (S.phase === 'pick') {
    const up = S.pickFor === 'upgrade', ok = new Set(legal(S).filter((x) => x.a === 'pick').map((x) => x.i));
    const o = panel(`<h2>${up ? tr('강화할 카드') : tr('제거할 카드')}</h2><p class="lead">${up ? tr('강화하면 수치가 오르거나 비용이 줄어듭니다.') : tr('덱이 얇을수록 좋은 카드를 자주 뽑습니다.')}</p>
      <div class="deckGrid">${S.deck.map((id, i) => cardHtml(id, -1, { attr: ok.has(i) ? `data-pick="${i}"` : '', off: !ok.has(i) })).join('')}</div>
      <div class="actions"><button class="btn" data-cancel>${tr('취소')}</button></div>`);
    o.querySelectorAll('[data-pick]').forEach((el) => (el.onclick = () => act({ a: 'pick', i: +el.dataset.pick })));
    o.querySelector('[data-cancel]').onclick = () => act({ a: 'cancel' });
  } else if (S.result) {
    const r = S.result, g = grade(S);
    const o = panel(`<div class="end"><h2>${r.won ? tr('두 탑을 모두 정복했다!') : tr('원정 실패')}</h2><div class="big" style="color:${r.won ? 'var(--gold)' : 'var(--blood)'}">${g}</div>
      <table><tr><td>${tr('도달한 층')}</td><td>${tr('{a}막 {f}층 (전체 {d} / {n})', { a: r.act, f: r.floor + 1, d: r.depth + 1, n: FLOORS * ACTS })}</td></tr><tr><td>${tr('처치')}</td><td>${tr('{k} (정예 {e})', { k: r.kills, e: r.elites })}</td></tr>
      <tr><td>${tr('턴')}</td><td>${r.turns}</td></tr><tr><td>${tr('마신 비약')}</td><td>${S.flasksUsed || 0}</td></tr><tr><td>${tr('남은 체력')}</td><td>${r.hp} / ${r.maxHp}</td></tr><tr><td>${tr('점수')}</td><td>${r.score}${r.newBest ? tr(' · 최고 기록!') : ''}</td></tr>${run.daily ? `<tr><td>${tr('오늘의 도전')} ${run.daily.slice(5)}</td><td>${tr('오늘 최고')} ${r.dailyTop ?? r.score}${r.dailyBest ? tr(' · 갱신!') : ''}</td></tr>` : ''}
      ${portal.embedded && r.rp ? `<tr><td>${tr('포털 보상')}</td><td>+${r.rp} RP</td></tr>` : ''}</table>
      <p class="lead">${tr('이 원정의 행동 {n}개가 저장되었고, 같은 기록으로 결과를 다시 계산해 확인할 수 있습니다.', { n: run.tokens.length })}</p>
      ${r.unranked ? `<p class="lead">${tr('부활의 깃털을 쓴 연습 원정이라 순위·포인트에 들어가지 않습니다.')}</p>` : ''}
      <div class="actions" style="justify-content:center">${!r.won && canRevive(S) && shop.count(FEATHER) ? `<button class="btn" data-revive>🪶 ${tr('부활의 깃털 쓰기 ({n}개) — 이 원정은 연습이 됩니다', { n: shop.count(FEATHER) })}</button>` : !r.won && canRevive(S) && portal.embedded ? `<button class="btn" data-shop2>🪶 ${tr('부활의 깃털 (상점)')}</button>` : ''}<button class="btn primary" data-again>${tr('새 원정')}</button></div></div>`);
    o.querySelector('[data-again]').onclick = () => { store.set(SAVE, null); S = null; render(); };
    const rv = o.querySelector('[data-revive]'); if (rv) rv.onclick = () => revive();
    const s2 = o.querySelector('[data-shop2]'); if (s2) s2.onclick = () => shop.open();
  }
}
function showDeck() {
  const o = panel(`<h2>${tr('덱 ({n})', { n: S.deck.length })}</h2><div class="deckGrid">${S.deck.slice().sort().map((id) => cardHtml(id)).join('')}</div><div class="actions"><button class="btn" data-close>${tr('닫기')}</button></div>`);
  o.querySelector('[data-close]').onclick = () => render();
  applyFocus();
}
let toastT = 0;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (el.hidden = true), 1400); }

// ------------------------------------------------------------ keys
addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && S) { toggleMusic(); render(); } });
addEventListener('keydown', (e) => {
  if (!S || S.phase !== 'combat' || overlay) { if (e.key === 'Escape' && overlay && S && S.phase === 'combat') render(); return; }
  const c = S.combat;
  if (/^[1-9]$/.test(e.key)) { const i = +e.key - 1; if (armed === i) playCard(i, true); else if (i < c.hand.length) playCard(i); }
  else if (e.key === 'Tab') { e.preventDefault(); const live = c.enemies.map((x, k) => (x.hp > 0 ? k : -1)).filter((k) => k >= 0); target = live[(live.indexOf(target) + 1) % live.length]; render(); }
  else if (e.key === 'e' || e.key === 'E') act({ a: 'end' });
  else if (e.key === 'd' || e.key === 'D') showDeck();
  else if ('zxc'.includes(e.key.toLowerCase()) && e.key.length === 1) useFlask('zxc'.indexOf(e.key.toLowerCase()));
  else if (e.key === 'a' || e.key === 'A') showPile('draw');
  else if (e.key === 's' || e.key === 'S') showPile('discard');
  else if (e.key === 'Escape') { armed = -1; render(); }
});

// ------------------------------------------------------------ gamepad (Gamepad API; standard mapping)
let gpOn = false, gpIndex = 0, gpPrev = [], gpRepeat = 0;
function focusables() {
  const sel = overlay
    ? '#overlay [data-take], #overlay [data-o], #overlay [data-buy]:not([disabled]):not(.off), #overlay [data-remove]:not([disabled]), #overlay [data-buyflask]:not([disabled]), #overlay [data-opt]:not([disabled]), #overlay [data-pick], #overlay [data-skip], #overlay [data-leave], #overlay [data-cancel], #overlay [data-again], #overlay [data-revive], #overlay [data-shop2], #overlay [data-close]'
    : !S ? '[data-hero], [data-level], [data-start], [data-daily], [data-resume], [data-lang]'
    : S.phase === 'map' ? '.mnode.can' : S.phase === 'combat' ? '[data-card], [data-end], [data-flask]' : '';
  return sel ? [...document.querySelectorAll(sel)] : [];
}
function applyFocus() {
  document.querySelectorAll('.gp').forEach((el) => el.classList.remove('gp'));
  if (!gpOn) return;
  const list = focusables(); if (!list.length) return;
  gpIndex = Math.max(0, Math.min(list.length - 1, gpIndex));
  list[gpIndex].classList.add('gp');
  if (list[gpIndex].scrollIntoView) list[gpIndex].scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function gpPress(b) {
  const list = focusables();
  if (b === 'next' || b === 'prev') { gpIndex = (gpIndex + (b === 'next' ? 1 : -1) + list.length) % Math.max(1, list.length); applyFocus(); return; }
  if (b === 'a') { const el = list[gpIndex]; if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
  if (b === 'b') { if (overlay && S && S.phase === 'combat') render(); else if (armed >= 0) { armed = -1; render(); } else if (overlay && S && S.phase === 'pick') act({ a: 'cancel' }); return; }
  if (!S || S.phase !== 'combat' || overlay) return;
  if (b === 'x') act({ a: 'end' });
  else if (b === 'y') showDeck();
  else if (b === 'lb' || b === 'rb') { const c = S.combat, live = c.enemies.map((x, k) => (x.hp > 0 ? k : -1)).filter((k) => k >= 0); target = live[(live.indexOf(target) + (b === 'rb' ? 1 : live.length - 1)) % live.length]; render(); }
}
function pollPad(t) {
  requestAnimationFrame(pollPad);
  const pad = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null; if (!pad) return;
  const down = pad.buttons.map((x) => x.pressed), ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
  const was = (i) => gpPrev[i], now = (i) => down[i] && !was(i);
  if (!gpOn && down.some(Boolean)) { gpOn = true; applyFocus(); }
  const dir = down[15] || down[13] || ax > 0.6 || ay > 0.6 ? 'next' : down[14] || down[12] || ax < -0.6 || ay < -0.6 ? 'prev' : null;
  if (dir && t > gpRepeat) { gpPress(dir); gpRepeat = t + (gpPrev.dir === dir ? 140 : 260); }
  if (!dir) gpRepeat = 0;
  if (now(0)) gpPress('a'); if (now(1)) gpPress('b'); if (now(2)) gpPress('x'); if (now(3)) gpPress('y'); if (now(4)) gpPress('lb'); if (now(5)) gpPress('rb');
  gpPrev = down; gpPrev.dir = dir;
}
requestAnimationFrame(pollPad);
addEventListener('mousemove', () => { if (gpOn) { gpOn = false; applyFocus(); } });

// boot: ?seed=123&hero=arcanist&level=1 starts a fixed run (shareable daily seeds / tests)
const q = new URLSearchParams(location.search);
if (q.get('seed')) { pickHero = HEROES[q.get('hero')] ? q.get('hero') : 'warden'; startRun(pickHero, Math.min(2, Math.max(0, +q.get('level') || 0)), +q.get('seed')); }
else render();
