// Multiplayer rules (src/net/authority.js): teams, caps, hit checks, kills, respawn, score limit, timer, host migration.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Authority, MODES, MAX_HP, RESPAWN_S } from '../src/net/authority.js';

function setup(mode = 'duel') {
  let t = 1000; const ev = [];
  const a = new Authority({ mode, now: () => t, emit: (e) => ev.push(e), rnd: () => 0.5 });
  return { a, ev, adv: (s) => { t += s; }, of: (k) => ev.filter((e) => e.k === k) };
}

test('duel: one player per team, third player is refused', () => {
  const { a, of } = setup('duel');
  assert.equal(a.join('A', 'alpha'), true); assert.equal(a.join('B', 'bravo'), true); assert.equal(a.join('C', 'charlie'), false);
  assert.deepEqual([...a.players.values()].map((p) => p.team).sort(), ['blue', 'red']);
  assert.equal(of('full').length, 1);
});

test('tdm: 15 v 15 cap, teams balanced, 31st refused', () => {
  const { a } = setup('tdm');
  for (let i = 0; i < 30; i++) assert.equal(a.join('p' + i, 'P' + i), true);
  assert.equal(a.teamCount('blue'), 15); assert.equal(a.teamCount('red'), 15); assert.equal(a.join('p30', 'late'), false);
  assert.equal(MODES.tdm.perTeam, 15);
});

test('hits are checked: friendly fire, spawn protection, damage cap, shooter drift, dead players', () => {
  const { a, adv, of } = setup('tdm');
  a.join('A', 'a'); a.join('B', 'b'); a.join('C', 'c'); a.start(); // A blue, B red, C blue
  const team = (id) => a.players.get(id).team; assert.equal(team('A'), team('C'));
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso' }), false, 'spawn protection');
  adv(3);
  assert.equal(a.hit({ i: 'A', t: 'C', d: 30, z: 'torso' }), false, 'friendly fire');
  assert.equal(a.hit({ i: 'A', t: 'B', d: 999, z: 'head' }), false, 'damage cap');
  a.state('A', [0, 0, -14]); assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [80, 0, -14] }), false, 'shooter drift');
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [1, 0, -14] }), true);
  assert.equal(a.players.get('B').hp, MAX_HP - 30); assert.equal(of('dmg').length, 1);
  assert.ok(a.rejected >= 4);
});

test('rate limit stops impossible damage per second', () => {
  const { a, adv } = setup('tdm');
  a.join('A'); a.join('B'); a.join('C'); a.join('D'); a.start(); adv(3);
  const reds = [...a.players.values()].filter((p) => p.team === 'red').map((p) => p.id), blue = [...a.players.values()].find((p) => p.team === 'blue').id;
  let ok = 0; for (let i = 0; i < 40; i++) { for (const r of reds) { a.players.get(r).hp = MAX_HP; a.players.get(r).alive = true; } if (a.hit({ i: blue, t: reds[i % 2], d: 90, z: 'torso' })) ok++; }
  assert.ok(ok <= 17, `accepted ${ok} × 90 dmg in one second`);
});

test('kill → score, respawn after the delay, duel ends at the score limit', () => {
  const { a, adv, of } = setup('duel');
  a.join('A'); a.join('B'); a.start(); adv(3);
  const killB = () => { for (let i = 0; i < 4; i++) { a.hit({ i: 'A', t: 'B', d: 30, z: 'torso' }); adv(0.3); } };
  killB(); assert.equal(of('kill').length, 1); assert.equal(a.players.get('B').alive, false); assert.equal(a.score[a.players.get('A').team], 1);
  adv(RESPAWN_S - 1); a.tick(); assert.equal(a.players.get('B').alive, false);
  adv(1.1); a.tick(); assert.equal(a.players.get('B').alive, true); assert.equal(a.players.get('B').hp, MAX_HP);
  for (let k = 1; k < MODES.duel.scoreLimit; k++) { adv(SPAWN(a)); killB(); adv(RESPAWN_S + 0.1); a.tick(); }
  assert.equal(a.phase, 'ended'); assert.equal(of('end').at(-1).winner, a.players.get('A').team);
});
const SPAWN = () => 2.1;

