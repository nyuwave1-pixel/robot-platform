// Protocol fixture for Core/Net (MiniJson, NetMessages, NetEvents, MatchState): runs the web game's own multiplayer
// Authority (apps/special-soldier/src/net/authority.js + modes.js) through scripted matches and records every event it emits,
// then starts the real dedicated server (server/mp-server.mjs) and plays the client messages the C# builders must produce
// against it, recording what comes back. Fails loudly if the server does not accept a message the way the web client's does.
//   node "apps/unity-studio/Tools~/gen-net-fixture.mjs"
import { writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Authority, RESPAWN_S, MAX_HP, NADES_PER_LIFE, SPAWN_PROTECT_S } from '../../special-soldier/src/net/authority.js';
import { MODES, RULE_LIMITS, SND, DOM, CTF, ROUND_GAP_S, ASSIST_MIN, ASSIST_WINDOW_S } from '../../special-soldier/src/net/modes.js';

const here = dirname(fileURLToPath(import.meta.url)), ss = join(here, '..', '..', 'special-soldier');
const fail = (msg) => { console.error('gen-net-fixture: ' + msg); process.exit(1); };
const lit = (s) => JSON.stringify(s); // a JSON string literal is a valid C# string literal (\" \\ \n \t \uXXXX)

// ---------- 1. scripted matches through the Authority (fixed clock, rnd = 0.5, like tests/mp-modes.test.mjs) ----------
function match(mode, rules, props) {
  let t = 1000; const out = [];
  const a = new Authority({ mode, now: () => t, emit: (e) => out.push([+(t - 1000).toFixed(3), JSON.stringify(e)]), rnd: () => 0.5, props });
  if (rules) a.setRules(rules);
  const run = (s, step = 0.25) => { for (let x = 0; x < s - 1e-9; x += step) { t += step; a.tick(); } };
  const at = (id, x, z) => a.state(id, [x, 0, z]);
  return { a, out, run, at, adv: (s) => { t += s; } };
}

function ffa() { // me = A. Kill with an assist, a grenade, props (claim, repeat, unknown), a rejected claim, a full room, a leave.
  const { a, out, run, at, adv } = match('ffa', { scoreLimit: 2, perTeam: 3 }, [[5, 10, 0.5, -50, 6]]);
  for (const id of ['A', 'B', 'C']) a.join(id, 'OP-' + id); a.join('D', 'OP-D');
  a.start(); adv(SPAWN_PROTECT_S + 1);
  at('A', -42, -14); at('B', -30, -14); at('C', 10, -60);
  a.hit({ i: 'C', t: 'B', d: 30, z: 'torso' }); a.hit({ i: 'A', t: 'B', d: 75, z: 'head' }); // B dies, C assists
  a.nade('A', 'n1', [5, 1, -60]); a.boom('A', 'n1', [14, 0.4, -60]); a.boom('A', 'n1', [14, 0.4, -60]); // C survives the blast; second boom: unknown grenade
  a.prop('A', 5); a.prop('C', 5); a.prop('A', 99); a.hit({ i: 'A', t: 'C', d: 500, z: 'torso' });
  run(RESPAWN_S + 0.25);                                                                       // B respawns
  a.hit({ i: 'A', t: 'C', d: 100, z: 'torso' });                                               // A reaches 2 kills: match over
  a.leave('B'); a.reset();
  return out;
}

