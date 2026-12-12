// node --test tools/asset-library/test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';
import { inspectGlb } from './lib/glb.mjs';
import * as Tripo from './lib/tripo.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
const base = (over = {}) => ({
  id: 'BP-PRP-000001', name: 'Crate', category: 'PRP', stage: 'processed', approval: 'pending', profile: 'prop',
  source: { kind: 'download', url: 'https://example.org/crate', author: 'A' },
  license: { spdx: 'CC0-1.0', evidenceUrl: 'https://example.org/license' },
  files: [{ role: 'original', path: 'a', sha256: 'a'.repeat(64) }, { role: 'processed', path: 'b', sha256: 'b'.repeat(64) }],
  stats: { tris: 1200, textureMax: 1024, rig: 'none', size: [1, 0.5, 1], lods: [1200, 600] }, previews: ['p.png'], ...over,
});

test('ids are per category, padded, never reused', () => {
  const reg = { assets: [{ id: 'BP-CHR-000004' }, { id: 'BP-PRP-000002' }], counters: { CHR: 9 } };
  assert.equal(L.nextId(reg, 'CHR'), 'BP-CHR-000010');
  assert.equal(L.nextId(reg, 'PRP'), 'BP-PRP-000003');
  assert.equal(L.nextId(reg, 'MON'), 'BP-MON-000001');
  assert.throws(() => L.nextId(reg, 'XYZ'));
  assert.deepEqual(L.parseId('BP-FX-000012'), { cat: 'FX', n: 12 });
  assert.equal(L.parseId('BP-PRP-12'), null);
});

test('intake: CC0 licensed, own/paid output generated, NC/ND/unknown/Tripo-Free quarantined', () => {
  assert.equal(L.intakeVerdict(base()).stage, 'licensed');
  assert.deepEqual(L.intakeVerdict(base()).reasons, []);
  assert.equal(L.intakeVerdict(base({ source: { kind: 'in-house' }, license: { spdx: 'Proprietary-Own' } })).stage, 'generated');
  assert.equal(L.intakeVerdict(base({ source: { kind: 'generated-tripo' }, license: { spdx: 'Tripo-Paid' } })).stage, 'generated');
  for (const spdx of ['CC-BY-NC-4.0', 'CC-BY-ND-4.0', 'Tripo-Free', 'Tripo-Community', 'GPL-3.0', '', 'Some-EULA']) {
    const v = L.intakeVerdict(base({ license: { spdx } }));
    assert.equal(v.stage, 'quarantine', spdx);
    assert.ok(v.reasons.length, spdx);
  }
  assert.match(L.intakeVerdict(base({ license: { spdx: 'CC0-1.0', evidenceUrl: '' } })).reasons.join(), /evidenceUrl/);
  assert.match(L.intakeVerdict(base({ license: { spdx: 'Service-Terms' } })).reasons.join(), /reviewedBy/);
});

test('approval gate: clean CC0 prop passes, each missing piece blocks', () => {
  assert.deepEqual(L.approvalBlockers(base()), []);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-4.0' } })).join(), /attribution required/);
  assert.deepEqual(L.approvalBlockers(base({ license: { spdx: 'CC-BY-4.0', attributionText: '"Crate" by A' } })), []);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-SA-4.0', attributionText: 'x' } })).join(), /review/);
  assert.deepEqual(L.approvalBlockers(base({ license: { spdx: 'CC-BY-SA-4.0', attributionText: 'x', reviewedBy: 'kim' } })), []);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'Store-Licence' } })).join(), /review/);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-NC-4.0' } })).join(), /excluded/);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-ND-4.0' } })).join(), /excluded.*modified/);   // processed = modified
  assert.match(L.approvalBlockers(base({ files: [base().files[0]] })).join(), /no processed file/);
  assert.match(L.approvalBlockers(base({ previews: [] })).join(), /preview/);
  assert.match(L.approvalBlockers(base({ stats: { tris: 999999, size: [1, 1, 1] } })).join(), /over every prop platform budget/);
  assert.match(L.approvalBlockers(base(), () => false).join(), /file missing or changed/);
  assert.match(L.approvalBlockers(base({ stage: 'quarantine' })).join(), /quarantine/);
  assert.match(L.approvalBlockers(base({ profile: null })).join(), /no profile/);
  // in-place (already shipped, measured) files count as processed
  assert.deepEqual(L.approvalBlockers(base({ files: [{ role: 'in-place', path: 'x', sha256: 'c'.repeat(64) }] })), []);
});

