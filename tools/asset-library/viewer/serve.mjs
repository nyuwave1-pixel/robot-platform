#!/usr/bin/env node
// Local static server for the asset browser: node tools/asset-library/viewer/serve.mjs [port]
// Serves only the repo's tools/asset-library/viewer and assets3d folders, on 127.0.0.1.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const ALLOWED = ['tools/asset-library/viewer', 'assets3d', 'apps/unity-studio/BlenderPipeline~/previews', 'apps/special-soldier/src/assets', 'apps/game-lab/survival-world/assets']
  .map((p) => join(ROOT, p) + sep);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg' };
const port = Number(process.argv[2] || 8173);

createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') { res.writeHead(302, { Location: '/tools/asset-library/viewer/' }); return res.end(); }
  let p = normalize(join(ROOT, url));
  if (p.endsWith(sep) || (existsSync(p) && statSync(p).isDirectory())) p = join(p, 'index.html');
  if (!ALLOWED.some((a) => p.startsWith(a)) || !existsSync(p)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(p).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`BITPARK asset browser: http://127.0.0.1:${port}/`));
