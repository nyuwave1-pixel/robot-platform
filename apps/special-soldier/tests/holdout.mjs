// HOLDOUT in a real browser: menu entry → briefing → waves fought by the QA bot (real gunfire) → supply break with
// free ammo / med kit / mortar / field mods bought at the crate (hold E) → the strike lands on the next entry → death ends the run
// with the record saved. Screens at 1280×720 and a phone landscape 844×390.
//   npm run build && node tests/holdout.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { HELPERS } from './plans.mjs';
import { holdPrice } from '../src/config/holdout.js';
import { modPrice } from '../src/config/fieldmods.js';
const MED = holdPrice('medkit', 1), MOR = holdPrice('mortar', 1); // prices in the break after wave 1
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = fileURLToPath(new URL('./out/', import.meta.url)); mkdirSync(OUT, { recursive: true });
const results = []; const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const server = await preview({ preview: { port: 5194, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
const ev = (fn, a) => page.evaluate(fn, a), run = (s) => ev((x) => QA.run(x), s), shot = (n) => page.screenshot({ path: `${OUT}holdout-${n}.png`, timeout: 120000 });
await page.goto('http://localhost:5194/?test&q=low');
await page.waitForFunction(() => window.SS && SS.state === 'menu', null, { timeout: 120000 });
await ev(HELPERS); await ev(() => localStorage.clear());

// ---------- menu + briefing ----------
await ev(() => SS.menu.main());
check('main menu has HOLDOUT', !!(await page.$('nav [data-a="holdout"]')));
await page.click('nav [data-a="holdout"]'); const h2 = await page.textContent('#menu h2');
check('briefing opens with rules, prices and records', h2.includes('HOLDOUT') && (await page.textContent('#menu')).includes('ARMOUR COLUMN') && (await page.textContent('#menu')).includes('Best wave'), h2);
await shot('brief');
await page.click('[data-a="holdGo"]'); await page.waitForFunction(() => SS.state === 'playing', null, { timeout: 20000 });
const start = await ev(() => ({ code: SS.mission.def.code, hold: !!SS.mission.hold, phase: SS.mission.hold.phase, enemies: SS.enemies.count(), obj: SS.mission.objText() }));
check('run starts on the helipad in a supply break with no hostiles', start.code === 'HOLDOUT' && start.phase === 'break' && start.enemies === 0, JSON.stringify(start));
await ev(() => SS.audio.init()); const REC = ['hold_horn', 'hold_siren', 'mortar_fire', 'crate_open', 'ammo_pick', 'hold_medal'];
const dec = await page.waitForFunction((r) => r.every((n) => SS.audio.buf[n]), REC, { timeout: 60000 }).then(() => ev((r) => ({ st: SS.audio.ctx.state, d: r.map((n) => SS.audio.buf[n].duration.toFixed(2)) }), REC)).catch((e) => ({ err: e.message.slice(0, 80) }));
check('HOLDOUT recordings decode in the game (horn, siren, mortar report, crate, ammo, medal)', dec.st === 'running' && dec.d && dec.d.every((x) => x > 0.2), JSON.stringify(dec));

// ---------- wave 1 ----------
await run(6.5);
const w1 = await ev(() => ({ wave: SS.mission.hold.wave, mod: SS.mission.hold.plan.mod, n: SS.enemies.count('hold'), banner: document.querySelector('#banner h2').textContent, obj: SS.mission.objText() }));
check('wave 1 arrives after the opening break: banner + hostiles + HUD line', w1.wave === 1 && w1.n === 3 && /WAVE 1/.test(w1.banner) && /WAVE 1 .* 3 hostiles/.test(w1.obj), JSON.stringify(w1));
check('wave start plays the recorded horn (not the synthetic alarm)', await ev(() => (SS.audio.recLog || []).includes('hold_horn')), await ev(() => (SS.audio.recLog || []).join(',')));
await run(4); await ev(() => { SS.skipRender = false; }); await shot('wave1');
const kinds = await ev(() => Object.keys(SS.dev && SS.enemies.list.length ? Object.fromEntries(SS.enemies.list.map((e) => [e.kind, 1])) : {}));
check('wave 1 is infantry only', kinds.every((k) => k === 'guard' || k === 'assault'), kinds.join(','));
await ev(() => { SS.godMode = true; }); // the bot fights for real; god mode only keeps it alive for the loop checks
const f1 = await ev(() => QA.fight('hold', 90)); await run(0.5);
const b1 = await ev(() => ({ phase: SS.mission.hold.phase, cleared: SS.mission.hold.cleared, score: Math.round(SS.mission.stats.score), kills: SS.mission.stats.kills, shots: SS.mission.stats.shots, banner: document.querySelector('#banner h2').textContent }));
check('bot clears wave 1 with real gunfire → supply break + clear bonus', b1.phase === 'break' && b1.cleared === 1 && b1.kills >= 3 && b1.shots > 0 && /CLEARED/.test(b1.banner), `fight ${f1}s ` + JSON.stringify(b1));

// ---------- supply break: ammo, med kit, mortar at the crate (hold E) ----------
const crate = await ev(() => { const c = SS.mission.holdCrate.position; return { x: c.x, z: c.z }; });
const use = async (dx, sec) => { await ev(([c, d]) => { QA.tp(c.x + d, c.z + 1.6); SS.player.yaw = 0; }, [crate, dx]); await run(0.2); await ev(() => SS.input.keys.add('KeyE')); await run(sec); await ev(() => SS.input.keys.delete('KeyE')); await run(0.1); };
await ev(() => { SS.weapons.slots.forEach((s) => { s.reserve = 0; }); });
await use(0, 0.9); const ammo = await ev(() => SS.weapons.slots.every((s) => s.reserve === s.w.reserve));
check('free ammo at the crate refills every reserve', ammo);
await ev(() => { SS.mission.stats.score = 2600; }); const med0 = await ev(() => SS.player.medkits);
const lab = await ev(([c]) => { QA.tp(c.x + 1.3, c.z + 1.6); SS.player.yaw = 0; }, [crate]).then(() => run(0.2)).then(() => ev(() => document.querySelector('#promptText').textContent));
check('crate prompt shows the scaled price', lab.includes(`${MED} PTS`), lab);
await ev(() => SS.hud.banner('WAVE 1 CLEARED', '+100 PTS · SUPPLY BREAK 15s')); // the clear banner plays 4.5 s of real time; on a slow machine the fight + crate steps outlast it, so show it again right before the purchase
await use(1.3, 0.9); const med = await ev(() => ({ n: SS.player.medkits, spent: SS.mission.hold.spent }));
check(`med kit bought for ${MED} pts (wave-1 price)`, med.n === med0 + 1 && med.spent === MED, JSON.stringify(med));
await page.waitForTimeout(450); // the toast column slides down over 0.25 s of real time (QA.run fast-forwards game time only)
const ov = await ev(() => { const b = document.querySelector('#banner'), t = document.querySelector('#toasts'), bh = b.querySelector('h2').getBoundingClientRect(), bp = b.querySelector('p').getBoundingClientRect(), r = [...t.children].map((c) => c.getBoundingClientRect()); return { on: b.classList.contains('on') && getComputedStyle(b).opacity > 0.05, toasts: r.length, bannerBottom: Math.round(bp.bottom), toastTop: r.length ? Math.round(Math.min(...r.map((x) => x.top))) : null, hit: r.some((x) => x.bottom > bh.top && x.top < bp.bottom) }; });
check('toasts step below the WAVE CLEARED headline instead of overlapping it', ov.on && ov.toasts > 0 && !ov.hit, JSON.stringify(ov));
await ev(() => { SS.skipRender = false; }); await shot('toast-under-banner');
await ev(() => { SS.skipRender = false; }); await ev(([c]) => { QA.tp(c.x - 1.3, c.z + 2.2); SS.player.yaw = 0; SS.player.pitch = -0.35; }, [crate]); await run(0.2); await shot('supply');
await use(-1.3, 1.2); const mort = await ev(() => ({ on: SS.mission.hold.mortar, spent: SS.mission.hold.spent, line: SS.mission.objText() }));
check(`mortar bought for ${MOR} pts; HUD shows the points left`, mort.on && mort.spent === MED + MOR && mort.line.includes(`${2600 - MED - MOR} PTS`), JSON.stringify(mort));
await use(-1.3, 1.2); check('mortar cannot be bought twice for one wave', await ev((n) => SS.mission.hold.spent === n, MED + MOR));
// field mods behind the crate: two offers, each bought once, prices climb, stats change (config/fieldmods.js)
const useMod = async (slot) => { await ev(([c, k]) => { QA.tp(c.x + (k ? 0.65 : -0.65), c.z - 2.1); SS.player.yaw = Math.PI; }, [crate, slot]); await run(0.2); await ev(() => SS.input.keys.add('KeyE')); await run(1.1); await ev(() => SS.input.keys.delete('KeyE')); await run(0.1); };
await ev(() => { SS.mission.stats.score += 1500; });
const offer = await ev(() => [...SS.mission.hold.offer]);
await useMod(0); const m1 = await ev(() => ({ mods: [...SS.mission.hold.mods], spent: SS.mission.hold.spent, offer: [...SS.mission.hold.offer], label: SS.player.interact && SS.player.interact.label, g: SS.mods }));
check(`field mod bought for ${modPrice(0)} pts; the offer refreshes without it`, m1.mods.length === 1 && m1.mods[0] === offer[0] && m1.spent === MED + MOR + modPrice(0) && !m1.offer.includes(offer[0]), JSON.stringify({ offer, ...m1, g: undefined }));
check('the mod changes the run stats (and only them)', m1.g && Object.entries(m1.g).some(([k, v]) => k !== 'combos' && v !== { dmg: 1, vehicleDmg: 1, reload: 1, reserve: 1, grenades: 0, blast: 1, taken: 1, regenCap: 40, regenDelay: 7, speed: 1, bonus: 1 }[k]), JSON.stringify(m1.g));
await useMod(1); const m2 = await ev(() => ({ mods: [...SS.mission.hold.mods], spent: SS.mission.hold.spent }));
check(`second mod costs ${modPrice(1)} pts`, m2.mods.length === 2 && m2.spent === MED + MOR + modPrice(0) + modPrice(1), JSON.stringify(m2));

// ---------- wave 2 + the strike ----------
const t2 = await ev(() => SS.mission.hold.t); await run(t2 + 0.2);
const w2 = await ev(() => ({ wave: SS.mission.hold.wave, strike: !!SS.mission.hold.strike, n: SS.enemies.count('hold'), ammoFlag: SS.mission.hold.ammo }));
check('wave 2 starts when the break runs out; the mortar is laid on its entry', w2.wave === 2 && w2.strike && w2.n === 4 && w2.ammoFlag === false, JSON.stringify(w2));
const hp0 = await ev(() => SS.enemies.list.filter((e) => e.alive && e.group === 'hold').reduce((a, e) => a + e.hp, 0));
await run(4.5); const after = await ev(() => ({ hp: SS.enemies.list.filter((e) => e.alive && e.group === 'hold').reduce((a, e) => a + e.hp, 0), n: SS.enemies.count('hold'), strike: SS.mission.hold.strike }));
check('the strike follows the group from the marked entry: at least a quarter of the wave\'s health gone', after.strike === null && after.hp <= hp0 * 0.75, `hp ${hp0} → ${after.hp}, alive ${after.n}`);
await ev(() => QA.fight('hold', 90)); await run(0.5);
check('wave 2 cleared', await ev(() => SS.mission.hold.cleared === 2));
const log = await ev(() => SS.audio.recLog || []), cnt = (n) => log.filter((x) => x === n).length;
check('supply + strike sounds: ammo clicks, crate, 5 fire-base reports, no fallbacks', cnt('ammo_pick') === 1 && cnt('crate_open') === 1 && cnt('mortar_fire') === 5 && cnt('hold_horn') === 2 && !log.some((x) => x.includes(':fallback')), log.join(','));

// ---------- a combo: the crate offers the missing half of a pair you own; buying it switches the combo on ----------
const pre = await ev(() => ({ mods: [...SS.mission.hold.mods], offer: [...SS.mission.hold.offer], score: Math.round(SS.mission.stats.score), spent: SS.mission.hold.spent }));
const PAIRS = { hollow: 'speedload', pouch: 'speedload', ap: 'grenadier' }; // partners of the two mods bought in wave 1's break
const partner = pre.offer.find((id) => PAIRS[id] && pre.mods.includes(PAIRS[id]));
check('after the break the crate offers the missing half of a combo', !!partner, JSON.stringify(pre));
const price3 = modPrice(pre.mods.length);
if (pre.score - pre.spent < price3) await ev((n) => { SS.mission.stats.score += n; }, price3 - (pre.score - pre.spent)); // test top-up only if the run scored less
await useMod(pre.offer.indexOf(partner));
const cb = await ev(() => ({ mods: [...SS.mission.hold.mods], combos: [...SS.mods.combos], banner: document.querySelector('#banner h2').textContent, dmg: SS.mods.dmg, reload: SS.mods.reload, vehicleDmg: SS.mods.vehicleDmg }));
check('buying it switches the combo on: COMBO banner + combo stats', cb.mods.length === 3 && cb.combos.length >= 1 && /COMBO/.test(cb.banner), JSON.stringify(cb));

// ---------- wave 3 rule change, then the run ends on death ----------
const t3 = await ev(() => SS.mission.hold.t); await run(t3 + 0.2);
const w3 = await ev(() => ({ mod: SS.mission.hold.plan.mod, snipers: SS.enemies.list.filter((e) => e.alive && e.kind === 'sniper').length }));
check('wave 3 is SNIPER OVERWATCH with two snipers', w3.mod === 'sniper' && w3.snipers === 2, JSON.stringify(w3));
await ev(() => { SS.skipRender = false; }); await run(1.5); await shot('wave3');
await ev(() => { SS.godMode = false; SS.player.damage(500, SS.player.pos.x + 1, SS.player.pos.z, 'bullet'); }); await run(2.2);
await page.waitForFunction(() => SS.state === 'result', null, { timeout: 8000 }).catch(() => {});
const res = await ev(() => ({ st: SS.state, head: document.querySelector('#menu h2') && document.querySelector('#menu h2').textContent, rec: SS.save.holdout && SS.save.holdout.byDiff && SS.save.holdout.byDiff.regular, other: SS.save.holdout && Object.keys(SS.save.holdout.byDiff || {}), revive: !!document.querySelector('[data-a="revive"]') }));
check('death ends the run: result screen, no paid revive, best wave saved', res.st === 'result' && /OPERATOR DOWN/.test(res.head || '') && !res.revive && res.rec && res.rec.best === 2 && res.rec.runs === 1 && res.other.join() === 'regular', JSON.stringify(res));
check('result screen names the difficulty', /Difficulty\s*REGULAR/.test(await page.textContent('#menu')));
await shot('result');

// ---------- pause in a run: no checkpoint restart ----------
await page.click('[data-a="holdGo"]'); await page.waitForFunction(() => SS.state === 'playing', null, { timeout: 20000 });
await ev(() => SS.pause()); const pz = await ev(() => [...document.querySelectorAll('#menu button')].map((b) => b.dataset.a));
check('pause menu offers END RUN, not a checkpoint restart', pz.includes('endRun') && !pz.includes('restart'), pz.join(','));
await page.click('[data-a="endRun"]'); check('END RUN shows the result, record runs = 2', await ev(() => SS.state === 'result' && SS.save.holdout.byDiff.regular.runs === 2 && SS.save.holdout.byDiff.regular.best === 2));
// ---------- records per difficulty: switching on the briefing shows that difficulty's own (empty) record ----------
await ev(() => SS.menu.holdout()); await page.click('[data-a="holdDiff"][data-v="veteran"]');
const vet = await ev(() => ({ d: SS.settings.difficulty, h: [...document.querySelectorAll('#menu aside h3')][0].textContent, best: document.querySelector('#menu aside li b').textContent }));
check('briefing difficulty switch: VETERAN shows its own empty record', vet.d === 'veteran' && /VETERAN/.test(vet.h) && vet.best === '0', JSON.stringify(vet));
await page.click('[data-a="holdDiff"][data-v="regular"]'); check('back on REGULAR the record is still there', await ev(() => document.querySelector('#menu aside li b').textContent === '2'));

// ---------- medals: BRONZE at wave 5 per difficulty — banner + gong in the run, pop on the result, chip on the briefing ----------
const bm0 = await ev(() => ({ off: document.querySelectorAll('#menu aside .medal.off').length, all: document.querySelectorAll('#menu aside .medal').length, next: [...document.querySelectorAll('#menu aside small')].map((x) => x.textContent).join('|') }));
check('briefing shows three medal silhouettes and the next goal (best 2 → BRONZE at wave 5)', bm0.all === 3 && bm0.off === 3 && bm0.next.includes('Next medal: BRONZE — clear wave 5'), JSON.stringify(bm0));
await page.click('[data-a="holdGo"]'); await page.waitForFunction(() => SS.state === 'playing', null, { timeout: 20000 });
await ev(() => { SS.godMode = true; SS.audio.recLog = []; }); await run(7);
const mw = await ev(() => { const h = SS.mission.hold; h.wave = 5; for (const e of SS.enemies.list) if (e.alive && e.group === 'hold') SS.enemies.kill(e, 'body', null); return { phase0: 'wave', prevBest: h.prevBest }; }); await run(0.3);
const mb = await ev(() => ({ banner: document.querySelector('#banner h2').textContent, sub: document.querySelector('#banner p').textContent, medal: SS.mission.hold.medal && SS.mission.hold.medal.id, log: SS.audio.recLog || [] }));
check('clearing wave 5 for the first time on REGULAR: BRONZE MEDAL is the banner headline, the gong rings', mb.banner === 'BRONZE MEDAL' && /WAVE 5 CLEARED/.test(mb.sub) && mb.medal === 'bronze' && mb.log.includes('hold_medal') && !mb.log.some((x) => x.includes(':fal')), JSON.stringify({ ...mw, ...mb }));
await ev(() => SS.pause()); await page.click('[data-a="endRun"]');
await page.waitForTimeout(1600); // the medal pops in on real time (CSS)
const mr = await ev(() => ({ st: SS.state, won: (document.querySelector('#menu .gcol .medal.won') || {}).textContent, tag: !!document.querySelector('#menu .gcol .newm'), next: (document.querySelector('#menu .nextm') || {}).textContent, wavesRow: document.querySelector('#menu .tbl tr td + td').textContent, best: SS.save.holdout.byDiff.regular.best, gongs: (SS.audio.recLog || []).filter((x) => x === 'hold_medal').length }));
check('result: BRONZE pops in with NEW MEDAL (no second NEW BEST on the waves row), next goal SILVER, best 5 saved, gong again', mr.st === 'result' && mr.won === 'BRONZE' && mr.tag && mr.next === 'Next medal: SILVER — clear wave 10' && !/NEW BEST/.test(mr.wavesRow) && mr.best === 5 && mr.gongs === 2, JSON.stringify(mr));
await shot('medal-result');
await ev(() => SS.menu.holdout());
const bm1 = await ev(() => [...document.querySelectorAll('#menu aside .medal')].map((m) => m.textContent + (m.classList.contains('off') ? ':off' : ':on')));
check('briefing: BRONZE chip lit, SILVER and GOLD still silhouettes', bm1.join() === 'BRONZE:on,SILVER:off,GOLD:off', bm1.join());
await page.click('[data-a="holdDiff"][data-v="veteran"]'); check('VETERAN has no medal yet (medals are per difficulty)', await ev(() => document.querySelectorAll('#menu aside .medal.off').length === 3));
await page.click('[data-a="holdDiff"][data-v="regular"]');

// ---------- layout at other sizes ----------
for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080], [844, 390]]) {
  await page.setViewportSize({ width: w, height: h }); await ev(() => SS.menu.main());
  const fit = await ev(() => { const n = document.querySelector('nav'), st = document.querySelector('#menu .status'), sr = st && st.offsetParent ? st.getBoundingClientRect().top : innerHeight, t = document.querySelector('#menu .title').getBoundingClientRect(); const b = [...n.querySelectorAll('button')].map((x) => x.getBoundingClientRect()); return { titleBottom: Math.round(t.bottom), navTop: Math.round(n.getBoundingClientRect().top), bottom: Math.round(Math.max(...b.map((r) => r.bottom))), limit: Math.round(sr), right: Math.round(Math.max(...b.map((r) => r.right))), vw: innerWidth, sw: document.documentElement.scrollWidth }; });
  check(`main menu fits at ${w}×${h} (10 entries, clear of the title and status line)`, fit.bottom <= fit.limit && fit.navTop >= fit.titleBottom - 2 && fit.right <= fit.vw && fit.sw <= fit.vw, JSON.stringify(fit)); await shot(`menu-${w}x${h}`);
  await page.click('nav [data-a="holdout"]').catch(() => ev(() => SS.menu.holdout())); await shot(`brief-${w}x${h}`);
}
check('no page errors', errs.length === 0, errs.slice(0, 4).join(' | '));
await browser.close(); await server.httpServer.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed (holdout)`); process.exit(results.every(Boolean) ? 0 : 1);
