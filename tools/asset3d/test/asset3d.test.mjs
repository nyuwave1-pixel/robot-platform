// node --test tools/asset3d/test   (no network, no Blender: the Blender side is tools/asset3d/blender/test_process.py)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decide, shippable } from '../policy.mjs';
import { inspect, meshoptDecodeAttributes } from '../gltf.mjs';
import crypto from 'node:crypto';
import * as R from '../registry.mjs';
import * as Tripo from '../tripo.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'cli.mjs');
const V = 'https://example.org/licence-page';

// ---------------------------------------------------------------- a tiny skinned + animated GLB, built in memory

function makeGlb({ tris = 1, joints = 2, clip = 'Idle', png = true, ibmScale = 1, position = null, meshoptIbm = false } = {}) {
  const pos = [];
  for (let i = 0; i < tris; i++) pos.push(i, 0, 0, i + 1, 0, 0, i, 2, 0);
  const posBuf = Buffer.from(new Float32Array(pos).buffer);
  const times = Buffer.from(new Float32Array([0, 1.5]).buffer);
  const rots = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0.7071, 0, 0.7071]).buffer);
  const k = ibmScale;
  const ibm = Buffer.from(new Float32Array(Array.from({ length: joints }, () => [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]).flat()).buffer);
  // 1x1 PNG header is enough for the size reader (IHDR width/height at 16/20)
  const pngBytes = Buffer.alloc(33);
  pngBytes.writeUInt32BE(0x89504e47, 0); pngBytes.writeUInt32BE(64, 16); pngBytes.writeUInt32BE(32, 20);
  const parts = [posBuf, times, rots, ibm, ...(png ? [pngBytes] : [])];
  const views = []; let off = 0;
  for (const p of parts) { views.push({ buffer: 0, byteOffset: off, byteLength: p.length }); off += p.length; while (off % 4) off++; }
  const bin = Buffer.alloc(off);
  parts.forEach((p, i) => p.copy(bin, views[i].byteOffset));
  if (meshoptIbm) views[3].extensions = { EXT_meshopt_compression: { buffer: 0, byteLength: 8, byteStride: 64, count: joints, mode: 'ATTRIBUTES' } };
  const nodes = [{ name: 'Body', mesh: 0, skin: 0 }, ...Array.from({ length: joints }, (_, i) => ({ name: `Bone${i}`, children: i + 1 < joints ? [i + 2] : [] }))];
  const json = {
    asset: { version: '2.0', generator: 'test' },
    scene: 0, scenes: [{ nodes: [0, 1] }], nodes,
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: png ? { baseColorTexture: { index: 0 } } : {} }],
    ...(png ? { textures: [{ source: 0 }], images: [{ bufferView: 4, mimeType: 'image/png', name: 'Albedo' }] } : {}),
    skins: [{ joints: Array.from({ length: joints }, (_, i) => i + 1), inverseBindMatrices: 3 }],
    animations: [{ name: clip, samplers: [{ input: 1, output: 2 }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: tris * 3, type: 'VEC3', min: [0, 0, 0], max: [tris, 2, 0], ...(position || {}) },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1.5] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: joints, type: 'MAT4' },
    ],
    bufferViews: views,
    buffers: [{ byteLength: bin.length }],
  };
  let js = Buffer.from(JSON.stringify(json));
  if (js.length % 4) js = Buffer.concat([js, Buffer.alloc(4 - (js.length % 4), 0x20)]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jh, js, bh, bin]);
}

function scratch() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bp3d-test-'));
  fs.mkdirSync(path.join(root, 'asset-library'), { recursive: true });
  return root;
}
function cli(root, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, BP_ASSET_ROOT: root } });
  return { code: r.status, out: r.stdout + r.stderr };
}

// ---------------------------------------------------------------- licence policy

test('policy: CC0 ships, CC-BY needs credit, unknown is quarantined', () => {
  assert.equal(decide({ id: 'CC0-1.0', verifiedFrom: V }).decision, 'allow');
  assert.equal(decide({ id: 'CC-BY-4.0', verifiedFrom: V }).decision, 'attribute');
  assert.equal(decide({ id: 'UNKNOWN' }).decision, 'quarantine');
  assert.equal(decide({ id: 'Some-New-Licence', verifiedFrom: V }).decision, 'quarantine');
  assert.equal(decide({ id: 'CC0-1.0', verifiedFrom: '' }).decision, 'quarantine', 'licence must be read from the asset page');
});

