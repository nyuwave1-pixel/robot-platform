#!/usr/bin/env node
// Registers the 3D files that BIT PARK games already ship, with the licence their existing ledgers record, so the library
// starts from what exists (docs/3d/GAME_ASSET_INVENTORY.md). Files stay where they are; nothing is moved or rebuilt.
// Idempotent: a file already in the registry (same repo + path) is skipped. Run: node tools/asset3d/seed-existing.mjs
import fs from 'node:fs';
import path from 'node:path';
import * as R from './registry.mjs';
import { inspect } from './gltf.mjs';

const TODAY = new Date().toISOString().slice(0, 10);
const SS_LEDGER = 'apps/special-soldier/docs/ASSET_LICENSES.md';
const UNITY_LEDGER = 'apps/unity-studio/ASSET_LICENSES.md';
const TEAMUP_LEDGER = 'bitpark-portal:public/team-up/assets/chars/LICENSE.txt';

const TEAMUP = ['Alien', 'Cactus', 'Chicken', 'Crab', 'Cyclops', 'Deer', 'Ghost', 'Mushroom', 'Panda', 'Penguin', 'Pig', 'Yeti'];
const HF = [['', 'Squad operator'], ['_guard', 'Guard'], ['_assault', 'Assault'], ['_sniper', 'Sniper'], ['_heavy', 'Heavy'], ['_elite', 'Elite'], ['_boss', 'Boss']];

const seeds = [
  {
    file: 'apps/special-soldier/src/assets/assets.glb', category: 'ENV', name: 'SPECIAL SOLDIER world pack (53 procedural models)',
    license: { id: 'BITPARK-Original', verifiedFrom: SS_LEDGER }, origin: 'procedural', author: 'BIT PARK (tools/blender/build.py)',
    games: ['special-soldier'], tags: ['pack', 'military', 'island', 'weapons', 'vehicles'], status: 'approved', ledger: SS_LEDGER, rig: 'rigid',
  },
  ...HF.map(([suffix, label]) => ({
    file: `apps/special-soldier/src/assets/soldier_hf${suffix}.glb`, category: 'CHR', name: `SPECIAL SOLDIER ${label} (Higgsfield)`,
    license: { id: 'Higgsfield-Generated', verifiedFrom: SS_LEDGER, note: 'ledger says "약관 확인 필요" (terms not yet checked)' },
    origin: 'ai-other', author: 'Higgsfield image_to_3d (user account), rigged by tools/blender/hf_soldier.py',
    games: ['special-soldier'], tags: ['soldier', 'military', 'ai-generated'], status: 'processed', ledger: SS_LEDGER, rig: 'rigid',
    note: 'in use by SPECIAL SOLDIER although the Higgsfield terms are not recorded yet: needs a person to read them (licence review)',
  })),
  {
    file: 'apps/game-lab/survival-world/assets/survival.glb', category: 'ENV', name: 'SURVIVAL WORLD pack (procedural)',
    license: { id: 'BITPARK-Original', verifiedFrom: 'apps/game-lab/survival-world/ASSET_LICENSES.md' }, origin: 'procedural',
    author: 'BIT PARK (apps/game-lab/survival-world/blender/build_assets.py)', games: ['survival-world', 'unity-island-slice'],
    tags: ['pack', 'survival', 'nature'], status: 'approved', ledger: 'apps/game-lab/survival-world/ASSET_LICENSES.md', rig: 'none',
  },
  {
    file: 'apps/unity-studio/Assets/_Project/Art/Pipeline/SK_Operator/SK_Operator.fbx', category: 'CHR', name: 'SK_Operator (procedural Humanoid soldier)',
    license: { id: 'BITPARK-Original', verifiedFrom: UNITY_LEDGER }, origin: 'procedural', author: 'BIT PARK (BlenderPipeline~/characters.py)',
    games: ['unity-island-slice'], tags: ['soldier', 'humanoid', 'placeholder'], status: 'approved', ledger: UNITY_LEDGER, rig: 'humanoid',
    animations: ['Idle', 'Walk', 'Run', 'CrouchIdle', 'CrouchWalk', 'ProneIdle', 'Crawl'],
  },
  ...['SM_BasaltRock', 'SM_SandbagWall', 'SM_SteelDrum', 'SM_SupplyCrate', 'SM_JerseyBarrier'].map((n) => ({
    file: `apps/unity-studio/Assets/_Project/Art/Pipeline/${n}/${n}.fbx`, category: n === 'SM_BasaltRock' ? 'ENV' : 'PRP', name: n,
    license: { id: 'BITPARK-Original', verifiedFrom: UNITY_LEDGER }, origin: 'procedural', author: 'BIT PARK (BlenderPipeline~/samples.py)',
    games: ['unity-island-slice'], tags: ['military', 'island'], status: 'approved', ledger: UNITY_LEDGER, rig: 'none',
  })),
  {
    file: 'apps/unity-studio/Assets/ThirdParty/Quaternius/UAL/UAL1_Standard.fbx', category: 'ANM', name: 'Universal Animation Library [Standard] (43 clips)',
    license: { id: 'CC0-1.0', verifiedFrom: 'https://quaternius.itch.io/universal-animation-library', credit: 'Universal Animation Library by Quaternius (CC0)' },
    origin: 'free-library', site: 'Quaternius', pageUrl: 'https://quaternius.com/packs/universalanimationlibrary.html', author: 'Quaternius',
    games: ['unity-island-slice'], tags: ['animation', 'humanoid', 'locomotion'], status: 'approved', ledger: UNITY_LEDGER, rig: 'humanoid',
  },
  ...TEAMUP.map((n) => ({
    repo: 'bitpark-portal', file: `public/team-up/assets/chars/${n}.glb`, category: 'CHR', name: `${n} (Cute Animated Monsters)`,
    license: { id: 'CC0-1.0', verifiedFrom: 'https://quaternius.com/packs/cutemonsters.html', credit: 'Cute Animated Monsters by Quaternius (CC0)' },
    origin: 'free-library', site: 'Quaternius', pageUrl: 'https://quaternius.com/packs/cutemonsters.html', author: 'Quaternius',
    games: ['team-up'], tags: ['monster', 'cute', 'stylized', 'avatar-candidate'], status: 'approved', ledger: TEAMUP_LEDGER, rig: 'generic',
  })),
  ...['trophy_gold', 'trophy_neon'].map((n) => ({
    repo: 'bitpark-portal', file: `public/media/bp/3d/${n}.glb`, category: 'ITM', name: `Store 3D trophy (${n.split('_')[1]})`,
    license: { id: 'UNKNOWN', verifiedFrom: '', note: 'docs/OPEN_SOURCE_LICENSES.md says "3dj.app GLB"; no licence or account record found' },
    origin: 'ai-other', author: '3dj.app (account not recorded)', games: ['bitpark-portal'], tags: ['trophy', 'store', 'trophy3d'],
    status: 'quarantine', ledger: 'bitpark-portal:docs/OPEN_SOURCE_LICENSES.md', rig: 'none',
    note: 'sold in the portal store (kind trophy3d) without a licence record: record the 3dj.app terms and account, then re-check',
  })),
];

