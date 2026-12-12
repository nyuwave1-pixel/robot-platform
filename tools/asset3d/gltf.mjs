// Read a .glb / .gltf without dependencies and measure what the pipeline budgets care about:
// triangles, vertices, draw calls (primitives), materials, textures and their pixel sizes, skins and bones,
// animation clips, morph targets, world bounding box (metres, glTF is Y-up) and byte sizes.
import fs from 'node:fs';
import path from 'node:path';

const GLB_MAGIC = 0x46546c67; // 'glTF'
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGltf(file) {
  const buf = fs.readFileSync(file);
  let json, bin = null;
  if (buf.readUInt32LE(0) === GLB_MAGIC) {
    const version = buf.readUInt32LE(4);
    if (version !== 2) throw new Error(`${file}: glTF ${version} is not supported (need 2)`);
    let off = 12;
    while (off < buf.length) {
      const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
      const chunk = buf.subarray(off + 8, off + 8 + len);
      if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
      else if (type === 0x004e4942) bin = chunk;
      off += 8 + len;
    }
  } else {
    json = JSON.parse(buf.toString('utf8'));
  }
  if (!json?.asset) throw new Error(`${file}: not a glTF file`);
  const dir = path.dirname(file);
  const buffers = (json.buffers || []).map((b, i) => {
    if (b.uri === undefined) return i === 0 ? bin : null;
    if (b.uri.startsWith('data:')) return Buffer.from(b.uri.split(',')[1], 'base64');
    const p = path.join(dir, decodeURIComponent(b.uri));
    return fs.existsSync(p) ? fs.readFileSync(p) : null;
  });
  return { json, buffers, bytes: buf.length, dir };
}

function imageSize(bytes) {
  if (!bytes || bytes.length < 24) return null;
  if (bytes.readUInt32BE(0) === 0x89504e47) return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20), mime: 'image/png' };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let o = 2;
    while (o + 9 < bytes.length) {
      if (bytes[o] !== 0xff) { o++; continue; }
      const m = bytes[o + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
        return { w: bytes.readUInt16BE(o + 7), h: bytes.readUInt16BE(o + 5), mime: 'image/jpeg' };
      o += 2 + bytes.readUInt16BE(o + 2);
    }
  }
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    const kind = bytes.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return { w: bytes.readUInt16LE(26) & 0x3fff, h: bytes.readUInt16LE(28) & 0x3fff, mime: 'image/webp' };
    if (kind === 'VP8L') { const b = bytes.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1, mime: 'image/webp' }; }
    if (kind === 'VP8X') return { w: 1 + bytes.readUIntLE(24, 3), h: 1 + bytes.readUIntLE(27, 3), mime: 'image/webp' };
    return { w: null, h: null, mime: 'image/webp' };
  }
  return null;
}

function imageBytes(g, img) {
  if (img.bufferView !== undefined) {
    const bv = g.json.bufferViews[img.bufferView];
    const b = g.buffers[bv.buffer];
    return b ? b.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength) : null;
  }
  if (img.uri?.startsWith('data:')) return Buffer.from(img.uri.split(',')[1], 'base64');
  if (img.uri) {
    const p = path.join(g.dir, decodeURIComponent(img.uri));
    return fs.existsSync(p) ? fs.readFileSync(p) : null;
  }
  return null;
}

// column-major 4x4
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function nodeMatrix(n) {
  if (n.matrix) return n.matrix.slice();
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale || [1, 1, 1];
  const [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}
const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// normalized integer accessors store min/max in raw integer units (KHR_mesh_quantization)
const NORM = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
function dequant(a, v) {
  if (!a.normalized || !NORM[a.componentType]) return v;
  return v.map((x) => Math.max(x / NORM[a.componentType], a.componentType === 5120 || a.componentType === 5122 ? -1 : 0));
}
// one MAT4 of a float accessor, or null when it cannot be read here (no buffer, meshopt-compressed, sparse)
function readMat4(g, idx, k) {
  const a = g.json.accessors[idx];
  if (!a || a.sparse || a.componentType !== 5126 || a.bufferView === undefined) return null;
  const bv = g.json.bufferViews[a.bufferView];
  if (bv.extensions?.EXT_meshopt_compression) return null;
  const b = g.buffers[bv.buffer];
  if (!b) return null;
  const stride = bv.byteStride || 64;
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0) + k * stride;
  if (off + 64 > b.length) return null;
  return Array.from({ length: 16 }, (_, i) => b.readFloatLE(off + i * 4));
}

function accessorTimes(g, idx) {
  const a = g.json.accessors[idx];
  return a?.max ? a.max[0] : 0;
}

