// Competitive modes in two real browsers on the dedicated server: free for all (everyone is a target, a player wins),
// search & destroy (plant with E on a site, defuse with E on the bomb, round result), capture the flag (carry and score).
//   node tests/mp-modes.mjs        (needs `npm run build` first)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { preview } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.env.OUT || 'tests/out', WSPORT = 8798, room = 'M' + Math.random().toString(36).slice(2, 7).toUpperCase();
const results = []; const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = spawn(process.execPath, ['server/mp-server.mjs'], { env: { ...process.env, PORT: String(WSPORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const server = await preview({ preview: { port: 5192, strictPort: true }, logLevel: 'silent' });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
async function open(name) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } }), page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(name + ': ' + e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(name + ': ' + m.text().slice(0, 200)); });
  await page.goto(`http://localhost:5192/?test&q=low&mp=${room}&name=${name}&server=${encodeURIComponent('ws://localhost:' + WSPORT)}`);
  await page.waitForFunction(() => window.SS && SS.mp && SS.mp.connected, null, { timeout: 120000 });
  await page.evaluate(() => { SS.skipRender = true; }); return page;
}
const shot = async (p, file) => { await p.evaluate(() => { SS.skipRender = false; }); await sleep(600); await p.screenshot({ path: `${OUT}/${file}` }); await p.evaluate(() => { SS.skipRender = true; }); };
const A = await open('ALPHA'), B = await open('BRAVO');
await A.waitForFunction(() => SS.mp.roster && SS.mp.roster.players.length === 2, null, { timeout: 20000 }).catch(() => {});

/** Leader picks a mode (+ rules) in the lobby and starts; waits until both are alive in the match. */
async function play(mode, rules) {
  if (await A.evaluate(() => SS.mp.active || (SS.mp.roster && SS.mp.roster.phase !== 'lobby'))) { await A.evaluate(() => SS.mp.backToLobby()); await A.waitForFunction(() => SS.mp.roster.phase === 'lobby', null, { timeout: 8000 }).catch(() => {}); }
  await A.evaluate(([m, r]) => { SS.mp.setMode(m); if (r) SS.mp.setRules(r); }, [mode, rules]);
  await A.waitForFunction((m) => SS.mp.roster.mode === m, mode, { timeout: 8000 }).catch(() => {});
  await A.evaluate(() => SS.mp.start());
  await Promise.all([A, B].map((p) => p.waitForFunction(() => SS.mp.active && SS.player.alive, null, { timeout: 20000 }).catch(() => {})));
  return (await A.evaluate(() => SS.mp.active && SS.player.alive)) && (await B.evaluate(() => SS.mp.active && SS.player.alive));
}
const teams = async () => Object.fromEntries(await A.evaluate(() => SS.mp.roster.players.map((p) => [p.n, p.tm])));
/** Shooter aims at the other player's chest and fires until a kill is counted. */
async function shoot(S, kills) {
  for (let i = 0; i < 80; i++) {
    await S.evaluate(() => { const r = [...SS.mp.remotes.values()][0], P = SS.player; if (!r) return; const dx = r.pos.x - P.eye.x, dz = r.pos.z - P.eye.z, dy = r.pos.y + 1.25 - P.eye.y; P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); P.recoilOff = 0; SS.input.btn[0] = true; SS.input.btn[2] = true; for (let k = 0; k < 4; k++) SS.tick(1 / 60); });
    await sleep(60); if (await S.evaluate((n) => SS.mission.stats.kills >= n, kills)) break;
  }
  await S.evaluate(() => { SS.input.btn[0] = false; SS.input.btn[2] = false; });
  return S.evaluate((n) => SS.mission.stats.kills >= n, kills);
}
const hold = (p, on) => p.evaluate((d) => { if (d) SS.input.keys.add('KeyE'); else SS.input.keys.delete('KeyE'); }, on);

