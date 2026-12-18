// Rules v2: targeting priority (aim command, t-token), the next-wave preview, and that both stay inside the replay proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, canDo, tick, finishWave, decode, encode, wavePreview, aimOf, AIMS, AIM_IDS, FOES, LEVELS, RULES_VERSION } from '../src/logic.js';
import { bot } from '../src/bot.js';
import { verify } from '../src/verify.js';

/** A wave already running on the straight l3 road with one arrow tower at (5,2) and hand-placed foes in its range. */
function duel(aim) {
  const S = newGame('l3'); apply(S, { a: 'build', x: 5, y: 2, k: 'arrow' });
  if (aim) apply(S, { a: 'aim', x: 5, y: 2, m: aim });
  apply(S, { a: 'wave' }); S.spawn = [];
  S.foes = [{ id: 1, kind: 'runner', hp: 30, d: 6.0, slowT: 0, slowK: 0 }, { id: 2, kind: 'brute', hp: 130, d: 5.0, slowT: 0, slowK: 0 }, { id: 3, kind: 'swarm', hp: 14, d: 4.5, slowT: 0, slowK: 0 }];
  tick(S);
  return Object.fromEntries(S.foes.map((f) => [f.id, f.hp]));
}

test('aim: each priority picks a different foe; the default is the v1 "furthest along" rule', () => {
  assert.equal(RULES_VERSION, 2);
  assert.deepEqual(duel(), { 1: 24, 2: 130, 3: 14 });           // first → the runner in front
  assert.deepEqual(duel('last'), { 1: 30, 2: 130, 3: 8 });      // last → the swarmling at the back
  assert.deepEqual(duel('strong'), { 1: 30, 2: 124, 3: 14 });   // strong → the brute
  assert.deepEqual(duel('weak'), { 1: 30, 2: 130, 3: 8 });      // weak → the swarmling
  assert.equal(aimOf({}), 'first'); assert.equal(aimOf({ aim: 'nope' }), 'first');
});

test('aim: equal hit points fall back to the foe furthest along', () => {
  for (const m of ['strong', 'weak']) {
    const S = newGame('l3'); apply(S, { a: 'build', x: 5, y: 2, k: 'arrow' }); apply(S, { a: 'aim', x: 5, y: 2, m }); apply(S, { a: 'wave' }); S.spawn = [];
    S.foes = [{ id: 1, kind: 'runner', hp: 30, d: 4.5, slowT: 0, slowK: 0 }, { id: 2, kind: 'runner', hp: 30, d: 6.0, slowT: 0, slowK: 0 }];
    tick(S); assert.deepEqual(S.foes.map((f) => f.hp), [30, 24], m);
  }
});

test('aim command: free, build phase only, needs a tower and a real, different mode; survives an upgrade', () => {
  const S = newGame('l1');
  assert.equal(canDo(S, { a: 'aim', x: 3, y: 3, m: 'strong' }), 'none');
  apply(S, { a: 'build', x: 3, y: 3, k: 'arrow' }); const g = S.gold;
  assert.equal(canDo(S, { a: 'aim', x: 3, y: 3, m: 'first' }), 'same');
  assert.equal(canDo(S, { a: 'aim', x: 3, y: 3, m: 'toString' }), 'mode');
  assert.equal(canDo(S, { a: 'aim', x: 3, y: 3, m: 'closest' }), 'mode');
  apply(S, { a: 'aim', x: 3, y: 3, m: 'strong' }); assert.equal(S.gold, g); assert.equal(S.towers[0].aim, 'strong');
  assert.throws(() => apply(S, { a: 'aim', x: 3, y: 3, m: 'strong' }));
  assert.equal(S.actions.at(-1), 't3.3s');
  apply(S, { a: 'wave' }); assert.equal(canDo(S, { a: 'aim', x: 3, y: 3, m: 'weak' }), 'busy');
  finishWave(S); apply(S, { a: 'up', x: 3, y: 3 }); assert.equal(aimOf(S.towers[0]), 'strong');
});

test('aim tokens round-trip and bad ones are rejected', () => {
  for (const m of AIM_IDS) { const c = { a: 'aim', x: 11, y: 7, m }; assert.equal(encode(c), `t11.7${AIMS[m].code}`); assert.deepEqual(decode(encode(c)), c); }
  for (const bad of ['t3.4', 't3.4x', 't3.4ff', 't.4f', 'T3.4f']) assert.equal(decode(bad), null, bad);
});