test('timer ends the match; equal score is a draw', () => {
  const { a, adv, of } = setup('tdm');
  a.join('A'); a.join('B'); a.start(); adv(MODES.tdm.timeLimit + 1); a.tick();
  assert.equal(a.phase, 'ended'); assert.equal(of('end')[0].winner, 'draw');
});

test('host migration rebuilds the match from the last roster', () => {
  const { a, adv } = setup('tdm');
  a.join('A', 'a'); a.join('B', 'b'); a.start(); adv(3);
  for (let i = 0; i < 4; i++) a.hit({ i: 'A', t: 'B', d: 30, z: 'torso' });
  const r = a.roster(), b = Authority.fromRoster(r, { now: () => 2000, emit: () => {} });
  assert.equal(b.phase, 'live'); assert.deepEqual(b.score, a.score); assert.equal(b.players.get('A').kills, 1); assert.equal(b.players.get('B').alive, false);
});

test('impact point must be on the target (lag window), eye near the shooter, and not through the terrain', () => {
  let t = 1000; const ev = []; const hill = (x, z) => (x > 40 && x < 60 ? 30 : 0); // a 30 m ridge between x 40 and 60
  const a = new Authority({ mode: 'duel', now: () => t, emit: (e) => ev.push(e), rnd: () => 0.5, ground: hill, strict: true });
  a.join('A'); a.join('B'); a.start(); t += 3;
  a.state('A', [0, 0, 0]); a.state('B', [20, 0, 0]);
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso' }), false, 'strict: claim without impact point');
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [25, 1.2, 0] }), false, 'impact 5 m beside the target');
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [10, 1.6, 0], h: [20, 1.2, 0] }), false, 'eye far from the shooter');
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [20, 1.2, 0] }), true, 'clean hit');
  // lag compensation: B moved 4 m after the shot; the impact at its old spot is still accepted inside the window
  t += 0.2; a.state('B', [20, 0, 4]); assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [20, 1.2, 0] }), true, 'old position within 0.6 s');
  t += 1.0; a.state('B', [20, 0, 4]); assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [20, 1.2, 0] }), false, 'old position after the window');
  // terrain: B behind the ridge
  a.state('B', [80, 0, 0]); assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [80, 1.2, 0] }), false, 'through the ridge');
  assert.ok(ev.filter((e) => e.k === 'reject').map((e) => e.why).includes('terrain'));
});

test('walls: a box between shooter and impact blocks the hit; grazing past an edge does not', async () => {
  const { segBox } = await import('../src/net/authority.js');
  assert.equal(segBox([0, 1, 0], [10, 1, 0], [4, 0, -1, 5, 3, 1]), true); assert.equal(segBox([0, 1, 0], [10, 1, 0], [4, 0, 2, 5, 3, 3]), false);
  let t = 1000; const wall = [[9, 0, -3, 10, 4, 3]];
  const a = new Authority({ mode: 'duel', now: () => t, emit: () => {}, rnd: () => 0.5, strict: true, boxes: wall });
  a.join('A'); a.join('B'); a.start(); t += 3; a.state('A', [0, 0, 0]); a.state('B', [20, 0, 0]);
  assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [20, 1.2, 0] }), false, 'through the wall');
  a.state('B', [20, 0, 12]); assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'torso', sp: [0, 0, 0], o: [0, 1.6, 0], h: [20, 1.2, 12] }), true, 'clear line beside the wall');
  a.state('B', [20, 0, 0]); assert.equal(a.hit({ i: 'A', t: 'B', d: 30, z: 'head', sp: [0, 0, 0], o: [0, 8, 0], h: [20, 1.7, 0] }), true, 'from a roof, over the top of the wall');
});
test('the real island colliders load and block a shot through a building', async () => {
  const { readFileSync } = await import('node:fs'); const boxes = JSON.parse(readFileSync(new URL('../src/net/colliders.json', import.meta.url))).boxes;
  assert.ok(boxes.length > 500, `${boxes.length} boxes`);
  const big = boxes.filter((b) => b[3] - b[0] > 6 && b[5] - b[2] > 6 && b[4] - b[1] > 3)[0]; assert.ok(big, 'a building-sized box exists');
  const cx = (big[0] + big[3]) / 2, cz = (big[2] + big[5]) / 2, y = big[1] + 1.5, a = new Authority({ mode: 'duel', boxes });
  assert.equal(a.clearOfBoxes([big[0] - 5, y, cz], [big[3] + 5, y, cz]), false, 'line through the middle of a building');
  assert.equal(a.clearOfBoxes([big[0] - 5, 200, cz], [big[3] + 5, 200, cz]), true, 'line high above the island');
  void cx;
});

