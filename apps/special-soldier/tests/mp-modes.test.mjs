// Competitive modes (src/net/modes.js through the Authority): free for all, elimination rounds, search & destroy,
// domination, capture the flag, training, custom room rules, assists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Authority, MAX_HP, RESPAWN_S } from '../src/net/authority.js';
import { MODES, SND, DOM, CTF, cleanRules } from '../src/net/modes.js';

function setup(mode, rules, opts = {}) {
  let t = 1000; const ev = [];
  const a = new Authority({ mode, now: () => t, emit: (e) => ev.push(e), rnd: () => 0.5, ...opts });
  if (rules) a.setRules(rules);
  const adv = (s) => { t += s; }, of = (k) => ev.filter((e) => e.k === k);
  const run = (s, step = 0.25) => { for (let x = 0; x < s - 1e-9; x += step) { adv(step); a.tick(); } };
  const kill = (s, v) => { a.players.get(v).hp = 10; return a.hit({ i: s, t: v, d: 30, z: 'torso' }); };
  const at = (id, x, z, y = opts.ground ? opts.ground(x, z) : 0) => a.state(id, [x, y, z]);
  return { a, ev, adv, of, run, kill, at, team: (id) => a.players.get(id).team };
}

test('mode table: eight modes the lobby can pick', () => {
  assert.deepEqual(Object.keys(MODES).sort(), ['ctf', 'dom', 'duel', 'elim', 'ffa', 'snd', 'tdm', 'training']);
  for (const m of Object.values(MODES)) assert.ok(m.name && m.kind && m.perTeam > 0);
});

test('free for all: everyone is a foe, first to the kill limit wins by name', () => {
  const { a, adv, of, kill } = setup('ffa', { scoreLimit: 2 });
  for (const id of ['A', 'B', 'C']) a.join(id, id);
  assert.ok([...a.players.values()].every((p) => p.team === 'ffa'));
  a.setTeam('A', 'blue'); assert.equal(a.players.get('A').team, 'ffa', 'no team switch in FFA');
  a.start(); adv(3);
  assert.equal(kill('A', 'B'), true); assert.equal(of('kill')[0].respawn, RESPAWN_S);
  assert.deepEqual(a.score, { blue: 0, red: 0 }, 'kills do not touch team score');
  assert.equal(kill('A', 'C'), true);
  const e = of('end')[0]; assert.equal(e.winner, 'A'); assert.equal(e.board[0].i, 'A');
});

test('free for all: the player cap is the total, and a timeout goes to the top fragger (tie = draw)', () => {
  const { a, adv, of, kill, run } = setup('ffa', { perTeam: 3, timeLimit: 60 });
  for (const id of ['A', 'B', 'C']) a.join(id, id); assert.equal(a.join('D', 'D'), false);
  a.start(); adv(3); kill('B', 'C'); run(61);
  assert.equal(of('end')[0].winner, 'B');
});

test('elimination: no respawn, last team standing takes the round, first to N rounds wins', () => {
  const { a, adv, of, kill, run } = setup('elim', { roundsToWin: 2 });
  a.join('A', 'a', 'blue'); a.join('B', 'b', 'red'); a.start();
  assert.equal(of('round')[0].t, 'start'); assert.equal(of('round')[0].n, 1);
  adv(3); kill('A', 'B');
  assert.equal(of('kill')[0].respawn, 0);
  const r1 = of('round').find((e) => e.t === 'end'); assert.equal(r1.winner, 'blue'); assert.equal(r1.why, 'eliminated');
  run(2); assert.equal(a.players.get('B').alive, false, 'stays dead until the next round');
  run(3); assert.equal(of('round').filter((e) => e.t === 'start').length, 2); assert.equal(a.players.get('B').alive, true);
  adv(3); kill('A', 'B'); assert.equal(of('end')[0].winner, 'blue');
});

test('elimination: round timeout — more survivors win, equal is a drawn round; late joiners wait', () => {
  const { a, of, run, adv, kill } = setup('elim', { roundTime: 30 });
  a.join('A', 'a', 'blue'); a.join('B', 'b', 'red'); a.join('C', 'c', 'blue'); a.start();
  a.join('D', 'd', 'red'); assert.equal(a.players.get('D').alive, false, 'joins in at the next round');
  run(31); assert.equal(of('round').find((e) => e.t === 'end').winner, 'blue', '2 blue alive vs 1 red');
  run(5); adv(3); kill('A', 'D'); kill('B', 'C'); run(31);
  const ends = of('round').filter((e) => e.t === 'end'); assert.equal(ends[1].winner, 'draw'); assert.deepEqual(ends[1].score, { blue: 1, red: 0 });
});

