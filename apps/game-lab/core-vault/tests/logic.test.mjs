import test from 'node:test';
import assert from 'node:assert/strict';
import { setupFloor, canStand, lineOfSight, score, grade, FLOORS, HEARTS } from '../src/logic.js';

test('every floor is valid and the same each time', () => {
  for (let f = 1; f <= FLOORS; f++) {
    const a = setupFloor(f), b = setupFloor(f);
    assert.ok(a.d.valid, `floor ${f} valid`);
    assert.deepEqual(a.cores, b.cores);
    assert.equal(a.cores.length, 2 + f, `floor ${f} has ${2 + f} cores`);
    assert.ok(a.sentries.length > 0);
  }
});

test('start, gate, cores and sentries stand on walkable ground', () => {
  for (let f = 1; f <= FLOORS; f++) {
    const s = setupFloor(f);
    for (const p of [s.start, s.gate, ...s.cores, ...s.sentries]) assert.ok(canStand(s.d, p.x, p.z, 0.05), `floor ${f} point ${p.x},${p.z}`);
  }
});

test('walls block standing and sight', () => {
  const s = setupFloor(1);
  assert.equal(canStand(s.d, 1e4, 1e4), false);
  assert.equal(lineOfSight(s.d, s.start.x, s.start.z, s.start.x, s.start.z), true);
  assert.equal(lineOfSight(s.d, s.start.x, s.start.z, 1e4, 1e4), false);
});

test('score and grade', () => {
  assert.equal(score({ floor: 1, cores: 3, seconds: 0, hearts: 3 }), 300 + 600 + 450);
  assert.equal(score({ floor: 1, cores: 3, seconds: 999, hearts: 0 }), 300);
  assert.equal(grade({ floor: 2, cores: 4, seconds: 10, hearts: HEARTS, cleared: true }), 'S');
  assert.equal(grade({ floor: 1, cores: 3, seconds: 300, hearts: 1, cleared: true }), 'C');
  assert.equal(grade({ floor: 1, cores: 3, seconds: 0, hearts: 3, cleared: false }), 'D');
});

test('every core and the gate can be walked to from the start', () => {
  for (let f = 1; f <= FLOORS; f++) {
    const s = setupFloor(f), { d } = s, cell = (p) => [Math.floor(p.x / 1.6 + d.W / 2), Math.floor(p.z / 1.6 + d.H / 2)];
    const seen = new Uint8Array(d.W * d.H), [sx, sy] = cell(s.start), q = [sy * d.W + sx]; seen[q[0]] = 1;
    while (q.length) { const i = q.pop(), x = i % d.W, y = (i / d.W) | 0;
      for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { const j = b * d.W + a; if (a >= 0 && b >= 0 && a < d.W && b < d.H && d.walkable[j] && !seen[j]) { seen[j] = 1; q.push(j); } } }
    for (const p of [...s.cores, s.gate]) { const [x, y] = cell(p); assert.ok(seen[y * d.W + x], `floor ${f}: ${p.x},${p.z} reachable`); }
  }
});

test('sentries spread over rooms before doubling up', () => {
  const s = setupFloor(1), rooms = new Set(s.d.spawns.filter((p) => p.roomId !== s.d.rooms.find((r) => r.type === 'entrance').id).map((p) => p.roomId));
  const used = new Set(s.sentries.map((m) => s.d.roomId[Math.floor(m.z / 1.6 + s.d.H / 2) * s.d.W + Math.floor(m.x / 1.6 + s.d.W / 2)]));
  assert.ok(used.size >= Math.min(rooms.size, s.sentries.length) - 1, `${used.size} rooms used`);
});
