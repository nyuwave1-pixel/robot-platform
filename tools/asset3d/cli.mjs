#!/usr/bin/env node
// BIT PARK 3D asset library CLI. Usage: node tools/asset3d/cli.mjs <command> [options]   (help: no command)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import * as R from './registry.mjs';
import { decide, shippable } from './policy.mjs';
import { inspect } from './gltf.mjs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { searchPolyHaven, downloadPolyHaven, searchSketchfab } from './sources.mjs';
import * as Tripo from './tripo.mjs';
import { checkBudget, budgetStatus, defaultProfile, profileFor } from './budget.mjs';
import { defaultBlenderPaths, pinnedBlenderVersion } from './find-blender.mjs';

const HELP = `BIT PARK 3D asset library (asset-library/registry.json)

  add <file> --category CHR --name "Knight" [--license CC0-1.0 --verified-from <licence page url>] [--profile casual --note "..."]
             [--author A --site "Poly Haven" --page-url U --download-url U --credit "..." --origin free-library|tripo|procedural|store|commissioned|ai-other]
             [--games team-up,special-soldier --tags a,b --rig humanoid|generic|rigid|none --platforms web,mobile,pc --plan paid|free]
        copies the file into asset-library/AssetSource/<stage>/<ID>/ and records hash, licence decision and stats
  inspect <file|ID>          measure a .glb/.gltf (triangles, textures, bones, clips, size); with an ID, stores the stats
  process <ID> [--profile casual|mmorpg|fps|idle|prop] [--platform pc|mobile|web] [--height M] [--fit-budget] [--blender <exe>]
        profile: --profile, else the asset's, else profiles.gameProfiles for its games, else the category default
        runs tools/asset3d/blender/process.py (Blender 5.3 or bpy) -> Processed/<ID>/<Name>.glb + .fbx + report
  preview <ID> | --all [--missing]   thumbnail (asset-library/previews/<ID>.png, committed) + fill FBX measurements
  approve <ID> --by NAME [--license-note "..."]   copy the processed files to Approved/<ID>/ (licence gate enforced);
                             for an "existing ledger" approval, record the person in place (game files stay put)
  reject <ID> --reason "..."
  link <ID> --game SLUG | unlink <ID> --game SLUG
  find --site polyhaven|sketchfab --q barrel [--license cc0|by] [--category props] [--json]
                             search free libraries (Sketchfab hits are candidates: downloads need a login)
  get polyhaven <remoteId> --category PRP [--name N --games a,b --format gltf|fbx --res 1k]
                             download (MD5 checked) and register with the CC0 licence read from polyhaven.com/license
  fetch <ID>                 download source.downloadUrl again and check its SHA-256 (raw files are not committed)
  search [--q text --category CHR --game slug --status approved --license CC0-1.0 --rig humanoid --ship] [--json]
  decide --license ID [--verified-from U] [--plan paid]   show what the licence policy says
  validate                   check the registry (ids, licences vs status, file hashes) - exit 1 on errors
  credits [--write]          print / write asset-library/CREDITS.md
  catalog                    write asset-library/catalog.json (bitpark-3d-catalog/1: every asset with its approval and
                             blockers; games and the Unity BITPARK menu use only entries with "shippable": true)
  blockers <ID>              why an asset may not ship yet (empty = it may)
  budget [ID] [--over] [--json]  measured stats vs the profile budget per platform (information, not a blocker)
  tripo estimate [--image --rig --animations N --convert]       cost before spending anything (USD, credits)
  tripo text --prompt "..." --name N --category C --plan paid|free [--profile p] [--dry-run]
                             generate with the Tripo API (key only from TRIPO_API_KEY on this machine), then register
                             the GLB as Tripo-Generated (free plan -> excluded by the licence policy)
`;