test('grenades: known throw only, two per life, blast falls off with distance, cover cuts it, own grenade gives no score', () => {
  let t = 1000; const ev = []; const of = (k) => ev.filter((e) => e.k === k);
  const a = new Authority({ mode: 'tdm', now: () => t, emit: (e) => ev.push(e), rnd: () => 0.5, boxes: [[4, 0, 8, 5, 4, 12]] });
  a.join('A'); a.join('B'); a.join('C'); a.start(); t += 3; // A blue, B red, C blue
  a.state('A', [0, 0, 0]); a.state('B', [3, 0, 0]); a.state('C', [0, 0, 30]);
  assert.equal(a.boom('A', 'x1', [3, 0, 0]), false, 'boom without a throw');
  assert.equal(a.nade('A', 'n1', [0, 1.6, 0]), true); assert.equal(a.nade('A', 'n2', [0, 1.6, 0]), true); assert.equal(a.nade('A', 'n3', [0, 1.6, 0]), false, 'third grenade in one life');
  assert.equal(a.boom('A', 'n1', [80, 0, 0]), false, 'boom far from the throw point');
  assert.equal(a.boom('A', 'n2', [3, 0, 1]), true); const hpB = a.players.get('B').hp; assert.ok(hpB < 100, `B ${hpB}`);
  assert.equal(a.players.get('C').hp, 100, 'team-mate far away untouched');
  // cover: B behind the box at z 8–12, grenade on the other side
  const B = a.players.get('B'); Object.assign(B, { alive: true, hp: 100, protectUntil: 0 }); // first blast killed B; bring it back for the cover test
  a.players.get('A').nadesLeft = 2; a.state('B', [4.5, 0, 14]); const before = B.hp;
  a.nade('A', 'n4', [0, 1.6, 0]); a.boom('A', 'n4', [4.5, 0, 7.4]); const covered = before - a.players.get('B').hp;
  B.hp = 100; a.state('B', [4.5, 0, 1]); a.nade('A', 'n5', [0, 1.6, 0]); a.boom('A', 'n5', [4.5, 0, 7.4]); const open = 100 - a.players.get('B').hp;
  assert.ok(covered < open, `covered ${covered.toFixed(0)} < open ${open.toFixed(0)}`);
  // own grenade kill: death, no score
  const A = a.players.get('A'); A.nadesLeft = 1; A.hp = 10; const score = { ...a.score }; a.nade('A', 'n6', [0, 1.6, 0]); a.state('A', [0, 0, 0]); a.boom('A', 'n6', [0, 0, 0.5]);
  assert.equal(A.alive, false); assert.deepEqual(a.score, score); assert.equal(A.kills, of('kill').filter((e) => e.by === 'A' && e.i !== 'A').length);
});

