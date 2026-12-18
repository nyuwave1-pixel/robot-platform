#!/usr/bin/env node
// Local server for the library page: node tools/asset3d/serve.mjs [port]  ->  http://127.0.0.1:5320/asset-library/
// Serves this repo, plus /_repo/bitpark-portal/... from the sibling checkout (TEAM UP models, store trophies).
// Listens on 127.0.0.1 only; read-only; no directory listing.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './registry.mjs';

const SIBLINGS = ['bitpark-portal'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.fbx': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8' };

export function resolveUrl(urlPath) {
  const p = decodeURIComponent(urlPath.split('?')[0]);
  let base = ROOT, rel = p;
  const m = p.match(/^\/_repo\/([^/]+)\/(.*)$/);
  if (m) {
    if (!SIBLINGS.includes(m[1])) return null;
    base = path.resolve(ROOT, '..', m[1]);
    rel = '/' + m[2];
  }
  const abs = path.resolve(base, '.' + rel);
  if (!abs.startsWith(base + path.sep) && abs !== base) return null;
  if (abs.split(path.sep).some((s) => s === '.git' || s === 'node_modules' || s.startsWith('.env'))) return null;
  return abs;
}

export function start(port = 5320) {
  const server = http.createServer((req, res) => {
    let abs = resolveUrl(req.url);
    if (abs && fs.existsSync(abs) && fs.statSync(abs).isDirectory()) abs = path.join(abs, 'index.html');
    if (!abs || !fs.existsSync(abs)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(abs).pipe(res);
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const port = +(process.argv[2] || 5320);
  start(port).then(() => console.log(`BIT PARK 3D asset library: http://127.0.0.1:${port}/asset-library/`));
}
