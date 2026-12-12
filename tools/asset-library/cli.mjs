#!/usr/bin/env node
// BIT PARK 3D asset library CLI. Data: assets3d/ (registry.json, source/<stage>/<id>/, processed/<id>/, previews/).
//   node tools/asset-library/cli.mjs add --file x.glb --name "Crate" --category PRP --license CC0-1.0 --kind download \
//        --url <page> --author <who> --evidence <licence page> [--download-url u] [--attribution "…"] [--games a,b] [--profile mmorpg|fps|casual|idle|prop] [--tags a,b]
//   … search [--text t] [--category C] [--stage s] [--approval a] [--game g] [--profile p] [--platform p] [--license L] [--rig r]
//   … show <id> | process <id> [--height m] [--force] | approve <id> --by <who> | reject <id> --by <who> --note "…"
//   … set <id> key=value …   (license.shareAlikeReviewed=true, games=a,b, …)
//   … check | catalog [--all] | credits [--game g] | scan (register library/sources.json in place)
//   … tripo estimate [--image --rig --animations n] | tripo text --prompt … --name … --category … --plan paid|free [--dry-run]
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';
import { inspectGlb } from './lib/glb.mjs';
import * as Tripo from './lib/tripo.mjs';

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

/** What the GLB inspector measures, trimmed to what the registry keeps. */
function glbStats(buf) {
  const g = inspectGlb(buf);
  return { tris: g.triangles, textureMax: g.maxTexture, materials: g.materials, bones: g.bones,
    clips: g.animations.map((x) => x.name), size: g.size, extensionsRequired: g.extensionsRequired };
}

/** Largest texture after processing: measured in the processed GLB, else the source GLB, else the texture files copied next to the FBX. */
function textureMaxOf(a, out, e) {
  if (e.glb) return inspectGlb(readFileSync(join(out, e.glb))).maxTexture;
  if (a.stats?.source?.textureMax != null) return a.stats.source.textureMax;
  const fbm = join(out, e.name, `${e.name}.fbm`);
  if (!existsSync(fbm)) return 0;
  let m = 0;
  for (const n of readdirSync(fbm)) { const d = imageDims(readFileSync(join(fbm, n))); if (d) m = Math.max(m, d.w, d.h); }
  return m;
}
function imageDims(b) {
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length - 9;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + len;
    }
  }
  return null;
}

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
  if (!asset.profile && !L.isCharacter(asset)) asset.profile = 'prop';
  if (asset.profile) L.profileOf(asset.profile);
  if (asset.source.format === 'glb') asset.stats.source = glbStats(readFileSync(opt.file));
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
  const cat = L.PIPELINE_CATEGORY[a.category];
  if (!cat) throw new Error(`${a.category} assets are not processed by the Blender pipeline`);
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
    textureMax: opt['texture-max'] ? Number(opt['texture-max']) : textureMaxOf(a, out, e),
    rig: e.rig ? e.rig.type : 'none', bones: e.rig?.bones ?? 0, clips: (e.clips || []).map((c) => c.name),
    collision: e.collision, warnings: e.warnings, ...(a.stats?.source ? { source: a.stats.source } : {}),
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


/**
 * scan: registers the existing in-house / already-shipped assets listed in library/sources.json, in place
 * (files are not copied; paths are stored relative to assets3d/). Re-running only updates hashes and stats.
 */
