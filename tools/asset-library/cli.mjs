#!/usr/bin/env node
// BIT PARK 3D asset library CLI. Data: assets3d/ (registry.json, source/<stage>/<id>/, processed/<id>/, previews/).
//   node tools/asset-library/cli.mjs add --file x.glb --name "Crate" --category PRP --license CC0-1.0 --kind download \
//        --url <page> --author <who> --evidence <licence page> [--download-url u] [--attribution "…"] [--games a,b] [--profile static] [--tags a,b]
//   … search [--text t] [--category C] [--stage s] [--approval a] [--game g] [--profile p] [--platform p] [--license L] [--rig r]
//   … show <id> | process <id> [--height m] [--force] | approve <id> --by <who> | reject <id> --by <who> --note "…"
//   … set <id> key=value …   (license.shareAlikeReviewed=true, games=a,b, …)
//   … check | catalog [--all] | credits [--game g]
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DATA = process.env.BITPARK_ASSETS3D || join(ROOT, 'assets3d');
const REG = join(DATA, 'registry.json');
const RUN_PY = join(ROOT, 'apps/unity-studio/BlenderPipeline~/run.py');
const today = () => new Date().toISOString().slice(0, 10);

const rel = (p) => relative(DATA, p).split('\\').join('/');
const abs = (p) => join(DATA, p);
const fileCheck = (p, sha) => existsSync(abs(p)) && L.sha256(readFileSync(abs(p))) === sha;

function load() {
  if (!existsSync(REG)) return { schema: L.SCHEMA, counters: {}, assets: [] };
  return JSON.parse(readFileSync(REG, 'utf8'));
}
function save(reg) {
  reg.assets.sort((a, b) => a.id.localeCompare(b.id));
  mkdirSync(DATA, { recursive: true });
  writeFileSync(REG, JSON.stringify(reg, null, 2) + '\n');
}

function args(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
      else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}
const list = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : []);
const need = (opt, ...keys) => { for (const k of keys) if (!opt[k] || opt[k] === true) throw new Error(`--${k} is required`); };
const get = (reg, id) => { const a = reg.assets.find((x) => x.id === id); if (!a) throw new Error(`no asset ${id}`); return a; };
const fileEntry = (role, p) => {
  const buf = readFileSync(p);
  return { role, path: rel(p), format: extname(p).slice(1).toLowerCase(), bytes: buf.length, sha256: L.sha256(buf) };
};

// ---------------------------------------------------------------- commands

function add(opt) {
  need(opt, 'file', 'name', 'category', 'license', 'kind');
  if (!existsSync(opt.file)) throw new Error(`file not found: ${opt.file}`);
  const reg = load();
  const id = L.nextId(reg, opt.category);
  const sha = L.sha256(readFileSync(opt.file));
  const dup = reg.assets.find((a) => a.files?.some((f) => f.role === 'original' && f.sha256 === sha));
  if (dup) throw new Error(`same file already registered as ${dup.id} (${dup.name})`);
  const lic = L.licenseInfo(opt.license);
  const asset = {
    id, name: opt.name, category: opt.category, stage: 'original', approval: 'pending',
    tags: list(opt.tags), games: list(opt.games), profile: opt.profile || null, platforms: [],
    source: {
      kind: opt.kind, site: opt.site || '', url: opt.url || '', downloadUrl: opt['download-url'] || '',
      author: opt.author || '', originalFile: basename(opt.file), format: extname(opt.file).slice(1).toLowerCase(),
      version: opt.version || '', downloaded: today(), sha256: sha,
      ...(opt.prompt ? { prompt: opt.prompt } : {}), ...(opt['task-id'] ? { taskId: opt['task-id'] } : {}),
    },
    license: {
      spdx: opt.license, commercial: lic.commercial, modify: lic.modify, attribution: lic.attribution,
      attributionText: opt.attribution || '', notes: opt.notes || '', evidenceUrl: opt.evidence || '',
      verifiedBy: opt.by || '', verifiedOn: opt.by ? today() : '',
    },
    files: [], stats: {}, previews: [], versions: [{ v: 1, date: today(), note: 'added', sha256: sha }],
    history: [],
  };
  if (asset.profile && !L.PROFILES.profiles[asset.profile]) throw new Error(`unknown profile ${asset.profile}`);
  const verdict = L.intakeVerdict(asset);
  asset.stage = verdict.stage;
  const dir = join(DATA, 'source', asset.stage, id);
  mkdirSync(dir, { recursive: true });
  const dest = join(dir, basename(opt.file));
  copyFileSync(opt.file, dest);
  asset.files.push(fileEntry('original', dest));
  // a .gltf keeps its buffers and textures next to it: copy every relative uri it names
  if (extname(opt.file).toLowerCase() === '.gltf') {
    const g = JSON.parse(readFileSync(opt.file, 'utf8'));
    for (const u of [...(g.buffers || []), ...(g.images || [])].map((x) => x.uri).filter((u) => u && !u.startsWith('data:'))) {
      const clean = decodeURIComponent(u);
      if (clean.includes('..') || clean.startsWith('/') || /^[a-z]+:/i.test(clean)) throw new Error(`gltf uri not allowed: ${u}`);
      const s = join(dirname(opt.file), clean), d = join(dir, clean);
      if (!existsSync(s)) throw new Error(`gltf part missing: ${clean}`);
      mkdirSync(dirname(d), { recursive: true });
      copyFileSync(s, d);
      asset.files.push(fileEntry('original-part', d));
    }
  }
  asset.history.push({ date: today(), action: 'add', by: opt.by || 'cli', note: verdict.reasons.join('; ') || `-> ${asset.stage}` });
  reg.assets.push(asset);
  reg.counters = { ...(reg.counters || {}), [opt.category]: L.parseId(id).n };
  save(reg);
  console.log(`${id} ${asset.name} -> ${asset.stage}`);
  for (const r of verdict.reasons) console.log(`  ! ${r}`);
  return id;
}

