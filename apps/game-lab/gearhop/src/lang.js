// Korean / English switch shared by lab games. Korean strings are the keys; pass the English table.
//   const { tr, getLang, setLang } = createLang('my-game', { '새 게임': 'New game', '{n}일째': 'Day {n}' });
// Order: ?lang=en|ko, the saved choice, then the browser language. L or a button calls setLang.
export function createLang(slug, EN = {}) {
  const KEY = `${slug}.lang`;
  let lang = (() => { const q = new URLSearchParams(globalThis.location?.search || '').get('lang'); if (q === 'en' || q === 'ko') return q;
    try { const s = localStorage.getItem(KEY); if (s === 'en' || s === 'ko') return s; } catch { /* private */ }
    return (globalThis.navigator?.language || 'ko').startsWith('ko') ? 'ko' : 'en'; })();
  if (globalThis.document) document.documentElement.lang = lang;
  const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? '')) : s);
  return {
    getLang: () => lang,
    setLang(l) { lang = l; try { localStorage.setItem(KEY, l); } catch { /* private */ } if (globalThis.document) document.documentElement.lang = l; },
    tr: (ko, v) => fill(lang === 'en' && EN[ko] != null ? EN[ko] : ko, v),
  };
}