const reg = R.load();
let added = 0, skipped = 0, missing = 0;
for (const s of seeds) {
  const f = { path: s.file, ...(s.repo ? { repo: s.repo } : {}) };
  const abs = R.fileAbs(f);
  if (reg.assets.some((a) => Object.values(a.files || {}).some((x) => x.path === f.path && (x.repo || null) === (f.repo || null)))) { skipped++; continue; }
  if (!fs.existsSync(abs)) { console.log(`missing, not registered: ${s.repo ? s.repo + ':' : ''}${s.file}`); missing++; continue; }
  const ext = path.extname(abs).slice(1).toLowerCase();
  const id = R.nextId(reg, s.category);
  const hash = R.sha256(abs);
  let stats = null;
  if (ext === 'glb') {
    const m = inspect(abs);
    stats = {
      triangles: m.triangles, vertices: m.vertices, drawCalls: m.primitives, materials: m.materials, textures: m.textures,
      maxTextureSize: m.maxTextureSize, textureBytes: m.textureBytes, bones: m.bones, animations: m.animations.map((c) => c.name),
      morphTargets: m.morphTargets, bytes: m.bytes, sizeMeters: m.bbox?.size ?? null, measuredFrom: `${s.repo ? s.repo + ':' : ''}${s.file}`,
    };
  } else if (s.animations) stats = { animations: s.animations, bytes: fs.statSync(abs).size };
  else stats = { bytes: fs.statSync(abs).size };
  const kind = ext === 'glb' || ext === 'gltf' ? 'glb' : 'fbx';
  reg.assets.push({
    id, name: s.name, category: s.category, status: s.status, author: s.author,
    source: { origin: s.origin, site: s.site || null, pageUrl: s.pageUrl || null, downloadUrl: null, originalFile: path.basename(s.file), version: null, downloadedAt: null, existingLedger: s.ledger },
    license: { verifiedAt: TODAY, ...s.license },
    files: { [kind]: { ...f, sha256: hash, bytes: fs.statSync(abs).size, format: ext, committed: true } },
    stats, rig: { type: s.rig }, games: s.games, tags: s.tags, platforms: ['web', 'mobile', 'pc'], lods: 0,
    approval: s.status === 'approved' ? { by: 'existing ledger', at: TODAY, ledger: s.ledger, licenseNote: s.license.note || null } : null,
    versions: [{ v: 1, sha256: hash, at: TODAY, note: 'registered from the file already in use' }],
    ...(s.note ? { note: s.note } : {}),
  });
  added++;
}
const { errors } = R.validate(reg);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
R.save(reg);
console.log(`seeded ${added}, already registered ${skipped}, missing ${missing}; registry has ${reg.assets.length} assets`);
