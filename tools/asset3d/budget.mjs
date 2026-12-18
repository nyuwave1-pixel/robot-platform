// Budget check from the stored measurements (stats), with the same rules as blender/process.py budgets_for():
// character categories take the profile's per-platform triangles/texture/maxBones, other categories take
// apps/unity-studio/BlenderPipeline~/budgets.json (+ the profile's budgetsByCategory), and a character without an
// armature falls back to profiles.staticFallback. Over budget is a warning, never a blocker: process.py turns only
// "LOD0 more than twice the budget" into a problem, and approval stays a person's decision.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
let cache = null;

export function loadBudgetSources() {
  if (!cache) {
    cache = {
      profiles: JSON.parse(fs.readFileSync(path.join(HERE, 'profiles.json'), 'utf8')),
      budgets: JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'unity-studio', 'BlenderPipeline~', 'budgets.json'), 'utf8')),
    };
  }
  return cache;
}

export function categoryProfile(a) {
  if (['CHR', 'MON', 'NPC', 'PET', 'MNT'].includes(a.category)) return 'casual';
  if (a.category === 'WPN') return 'fps';
  return 'prop';
}

/** Which profile an asset is held to, and why: its own (set by `process --profile`), else the profile of its games
 *  (profiles.gameProfiles, used only when every listed game that has one agrees), else its category default. Static
 *  categories stay on prop: a game's character profile says nothing about its props. */
export function profileFor(a, src = loadBudgetSources()) {
  if (a.profile) return { name: a.profile, source: 'asset' };
  const fallback = categoryProfile(a);
  if (fallback === 'prop') return { name: fallback, source: 'category' };
  const gp = src.profiles.gameProfiles || {};
  const named = [...new Set((a.games || []).map((g) => gp[g]).filter(Boolean))];
  if (named.length === 1) return { name: named[0], source: 'game' };
  return { name: fallback, source: named.length > 1 ? 'category (games disagree)' : 'category' };
}

export const defaultProfile = (a) => profileFor(a).name;

/** The limits an asset is held to on one platform (mirrors budgets_for + the category pick in process.py run()). */
export function budgetFor(a, platform, src = loadBudgetSources()) {
  const { profiles, budgets } = src;
  const profileName = profileFor(a, src).name;
  const prof = profiles.characterProfiles[profileName];
  if (!prof) throw new Error(`unknown profile ${profileName}`);
  if (!profiles.platforms[platform]) throw new Error(`unknown platform ${platform}`);
  const cats = JSON.parse(JSON.stringify(budgets.categories));
  if (profileName !== 'prop') {
    const ch = cats.character;
    if (prof.triangles?.[platform] != null) ch.maxTrisLod0 = prof.triangles[platform];
    if (prof.texture?.[platform] != null) ch.maxTexture = prof.texture[platform];
    if (prof.lods != null) ch.lods = prof.lods;
  }
  for (const [c, over] of Object.entries(prof.budgetsByCategory || {})) cats[c] = { ...(cats[c] || cats.prop), ...over };
  let cat = profiles.categoryMap[a.category] || 'prop';
  const rigged = !!a.rig?.type && a.rig.type !== 'none';
  if (cat === 'character' && !rigged) cat = profiles.staticFallback.character;
  const rules = cats[cat];
  const plat = profiles.platforms[platform];
  return {
    platform, profile: profileName, category: cat,
    maxTris: rules.maxTrisLod0, maxTexture: rules.maxTexture,
    maxBones: rigged ? (prof.maxBones ?? budgets.rig.maxBones) : null,
    maxDrawCalls: plat.maxDrawCalls ?? null, maxGlbMB: plat.maxGlbMB ?? null,
  };
}

/** Compare the stored stats against the budget of every platform the asset is for. Unmeasured values are reported
 *  as such, never as within budget. */
export function checkBudget(a, src = loadBudgetSources()) {
  const s = a.stats || {};
  const platforms = a.platforms?.length ? a.platforms : [src.profiles.defaultPlatform || 'pc'];
  const glbBytes = a.files?.glb?.bytes ?? null;
  return platforms.map((p) => {
    const b = budgetFor(a, p, src);
    const over = [], unmeasured = [];
    const cmp = (label, value, max, fmt = (v) => v) => {
      if (max == null) return;
      if (value == null || value < 0) unmeasured.push(label);
      else if (value > max) over.push(`${label} ${fmt(value)} > ${fmt(max)}`);
    };
    cmp('triangles', s.triangles, b.maxTris);
    if (s.textures !== 0) cmp('texture', s.maxTextureSize, b.maxTexture);   // no textures: nothing to hold to a size
    if (b.maxBones != null) cmp('bones', s.bones, b.maxBones);
    cmp('draw calls', s.drawCalls, b.maxDrawCalls);
    if (p === 'web' && b.maxGlbMB != null && glbBytes != null) cmp('GLB MB', glbBytes / 1048576, b.maxGlbMB, (v) => v.toFixed(1));
    const ratio = s.triangles > 0 && b.maxTris ? +(s.triangles / b.maxTris).toFixed(2) : null;
    return { ...b, tris: s.triangles ?? null, ratio, over, unmeasured, status: over.length ? 'over' : unmeasured.length ? 'unmeasured' : 'ok' };
  });
}

/** One word for the whole asset: over beats unmeasured beats ok. */
export function budgetStatus(results) {
  if (results.some((r) => r.status === 'over')) return 'over';
  if (results.some((r) => r.status === 'unmeasured')) return 'unmeasured';
  return 'ok';
}
