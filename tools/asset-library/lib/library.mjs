// BITPARK common 3D asset library: IDs, records, search, checks and the approval state machine.
// Data lives in library/assets.json (schema bitpark-asset-library/1). This module is pure except for
// loadLibrary/saveLibrary/verifyFiles, so tests can drive it with in-memory objects.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gate } from './license.mjs';
import { sha256 } from './glb.mjs';

export const HERE = dirname(dirname(fileURLToPath(import.meta.url)));
export const REPO = resolve(HERE, '..', '..');
export const LIBRARY_PATH = resolve(HERE, 'library', 'assets.json');
export const PROFILES = JSON.parse(readFileSync(resolve(HERE, 'profiles.json'), 'utf8'));

export const CATEGORIES = Object.keys(PROFILES.categories);
// Stages mirror AssetSource/{Original,Licensed,Generated,Processed,Approved,Rejected} plus Quarantine.
export const STAGES = ['Original', 'Licensed', 'Generated', 'Processed', 'Approved', 'Rejected', 'Quarantine'];
// approval: draft → review → approved | rejected ; approved/rejected → review (new version or re-check)
const MOVES = { draft: ['review', 'rejected'], review: ['approved', 'rejected', 'draft'], approved: ['review'], rejected: ['review'] };

export function emptyLibrary() { return { schema: 'bitpark-asset-library/1', assets: [] }; }

export function loadLibrary(path = LIBRARY_PATH) {
  if (!existsSync(path)) return emptyLibrary();
  const lib = JSON.parse(readFileSync(path, 'utf8'));
  if (lib.schema !== 'bitpark-asset-library/1') throw new Error(`unknown library schema ${lib.schema}`);
  return lib;
}

export function saveLibrary(lib, path = LIBRARY_PATH) {
  lib.assets.sort((a, b) => a.id.localeCompare(b.id));
  writeFileSync(path, JSON.stringify(lib, null, 2) + '\n');
}

/** Next free id for a category: BP-CHR-000001, BP-MON-000002 … (never reuses a number, even of a rejected asset). */
export function nextId(lib, category) {
  if (!CATEGORIES.includes(category)) throw new Error(`unknown category ${category} (use ${CATEGORIES.join(', ')})`);
  const prefix = `BP-${category}-`;
  let max = 0;
  for (const a of lib.assets) if (a.id.startsWith(prefix)) max = Math.max(max, Number(a.id.slice(prefix.length)) || 0);
  return prefix + String(max + 1).padStart(6, '0');
}

export const ID_RE = /^BP-([A-Z]{2,3})-(\d{6})$/;

/** Shape problems with one record (missing fields, bad enums). Returns a list of strings; empty = valid. */
export function validateRecord(a) {
  const p = [];
  const m = ID_RE.exec(a.id || '');
  if (!m) p.push(`bad id ${a.id}`);
  else if (m[1] !== a.category) p.push(`id prefix ${m[1]} does not match category ${a.category}`);
  if (!CATEGORIES.includes(a.category)) p.push(`unknown category ${a.category}`);
  if (!a.name) p.push('no name');
  if (!STAGES.includes(a.stage)) p.push(`unknown stage ${a.stage}`);
  if (!MOVES[a.approval]) p.push(`unknown approval ${a.approval}`);
  if (!a.source || !a.source.kind) p.push('no source.kind');
  if (!a.license) p.push('no license (use "Unknown" — it quarantines the asset)');
  if (!Array.isArray(a.files) || !a.files.length) p.push('no files');
  for (const f of a.files || []) if (!f.path || !f.sha256 || !f.format) p.push(`file entry needs path, format and sha256: ${JSON.stringify(f)}`);
  if (a.profile && !PROFILES.characterProfiles[a.profile]) p.push(`unknown profile ${a.profile}`);
  if (a.approval === 'approved' && a.stage !== 'Approved') p.push('approved asset must be in stage Approved');
  return p;
}

/** Find the real clip for each required clip name, using clipAliases (case-insensitive substring). */
export function matchClips(required, clipNames) {
  const lower = clipNames.map(n => [n, n.toLowerCase()]);
  const out = {};
  for (const need of required) {
    const keys = (PROFILES.clipAliases[need] || [need.toLowerCase()]).map(s => s.toLowerCase());
    const hit = lower.find(([, l]) => keys.some(k => l.includes(k)));
    out[need] = hit ? hit[0] : null;
  }
  return out;
}

/**
 * Budget and profile check for one platform. Returns { errors, warnings, clips }.
 *   errors block approval; warnings are shown in the report.
 */
