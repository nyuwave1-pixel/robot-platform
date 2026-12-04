// HEARTHVALE — browser side: DOM UI over the rules in ./logic.js. Every click becomes an action token (apply), so the
// finished season is a replay proof for BIT PARK (verify.js) and the RP grade for airobotphysical.com (portal.js).
// PP items (docs/game-dev/PORTAL_ECONOMY.md) are bought through the portal; they are cosmetic or an unranked mode.
import { newGame, apply, canDo, CROPS, CROP_IDS, VILLAGERS, VILLAGER_IDS, LEVEL_RULES, DAYS, PLOTS, COLS, FESTIVAL, PERK_HEARTS, MAX_HEARTS,
  maxEnergy, tillCost, seedPrice, waterCost, weatherToday, townOpen, ripe, score, grade, RULES_VERSION } from './logic.js';
import { LEVELS } from './levels.js';
import { createPortal } from './portal.js';
import { createSfx } from './sfx.js';
import { daily } from './daily.js';
import { createCloud } from './cloud.js';
import { tr, getLang, setLang, crop, villager, logLine } from './i18n.js';
import { createFx } from './fx.js';
const sfx = createSfx('hearthvale');   // M: mute
// Gentle, presentation-only FX overlay (shared engine, ./fx.js): soil dust, water drops, harvest sparkle, coin popups,
// hearts, a friendship "level up" and a dusk tint on sleep. No shake is used, so there is no shake target; the farm DOM is
// re-rendered after every action, so positions are read from the clicked element *before* render (screen px).
const fx = createFx({ slug: 'hearthvale', toggle: { css: 'right:8px;bottom:8px' } });

