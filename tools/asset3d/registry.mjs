// asset-library/registry.json: the one list of BIT PARK 3D assets (schema bp-asset-registry/1).
// Asset files live in asset-library/AssetSource/<stage>/; the registry holds what each file is, where it came from,
// its licence, its measurements and which games use it. See docs/3d/ASSET_PIPELINE.md.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decide, shippable, LICENSES } from './policy.mjs';

// BP_ASSET_ROOT lets the tests run the CLI against a scratch copy of the library
export const ROOT = process.env.BP_ASSET_ROOT ? path.resolve(process.env.BP_ASSET_ROOT) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const LIB = path.join(ROOT, 'asset-library');
export const REGISTRY = path.join(LIB, 'registry.json');
export const SCHEMA = 'bp-asset-registry/1';

export const CATEGORIES = {
  CHR: 'Characters', MON: 'Monsters', NPC: 'NPC', WPN: 'Weapons', ARM: 'Armor', PET: 'Pets', MNT: 'Mounts',
  VEH: 'Vehicles', BLD: 'Buildings', ENV: 'Environment', PRP: 'Props', ITM: 'Items', FX: 'Effects',
  ANM: 'Animations', MAT: 'Materials', UI: 'UI',
};
// stage folder for each status (AssetSource/<stage>)
export const STAGES = ['Original', 'Licensed', 'Generated', 'Processed', 'Approved', 'Rejected'];
export const STATUSES = ['candidate', 'quarantine', 'licensed', 'processed', 'approved', 'rejected'];
export const RIG_TYPES = ['none', 'humanoid', 'generic', 'rigid'];
export const PLATFORMS = ['web', 'mobile', 'pc'];
// game folders that live on the game branch and may be missing from another checkout (main): validate warns instead of failing
export const GAME_APPS = ['apps/special-soldier', 'apps/unity-studio', 'apps/game-lab'];
export const ORIGINS = ['free-library', 'tripo', 'procedural', 'store', 'commissioned', 'ai-other'];

/** Absolute path of a registry file entry. Files may live in a sibling repo (files.x.repo = 'bitpark-portal'). */
export function fileAbs(f, root = ROOT) {
  return f.repo ? path.resolve(root, '..', f.repo, f.path) : path.join(root, f.path);
}

export function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

export function emptyRegistry() {
  return { schema: SCHEMA, _note: 'Edit with tools/asset3d/cli.mjs; validate with `node tools/asset3d/cli.mjs validate`.', counters: {}, assets: [] };
}

export function load(file = REGISTRY) {
  if (!fs.existsSync(file)) return emptyRegistry();
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (r.schema !== SCHEMA) throw new Error(`${file}: schema ${r.schema} (expected ${SCHEMA})`);
  return r;
}

export function save(reg, file = REGISTRY) {
  reg.assets.sort((a, b) => a.id.localeCompare(b.id));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(reg, null, 2) + '\n');
}

/** Next free id for a category: BP-CHR-000001 … (ids are never reused, even after rejection). */
export function nextId(reg, cat) {
  if (!CATEGORIES[cat]) throw new Error(`unknown category ${cat} (one of ${Object.keys(CATEGORIES).join(', ')})`);
  const used = reg.assets.filter((a) => a.id.startsWith(`BP-${cat}-`)).map((a) => +a.id.slice(-6));
  const n = Math.max(reg.counters[cat] || 0, ...used, 0) + 1;
  reg.counters[cat] = n;
  return `BP-${cat}-${String(n).padStart(6, '0')}`;
}

export function find(reg, id) {
  const a = reg.assets.find((x) => x.id === id);
  if (!a) throw new Error(`no asset ${id}`);
  return a;
}