test('policy: NC, ND, GPL and Sketchfab Editorial are excluded from commercial games', () => {
  for (const id of ['CC-BY-NC-4.0', 'CC-BY-NC-SA-4.0', 'CC-BY-ND-4.0', 'GPL-3.0', 'Sketchfab-Editorial']) {
    assert.equal(decide({ id, verifiedFrom: V }).decision, 'exclude', id);
  }
  // ND is fine only when nobody modifies it - the pipeline always does
  assert.equal(decide({ id: 'CC-BY-ND-4.0', verifiedFrom: V }, { modify: false }).decision, 'attribute');
});

test('policy: share-alike and store licences need a person; Tripo depends on the plan', () => {
  assert.equal(decide({ id: 'CC-BY-SA-4.0', verifiedFrom: V }).decision, 'review');
  assert.equal(decide({ id: 'Sketchfab-Standard', verifiedFrom: V }).decision, 'review');
  assert.equal(decide({ id: 'Tripo-Generated', verifiedFrom: V, plan: 'paid' }).decision, 'allow');
  assert.equal(decide({ id: 'Tripo-Generated', verifiedFrom: V, plan: 'free' }).decision, 'exclude');
  assert.equal(decide({ id: 'Tripo-Generated', verifiedFrom: V }).decision, 'review');
  const reviewed = { status: 'approved', license: { id: 'CC-BY-SA-4.0', verifiedFrom: V }, approval: { by: 'A' } };
  assert.equal(shippable(reviewed), false, 'review licence without a licence note does not ship');
  reviewed.approval.licenseNote = 'checked: model stays CC-BY-SA, credited';
  assert.equal(shippable(reviewed), true);
});

// ---------------------------------------------------------------- glTF inspector

test('gltf: counts triangles, bones, clips, texture size and bounds', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp3d-glb-'));
  const f = path.join(dir, 't.glb');
  fs.writeFileSync(f, makeGlb({ tris: 5, joints: 3, clip: 'Walk' }));
  const s = inspect(f);
  assert.equal(s.format, 'glb');
  assert.equal(s.triangles, 5);
  assert.equal(s.vertices, 15);
  assert.equal(s.bones, 3);
  assert.deepEqual(s.animations, [{ name: 'Walk', channels: 1, seconds: 1.5 }]);
  assert.equal(s.maxTextureSize, 64);
  assert.deepEqual(s.bbox.size, [5, 2, 0]);
});

test('gltf: quantized positions and skin bind matrices give the real size, not raw units', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp3d-glb-'));
  const f = path.join(dir, 'q.glb');
  // KHR_mesh_quantization, normalized uint16: raw 0..65535 is 0..1
  fs.writeFileSync(f, makeGlb({ tris: 1, position: { componentType: 5123, normalized: true, min: [0, 0, 0], max: [65535, 65535, 0] } }));
  assert.deepEqual(inspect(f).bbox.size, [1, 1, 0]);
  // non-normalized int16 with the dequantization scale baked into the inverse bind matrices (gltfpack, skinned)
  fs.writeFileSync(f, makeGlb({ tris: 1, ibmScale: 1 / 1000, position: { componentType: 5122, min: [0, 0, 0], max: [500, 1800, 0] } }));
  assert.deepEqual(inspect(f).bbox.size, [0.5, 1.8, 0]);
  // a meshopt bind matrix that does not decode (here: 8 bytes of zeros): no size rather than a wrong one
  fs.writeFileSync(f, makeGlb({ tris: 1, meshoptIbm: true, position: { componentType: 5122, min: [0, 0, 0], max: [500, 1800, 0] } }));
  const s = inspect(f);
  assert.equal(s.bbox, null);
  assert.match(s.boundsNote, /not measured/);
});