function parse(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const v = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      out[k] = v;
    } else out._.push(a);
  }
  return out;
}
const list = (v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
const rel = (p) => path.relative(R.ROOT, p).split(path.sep).join('/');
const stageDir = (stage, id) => path.join(R.LIB, 'AssetSource', stage, id);
const MODEL_EXT = new Set(['.glb', '.gltf', '.fbx', '.obj', '.blend']);

function statsOf(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext !== '.glb' && ext !== '.gltf') return null;
  const s = inspect(file);
  return {
    triangles: s.triangles, vertices: s.vertices, drawCalls: s.primitives, materials: s.materials, textures: s.textures,
    maxTextureSize: s.maxTextureSize, textureBytes: s.textureBytes, bones: s.bones,
    animations: s.animations.map((c) => c.name), clipSeconds: Object.fromEntries(s.animations.map((c) => [c.name, c.seconds])),
    morphTargets: s.morphTargets, bytes: s.bytes, sizeMeters: s.bbox?.size ?? null, measuredFrom: rel(file),
  };
}

function cmdAdd(o) {
  const src = o._[1];
  if (!src || !fs.existsSync(src)) throw new Error('add: give an existing model file');
  const ext = path.extname(src).toLowerCase();
  if (!MODEL_EXT.has(ext)) throw new Error(`add: ${ext} is not a model file (${[...MODEL_EXT].join(' ')})`);
  if (!o.category || !o.name) throw new Error('add: --category and --name are required');
  const reg = R.load();
  const hash = R.sha256(src);
  const dup = reg.assets.find((a) => a.files?.source?.sha256 === hash);
  if (dup) throw new Error(`add: same file already registered as ${dup.id}`);
  const id = R.nextId(reg, o.category);
  const license = { id: o.license || 'UNKNOWN', verifiedFrom: typeof o['verified-from'] === 'string' ? o['verified-from'] : '', verifiedAt: new Date().toISOString().slice(0, 10) };
  if (o.credit) license.credit = o.credit;
  if (o.plan) license.plan = o.plan;
  const origin = o.origin || (o.site ? 'free-library' : 'procedural');
  const d = decide(license);
  const status = d.decision === 'quarantine' ? 'quarantine' : d.decision === 'exclude' ? 'rejected' : 'licensed';
  const stage = status === 'quarantine' ? 'Original' : status === 'rejected' ? 'Rejected' : origin === 'tripo' ? 'Generated' : 'Licensed';
  const dir = stageDir(stage, id);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, path.basename(src));
  fs.copyFileSync(src, dest);
  // a download folder (from `get`) comes whole: textures next to an .fbx/.obj too
  if (o.withDir) fs.cpSync(path.dirname(src), dir, { recursive: true });
  // a .gltf brings its .bin and textures along
  else if (ext === '.gltf') {
    const j = JSON.parse(fs.readFileSync(src, 'utf8'));
    for (const u of [...(j.buffers || []), ...(j.images || [])].map((x) => x.uri).filter((u) => u && !u.startsWith('data:'))) {
      const from = path.join(path.dirname(src), decodeURIComponent(u));
      if (fs.existsSync(from)) { fs.mkdirSync(path.dirname(path.join(dir, decodeURIComponent(u))), { recursive: true }); fs.copyFileSync(from, path.join(dir, decodeURIComponent(u))); }
    }
  }
  const asset = {
    id, name: o.name, category: o.category, status,
    author: o.author || null,
    source: {
      origin, site: o.site || null, pageUrl: o['page-url'] || null, downloadUrl: o['download-url'] || null,
      originalFile: path.basename(src), version: o.version || null, remoteId: o.remoteId || null, resolution: o.resolution || null, downloadedAt: new Date().toISOString().slice(0, 10),
    },
    license,
    files: { source: { path: rel(dest), sha256: hash, bytes: fs.statSync(dest).size, format: ext.slice(1), committed: false } },
    stats: statsOf(dest),
    rig: { type: o.rig || 'none' },
    games: list(o.games), tags: list(o.tags), platforms: list(o.platforms).length ? list(o.platforms) : ['web', 'mobile', 'pc'],
    lods: 0, approval: null, versions: [{ v: 1, sha256: hash, at: license.verifiedAt, note: 'registered' }],
  };
  if (typeof o.profile === 'string') asset.profile = o.profile;
  if (typeof o.note === 'string') license.note = o.note;
  if (status === 'rejected') asset.rejection = { at: license.verifiedAt, reason: d.reasons.join('; ') };
  reg.assets.push(asset);
  save(reg);
  console.log(`${id}  ${status}  licence ${license.id}: ${d.decision}${d.reasons.length ? ' (' + d.reasons.join('; ') + ')' : ''}`);
  console.log(`  file -> ${rel(dest)}`);
}