// ---- destructible props (colliders.json "props": [idx, x, y, z, explosive radius]) ----
const PROPS = [[5, 0, 1, -40, 0], [6, 0, 1, -60, 6], [7, 300, 1, -60, 0]];
function propSetup() {
  let t = 1000; const ev = [];
  const a = new Authority({ mode: 'tdm', now: () => t, emit: (e) => ev.push(e), rnd: () => 0.5, props: PROPS });
  a.join('A'); a.join('B'); a.start(); t += 3; // A blue, B red; past spawn protection
  return { a, ev, of: (k) => ev.filter((e) => e.k === k), adv: (s) => { t += s; } };
}

test('props: first claim breaks it for everyone, repeats are ignored, unknown props refused', () => {
  const { a, of } = propSetup();
  assert.equal(a.prop('A', 5), true); assert.deepEqual(of('prop').map((e) => e.idx), [5]);
  assert.equal(a.prop('B', 5), false); assert.equal(of('reject').length, 0, 'a second claim of the same prop is not a cheat');
  assert.equal(a.prop('A', 99), false); assert.equal(of('reject').at(-1).why, 'unknown prop');
  assert.deepEqual(a.roster().broken, [5]);
});

test('props: only while live; a new match makes them whole again', () => {
  const { a, of } = propSetup();
  a.prop('A', 5); a.end('blue'); assert.equal(a.prop('A', 7), false);
  a.reset(); a.start(); assert.deepEqual(a.roster().broken, []);
  assert.equal(a.prop('A', 5), true); assert.equal(of('prop').length, 2);
});

test('props: explosive barrel blast hurts the other team (credited to the claimant), not teammates', () => {
  const { a, of } = propSetup();
  const blue = [...a.players.values()].find((p) => p.team === 'blue'), red = [...a.players.values()].find((p) => p.team === 'red');
  a.join('C'); const mate = a.players.get('C'); assert.equal(mate.team, 'blue'); a.spawn(mate); mate.protectUntil = 0;
  red.pos = [1, 0, -60]; mate.pos = [0, 0, -61]; blue.pos = [0, 0, -20];
  a.prop(blue.id, 6);
  const hits = of('dmg'); assert.equal(hits.length, 1); assert.equal(hits[0].i, red.id); assert.equal(hits[0].by, blue.id); assert.equal(hits[0].z, 'boom');
  assert.ok(red.hp < MAX_HP && mate.hp === MAX_HP);
});

test('props: claim rate is limited', () => {
  let t = 1000; const many = Array.from({ length: 30 }, (_, i) => [100 + i, 0, 1, -40, 0]);
  const a = new Authority({ mode: 'tdm', now: () => t, emit: () => {}, props: many }); a.join('A'); a.start();
  let ok = 0; for (const r of many) if (a.prop('A', r[0])) ok++;
  assert.ok(ok <= 12, `accepted ${ok} props in one second`); t += 1.1; assert.equal(a.prop('A', 129), true);
});

test('props: host migration keeps the broken list', () => {
  const { a } = propSetup(); a.prop('A', 5);
  const b = Authority.fromRoster(a.roster(), { props: PROPS });
  assert.equal(b.prop('A', 5), false); assert.deepEqual(b.roster().broken, [5]);
});

test('bad positions and impossible shots are refused', () => {
  const a = new Authority({ mode: 'tdm', now: () => 0 });
  a.join('a', 'A', 'red'); a.join('b', 'B', 'blue'); a.start();
  const pa = a.players.get('a'), start = pa.pos.slice();
  a.state('a', null); a.state('a', [NaN, 0, 0]); a.state('a', [9999, 0, 0]);
  assert.deepEqual(pa.pos, start);
  const pb = a.players.get('b'); pb.protectUntil = 0;
  assert.equal(a.hit({ i: 'a', t: 'b', d: 30, z: 'torso', o: [0, 1.6, 0], h: [NaN, 1, 0] }), false);
  assert.equal(a.hit({ i: 'a', t: 'b', d: 30, z: 'torso', o: [0, 1.6, 0], h: [5000, 1, 0] }), false);
});