const SLUG = 'hearthvale', SAVE = 'hearthvale.season', OWNED = 'hearthvale.owned';
const portal = createPortal(SLUG); portal.captureErrors('hearthvale');
const cloud = createCloud(portal, SLUG, [SAVE, 'hearthvale.daily']);   // season in progress + today's best follow the account
let cur = { unit: 'P', name: 'PP' };   // the portal's own name and unit for its points (never hard-coded)
const $ = (s) => document.querySelector(s), app = $('#app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WEATHER = { sun: ['☀️', '맑음'], rain: ['🌧️', '비 — 심은 밭이 저절로 젖음'], storm: ['⛈️', '폭풍 — 마을이 문을 닫음'] };
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

let shopMsg = '', S = null, tool = 'water', ranked = true, started = 0, items = null, wallet = null, dailyKey = null;
let owned = new Set(store.get(OWNED) || []);   // what the portal last said we own (cosmetics keep working offline)

// ------------------------------------------------------------ portal shop
async function refreshShop() {
  const list = await portal.items();
  if (list) { items = list; owned = new Set(list.filter((i) => i.owned).map((i) => i.id)); store.set(OWNED, [...owned]); }
  [wallet, cur] = await Promise.all([portal.wallet(), portal.currency()]);
  applyCosmetics();
}
function applyCosmetics() { document.body.classList.toggle('sakura', owned.has('hearthvale-theme-sakura')); }
async function buy(id) {
  const say = (t) => { shopMsg = t; const m = $('#shop-msg'); if (m) m.textContent = t; };
  say(tr('포털 확인 창을 기다리는 중…'));
  try { await portal.buy(id); await refreshShop(); say(tr('구매 완료! ') + tr(CATALOG.find((c) => c.id === id)?.name || '')); } catch (e) {
    const why = { not_signed_in: 'BIT PARK에 로그인해야 합니다', insufficient_funds: 'PP가 부족합니다', already_owned: '이미 가지고 있습니다', cancelled: '구매를 취소했습니다',
      item_unavailable: '지금은 판매하지 않는 아이템입니다', unknown_call: '이 포털은 아직 게임 상점을 지원하지 않습니다', portal_timeout: '포털이 응답하지 않습니다' }[e.message];
    say(why ? tr(why) : `${tr('구매하지 못했습니다')} (${e.message})`);
  }
  if (!$('#shop').hidden) shopPanel();
}
const CATALOG = [   // the same list as game.json "items" (the portal's shop_items rows are made from it)
  { id: 'hearthvale-theme-sakura', name: '벚꽃 농장 테마', price: 300, about: '밭·집·하늘을 벚꽃 색으로 바꿉니다.' },
  { id: 'hearthvale-pet-cat', name: '고양이 친구 보리', price: 200, about: '농장에 고양이가 함께 삽니다 (점수와 무관).' },
  { id: 'hearthvale-freeplay', name: '자유 농장 모드', price: 500, about: '원하는 시드·마을로 연습. 순위·RP·PP에 들어가지 않습니다.' },
];
function shopPanel() {
  const el = $('#shop'); el.hidden = false;
  const live = items ? Object.fromEntries(items.map((i) => [i.id, i])) : null;
  el.innerHTML = `<div class="card"><h2>${esc(cur.name)} ${tr('상점')}</h2>
    <p class="dim">${live ? tr('보유 {pp} {u} · 결제는 BIT PARK 포털이 확인 창을 띄운 뒤 서버에서 처리합니다.', { pp: wallet?.PP ?? '—', u: esc(cur.unit) }) : tr(portal.embedded ? '이 포털에서는 아직 게임 상점을 쓸 수 없습니다.' : 'BIT PARK에서 이 게임을 열면 PP(포털 포인트)로 살 수 있습니다.')}
    ${tr('유료 아이템은 꾸미기·연습 모드뿐이라 순위 점수에는 영향이 없습니다.')}</p>
    ${CATALOG.map((c) => { const it = live?.[c.id], have = owned.has(c.id);
      return `<div class="item"><b>${esc(tr(c.name))}</b><span class="dim">${esc(tr(c.about))}</span><span class="price">${it ? it.price : c.price} ${esc(cur.unit)}</span>
      ${have ? `<span class="tag">${tr('보유')}</span>` : it ? `<button data-buy="${c.id}">${tr('구매')}</button>` : ''}</div>`; }).join('')}
    <p id="shop-msg" class="dim">${esc(shopMsg)}</p><button data-close>${tr('닫기')}</button></div>`;
}

// ------------------------------------------------------------ title
function title() {
  fx.clear(); S = null; const saved = store.get(SAVE);
  app.innerHTML = `<section class="title"><h1>HEARTHVALE</h1><p class="sub">${tr('28일 동안 밭을 가꾸고 마을 사람과 친해지세요. 날씨와 시세는 시즌마다 정해져 있습니다.')}</p>
    <div class="levels">${LEVELS.map((L, i) => { const R = LEVEL_RULES[L.level]; return `<button data-level="${i}"><b>${tr(R.name)}</b>
      <span>${tr('목표 {t}점 · 기력 {e} · 시작 {c}G', { t: R.target, e: R.energy, c: R.coins })}${R.water > 1 ? tr(' · 물 주기 기력 2') : ''}</span></button>`; }).join('')}</div>
    ${saved && saved.rules === RULES_VERSION ? `<button class="wide" data-resume>${tr('이어 하기 — {l} {d}일째', { l: esc(tr(LEVEL_RULES[saved.level].name)), d: saved.day })}${saved.ranked ? '' : tr(' (자유 모드)')}</button>` : ''}
    <div class="row"><button data-daily title="${tr('오늘은 모두가 같은 날씨·시세의 초원 마을에서 겨룹니다')}">📅 ${tr('오늘의 도전')} ${daily('hearthvale').key.slice(5)}${daily('hearthvale').best() != null ? ` · ${tr('최고 {n}', { n: daily('hearthvale').best() })}` : ''}</button><button data-shop>${tr('🛒 PP 상점')}</button>${owned.has('hearthvale-freeplay') ? `<button data-free>${tr('자유 농장 모드')}</button>` : ''}<button data-lang>${getLang() === 'en' ? '한국어' : 'English'}</button></div>
    <p class="dim small">${tr('점수 = 골드 + 하트 × 40 · 목표를 넘기면 BIT PARK 검증 기록, 등급(S/A/B/C)에 따라 airobotphysical RP')} · M ♪ · L ${getLang() === 'en' ? 'KO' : 'EN'}</p></section>`;
}

function start(levelIndex, seed, isRanked = true, day = null) {
  fx.clear(); const L = LEVELS[levelIndex]; ranked = isRanked; tool = 'water'; dailyKey = day;
  S = newGame({ seed, level: L.level }); S.levelIndex = levelIndex; started = Date.now();
  if (ranked) portal.levelStart(levelIndex + 1);
  render();
}
function resume() {
  fx.clear(); const v = store.get(SAVE); if (!v) return title();
  const L = LEVELS.findIndex((x) => x.level === v.level);
  S = newGame({ seed: v.seed, level: v.level }); S.levelIndex = L; ranked = v.ranked; dailyKey = v.daily || null; started = Date.now() - (v.seconds || 0) * 1000;
  try { for (const t of v.actions) { const a = decodeTok(t); apply(S, a); } } catch { return title(); }
  if (ranked) portal.levelStart(L + 1);   // the server clock restarts; the proof is the whole season either way
  render();
}
import { decode as decodeTok } from './logic.js';
function persist() { if (S && !S.result) store.set(SAVE, { rules: RULES_VERSION, seed: S.seed, level: S.level, day: S.day, ranked, daily: dailyKey, actions: S.actions, seconds: (Date.now() - started) / 1000 }); }

// ------------------------------------------------------------ game screen
function act(a) {
  const why = canDo(S, a); if (why) { flash(tr(WHY[why] || why)); sfx.play('deny'); return; }
  const hearts = S.hearts[a.v], coins = S.coins, harvested = a.i != null ? S.plots[a.i]?.crop : null, at = fxSpot(a), heartsAt = a.v ? fxSpot({ a: 'hearts', v: a.v }) : null;
  apply(S, a); persist();
  sfx.play(a.v && S.hearts[a.v] > hearts ? 'heart' : { till: 'plant', plant: 'plant', water: 'water', harvest: 'harvest', sell: 'coin', sleep: 'sleep' }[a.a] || 'click');
  if (S.result) return finish();
  render();
  actFx(a, at, heartsAt, S.coins - coins, a.v ? S.hearts[a.v] - hearts : 0, a.v ? hearts : 0, harvested);
}
/** Screen position (CSS px) of the element an action came from, read before render() replaces the DOM. */
function fxSpot(a) {
  const sel = a.a === 'sell' ? `[data-sell="${a.c}"]` : a.a === 'talk' ? `[data-talk="${a.v}"]` : a.a === 'gift' ? `[data-gift="${a.v}"][data-crop="${a.c}"]`
    : a.a === 'sleep' ? '[data-sleep]' : a.a === 'hearts' ? `[data-talk="${a.v}"]` : a.i != null ? `[data-plot="${a.i}"]` : null;
  let el = sel && document.querySelector(sel); if (!el) return null;
  if (a.a === 'hearts') el = el.closest('.villager')?.querySelector('.hearts') || el;
  const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, screen: true };
}
function actFx(a, at, heartsAt, gold, gained, before, harvested) {
  if (a.a === 'till' && at) fx.burst(at, 'dust', { count: 0.4 });
  else if (a.a === 'plant' && at) fx.burst(at, 'dust', { count: 0.35, color: '#a8906a' });
  else if (a.a === 'water' && at) fx.burst(at, 'ice', { count: 0.3, speed: 0.45, color: '#7cc4ea' });
  else if (a.a === 'harvest' && at) { fx.burst(at, 'heal', { count: 0.7, color: '#f2c14e' }); fx.text(at, `+1 ${CROPS[harvested]?.icon || ''}`, { color: '#fff6c0', size: 1.1 }); }
  else if (a.a === 'sell' && gold > 0) fx.reward(at, `+${gold}G`);
  else if (a.a === 'sleep') fx.flash({ color: '#1b2340', alpha: 0.45, duration: 600 });   // a short dusk tint over the day change
  if (gained > 0 && heartsAt) {
    fx.burst(heartsAt, 'heal', { count: 0.6, color: '#e05a7a' });
    if (before < PERK_HEARTS && before + gained >= PERK_HEARTS) fx.levelUp(heartsAt, { text: `${villager(a.v)} ♥${PERK_HEARTS}` });
    else fx.text(heartsAt, `♥+${gained}`, { color: '#ff7a9a', size: 1.1 });
  }
}
const WHY = { energy: '기력이 부족합니다 — 잠자리에 드세요', coins: '골드가 부족합니다', busy: '이미 무언가 자라고 있습니다', tilled: '이미 갈아 둔 밭입니다', unripe: '아직 다 자라지 않았습니다',
  nothing: '물을 줄 작물이 없습니다', storm: '폭풍이라 마을이 문을 닫았습니다', done: '오늘은 이미 했습니다', none: '가진 것이 없습니다' };