test('profiles: humanoid, clips with aliases, platform budgets, height range', () => {
  const chr = base({ id: 'BP-CHR-000001', category: 'CHR', profile: 'mmorpg', stats: { tris: 9000, textureMax: 1024, rig: 'generic', size: [0.6, 1.8, 0.4] } });
  assert.match(L.approvalBlockers(chr).join(), /Humanoid/);
  const cov = L.clipCoverage('mmorpg', ['Idle_Loop', 'Walk_Loop', 'Sprint_Loop', 'Sword_Attack', 'Death01', 'Jump_Start', 'Hit_Chest']);
  assert.deepEqual(cov.missing, ['Skill', 'Victory']);
  assert.ok(cov.have.includes('Run'));                 // "sprint" is a Run alias
  assert.deepEqual(L.platformFit('mmorpg', { tris: 9000, textureMax: 1024 }), ['pc', 'mobile', 'web']);
  assert.deepEqual(L.platformFit('mmorpg', { tris: 14000, textureMax: 1024 }), ['pc', 'web']);
  assert.deepEqual(L.platformFit('casual', { tris: 14000, textureMax: 1024 }), []);
  const pet = base({ id: 'BP-PET-000001', category: 'PET', profile: 'casual', stats: { tris: 576, rig: 'generic', clips: ['Run', 'Survey', 'Walk'], size: [0.3, 0.8, 1.5] } });
  assert.match(L.approvalBlockers(pet).join(), /casual needs clips: Idle, Jump, Celebrate, Emote/);
  pet.stats.clips = ['Idle', 'Walk', 'Jump', 'Cheer', 'Wave'];
  assert.deepEqual(L.approvalBlockers(pet), []);
  pet.stats.size = [25, 79, 154];                       // centimetres read as metres
  assert.match(L.approvalBlockers(pet).join(), /height 79 m outside casual range/);
  assert.deepEqual(L.approvalBlockers(base({ id: 'BP-FX-000001', category: 'FX', stats: { tris: 12, size: [0.18, 0.012, 0.02] } })), []);
});

test('registry check catches policy breaks', () => {
  assert.deepEqual(L.validateRegistry({ schema: L.SCHEMA, assets: [base()] }), []);
  const bad = { schema: L.SCHEMA, assets: [
    base({ license: { spdx: 'CC-BY-NC-4.0' }, stage: 'licensed' }),
    base({ id: 'BP-PRP-000001' }),
    base({ id: 'BP-CHR-000002' }),
    base({ id: 'BP-PRP-000003', approval: 'approved', stage: 'approved', previews: [] }),
    base({ id: 'BP-PRP-000004', source: { kind: 'download' } }),
  ] };
  const errs = L.validateRegistry(bad).join('\n');
  assert.match(errs, /excluded licence must stay in quarantine/);
  assert.match(errs, /duplicate id/);
  assert.match(errs, /id category != category/);
  assert.match(errs, /approved but no preview/);
  assert.match(errs, /without source.url/);
});

test('search, catalog and credits', () => {
  const reg = { schema: L.SCHEMA, assets: [
    base({ approval: 'approved', stage: 'approved', games: ['survival-world'], platforms: ['pc'], tags: ['wood'] }),
    base({ id: 'BP-PRP-000002', name: 'Lantern', approval: 'approved', stage: 'approved', games: ['rogue'],
      license: { spdx: 'CC-BY-4.0', attributionText: '"Lantern" by B' }, source: { kind: 'download', url: 'https://e/l', author: 'B' } }),
    base({ id: 'BP-CHR-000001', category: 'CHR', name: 'Knight', profile: 'mmorpg', stats: { tris: 1, rig: 'humanoid' } }),
  ] };
  assert.deepEqual(L.search(reg, { text: 'wood' }).map((a) => a.id), ['BP-PRP-000001']);
  assert.deepEqual(L.search(reg, { category: 'CHR', rig: 'humanoid' }).map((a) => a.id), ['BP-CHR-000001']);
  assert.deepEqual(L.search(reg, { game: 'rogue' }).map((a) => a.name), ['Lantern']);
  assert.deepEqual(L.search(reg, { license: 'CC BY 4.0' }).map((a) => a.name), ['Lantern']);   // alias
  assert.equal(L.search(reg, { platform: 'pc' }).length, 1);
  const cat = L.catalog(reg);
  assert.equal(cat.count, 2);                         // pending Knight is not published
  const all = L.catalog(reg, { all: true });
  assert.equal(all.count, 3);
  assert.ok(all.assets[2].blockers.length);           // pending assets carry their blockers
  assert.equal(cat.assets[1].license.attribution, true);
  assert.match(L.credits(reg), /"Lantern" by B — CC-BY-4\.0/);
  assert.equal(L.credits(reg, 'survival-world'), '');
});