/** Search with simple filters; q matches id, name, tags, author and source site. */
export function search(reg, { q, category, game, status, license, rig, origin, shipOnly } = {}) {
  const ql = q?.toLowerCase();
  return reg.assets.filter((a) => {
    if (category && a.category !== category) return false;
    if (status && a.status !== status) return false;
    if (license && a.license?.id !== license) return false;
    if (rig && a.rig?.type !== rig) return false;
    if (origin && a.source?.origin !== origin) return false;
    if (game && !(a.games || []).includes(game)) return false;
    if (shipOnly && !shippable(a)) return false;
    if (ql) {
      const hay = [a.id, a.name, a.author, a.source?.site, ...(a.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(ql)) return false;
    }
    return true;
  });
}

/**
 * Check every entry. Returns { errors, warnings } (strings). Errors block a commit (the test runs this).
 * checkFiles=true also re-hashes every file that is present.
 */
export function validate(reg, { checkFiles = true, root = ROOT } = {}) {
  const errors = [], warnings = [];
  const ids = new Set();
  for (const a of reg.assets) {
    const at = (m) => `${a.id}: ${m}`;
    if (!/^BP-[A-Z]{2,3}-\d{6}$/.test(a.id)) errors.push(at('bad id'));
    if (ids.has(a.id)) errors.push(at('duplicate id'));
    ids.add(a.id);
    const cat = a.id.split('-')[1];
    if (a.category !== cat) errors.push(at(`category ${a.category} does not match id`));
    if (!a.name) errors.push(at('no name'));
    if (!STATUSES.includes(a.status)) errors.push(at(`bad status ${a.status}`));
    if (!ORIGINS.includes(a.source?.origin)) errors.push(at(`bad source.origin ${a.source?.origin}`));
    if (a.rig && !RIG_TYPES.includes(a.rig.type)) errors.push(at(`bad rig.type ${a.rig.type}`));
    for (const p of a.platforms || []) if (!PLATFORMS.includes(p)) errors.push(at(`bad platform ${p}`));
    const d = decide(a.license || {});
    if (a.status === 'approved' && !shippable(a)) errors.push(at(`approved but licence decision is ${d.decision} (${d.reasons.join('; ')})`));
    if (a.status === 'approved' && !a.approval?.by) errors.push(at('approved without approval.by'));
    if (d.decision === 'quarantine' && !['quarantine', 'rejected', 'candidate'].includes(a.status)) errors.push(at(`licence unclear but status is ${a.status}`));
    if (d.decision === 'exclude' && a.status !== 'rejected') errors.push(at(`licence excluded (${d.reasons[0]}) but status is ${a.status}`));
    if (a.source?.origin === 'free-library' && !a.source.pageUrl) errors.push(at('free-library asset without source.pageUrl'));
    if (d.decision === 'attribute' && !a.license.credit) errors.push(at('licence needs credit but license.credit is empty'));
    for (const [k, f] of Object.entries(a.files || {})) {
      if (!f.path) { errors.push(at(`files.${k} has no path`)); continue; }
      if (!f.sha256) errors.push(at(`files.${k} has no sha256`));
      const abs = fileAbs(f, root);
      if (!fs.existsSync(abs)) {
        // main has the library but not every game's folder yet; only these known folders may be absent (a typo stays an error)
        const app = !f.repo && GAME_APPS.find((d) => f.path.startsWith(d + '/'));
        if (f.repo && !fs.existsSync(path.resolve(root, '..', f.repo))) warnings.push(at(`files.${k} is in ${f.repo}, which is not checked out next to this repo`));
        else if (app && !fs.existsSync(path.join(root, app))) warnings.push(at(`files.${k} is in ${app}, which is not in this checkout`));
        else if (f.committed !== false) errors.push(at(`files.${k} missing: ${f.repo ? f.repo + ':' : ''}${f.path}`));
        continue;
      }
      if (checkFiles && f.sha256 && sha256(abs) !== f.sha256) errors.push(at(`files.${k} hash changed: ${f.path} (re-run add/version)`));
    }
    if (a.status === 'approved' && !a.files?.glb && !a.files?.fbx) errors.push(at('approved without a glb or fbx'));
    if (a.status === 'approved' && !a.stats) warnings.push(at('approved without stats (run inspect)'));
    for (const g of a.games || []) if (!/^[a-z0-9-]+$/.test(g)) errors.push(at(`bad game slug ${g}`));
  }
  return { errors, warnings };
}

/** CREDITS.md lines for every asset that ships or is in progress, grouped by licence. */
export function credits(reg) {
  const rows = reg.assets.filter((a) => a.status !== 'rejected' && a.license?.id && a.license.id !== 'BITPARK-Original');
  const by = {};
  for (const a of rows) (by[a.license.id] ||= []).push(a);
  const out = ['# BIT PARK 3D asset credits', '', 'Generated by `node tools/asset3d/cli.mjs credits` from `asset-library/registry.json`. Do not edit by hand.', ''];
  for (const lic of Object.keys(by).sort()) {
    out.push(`## ${lic}`, '');
    for (const a of by[lic]) {
      const line = a.license.credit || `${a.name} by ${a.author || 'unknown'}`;
      out.push(`- ${a.id} — ${line}${a.source?.pageUrl ? ` — <${a.source.pageUrl}>` : ''}${LICENSES[lic]?.attribution ? '' : ' (credit optional)'}`);
    }
    out.push('');
  }
  return out.join('\n');
}