function flash(t) { const f = $('#flash'); if (!f) return; f.textContent = t; f.classList.add('on'); clearTimeout(f._t); f._t = setTimeout(() => f.classList.remove('on'), 1800); }

function plotClick(i) {
  const p = S.plots[i];
  if (!p.tilled) return act({ a: 'till', i });
  if (ripe(p)) return act({ a: 'harvest', i });
  if (!p.crop) return CROPS[tool] ? act({ a: 'plant', i, c: tool }) : flash(tr('심을 씨앗을 고르세요'));
  return act({ a: 'water', i });
}

function render() {
  const w = weatherToday(S), tomorrow = S.day < DAYS ? S.weather[S.day] : null, prices = S.prices[S.day - 1], E = maxEnergy(S);
  const left = DAYS - S.day;
  app.innerHTML = `<header class="bar">
      <span class="day">${S.day}<small>${tr('/{n}일', { n: DAYS })}</small></span>
      <span title="${tr(WEATHER[w][1])}">${WEATHER[w][0]} ${tr(WEATHER[w][1].split(' — ')[0])}</span>
      <span class="dim">${tr('내일 {w}', { w: tomorrow ? WEATHER[tomorrow][0] : '—' })}</span>${S.day === FESTIVAL ? `<span class="tag">${tr('🎪 수확 축제 — 호박 1.5배')}</span>` : ''}
      <span class="energy" title="${tr('기력')}">${'●'.repeat(S.energy)}<i>${'●'.repeat(Math.max(0, E - S.energy))}</i></span>
      <span>💰 ${S.coins}G</span><span>${tr('점수 {s} / {t}', { s: score(S), t: LEVEL_RULES[S.level].target })}</span>${ranked ? '' : `<span class="tag">${tr('자유 모드')}</span>`}
    </header>
    <main class="main">
      <section class="farm"><h3>${tr('밭')} <small class="dim">${tr('갈기 {t} · 심기 1 · 물 {w} · 수확 1', { t: tillCost(S), w: waterCost(S) })}</small></h3>
        <div class="tools">${['water', ...CROP_IDS].map((t) => t === 'water' ? `<button class="${tool === t ? 'on' : ''}" data-tool="water">${tr('💧 물·수확')}</button>`
          : `<button class="${tool === t ? 'on' : ''}" data-tool="${t}" ${CROPS[t].days > left + 0 ? `title="${tr('이번 시즌 안에 다 자라지 않습니다')}"` : ''}>${CROPS[t].icon} ${crop(t)} ${seedPrice(S, t)}G<small>${tr('{d}일', { d: CROPS[t].days })}${CROPS[t].regrow ? tr('·{r}일마다', { r: CROPS[t].regrow }) : ''}</small></button>`).join('')}</div>
        <div class="grid" style="--cols:${COLS}">${S.plots.map((p, i) => plotView(p, i)).join('')}</div>
        ${owned.has('hearthvale-pet-cat') ? '<div class="cat" aria-hidden="true">🐈</div>' : ''}
      </section>
      <section class="town"><h3>${tr('마을')} ${townOpen(S) ? '' : `<span class="tag">${tr('폭풍 — 닫힘')}</span>`}</h3>
        <div class="market">${CROP_IDS.map((c) => `<button data-sell="${c}" ${S.inv[c] && townOpen(S) ? '' : 'disabled'}>${CROPS[c].icon} ${tr('{n}개', { n: S.inv[c] })} · ${prices[c]}G<small>${prices[c] > CROPS[c].sell ? '▲' : prices[c] < CROPS[c].sell ? '▼' : ''}${tr(' 팔기')}</small></button>`).join('')}</div>
        ${VILLAGER_IDS.map((v) => villagerView(v)).join('')}
      </section>
    </main>
    <footer class="foot"><button class="sleep" data-sleep>${tr('🌙 잠자기 (다음 날)')}</button><button data-menu>${tr('메뉴')}</button>
      <div class="log">${S.log.slice(-4).reverse().map((l) => `<div>${tr('{d}일 · ', { d: l.day })}${esc(logLine(l.msg))}</div>`).join('')}</div></footer>
    <div id="flash" class="flash"></div>`;
}
function plotView(p, i) {
  if (!p.tilled) return `<button class="plot wild" data-plot="${i}" title="${tr('갈기 (기력 {t})', { t: tillCost(S) })}">🌿</button>`;
  if (!p.crop) return `<button class="plot soil" data-plot="${i}" title="${tr('심기')}">${CROPS[tool] ? `<span class="ghost">${CROPS[tool].icon}</span>` : ''}</button>`;
  const C = CROPS[p.crop], k = Math.min(1, p.age / C.days);
  return `<button class="plot soil ${p.watered ? 'wet' : ''} ${ripe(p) ? 'ripe' : ''}" data-plot="${i}" title="${crop(p.crop)} ${p.age}/${tr('{d}일', { d: C.days })}${p.watered ? tr(' · 젖음') : ''}">
    <span class="sprout" style="--k:${k.toFixed(2)}">${ripe(p) ? C.icon : k < 0.34 ? '🌱' : k < 0.67 ? '🌿' : C.icon}</span><i style="width:${(k * 100).toFixed(0)}%"></i></button>`;
}
function villagerView(v) {
  const V = VILLAGERS[v], h = S.hearts[v], open = townOpen(S);
  const gifts = CROP_IDS.filter((c) => S.inv[c] > 0);
  return `<div class="villager"><b>${villager(v)}</b> <span class="dim">${tr(V.role)} · ${tr('{i} 좋아함', { i: CROPS[V.likes].icon })}</span>
    <div class="hearts">${'♥'.repeat(h)}<i>${'♥'.repeat(MAX_HEARTS - h)}</i></div>
    <div class="dim small">${h >= PERK_HEARTS ? '✓ ' : tr('하트 {n}개: ', { n: PERK_HEARTS })}${tr(V.perk)}</div>
    <div class="row"><button data-talk="${v}" ${open && !S.talked[v] ? '' : 'disabled'}>${tr('대화')}</button>
    ${gifts.map((c) => `<button data-gift="${v}" data-crop="${c}" ${open && !S.gifted[v] ? '' : 'disabled'}>${CROPS[c].icon} ${tr('선물')}</button>`).join('')}</div></div>`;
}