function snd() { // me = B (defender). Round 1: plant + cancel + defuse. Round 2: detonation. Round 3: elimination → blue wins 2:1.
  const { a, out, run, at, adv } = match('snd', { roundsToWin: 2 });
  a.join('R', 'ATTACKER', SND.attack); a.join('B', 'DEFENDER', SND.defend); a.start();
  const A = SND.sites[0], B = SND.sites[1];
  at('B', 0, -14); at('R', A.x, A.z); a.use('R', true); run(1); at('R', A.x + 3, A.z); run(0.5); // moved: cancel
  at('R', A.x, A.z); a.use('R', true); run(3.25);                                                   // planted on A
  at('B', A.x + 1, A.z); a.use('B', true); run(SND.defuse + 0.25);                                  // defused
  run(ROUND_GAP_S + 0.25);                                                                           // round 2
  at('B', 0, -14); at('R', B.x, B.z); a.use('R', true); run(3.25); run(SND.fuse + 0.25);           // planted on B, the fuse runs out
  run(ROUND_GAP_S + 0.25);                                                                           // round 3
  adv(SPAWN_PROTECT_S + 1); at('B', 0, -14); at('R', 0, -40);
  a.hit({ i: 'R', t: 'B', d: 40, z: 'torso' }); a.hit({ i: 'B', t: 'R', d: 60, z: 'torso' }); a.hit({ i: 'B', t: 'R', d: 60, z: 'head' });
  return out;
}

function ctf() { // me = A (blue). Take, die (dropped), returned by touch, take again, capture → blue wins 1:0.
  const { a, out, run, at, adv } = match('ctf', { scoreLimit: 1 });
  a.join('A', 'BLUE-1', 'blue'); a.join('B', 'RED-1', 'red'); a.start(); adv(SPAWN_PROTECT_S + 1);
  const red = CTF.bases.red, blue = CTF.bases.blue;
  at('B', 0, -120); at('A', red.x, red.z); run(0.25); at('A', 0, -100); run(0.25);
  a.hit({ i: 'B', t: 'A', d: 120, z: 'torso' });
  at('B', 0, -100); run(0.25);                                       // red touches its dropped flag: returned
  run(RESPAWN_S); adv(SPAWN_PROTECT_S + 1); at('B', 0, -120);
  at('A', red.x, red.z); run(0.25); at('A', blue.x, blue.z); run(0.25);
  return out;
}

function dom() { // me = A (blue). Capture point A alone, score ticks, first to 3.
  const { a, out, run, at } = match('dom', { scoreLimit: 3 });
  a.join('A', 'BLUE-1', 'blue'); a.join('B', 'RED-1', 'red'); a.start();
  const p = DOM.points[0]; at('A', p.x, p.z); at('B', 0, -180); run(DOM.capture + 4);
  return out;
}

// ---------- 2. client messages exactly as mp.js builds them (same inputs as NetProtocolTests) ----------
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000; // mp.js:25, :200
const S = JSON.stringify;
const builders = [
  // mp.js:262-263 — st (with shots: onShot mp.js:215, at most 4)
  ['st', S({ k: 'st', p: [r2(12.345), r2(3.004999), r2(-98.765)], y: r3(3.14159265), pt: r3(-0.12345), s: 1, w: 'ak', a: 1,
    sh: [[r2(0.125), r2(-0.125), r2(1e-9), r3(0.0005), r3(-0.0005), r3(-0.9999996)], [r2(1), r2(2), r2(3), r3(0), r3(0), r3(-1)]] })],
  ['st_dead', S({ k: 'st', p: [r2(-0.004), r2(0), r2(-14)], y: r3(-3.14159), pt: r3(0), s: 0, w: 'm4', a: 0 })],
  // mp.js:200 — hit claim (impact point optional)
  ['hit', S({ k: 'hit', t: 'pB', d: r1(33.35), z: 'head', sp: [r2(1.005), r2(0), r2(-20.115)], o: [r2(1.005), r2(1.62), r2(-20.115)], h: [r2(1.5), r2(1.7), r2(-36.004)] })],
  ['hit_noimpact', S({ k: 'hit', t: 'pB', d: r1(12), z: 'limb', sp: [1, 0, 2], o: [1, 1.6, 2], h: undefined })],
  // mp.js:204 — grenade, mp.js:207 — its explosion, mp.js:209 — prop, mp.js:70 — team, mpobj.js update — use
  ['nade', S({ k: 'nade', id: 'n1', p: [r2(5.001), r2(1.6), r2(-60)], v: [r2(3.333), r2(4.5), r2(-12.25)] })],
  ['boom', S({ k: 'boom', id: 'n1', p: [r2(11.111), r2(0.4), r2(-60)] })],
  ['prop', S({ k: 'prop', idx: 17 })],
  ['team', S({ k: 'team', team: 'red' })],
  ['use_on', S({ k: 'use', on: true })], ['use_off', S({ k: 'use', on: false })],
  // mp.js:68-73 — leader controls (dedicated server)
  ['mode', S({ k: 'mode', mode: 'snd' })], ['start', S({ k: 'start' })], ['reset', S({ k: 'reset' })],
  ['rules', S({ k: 'rules', rules: { scoreLimit: 9999, timeLimit: 10 } })],
  ['rules_all', S({ k: 'rules', rules: { scoreLimit: 30, timeLimit: 600, roundsToWin: 4, roundTime: 90, respawn: 3, perTeam: 5 } })],
  // mp.js:57 / :115 — join (Supabase host path; the dedicated server joins through the URL query instead)
  ['join', S({ k: 'join', n: 'OPERATOR-7Q2' })], ['join_team', S({ k: 'join', n: 'OP "Q"\\', tm: 'blue' })],
  // mp-server.mjs:62 — chat
  ['chat', S({ k: 'chat', t: 'gg\nwp é中' })],
];

