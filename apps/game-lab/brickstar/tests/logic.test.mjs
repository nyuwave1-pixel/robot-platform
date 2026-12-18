import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, newGame, step, encodeInputs, decodeInputs, continueRun, LIVES, MAX_TICKS } from '../src/logic.js';
import { verify } from '../src/verify.js';
import { LEVELS } from '../src/levels.js';
import { botInput } from '../src/bot.js';

const play = (id, pick) => { const S = newGame(id), codes = []; while (true) { const c = pick(S); codes.push(c); if (!step(S, c)) break; } return { S, codes }; };

test('ten stages, unique ids, rows 10 wide, each has breakable blocks', () => {
  assert.equal(STAGES.length, 10); assert.equal(new Set(STAGES.map((s) => s.id)).size, 10); assert.equal(LEVELS.length, 10);
  for (const s of STAGES) { for (const r of s.rows) assert.equal(r.length, 10, s.id); assert.ok(newGame(s.id).left > 0); }
});
test('input encoding round-trips and rejects bad tokens', () => {
  const c = [0, 0, 1, 2, 2, 2, 5, 3, 3, 0]; assert.deepEqual(decodeInputs(encodeInputs(c)), c);
  assert.throws(() => decodeInputs('z3')); assert.throws(() => decodeInputs('a0')); assert.throws(() => decodeInputs('a5', 3));
});
test('same inputs give the same game (deterministic)', () => {
  const a = play('s4', (S) => botInput(S)), b = newGame('s4');
  for (const c of a.codes) step(b, c);
  assert.deepEqual(b.result, a.S.result);
});
test('bot clears every stage and verify agrees on the score', () => {
  STAGES.forEach((s, i) => {
    const { S, codes } = play(s.id, (S) => botInput(S));
    assert.ok(S.result.won, s.id);
    const v = verify(i, { inputs: encodeInputs(codes) });
    assert.ok(v.ok, s.id); assert.equal(v.score, S.result.score); assert.equal(v.grade, S.result.grade); assert.equal(v.stars, { S: 3, A: 2, B: 1 }[v.grade] || 0, s.id);
  });
});
test('doing nothing loses all lives; verify refuses a lost run', () => {
  const { S, codes } = play('s1', () => 0);
  assert.equal(S.result.won, false); assert.equal(S.result.lost, LIVES); assert.ok(S.t < MAX_TICKS);
  assert.equal(verify(0, { inputs: encodeInputs(codes) }).ok, false);
});
test('verify refuses extra inputs after the clear, junk and wrong stages', () => {
  const { codes } = play('s1', (S) => botInput(S));
  assert.equal(verify(0, { inputs: encodeInputs([...codes, 0, 0]) }).ok, false);
  assert.equal(verify(0, { inputs: 'q9' }).ok, false); assert.equal(verify(0, {}).ok, false); assert.equal(verify(99, { inputs: 'a1' }).ok, false);
  assert.equal(verify(1, { inputs: encodeInputs(codes) }).ok, false);
});
test('metal never breaks, blast blocks break their neighbours', () => {
  const S = newGame('s4'), x = S.bricks.find((b) => b.k === 'X');
  const near = S.bricks.filter((b) => b !== x && Math.abs(b.x - x.x) <= 32 && Math.abs(b.y - x.y) <= 16);
  S.balls = [{ x: x.x + 16, y: x.y + 16 + 4, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }]; step(S, 0);
  assert.equal(x.alive, false); assert.ok(near.every((b) => !b.alive));
  const M = newGame('s3'), m = M.bricks.find((b) => b.k === 'M');
  M.balls = [{ x: m.x + 16, y: m.y + 16 + 4, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }]; step(M, 0);
  assert.ok(m.alive);
});
test('grades: S needs no lost ball and par time; continue makes the run unranked', () => {
  const { S } = play('s1', (S) => botInput(S)); assert.equal(S.result.lost, 0);
  assert.equal(S.result.grade, S.result.seconds <= STAGES[0].par ? 'S' : 'A');
  const L = play('s1', () => 0).S; assert.ok(continueRun(L)); assert.equal(L.unranked, true); assert.equal(L.lives, 1); assert.equal(L.result, null);
});

// ---- 0.9: stars / unlock progression, survival mode, pierce capsule ----
import { progress, nextStarHint, newSurvival, sinkTicks, DANGER_Y, SWEEP_BONUS, POWERS, BH, BY } from '../src/logic.js';
import { verifySurvival } from '../src/verify.js';

