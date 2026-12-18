import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTrack, createRace, raceTick, locate, newCar, starsFor, careerSave, trackUnlocked, recordRace, mapFit, mapPoint, wrongWay,
  CIRCUIT, HARBOR, SUMMIT, RIVALS, COUNTDOWN_TICKS } from '../src/logic.js';
import { LEVELS } from '../src/levels.js';

test('three circuits: each is a closed loop that never runs beside itself, and each one is longer', () => {
  const lens = [CIRCUIT, HARBOR, SUMMIT].map((control) => {
    const t = makeTrack(control); let gap = Infinity;
    for (let i = 0; i < t.pts.length; i++) for (let j = i + 1; j < t.pts.length; j++) {
      const along = t.cum[j] - t.cum[i]; if (Math.min(along, t.length - along) < 60) continue;
      gap = Math.min(gap, Math.hypot(t.pts[i].x - t.pts[j].x, t.pts[i].y - t.pts[j].y));
    }
    assert.ok(gap > t.width * 2, `two stretches of road are only ${gap.toFixed(1)} m apart`);
    return t.length;
  });
  assert.ok(lens[0] < lens[1] && lens[1] < lens[2], lens.join(' < '));
  assert.equal(LEVELS.length, 3);
  assert.deepEqual(LEVELS.map((l) => l.id), ['CIRCUIT', 'HARBOR', 'SUMMIT']);
});

test('level options reach the race: rival skill and road width; the first circuit is unchanged', () => {
  const base = createRace(LEVELS[0]);
  assert.equal(base.track.width, 14); assert.deepEqual(base.cars.slice(1).map((c) => c.skill), RIVALS.map((r) => r.skill));
  const hard = createRace(LEVELS[2]);
  assert.equal(hard.laps, 2);
  assert.ok(hard.cars[1].skill > base.cars[1].skill && hard.cars[0].skill === 1, 'rivals are sharper, the player is not');
  assert.equal(createRace({ control: CIRCUIT, width: 10 }).track.width, 10);
});

test('all four cars start on the asphalt of every circuit and the rivals finish it', () => {
  for (const L of LEVELS) {
    const race = createRace(L);
    for (const c of race.cars) assert.ok(locate(race.track, c.x, c.y).onTrack, `${L.id}: ${c.name} starts on the road`);
    while (race.tick < 60 * 60 * 5 && !race.cars.slice(1).every((c) => c.finished)) raceTick(race, 0);
    assert.ok(race.cars.slice(1).every((c) => c.finished), `${L.id}: rivals finish`);
    assert.equal(race.player.lap, 0, 'a parked player completes nothing');
  }
});

test('stars: P1 3, P2 2, P3 1, P4 none', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(starsFor), [3, 2, 1, 0, 0]);
});

test('career: a podium opens the next circuit, a 4th place does not, results only ever improve', () => {
  let save = careerSave(3);
  assert.deepEqual(save, { stars: [0, 0, 0], best: [null, null, null] });
  assert.equal(trackUnlocked(save, 0), true); assert.equal(trackUnlocked(save, 1), false); assert.equal(trackUnlocked(save, 2), false);
  assert.equal(trackUnlocked(save, 3), false, 'nothing after the last circuit'); assert.equal(trackUnlocked(save, -1), false);

  let r = recordRace(save, 0, 4, 120);
  assert.equal(r.unlocked, null); assert.equal(r.newBest, true); assert.equal(r.save.stars[0], 0); assert.equal(r.save.best[0], 120);
  assert.deepEqual(save.best, [null, null, null], 'the old save object is not changed');
  save = r.save;

  r = recordRace(save, 0, 3, 125); save = r.save;
  assert.equal(r.unlocked, 1, 'P3 opens circuit 2'); assert.equal(r.newBest, false); assert.equal(save.best[0], 120); assert.equal(save.stars[0], 1);
  assert.equal(trackUnlocked(save, 1), true); assert.equal(trackUnlocked(save, 2), false);

  r = recordRace(save, 0, 1, 110); save = r.save;
  assert.equal(r.unlocked, null, 'already open — not announced twice'); assert.equal(r.moreStars, true); assert.deepEqual([save.stars[0], save.best[0]], [3, 110]);
  r = recordRace(save, 0, 2, 111); save = r.save;
  assert.deepEqual([save.stars[0], save.best[0]], [3, 110], 'a worse race changes nothing');

  r = recordRace(save, 2, 1, 90);
  assert.deepEqual(r.save, save, 'a locked circuit cannot be booked'); assert.equal(r.stars, 0);
  r = recordRace(save, 1, 2, 140); save = r.save;
  assert.equal(r.unlocked, 2); assert.deepEqual(save.stars, [3, 2, 0]);
  r = recordRace(save, 2, 1, 100);
  assert.equal(r.unlocked, null, 'the last circuit opens nothing'); assert.deepEqual(r.save.stars, [3, 2, 3]);
});

test('career: a damaged or foreign save is cleaned, not trusted', () => {
  const s = careerSave(3, { stars: [9, '2', -1, 3], best: ['abc', 101.5, -4] });
  assert.deepEqual(s, { stars: [0, 2, 0], best: [null, 101.5, null] });
  assert.deepEqual(careerSave(2, 'junk'), { stars: [0, 0], best: [null, null] });
  assert.deepEqual(careerSave(2, null), { stars: [0, 0], best: [null, null] });
});

test('minimap: every point of every circuit lands inside the box, aspect kept', () => {
  for (const L of LEVELS) {
    const t = makeTrack(L.control), w = 170, h = 122, pad = 9, fit = mapFit(t, w, h, pad);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of t.pts) { const q = mapPoint(fit, p.x, p.y); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    assert.ok(x0 >= pad - 1e-6 && x1 <= w - pad + 1e-6 && y0 >= pad - 1e-6 && y1 <= h - pad + 1e-6, `${L.id} fits`);
    assert.ok(Math.abs((x0 + x1) / 2 - w / 2) < 1e-6 && Math.abs((y0 + y1) / 2 - h / 2) < 1e-6, 'centred');
    const a = mapPoint(fit, 0, 0), b = mapPoint(fit, 10, 0), c = mapPoint(fit, 0, 10);
    assert.ok(Math.abs((b.x - a.x) - (c.y - a.y)) < 1e-9, 'same scale on both axes');
  }
});

test('wrong way: only when rolling against the lap direction', () => {
  const race = createRace(LEVELS[0]), t = race.track, a = t.pts[0], b = t.pts[1], h = Math.atan2(b.y - a.y, b.x - a.x);
  const car = newCar(a.x, a.y, h); car.speed = 20;
  assert.equal(wrongWay(car, t), false);
  car.heading = h + Math.PI; assert.equal(wrongWay(car, t), true);
  car.speed = 1; assert.equal(wrongWay(car, t), false, 'standing still is not wrong way');
  car.heading = h; car.speed = -8; assert.equal(wrongWay(car, t), true, 'reversing down the straight is');
  car.heading = h + Math.PI / 2; car.speed = 20; assert.equal(wrongWay(car, t), false, 'sideways is not');
  assert.ok(COUNTDOWN_TICKS > 0);
});