/** Runs the Blender pipeline on the original file; records LOD/rig stats, FBX/GLB, preview. Quarantined assets are refused. */
function processAsset(id, opt) {
  const reg = load();
  const a = get(reg, id);
  if (a.stage === 'quarantine' || a.stage === 'rejected') throw new Error(`${id} is in ${a.stage}: licence must be cleared first`);
  const orig = a.files.find((f) => f.role === 'original');
  if (!orig || !fileCheck(orig.path, orig.sha256)) throw new Error(`${id}: original file missing or changed`);
  const cat = L.PROFILES.categories[a.category].pipeline;
  const out = join(DATA, 'processed', id);
  const prev = join(DATA, 'previews');
  mkdirSync(out, { recursive: true });
  const py = process.env.BITPARK_PYTHON || 'python3';
  const cmd = [RUN_PY, '--source', abs(orig.path), '--category', cat, '--name', a.name.replace(/[^A-Za-z0-9]+/g, ''),
    '--out', out, '--glb', '--previews', prev, ...(opt.height ? ['--height', String(opt.height)] : []), ...(opt.force ? ['--force'] : [])];
  const r = spawnSync(py, cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.status !== 0) throw new Error(`blender pipeline failed (${r.status}):\n${(r.stderr || '').slice(-2000)}`);
  const man = JSON.parse(readFileSync(join(out, 'pipeline-manifest.json'), 'utf8'));
  const e = man.assets[0];
  if (!e) throw new Error('pipeline wrote no asset (see BlenderPipeline~/logs)');
  a.files = a.files.filter((f) => f.role.startsWith('original'));
  a.files.push(fileEntry('processed', join(out, e.fbx)));
  if (e.glb) a.files.push(fileEntry('processed-glb', join(out, e.glb)));
  a.files.push(fileEntry('manifest', join(out, 'pipeline-manifest.json')));
  a.stats = {
    tris: e.lods[0].tris, lods: e.lods.map((l) => l.tris), size: e.size, materials: e.materials.length,
    textureMax: opt['texture-max'] ? Number(opt['texture-max']) : (a.stats?.textureMax ?? 0),
    rig: e.rig ? e.rig.type : 'none', bones: e.rig?.bones ?? 0, clips: (e.clips || []).map((c) => c.name),
    collision: e.collision, warnings: e.warnings,
  };
  const png = join(prev, `${e.name}.png`);
  a.previews = existsSync(png) ? [rel(png)] : [];
  a.platforms = a.profile ? L.platformFit(a.profile, a.stats) : [];
  a.stage = 'processed';
  a.history.push({ date: today(), action: 'process', by: opt.by || 'cli', note: `LOD ${a.stats.lods.join('/')} tris; ${e.warnings.length} warnings` });
  save(reg);
  console.log(`${id} processed: LOD ${a.stats.lods.join('/')}, rig ${a.stats.rig}, platforms ${a.platforms.join(',') || '-'}`);
  for (const w of e.warnings) console.log(`  ! ${w}`);
}

/** Moves a stage folder (source/<old>/<id> → source/<new>/<id>) and rewrites the file paths. */
function moveSource(a, stage) {
  const orig = a.files.find((f) => f.role === 'original');
  const cur = orig?.path.split('/')[1];          // source/<stage>/<id>/<file>
  if (!cur || cur === stage) return;
  const from = join(DATA, 'source', cur, a.id), to = join(DATA, 'source', stage, a.id);
  if (!existsSync(from)) return;
  mkdirSync(dirname(to), { recursive: true });
  if (existsSync(to)) rmSync(to, { recursive: true });
  renameSync(from, to);
  for (const f of a.files) f.path = f.path.replace(`source/${cur}/${a.id}/`, `source/${stage}/${a.id}/`);
}

