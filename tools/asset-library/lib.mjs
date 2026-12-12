// BIT PARK 3D asset library — registry rules (pure; cli.mjs does the file I/O).
// Registry: assets3d/registry.json (schema bitpark-3d-library/1).
// Single sources of truth: licences → lib/license.mjs (gate), budgets/clips/heights → profiles.json,
// GLB measurement → lib/glb.mjs, Tripo → lib/tripo.mjs.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gate, normalizeLicense, LICENSES } from './lib/license.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SCHEMA = 'bitpark-3d-library/1';
export const STAGES = ['original', 'licensed', 'generated', 'processed', 'approved', 'rejected', 'quarantine'];
export const APPROVAL = ['pending', 'approved', 'rejected'];
export const PROFILES = JSON.parse(readFileSync(join(HERE, 'profiles.json'), 'utf8'));
export const PLATFORMS = Object.keys(PROFILES.platforms);
export const CATEGORIES = Object.keys(PROFILES.categories);

/** BlenderPipeline~/budgets.json category used to process each library category (null = not processed, e.g. clip libraries). */
export const PIPELINE_CATEGORY = {
  CHR: 'character', MON: 'character', NPC: 'character', PET: 'character',
  WPN: 'weapon', ARM: 'weapon', VEH: 'hero', BLD: 'environment', ENV: 'environment',
  PRP: 'prop', ITM: 'prop', UI: 'prop', FX: 'vfx', ANM: null,
};
export const isCharacter = (a) => PIPELINE_CATEGORY[a.category] === 'character';

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ---------------------------------------------------------------- ids

const ID_RE = /^BP-([A-Z]{2,3})-(\d{6})$/;

export function parseId(id) {
  const m = ID_RE.exec(id || '');
  return m ? { cat: m[1], n: Number(m[2]) } : null;
}

/** Next free id for a category: BP-CHR-000001, BP-CHR-000002 … Numbers are never reused, even after a rejection. */
export function nextId(registry, cat) {
  if (!PROFILES.categories[cat]) throw new Error(`unknown category '${cat}' (one of ${CATEGORIES.join(', ')})`);
  let max = registry.counters?.[cat] ?? 0;
  for (const a of registry.assets) {
    const p = parseId(a.id);
    if (p && p.cat === cat && p.n > max) max = p.n;
  }
  return `BP-${cat}-${String(max + 1).padStart(6, '0')}`;
}

// ---------------------------------------------------------------- licences (delegated to lib/license.mjs)

/** The licence gate's verdict for a registry record. Processed assets count as modified. */
export function licenseGate(a) {
  return gate({ license: a.license?.spdx, modified: !!a.stats?.lods, reviewedBy: a.license?.reviewedBy });
}

export function licenseInfo(spdx) {
  const id = normalizeLicense(spdx);
  const l = LICENSES[id];
  return { spdx: id, decision: l.decision, commercial: l.commercial, modify: l.modify, attribution: l.credit, why: l.why || '' };
}

/**
 * Where a newly added asset goes. Returns { stage, reasons[] }.
 * excluded / quarantine / no-modify (the pipeline modifies everything) → 'quarantine';
 * own or paid-generated work → 'generated'; everything else → 'licensed'.
 */
export function intakeVerdict(asset) {
  const lic = licenseInfo(asset.license?.spdx);
  const reasons = [];
  if (lic.spdx === 'Unknown') reasons.push(`licence '${asset.license?.spdx || ''}' is not in the policy — quarantined until verified`);
  else if (['excluded', 'no-modify'].includes(lic.decision)) reasons.push(`${lic.spdx}: ${lic.why}`);
  if (lic.decision === 'review') reasons.push(`${lic.spdx}: ${lic.why} — needs license.reviewedBy before approval`);
  if (!asset.license?.evidenceUrl && lic.spdx !== 'Unknown' && asset.source?.kind === 'download')
    reasons.push('record the page the licence was read on (license.evidenceUrl)');
  if (['excluded', 'quarantine', 'no-modify'].includes(lic.decision)) return { stage: 'quarantine', reasons };
  const own = ['generated-tripo', 'procedural', 'in-house'].includes(asset.source?.kind);
  return { stage: own ? 'generated' : 'licensed', reasons };
}

