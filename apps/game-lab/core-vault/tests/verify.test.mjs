import test from 'node:test';
import assert from 'node:assert/strict';
import { verify } from '../src/verify.js';
import { encodeInputs, decodeInputs, frameOf, inputOf, dsin, dcos, yawStep, FLOORS, YAW_STEPS } from '../src/logic.js';
import { botFrames } from './bot.mjs';

const runs = Array.from({ length: FLOORS }, (_, i) => botFrames(i + 1));

test('dsin/dcos match Math.sin/cos to 1e-9', () => {
  for (let x = -40; x < 40; x += 0.0071) { assert.ok(Math.abs(dsin(x) - Math.sin(x)) < 1e-9); assert.ok(Math.abs(dcos(x) - Math.cos(x)) < 1e-9); }
});

test('input frames round-trip through the proof string', () => {
  for (const f of [-1, -0.5, 0, 0.5, 1]) for (const s of [-1, 0, 0.5]) for (const run of [false, true]) for (const pulse of [false, true]) {
    const inp = { f, s, run, pulse, yaw: 777 }; assert.deepEqual(inputOf(frameOf(inp)), inp);
  }
  assert.equal(yawStep(-Math.PI / 2), YAW_STEPS * 3 / 4);
  const fr = runs[0].frames; assert.deepEqual(decodeInputs(encodeInputs(fr)), fr);
});

test('a bot clear of every floor verifies, stars from the replayed grade', () => {
  runs.forEach(({ frames, result }, i) => {
    assert.ok(result?.cleared, `bot clears floor ${i + 1}`);
    const v = verify(i, { inputs: encodeInputs(frames) });
    assert.equal(v.ok, true, `floor ${i + 1}`);
    assert.equal(v.stars, { S: 3, A: 2, B: 1 }[result.grade] || 0);
    assert.equal(v.seconds, Math.floor(result.seconds));
  });
});

test('wrong floor, cut-short, padded, edited or malformed proofs are refused', () => {
  const { frames } = runs[0], inputs = encodeInputs(frames);
  assert.equal(verify(1, { inputs }).ok, false, 'floor 1 inputs on floor 2');
  assert.equal(verify(-1, { inputs }).ok, false);
  assert.equal(verify(FLOORS, { inputs }).ok, false);
  assert.equal(verify(0, { inputs: encodeInputs(frames.slice(0, -40)) }).ok, false, 'stops before the gate');
  assert.equal(verify(0, { inputs: encodeInputs([...frames, [0, 0]]) }).ok, false, 'frames after the clear');
  const turned = frames.map(([c, y], i) => (i === 20 ? [c, (y + YAW_STEPS / 2) % YAW_STEPS] : [c, y]));
  const t = verify(0, { inputs: encodeInputs(turned) });
  assert.ok(!t.ok || t.seconds !== verify(0, { inputs }).seconds, 'an edited frame changes the replay');
  for (const bad of [null, {}, { inputs: 5 }, { inputs: '' }, { inputs: 'x' }, { inputs: '12.5000' }, { inputs: '7.3*99999999' }, { inputs: 'a'.repeat(200001) }]) assert.equal(verify(0, bad).ok, false);
});
