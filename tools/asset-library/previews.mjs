// Renders review previews for registered assets that have none (mostly in-place assets added by `cli.mjs scan`).
//   node tools/asset-library/previews.mjs [--id BP-FX-000001] [--force] [--dry-run]
// Uses the same Python as `cli.mjs process` (BITPARK_PYTHON, else python3 with bpy). Quarantined assets are skipped.
// Writes assets3d/previews/<ID>.png and sets only the `previews` field in assets3d/registry.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const DATA = join(ROOT, 'assets3d');
const REG = join(DATA, 'registry.json');
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const only = args.includes('--id') ? args[args.indexOf('--id') + 1] : null;
const rel = (p) => relative(DATA, p).split('\\').join('/');

const reg = JSON.parse(readFileSync(REG, 'utf8'));
const MESH = ['glb', 'gltf', 'fbx'];
const job = [];
for (const a of reg.assets) {
  if (only && a.id !== only) continue;
  if (a.stage === 'quarantine') continue;
  if (a.previews?.length && !flag('force')) continue;
  const f = (a.files || []).find((x) => ['in-place', 'processed-glb', 'original'].includes(x.role) && MESH.includes(x.format));
  if (!f) { console.log(`${a.id}: no mesh file, skipped`); continue; }
  const src = join(DATA, f.path);
  if (!existsSync(src)) { console.log(`${a.id}: missing ${f.path}, skipped`); continue; }
  job.push({ id: a.id, src, out: join(DATA, 'previews', `${a.id}.png`) });
}
if (!job.length) { console.log('nothing to render'); process.exit(0); }
if (flag('dry-run')) { for (const j of job) console.log(`${j.id} ← ${rel(j.src)}`); process.exit(0); }

mkdirSync(join(DATA, 'previews'), { recursive: true });
const jobFile = join(tmpdir(), `bp-previews-${process.pid}.json`);
writeFileSync(jobFile, JSON.stringify(job));
const py = process.env.BITPARK_PYTHON || 'python3';
const r = spawnSync(py, [join(HERE, 'render_previews.py'), jobFile], { encoding: 'utf8', maxBuffer: 64 << 20 });
const results = (r.stdout || '').split('\n').filter((l) => l.startsWith('{"id"')).map((l) => JSON.parse(l));
if (r.status !== 0 && !results.length) { console.error(r.stderr.slice(-2000)); process.exit(1); }

let done = 0;
for (const res of results) {
  const a = reg.assets.find((x) => x.id === res.id);
  const out = job.find((j) => j.id === res.id).out;
  if (res.ok && existsSync(out)) { a.previews = [rel(out)]; done++; console.log(`${res.id}: ok (${res.meshes} meshes)`); }
  else console.log(`${res.id}: FAILED ${res.error || ''}`);
}
writeFileSync(REG, JSON.stringify(reg, null, 2) + '\n');
console.log(`${done}/${job.length} previews rendered`);
if (done < job.length) process.exitCode = 1;