// ---------------------------------------------------------------- profiles

export function profileOf(id) {
  const p = PROFILES.characterProfiles[id];
  if (!p) throw new Error(`unknown profile '${id}' (one of ${Object.keys(PROFILES.characterProfiles).join(', ')})`);
  return p;
}

/** Which of the profile's required clips the asset has (clipAliases, case-insensitive substring). */
export function clipCoverage(profileId, clips = []) {
  const prof = profileOf(profileId);
  const names = clips.map((c) => String(c).toLowerCase());
  const have = [], missing = [];
  for (const clip of prof.requiredClips) {
    const syns = PROFILES.clipAliases[clip] || [clip.toLowerCase()];
    (syns.some((s) => names.some((n) => n.includes(s))) ? have : missing).push(clip);
  }
  return { have, missing };
}

/** Platforms whose triangle and texture budget the asset's LOD0 meets: ['pc','web'] etc. */
export function platformFit(profileId, stats = {}) {
  const prof = profileOf(profileId);
  if (stats.tris == null) return [];
  return PLATFORMS.filter((p) => stats.tris <= prof.triangles[p] && (stats.textureMax ?? 0) <= prof.texture[p]);
}

// ---------------------------------------------------------------- approval

/** Every reason the asset can not be approved yet (empty = a person may approve it). fileCheck(path, sha) → bool. */
export function approvalBlockers(asset, fileCheck = () => true) {
  const b = [];
  const g = licenseGate(asset);
  if (!g.canShip) b.push(`licence ${g.license}: ${g.decision}${g.reason ? ` (${g.reason})` : ''}`);
  if (g.needsCredit && !asset.license?.attributionText) b.push('attribution required but license.attributionText is empty');
  if (asset.stage === 'quarantine' || asset.stage === 'rejected') b.push(`stage is '${asset.stage}'`);
  if (!(asset.files || []).some((f) => f.role === 'processed' || f.role === 'in-place')) b.push('no processed file (run: cli.mjs process <id>)');
  for (const f of asset.files || []) if (!fileCheck(f.path, f.sha256)) b.push(`file missing or changed: ${f.path}`);
  const s = asset.stats || {};
  if (!asset.profile) b.push('no profile (mmorpg/fps/casual/idle/prop)');
  else {
    const prof = profileOf(asset.profile);
    if (s.tris == null) b.push('no triangle count (process the asset)');
    else if (!platformFit(asset.profile, s).length) b.push(`over every ${asset.profile} platform budget`);
    if (isCharacter(asset) && prof.rig === 'humanoid' && s.rig !== 'humanoid') b.push(`${asset.profile} characters need a Humanoid rig (have '${s.rig || 'none'}')`);
    if (isCharacter(asset) && prof.rig !== 'none') {
      const { missing } = clipCoverage(asset.profile, s.clips || []);
      if (missing.length) b.push(`${asset.profile} needs clips: ${missing.join(', ')}`);
    }
    const h = s.size?.[1];
    if (h != null && prof.heightM && asset.category !== 'FX' && (h < prof.heightM[0] || h > prof.heightM[1]))
      b.push(`height ${h} m outside ${asset.profile} range ${prof.heightM[0]}–${prof.heightM[1]} m (unit scale?)`);
  }
  if (!asset.previews?.length) b.push('no preview image');
  return b;
}

// ---------------------------------------------------------------- registry checks