export function inspect(file) {
  const g = readGltf(file);
  const j = g.json;
  let triangles = 0, vertices = 0, primitives = 0, morphTargets = 0;
  const meshTris = (j.meshes || []).map((m) => {
    let t = 0;
    for (const p of m.primitives) {
      const mode = p.mode ?? 4;
      const pos = j.accessors[p.attributes.POSITION];
      const n = p.indices !== undefined ? j.accessors[p.indices].count : pos.count;
      if (mode === 4) t += n / 3; else if (mode === 5 || mode === 6) t += Math.max(0, n - 2);
      morphTargets += (p.targets || []).length;
    }
    return t;
  });
  const meshVerts = (j.meshes || []).map((m) => m.primitives.reduce((s, p) => s + j.accessors[p.attributes.POSITION].count, 0));

  // walk the default scene for world-space counts (instances count once per use) and the bounding box
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const sceneIdx = j.scene ?? 0;
  const roots = j.scenes?.[sceneIdx]?.nodes ?? (j.nodes || []).map((_, i) => i);
  const seen = new Set();
  const world = new Map();
  const meshNodes = [];
  const walk = (ni, parent) => {
    if (seen.has(ni + ':' + parent.join())) return;
    const n = j.nodes[ni];
    const m = mul(parent, nodeMatrix(n));
    if (!world.has(ni)) world.set(ni, m);
    if (n.mesh !== undefined) {
      const mesh = j.meshes[n.mesh];
      triangles += meshTris[n.mesh];
      vertices += meshVerts[n.mesh];
      primitives += mesh.primitives.length;
      meshNodes.push({ n, m });
    }
    for (const c of n.children || []) walk(c, m);
  };
  for (const r of roots) walk(r, I);

  // bounds: a skinned mesh ignores its node's transform and is placed by joint x inverse bind matrix
  // (gltfpack bakes the quantization scale in there); joint 0 is used, which is exact in the bind pose
  let boundsUnknown = false;
  for (const { n, m: nodeM } of meshNodes) {
    let m = nodeM;
    if (n.skin !== undefined) {
      const skin = j.skins[n.skin];
      const jw = world.get(skin.joints[0]);
      const ibm = skin.inverseBindMatrices === undefined ? I : readMat4(g, skin.inverseBindMatrices, 0);
      if (!jw || !ibm) { boundsUnknown = true; continue; }
      m = mul(jw, ibm);
    }
    for (const p of j.meshes[n.mesh].primitives) {
      const a = j.accessors[p.attributes.POSITION];
      if (!a.min || !a.max) continue;
      const lo = dequant(a, a.min), hi = dequant(a, a.max);
      for (let c = 0; c < 8; c++) {
        const v = [c & 1 ? hi[0] : lo[0], c & 2 ? hi[1] : lo[1], c & 4 ? hi[2] : lo[2]];
        for (let r = 0; r < 3; r++) {
          const w = m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r];
          if (w < min[r]) min[r] = w;
          if (w > max[r]) max[r] = w;
        }
      }
    }
  }

  const images = (j.images || []).map((img, i) => {
    const bytes = imageBytes(g, img);
    const s = imageSize(bytes);
    return { index: i, name: img.name || img.uri || `image${i}`, mime: img.mimeType || s?.mime || null, width: s?.w ?? null, height: s?.h ?? null, bytes: bytes?.length ?? null };
  });
  const skins = (j.skins || []).map((s) => ({ name: s.name || null, joints: s.joints.length }));
  const jointNames = [...new Set((j.skins || []).flatMap((s) => s.joints.map((ji) => j.nodes[ji].name || `node${ji}`)))];
  const animations = (j.animations || []).map((a, i) => ({
    name: a.name || `clip${i}`,
    channels: a.channels.length,
    seconds: +Math.max(0, ...a.samplers.map((s) => accessorTimes(g, s.input))).toFixed(3),
  }));
  const size = boundsUnknown || min[0] === Infinity ? null : [0, 1, 2].map((k) => +(max[k] - min[k]).toFixed(4));
  return {
    format: g.bytes && fs.readFileSync(file).readUInt32LE(0) === GLB_MAGIC ? 'glb' : 'gltf',
    generator: j.asset.generator || null,
    bytes: g.bytes,
    nodes: (j.nodes || []).length,
    meshes: (j.meshes || []).length,
    primitives,
    triangles: Math.round(triangles),
    vertices,
    materials: (j.materials || []).length,
    textures: (j.textures || []).length,
    images,
    maxTextureSize: images.reduce((m, i) => Math.max(m, i.width || 0, i.height || 0), 0) || null,
    textureBytes: images.reduce((s, i) => s + (i.bytes || 0), 0),
    skins,
    bones: jointNames.length,
    jointNames,
    animations,
    morphTargets,
    extensionsUsed: j.extensionsUsed || [],
    extensionsRequired: j.extensionsRequired || [],
    boundsNote: boundsUnknown ? 'skinned mesh with a compressed or missing inverse bind matrix: size not measured' : null,
    bbox: size ? { min: min.map((v) => +v.toFixed(4)), max: max.map((v) => +v.toFixed(4)), size } : null,
  };
}