test('glb inspector measures a real file (Khronos Fox)', () => {
  const p = join(ROOT, 'assets3d/source/licensed/BP-PET-000001/Fox.glb');
  if (!existsSync(p)) return;
  const g = inspectGlb(readFileSync(p));
  assert.equal(g.triangles, 576);
  assert.equal(g.bones, 24);
  assert.deepEqual(g.animations.map((a) => a.name).sort(), ['Run', 'Survey', 'Walk']);
  assert.ok(g.size[1] > 50);                          // ~80 units tall: the source is in centimetres
});

test('tripo: no key → refuses; dry run sends nothing; mock run polls and retries', async () => {
  await assert.rejects(() => Tripo.createClient({ apiKey: '' }).textToModel('a crate'), /TRIPO_API_KEY/);
  const dry = await Tripo.createClient({ apiKey: '', dryRun: true }).textToModel('a crate');
  assert.equal(dry.url, 'https://openapi.tripo3d.ai/v3/generation/text-to-model');
  assert.equal(dry.body.prompt, 'a crate');
  assert.ok(!JSON.stringify(dry).includes('sk-'));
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
  const t = await c.textToModel('a crate');
  assert.equal(t.task_id, 't1');
  const done = await c.waitTask('t1', { intervalMs: 0 });
  assert.equal(done.output.model_url, 'https://x/m.glb');
  assert.equal(calls.length, 4);
  assert.ok(calls.every((x) => x.auth === 'Bearer test-key'));
  assert.equal(Tripo.provenance({ taskId: 't1', plan: 'free' }).license, 'Tripo-Free');
  assert.equal(L.intakeVerdict({ source: { kind: 'generated-tripo' }, license: { spdx: 'Tripo-Free' } }).stage, 'quarantine');
  assert.equal(Tripo.estimate({ rig: true, animations: 2 }).usd > 0, true);
});

// ---- CLI end to end in a temp data dir (Blender processing is covered by the pipeline's own tests and the real ingest)
const cli = (dir, ...a) => spawnSync(process.execPath, [join(HERE, 'cli.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, BITPARK_ASSETS3D: dir, TRIPO_API_KEY: '' } });

test('cli: add quarantines NC, refuses processing it, refuses duplicates, check is clean', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bp3d-'));
  const f = join(dir, 'in.obj');
  writeFileSync(f, 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n');
  let r = cli(dir, 'add', '--file', f, '--name', 'Tri', '--category', 'PRP', '--license', 'CC-BY-NC-4.0', '--kind', 'download', '--url', 'https://e/x');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /BP-PRP-000001 Tri -> quarantine/);
  assert.ok(existsSync(join(dir, 'source/quarantine/BP-PRP-000001/in.obj')));
  r = cli(dir, 'process', 'BP-PRP-000001');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /licence must be cleared/);
  r = cli(dir, 'add', '--file', f, '--name', 'Again', '--category', 'PRP', '--license', 'CC0-1.0', '--kind', 'download', '--url', 'https://e/x');
  assert.match(r.stderr, /already registered as BP-PRP-000001/);
  r = cli(dir, 'approve', 'BP-PRP-000001', '--by', 'tester');
  assert.notEqual(r.status, 0);
  // licence corrected after review: leaves quarantine, files move with it
  r = cli(dir, 'set', 'BP-PRP-000001', 'license.spdx=CC0-1.0', 'license.evidenceUrl=https://e/l');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(dir, 'source/licensed/BP-PRP-000001/in.obj')));
  r = cli(dir, 'check');
  assert.equal(r.status, 0, r.stderr);
  writeFileSync(join(dir, 'source/licensed/BP-PRP-000001/stray.glb'), 'x');
  r = cli(dir, 'check');
  assert.match(r.stderr, /unregistered file/);
  const reg = JSON.parse(readFileSync(join(dir, 'registry.json'), 'utf8'));
  assert.equal(reg.assets[0].profile, 'prop');          // non-character default
  assert.equal(reg.assets[0].history.length, 2);
});

test('cli: tripo without a key fails before any network call; dry run prints the request', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bp3d-'));
  let r = cli(dir, 'tripo', 'text', '--prompt', 'wooden crate', '--name', 'Crate', '--category', 'PRP', '--plan', 'paid');
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /TRIPO_API_KEY is not set/);
  r = cli(dir, 'tripo', 'text', '--prompt', 'wooden crate', '--name', 'Crate', '--category', 'PRP', '--plan', 'paid', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /generation\/text-to-model/);
  r = cli(dir, 'tripo', 'estimate', '--rig', '--animations', '3');
  assert.match(r.stdout, /total .* USD/);
});