export function checkBudget(a, platform = 'web') {
  const errors = [], warnings = [];
  const prof = PROFILES.characterProfiles[a.profile || 'prop'];
  const s = a.stats || {};
  if (s.triangles == null) warnings.push('no measured stats (run `cli scan`)');
  else {
    const budget = prof.triangles[platform];
    const lod0 = s.triangles;
    if (lod0 > budget * 1.5) errors.push(`${lod0} triangles > 1.5× ${platform} budget ${budget} for ${a.profile || 'prop'} (needs LODs or decimation)`);
    else if (lod0 > budget) warnings.push(`${lod0} triangles > ${platform} budget ${budget} (LOD1 must fit)`);
  }
  if (s.maxTexture > prof.texture[platform]) warnings.push(`texture ${s.maxTexture}px > ${platform} limit ${prof.texture[platform]}px (Blender/Unity will downsize)`);
  if (platform === 'web' && a.files?.some(f => f.format === 'glb' && f.bytes > PROFILES.platforms.web.maxGlbMB * 1048576)) {
    warnings.push(`GLB over ${PROFILES.platforms.web.maxGlbMB} MB for web`);
  }
  if (s.size && prof.heightM && ['CHR', 'NPC', 'MON', 'PET'].includes(a.category)) {
    const h = s.size[1];
    if (h < prof.heightM[0] || h > prof.heightM[1]) warnings.push(`height ${h.toFixed(2)} m outside ${prof.heightM.join('–')} m for ${a.profile}`);
  }
  if (prof.rig === 'humanoid' && s.rig !== 'humanoid') errors.push(`${a.profile} profile needs a humanoid rig, asset has ${s.rig || 'none'}`);
  const clipNames = (s.animations || []).map(c => (typeof c === 'string' ? c : c.name));
  const clips = matchClips(prof.requiredClips, clipNames);
  const missing = Object.entries(clips).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length && prof.rig !== 'none') {
    (a.animationSource ? warnings : errors).push(`missing clips ${missing.join(', ')}` + (a.animationSource ? ` (to come from ${a.animationSource})` : ''));
  }
  return { errors, warnings, clips };
}

/** Recompute each file's hash and compare with the record. Returns problems (missing file, changed hash). */
export function verifyFiles(a, root = REPO) {
  const p = [];
  for (const f of a.files || []) {
    const abs = resolve(root, f.path);
    if (!existsSync(abs)) { p.push(`missing file ${f.path}`); continue; }
    const buf = readFileSync(abs);
    if (sha256(buf) !== f.sha256) p.push(`hash changed: ${f.path} (re-scan, then review again)`);
    if (f.bytes != null && statSync(abs).size !== f.bytes) p.push(`size changed: ${f.path}`);
  }
  return p;
}

/** Full report used by `check`, `approve` and the Unity/admin views. */
export function report(a, { platform = 'web', root = REPO, files = true } = {}) {
  const shape = validateRecord(a);
  const lic = gate(a);
  const budget = checkBudget(a, platform);
  const fileProblems = files ? verifyFiles(a, root) : [];
  const blockers = [...shape, ...fileProblems, ...budget.errors];
  if (!lic.canShip) blockers.unshift(`licence ${lic.license}: ${lic.decision}${lic.reason ? ' — ' + lic.reason : ''}`);
  if (lic.needsCredit && !a.credit) blockers.push('licence needs a credit line (set credit)');
  return { id: a.id, license: lic, blockers, warnings: budget.warnings, clips: budget.clips, approvable: blockers.length === 0 };
}

function find(lib, id) {
  const a = lib.assets.find(x => x.id === id);
  if (!a) throw new Error(`no asset ${id}`);
  return a;
}

function move(a, to, by, note) {
  if (!MOVES[a.approval]?.includes(to)) throw new Error(`${a.id}: cannot go from ${a.approval} to ${to}`);
  a.history = a.history || [];
  a.history.push({ at: new Date().toISOString(), from: a.approval, to, by: by || 'unknown', note: note || '' });
  a.approval = to;
}

export function submitForReview(lib, id, by) { const a = find(lib, id); move(a, 'review', by); return a; }

/**
 * Approve: only a reviewed asset whose licence gate passes, files match their hashes and every platform it targets
 * is within the hard limits. A person's name is required — nothing approves itself.
 */
export function approve(lib, id, { by, platforms, root = REPO } = {}) {
  if (!by) throw new Error('approve needs --by <person>');
  const a = find(lib, id);
  if (a.approval !== 'review') throw new Error(`${id} is ${a.approval}; submit it for review first`);
  const targets = platforms || a.platforms || ['web'];
  const problems = [];
  for (const p of targets) for (const b of report(a, { platform: p, root }).blockers) problems.push(`[${p}] ${b}`);
  if (problems.length) {
    const err = new Error(`${id} cannot be approved:\n  ${[...new Set(problems)].join('\n  ')}`);
    err.problems = problems;
    throw err;
  }
  move(a, 'approved', by);
  a.stage = 'Approved';
  a.approvedAt = new Date().toISOString();
  return a;
}

export function reject(lib, id, { by, reason } = {}) {
  if (!reason) throw new Error('reject needs a reason');
  const a = find(lib, id);
  move(a, 'rejected', by, reason);
  a.stage = 'Rejected';
  return a;
}

/** Search/filter. q matches id, name, tags, author; other keys filter exactly. */
export function search(lib, { q, category, game, stage, approval, license, rig, shippable } = {}) {
  const needle = q ? q.toLowerCase() : null;
  return lib.assets.filter(a => {
    if (needle) {
      const hay = [a.id, a.name, a.source?.author, ...(a.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    if (category && a.category !== category) return false;
    if (game && !(a.games || []).includes(game)) return false;
    if (stage && a.stage !== stage) return false;
    if (approval && a.approval !== approval) return false;
    if (license && gate(a).license !== license) return false;
    if (rig && (a.stats?.rig || 'none') !== rig) return false;
    if (shippable != null && gate(a).canShip !== shippable) return false;
    return true;
  });
}

/** What a game may load: approved assets tagged for it (a live game reads only this list). */
export function approvedFor(lib, game) {
  return lib.assets.filter(a => a.approval === 'approved' && (a.games || []).includes(game) && gate(a).canShip);
}
