// BIT PARK 3D asset library — pure logic (no file system writes here; cli.mjs does I/O).
// Registry: assets3d/registry.json (schema bitpark-3d-library/1). Policy: licenses.json. Game types: profiles.json.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SCHEMA = 'bitpark-3d-library/1';
export const STAGES = ['original', 'licensed', 'generated', 'processed', 'approved', 'rejected', 'quarantine'];
export const APPROVAL = ['pending', 'approved', 'rejected'];

export const loadJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
export const POLICY = loadJson(join(HERE, 'licenses.json'));
export const PROFILES = loadJson(join(HERE, 'alt-profiles.json'));

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

// ---------------------------------------------------------------- ids

const ID_RE = /^BP-([A-Z]{2,3})-(\d{6})$/;

export function parseId(id) {
  const m = ID_RE.exec(id || '');
  return m ? { cat: m[1], n: Number(m[2]) } : null;
}

/** Next free id for a category: BP-CHR-000001, BP-CHR-000002 … Numbers are never reused, even after a rejection. */
export function nextId(registry, cat) {
  if (!PROFILES.categories[cat]) throw new Error(`unknown category '${cat}' (one of ${Object.keys(PROFILES.categories).join(', ')})`);
  let max = registry.counters?.[cat] ?? 0;
  for (const a of registry.assets) {
    const p = parseId(a.id);
    if (p && p.cat === cat && p.n > max) max = p.n;
  }
  return `BP-${cat}-${String(max + 1).padStart(6, '0')}`;
}

// ---------------------------------------------------------------- licences

/** What the policy says about a licence id. Unknown or empty → class 'unknown' (quarantine). */
export function licenseInfo(spdx) {
  const l = POLICY.licenses[spdx];
  return l ? { spdx, ...l } : { spdx: spdx || '', class: 'unknown', commercial: false, modify: false, attribution: false };
}

/**
 * Decides where a newly added asset may go. Returns { stage, reasons[] }.
 * - ship → 'licensed' (or 'generated' for our own Tripo/procedural output)
 * - share-alike / store → 'licensed' but approval needs a person's review flag
 * - no-derivatives / non-commercial / never / unknown → 'quarantine'
 */
export function intakeVerdict(asset) {
  const lic = licenseInfo(asset.license?.spdx);
  const reasons = [];
  if (lic.class === 'unknown') reasons.push(`licence '${asset.license?.spdx || ''}' is not in the policy — quarantined until verified`);
  if (lic.class === 'non-commercial') reasons.push(`${lic.spdx} forbids commercial use (BIT PARK games sell items)`);
  if (lic.class === 'no-derivatives') reasons.push(`${lic.spdx} forbids modification (the pipeline rescales, re-pivots and decimates)`);
  if (lic.class === 'never') reasons.push(`${lic.spdx} is never used${lic.evidence ? ` (${lic.evidence})` : ''}`);
  if (!asset.license?.evidenceUrl && lic.class !== 'unknown' && asset.source?.kind === 'download')
    reasons.push('record the page the licence was read on (license.evidenceUrl)');
  const blocked = ['unknown', 'non-commercial', 'no-derivatives', 'never'].includes(lic.class);
  if (blocked) return { stage: 'quarantine', reasons };
  const own = ['generated-tripo', 'procedural', 'in-house'].includes(asset.source?.kind);
  return { stage: own ? 'generated' : 'licensed', reasons };
}

// ---------------------------------------------------------------- profiles / budgets

/** Which of the profile's required clips the asset has (any synonym, case-insensitive substring). */
export function clipCoverage(profileId, clips = []) {
  const prof = PROFILES.profiles[profileId];
  if (!prof) throw new Error(`unknown profile '${profileId}'`);
  const names = clips.map((c) => String(c).toLowerCase());
  const have = [], missing = [];
  for (const syns of prof.clips) (syns.some((s) => names.some((n) => n.includes(s))) ? have : missing).push(syns[0]);
  return { have, missing };
}

/** Platforms whose budget the asset's LOD0 meets: ['pc','web'] etc. */
export function platformFit(profileId, stats = {}) {
  const prof = PROFILES.profiles[profileId];
  if (!prof) throw new Error(`unknown profile '${profileId}'`);
  const fit = [];
  for (const p of PROFILES.platforms) {
    const b = prof.budgets[p];
    if (stats.tris != null && stats.tris <= b.tris && (stats.textureMax ?? 0) <= b.texture) fit.push(p);
  }
  return fit;
}

// ---------------------------------------------------------------- approval

/**
 * Every reason the asset can not be approved yet (empty = may be approved).
 * fileCheck(path, sha) → true when the file exists with that hash (injected so tests need no disk).
 */
