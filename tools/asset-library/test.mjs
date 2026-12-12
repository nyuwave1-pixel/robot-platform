// node --test tools/asset-library/test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const base = (over = {}) => ({
  id: 'BP-PRP-000001', name: 'Crate', category: 'PRP', stage: 'processed', approval: 'pending', profile: 'static',
  source: { kind: 'download', url: 'https://example.org/crate', author: 'A' },
  license: { spdx: 'CC0-1.0', evidenceUrl: 'https://example.org/license' },
  files: [{ role: 'original', path: 'a', sha256: 'a'.repeat(64) }, { role: 'processed', path: 'b', sha256: 'b'.repeat(64) }],
  stats: { tris: 1200, textureMax: 1024, rig: 'none' }, previews: ['p.png'], ...over,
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

test('intake: CC0 licensed, own output generated, NC/ND/unknown/Tripo-Free quarantined', () => {
  assert.equal(L.intakeVerdict(base()).stage, 'licensed');
  assert.equal(L.intakeVerdict(base({ source: { kind: 'in-house' }, license: { spdx: 'BITPARK-Original' } })).stage, 'generated');
  assert.equal(L.intakeVerdict(base({ source: { kind: 'generated-tripo' }, license: { spdx: 'Tripo-Paid' } })).stage, 'generated');
  for (const spdx of ['CC-BY-NC-4.0', 'CC-BY-ND-4.0', 'Tripo-Free', 'GPL-3.0', '', 'Some-EULA']) {
    const v = L.intakeVerdict(base({ license: { spdx } }));
    assert.equal(v.stage, 'quarantine', spdx);
    assert.ok(v.reasons.length, spdx);
  }
  assert.deepEqual(L.intakeVerdict(base()).reasons, []);
  assert.match(L.intakeVerdict(base({ license: { spdx: 'CC0-1.0', evidenceUrl: '' } })).reasons.join(), /evidenceUrl/);
});

test('approval gate: clean CC0 prop passes, each missing piece blocks', () => {
  assert.deepEqual(L.approvalBlockers(base()), []);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-4.0' } })).join(), /attribution required/);
  assert.deepEqual(L.approvalBlockers(base({ license: { spdx: 'CC-BY-4.0', attributionText: '"Crate" by A' } })), []);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-SA-4.0', attributionText: 'x' } })).join(), /share-alike/);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'Sketchfab-Standard' } })).join(), /store licence/);
  assert.match(L.approvalBlockers(base({ license: { spdx: 'CC-BY-NC-4.0' } })).join(), /can not be approved/);
  assert.match(L.approvalBlockers(base({ files: [base().files[0]] })).join(), /no processed file/);
  assert.match(L.approvalBlockers(base({ previews: [] })).join(), /preview/);
  assert.match(L.approvalBlockers(base({ stats: { tris: 999999 } })).join(), /over every static platform budget/);
  assert.match(L.approvalBlockers(base(), () => false).join(), /file missing or changed/);
  assert.match(L.approvalBlockers(base({ stage: 'quarantine' })).join(), /quarantine/);
  assert.match(L.approvalBlockers(base({ stats: { tris: 500, size: [25, 79, 154] } })).join(), /unit-scale/);
  assert.deepEqual(L.approvalBlockers(base({ category: 'BLD', id: 'BP-BLD-000001', stats: { tris: 500, size: [25, 9, 40] } })), []);
});

test('rigged characters must carry the profile clips', () => {
  const pet = base({ id: 'BP-PET-000001', category: 'PET', profile: 'casual', stats: { tris: 576, rig: 'generic', clips: ['Run', 'Survey', 'Walk'] } });
  assert.match(L.approvalBlockers(pet).join(), /casual needs clips: idle, jump, celebrate/);
  pet.stats.clips = ['Idle', 'Walk', 'Jump', 'Cheer'];
  assert.deepEqual(L.approvalBlockers(pet), []);
});

test('mmorpg characters need Humanoid and get clip coverage', () => {
  const chr = base({ id: 'BP-CHR-000001', category: 'CHR', profile: 'mmorpg', stats: { tris: 9000, textureMax: 1024, rig: 'generic' } });
  assert.match(L.approvalBlockers(chr).join(), /Humanoid/);
  const cov = L.clipCoverage('mmorpg', ['Idle_Loop', 'Walk_Loop', 'Sprint_Loop', 'Sword_Attack', 'Death01', 'Jump_Start', 'Hit_Chest']);
  assert.deepEqual(cov.missing.sort(), ['skill', 'victory'].sort());
  assert.ok(cov.have.includes('run'));   // "sprint" is a run synonym
  assert.deepEqual(L.platformFit('mmorpg', { tris: 9000, textureMax: 1024 }), ['pc', 'mobile', 'web']);
  assert.deepEqual(L.platformFit('mmorpg', { tris: 14000, textureMax: 1024 }), ['pc', 'web']);
  assert.deepEqual(L.platformFit('casual', { tris: 14000, textureMax: 1024 }), []);
});

test('registry check catches policy breaks', () => {
  const ok = { schema: L.SCHEMA, assets: [base()] };
  assert.deepEqual(L.validateRegistry(ok), []);
  const bad = { schema: L.SCHEMA, assets: [
    base({ license: { spdx: 'CC-BY-NC-4.0' }, stage: 'licensed' }),
    base({ id: 'BP-PRP-000001' }),
    base({ id: 'BP-CHR-000002' }),
    base({ id: 'BP-PRP-000003', approval: 'approved', stage: 'approved', previews: [] }),
    base({ id: 'BP-PRP-000004', source: { kind: 'download' } }),
  ] };
  const errs = L.validateRegistry(bad).join('\n');
  assert.match(errs, /non-commercial licence must stay in quarantine/);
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
    base({ id: 'BP-CHR-000001', category: 'CHR', name: 'Knight', stats: { tris: 1, rig: 'humanoid' } }),
  ] };
  assert.deepEqual(L.search(reg, { text: 'wood' }).map((a) => a.id), ['BP-PRP-000001']);
  assert.deepEqual(L.search(reg, { category: 'CHR', rig: 'humanoid' }).map((a) => a.id), ['BP-CHR-000001']);
  assert.deepEqual(L.search(reg, { game: 'rogue' }).map((a) => a.name), ['Lantern']);
  assert.deepEqual(L.search(reg, { platform: 'pc' }).length, 1);
  const cat = L.catalog(reg);
  assert.equal(cat.count, 2);                         // pending Knight is not published
  assert.equal(L.catalog(reg, { all: true }).count, 3);
  assert.equal(cat.assets[1].license.attribution, true);
  assert.match(L.credits(reg), /"Lantern" by B — CC-BY-4\.0/);
  assert.equal(L.credits(reg, 'survival-world'), '');
});

// ---- CLI end to end in a temp data dir (no Blender: process is covered by the pipeline's own tests and the ingest run)
const cli = (dir, ...a) => spawnSync(process.execPath, [join(HERE, 'cli.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, BITPARK_ASSETS3D: dir } });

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
  assert.equal(reg.assets[0].history.length, 2);
});