test('search & destroy: attackers plant (hold 3 s, still), defenders defuse; a planted bomb outlasts the round clock', () => {
  const { a, of, run, at } = setup('snd');
  a.join('R', 'att', SND.attack); a.join('B', 'def', SND.defend); a.start();
  const site = SND.sites[0];
  at('R', site.x + 30, site.z); assert.equal(a.use('R', true), true); run(4); assert.equal(of('obj').filter((e) => e.t === 'plant').length, 0, 'not on a site');
  a.use('R', false);
  at('R', site.x, site.z); a.use('R', true); run(1); at('R', site.x + 3, site.z); run(0.5);
  assert.ok(of('obj').some((e) => e.t === 'cancel'), 'moving cancels the plant');
  a.use('R', true); run(3.25);
  const plant = of('obj').find((e) => e.t === 'plant'); assert.ok(plant); assert.equal(plant.site, 'A');
  assert.equal(a.roster().obj.site, 'A');
  at('B', plant.x + 1, plant.z); a.use('B', true); run(3); a.use('B', false); run(1);
  assert.equal(of('obj').filter((e) => e.t === 'defuse').length, 0, 'released early');
  // the round clock runs out while the bomb is planted: the round is still on
  a.round.endsAt = a.now(); run(0.5); assert.equal(of('round').filter((e) => e.t === 'end').length, 0);
  a.use('B', true); run(6.25);
  const end = of('round').find((e) => e.t === 'end'); assert.equal(end.winner, SND.defend); assert.equal(end.why, 'defused');
});

test('search & destroy: the bomb detonates on its fuse, wins for the attackers and hurts everyone near it', () => {
  const { a, of, run, at } = setup('snd');
  a.join('R', 'att', SND.attack); a.join('B', 'def', SND.defend); a.start(); run(3);
  const site = SND.sites[1]; at('R', site.x, site.z); a.use('R', true); run(3.25);
  at('R', site.x + 2, site.z); at('B', site.x - 2, site.z); // both stand next to it
  run(SND.fuse);
  assert.ok(of('obj').some((e) => e.t === 'detonate'));
  const end = of('round').find((e) => e.t === 'end'); assert.equal(end.winner, SND.attack); assert.equal(end.why, 'detonated');
  assert.equal(a.players.get('B').alive, false); assert.equal(a.players.get('R').alive, false, 'the bomb hurts the planter too');
});

test('search & destroy: time with no plant goes to the defenders; wiping the attackers after a plant does not end it', () => {
  const { a, of, run, at, adv, kill } = setup('snd', { roundTime: 30 });
  a.join('R', 'att', SND.attack); a.join('B', 'def', SND.defend); a.start();
  run(31); assert.equal(of('round').find((e) => e.t === 'end').why, 'time');
  assert.equal(of('round').find((e) => e.t === 'end').winner, SND.defend);
  run(5); const site = SND.sites[0]; at('R', site.x, site.z); a.use('R', true); run(3.25);
  adv(3); kill('B', 'R'); assert.equal(of('round').filter((e) => e.t === 'end').length, 1, 'defenders must still defuse');
});

test('domination: capture by standing alone, contested freezes, held points score until the limit', () => {
  const { a, of, run, at } = setup('dom', { scoreLimit: 5 });
  a.join('A', 'a', 'blue'); a.join('B', 'b', 'red'); a.start();
  const p = DOM.points[0]; at('A', p.x, p.z); at('B', p.x + 2, p.z);
  run(DOM.capture + 1); assert.equal(of('obj').filter((e) => e.t === 'cap').length, 0, 'contested');
  at('B', 0, -180); run(DOM.capture + 0.25);
  const cap = of('obj').find((e) => e.t === 'cap'); assert.equal(cap.id, 'A'); assert.equal(cap.team, 'blue');
  run(6); assert.ok(of('score').length > 0); assert.equal(of('end')[0].winner, 'blue');
});

test('capture the flag: take, carry home, score; a dropped flag returns on touch or after the timer', () => {
  const { a, of, run, at, adv, kill } = setup('ctf', { scoreLimit: 2 });
  a.join('A', 'a', 'blue'); a.join('B', 'b', 'red'); a.start(); adv(3);
  const red = CTF.bases.red, blue = CTF.bases.blue;
  at('A', red.x, red.z); run(0.25); assert.equal(a.obj.flags.red.carrier, 'A');
  at('A', blue.x, blue.z); run(0.25);
  const cap = of('obj').find((e) => e.t === 'capture'); assert.equal(cap.team, 'blue'); assert.equal(a.score.blue, 1);
  assert.equal(a.obj.flags.red.state, 'base');
  at('A', red.x, red.z); run(0.25); at('A', 0, -100); run(0.25); kill('B', 'A');
  assert.equal(a.obj.flags.red.state, 'dropped'); assert.equal(a.score.red, 0, 'kills do not score in CTF');
  at('B', 0, -100); run(0.25); assert.equal(a.obj.flags.red.state, 'base', 'touched by its team: returned');
  assert.ok(of('obj').some((e) => e.t === 'return'));
  run(4.25); at('A', red.x, red.z); run(0.25); at('A', 0, -60); run(0.25); a.leave('A');
  assert.equal(a.obj.flags.red.state, 'dropped'); run(CTF.returnS + 0.5); assert.equal(a.obj.flags.red.state, 'base');
});