function finish() {
  store.set(SAVE, null); sfx.play(S.result.won ? 'win' : 'lose'); if (S.result.won) fx.victory(); queueMicrotask(() => cloud.push());
  const r = S.result, seconds = (Date.now() - started) / 1000, proof = { seed: S.seed, actions: S.actions.join(',') };
  let rp = 0, dBest = false, dTop = null;
  if (dailyKey) { const d = daily('hearthvale'); if (d.key === dailyKey) { dBest = d.record(r.score); dTop = d.best(); } }
  if (ranked) rp = portal.result({ level: S.levelIndex + 1, score: r.score, grade: r.grade, mode: dailyKey ? `${S.level} daily ${dailyKey}` : S.level, seconds, stars: r.grade === 'S' ? 3 : r.grade === 'A' ? 2 : 1, proof, clear: r.won });
  app.innerHTML = `<section class="title"><h1>${tr(r.won ? '풍성한 계절!' : '계절이 끝났습니다')}</h1>
    <p class="big">${tr('{n}점', { n: r.score })} <span class="grade g${r.grade}">${r.grade}</span></p>
    <p>${tr('골드 {c}G · 하트 {h}개 · 목표 {t}점 · 판매 {s}G', { c: r.coins, h: r.hearts, t: LEVEL_RULES[S.level].target, s: S.sold })}</p>
    <p class="dim">${!ranked ? tr('자유 모드 — 기록·포인트 없음') : portal.embedded ? `${r.won ? tr('BIT PARK에 검증 기록을 보냈습니다. ') : ''}${tr('등급 RP {rp}', { rp })}` : tr('포털에서 플레이하면 기록과 포인트가 쌓입니다')}</p>
    ${dailyKey ? `<p>📅 ${tr('오늘의 도전')} ${dailyKey.slice(5)} · ${tr('오늘 최고 {n}', { n: dTop ?? r.score })}${dBest ? tr(' · 갱신!') : ''}</p>` : ''}
    <button data-title>${tr('처음으로')}</button></section>`;
  refreshShop();
}

