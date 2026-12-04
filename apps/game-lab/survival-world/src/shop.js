// In-game point shop overlay (docs/game-dev/PORTAL_ECONOMY.md). Self-contained DOM + styles, for games without their own UI kit.
// The portal asks the player to confirm and takes payment on its server (buyGameItem → shop_buy); the game only learns what
// the player owns. Items must be cosmetic or unranked-only: they never enter the replay proof.
// The points' name and unit come from the portal (getCurrency) — never hard-coded (BIT PARK GAME_SDK_GUIDE §2-0).
//   const shop = createShop({ portal, slug, catalog: [{ id, name, about, price, consumable? }], onChange: (owned, counts) => …, lang: () => 'en' | 'ko' });
//   shop.open() · shop.isOpen · shop.owned (Set) · shop.count(id) · shop.use(id, ref) · shop.refresh()
const CSS = `.ppshop{position:fixed;inset:0;background:#000a;display:grid;place-items:center;z-index:99;padding:16px;font:15px/1.45 system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
.ppshop[hidden]{display:none}.ppshop .c{background:#161c24;color:#e8ecef;border:1px solid #2c3846;border-radius:14px;padding:18px;max-width:520px;width:100%;max-height:92vh;overflow:auto}
.ppshop h2{margin:0 0 6px;letter-spacing:.08em}.ppshop .d{color:#8fa3b5;font-size:13px}.ppshop .i{display:flex;gap:12px;align-items:center;border-top:1px solid #2c3846;padding:10px 0}
.ppshop .i>div{flex:1}.ppshop .p{color:#ffd35a;font-weight:700;white-space:nowrap}.ppshop .o{background:#7dff9a;color:#0b0f14;border-radius:999px;padding:1px 9px;font-size:12px;white-space:nowrap}
.ppshop .tag{font-size:11px;color:#9fe3ff;margin-left:6px}
.ppshop button{font:inherit;color:inherit;background:#22303e;border:1px solid #3d5266;border-radius:9px;padding:6px 12px;cursor:pointer}.ppshop button.b{background:#ffd35a;color:#111;border-color:#ffd35a}`;
const WHY = { not_signed_in: 'BIT PARK에 로그인해야 합니다', insufficient_funds: '포인트가 부족합니다', already_owned: '이미 가지고 있습니다', cancelled: '구매를 취소했습니다',
  item_unavailable: '지금은 판매하지 않는 아이템입니다', sold_out: '품절입니다', unknown_call: '이 포털은 아직 게임 상점을 지원하지 않습니다', portal_timeout: '포털이 응답하지 않습니다' };
