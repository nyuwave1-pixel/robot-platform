import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, encodeInputs, continueRun, STAGES, RUN, MODES } from '../src/logic.js';
import { LEVELS } from '../src/levels.js';
import { verify } from '../src/verify.js';
import { play } from '../src/bot.js';

test('level list is append-only: three stages, then the arcade run', () => {
  assert.deepEqual(LEVELS.map((l) => l.level), ['s1', 's2', 's3', 'run']);
  assert.deepEqual(MODES, ['s1', 's2', 's3', 'run']);
  assert.deepEqual(RUN.stages, STAGES.map((s) => s.id));
});

test('a single stage has no run rules (no extends, no stage carry-over)', () => {
  const { S } = play('s1');
  assert.equal(S.run, null); assert.equal(S.result.stages, undefined);
  assert.ok(S.p.lives <= 3, 'no extra life outside the run');
  assert.equal(S.st, S.t);
});

test('the run starts exactly like stage 1', () => {
  const A = newGame('s1'), B = newGame('run');
  const { codes } = play('s1', 60 * 20);
  for (const c of codes) { step(A, c); step(B, c); }
  assert.equal(B.score, A.score); assert.equal(B.p.x, A.p.x); assert.equal(B.bullets.length, A.bullets.length); assert.equal(B.foes.length, A.foes.length);
});

let botRun = null;
const run = () => (botRun ||= play('run', 60 * 60 * 14));

test('bot arcade run: stages chain, resources carry, bonuses and extends apply', () => {
  const S = newGame('run'), codes = run().codes, seen = { stage: [], extend: 0 };
  let checkedExtend = false;
  for (const c of codes) {
    const prevScore = S.score, prevLives = S.p.lives, prevMiss = S.misses, prevPower = S.p.power;
    step(S, c);
    for (const e of S.events) {
      if (e.stage != null) {
        seen.stage.push(e.stage);
        assert.equal(S.st, 0, 'stage clock restarts'); assert.equal(S.ST.id, RUN.stages[e.stage]); assert.equal(S.boss, null);
        assert.equal(S.bullets.length, 0); assert.ok(S.p.bombs >= RUN.bombFloor); assert.equal(S.p.power, prevPower, 'power carries over');
        assert.equal(e.bonus, RUN.stageBonus + (e.noMiss ? RUN.noMissStage : 0));
      }
      if (e.extend) { seen.extend++; if (prevLives < RUN.maxLives && S.misses === prevMiss) { assert.equal(S.p.lives, prevLives + 1); checkedExtend = true; } assert.ok(S.score >= RUN.extends[seen.extend - 1] && prevScore < RUN.extends[seen.extend - 1] + 30000); }
    }
  }
  const r = S.result; assert.ok(r, 'run ended');
  console.log(`  run: won=${r.won} score=${r.score} grade=${r.grade} stages=${r.stages} extends=${r.extends} misses=${r.misses} lives=${r.lives} ticks=${r.ticks} splits=${JSON.stringify(r.splits)}`);
  assert.deepEqual(seen.stage, Array.from({ length: Math.min(r.stages, RUN.stages.length - 1) }, (_, i) => i + 1));
  assert.equal(seen.extend, r.extends);
  assert.ok(r.extends <= RUN.extends.filter((x) => r.score >= x).length);
  assert.equal(r.splits.length, r.won ? 3 : r.stages + 1);
  assert.ok(r.lives <= RUN.maxLives);
  if (r.won) { assert.equal(r.stages, 3); assert.ok(r.splits.every((x) => x.cleared)); assert.ok(checkedExtend || r.extends === 0); }
  // every point is accounted for by the splits plus the final clear bonus
  const end = r.won ? r.lives * 8000 + r.bombs * 2500 + (r.misses === 0 ? 15000 : 0) : 0;
  assert.equal(r.splits.reduce((a, x) => a + x.score, 0) + end, r.score);
});

test('arcade run verifies as level 3 and only there', () => {
  const { S, codes } = run(), proof = { inputs: encodeInputs(codes) };
  const v = verify(3, proof);
  assert.equal(v.ok, S.result.won); assert.equal(v.score, S.result.score); assert.equal(v.stages, S.result.stages); assert.equal(v.grade, S.result.grade);
  if (S.result.won) assert.equal(v.metric, S.result.score);
  const single = verify(0, proof);   // the same inputs on stage 1 alone give a stage-1 score, never the run score
  assert.ok(!single.ok || single.metric < S.result.score);
  // a proof cut short has no result
  assert.equal(verify(3, { inputs: encodeInputs(codes.slice(0, 3000)) }).ok, false);
});

test('doing nothing in the run loses on stage 1 with one unfinished split; continue reopens it', () => {
  const S = newGame('run'); while (step(S, 0));
  assert.equal(S.result.won, false); assert.equal(S.result.stages, 0); assert.equal(S.result.grade, 'C');
  assert.deepEqual(S.result.splits.map((x) => x.cleared), [false]);
  assert.equal(verify(3, { inputs: '0' + S.t }).ok, false);
  assert.equal(continueRun(S), true); assert.equal(S.run.splits.length, 0); assert.equal(S.unranked, true);
});

test('extend at full lives pays points instead', () => {
  const S = newGame('run'); S.p.lives = RUN.maxLives; S.p.inv = 1e9; S.score = RUN.extends[0] - 1;
  for (let i = 0; i < 400 && S.run.ext === 0; i++) step(S, 0);   // idle under the first drones: shots score
  assert.equal(S.run.ext, 1); assert.equal(S.p.lives, RUN.maxLives); assert.ok(S.score >= RUN.extends[0] + 2000);
});