test('gltf: meshopt ATTRIBUTES streams decode byte for byte like the reference decoder, without touching the input', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'meshopt.json'), 'utf8'));
  for (const s of fx.streams) {
    const src = Buffer.from(s.data, 'base64');
    const before = Buffer.from(src);
    const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
    assert.equal(sha(meshoptDecodeAttributes(src, s.count, s.stride)), s.sha256);
    assert.ok(src.equals(before), 'the compressed bytes must not change (a second skin reads the same view)');
    assert.equal(sha(meshoptDecodeAttributes(src, s.count, s.stride)), s.sha256);
  }
  // bind matrices of the first joint: a uniform scale with the quantization baked in, last column (x, y, z, 1)
  const m = new Float32Array(meshoptDecodeAttributes(Buffer.from(fx.streams[0].data, 'base64'), 24, 64).buffer, 0, 16);
  assert.equal(m[15], 1);
  // unknown version byte or a cut stream: null, never garbage
  assert.equal(meshoptDecodeAttributes(Buffer.from([0xa1, ...new Array(40).fill(0)]), 1, 4), null);
  assert.equal(meshoptDecodeAttributes(Buffer.from(fx.streams[1].data, 'base64').subarray(0, 100), fx.streams[1].count, fx.streams[1].stride), null);
});

test('meshopt-unpack: writes an uncompressed GLB whose views equal the reference decode (skips without three)', async (t) => {
  const dec = path.resolve(HERE, '../../../apps/special-soldier/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
  if (!fs.existsSync(dec)) return t.skip('run `npm ci` in apps/special-soldier for the reference decoder');
  const { unpack, readGlb, writeGlb } = await import('../meshopt-unpack.mjs');
  const fx = JSON.parse(fs.readFileSync(path.join(HERE, 'fixtures', 'meshopt.json'), 'utf8')).streams[1];
  const comp = Buffer.from(fx.data, 'base64');
  const raw = Buffer.from('plain bytes!');
  const json = {
    asset: { version: '2.0' },
    extensionsUsed: ['EXT_meshopt_compression'], extensionsRequired: ['EXT_meshopt_compression'],
    buffers: [{ byteLength: 16 + comp.length }, { byteLength: fx.count * fx.stride, extensions: { EXT_meshopt_compression: { fallback: true } } }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: raw.length },
      { buffer: 1, byteOffset: 0, byteLength: fx.count * fx.stride, byteStride: fx.stride,
        extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: 16, byteLength: comp.length, byteStride: fx.stride, count: fx.count, mode: 'ATTRIBUTES' } } },
    ],
  };
  const out = await unpack(writeGlb(json, Buffer.concat([raw, Buffer.alloc(4), comp])));
  const g = readGlb(out);
  assert.deepEqual(g.json.extensionsUsed, []);
  assert.equal(g.json.extensionsRequired, undefined);
  assert.equal(g.json.buffers.length, 1);
  const view = (i) => { const v = g.json.bufferViews[i]; return g.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength); };
  assert.equal(view(0).toString(), 'plain bytes!');
  assert.equal(crypto.createHash('sha256').update(view(1)).digest('hex'), fx.sha256);
  assert.equal(await unpack(writeGlb({ asset: { version: '2.0' }, buffers: [] }, Buffer.alloc(0))), null);
});

test('gltf: reads a real file from the repo when it is there (TEAM UP Alien, Quaternius CC0)', (t) => {
  const f = path.resolve(HERE, '../../../../bitpark-portal/public/team-up/assets/chars/Alien.glb');
  if (!fs.existsSync(f)) return t.skip('bitpark-portal not checked out next to robot-platform');
  const s = inspect(f);
  assert.equal(s.triangles, 1720);
  assert.equal(s.bones, 7);
  assert.deepEqual(s.animations.map((a) => a.name).sort(), ['Dance', 'HitRecieve', 'Idle', 'Jump', 'Walk', 'Yes']);
});

// ---------------------------------------------------------------- registry + CLI