function save(reg) {
  const { errors } = R.validate(reg, { checkFiles: false });
  if (errors.length) throw new Error('refusing to save, registry would be invalid:\n  ' + errors.join('\n  '));
  R.save(reg);
}

function cmdInspect(o) {
  const t = o._[1];
  if (t && /^BP-/.test(t)) {
    const reg = R.load();
    const a = R.find(reg, t);
    const f = a.files.glb || a.files.source;
    a.stats = statsOf(R.fileAbs(f));
    if (f.repo) a.stats.measuredFrom = `${f.repo}:${f.path}`; // same form as seed-existing, not a ../ path
    save(reg);
    console.log(JSON.stringify(a.stats, null, 2));
    return;
  }
  const s = inspect(t);
  delete s.jointNames;
  console.log(JSON.stringify(s, null, 2));
}

function findBlender(o) {
  if (typeof o.blender === 'string') return { cmd: o.blender, pre: ['--background', '--factory-startup', '--python'] , post: ['--'] };
  if (process.env.BLENDER_EXE) return { cmd: process.env.BLENDER_EXE, pre: ['--background', '--factory-startup', '--python'], post: ['--'] };
  const installed = defaultBlenderPaths({ pinned: pinnedBlenderVersion(R.ROOT) })[0];
  if (installed) return { cmd: installed, pre: ['--background', '--factory-startup', '--python'], post: ['--'] };
  for (const py of ['python3', 'python']) {
    const r = spawnSync(py, ['-c', 'import bpy'], { stdio: 'ignore' });
    if (r.status === 0) return { cmd: py, pre: [], post: [] };
  }
  const r = spawnSync('blender', ['--version'], { stdio: 'ignore' });
  if (r.status === 0) return { cmd: 'blender', pre: ['--background', '--factory-startup', '--python'], post: ['--'] };
  throw new Error('no Blender: install Blender 5.3 in its default folder, set BLENDER_EXE, put blender on PATH, or `pip install bpy==5.3.0` (Python 3.13)');
}

function cmdProcess(o) {
  const reg = R.load();
  const a = R.find(reg, o._[1]);
  if (!['licensed', 'processed', 'approved'].includes(a.status)) throw new Error(`${a.id} is ${a.status}; only licensed assets are processed`);
  const src = R.fileAbs(a.files.source);
  if (!fs.existsSync(src)) throw new Error(`source file missing (${a.files.source.path}); run: node tools/asset3d/cli.mjs fetch ${a.id}`);
  const out = stageDir('Processed', a.id);
  fs.mkdirSync(out, { recursive: true });
  const profile = (typeof o.profile === 'string' && o.profile) || a.profile || defaultProfile(a);
  const b = findBlender(o);
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'blender', 'process.py');
  const args = [...b.pre, script, ...b.post, '--source', src, '--out', out, '--id', a.id, '--name', a.name, '--category', a.category, '--profile', profile];
  if (o.height) args.push('--height', String(o.height));
  if (typeof o.platform === 'string') args.push('--platform', o.platform);
  if (o['fit-budget']) args.push('--fit-budget');
  const r = spawnSync(b.cmd, args, { encoding: 'utf8' });
  const report = path.join(out, 'report.json');
  if (r.status !== 0 || !fs.existsSync(report)) {
    process.stderr.write(r.stdout.slice(-3000) + r.stderr.slice(-3000));
    throw new Error(`Blender processing failed for ${a.id}`);
  }
  const rep = JSON.parse(fs.readFileSync(report, 'utf8'));
  a.files.glb = { path: rel(path.join(out, rep.glb)), sha256: R.sha256(path.join(out, rep.glb)), bytes: fs.statSync(path.join(out, rep.glb)).size, format: 'glb', committed: false };
  a.files.fbx = { path: rel(path.join(out, rep.fbx)), sha256: R.sha256(path.join(out, rep.fbx)), bytes: fs.statSync(path.join(out, rep.fbx)).size, format: 'fbx', committed: false };
  if (rep.preview) a.files.preview = { path: rel(path.join(out, rep.preview)), sha256: R.sha256(path.join(out, rep.preview)), format: 'png', committed: false };
  a.stats = statsOf(path.join(out, rep.glb));
  a.lods = rep.lods;
  a.rig = { type: rep.rig.type, bones: rep.rig.bones, humanoidMissing: rep.rig.humanoidMissing };
  a.profile = profile;
  a.check = { at: new Date().toISOString().slice(0, 10), platform: rep.platform, problems: rep.problems, warnings: rep.warnings, budget: rep.budget, lodTris: rep.lodTris || [], clipsMissing: rep.clipsMissing || [] };
  if (a.status === 'approved') { a.approval = null; console.log(`${a.id}: new files, approval cleared - a person must run approve again`); }
  if (a.status === 'licensed' || a.status === 'approved') a.status = 'processed';
  save(reg);
  console.log(`${a.id} processed with profile ${profile}: ${rep.glb} ${a.stats.triangles} tris, ${a.lods} LODs, rig ${a.rig.type}`);
  for (const p of rep.problems) console.log('  problem: ' + p);
  for (const w of rep.warnings) console.log('  warning: ' + w);
}

