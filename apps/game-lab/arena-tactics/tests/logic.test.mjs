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