test('cli: add issues sequential ids, records hash, licence decision and stats', () => {
  const root = scratch();
  const glb = path.join(root, 'knight.glb');
  fs.writeFileSync(glb, makeGlb({ tris: 10 }));
  let r = cli(root, 'add', glb, '--category', 'CHR', '--name', 'Knight', '--license', 'CC0-1.0', '--verified-from', V, '--site', 'Test', '--page-url', V, '--rig', 'generic', '--games', 'team-up');
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /BP-CHR-000001 {2}licensed/);
  fs.writeFileSync(glb, makeGlb({ tris: 11 }));
  r = cli(root, 'add', glb, '--category', 'CHR', '--name', 'Knight 2', '--license', 'CC0-1.0', '--verified-from', V, '--site', 'Test', '--page-url', V);
  assert.match(r.out, /BP-CHR-000002/);
  const reg = JSON.parse(fs.readFileSync(path.join(root, 'asset-library/registry.json'), 'utf8'));
  const a = reg.assets[0];
  assert.equal(a.stats.triangles, 10);
  assert.equal(a.files.source.sha256.length, 64);
  assert.equal(a.files.source.path, 'asset-library/AssetSource/Licensed/BP-CHR-000001/knight.glb');
  assert.ok(fs.existsSync(path.join(root, a.files.source.path)));
  // same bytes twice are refused
  r = cli(root, 'add', glb, '--category', 'CHR', '--name', 'Again', '--license', 'CC0-1.0', '--verified-from', V, '--site', 'Test', '--page-url', V);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /already registered as BP-CHR-000002/);
});

test('cli: unknown licence goes to quarantine, NC goes to Rejected', () => {
  const root = scratch();
  const glb = path.join(root, 'm.glb');
  fs.writeFileSync(glb, makeGlb());
  let r = cli(root, 'add', glb, '--category', 'MON', '--name', 'Dragon', '--site', 'Somewhere', '--page-url', V);
  assert.match(r.out, /BP-MON-000001 {2}quarantine/);
  assert.ok(fs.existsSync(path.join(root, 'asset-library/AssetSource/Original/BP-MON-000001/m.glb')));
  fs.writeFileSync(glb, makeGlb({ tris: 2 }));
  r = cli(root, 'add', glb, '--category', 'MON', '--name', 'Orc', '--license', 'CC-BY-NC-4.0', '--verified-from', V, '--site', 'S', '--page-url', V);
  assert.match(r.out, /BP-MON-000002 {2}rejected/);
  assert.ok(fs.existsSync(path.join(root, 'asset-library/AssetSource/Rejected/BP-MON-000002/m.glb')));
  r = cli(root, 'search', '--status', 'quarantine');
  assert.match(r.out, /1 asset\(s\)/);
});

test('cli: approve is refused before processing and for an unclear licence', () => {
  const root = scratch();
  const glb = path.join(root, 'a.glb');
  fs.writeFileSync(glb, makeGlb());
  cli(root, 'add', glb, '--category', 'PRP', '--name', 'Crate', '--license', 'CC0-1.0', '--verified-from', V, '--site', 'S', '--page-url', V);
  let r = cli(root, 'approve', 'BP-PRP-000001', '--by', 'Tester');
  assert.notEqual(r.code, 0);
  assert.match(r.out, /process it first/);
  r = cli(root, 'approve', 'BP-PRP-000001');
  assert.match(r.out, /--by NAME/);
});

test('cli: approve confirms an existing-ledger approval in place, without moving the game file', () => {
  const root = scratch();
  const glb = path.join(root, 'a.glb');
  fs.writeFileSync(glb, makeGlb());
  cli(root, 'add', glb, '--category', 'PRP', '--name', 'Crate', '--license', 'CC0-1.0', '--verified-from', V, '--site', 'S', '--page-url', V);
  const file = path.join(root, 'asset-library/registry.json');
  const reg = R.load(file);
  reg.assets[0].status = 'approved';
  reg.assets[0].approval = { by: 'existing ledger', at: '2026-01-01', ledger: 'game/CREDITS.md', licenseNote: null };
  fs.mkdirSync(path.join(root, 'game'));
  fs.copyFileSync(glb, path.join(root, 'game/crate.glb'));                  // the file the game already ships
  reg.assets[0].files.glb = { path: 'game/crate.glb', sha256: R.sha256(glb), format: 'glb' };
  const before = reg.assets[0].files.glb.path;
  R.save(reg, file);
  const r = cli(root, 'approve', 'BP-PRP-000001', '--by', 'Tester');
  assert.equal(r.code, 0, r.out);
  const after = R.load(file).assets[0];
  assert.equal(after.approval.by, 'Tester');
  assert.equal(after.approval.ledger, 'game/CREDITS.md');
  assert.equal(after.files.glb.path, before);
  assert.equal(after.versions.length, 1);
});