function scan(opt) {
  const src = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'library/sources.json'), 'utf8'));
  const reg = load();
  const pipeMan = join(ROOT, 'apps/unity-studio/Assets/_Project/Art/Pipeline/pipeline-manifest.json');
  const pipe = existsSync(pipeMan) ? Object.fromEntries(JSON.parse(readFileSync(pipeMan, 'utf8')).assets.map((e) => [e.name, e])) : {};
  let added = 0, updated = 0;
  for (const e of src.entries) {
    const paths = e.files.map((f) => join(ROOT, f));
    const missing = paths.filter((p) => !existsSync(p));
    if (missing.length) { console.log(`skip ${e.key}: missing ${missing.map((p) => relative(ROOT, p)).join(', ')}`); continue; }
    let a = reg.assets.find((x) => x.source?.key === e.key);
    const lic = L.licenseInfo(e.license);
    if (!a) {
      a = { id: L.nextId(reg, e.category), name: e.name, category: e.category, stage: 'original', approval: 'pending',
        tags: e.tags || [], games: e.games || [], profile: e.profile || null, platforms: [],
        source: { kind: e.license === 'Proprietary-Own' ? 'in-house' : e.license === 'Service-Terms' ? 'service' : 'download',
          key: e.key, site: e.source?.site || '', url: e.source?.url || '', author: e.source?.author || '', originalFile: e.files[0] },
        license: { spdx: e.license, commercial: lic.commercial, modify: lic.modify, attribution: lic.attribution,
          attributionText: e.credit || '', notes: e.notes || '', evidenceUrl: e.source?.url || '', reviewedBy: '' },
        files: [], stats: {}, previews: [], versions: [], history: [] };
      a.stage = L.intakeVerdict(a).stage;
      reg.assets.push(a);
      reg.counters = { ...(reg.counters || {}), [e.category]: L.parseId(a.id).n };
      added++;
    } else updated++;
    a.files = paths.map((p) => fileEntry('in-place', p));
    // stats: GLB measured directly; pipeline FBX read from the pipeline manifest (the Blender run measured them)
    const base = basename(paths[0]).replace(/\.[^.]+$/, '');
    const glb = paths.find((p) => p.endsWith('.glb'));
    if (pipe[base]) {
      const m = pipe[base];
      a.stats = { tris: m.lods[0].tris, lods: m.lods.map((l) => l.tris), size: m.size, materials: m.materials.length, textureMax: 0,
        rig: m.rig ? m.rig.type : 'none', bones: m.rig?.bones ?? 0, clips: (m.clips || []).map((c) => c.name), collision: m.collision, warnings: m.warnings };
      const png = join(ROOT, 'apps/unity-studio/BlenderPipeline~/previews', `${base}.png`);
      a.previews = existsSync(png) ? [rel(png)] : [];
    } else if (glb) {
      const g = glbStats(readFileSync(glb));
      a.stats = { ...g, rig: g.bones ? 'generic' : 'none', note: 'measured from the GLB (not processed by the pipeline)' };
    }
    if (a.profile && a.stats.tris != null) a.platforms = L.platformFit(a.profile, a.stats);
    a.versions = [{ v: 1, date: today(), note: 'scan', sha256: a.files[0].sha256 }];
    if (!a.history.length) a.history.push({ date: today(), action: 'scan', by: opt.by || 'cli', note: `registered in place from ${e.key}` });
  }
  save(reg);
  console.log(`scan: ${added} added, ${updated} updated (${reg.assets.length} assets)`);
}

/**
 * tripo estimate | tripo text --prompt "…" --name N --category C --plan paid|free [--profile p] [--dry-run]
 * Server-side only: the key comes from TRIPO_API_KEY on this machine. A free-plan output is registered as
 * Tripo-Free and lands in quarantine (Tripo keeps the rights); only a paid-plan output can ever be approved.
 */
async function tripo(sub, opt) {
  if (sub === 'estimate') {
    const e = Tripo.estimate({ source: opt.image ? 'image' : 'text', rig: !!opt.rig, animations: Number(opt.animations || 0), convert: !!opt.convert });
    for (const [k, v] of e.lines) console.log(`${k.padEnd(28)} $${v.toFixed(2)}`);
    console.log(`total ${e.usd} USD = ${e.credits} credits (failed tasks are not charged)`);
    return;
  }
  if (sub !== 'text') throw new Error('tripo: estimate | text');
  need(opt, 'prompt', 'name', 'category', 'plan');
  if (!['paid', 'free'].includes(opt.plan)) throw new Error('--plan must be paid or free (the plan of the account that owns TRIPO_API_KEY)');
  const client = Tripo.createClient({ dryRun: !!opt['dry-run'], log: (m) => console.error(m) });
  const req = await client.textToModel(opt.prompt, opt['face-limit'] ? { face_limit: Number(opt['face-limit']) } : {});
  if (opt['dry-run']) { console.log(JSON.stringify({ request: req, estimate: Tripo.estimate({}) }, null, 2)); return; }
  const taskId = req.task_id;
  console.log(`tripo task ${taskId} queued`);
  const t = await client.waitTask(taskId, { onProgress: (x) => console.error(`  ${x.status} ${x.progress ?? ''}`) });
  const url = t.output?.pbr_model || t.output?.model_url || t.output?.model;
  if (!url) throw new Error(`task ${taskId} has no model output`);
  const bytes = await client.download(url);
  const tmp = join(DATA, '.incoming');
  mkdirSync(tmp, { recursive: true });
  const f = join(tmp, `${taskId}.glb`);
  writeFileSync(f, bytes);
  const prov = Tripo.provenance({ taskId, prompt: opt.prompt, plan: opt.plan });
  try {
    add({ ...opt, file: f, kind: 'generated-tripo', license: prov.license, site: 'Tripo API', url: prov.source.url,
      author: prov.source.author, 'task-id': taskId, version: prov.source.model, by: opt.by || 'tripo' });
  } finally { rmSync(f, { force: true }); }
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
    case 'scan': scan(opt); break;
    case 'tripo': await tripo(pos[0], opt); break;
    case 'credits': console.log(L.credits(load(), opt.game)); break;
    default: console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 11).join('\n'));
  }
} catch (e) {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
}