function cmdPreview(o) {
  const reg = R.load();
  const targets = o.all ? reg.assets : [R.find(reg, o._[1])];
  const b = findBlender(o);
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'blender', 'preview.py');
  const dir = path.join(R.LIB, 'previews');
  fs.mkdirSync(dir, { recursive: true });
  let done = 0;
  for (const a of targets) {
    if (o.missing && a.files.preview && fs.existsSync(R.fileAbs(a.files.preview))) continue;
    const f = a.files.glb || a.files.fbx || a.files.source;
    const src = f && R.fileAbs(f);
    if (!src || !fs.existsSync(src)) { console.log(`${a.id}: model file not here, skipped`); continue; }
    const out = path.join(dir, `${a.id}.png`);
    const run = (file) => spawnSync(b.cmd, [...b.pre, script, ...b.post, '--source', file, '--out', out, '--size', String(o.size || 256)], { encoding: 'utf8' });
    let r = run(src);
    if (r.status !== 0 && /meshopt/i.test(r.stderr || '')) {
      // this Blender build cannot read meshopt (gltfpack) files: render an uncompressed temporary copy instead
      const tmp = path.join(os.tmpdir(), `bp3d-unpacked-${a.id}.glb`);
      const u = spawnSync(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'meshopt-unpack.mjs'), src, tmp], { encoding: 'utf8' });
      if (u.status === 0) { r = run(tmp); fs.rmSync(tmp, { force: true }); }
      else console.log(`${a.id}: meshopt file, could not unpack it (${(u.stderr || '').trim() || 'exit ' + u.status})`);
    }
    const line = (r.stdout || '').split('\n').find((l) => l.startsWith('BP3D_STATS '));
    if (r.status !== 0 || !line) { console.log(`${a.id}: Blender failed\n${(r.stderr || '').slice(-800)}`); continue; }
    const m = JSON.parse(line.slice(11));
    if (m.preview && fs.existsSync(out)) a.files.preview = { path: rel(out), sha256: R.sha256(out), bytes: fs.statSync(out).size, format: 'png', committed: true };
    // fill what the glTF reader could not measure (FBX files); never overwrite glTF measurements
    a.stats ||= {};
    for (const k of ['triangles', 'vertices', 'materials', 'bones', 'sizeMeters', 'drawCalls', 'textures', 'maxTextureSize']) if (a.stats[k] == null && m[k] != null) { a.stats[k] = m[k]; a.stats.measuredBy = 'blender'; }
    if (!a.stats.animations?.length && m.animations.length) a.stats.animations = m.animations;
    done++;
    console.log(`${a.id}: ${m.triangles} tris, ${m.bones} bones, ${m.animations.length} clips -> ${rel(out)}`);
  }
  save(reg);
  console.log(`${done} preview(s)`);
}