/** Structural and policy errors in the whole registry (CI runs this through `cli.mjs check`). */
export function validateRegistry(reg, fileCheck = () => true) {
  const errs = [];
  if (reg.schema !== SCHEMA) errs.push(`schema must be ${SCHEMA}`);
  const seen = new Set();
  for (const a of reg.assets || []) {
    const where = a.id || '(no id)';
    if (!parseId(a.id)) errs.push(`${where}: bad id`);
    else if (parseId(a.id).cat !== a.category) errs.push(`${where}: id category != category ${a.category}`);
    if (seen.has(a.id)) errs.push(`${where}: duplicate id`);
    seen.add(a.id);
    if (!a.name) errs.push(`${where}: no name`);
    if (!STAGES.includes(a.stage)) errs.push(`${where}: bad stage '${a.stage}'`);
    if (!APPROVAL.includes(a.approval)) errs.push(`${where}: bad approval '${a.approval}'`);
    if (a.profile && !PROFILES.characterProfiles[a.profile]) errs.push(`${where}: unknown profile '${a.profile}'`);
    if (!a.source?.kind) errs.push(`${where}: source.kind missing`);
    if (a.source?.kind === 'download' && !a.source?.url) errs.push(`${where}: downloaded asset without source.url`);
    if (a.approval === 'approved') {
      const bl = approvalBlockers(a, fileCheck);
      if (bl.length) errs.push(`${where}: approved but ${bl.join('; ')}`);
      if (a.stage !== 'approved') errs.push(`${where}: approved asset must be in stage 'approved'`);
    }
    const d = licenseInfo(a.license?.spdx).decision;
    if (['excluded', 'quarantine'].includes(d) && a.stage !== 'quarantine' && a.stage !== 'rejected')
      errs.push(`${where}: ${d} licence must stay in quarantine`);
    for (const f of a.files || []) {
      if (!/^[0-9a-f]{64}$/.test(f.sha256 || '')) errs.push(`${where}: ${f.path} has no sha256`);
      else if (!fileCheck(f.path, f.sha256)) errs.push(`${where}: ${f.path} missing or hash differs`);
    }
  }
  return errs;
}

// ---------------------------------------------------------------- search

/** q: { text, category, stage, approval, game, profile, platform, license, rig } — all optional, AND-ed. */
export function search(reg, q = {}) {
  const t = (q.text || '').toLowerCase();
  return reg.assets.filter((a) => {
    if (t && !`${a.id} ${a.name} ${(a.tags || []).join(' ')} ${a.source?.author || ''}`.toLowerCase().includes(t)) return false;
    if (q.category && a.category !== q.category) return false;
    if (q.stage && a.stage !== q.stage) return false;
    if (q.approval && a.approval !== q.approval) return false;
    if (q.game && !(a.games || []).includes(q.game)) return false;
    if (q.profile && a.profile !== q.profile) return false;
    if (q.license && normalizeLicense(a.license?.spdx) !== normalizeLicense(q.license)) return false;
    if (q.rig && (a.stats?.rig || 'none') !== q.rig) return false;
    if (q.platform && !(a.platforms || []).includes(q.platform)) return false;
    return true;
  });
}

// ---------------------------------------------------------------- outputs

/** Public catalog for games, Unity and the browser: approved assets only unless all=true. */
export function catalog(reg, { all = false } = {}) {
  const pick = all ? reg.assets : reg.assets.filter((a) => a.approval === 'approved');
  return {
    schema: 'bitpark-3d-catalog/1',
    count: pick.length,
    assets: pick.map((a) => ({
      id: a.id, name: a.name, category: a.category, profile: a.profile || null, stage: a.stage, approval: a.approval,
      games: a.games || [], platforms: a.platforms || [], tags: a.tags || [],
      license: { spdx: normalizeLicense(a.license?.spdx), attribution: licenseInfo(a.license?.spdx).attribution, text: a.license?.attributionText || '' },
      author: a.source?.author || '', sourceUrl: a.source?.url || '',
      stats: a.stats || {}, files: (a.files || []).map(({ role, path, format, bytes, sha256 }) => ({ role, path, format, bytes, sha256 })),
      previews: a.previews || [], version: (a.versions || []).at(-1)?.v ?? 1,
      blockers: a.approval === 'approved' ? [] : approvalBlockers(a),
    })),
  };
}

/** Credits for every approved asset whose licence asks for attribution. */
export function credits(reg, game) {
  const rows = reg.assets.filter((a) => a.approval === 'approved' && licenseInfo(a.license?.spdx).attribution
    && (!game || (a.games || []).includes(game)));
  return rows.map((a) => `${a.name} (${a.id}) — ${a.license.attributionText} — ${normalizeLicense(a.license.spdx)} — ${a.source?.url || ''}`).join('\n');
}
