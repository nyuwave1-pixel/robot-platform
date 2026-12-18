// BIT PARK 3D asset licence policy. One place decides whether a model may ship in a commercial BIT PARK game.
// Full rules and reasons: docs/3d/ASSET_LICENSE_POLICY.md. Every asset in asset-library/registry.json goes through decide().
//
// Decisions:
//   allow      - ship, credit optional (we still credit the author)
//   attribute  - ship only with the credit line in asset-library/CREDITS.md and the game's credits screen
//   review     - a person must approve (share-alike, store licences); never approved automatically
//   exclude    - never in a commercial game (NC), or never when we modify it (ND) - the pipeline always modifies
//   quarantine - licence unknown or not read from the asset's own page; the file stays in AssetSource/Original

export const LICENSES = {
  // Public domain and equivalents
  'CC0-1.0': { family: 'cc0', commercial: true, modify: true, attribution: false },
  'Unlicense': { family: 'pd', commercial: true, modify: true, attribution: false },
  'PD': { family: 'pd', commercial: true, modify: true, attribution: false },
  // Creative Commons with conditions
  'CC-BY-3.0': { family: 'by', commercial: true, modify: true, attribution: true },
  'CC-BY-4.0': { family: 'by', commercial: true, modify: true, attribution: true },
  'CC-BY-SA-3.0': { family: 'by-sa', commercial: true, modify: true, attribution: true, shareAlike: true },
  'CC-BY-SA-4.0': { family: 'by-sa', commercial: true, modify: true, attribution: true, shareAlike: true },
  'CC-BY-NC-3.0': { family: 'by-nc', commercial: false, modify: true, attribution: true },
  'CC-BY-NC-4.0': { family: 'by-nc', commercial: false, modify: true, attribution: true },
  'CC-BY-NC-SA-4.0': { family: 'by-nc', commercial: false, modify: true, attribution: true, shareAlike: true },
  'CC-BY-ND-4.0': { family: 'by-nd', commercial: true, modify: false, attribution: true },
  'CC-BY-NC-ND-4.0': { family: 'by-nc', commercial: false, modify: false, attribution: true },
  'OGA-BY-3.0': { family: 'by', commercial: true, modify: true, attribution: true },
  'OGA-BY-4.0': { family: 'by', commercial: true, modify: true, attribution: true },
  // Quaternius "QAL": commercial use, no credit, no reselling the raw asset (https://quaternius.com/faq.html)
  'Quaternius-QAL': { family: 'permissive', commercial: true, modify: true, attribution: false },
  // GPL art is meant for GPL projects; BIT PARK games are not GPL
  'GPL-2.0': { family: 'copyleft', commercial: false, modify: true, attribution: true },
  'GPL-3.0': { family: 'copyleft', commercial: false, modify: true, attribution: true },
  // Code licences (for code-made assets and tools)
  'MIT': { family: 'permissive', commercial: true, modify: true, attribution: true },
  'Apache-2.0': { family: 'permissive', commercial: true, modify: true, attribution: true },
  'BSD-3-Clause': { family: 'permissive', commercial: true, modify: true, attribution: true },
  'Zlib': { family: 'permissive', commercial: true, modify: true, attribution: false },
  // Made by us (procedural Blender, hand-made in this repo)
  'BITPARK-Original': { family: 'own', commercial: true, modify: true, attribution: false },
  // Store / platform licences: per-asset terms, a person reads them before use
  'Sketchfab-Standard': { family: 'store', commercial: true, modify: true, attribution: false, review: 'Sketchfab Store Standard licence: no redistribution of the raw file; the repo may not hold it' },
  'Fab-Standard': { family: 'store', commercial: true, modify: true, attribution: false, review: 'Fab Standard licence: no redistribution of the raw file' },
  'Sketchfab-Editorial': { family: 'store', commercial: false, modify: false, attribution: true },
  'Higgsfield-Generated': { family: 'store', commercial: null, modify: true, attribution: false, review: 'Higgsfield output (image_to_3d): read the Higgsfield terms for the plan used and record them before approval' },
  '3DJ-Generated': { family: 'store', commercial: null, modify: true, attribution: false, review: '3dj.app output: read the 3DJ terms for the account used and record them before approval' },
  'Tripo-Generated': { family: 'generated', commercial: null, modify: true, attribution: false, review: 'Tripo output: Developer Terms 5.2 - paid users own their outputs, Tripo keeps the rights to free users\' outputs; record the plan' },
};

const UNKNOWN = new Set(['', 'UNKNOWN', 'NOASSERTION', 'NONE', 'unknown', null, undefined]);

/**
 * @param {object} lic  the asset's licence record: { id, verifiedFrom, plan? }
 * @param {object} use  { commercial = true, modify = true }
 * @returns {{decision: 'allow'|'attribute'|'review'|'exclude'|'quarantine', reasons: string[]}}
 */
export function decide(lic, use = {}) {
  const commercial = use.commercial !== false;
  const modify = use.modify !== false;
  const reasons = [];
  const id = lic?.id;
  if (UNKNOWN.has(id)) return { decision: 'quarantine', reasons: ['licence unknown'] };
  const info = LICENSES[id];
  if (!info) return { decision: 'quarantine', reasons: [`licence "${id}" is not in the policy table`] };
  if (!lic.verifiedFrom) return { decision: 'quarantine', reasons: ['licence not read from the asset\'s own page (verifiedFrom empty)'] };

  if (commercial && info.commercial === false) return { decision: 'exclude', reasons: [info.family === 'copyleft' ? 'GPL art needs a GPL game; BIT PARK games are not GPL' : 'NonCommercial licence: BIT PARK games are commercial'] };
  if (modify && info.modify === false) return { decision: 'exclude', reasons: ['NoDerivatives licence: the pipeline changes scale, pivot, LODs and materials'] };
  if (info.family === 'generated') {
    if (lic.plan === 'paid') return { decision: 'allow', reasons: ['generated on a paid Tripo plan (Developer Terms 5.2.2)'] };
    if (lic.plan === 'free' && commercial) return { decision: 'exclude', reasons: ['generated on a free Tripo plan: Tripo keeps the rights (Developer Terms 5.2.1)'] };
    return { decision: 'review', reasons: [info.review, 'plan not recorded'] };
  }
  if (info.review) return { decision: 'review', reasons: [info.review] };
  if (info.shareAlike) return { decision: 'review', reasons: ['ShareAlike: the changed model must keep the same licence; a person approves where it may be shared'] };
  if (info.attribution) return { decision: 'attribute', reasons: ['credit required'] };
  return { decision: 'allow', reasons };
}

/** May an asset with this licence and status be loaded by a live game? */
export function shippable(asset) {
  const d = decide(asset.license);
  if (asset.status !== 'approved') return false;
  if (d.decision === 'allow' || d.decision === 'attribute') return true;
  // review licences ship only after a named person approved them with a note
  return d.decision === 'review' && !!asset.approval?.by && !!asset.approval?.licenseNote;
}