test('cli: approve copies processed files to Approved and adds a version; catalog marks it shippable', () => {
  const root = scratch();
  const glb = path.join(root, 'a.glb');
  fs.writeFileSync(glb, makeGlb());
  cli(root, 'add', glb, '--category', 'PRP', '--name', 'Crate', '--license', 'CC-BY-4.0', '--verified-from', V, '--site', 'S', '--page-url', V, '--credit', 'Crate by Someone (CC-BY 4.0)');
  // simulate a Blender run: processed files + registry fields (the Blender side has its own test)
  const reg = R.load(path.join(root, 'asset-library/registry.json'));
  const a = reg.assets[0];
  const pdir = path.join(root, 'asset-library/AssetSource/Processed/BP-PRP-000001');
  fs.mkdirSync(pdir, { recursive: true });
  fs.writeFileSync(path.join(pdir, 'SM_Crate.glb'), makeGlb({ tris: 3 }));
  fs.writeFileSync(path.join(pdir, 'SM_Crate.fbx'), 'fbx');
  a.files.glb = { path: 'asset-library/AssetSource/Processed/BP-PRP-000001/SM_Crate.glb', sha256: R.sha256(path.join(pdir, 'SM_Crate.glb')), format: 'glb', committed: false };
  a.files.fbx = { path: 'asset-library/AssetSource/Processed/BP-PRP-000001/SM_Crate.fbx', sha256: R.sha256(path.join(pdir, 'SM_Crate.fbx')), format: 'fbx', committed: false };
  a.status = 'processed';
  a.check = { problems: [], warnings: [] };
  R.save(reg, path.join(root, 'asset-library/registry.json'));

  let r = cli(root, 'approve', 'BP-PRP-000001', '--by', 'Tester');
  assert.equal(r.code, 0, r.out);
  const after = R.load(path.join(root, 'asset-library/registry.json')).assets[0];
  assert.equal(after.status, 'approved');
  assert.equal(after.files.glb.path, 'asset-library/AssetSource/Approved/BP-PRP-000001/SM_Crate.glb');
  assert.equal(after.files.glb.committed, true);
  assert.equal(after.versions.length, 2);
  r = cli(root, 'validate');
  assert.equal(r.code, 0, r.out);
  r = cli(root, 'catalog');
  const cat = JSON.parse(fs.readFileSync(path.join(root, 'asset-library/catalog.json'), 'utf8'));
  assert.equal(cat.schema, 'bitpark-3d-catalog/1');            // the format Unity's Core/Pipeline/AssetLibrary.cs parses
  assert.equal(cat.assets.length, 1);
  const c = cat.assets[0];
  assert.equal(c.shippable, true);
  assert.deepEqual(c.blockers, []);
  assert.equal(c.approval, 'approved');
  assert.deepEqual(c.license, { spdx: 'CC-BY-4.0', decision: 'attribute', attribution: true, text: 'Crate by Someone (CC-BY 4.0)' });
  assert.deepEqual(c.files.map((f) => [f.role, f.path]), [
    ['processed', 'AssetSource/Approved/BP-PRP-000001/SM_Crate.fbx'],      // Unity imports the FBX
    ['web-glb', 'AssetSource/Approved/BP-PRP-000001/SM_Crate.glb'],        // web games use the GLB
  ]);
  r = cli(root, 'blockers', 'BP-PRP-000001');
  assert.match(r.out, /no blockers/);
  r = cli(root, 'credits');
  assert.match(r.out, /## CC-BY-4.0/);
  // a changed approved file is caught
  fs.appendFileSync(path.join(root, after.files.glb.path), 'x');
  r = cli(root, 'validate');
  assert.notEqual(r.code, 0);
  assert.match(r.out, /hash changed/);
});

test('registry: validate rejects an approved asset whose licence is excluded or needs credit without one', () => {
  const reg = R.emptyRegistry();
  reg.assets.push({
    id: 'BP-WPN-000001', name: 'Sword', category: 'WPN', status: 'approved', source: { origin: 'free-library', pageUrl: V },
    license: { id: 'CC-BY-NC-4.0', verifiedFrom: V }, approval: { by: 'X' }, files: {}, versions: [],
  }, {
    id: 'BP-WPN-000002', name: 'Axe', category: 'WPN', status: 'licensed', source: { origin: 'free-library', pageUrl: V },
    license: { id: 'CC-BY-4.0', verifiedFrom: V }, files: {}, versions: [],
  });
  const { errors } = R.validate(reg, { checkFiles: false });
  assert.ok(errors.some((e) => e.startsWith('BP-WPN-000001') && e.includes('approved but licence decision is exclude')));
  assert.ok(errors.some((e) => e.startsWith('BP-WPN-000002') && e.includes('credit')));
});

test('catalog: unapproved, quarantined and other-repo assets are listed with blockers and never shippable', () => {
  const root = scratch();
  const glb = path.join(root, 'b.glb');
  fs.writeFileSync(glb, makeGlb());
  cli(root, 'add', glb, '--category', 'CHR', '--name', 'Mystery', '--license', 'LicenseRef-Trademark');
  let r = cli(root, 'catalog');
  assert.equal(r.code, 0, r.out);
  const a = JSON.parse(fs.readFileSync(path.join(root, 'asset-library/catalog.json'), 'utf8')).assets[0];
  assert.equal(a.shippable, false);
  assert.equal(a.stage, 'quarantine');
  assert.ok(a.blockers.some((b) => b.includes('licence')));
  assert.ok(a.blockers.some((b) => b.includes('no processed file')));
  r = cli(root, 'blockers', a.id);
  assert.match(r.out, /may not ship/);
});

test('tripo: no key refuses before any network call; dry run sends nothing; mock run polls and retries', async () => {
  await assert.rejects(() => Tripo.createClient({ apiKey: '' }).textToModel('a crate'), /TRIPO_API_KEY/);
  const dry = await Tripo.createClient({ apiKey: '', dryRun: true }).textToModel('a crate');
  assert.equal(dry.url, 'https://openapi.tripo3d.ai/v3/generation/text-to-model');
  assert.equal(dry.body.prompt, 'a crate');
  const calls = [];
  const replies = [
    { status: 429, body: { code: 2000, message: 'busy' } },
    { status: 200, body: { code: 0, data: { task_id: 't1' } } },
    { status: 200, body: { code: 0, data: { status: 'running', progress: 50 } } },
    { status: 200, body: { code: 0, data: { status: 'success', output: { model_url: 'https://x/m.glb' } } } },
  ];
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init?.headers?.Authorization });
    const r = replies.shift();
    return { ok: r.status < 400, status: r.status, json: async () => r.body, headers: { get: () => null } };
  };
  const c = Tripo.createClient({ apiKey: 'test-key', fetchImpl, sleep: async () => {} });
  assert.equal((await c.textToModel('a crate')).task_id, 't1');
  assert.equal((await c.waitTask('t1', { intervalMs: 0 })).output.model_url, 'https://x/m.glb');
  assert.equal(calls.length, 4);
  assert.ok(calls.every((x) => x.auth === 'Bearer test-key'));
  // the library licence for its output follows the plan of the account
  assert.equal(decide(Tripo.licenseFor({ plan: 'paid', taskId: 't1' })).decision, 'allow');
  assert.equal(decide(Tripo.licenseFor({ plan: 'free', taskId: 't1' })).decision, 'exclude');
  assert.throws(() => Tripo.licenseFor({ plan: 'studio', taskId: 't1' }), /paid or free/);
  const e = Tripo.estimate({ rig: true, animations: 2 });
  assert.equal(e.usd, 0.65);
  assert.equal(e.credits, 65);
});