function freePanel() {
  const el = $('#shop'); el.hidden = false;
  el.innerHTML = `<div class="card"><h2>${tr('자유 농장 모드')}</h2><p class="dim">${tr('순위·RP·PP에 들어가지 않는 연습 모드입니다.')}</p>
    <label>${tr('마을')} <select id="free-level">${LEVELS.map((L, i) => `<option value="${i}">${tr(LEVEL_RULES[L.level].name)}</option>`).join('')}</select></label>
    <label>${tr('시드')} <input id="free-seed" type="number" min="0" max="4294967295" value="${(Math.random() * 1e6) | 0}"></label>
    <div class="row"><button data-free-go>${tr('시작')}</button><button data-close>${tr('닫기')}</button></div></div>`;
}

// ------------------------------------------------------------ input
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.level) return start(+d.level, (Math.random() * 2 ** 32) >>> 0);
  if ('daily' in d) { const t = daily('hearthvale'); return start(0, t.seed, true, t.key); }
  if ('resume' in d) return resume();
  if ('shop' in d) { shopMsg = ''; shopPanel(); return refreshShop().then(() => { if (!$('#shop').hidden) shopPanel(); }); }
  if ('free' in d) return freePanel();
  if ('lang' in d) { setLang(getLang() === 'en' ? 'ko' : 'en'); return title(); }
  if ('freeGo' in d) { $('#shop').hidden = true; return start(+$('#free-level').value, (+$('#free-seed').value) >>> 0, false); }
  if (d.buy) return buy(d.buy);
  if ('close' in d) { $('#shop').hidden = true; if (!S) title(); return; }
  if ('title' in d) return title();
  if (!S || S.result) return;
  if (d.tool) { tool = d.tool; return render(); }
  if (d.plot) return plotClick(+d.plot);
  if (d.sell) return act({ a: 'sell', c: d.sell });
  if (d.talk) return act({ a: 'talk', v: d.talk });
  if (d.gift) return act({ a: 'gift', v: d.gift, c: d.crop });
  if ('sleep' in d) return act({ a: 'sleep' });
  if ('menu' in d) { persist(); cloud.push(); return title(); }
});
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.target.closest('input,select')) { flash(tr(sfx.toggle() ? '소리 끔 (M)' : '소리 켬 (M)')); return; }
  if (e.code === 'KeyL' && !e.target.closest('input,select')) { setLang(getLang() === 'en' ? 'ko' : 'en'); return S && !S.result ? render() : title(); }
  if (!S || S.result || e.target.closest('input,select')) return;
  if (e.code === 'KeyZ') act({ a: 'sleep' });
  const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code); if (n >= 0) { tool = ['water', ...CROP_IDS][n]; render(); }
});

// ?debug=1: hooks for automated browser tests
if (new URLSearchParams(location.search).get('debug')) { window.__hv = { S: () => S, act, start, plotClick }; window.__fx = fx; }
applyCosmetics(); title(); portal.ready(); refreshShop();
cloud.pull().then((changed) => { if (changed && !S) title(); });
