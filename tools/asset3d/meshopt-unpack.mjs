// Write an uncompressed copy of a GLB that uses EXT_meshopt_compression (gltfpack output), so tools that
// cannot read meshopt (the pip `bpy` build has no meshopt library) can open it. Data is decoded by the
// meshoptimizer reference decoder that ships with three.js (MIT); it is taken from a project that already
// depends on three (apps/special-soldier, run `npm ci` there) - nothing is downloaded here.
//   node tools/asset3d/meshopt-unpack.mjs in.glb out.glb      exit 0 written, 3 no meshopt in the file, 2 no decoder
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DECODER = ['apps/special-soldier', 'apps/unity-studio', '.']
  .map((d) => path.join(ROOT, d, 'node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'))
  .find((p) => fs.existsSync(p));

export function readGlb(buf) {
  if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a GLB');
  let o = 12, json = null, bin = null;
  while (o < buf.length) {
    const len = buf.readUInt32LE(o), type = buf.readUInt32LE(o + 4);
    const chunk = buf.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    o += 8 + len;
  }
  return { json, bin };
}

export function writeGlb(json, bin) {
  const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
  const j = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20), d = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + d.length, 8);
  const ch = (len, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
  return Buffer.concat([head, ch(j.length, 0x4e4f534a), j, ch(d.length, 0x004e4942), d]);
}

export async function unpack(buf) {
  const { json, bin } = readGlb(buf);
  const used = (json.extensionsUsed || []).includes('EXT_meshopt_compression');
  if (!used) return null;
  if (!DECODER) throw Object.assign(new Error('no meshopt decoder: run `npm ci` in apps/special-soldier'), { code: 2 });
  const { MeshoptDecoder } = await import(pathToFileURL(DECODER).href);
  await MeshoptDecoder.ready;
  if ((json.buffers || []).some((b, i) => b.uri !== undefined && !(i === 0 && bin))) throw new Error('external .bin buffers are not supported');
  const parts = [];
  let size = 0;
  for (const bv of json.bufferViews || []) {
    const mx = bv.extensions?.EXT_meshopt_compression;
    let data;
    if (mx) {
      const src = bin.subarray(mx.byteOffset || 0, (mx.byteOffset || 0) + mx.byteLength);
      data = new Uint8Array(mx.count * mx.byteStride);
      MeshoptDecoder.decodeGltfBuffer(data, mx.count, mx.byteStride, src, mx.mode, mx.filter);
      delete bv.extensions.EXT_meshopt_compression;
      if (!Object.keys(bv.extensions).length) delete bv.extensions;
    } else {
      data = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
    }
    const align = (4 - (size % 4)) % 4;
    if (align) { parts.push(Buffer.alloc(align)); size += align; }
    bv.buffer = 0;
    bv.byteOffset = size;
    bv.byteLength = data.length;
    parts.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    size += data.length;
  }
  json.buffers = [{ byteLength: size }];
  const drop = (l) => (l || []).filter((e) => e !== 'EXT_meshopt_compression');
  json.extensionsUsed = drop(json.extensionsUsed);
  if (json.extensionsRequired) json.extensionsRequired = drop(json.extensionsRequired);
  if (!json.extensionsRequired?.length) delete json.extensionsRequired;
  return writeGlb(json, Buffer.concat(parts));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , inp, out] = process.argv;
  try {
    const r = await unpack(fs.readFileSync(inp));
    if (!r) process.exit(3);
    fs.writeFileSync(out, r);
  } catch (e) {
    console.error(e.message);
    process.exit(e.code === 2 ? 2 : 1);
  }
}