test('cli: tripo text without TRIPO_API_KEY fails without a network call; --dry-run shows request, cost and licence', () => {
  const root = scratch();
  let r = cli(root, 'tripo', 'text', '--prompt', 'a crate', '--name', 'Crate', '--category', 'PRP', '--plan', 'paid');
  assert.notEqual(r.code, 0);
  assert.match(r.out, /TRIPO_API_KEY/);
  r = cli(root, 'tripo', 'text', '--prompt', 'a crate', '--name', 'Crate', '--category', 'PRP', '--plan', 'free', '--dry-run');
  assert.equal(r.code, 0, r.out);
  const j = JSON.parse(r.out);
  assert.equal(j.request.dryRun, true);
  assert.equal(j.licence.decision, 'exclude');
  assert.equal(R.load(path.join(root, 'asset-library/registry.json')).assets.length, 0);
});

test('profiles.json: one file for Blender, the CLI and Unity', () => {
  const p = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'profiles.json'), 'utf8'));
  assert.equal(p.schema, 'bitpark-3d-profiles/1');
  for (const k of ['mmorpg', 'fps', 'casual', 'idle', 'prop']) {
    const c = p.characterProfiles[k];
    assert.ok(c, k);
    for (const pl of Object.keys(p.platforms)) assert.ok(c.triangles[pl] > 0 && c.texture[pl] > 0, `${k} ${pl}`);
    assert.ok(c.heightM[0] < c.heightM[1], k);
  }
  for (const cat of Object.keys(R.CATEGORIES)) {
    assert.ok(p.categories[cat], `Unity folder for ${cat}`);
    assert.ok(p.categoryMap[cat], `Blender category for ${cat}`);
  }
  for (const c of Object.values(p.characterProfiles)) for (const clip of c.requiredClips) assert.ok(p.clipAliases[clip], clip);
});