function cmdApprove(o) {
  if (typeof o.by !== 'string') throw new Error('approve: --by NAME (the person who approves)');
  const reg = R.load();
  const a = R.find(reg, o._[1]);
  if (a.status === 'approved' && a.approval?.by === 'existing ledger') {
    // a person confirms what an old game ledger approved; the files stay where the game loads them
    const was = a.approval;
    a.approval = { ...was, by: o.by, at: new Date().toISOString().slice(0, 10) };
    if (typeof o['license-note'] === 'string') a.approval.licenseNote = o['license-note'];
    if (!shippable(a)) { a.approval = was; throw new Error(`${a.id}: licence decision is ${decide(a.license).decision}; ${decide(a.license).reasons.join('; ')} (review licences need --license-note)`); }
    save(reg);
    console.log(`${a.id} ledger approval confirmed by ${o.by}`);
    return;
  }
  if (a.status !== 'processed') throw new Error(`${a.id} is ${a.status}; process it first`);
  if (a.check?.problems?.length) throw new Error(`${a.id} has pipeline problems: ${a.check.problems.join('; ')}`);
  a.approval = { by: o.by, at: new Date().toISOString().slice(0, 10) };
  if (typeof o['license-note'] === 'string') a.approval.licenseNote = o['license-note'];
  const was = a.status;
  a.status = 'approved';
  if (!shippable(a)) { a.status = was; throw new Error(`${a.id}: licence decision is ${decide(a.license).decision}; ${decide(a.license).reasons.join('; ')} (review licences need --license-note)`); }
  const dir = stageDir('Approved', a.id);
  fs.mkdirSync(dir, { recursive: true });
  for (const k of ['glb', 'fbx', 'preview']) {
    if (!a.files[k]) continue;
    const from = R.fileAbs(a.files[k]);
    const to = path.join(dir, path.basename(from));
    fs.copyFileSync(from, to);
    const { repo, ...kept } = a.files[k]; // the copy lives in this repo now, even when the source was in a sibling repo
    a.files[k] = { ...kept, path: rel(to), committed: true };
  }
  const last = a.versions[a.versions.length - 1];
  if (last.sha256 !== a.files.glb?.sha256) a.versions.push({ v: last.v + 1, sha256: a.files.glb.sha256, at: a.approval.at, note: `approved by ${o.by}` });
  save(reg);
  console.log(`${a.id} approved -> ${rel(dir)}`);
}

function cmdReject(o) {
  const reg = R.load();
  const a = R.find(reg, o._[1]);
  a.status = 'rejected';
  a.rejection = { at: new Date().toISOString().slice(0, 10), reason: typeof o.reason === 'string' ? o.reason : 'no reason given' };
  save(reg);
  console.log(`${a.id} rejected`);
}

function cmdLink(o, add) {
  if (typeof o.game !== 'string') throw new Error('--game SLUG');
  const reg = R.load();
  const a = R.find(reg, o._[1]);
  a.games = add ? [...new Set([...(a.games || []), o.game])] : (a.games || []).filter((g) => g !== o.game);
  save(reg);
  console.log(`${a.id} games: ${a.games.join(', ') || '-'}`);
}