test('training: quick respawn, no score or clock end', () => {
  const { a, of, run, adv, kill } = setup('training');
  a.join('A', 'a'); a.join('B', 'b'); a.start(); adv(3);
  for (let i = 0; i < 60; i++) { kill('A', 'B'); run(1.25); adv(3); }
  assert.equal(of('kill')[0].respawn, 1); assert.equal(of('end').length, 0); assert.equal(a.players.get('B').alive, true);
});

test('assists: damage within the window from another foe counts, small chip damage does not', () => {
  const { a, of, adv, run } = setup('tdm');
  a.join('A', 'a', 'blue'); a.join('C', 'c', 'blue'); a.join('D', 'd', 'blue'); a.join('B', 'b', 'red'); a.start(); adv(3);
  a.hit({ i: 'C', t: 'B', d: 30, z: 'torso' }); a.hit({ i: 'D', t: 'B', d: 10, z: 'limb' }); adv(0.5);
  a.players.get('B').hp = 10; a.hit({ i: 'A', t: 'B', d: 30, z: 'torso' });
  const k = of('kill')[0]; assert.deepEqual(k.as, ['C']); assert.equal(a.players.get('C').assists, 1);
  assert.equal(a.board().find((r) => r.i === 'C').a, 1);
  run(5); adv(3); a.hit({ i: 'C', t: 'B', d: 30, z: 'torso' }); adv(11); a.players.get('B').hp = 10; a.hit({ i: 'A', t: 'B', d: 30, z: 'torso' });
  assert.deepEqual(of('kill')[1].as, [], 'too long ago');
});

test('custom rules: clamped, mode-specific, lobby only, survive host migration', () => {
  assert.deepEqual(cleanRules('tdm', { scoreLimit: 9999, timeLimit: 10, perTeam: 40, roundsToWin: 3, bogus: 1 }), { scoreLimit: 500, timeLimit: 60, perTeam: 15 });
  assert.deepEqual(cleanRules('elim', { roundsToWin: 3, roundTime: 5 }), { roundsToWin: 3, roundTime: 30 });
  const { a } = setup('tdm');
  assert.equal(a.setRules({ scoreLimit: 10 }), true); assert.equal(a.cfg.scoreLimit, 10); assert.equal(a.roster().rules.custom, true);
  a.join('A', 'a'); a.join('B', 'b'); a.start(); assert.equal(a.setRules({ scoreLimit: 99 }), false);
  const b = Authority.fromRoster(a.roster(), { now: () => 2000, emit: () => {}, rnd: () => 0.5 }); assert.equal(b.cfg.scoreLimit, 10);
  a.setMode('ffa'); assert.equal(a.mode, 'tdm', 'no mode change mid-match');
});

test('switching to free for all and back keeps everyone and re-splits teams', () => {
  const { a } = setup('tdm');
  for (let i = 0; i < 6; i++) a.join('p' + i, 'P' + i);
  a.setMode('ffa'); assert.ok([...a.players.values()].every((p) => p.team === 'ffa'));
  a.setMode('tdm'); assert.equal(a.teamCount('blue'), 3); assert.equal(a.teamCount('red'), 3); assert.equal(MAX_HP, 100);
});

test('objectives count only on the ground: a player on a roof over a site cannot plant', () => {
  const { a, of, run, at } = setup('snd', null, { ground: () => 16 });
  a.join('R', 'att', SND.attack); a.join('B', 'def', SND.defend); a.start();
  const s = SND.sites[0]; at('R', s.x, s.z, 21.4); a.use('R', true); run(4);
  assert.equal(of('obj').filter((e) => e.t === 'plant').length, 0, 'on the canopy 5 m up');
  a.use('R', false); at('R', s.x, s.z); a.use('R', true); run(3.25);
  assert.equal(of('obj').filter((e) => e.t === 'plant').length, 1, 'on the ground under it');
});

test('a player killed while planting: the plant stops and clients are told (obj cancel)', () => {
  const { a, of, run, at, adv, kill } = setup('snd');
  a.join('R', 'att', SND.attack); a.join('B', 'def', SND.defend); a.start(); adv(3);
  const s = SND.sites[0]; at('R', s.x, s.z); a.use('R', true); run(1); kill('B', 'R');
  assert.ok(of('obj').some((e) => e.t === 'cancel' && e.i === 'R')); run(3); assert.equal(of('obj').filter((e) => e.t === 'plant').length, 0);
});

test('roster: a living player never shows 0 hp; reset clears the clock', () => {
  const { a, adv } = setup('tdm');
  a.join('A', 'a'); a.join('B', 'b'); a.start(); adv(3); a.players.get('B').hp = 0.3;
  assert.equal(a.roster().players.find((p) => p.i === 'B').hp, 1);
  a.reset(); assert.equal(a.roster().endsAt, 0);
});