// ---------- free for all ----------
check('FFA: match starts', await play('ffa', { scoreLimit: 1 }));
const tf = await teams(); check('FFA: both players on the free-for-all side', tf.ALPHA === 'ffa' && tf.BRAVO === 'ffa', JSON.stringify(tf));
const a0 = await A.evaluate(() => [SS.player.pos.x, SS.player.pos.z]);
await B.evaluate(([x, z]) => SS.player.place(x, z - 16, 0), a0); await sleep(3200);
check('FFA: the other player is a valid target on the client (hitTest ignores teams)', await A.evaluate(() => { const r = [...SS.mp.remotes.values()][0], P = SS.player; if (!r) return false; const o = P.eye.clone(), d = r.pos.clone().setY(r.pos.y + 1.25).sub(o).normalize(); return !!SS.mp.hitTest(o, d, 200); }));
const hud = await A.evaluate(() => document.getElementById('mpScore').textContent.replace(/\s+/g, ' ').trim()); check('FFA: HUD shows own kills and the top score (no team names)', /^YOU ?0.*0 ?TOP$/.test(hud), hud);
const kFfa = await shoot(A, 1);
await A.waitForFunction(() => SS.mp.ui.endShown, null, { timeout: 8000 }).catch(() => {});
const resA = await A.evaluate(() => document.querySelector('#mpBoard h3') && document.querySelector('#mpBoard h3').textContent), resB = await B.evaluate(() => document.querySelector('#mpBoard h3') && document.querySelector('#mpBoard h3').textContent);
check('FFA: first to the kill limit wins — named on both screens', kFfa && /VICTORY.*ALPHA WINS/.test(resA || '') && /DEFEAT.*ALPHA WINS/.test(resB || ''), `${resA} | ${resB}`);
await shot(B, 'mp-modes-ffa-end.png');

// ---------- search & destroy ----------
check('S&D: match starts', await play('snd', { roundsToWin: 1 }));
const ts = await teams(); const att = ts.ALPHA === 'red' ? A : B, def = att === A ? B : A;
const site = { x: -60, z: -52 };
const marks = await A.evaluate(() => SS.mp.obj.kind + ':' + Object.keys(SS.mp.obj.marks).join(','));
check('S&D: bomb site markers built', marks.startsWith('snd:') && marks.includes('A') && marks.includes('B'), marks);
await att.evaluate((s) => SS.player.place(s.x, s.z, 0, SS.world.heightAt(s.x, s.z)), site); // on the ground under the canopy, not on it await sleep(800);
await hold(att, true); await sleep(4200); await hold(att, false);
await def.waitForFunction(() => SS.mp.obj.state.bomb, null, { timeout: 5000 }).catch(() => {});
const bomb = await def.evaluate(() => SS.mp.obj.state.bomb && { site: SS.mp.obj.state.bomb.site, x: SS.mp.obj.state.bomb.x, z: SS.mp.obj.state.bomb.z, line: SS.mp.obj.line });
check('S&D: attacker plants by holding E on site A; the defender sees the bomb', !!bomb && bomb.site === 'A', JSON.stringify(bomb));
await shot(def, 'mp-modes-snd-planted.png');
if (bomb) {
  await def.evaluate((b) => SS.player.place(b.x + 1, b.z, 0, SS.world.heightAt(b.x + 1, b.z)), bomb); await sleep(800);
  await hold(def, true); await sleep(7000); await hold(def, false);
}
await A.waitForFunction(() => SS.mp.ui.endShown, null, { timeout: 8000 }).catch(() => {});
const sndEnd = await A.evaluate(() => ({ score: SS.mp.roster.score, head: document.querySelector('#mpBoard h3') && document.querySelector('#mpBoard h3').textContent }));
check('S&D: defender defuses with E, defenders win the round and the match', sndEnd.score.blue === 1 && /SQUAD 07 WINS/.test(sndEnd.head || ''), JSON.stringify(sndEnd));

// ---------- capture the flag ----------
check('CTF: match starts', await play('ctf', { scoreLimit: 1 }));
const tc = await teams(); const blue = tc.ALPHA === 'blue' ? A : B;
await blue.evaluate(() => SS.player.place(0, -174, 0)); await sleep(900);
const carry = await blue.evaluate(() => SS.mp.obj.state.flags && SS.mp.obj.state.flags.red && SS.mp.obj.state.flags.red.state);
check('CTF: blue player takes the red flag at the red base', carry === 'carried', String(carry));
await blue.evaluate(() => SS.player.place(0, -22, Math.PI)); await sleep(900);
await A.waitForFunction(() => SS.mp.ui.endShown, null, { timeout: 8000 }).catch(() => {});
const ctfEnd = await A.evaluate(() => SS.mp.roster.score);
check('CTF: bringing it home scores and wins at the limit', ctfEnd.blue === 1, JSON.stringify(ctfEnd));

check('no page errors', errs.length === 0, errs.slice(0, 4).join(' | '));
const st = await (await fetch(`http://localhost:${WSPORT}/status`).catch(() => null))?.json().catch(() => null);
if (st) console.log('server:', JSON.stringify(st));
await browser.close(); await server.httpServer.close(); srv.kill();
console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed (modes)`); process.exit(results.every(Boolean) ? 0 : 1);
