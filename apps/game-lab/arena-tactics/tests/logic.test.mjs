import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, canDo, reach, sight, damage, decode, encode, MISSIONS, TURN_LIMIT, grade } from '../src/logic.js';
import { bestRun, simulate } from '../src/bot.js';

test('missions parse: 3 heroes, enemies, 8x8', () => {
  for (const m of MISSIONS) {
    const S = newGame(m.id); assert.equal(S.map.length, 8); assert.ok(S.map.every((r) => r.length === 8));
    assert.equal(S.units.filter((u) => u.side === 'p').length, 3); assert.ok(S.units.some((u) => u.side === 'e'));
  }
});

test('movement stays within move points and around walls and units', () => {
  const S = newGame('m1'), v = S.units.find((u) => u.kind === 'vanguard');
  for (const [x, y] of reach(S, v)) assert.ok(Math.abs(x - v.x) + Math.abs(y - v.y) <= 3);
  assert.equal(canDo(S, { a: 'move', u: v.id, x: v.x + 5, y: v.y }), 'far');
  apply(S, { a: 'move', u: v.id, x: v.x, y: v.y - 2 });
  assert.equal(canDo(S, { a: 'move', u: v.id, x: v.x, y: v.y - 1 }), 'moved');
});

test('walls block sight; cover cuts ranged damage; high ground adds range and damage', () => {
  const S = newGame('m2');
  assert.equal(sight(S, { x: 3, y: 2 }, { x: 3, y: 5 }), false);   // the ## at row 3
  const R = { kind: 'ranger', side: 'p', x: 0, y: 7 }, T = { kind: 'grunt', side: 'e', x: 1, y: 5, hp: 8 };
  assert.equal(damage(S, R, T), 4 - 2);                              // grunt on cover (1,5)
  const H = newGame('m3'); const A = { kind: 'ranger', side: 'p', x: 0, y: 0 }, B = { kind: 'grunt', side: 'e', x: 0, y: 3, hp: 8 };
  assert.equal(damage(H, A, B), 5);                                  // shooting from high ground
});

test('enemy phase acts and the turn advances; turn limit ends a stalled fight', () => {
  const S = newGame('m1'); apply(S, { a: 'end' }); assert.equal(S.turn, 2);
  while (!S.result) apply(S, { a: 'end' });
  assert.equal(S.result.won, false); assert.ok(S.turn > TURN_LIMIT || S.result.alive === 0); assert.equal(grade(S), 'D');
});

test('an enemy mender patches up a hurt ally instead of attacking', () => {
  const S = newGame('m7'), n = S.units.find((u) => u.kind === 'mender'), b = S.units.find((u) => u.kind === 'brute');
  b.hp = 10; apply(S, { a: 'end' });
  assert.ok(b.hp > 10, 'brute healed');
  const ev = S.events.find((e) => e.healed === b.id); assert.ok(ev, 'heal event');
  assert.equal(ev.u, n.id); assert.ok(ev.n >= 1 && ev.n <= 3);   // mender acts first (lower id), so it healed the brute where it stood then
});

test('tokens round-trip', () => {
  for (const c of [{ a: 'move', u: 2, x: 7, y: 0 }, { a: 'attack', u: 0, t: 11 }, { a: 'heal', u: 2, t: 1 }, { a: 'wait', u: 1 }, { a: 'end' }]) assert.deepEqual(decode(encode(c)), c);
  assert.equal(decode('m1.89'), null);
});

test('every mission can be won by the test bot', () => {
  for (const r of simulate()) assert.ok(r.won, `${r.id} not won`);
  assert.equal(grade(bestRun('m1')), 'S');
});

// ---- guard (경계) + danger zone
import { dangerZone, tile } from '../src/logic.js';
const heroOf = (S, kind) => S.units.find((u) => u.kind === kind);

