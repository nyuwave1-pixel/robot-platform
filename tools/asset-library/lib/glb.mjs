// Reads a binary glTF (.glb) file and measures what an asset record needs: triangles, meshes, materials,
// textures (with pixel size read from the embedded PNG/JPEG/WebP header), skins (bone count), animations
// (name + seconds), scene bounds in metres and the extensions used. No dependencies; never executes content.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/** Parses the container. Throws Error with a readable message on anything that is not a valid GLB 2.0. */
export function parseGlb(buf) {
  if (buf.length < 20) throw new Error('file too small for a GLB');
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB (missing glTF magic)');
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error(`GLB version ${version} (only 2 is supported)`);
  const length = buf.readUInt32LE(8);
  if (length > buf.length) throw new Error(`GLB header says ${length} bytes, file has ${buf.length}`);
  let off = 12, json = null, bin = null;
  while (off + 8 <= length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(body.toString('utf8'));
    else if (type === BIN_CHUNK && !bin) bin = body;
    off += 8 + len;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  return { json, bin };
}

/** Width/height from an image file's own header (PNG, JPEG, WebP); null when unknown. */
export function imageSize(b) {
  if (!b || b.length < 24) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), type: 'png' };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
        return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5), type: 'jpeg' };
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), type: 'webp' };
    if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, type: 'webp' };
    if (kind === 'VP8L') {
      const v = b.readUInt32LE(21);
      return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1, type: 'webp' };
    }
  }
  return null;
}

// ---- small matrix helpers (column-major 4x4, like glTF)
const I = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function local(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function primTriangles(json, p) {
  const mode = p.mode ?? 4;
  const acc = p.indices !== undefined ? json.accessors[p.indices] : json.accessors[p.attributes?.POSITION];
  const n = acc ? acc.count : 0;
  if (mode === 4) return Math.floor(n / 3);
  if (mode === 5 || mode === 6) return Math.max(0, n - 2);
  return 0; // points / lines
}

/** Everything the asset library stores about a GLB. */
export function inspectGlb(buf) {
  const { json, bin } = parseGlb(buf);
  const meshes = json.meshes || [], nodes = json.nodes || [];
  const meshTris = meshes.map((m) => (m.primitives || []).reduce((s, p) => s + primTriangles(json, p), 0));

  // walk the default scene: triangles as drawn (instances count) and world-space bounds
  let drawnTris = 0, instances = 0;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const scene = json.scenes?.[json.scene ?? 0];
  const roots = scene ? scene.nodes || [] : nodes.map((_, i) => i);
  const seen = new Set();
  const walk = (i, parent) => {
    if (seen.has(i) || !nodes[i]) return;
    seen.add(i);
    const n = nodes[i], world = mul(parent, local(n));
    if (n.mesh !== undefined && meshes[n.mesh]) {
      drawnTris += meshTris[n.mesh];
      instances++;
      for (const p of meshes[n.mesh].primitives || []) {
        const a = json.accessors?.[p.attributes?.POSITION];
        if (!a?.min || !a?.max) continue;
        for (let c = 0; c < 8; c++) {
          const v = apply(world, [c & 1 ? a.max[0] : a.min[0], c & 2 ? a.max[1] : a.min[1], c & 4 ? a.max[2] : a.min[2]]);
          for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); }
        }
      }
    }
    for (const c of n.children || []) walk(c, world);
  };
  for (const r of roots) walk(r, I());

  const images = (json.images || []).map((img, i) => {
    let size = null, bytes = 0;
    if (img.bufferView !== undefined && bin) {
      const bv = json.bufferViews[img.bufferView];
      const data = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
      size = imageSize(data); bytes = bv.byteLength;
    }
    return { index: i, name: img.name || '', mime: img.mimeType || (img.uri ? 'external' : ''), w: size?.w ?? null, h: size?.h ?? null, bytes };
  });

  const skins = (json.skins || []).map((s) => ({ name: s.name || '', joints: (s.joints || []).length }));
  const animations = (json.animations || []).map((a) => {
    let seconds = 0;
    for (const s of a.samplers || []) {
      const acc = json.accessors?.[s.input];
      if (acc?.max) seconds = Math.max(seconds, acc.max[0]);
    }
    return { name: a.name || '', seconds: Math.round(seconds * 1000) / 1000, channels: (a.channels || []).length };
  });
  const jointNames = new Set();
  for (const s of json.skins || []) for (const j of s.joints || []) jointNames.add(nodes[j]?.name || '');

  const valid = lo[0] !== Infinity;
  return {
    generator: json.asset?.generator || '',
    meshes: meshes.length,
    meshInstances: instances,
    triangles: drawnTris,
    uniqueTriangles: meshTris.reduce((a, b) => a + b, 0),
    materials: (json.materials || []).length,
    materialNames: (json.materials || []).map((m) => m.name || ''),
    textures: images,
    maxTexture: images.reduce((m, t) => Math.max(m, t.w || 0, t.h || 0), 0),
    textureBytes: images.reduce((s, t) => s + t.bytes, 0),
    skins,
    bones: skins.reduce((m, s) => Math.max(m, s.joints), 0),
    jointNames: [...jointNames],
    animations,
    size: valid ? [0, 1, 2].map((k) => Math.round((hi[k] - lo[k]) * 1000) / 1000) : [0, 0, 0],
    min: valid ? lo.map((v) => Math.round(v * 1000) / 1000) : null,
    extensionsUsed: json.extensionsUsed || [],
    extensionsRequired: json.extensionsRequired || [],
  };
}

export function inspectGlbFile(path) {
  const buf = readFileSync(path);
  return { bytes: buf.length, sha256: sha256(buf), ...inspectGlb(buf) };
}
