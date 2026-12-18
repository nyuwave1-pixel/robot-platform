import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verify, encodeInputs } from '../src/verify.js';
import { createRace, raceTick, finishOrder, aiInput, maskOf, COUNTDOWN_TICKS } from '../src/logic.js';
import { LEVELS } from '../src/levels.js';

/** The keyboard bot of verify.test.mjs, for any level. */
function drive(L) {
  const race = createRace(L), masks = [];
  while (!race.player.finished && race.tick < 60 * 60 * 5) {
    const a = aiInput(race.player, race.track, 1);
    const m = race.tick < COUNTDOWN_TICKS ? 0 : maskOf({ throttle: a.throttle, brake: a.brake, left: a.steer < -0.15, right: a.steer > 0.15 });
    masks.push(m); raceTick(race, m);
  }
  return { race, masks };
}
const runs = LEVELS.map(drive);

test('every circuit: a recorded race replays to the same position, time and best lap', () => {
  LEVELS.forEach((L, i) => {
    const { race, masks } = runs[i];
    assert.ok(race.player.finished, `${L.id}: the bot finishes`);
    const r = verify(i, { inputs: encodeInputs(masks) });
    assert.equal(r.ok, true, L.id);
    assert.equal(r.metric, finishOrder(race).indexOf(race.player) + 1);
    assert.equal(r.seconds, +race.time.toFixed(2));
    assert.equal(r.bestLap, +race.player.bestLap.toFixed(2));
    assert.equal(r.ticks, race.tick);
  });
});

test('a proof belongs to its own circuit: replayed on another one it does not give the same race', () => {
  LEVELS.forEach((L, i) => {
    const other = (i + 1) % LEVELS.length, own = verify(i, { inputs: encodeInputs(runs[i].masks) }), r = verify(other, { inputs: encodeInputs(runs[i].masks) });
    assert.ok(!r.ok || r.seconds !== own.seconds, `${L.id} inputs on ${LEVELS[other].id}`);
  });
});
