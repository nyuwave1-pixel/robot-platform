// HOLDOUT in Korean: every screen of a run (briefing, supply break, crate prompts, wave banner and radio, pause, results)
// with the interface set to 한국어 — lists any English text left on screen. Fails when something is untranslated.
//   npm run build && node tests/holdout-ko.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { HELPERS } from './plans.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = fileURLToPath(new URL('./out/', import.meta.url)); mkdirSync(OUT, { recursive: true });
const results = []; const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const server = await preview({ preview: { port: 5195, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const ev = (fn, a) => page.evaluate(fn, a), run = (s) => ev((x) => QA.run(x), s), shot = (n) => page.screenshot({ path: `${OUT}holdout-ko-${n}.png`, timeout: 120000 });
await page.goto('http://localhost:5195/?test&q=low');
await page.waitForFunction(() => window.SS && SS.state === 'menu', null, { timeout: 120000 });
await ev(HELPERS); await ev(() => localStorage.clear());
await ev(() => { SS.settings.lang = 'ko'; SS.applyLanguage(); });

// Text still in English: letters left after removing words that stay English on purpose (names, call signs, units, keys).
const KEEP = /\b(HOLDOUT|LANDING ZONE|BLACK COBRA|COBRA|ELITES?|APC|REAPER|NOMAD|ATLAS|FIRE BASE|SQUAD 07|PTS|PP|LZ|HP|FPS|ms|draws|k|tris|RUNWAY|PORT ROAD|EAST HANGARS|TAXIWAY|WAVE|M4A1|VIPER-9|P9|CARBINE|AUTO|E|N|ESC|K\.I\.A\.|SPECIAL|SOLDIER|SMG|SUPPRESSED|ISLAND INVASION|GHOST 0-7)\b/g;
const SKIP = /^(PLAYABLE PROTOTYPE|\d+ FPS)/; // version credits line and the ?test frame counter
const english = (root) => ev(([sel, keep, skp]) => {
  const re = new RegExp(keep, 'g'), skip = new RegExp(skp), out = new Set();
  for (const id of sel) { const el = document.getElementById(id); if (!el || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const p = n.parentElement; if (!p || !p.getClientRects().length || getComputedStyle(p).visibility === 'hidden' || getComputedStyle(p).display === 'none') continue;
      const t = n.nodeValue.trim(); if (/[A-Za-z]{2,}/.test(t.replace(re, '')) && !skip.test(t)) out.add(t); } }
  return [...out];
}, [root, KEEP.source, SKIP.source]);
const audit = async (name, roots) => { const left = await english(roots); check(`${name}: no English left`, left.length === 0, left.join(' | ')); await shot(name); };

await ev(() => SS.menu.main()); await audit('main', ['menu']);
await page.click('nav [data-a="holdout"]'); await audit('brief', ['menu']);
await page.click('[data-a="holdGo"]'); await page.waitForFunction(() => SS.state === 'playing', null, { timeout: 20000 });
await ev(() => { SS.godMode = true; SS.skipRender = false; });
await run(1); await audit('break', ['hud']);
// stand at each crate spot so its prompt shows
await ev(() => { SS.mission.stats.score = 5000; });
for (const [dx, n] of [[0, 'prompt-ammo'], [1.3, 'prompt-med'], [-1.3, 'prompt-mortar']]) {
  await ev((d) => { const c = SS.mission.holdCrate.position; QA.tp(c.x + d, c.z + 1.6); SS.player.yaw = 0; }, dx); await run(0.2); await audit(n, ['hud']);
}
await run(6); await audit('wave1', ['hud']); await ev(() => SS.hud.radio('REAPER: Infantry from one entry — hold the pad.')); const rl = await page.textContent('#radio'); /* the language observer runs after the call returns */ check('wave radio line translated', /^◢ REAPER: [가-힣]/.test(rl), rl);
await ev(() => { for (const e of SS.enemies.list.slice()) if (e.alive) SS.enemies.kill(e, 'body', null); }); await run(0.6); await audit('cleared', ['hud']);
await ev(() => SS.menu.pause()); await audit('pause', ['menu']);
await ev(() => { SS.menu.hide(); SS.onHoldoutEnd('quit'); }); await run(0.5); await audit('result', ['menu']);
check('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
await browser.close(); await server.close();
const ok = results.filter(Boolean).length; console.log(`\n${ok}/${results.length} checks passed (holdout-ko)`); process.exit(ok === results.length ? 0 : 1);
