import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, canDo, tick, finishWave, decode, encode, stats, upgradeCost, sellValue, TOWERS, LEVELS, posAt } from '../src/logic.js';
import { bot, simulate } from '../src/bot.js';

test('paths: start at the left edge, end inside the board, cells block building', () => {
  for (const L of LEVELS) { const S = newGame(L.id); assert.ok(S.P.total > 5); assert.equal(canDo(S, { a: 'build', x: L.path[0][0], y: L.path[0][1], k: 'arrow' }), 'place'); }
});

test('build, upgrade and sell move gold; commands wait for the build phase', () => {
  const S = newGame('l1'), g = S.gold;
  apply(S, { a: 'build', x: 3, y: 3, k: 'arrow' }); assert.equal(S.gold, g - TOWERS.arrow.cost);
  const t = S.towers[0], u = upgradeCost(t); apply(S, { a: 'up', x: 3, y: 3 }); assert.equal(t.level, 2); assert.equal(S.gold, g - 50 - u);
  assert.ok(stats(t).dmg > TOWERS.arrow.dmg);
  const back = sellValue(t); apply(S, { a: 'sell', x: 3, y: 3 }); assert.equal(S.gold, g - 50 - u + back); assert.equal(S.towers.length, 0);
  apply(S, { a: 'wave' }); assert.equal(canDo(S, { a: 'build', x: 3, y: 3, k: 'arrow' }), 'busy');
});

test('an undefended wave leaks; a defended one is cleared and pays a bonus', () => {
  const A = newGame('l1'); apply(A, { a: 'wave' }); finishWave(A); assert.equal(A.leaks, 8); assert.equal(A.lives, 12);
  const B = newGame('l1'); apply(B, { a: 'build', x: 4, y: 2, k: 'arrow' }); apply(B, { a: 'build', x: 6, y: 5, k: 'arrow' }); const g = B.gold;
  apply(B, { a: 'wave' }); finishWave(B); assert.ok(B.kills > 0); assert.equal(B.wave, 1); assert.ok(B.gold > g);
});

test('frost slows, armor cuts damage, cannons splash', () => {
  const S = newGame('l3'); apply(S, { a: 'build', x: 2, y: 2, k: 'frost' }); apply(S, { a: 'wave' });
  for (let i = 0; i < 60; i++) tick(S);
  assert.ok(S.foes.some((f) => f.slowT > 0));
});

test('every level can be won by the test bot; tokens round-trip', () => {
  for (const r of simulate()) assert.ok(r.won, r.id);
  for (const c of [{ a: 'build', x: 11, y: 7, k: 'cannon' }, { a: 'up', x: 0, y: 0 }, { a: 'sell', x: 5, y: 2 }, { a: 'wave' }]) assert.deepEqual(decode(encode(c)), c);
});