test('the committed library registry is valid', () => {
  const { errors } = R.validate(R.load());
  assert.deepEqual(errors, []);
});

test('registry: a file in a known game folder missing from this checkout is a warning; a typo folder is still an error', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-apps-'));
  const asset = (id, p) => ({
    id, name: id, category: 'PRP', status: 'processed', source: { origin: 'procedural' },
    license: { id: 'CC0-1.0', verifiedFrom: V }, files: { glb: { path: p, sha256: 'x' } }, versions: [],
  });
  const reg = R.emptyRegistry();
  reg.assets.push(asset('BP-PRP-000001', 'apps/special-soldier/src/assets/a.glb'), asset('BP-PRP-000002', 'apps/special-soldir/src/assets/a.glb'));
  let { errors, warnings } = R.validate(reg, { root });
  assert.ok(warnings.some((w) => w.startsWith('BP-PRP-000001') && w.includes('not in this checkout')), warnings.join('\n'));
  assert.ok(!errors.some((e) => e.startsWith('BP-PRP-000001')), errors.join('\n'));
  assert.ok(errors.some((e) => e.startsWith('BP-PRP-000002') && e.includes('missing')), errors.join('\n'));
  // once the game folder is checked out, a missing file inside it is an error again
  fs.mkdirSync(path.join(root, 'apps/special-soldier'), { recursive: true });
  ({ errors } = R.validate(reg, { root }));
  assert.ok(errors.some((e) => e.startsWith('BP-PRP-000001') && e.includes('missing')), errors.join('\n'));
});

test('budget: same limits as process.py (profile per platform, static fallback, prop budgets), unmeasured is not ok', async () => {
  const B = await import('../budget.mjs');
  const chr = { id: 'X', category: 'CHR', rig: { type: 'humanoid' }, platforms: ['web', 'pc'], stats: { triangles: 6000, textures: 1, maxTextureSize: 512, bones: 30, drawCalls: 3 } };
  const [web, pc] = B.checkBudget(chr);
  assert.equal(web.profile, 'casual');
  assert.equal(web.maxTris, 5000);          // casual web
  assert.equal(pc.maxTris, 8000);           // casual pc
  assert.deepEqual(web.over, ['triangles 6000 > 5000']);
  assert.equal(pc.status, 'ok');
  // an unrigged character is held to the static fallback (hero), like process.py
  const statue = { ...chr, rig: { type: 'none' }, platforms: ['pc'] };
  assert.equal(B.budgetFor(statue, 'pc').category, 'hero');
  assert.equal(B.budgetFor(statue, 'pc').maxBones, null);
  // a profile's budgetsByCategory overrides budgets.json (mmorpg weapons: 6000 instead of 12000)
  assert.equal(B.budgetFor({ category: 'WPN', profile: 'mmorpg', rig: { type: 'none' } }, 'pc').maxTris, 6000);
  assert.equal(B.budgetFor({ category: 'WPN', profile: 'prop', rig: { type: 'none' } }, 'pc').maxTris, 12000);
  // missing values are reported, never counted as within budget
  const bare = { category: 'PRP', rig: { type: 'none' }, platforms: ['pc'], stats: { textures: 2 } };
  const [r] = B.checkBudget(bare);
  assert.equal(r.status, 'unmeasured');
  assert.ok(r.unmeasured.includes('triangles') && r.unmeasured.includes('texture'));
  assert.equal(B.budgetStatus([r, pc]), 'unmeasured');
  assert.equal(B.budgetStatus([web, r]), 'over');
});