export function approvalBlockers(asset, fileCheck = () => true) {
  const b = [];
  const lic = licenseInfo(asset.license?.spdx);
  if (!['ship', 'share-alike', 'store', 'unity-only'].includes(lic.class)) b.push(`licence class '${lic.class}' can not be approved`);
  if (lic.class === 'share-alike' && !asset.license?.shareAlikeReviewed) b.push('share-alike terms not reviewed (license.shareAlikeReviewed)');
  if (lic.class === 'store' && !asset.license?.storeTermsReviewed) b.push('store licence terms not reviewed (license.storeTermsReviewed)');
  if (lic.attribution && !asset.license?.attributionText) b.push('attribution required but license.attributionText is empty');
  if (asset.stage === 'quarantine' || asset.stage === 'rejected') b.push(`stage is '${asset.stage}'`);
  const processed = (asset.files || []).filter((f) => f.role === 'processed');
  if (!processed.length) b.push('no processed file (run: cli.mjs process <id>)');
  for (const f of asset.files || []) if (!fileCheck(f.path, f.sha256)) b.push(`file missing or changed: ${f.path}`);
  const s = asset.stats || {};
  if (s.tris == null) b.push('no triangle count (process the asset)');
  if (asset.profile && s.tris != null && platformFit(asset.profile, s).length === 0) b.push(`over every ${asset.profile} platform budget`);
  if (asset.profile && PROFILES.profiles[asset.profile]?.rig === 'humanoid' && isCharacter(asset) && s.rig !== 'humanoid')
    b.push(`${asset.profile} characters need a Humanoid rig (have '${s.rig || 'none'}')`);
  if (asset.profile && isCharacter(asset) && s.rig && s.rig !== 'none') {
    const { missing } = clipCoverage(asset.profile, s.clips || []);
    if (missing.length) b.push(`${asset.profile} needs clips: ${missing.join(', ')}`);
  }
  const big = Math.max(...(s.size || [0]));
  if (big > MAX_SIZE_M && !['BLD', 'ENV', 'VEH'].includes(asset.category))
    b.push(`largest side ${big} m looks like a unit-scale error (limit ${MAX_SIZE_M} m for ${asset.category})`);
  if (!asset.previews?.length) b.push('no preview image');
  return b;
}

/** Props, characters and items bigger than this are almost always centimetres read as metres. */
export const MAX_SIZE_M = 20;

export const isCharacter =(a) => PROFILES.categories[a.category]?.pipeline === 'character';

// ---------------------------------------------------------------- registry checks

/** Structural and policy errors in the whole registry (CI runs this). */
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
    if (a.profile && !PROFILES.profiles[a.profile]) errs.push(`${where}: unknown profile '${a.profile}'`);
    if (!a.source?.kind) errs.push(`${where}: source.kind missing`);
    if (a.source?.kind === 'download' && !a.source?.url) errs.push(`${where}: downloaded asset without source.url`);
    const lic = licenseInfo(a.license?.spdx);
    if (a.approval === 'approved') {
      const bl = approvalBlockers(a, fileCheck);
      if (bl.length) errs.push(`${where}: approved but ${bl.join('; ')}`);
      if (a.stage !== 'approved') errs.push(`${where}: approved asset must be in stage 'approved'`);
    }
    if (['unknown', 'non-commercial', 'no-derivatives', 'never'].includes(lic.class) && a.stage !== 'quarantine' && a.stage !== 'rejected')
      errs.push(`${where}: ${lic.class} licence must stay in quarantine`);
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
    if (q.license && a.license?.spdx !== q.license) return false;
    if (q.rig && (a.stats?.rig || 'none') !== q.rig) return false;
    if (q.platform && !(a.platforms || []).includes(q.platform)) return false;
    return true;
  });
}

// ---------------------------------------------------------------- outputs

/** Public catalog for games, Unity and the browser: approved assets only unless all=true. No local notes. */
export function catalog(reg, { all = false } = {}) {
  const pick = all ? reg.assets : reg.assets.filter((a) => a.approval === 'approved');
  return {
    schema: 'bitpark-3d-catalog/1',
    count: pick.length,
    assets: pick.map((a) => ({
      id: a.id, name: a.name, category: a.category, profile: a.profile || null, stage: a.stage, approval: a.approval,
      games: a.games || [], platforms: a.platforms || [], tags: a.tags || [],
      license: { spdx: a.license?.spdx || '', attribution: licenseInfo(a.license?.spdx).attribution, text: a.license?.attributionText || '' },
      author: a.source?.author || '', sourceUrl: a.source?.url || '',
      stats: a.stats || {}, files: (a.files || []).map(({ role, path, format, bytes, sha256 }) => ({ role, path, format, bytes, sha256 })),
      previews: a.previews || [], version: (a.versions || []).at(-1)?.v ?? 1,
    })),
  };
}

/** Credits text for every approved asset whose licence asks for attribution (games show it or ship it as CREDITS). */
export function credits(reg, game) {
  const rows = reg.assets.filter((a) => a.approval === 'approved' && licenseInfo(a.license?.spdx).attribution
    && (!game || (a.games || []).includes(game)));
  return rows.map((a) => `${a.name} (${a.id}) — ${a.license.attributionText} — ${a.license.spdx} — ${a.source?.url || ''}`).join('\n');
}