function approve(id, opt) {
  need(opt, 'by');
  const reg = load();
  const a = get(reg, id);
  const bl = L.approvalBlockers(a, fileCheck);
  if (bl.length) { console.error(`${id} can not be approved:\n - ${bl.join('\n - ')}`); process.exitCode = 1; return; }
  moveSource(a, 'approved');
  a.stage = 'approved'; a.approval = 'approved';
  a.history.push({ date: today(), action: 'approve', by: opt.by, note: opt.note || '' });
  save(reg);
  console.log(`${id} approved by ${opt.by}`);
}

function reject(id, opt) {
  need(opt, 'by', 'note');
  const reg = load();
  const a = get(reg, id);
  moveSource(a, 'rejected');
  a.stage = 'rejected'; a.approval = 'rejected';
  a.history.push({ date: today(), action: 'reject', by: opt.by, note: opt.note });
  save(reg);
  console.log(`${id} rejected`);
}

/** set <id> a.b=value … — for review flags, attribution text, games. Licence or stage changes re-run the intake verdict. */
function set(id, pairs, opt) {
  const reg = load();
  const a = get(reg, id);
  for (const p of pairs) {
    const i = p.indexOf('=');
    if (i < 0) throw new Error(`expected key=value, got ${p}`);
    const keys = p.slice(0, i).split('.'), raw = p.slice(i + 1);
    if (['id', 'stage', 'approval', 'files', 'history'].includes(keys[0])) throw new Error(`${keys[0]} can not be set directly`);
    const val = raw === 'true' ? true : raw === 'false' ? false : ['games', 'tags'].includes(keys[0]) ? list(raw) : raw;
    let o = a;
    for (const k of keys.slice(0, -1)) o = o[k] ??= {};
    o[keys.at(-1)] = val;
  }
  if (pairs.some((p) => p.startsWith('license.spdx='))) {
    const lic = L.licenseInfo(a.license.spdx);
    Object.assign(a.license, { commercial: lic.commercial, modify: lic.modify, attribution: lic.attribution });
    const v = L.intakeVerdict(a);
    if (v.stage === 'quarantine' && a.stage !== 'quarantine') { moveSource(a, 'quarantine'); a.stage = 'quarantine'; a.approval = 'pending'; }
    if (v.stage !== 'quarantine' && a.stage === 'quarantine') { moveSource(a, v.stage); a.stage = v.stage; }
  }
  if (a.profile && a.stats?.tris != null) a.platforms = L.platformFit(a.profile, a.stats);
  a.history.push({ date: today(), action: 'set', by: opt.by || 'cli', note: pairs.join(' ') });
  save(reg);
  console.log(`${id} updated (stage ${a.stage})`);
}

function check() {
  const reg = load();
  const errs = L.validateRegistry(reg, fileCheck);
  // every file in source/ and processed/ must belong to a registered asset (no unlisted files)
  const known = new Set(reg.assets.flatMap((a) => (a.files || []).map((f) => f.path)).concat(reg.assets.flatMap((a) => a.previews || [])));
  const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)])) : []);
  for (const f of [...walk(join(DATA, 'source')), ...walk(join(DATA, 'previews'))])
    if (!known.has(rel(f))) errs.push(`unregistered file: ${rel(f)}`);
  if (errs.length) { console.error(errs.join('\n')); process.exitCode = 1; }
  else console.log(`assets3d OK: ${reg.assets.length} assets, ${reg.assets.filter((a) => a.approval === 'approved').length} approved`);
  return errs;
}

function writeCatalog(opt) {
  const reg = load();
  const cat = L.catalog(reg, { all: !!opt.all });
  const out = opt.out || join(DATA, opt.all ? 'catalog-all.json' : 'catalog.json');
  writeFileSync(out, JSON.stringify(cat, null, 2) + '\n');
  writeFileSync(join(DATA, 'CREDITS.txt'), (L.credits(reg) || '(no attribution-required approved assets)') + '\n');
  console.log(`${cat.count} assets -> ${relative(ROOT, out)}`);
}

// ---------------------------------------------------------------- main

const [cmd, ...rest] = process.argv.slice(2);
const { pos, opt } = args(rest);
try {
  switch (cmd) {
    case 'add': add(opt); break;
    case 'search': for (const a of L.search(load(), opt)) console.log(`${a.id}  ${a.stage.padEnd(10)} ${a.approval.padEnd(8)} ${a.license?.spdx?.padEnd(14)} ${a.name}`); break;
    case 'show': console.log(JSON.stringify(get(load(), pos[0]), null, 2)); break;
    case 'process': processAsset(pos[0], opt); break;
    case 'approve': approve(pos[0], opt); break;
    case 'reject': reject(pos[0], opt); break;
    case 'set': set(pos[0], pos.slice(1), opt); break;
    case 'blockers': { const b = L.approvalBlockers(get(load(), pos[0]), fileCheck); console.log(b.length ? b.join('\n') : 'none'); break; }
    case 'check': check(); break;
    case 'catalog': writeCatalog(opt); break;
    case 'credits': console.log(L.credits(load(), opt.game)); break;
    default: console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 9).join('\n'));
  }
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
