// Level check: the test bot (src/bot.js) clears every stage (or one: node scripts/solve.mjs g3) with the real rules,
// collecting all cogs, and verify.js must accept its inputs. WRITE=1 stores the inputs in tests/solutions.json.
import { writeFileSync, readFileSync } from 'node:fs';
import { solve } from '../src/bot.js';
import { LEVELS, encodeInputs } from '../src/logic.js';
import { verify } from '../src/verify.js';
const only = process.argv[2], file = new URL('../tests/solutions.json', import.meta.url);
const out = (() => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } })();
let failed = 0;
for (const [i, L] of LEVELS.entries()) {
  if (only && L.id !== only) continue;
  const t0 = Date.now(), r = solve(L.id);
  if (!r) { failed++; console.log(L.id, 'NOT SOLVED', Date.now() - t0, 'ms'); continue; }
  const proof = { inputs: encodeInputs(r.codes) }, v = verify(i, proof);
  if (!v.ok) failed++;
  console.log(L.id, 'ticks', r.S.result.ticks, 'cogs', r.cogs, 'par', L.par * 60, 'verify', v.ok, Date.now() - t0, 'ms');
  out[L.id] = proof;
}
if (process.env.WRITE) writeFileSync(file, JSON.stringify(out) + '\n');
process.exit(failed ? 1 : 0);