test('wavePreview: groups in spawn order with honest totals, null after the last wave, and it never changes the game', () => {
  const S = newGame('l4'), snap = JSON.stringify({ ...S, P: 0 });
  LEVELS.find((l) => l.id === 'l4').waves.forEach((W, i) => {
    const p = wavePreview(S, i);
    assert.deepEqual(p.groups.map((g) => [g.kind, g.count, g.gap]), W);
    assert.equal(p.count, W.reduce((n, g) => n + g[1], 0));
    assert.equal(p.hp, W.reduce((n, g) => n + FOES[g[0]].hp * g[1], 0));
    assert.equal(p.bounty, W.reduce((n, g) => n + FOES[g[0]].bounty * g[1], 0));
    assert.equal(p.clearBonus, 20 + 5 * (i + 1));
  });
  const last = wavePreview(S, 6); assert.equal(last.boss, true); assert.equal(last.armor, 3); assert.equal(last.leak, 30);
  assert.equal(wavePreview(S, 7), null);
  assert.equal(JSON.stringify({ ...S, P: 0 }), snap);
  // the preview matches what the wave really does: an undefended wave leaks exactly `leak` lives' worth and lasts `seconds`
  const A = newGame('l1'), p = wavePreview(A); assert.equal(p.index, 0); assert.equal(p.leak, 8);
  apply(A, { a: 'wave' }); let t = 0; while (A.phase === 'wave') { tick(A); t = A.phase === 'wave' ? A.t : t + 0.05; }
  assert.equal(A.leaks, p.count); assert.ok(Math.abs(t - p.seconds) <= 0.11, `${t} vs ${p.seconds}`);
  assert.equal(wavePreview(A).index, 1);
});

test('verify replays aim tokens: same score as the live game, and the priority really changes the outcome', () => {
  // the bot's winning l4 list, with every tower built before the boss wave re-aimed at the strongest foe just before it
  const base = bot(newGame('l4')).actions, at = base.lastIndexOf('w');
  const built = new Map(); for (const tok of base.slice(0, at)) { const c = decode(tok); if (c.a === 'build') built.set(`${c.x}.${c.y}`, c); if (c.a === 'sell') built.delete(`${c.x}.${c.y}`); }
  const aims = [...built.values()].map((c) => encode({ a: 'aim', x: c.x, y: c.y, m: 'strong' }));
  assert.ok(aims.length > 0);
  const tokens = [...base.slice(0, at), ...aims, ...base.slice(at)];
  const S = newGame('l4'); for (const tok of tokens) apply(S, decode(tok)); finishWave(S);
  assert.ok(S.result); assert.deepEqual(S.actions, tokens);
  const r = verify(3, { actions: tokens.join(',') });
  assert.equal(r.won, S.result.won); assert.equal(r.score, S.result.score); assert.equal(r.kills, S.result.kills); assert.equal(r.ok, S.result.won);
  assert.equal(verify(3, { actions: base.join(',') }).ok, true);
  // a thin l1 defence: the same build order ends differently under each priority, and verify reports each one
  const thin = (aim) => verify(0, { actions: ['b4.2a,b6.5a', aim, 'w,u4.2,w,u6.5,w,b4.5c,w,w'].filter(Boolean).join(',') });
  assert.deepEqual(thin(''), { ok: true, metric: 1504, won: true, score: 1504, lives: 2, leaks: 16, kills: 48, grade: 'C', stars: 0 });
  assert.deepEqual(thin('t4.2w,t6.5w'), { ok: true, metric: 1819, won: true, score: 1819, lives: 5, leaks: 13, kills: 51, grade: 'C', stars: 0 });
  assert.equal(thin('t4.2s,t6.5s').ok, false); assert.equal(thin('t4.2l,t6.5l').ok, false);
  assert.deepEqual(thin('t4.2w,t4.2f,t6.5l,t6.5f'), thin(''), 'switching back to "first" is the v1 rule again');
  // illegal aim tokens void the proof
  assert.equal(verify(3, { actions: ['t0.7s', ...base].join(',') }).ok, false, 'no tower there');
  assert.equal(verify(3, { actions: [...base.slice(0, at), aims[0], aims[0], ...base.slice(at)].join(',') }).ok, false, 'same mode twice');
  assert.equal(verify(3, { actions: [...base.slice(0, at), 't1.1x', ...base.slice(at)].join(',') }).ok, false, 'unknown mode');
});