async function cmdFetch(o) {
  const reg = R.load();
  const a = R.find(reg, o._[1]);
  if (a.source?.site === 'Poly Haven' && a.source.remoteId) {
    const dir = path.dirname(R.fileAbs(a.files.source));
    await downloadPolyHaven(a.source.remoteId, dir, { res: a.source.resolution || '1k', format: a.files.source.format });
    const h = R.sha256(R.fileAbs(a.files.source));
    if (h !== a.files.source.sha256) throw new Error(`${a.id}: downloaded file differs from the registered one (sha256 ${h})`);
    return console.log(`${a.id}: ${a.files.source.path} ok`);
  }
  const url = a.source?.downloadUrl;
  if (!url) throw new Error(`${a.id} has no source.downloadUrl (login-only source: get the file by hand)`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const dest = R.fileAbs(a.files.source);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  const h = R.sha256(dest);
  if (h !== a.files.source.sha256) { fs.unlinkSync(dest); throw new Error(`${a.id}: downloaded file differs from the registered one (sha256 ${h})`); }
  console.log(`${a.id}: ${a.files.source.path} ok`);
}

async function cmdFind(o) {
  const q = typeof o.q === 'string' ? o.q : '';
  const rows = o.site === 'sketchfab'
    ? await searchSketchfab(q, { license: typeof o.license === 'string' ? o.license : 'cc0', animated: !!o.animated, rigged: !!o.rigged })
    : await searchPolyHaven(q, typeof o.category === 'string' ? o.category : undefined);
  const reg = R.load();
  for (const r of rows) r.registered = reg.assets.find((a) => a.source?.remoteId === r.remoteId)?.id || null;
  if (o.json) return console.log(JSON.stringify(rows, null, 2));
  for (const r of rows) console.log([r.site, r.remoteId, r.license, r.polycount ?? r.faces ?? '-', r.name, r.author, r.registered || ''].join('  '));
  console.log(`${rows.length} result(s)`);
}

async function cmdGet(o) {
  const [, site, remoteId] = o._;
  if (site !== 'polyhaven') throw new Error('get: only polyhaven downloads without a login (Sketchfab needs the user\'s OAuth login)');
  if (!remoteId || !o.category) throw new Error('get polyhaven <remoteId> --category PRP');
  const reg = R.load();
  const dup = reg.assets.find((a) => a.source?.remoteId === remoteId);
  if (dup) throw new Error(`already registered as ${dup.id}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bp3d-get-'));
  const res = typeof o.res === 'string' ? o.res : '1k';
  const { main, meta } = await downloadPolyHaven(remoteId, tmp, { res, format: typeof o.format === 'string' ? o.format : 'gltf' });
  cmdAdd({
    ...o, _: ['add', main], name: typeof o.name === 'string' ? o.name : meta.name, author: meta.author, site: meta.site,
    'page-url': meta.pageUrl, 'download-url': meta.downloadUrl, license: meta.license, 'verified-from': meta.licenseUrl,
    credit: `${meta.name} by ${meta.author}, Poly Haven (CC0)`, origin: 'free-library', remoteId, resolution: res, withDir: true,
  });
  fs.rmSync(tmp, { recursive: true, force: true });
}

function cmdSearch(o) {
  const reg = R.load();
  const rows = R.search(reg, { q: o.q, category: o.category, game: o.game, status: o.status, license: o.license, rig: o.rig, origin: o.origin, shipOnly: !!o.ship });
  if (o.json) return console.log(JSON.stringify(rows, null, 2));
  for (const a of rows) console.log([a.id, a.status.padEnd(10), (a.license?.id || '').padEnd(14), String(a.stats?.triangles ?? '-').padStart(7), a.rig?.type || '-', a.name, (a.games || []).join(',')].join('  '));
  console.log(`${rows.length} asset(s)`);
}

function cmdValidate() {
  const reg = R.load();
  const { errors, warnings } = R.validate(reg);
  for (const w of warnings) console.log('warning: ' + w);
  for (const e of errors) console.log('error: ' + e);
  console.log(`${reg.assets.length} assets, ${errors.length} error(s), ${warnings.length} warning(s)`);
  if (errors.length) process.exitCode = 1;
}

/** Why an asset may not ship (games, Unity import); empty = it may. */
export function blockers(a) {
  const r = [];
  const d = decide(a.license || {});
  if (a.status !== 'approved') r.push(`not approved (status ${a.status})`);
  if (d.decision === 'exclude' || d.decision === 'quarantine') r.push(`licence ${a.license?.id || 'unknown'}: ${d.decision} (${d.reasons.join('; ')})`);
  if (d.decision === 'review' && !a.approval?.licenseNote && a.approval?.by !== 'existing ledger') r.push(`licence ${a.license.id} needs a person's review note (approve --license-note)`);
  if (d.decision === 'attribute' && !a.license.credit) r.push('credit text missing');
  for (const p of a.check?.problems || []) r.push('pipeline: ' + p);
  if (!a.files?.glb && !a.files?.fbx) r.push('no processed file');
  return r;
}

const LIB_REL = (p) => path.relative(R.LIB, path.join(R.ROOT, p)).split(path.sep).join('/');

function catalogEntry(a) {
  const files = [];
  for (const k of ['fbx', 'glb']) {
    const f = a.files?.[k];
    if (!f) continue;
    let role;
    if (f.repo) role = 'other-repo';                                   // e.g. bitpark-portal: not copied into Unity
    else if (f.path.startsWith('asset-library/AssetSource/')) role = k === 'fbx' || !a.files.fbx ? 'processed' : 'web-glb';
    else role = k === 'fbx' || !a.files.fbx ? 'in-place' : 'web-glb';  // an existing game file registered where it is
    files.push({ role, repo: f.repo || 'robot-platform', path: f.repo ? f.path : LIB_REL(f.path), format: f.format, bytes: f.bytes ?? 0, sha256: f.sha256, committed: f.committed !== false });
  }
  const s = a.stats || {};
  const bl = blockers(a);
  const d = decide(a.license || {});
  return {
    id: a.id, name: a.name, category: a.category, profile: a.profile || '', stage: a.status, approval: a.status === 'approved' ? 'approved' : 'pending',
    approvedBy: a.approval?.by || null, author: a.author || '', sourceUrl: a.source?.pageUrl || '', origin: a.source?.origin || '',
    games: a.games || [], platforms: a.platforms || [], tags: a.tags || [],
    license: { spdx: a.license?.id || 'UNKNOWN', decision: d.decision, attribution: d.decision === 'attribute', text: a.license?.credit || '' },
    stats: {
      tris: s.triangles ?? -1, textureMax: s.maxTextureSize ?? 0, rig: a.rig?.type || 'none', bones: s.bones ?? 0, clips: s.animations || [],
      lods: a.check?.lodTris || [], size: s.sizeMeters || [],
    },
    files, previews: a.files?.preview ? [LIB_REL(a.files.preview.path)] : [],
    version: a.versions?.at(-1)?.v ?? 1, blockers: bl, shippable: bl.length === 0,
    budget: budgetSummary(a),
  };
}

function cmdCatalog() {
  const reg = R.load();
  const assets = reg.assets.map(catalogEntry);
  const out = {
    schema: 'bitpark-3d-catalog/1',
    note: 'Generated from registry.json by `node tools/asset3d/cli.mjs catalog`. Every asset is listed; use only "shippable": true. File paths are relative to asset-library/ (repo robot-platform) or to the named repo root.',
    assets,
  };
  fs.writeFileSync(path.join(R.LIB, 'catalog.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`catalog.json: ${assets.length} asset(s), ${assets.filter((a) => a.shippable).length} shippable`);
}

// Measured stats against the profile budget per platform: information for the person who approves, not a blocker.
function budgetSummary(a) {
  const res = checkBudget(a);
  return {
    status: budgetStatus(res), profile: profileFor(a).name, profileSource: profileFor(a).source,
    platforms: res.map((r) => ({ platform: r.platform, maxTris: r.maxTris, ratio: r.ratio, over: r.over, unmeasured: r.unmeasured })),
  };
}

function cmdBudget(o) {
  const reg = R.load();
  const targets = o._[1] ? [R.find(reg, o._[1])] : reg.assets;
  const rows = targets.map((a) => ({ id: a.id, name: a.name, status: a.status, ...budgetSummary(a) }))
    .filter((r) => !o.over || r.status === 'over');
  if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
  for (const r of rows) {
    const prof = r.profile + (r.profileSource === 'asset' ? '' : ` (${r.profileSource})`);
    console.log(`${r.id} ${r.status.padEnd(10)} ${prof.padEnd(16)} ${r.name}`);
    for (const p of r.platforms) {
      const bits = [...p.over, ...p.unmeasured.map((u) => `${u} not measured`)];
      if (bits.length) console.log(`    ${p.platform.padEnd(6)} ${bits.join('; ')}`);
    }
  }
  const n = (s) => rows.filter((r) => r.status === s).length;
  console.log(`${rows.length} asset(s): ${n('ok')} within budget, ${n('over')} over, ${n('unmeasured')} with unmeasured values`);
}

function cmdBlockers(o) {
  const a = R.find(R.load(), o._[1]);
  const b = blockers(a);
  console.log(b.length ? `${a.id} may not ship:\n- ${b.join('\n- ')}` : `${a.id}: no blockers`);
}

async function cmdTripo(o) {
  const sub = o._[1];
  if (sub === 'estimate') {
    const e = Tripo.estimate({ source: o.image ? 'image' : 'text', rig: !!o.rig, animations: Number(o.animations || 0), convert: !!o.convert });
    for (const [k, v] of e.lines) console.log(`${k.padEnd(28)} $${v.toFixed(2)}`);
    console.log(`total ${e.usd} USD = ${e.credits} credits (failed tasks are not charged)`);
    return;
  }
  if (sub !== 'text') throw new Error('tripo: estimate | text');
  for (const k of ['prompt', 'name', 'category', 'plan']) if (typeof o[k] !== 'string') throw new Error(`tripo text: --${k} is required`);
  Tripo.licenseFor({ plan: o.plan, taskId: '(pending)' });   // refuses anything but paid | free before any call
  const client = Tripo.createClient({ dryRun: !!o['dry-run'], log: (m) => console.error(m) });
  const req = await client.textToModel(o.prompt, o['face-limit'] ? { face_limit: Number(o['face-limit']) } : {});
  if (o['dry-run']) {
    console.log(JSON.stringify({ request: req, estimate: Tripo.estimate({}), licence: decide(Tripo.licenseFor({ plan: o.plan, taskId: 'dry-run' })) }, null, 2));
    return;
  }
  const taskId = req.task_id;
  console.log(`tripo task ${taskId} queued`);
  const t = await client.waitTask(taskId, { onProgress: (x) => console.error(`  ${x.status} ${x.progress ?? ''}`) });
  const url = t.output?.pbr_model || t.output?.model_url || t.output?.model;
  if (!url) throw new Error(`task ${taskId} has no model output`);
  // signed output URLs expire (Tripo keeps outputs 7 days): register right away
  const dir = path.join(R.LIB, 'AssetSource', 'Generated', '_incoming');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${taskId}.glb`);
  fs.writeFileSync(f, await client.download(url));
  const l = Tripo.licenseFor({ plan: o.plan, taskId });
  cmdAdd({ ...o, _: ['add', f], origin: 'tripo', license: l.id, plan: l.plan, 'verified-from': l.verifiedFrom, note: l.note,
    site: 'Tripo API', author: 'Tripo API (project account)', version: Tripo.DEFAULT_MODEL, remoteId: taskId });
  fs.unlinkSync(f);
}

const o = parse(process.argv.slice(2));
const cmd = o._[0];
try {
  if (!cmd || cmd === 'help') console.log(HELP);
  else if (cmd === 'add') cmdAdd(o);
  else if (cmd === 'inspect') cmdInspect(o);
  else if (cmd === 'process') cmdProcess(o);
  else if (cmd === 'approve') cmdApprove(o);
  else if (cmd === 'preview') cmdPreview(o);
  else if (cmd === 'reject') cmdReject(o);
  else if (cmd === 'link') cmdLink(o, true);
  else if (cmd === 'unlink') cmdLink(o, false);
  else if (cmd === 'fetch') await cmdFetch(o);
  else if (cmd === 'search') cmdSearch(o);
  else if (cmd === 'find') await cmdFind(o);
  else if (cmd === 'get') await cmdGet(o);
  else if (cmd === 'decide') console.log(JSON.stringify(decide({ id: o.license, verifiedFrom: o['verified-from'] === true ? '' : o['verified-from'], plan: o.plan }), null, 2));
  else if (cmd === 'validate') cmdValidate();
  else if (cmd === 'credits') { const t = R.credits(R.load()); if (o.write) { fs.writeFileSync(path.join(R.LIB, 'CREDITS.md'), t); console.log('wrote asset-library/CREDITS.md'); } else console.log(t); }
  else if (cmd === 'catalog') cmdCatalog();
  else if (cmd === 'blockers') cmdBlockers(o);
  else if (cmd === 'budget') cmdBudget(o);
  else if (cmd === 'tripo') await cmdTripo(o);
  else throw new Error(`unknown command ${cmd}\n${HELP}`);
} catch (e) {
  console.error('error: ' + e.message);
  process.exitCode = 1;
}
