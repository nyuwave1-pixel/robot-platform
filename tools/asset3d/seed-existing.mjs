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

// Paid 3D profile avatars sold in the portal store (shop_items avatar_tu*, 2026-12-18): 9 more characters of the same CC0
// pack, converted to GLB. `portalId` is the id the portal's own ledger (content/assets3d/registry.json) and the shop rows'
// data.model use; this library numbers them itself.
const AVATAR_LEDGER = 'bitpark-portal:public/media/bp/3d/avatars/LICENSE.txt';
const AVATARS = [['Bat', 'BP-CHR-000013'], ['Bee', 'BP-CHR-000014'], ['Skull', 'BP-CHR-000015'], ['Tree', 'BP-CHR-000016'], ['Alien_Tall', 'BP-CHR-000017'],
  ['GreenDemon', 'BP-CHR-000018'], ['Cthulhu', 'BP-CHR-000019'], ['Demon', 'BP-CHR-000020'], ['YellowDragon', 'BP-CHR-000021']];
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
  ...AVATARS.map(([n, portalId]) => ({
    repo: 'bitpark-portal', file: `public/media/bp/3d/avatars/${n}.glb`, category: 'CHR', name: `${n} (Cute Animated Monsters)`,
    license: { id: 'CC0-1.0', verifiedFrom: 'https://opengameart.org/content/textured-cute-monster-pack', credit: 'Cute Animated Monsters by Quaternius (CC0)' },
    origin: 'free-library', site: 'Quaternius', pageUrl: 'https://quaternius.com/packs/cutemonsters.html', author: 'Quaternius',
    games: ['bitpark-portal'], tags: ['monster', 'cute', 'stylized', 'profile-avatar', 'store'], status: 'approved', ledger: AVATAR_LEDGER, rig: 'generic',
    note: `paid 3D profile avatar in the portal store; portal ledger id ${portalId} (owner approval 2026-12-18)`,
  })),
  ...['trophy_gold', 'trophy_neon'].map((n) => ({
    repo: 'bitpark-portal', file: `public/media/bp/3d/${n}.glb`, category: 'ITM', name: `Store 3D trophy (${n.split('_')[1]})`,
    license: { id: 'UNKNOWN', verifiedFrom: '', note: 'docs/OPEN_SOURCE_LICENSES.md says "3dj.app GLB"; no licence or account record found' },
    origin: 'ai-other', author: '3dj.app (account not recorded)', games: ['bitpark-portal'], tags: ['trophy', 'store', 'trophy3d'],
    status: 'quarantine', ledger: 'bitpark-portal:docs/OPEN_SOURCE_LICENSES.md', rig: 'none',
    note: 'sold in the portal store (kind trophy3d) without a licence record: record the 3dj.app terms and account, then re-check',
  })),
];

// BEAUTY LIFE (apps/mediderma-lounge) lives on main, checked out next to this repo as robot-platform-main (bitpark-portal
// content/workspace.json). Licences are read from its own ledger, one row per file; a model the ledger does not list is
// built by the app's tools/blender/build_assets.py (the ledger says so). Skipped when that folder is not there.
const LOUNGE_REPO = 'robot-platform-main', LOUNGE = 'apps/mediderma-lounge';
const LOUNGE_LEDGER = `${LOUNGE_REPO}:${LOUNGE}/docs/ASSET_LICENSES.md`;
function loungeSeeds() {
  const root = R.fileAbs({ repo: LOUNGE_REPO, path: LOUNGE });
  if (!fs.existsSync(path.join(root, 'docs/ASSET_LICENSES.md'))) return [];
  const rows = {}; let prev = [];
  for (const line of fs.readFileSync(path.join(root, 'docs/ASSET_LICENSES.md'), 'utf8').split('\n')) {
    const c = line.split('|').slice(1, -1).map((x) => x.trim()), m = /^`public\/models\/([^`]+\.glb)`$/.exec(c[0] || '');
    if (!m || c.length < 7) continue;
    const row = c.map((x, i) => (x.startsWith('〃') && prev[i] ? (x.length > 1 ? `${prev[i].split(' — ')[0]} — ${x.slice(1).trim()}` : prev[i]) : x)); prev = row;   // 〃 = same as the row above
    rows[m[1]] = { original: row[1], author: row[2], lic: row[3], src: row[4], use: row[5] };
  }
  const common = { repo: LOUNGE_REPO, games: ['beauty-life'], ledger: LOUNGE_LEDGER };
  const blenderDir = path.join(root, 'tools/blender'), built = fs.existsSync(blenderDir) ? fs.readdirSync(blenderDir).filter((f) => f.endsWith('.py')).map((f) => fs.readFileSync(path.join(blenderDir, f), 'utf8')).join('\n') : '';
  return fs.readdirSync(path.join(root, 'public/models')).filter((f) => f.endsWith('.glb')).sort().map((f) => {
    const n = f.slice(0, -4), l = rows[f], person = /^(guest_|real_(fe)?male|signature)/.test(n);
    const category = n === 'real_anims' ? 'ANM' : person || /^char_/.test(n) ? 'CHR' : /^pet_/.test(n) ? 'PET' : /^qn_/.test(n) ? 'ENV' : 'PRP';
    const base = { ...common, file: `${LOUNGE}/public/models/${f}`, category, rig: person || category === 'ANM' ? 'humanoid' : category === 'PET' ? 'generic' : 'none' };
    if (!l && !new RegExp(`\\b${n}\\b`).test(built)) return { ...base, name: `BEAUTY LIFE ${n}`, license: { id: 'UNKNOWN', verifiedFrom: '', note: 'not in the licence ledger and not built by tools/blender: needs licence proof' },
      origin: 'procedural', author: 'unknown', tags: ['lounge'], status: 'quarantine' };
    if (!l) return { ...base, name: `BEAUTY LIFE ${n}`, license: { id: 'BITPARK-Original', verifiedFrom: LOUNGE_LEDGER }, origin: 'procedural',
      author: 'BIT PARK (apps/mediderma-lounge/tools/blender/build_assets.py)', tags: ['lounge', 'stylized'], status: 'approved' };
    const pack = l.original.split(' — ')[0].replace(/^〃\s*/, '');
    if (/CC0/.test(l.lic)) { const url = /\((https?:[^)]+)\)/.exec(l.src)?.[1];
      return { ...base, name: `BEAUTY LIFE ${n} (${pack})`, license: { id: 'CC0-1.0', verifiedFrom: url, credit: `${pack} by ${l.author} (CC0)` }, origin: 'free-library',
        site: l.author, pageUrl: url, author: l.author, tags: ['lounge', l.author.toLowerCase()], status: 'approved' }; }
    if (/Higgsfield/.test(l.lic)) return { ...base, name: `BEAUTY LIFE ${n} (Higgsfield)`, origin: 'ai-other', author: 'Higgsfield / Meshy image-to-3D (project account)',
      license: { id: 'Higgsfield-Generated', verifiedFrom: LOUNGE_LEDGER, note: `ledger: ${l.src}` }, tags: ['lounge', 'human', 'ai-generated'], status: 'processed',
      note: 'in use by BEAUTY LIFE; its ledger says paid plan, commercial use allowed, but the terms text is not recorded: needs a person to record it (licence review)' };
    return { ...base, name: `BEAUTY LIFE ${n}`, license: { id: 'UNKNOWN', verifiedFrom: '', note: `ledger licence not recognised: ${l.lic}` }, origin: 'ai-other', author: l.author, tags: ['lounge'], status: 'quarantine' };
  });
}
seeds.push(...loungeSeeds());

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