test('budget: profile comes from the asset, else its games (when they agree), else the category', async () => {
  const B = await import('../budget.mjs');
  assert.deepEqual(B.profileFor({ category: 'CHR', profile: 'mmorpg', games: ['special-soldier'] }), { name: 'mmorpg', source: 'asset' });
  assert.deepEqual(B.profileFor({ category: 'CHR', games: ['special-soldier'] }), { name: 'fps', source: 'game' });
  assert.deepEqual(B.profileFor({ category: 'CHR', games: ['team-up', 'not-listed'] }), { name: 'casual', source: 'game' });
  assert.equal(B.profileFor({ category: 'CHR', games: ['special-soldier', 'team-up'] }).source, 'category (games disagree)');
  assert.deepEqual(B.profileFor({ category: 'CHR', games: [] }), { name: 'casual', source: 'category' });
  // props are not moved onto a game's character profile
  assert.deepEqual(B.profileFor({ category: 'PRP', games: ['special-soldier'] }), { name: 'prop', source: 'category' });
  assert.equal(B.budgetFor({ category: 'CHR', games: ['special-soldier'], rig: { type: 'humanoid' } }, 'web').maxTris, 20000);
});

test('find-blender: default Windows install is found, pinned version first, then newest; nothing when not installed', async () => {
  const { defaultBlenderPaths } = await import('../find-blender.mjs');
  const pf = 'C:\\Program Files';
  const base = pf + '\\Blender Foundation';
  const tree = { [base]: ['Blender 4.2', 'Blender 5.10', 'Blender 5.3', 'readme.txt'] };
  const files = new Set(['Blender 4.2', 'Blender 5.10', 'Blender 5.3'].map((d) => `${base}\\${d}\\blender.exe`));
  const io = { existsSync: (p) => p in tree || files.has(p), readdirSync: (p) => tree[p] };
  const env = { ProgramFiles: pf };
  assert.deepEqual(defaultBlenderPaths({ platform: 'win32', env, pinned: '5.3', ...io }).map((p) => p.split('\\').at(-2)), ['Blender 5.3', 'Blender 5.10', 'Blender 4.2']);
  assert.equal(defaultBlenderPaths({ platform: 'win32', env, pinned: null, ...io })[0].split('\\').at(-2), 'Blender 5.10');
  assert.deepEqual(defaultBlenderPaths({ platform: 'win32', env, existsSync: () => false, readdirSync: () => [] }), []);
  assert.deepEqual(defaultBlenderPaths({ platform: 'darwin', existsSync: () => false }), []);
  assert.deepEqual(defaultBlenderPaths({ platform: 'linux' }), []);
});

test('cli: approve of an asset whose file is in a sibling repo copies it here and drops the repo marker', () => {
  const root = scratch();
  const sib = `${path.basename(root)}-sibling`;
  const sibDir = path.join(path.dirname(root), sib, 'apps/game/models');
  fs.mkdirSync(sibDir, { recursive: true });
  fs.writeFileSync(path.join(sibDir, 'sofa.glb'), makeGlb());
  const file = path.join(sibDir, 'sofa.glb');
  const reg = R.emptyRegistry();
  reg.assets.push({
    id: 'BP-PRP-000001', name: 'Sofa', category: 'PRP', status: 'processed', source: { origin: 'procedural' },
    license: { id: 'BITPARK-Original', verifiedFrom: 'ledger' }, check: { problems: [], warnings: [] },
    files: { glb: { repo: sib, path: 'apps/game/models/sofa.glb', sha256: R.sha256(file), format: 'glb', committed: true } },
    versions: [{ v: 1, sha256: R.sha256(file), at: '2026-12-18' }],
  });
  R.save(reg, path.join(root, 'asset-library/registry.json'));
  const r = cli(root, 'approve', 'BP-PRP-000001', '--by', 'Tester');
  assert.equal(r.code, 0, r.out);
  const after = R.load(path.join(root, 'asset-library/registry.json')).assets[0];
  assert.equal(after.status, 'approved');
  assert.equal(after.files.glb.repo, undefined);
  assert.equal(after.files.glb.path, 'asset-library/AssetSource/Approved/BP-PRP-000001/sofa.glb');
  assert.ok(fs.existsSync(path.join(root, after.files.glb.path)));
  assert.ok(fs.existsSync(file), 'the game file stays where it was');
  assert.equal(cli(root, 'validate').code, 0);
});