// JSON.stringify number text for MiniJson.FormatNumber: random bit patterns (every magnitude, subnormals) and protocol-rounded values
let seed = 20261204; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const numbers = [], dv = new DataView(new ArrayBuffer(8));
for (let i = 0; i < 400; i++) { dv.setUint32(0, Math.floor(rnd() * 2 ** 32)); dv.setUint32(4, Math.floor(rnd() * 2 ** 32)); const v = dv.getFloat64(0); if (Number.isFinite(v)) numbers.push(JSON.stringify(v)); }
for (let i = 0; i < 200; i++) { const v = (rnd() - 0.5) * 2 * 10 ** Math.floor(rnd() * 8 - 3); numbers.push(JSON.stringify(r2(v)), JSON.stringify(r3(v)), JSON.stringify(v)); }

// ---------- 3. the same messages against the real dedicated server ----------
const { WebSocket } = createRequire(join(ss, 'package.json'))('ws');
const PORT = 21000 + Math.floor(Math.random() * 20000);
const srv = spawn(process.execPath, [join(ss, 'server', 'mp-server.mjs')], { cwd: ss, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client(id, name) {
  const got = [], ws = new WebSocket(`ws://localhost:${PORT}/?room=FIXTURE&id=${id}&name=${encodeURIComponent(name)}`);
  ws.on('message', (d) => got.push(String(d)));
  return new Promise((res, rej) => { ws.on('open', () => res({ ws, got })); ws.on('error', rej); });
}
const B = Object.fromEntries(builders);
const UA = await client('uA', 'UNITY-A'); await sleep(150);
const UB = await client('uB', 'UNITY-B'); await sleep(150);
const send = async (s, ms = 120) => { UA.ws.send(s); await sleep(ms); };
await send(S({ k: 'mode', mode: 'ffa' })); await send(B.rules); await send(B.start); await sleep(SPAWN_PROTECT_S * 1000 + 200);
await send(B.st); await send(B.st_dead); await send(B.nade); await send(B.boom); await send(B.boom); await send(B.prop);
await send(S({ k: 'prop', idx: 999999 })); await send(B.hit); await send(B.use_on); await send(B.team); await send(B.chat); await send(B.reset);
UB.ws.close(); await sleep(200); UA.ws.close(); srv.kill();
const liveA = UA.got, liveB = UB.got, parsed = liveA.map((s) => JSON.parse(s));
// the server must have taken every message the way it takes the web client's
const snaps = parsed.filter((m) => m.k === 'snap'), row = snaps.length && snaps[0].s.find((r) => r[0] === 'uA');
if (!row || row[1] !== 12.35 || row[4] !== 3.142 || row[7] !== 'ak' || row[8] !== 1 || !Array.isArray(row[9])) fail('st not echoed in snap: ' + JSON.stringify(snaps[0]));
if (!liveB.some((s) => { const m = JSON.parse(s); return m.k === 'nade' && m.f === 'uA' && m.id === 'n1'; })) fail('nade not relayed');
if (!parsed.some((m) => m.k === 'boom' && m.i === 'uA')) fail('boom not accepted');
if (!parsed.some((m) => m.k === 'reject' && m.why === 'unknown grenade')) fail('second boom not rejected');
if (!parsed.some((m) => m.k === 'reject' && m.why === 'unknown prop')) fail('unknown prop not rejected');
if (!parsed.some((m) => m.k === 'roster' && m.custom && m.custom.scoreLimit === 500 && m.custom.timeLimit === 60)) fail('rules not clamped/applied');
if (!parsed.some((m) => m.k === 'start' && m.mode === 'ffa')) fail('start not accepted');
if (!parsed.some((m) => m.k === 'chat' && m.t === 'gg\nwp é中')) fail('chat not relayed');
if (!parsed.some((m) => m.k === 'left' && m.i === 'uB')) fail('left missing');
if (parsed.at(-1).k !== 'peers' && !parsed.some((m) => m.k === 'peers' && m.ids.length === 1)) fail('peers after leave missing');

// ---------- 4. write the C# fixture ----------
const seq = (name, rows, me) => `        /// <summary>${name}: (seconds since the match was created, event JSON) in emit order. Me = "${me}".</summary>
        public static readonly (double t, string json)[] ${name} =
        {
${rows.map(([t, j]) => `            (${t}, ${lit(j)}),`).join('\n')}
        };`;
const arr = (name, rows) => `        public static readonly string[] ${name} =
        {
${rows.map((j) => `            ${lit(j)},`).join('\n')}
        };`;
const tables = { MODES, RULE_LIMITS, SND, DOM, CTF, ROUND_GAP_S, ASSIST_MIN, ASSIST_WINDOW_S, RESPAWN_S, MAX_HP, NADES_PER_LIFE, SPAWN_PROTECT_S };
writeFileSync(join(here, '..', 'Assets', 'Tests', 'EditMode', 'NetFixture.g.cs'), `// <auto-generated> by apps/unity-studio/Tools~/gen-net-fixture.mjs from apps/special-soldier/src/net/{authority,modes,mp}.js
// and server/mp-server.mjs (live run). Do not edit.
namespace SpecialSoldier.Core.Tests
{
    public static class NetFixture
    {
        /// <summary>modes.js / authority.js constants the C# NetModes mirror must match.</summary>
        public const string Tables = ${lit(JSON.stringify(tables))};

${seq('Ffa', ffa(), 'A')}

${seq('Snd', snd(), 'B')}

${seq('Ctf', ctf(), 'A')}

${seq('Dom', dom(), 'A')}

        /// <summary>Numbers as JSON.stringify prints them.</summary>
${arr('Numbers', numbers)}

        /// <summary>Client messages exactly as mp.js builds them (name, JSON).</summary>
        public static readonly (string name, string json)[] Builders =
        {
${builders.map(([n, j]) => `            (${lit(n)}, ${lit(j)}),`).join('\n')}
        };

        /// <summary>Live mp-server.mjs run: everything client "uA" (leader) received, in order.</summary>
${arr('LiveA', liveA)}

        /// <summary>Live mp-server.mjs run: everything client "uB" received, in order.</summary>
${arr('LiveB', liveB)}
    }
}
`);
console.log(`NetFixture.g.cs: ffa/snd/ctf/dom events + ${builders.length} builder messages + live server ${liveA.length}/${liveB.length} messages`);
process.exit(0);
