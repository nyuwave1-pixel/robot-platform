// Solves every room with src/solver.js and writes tests/solutions.json (input lists the tests replay through verify.js).
// Prints the solver time and the suggested par (2 × solver + 3 s, rounded up) for src/rooms.js.
//   node tools/solve-rooms.mjs [roomId ...]
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { ROOMS } from '../src/rooms.js';
import { solve } from '../src/solver.js';
import { encodeInputs } from '../src/logic.js';
const out = new URL('../tests/solutions.json', import.meta.url);
const sol = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ROOMS.map((r) => r.id);
for (const id of ids) {
  const a = solve(id, { budget: 300000 });
  if (!a.codes) { console.log(id, 'NOT SOLVED'); process.exitCode = 1; continue; }
  sol[id] = encodeInputs(a.codes);
  console.log(id, `${a.result.seconds}s`, 'suggested par', Math.ceil(a.result.seconds * 2 + 3));
}
writeFileSync(out, JSON.stringify(sol, null, 1) + '\n');
