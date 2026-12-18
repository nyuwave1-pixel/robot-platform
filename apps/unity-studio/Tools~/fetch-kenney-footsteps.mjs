// Downloads the CC0 footstep recordings (Kenney "Impact Sounds 1.0") the Unity footsteps use, checks each file's SHA-256,
// and writes them to Assets/Resources/Audio/Footsteps/ (loaded by Runtime/Audio/FootstepAudio via Core/Audio/Footsteps).
//   node "apps/unity-studio/Tools~/fetch-kenney-footsteps.mjs"
// Source: the pack as vendored (unchanged, with its License.txt) in OmniTender-Systems/game-audio-assets at a fixed commit;
// original: https://kenney.nl/assets/impact-sounds. Licence: CC0 1.0. Ledger: apps/unity-studio/ASSET_LICENSES.md,
// registry id "kenney-impact-sounds" in ASSET_SOURCE_REGISTRY.json. The carpet set is skipped (2 of its 5 files are duplicates).
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const COMMIT = '378269191f4219775f113d52dcf7ce7d5c810b5f';
const BASE = `https://raw.githubusercontent.com/OmniTender-Systems/game-audio-assets/${COMMIT}/vendor/kenney/impact-sounds`;
const LICENSE_SHA = 'b49aa9c56b04528b95913de13e506a0f7c5e807b9925db9bfef86af1f91120db';
export const FILES = [
  ['footstep_concrete_000.ogg', 'd7267e183067757c92c169de2a379abea592cfca6b39bb2e8feea15221ad79fe'],
  ['footstep_concrete_001.ogg', '507a75eb19b897087855a3be3cf11a12d7fa37d143ad535eeebe0b8031c7325d'],
  ['footstep_concrete_002.ogg', 'b21fa546d74941196b25da8a20b7010abd8c05c4fcf93545d1f344e66a664e13'],
  ['footstep_concrete_003.ogg', '8b513c2f0316324060b9174b8f28df6c2147418c506e6a53b77f18e149a5547b'],
  ['footstep_concrete_004.ogg', '24dd8db2413e5b81ad181e1205c12a1c7801da5f85715d471b92a4b2f632e45e'],
  ['footstep_grass_000.ogg', '9d49497777405d78d7cf7f2888e28277f3a23192300cfd1d79d54876b20f479f'],
  ['footstep_grass_001.ogg', 'fb28781bd22b2eefdc14077f1adf5c94d7fe9c3a130194633b55f3e0d39d9f04'],
  ['footstep_grass_002.ogg', '73a520139f5be716a403bfe9c80e0e94d1e61d8e9de04a354b336392164b53dc'],
  ['footstep_grass_003.ogg', '0546e1d8ab2def714425701a18bd34c5ee2794b12e858e5b595aabcf38a34137'],
  ['footstep_grass_004.ogg', '086fd4ab3546a507ea5f5c759a9a10e535c95ade13705c238bc0eeffd7d4e8ba'],
  ['footstep_snow_000.ogg', 'c05fa4a9dc9a7aabc04996466fb589537e49af76de9998d8f9e6270ec92dcef7'],
  ['footstep_snow_001.ogg', '980fb9a1c9227aed7995067b0357f373053337f2416316db8ea0438418542fb4'],
  ['footstep_snow_002.ogg', 'db52bafdc66304f3b999f2c29227826c65993916e630ac2ffbca17d07b263178'],
  ['footstep_snow_003.ogg', '68272e3f1cabcabd02d328fd344454d7c04cb58b5a86972fcdd858f845e3d007'],
  ['footstep_snow_004.ogg', '7fe9ce5f5732aaa0a50ef02bb1ac162c27f6bd85214e86aaea6e13e7a41dbc00'],
  ['footstep_wood_000.ogg', '5f1c252942a220d658121bd9417448cd19649ded9fff2ff15f6e50899373ce8e'],
  ['footstep_wood_001.ogg', 'e4f68e1c9fd55b4dc8ca89ed2bbab6f200171bc54bdc18aa96b80d8e7336f462'],
  ['footstep_wood_002.ogg', '9ff095b05cee5eec40b081defe3f0eef7232bb16d4865ce03b9f6dbab875cfdd'],
  ['footstep_wood_003.ogg', '2a68a083daa9eda08fed0ea5da5280dfbe0de226196c576be02f95259dd139d9'],
  ['footstep_wood_004.ogg', 'b33e0854e2b3f6b6492e25c25ef8f90447a332f7c6bb25dd02edced9581d3441'],
];

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'Assets', 'Resources', 'Audio', 'Footsteps');
mkdirSync(out, { recursive: true });
const sha = (b) => createHash('sha256').update(b).digest('hex');
async function get(path, want) {
  const res = await fetch(`${BASE}/${path}`);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha(buf) !== want) throw new Error(`${path}: SHA-256 mismatch (${sha(buf)} != ${want})`);
  return buf;
}
writeFileSync(join(out, 'License-Kenney.txt'), await get('License.txt', LICENSE_SHA));
let total = 0;
for (const [name, want] of FILES) {
  const buf = await get(`Audio/${name}`, want);
  writeFileSync(join(out, name), buf);
  total += buf.length;
}
console.log(`[footsteps] ${FILES.length} clips, ${(total / 1024) | 0} kB, all SHA-256 verified -> ${out}`);