test('guard: the first enemy that walks into range is hit before it acts, once, and the stance ends', () => {
  const S = newGame('m1'), v = heroOf(S, 'vanguard'), g = heroOf(S, 'grunt');
  g.x = 1; g.y = 3;                                  // 3 steps from the vanguard at (1,6): it will walk up and strike
  apply(S, { a: 'guard', u: v.id });
  assert.equal(v.guard, true); assert.equal(v.acted, true);
  assert.equal(canDo(S, { a: 'guard', u: v.id }), 'acted'); assert.equal(canDo(S, { a: 'move', u: v.id, x: 1, y: 5 }), 'moved');
  apply(S, { a: 'end' });
  const ev = S.events.find((e) => e.u === g.id);
  assert.deepEqual(ev.ow, { by: v.id, dmg: 5 });
  assert.equal(g.hp, 8 - 5); assert.equal(ev.t, v.id, 'survivor still attacks'); assert.equal(v.hp, 14 - 4);
  assert.equal(v.guard, false); assert.equal(v.acted, false);
  apply(S, { a: 'end' }); assert.equal(g.hp, 3, 'no second free hit without guarding again');
});

test('guard: a kill cancels the enemy action; only one enemy is hit per guard; without guard nothing changes', () => {
  const S = newGame('m2'), v = heroOf(S, 'vanguard'), [g1, g2] = S.units.filter((u) => u.kind === 'grunt');
  g1.hp = 5; g1.x = 2; g1.y = 4; g2.x = 0; g2.y = 5;   // both can reach the vanguard at (2,6)…
  const r = heroOf(S, 'ranger'), m = heroOf(S, 'medic'); r.x = 7; r.y = 7; m.x = 7; m.y = 6;   // …and nobody else
  const plain = structuredClone(S); apply(plain, { a: 'end' });
  assert.equal(plain.units[v.id].hp, 14 - 8, 'both grunts strike'); assert.ok(plain.events.every((e) => !e.ow));
  apply(S, { a: 'guard', u: v.id }); apply(S, { a: 'end' });
  const shots = S.events.filter((e) => e.ow);
  assert.equal(shots.length, 1); assert.equal(shots[0].u, g1.id);
  assert.equal(g1.hp, 0); assert.equal(shots[0].t, undefined, 'dead grunt did not attack');
  assert.equal(g2.hp, 8, 'second enemy not hit by the same guard'); assert.equal(v.hp, 14 - 4, 'only the second grunt struck');
});

test('guard: a ranged hero needs range and sight; cover still cuts the reaction shot', () => {
  const S = newGame('m2'), r = heroOf(S, 'ranger'), a = S.units.find((u) => u.kind === 'archer');
  apply(S, { a: 'guard', u: r.id }); apply(S, { a: 'end' });
  for (const e of S.events) if (e.ow) { assert.equal(e.ow.by, r.id); const t = S.units[e.u]; assert.ok(Math.abs(t.x - r.x) + Math.abs(t.y - r.y) <= 4); assert.equal(e.ow.dmg, tile(S, e.to[0], e.to[1]) === 'c' ? 2 : 4); }
  assert.equal(S.events.filter((e) => e.ow).length, 1, 'the grunt that walked into range');
  assert.equal(a.hp, 7, 'archer ended 4 squares away but behind the wall: no sight, no shot');
});

test('guard token round-trips and bad forms are rejected', () => {
  assert.deepEqual(decode(encode({ a: 'guard', u: 1 })), { a: 'guard', u: 1 }); assert.equal(encode({ a: 'guard', u: 1 }), 'g1');
  assert.equal(decode('g'), null); assert.equal(decode('g1.2'), null);
  const S = newGame('m1'); assert.equal(canDo(S, { a: 'guard', u: heroOf(S, 'grunt').id }), 'unit'); assert.equal(canDo(S, { a: 'guard', u: 9 }), 'unit');
});

test('danger zone: squares enemies can hit next turn, never walls, grows with range', () => {
  const S = newGame('m1'), z = dangerZone(S), g = heroOf(S, 'grunt');   // grunt at (2,1): move 3 + melee 1
  for (const k of z) { const [x, y] = k.split(',').map(Number); assert.notEqual(tile(S, x, y), '#'); assert.ok(Math.abs(x - g.x) + Math.abs(y - g.y) <= 4); }
  assert.ok(z.has('3,4')); assert.ok(z.has('2,0')); assert.ok(!z.has('1,6'), 'vanguard start is safe on turn 1');
  assert.ok(dangerZone(newGame('m3')).size > z.size);
  g.hp = 0; assert.equal(dangerZone(S).size, 0);
});