test('existing stages replay exactly as before (bot scores and lengths are unchanged)', () => {
  const golden = { s1: [8786, 6169], s2: [8439, 18067], s3: [7035, 22708], s4: [11290, 13768], s5: [8854, 20293], s6: [9772, 26241], s7: [10136, 29096], s8: [15539, 16007], s9: [11313, 11770], s10: [12096, 18033] };
  for (const s of STAGES) { const { S } = play(s.id, (S) => botInput(S)); assert.deepEqual([S.result.score, S.t], golden[s.id], s.id); }
});
test('progress: stars add up, a stage opens after the one before it, survival after 3 clears', () => {
  const p0 = progress(null);
  assert.equal(p0.stars, 0); assert.equal(p0.max, 30); assert.equal(p0.next, 0); assert.equal(p0.survival, false);
  assert.deepEqual(p0.stages.map((s) => s.open), [true, ...Array(9).fill(false)]);
  const p = progress({ s1: { n: 9000, g: 'S' }, s2: { n: 8000, g: 'B' }, s3: { n: 1, g: 'A' }, s7: { n: 5, g: 'A' }, s9: { n: 5, g: 'C' } });
  assert.equal(p.stars, 3 + 1 + 2 + 2); assert.equal(p.cleared, 4); assert.equal(p.survival, true); assert.equal(p.next, 3);
  assert.deepEqual(p.stages.map((s) => s.open), [true, true, true, true, false, false, true, true, false, false]);   // a C (failed) record opens nothing
  assert.equal(progress({ s1: { n: 1, g: 'A' }, s2: { n: 1, g: 'A' } }).survival, false);
});
test('nextStarHint says what the next star needs', () => {
  assert.equal(nextStarHint({ won: true, grade: 'S', seconds: 50, lost: 0 }, 75), null);
  assert.equal(nextStarHint({ won: true, grade: 'A', seconds: 90, lost: 0 }, 75), 'par');
  assert.equal(nextStarHint({ won: true, grade: 'A', seconds: 50, lost: 1 }, 75), 'miss');
  assert.equal(nextStarHint({ won: true, grade: 'A', seconds: 90, lost: 1 }, 75), 'both');
  assert.equal(nextStarHint({ won: true, grade: 'B', seconds: 50, lost: 2 }, 75), 'miss');
  assert.equal(nextStarHint({ won: false, grade: 'C' }, 75), null);
});
test('survival: same seed gives the same wall and game; different seeds differ; the wall does not depend on play', () => {
  const wall = (S) => S.bricks.map((b) => `${b.x},${b.y},${b.k}`).join(' ');
  assert.equal(wall(newSurvival(7)), wall(newSurvival(7))); assert.notEqual(wall(newSurvival(7)), wall(newSurvival(8)));
  const a = newSurvival(7), codes = []; while (a.t < 6000) { const c = botInput(a); codes.push(c); if (!step(a, c)) break; }
  const b = newSurvival(7); for (const c of codes) step(b, c);
  assert.equal(b.score, a.score); assert.equal(wall(b), wall(a));
  // each new row is the same whether you play well or do nothing
  const rowsSeen = (pick) => { const G = newSurvival(7), seen = []; G.lives = 99; while (seen.length < 3 && step(G, pick(G))) if (G.events.some((e) => e.sink)) seen.push(G.bricks.filter((x) => x.y === BY).map((x) => x.x + x.k).join(' ')); return seen; };
  const idle = rowsSeen(() => 0), act = rowsSeen((G) => botInput(G));
  assert.equal(idle.length, 3); assert.deepEqual(act, idle);
});
test('survival: rows sink on a timer that gets faster, and the run ends when the wall reaches the line', () => {
  assert.equal(sinkTicks(4), 972); assert.equal(sinkTicks(200), 480); assert.ok(sinkTicks(10) > sinkTicks(11));
  const S = newSurvival(3); assert.equal(S.rows, 4); assert.equal(S.mode, 'survival'); assert.ok(S.left > 0);
  S.lives = 99; S.balls = [{ x: 180, y: 540, vx: 0, vy: 0, stuck: true, off: 0, hold: -1e9 }];   // a ball that never launches: only the wall can end it
  let sinks = 0, on = true; while (on) { on = step(S, 0); if (S.events.some((e) => e.sink)) { sinks++; if (on) S.balls[0].hold = -1e9; } }
  assert.ok(S.events.some((e) => e.crush));
  assert.ok(S.result && S.result.survival && !S.result.won && !S.result.full);
  assert.ok(S.bricks.some((b) => b.alive && b.k !== 'M' && b.y + BH > DANGER_Y));
  assert.ok(S.bricks.every((b) => !(b.alive && b.k === 'M' && b.y + BH > DANGER_Y)));   // metal falls away instead of crushing
  assert.equal(S.result.rows, 4 + sinks); assert.equal(continueRun(S), false);
});
test('survival: clearing the whole wall gives the sweep bonus and brings the next row at once', () => {
  const S = newSurvival(5); S.bricks = S.bricks.filter((b) => b.y === BY && b.k !== 'M').slice(0, 1); S.left = 1;
  const br = S.bricks[0]; br.k = '1'; br.hp = br.max = 1;
  S.balls = [{ x: br.x + 16, y: br.y + 16 + 4, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }];
  const before = S.rows; assert.equal(step(S, 0), true);
  assert.ok(S.events.some((e) => e.sweep)); assert.equal(S.rows, before + 1); assert.ok(S.left > 0); assert.equal(S.result, null);
  assert.equal(S.score, 50 + SWEEP_BONUS); assert.equal(S.sweeps, 1);
});
test('pierce: the ball flies through breakable blocks without bouncing, but still bounces off metal', () => {
  assert.equal(POWERS.pierce.t, 8);
  const S = newSurvival(5), three = [0, 1, 2].map((i) => ({ x: 148, y: 200 - i * BH, k: '2', hp: 2, max: 2, alive: true }));
  S.bricks = [...three, { x: 20, y: 64, k: '1', hp: 1, max: 1, alive: true }]; S.left = 4; S.fx.pierce = 8; S.nextSink = 1e9;
  S.balls = [{ x: 164, y: 200 + BH + 6, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }];
  let ok = true; for (let i = 0; i < 30 && three.some((b) => b.alive); i++) { step(S, 0); if (S.balls[0].vy > 0) ok = false; }
  assert.ok(ok); assert.ok(three.every((b) => !b.alive)); assert.equal(S.left, 1); assert.equal(S.broken, 3);
  const M = newSurvival(5); M.bricks = [{ x: 148, y: 200, k: 'M', hp: Infinity, max: Infinity, alive: true }, { x: 20, y: 64, k: '1', hp: 1, max: 1, alive: true }]; M.left = 1; M.fx.pierce = 8; M.nextSink = 1e9;
  M.balls = [{ x: 164, y: 200 + BH + 4, vx: 0, vy: -300, stuck: false, off: 0, hold: 0 }]; step(M, 0);
  assert.ok(M.balls[0].vy > 0); assert.ok(M.bricks[0].alive);
  // the ten ranked stages never roll a pierce capsule
  const { S: R1 } = play('s4', (S) => { assert.ok(!S.caps.some((c) => c.kind === 'pierce')); return botInput(S); }); assert.ok(R1.result.won);
});
test('verifySurvival replays a finished run, and refuses unfinished runs, extra inputs, wrong seeds and junk', () => {
  const S = newSurvival(20802), codes = []; while (true) { const c = botInput(S); codes.push(c); if (!step(S, c)) break; }
  const proof = { seed: 20802, inputs: encodeInputs(codes) }, v = verifySurvival(proof);
  assert.ok(v.ok); assert.equal(v.score, S.result.score); assert.equal(v.metric, S.result.score); assert.equal(v.rows, S.result.rows);
  assert.equal(verifySurvival({ seed: 20802, inputs: encodeInputs(codes.slice(0, 5000)) }).ok, false);
  assert.equal(verifySurvival({ seed: 20802, inputs: encodeInputs([...codes, 0]) }).ok, false);
  const w = verifySurvival({ seed: 20803, inputs: proof.inputs }); assert.ok(!w.ok || w.score !== v.score);
  for (const bad of [null, {}, { seed: 0, inputs: 'a1' }, { seed: 1.5, inputs: 'a1' }, { seed: '1', inputs: 'a1' }, { seed: 1, inputs: 'q9' }, { seed: 1 }]) assert.equal(verifySurvival(bad).ok, false);
  assert.equal(verify(0, proof).ok, false);   // a survival proof is not a stage clear
});