const EN = { '{n} 상점': '{n} shop', '보유 {n}': 'You have', '결제는 BIT PARK 포털이 확인 창을 띄운 뒤 서버에서 처리합니다.': 'BIT PARK asks you to confirm, then its server takes payment.',
  '이 포털에서는 아직 게임 상점을 쓸 수 없습니다.': 'This portal does not offer the game shop yet.', 'BIT PARK에서 이 게임을 열면 포털 포인트로 살 수 있습니다.': 'Open this game on BIT PARK to buy with portal points.',
  '꾸미기와 순위 밖 아이템뿐이라 점수·순위에는 영향이 없습니다.': 'Cosmetics and unranked items only: scores and rankings are not affected.', '보유': 'Owned', '구매': 'Buy', '닫기 (Esc)': 'Close (Esc)',
  '{n}개 보유': '{n} owned', '소모품': 'consumable', '포털 확인 창을 기다리는 중…': 'Waiting for the portal to confirm…', '구매 완료! ': 'Purchased! ', '구매하지 못했습니다': 'Purchase failed',
  'BIT PARK에 로그인해야 합니다': 'Sign in to BIT PARK first', '포인트가 부족합니다': 'Not enough points', '이미 가지고 있습니다': 'Already owned', '구매를 취소했습니다': 'Purchase cancelled', '품절입니다': 'Sold out',
  '지금은 판매하지 않는 아이템입니다': 'Not on sale right now', '이 포털은 아직 게임 상점을 지원하지 않습니다': 'This portal does not support the game shop yet', '포털이 응답하지 않습니다': 'The portal did not answer' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createShop({ portal, slug, catalog, onChange = () => {}, lang = () => 'ko' }) {
  const t = (ko, v) => { const s = lang() === 'en' && EN[ko] ? EN[ko] : ko; return v ? s.replace(/\{(\w+)\}/g, (_, k) => v[k]) : s; };
  const KEY = `${slug}.owned`;
  let owned = new Set((() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })());
  let counts = {}, live = null, wallet = null, msg = '', cur = { unit: 'P', name: 'PP' };
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const el = document.createElement('div'); el.className = 'ppshop'; el.hidden = true; document.body.appendChild(el);
  const stop = (e) => e.stopPropagation();   // keys and clicks inside the shop must not start or steer the game
  for (const ev of ['keydown', 'keyup', 'pointerdown', 'click']) el.addEventListener(ev, stop);
  el.addEventListener('keydown', (e) => { if (e.code === 'Escape') api.close(); });
  const isConsumable = (c) => !!(c.consumable || live?.[c.id]?.consumable);

  function render() {
    el.innerHTML = `<div class="c" tabindex="-1"><h2>${esc(t('{n} 상점', { n: cur.name }))}</h2><p class="d">${live ? `${esc(t('보유 {n}', { n: cur.name }))} ${wallet?.PP ?? '—'} ${esc(cur.unit)} · ${t('결제는 BIT PARK 포털이 확인 창을 띄운 뒤 서버에서 처리합니다.')}`
      : t(portal.embedded ? '이 포털에서는 아직 게임 상점을 쓸 수 없습니다.' : 'BIT PARK에서 이 게임을 열면 포털 포인트로 살 수 있습니다.')} ${t('꾸미기와 순위 밖 아이템뿐이라 점수·순위에는 영향이 없습니다.')}</p>
      ${catalog.map((c) => { const it = live?.[c.id], cons = isConsumable(c), n = counts[c.id] || 0;
        return `<div class="i"><div><b>${esc(c.name)}</b>${cons ? `<span class="tag">${t('소모품')}</span>` : ''}<br><span class="d">${esc(c.about)}</span></div>
        <span class="p">${it ? it.price : c.price} ${esc(cur.unit)}</span>${cons ? `${n ? `<span class="o">${t('{n}개 보유', { n })}</span>` : ''}${it ? `<button class="b" data-buy="${c.id}">${t('구매')}</button>` : ''}`
          : owned.has(c.id) ? `<span class="o">${t('보유')}</span>` : it ? `<button class="b" data-buy="${c.id}">${t('구매')}</button>` : ''}</div>`; }).join('')}
      <p class="d" data-msg>${esc(msg)}</p><button data-close>${t('닫기 (Esc)')}</button></div>`;
    el.querySelector('[data-close]').onclick = () => api.close();
    el.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => buy(b.dataset.buy)));
    el.querySelector('.c').focus();
  }
  async function refresh() {
    const list = await portal.items();
    if (list) {
      live = Object.fromEntries(list.map((i) => [i.id, i]));
      owned = new Set(list.filter((i) => i.owned && !i.consumable).map((i) => i.id));
      counts = Object.fromEntries(list.filter((i) => i.consumable).map((i) => [i.id, Number(i.count || 0)]));
      try { localStorage.setItem(KEY, JSON.stringify([...owned])); } catch { /* private mode */ }
    }
    [wallet, cur] = await Promise.all([portal.wallet(), portal.currency ? portal.currency() : cur]);
    onChange(owned, counts); if (!el.hidden) render();
  }
  async function buy(id) {
    msg = t('포털 확인 창을 기다리는 중…'); render();
    try { await portal.buy(id); msg = t('구매 완료! ') + (catalog.find((c) => c.id === id)?.name || ''); await refresh(); } catch (e) { msg = t(WHY[e.message] || '구매하지 못했습니다'); }
    if (!el.hidden) render();
  }
  const api = {
    get owned() { return owned; }, get isOpen() { return !el.hidden; }, refresh,
    count: (id) => counts[id] || 0,
    /** Spend one consumable through the portal (server checks and counts); resolves true when it was spent. */
    async use(id, ref) { try { const r = await portal.use(id, ref); counts[id] = r?.left ?? Math.max(0, (counts[id] || 1) - 1); onChange(owned, counts); return true; } catch { await refresh(); return false; } },
    open() { msg = ''; el.hidden = false; render(); refresh(); },
    close() { el.hidden = true; },
  };
  onChange(owned, counts); refresh();
  return api;
}
