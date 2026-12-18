import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeChart, Session, GAUGE, LAMPS, LEVELS, betterLamp, stepSpeed, suggestOffset, SPEED } from '../src/logic.js';
import { verify, encodeEvents } from '../src/verify.js';
import { LEVELS as LIST } from '../src/levels.js';

const taps = (n, gap = 0.5) => ({ notes: Array.from({ length: n }, (_, i) => ({ t: 1 + i * gap, lane: i % 4 })) });
/** Play the first `hitCount` notes `err` seconds off, miss the rest. */
function run(chart, hitCount, err = 0, opts) {
  const s = new Session(chart, opts);
  chart.notes.slice(0, hitCount).forEach((n) => { s.update(n.t + err); s.hit(n.lane, n.t + err); });
  s.update(chart.notes.at(-1).t + 5);
  return s;
}

test('gauge starts low, a perfect play fills it and earns ALL PERFECT', () => {
  const s = new Session(taps(40));
  assert.equal(s.gauge, GAUGE.start); assert.equal(s.cleared, false);
  const done = run(taps(40), 40);
  assert.equal(done.gauge, GAUGE.max); assert.equal(done.cleared, true); assert.equal(done.lamp, 'ALL PERFECT');
});

test('the gauge fills at the same pace on short and long charts (holds count head and tail)', () => {
  const a = new Session(taps(10)), b = new Session(taps(80));
  assert.ok(Math.abs(a.gaugeUnit * 10 - GAUGE.total) < 1e-9); assert.ok(Math.abs(b.gaugeUnit * 80 - GAUGE.total) < 1e-9);
  const h = new Session({ notes: [{ t: 1, lane: 0, len: 1 }, { t: 3, lane: 1 }] });
  assert.ok(Math.abs(h.gaugeUnit * 3 - GAUGE.total) < 1e-9);
  h.hit(0, 1); const afterHead = h.gauge; h.update(2.01);
  assert.ok(h.gauge > afterHead, 'a held tail adds gauge');
});

test('misses drain the gauge, more on stricter levels, never below 0; all-miss is FAILED', () => {
  const easy = run(taps(40), 0, 0, { difficulty: LEVELS.EASY.difficulty }), hard = new Session(taps(40), { difficulty: LEVELS.HARD.difficulty });
  assert.equal(easy.gauge, 0); assert.equal(easy.lamp, 'FAILED');
  const soft = new Session(taps(40), { difficulty: LEVELS.EASY.difficulty });
  soft.update(1.5); hard.update(1.5);   // one miss each
  assert.ok(GAUGE.start - hard.gauge > GAUGE.start - soft.gauge);
  assert.equal(GAUGE.start - soft.gauge, GAUGE.missBase + GAUGE.missPerDifficulty * LEVELS.EASY.difficulty);
});

test('clear line: ending at or above it is CLEAR, a late collapse is FAILED', () => {
  const ok = run(taps(40), 36);   // 4 misses at the end from a full gauge
  assert.ok(ok.gauge >= GAUGE.clear); assert.equal(ok.lamp, 'CLEAR');
  const bad = run(taps(40), 28);   // 12 misses at the end
  assert.ok(bad.gauge < GAUGE.clear); assert.equal(bad.lamp, 'FAILED'); assert.equal(bad.cleared, false);
});

test('lamps: GREAT/GOOD without a miss is FULL COMBO, a broken hold is only CLEAR', () => {
  assert.equal(run(taps(40), 40, 0.07).lamp, 'FULL COMBO');
  const chart = { notes: [...taps(30).notes, { t: 20, lane: 0, len: 1 }] }, s = new Session(chart);
  chart.notes.forEach((n) => { s.update(n.t); s.hit(n.lane, n.t); });
  const before = s.gauge; s.release(0, 20.3); s.update(30);
  assert.equal(s.holds.BREAK, 1); assert.ok(s.gauge < before, 'a break costs gauge'); assert.equal(s.lamp, 'CLEAR');
});

test('betterLamp keeps the best lamp ever earned', () => {
  assert.equal(betterLamp('CLEAR', 'FAILED'), 'CLEAR'); assert.equal(betterLamp('CLEAR', 'FULL COMBO'), 'FULL COMBO');
  assert.equal(betterLamp(undefined, 'FAILED'), 'FAILED'); assert.equal(betterLamp(null, undefined), null);
  assert.equal(betterLamp('ALL PERFECT', 'bogus'), 'ALL PERFECT'); assert.equal(LAMPS.length, 4);
});

test('timing stats: FAST / SLOW count presses outside PERFECT, mean error drives the offset advice', () => {
  const late = run(taps(30), 30, 0.06);
  assert.equal(late.slow, 30); assert.equal(late.fast, 0); assert.ok(Math.abs(late.meanDelta - 0.06) < 1e-9);
  assert.equal(suggestOffset(late.meanDelta, late.hits), 0.06);
  const early = run(taps(30), 30, -0.06);
  assert.equal(early.fast, 30); assert.equal(suggestOffset(early.meanDelta, early.hits), -0.06);
  const fine = run(taps(30), 30, 0.004);
  assert.equal(fine.fast + fine.slow, 0, 'PERFECT is neither'); assert.equal(suggestOffset(fine.meanDelta, fine.hits), null);
  assert.equal(suggestOffset(0.06, 5), null, 'too few hits'); assert.equal(suggestOffset(0.5, 50), 0.1, 'capped');
  assert.equal(new Session(taps(3)).meanDelta, 0);
});

test('scroll speed steps stay on the 0.25 grid inside 0.5 … 3', () => {
  assert.equal(stepSpeed(1, 1), 1.25); assert.equal(stepSpeed(1, -1), 0.75);
  assert.equal(stepSpeed(SPEED.max, 1), SPEED.max); assert.equal(stepSpeed(SPEED.min, -1), SPEED.min);
  assert.equal(stepSpeed('junk', 1), 1.25); assert.equal(stepSpeed(1.1, 1), 1.25);
});

test('verify reports the gauge result: clean replay = ALL PERFECT, empty play = FAILED, sloppy play in between', () => {
  for (let level = 0; level < LIST.length; level++) {
    const chart = makeChart({ ...LIST[level], seed: 77 }), ev = [];
    chart.notes.forEach((n) => { const ms = Math.round(n.t * 1000) + 8; ev.push({ lane: n.lane, ms }, { lane: n.lane, ms: n.len ? Math.round((n.t + n.len) * 1000) + 5 : ms + 40, up: true }); });
    ev.sort((a, b) => a.ms - b.ms || (a.up ? -1 : 1));
    const r = verify(level, { seed: 77, events: encodeEvents(ev) });
    assert.equal(r.ok, true); assert.equal(r.lamp, 'ALL PERFECT'); assert.equal(r.cleared, true); assert.equal(r.gauge, 100);
    const none = verify(level, { seed: 77, events: '' });
    assert.equal(none.cleared, false); assert.equal(none.lamp, 'FAILED'); assert.equal(none.gauge, 0);
    // drop the last third of the presses: the gauge collapses and the same proof always gives the same answer
    const cut = encodeEvents(ev.slice(0, Math.floor(ev.length * 0.66))), a = verify(level, { seed: 77, events: cut });
    assert.equal(a.lamp, 'FAILED'); assert.ok(a.gauge < GAUGE.clear); assert.deepEqual(verify(level, { seed: 77, events: cut }), a);
  }
});
