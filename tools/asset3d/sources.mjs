// Free model sources that can be searched (and for Poly Haven, downloaded) without a login.
// Poly Haven: CC0, public API (https://polyhaven.com/our-api) - needs a unique User-Agent and a "Poly Haven" credit in the product.
// Sketchfab: search is public (each result carries its licence); downloads need the end user's OAuth token, so a hit becomes
// a candidate that a person downloads (https://sketchfab.com/developers/download-api).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const UA = 'BITPARK-asset-pipeline/1.0 (+https://bitpark.airobotphysical.com)';

async function getJson(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

export async function searchPolyHaven(q = '', category) {
  const all = await getJson('https://api.polyhaven.com/assets?t=models');
  const ql = q.toLowerCase();
  return Object.entries(all)
    .filter(([id, a]) => (!ql || id.toLowerCase().includes(ql) || (a.name || '').toLowerCase().includes(ql) || (a.tags || []).some((t) => t.includes(ql))))
    .filter(([, a]) => !category || (a.categories || []).includes(category))
    .map(([id, a]) => ({
      site: 'Poly Haven', remoteId: id, name: a.name, license: 'CC0-1.0', author: Object.keys(a.authors || {}).join(', '),
      pageUrl: `https://polyhaven.com/a/${id}`, polycount: a.polycount ?? null, categories: a.categories, downloadable: true,
    }));
}

/** Downloads <id> as glTF (+ .bin + textures) or FBX at a resolution; checks every file's MD5 from the API. */
export async function downloadPolyHaven(id, dir, { res = '1k', format = 'gltf' } = {}) {
  const files = await getJson(`https://api.polyhaven.com/files/${encodeURIComponent(id)}`);
  const info = await getJson(`https://api.polyhaven.com/info/${encodeURIComponent(id)}`);
  const entry = files[format]?.[res]?.[format];
  if (!entry) throw new Error(`Poly Haven ${id}: no ${format} at ${res} (have ${Object.keys(files[format] || {}).join(', ')})`);
  fs.mkdirSync(dir, { recursive: true });
  const want = [[path.basename(new URL(entry.url).pathname), entry], ...Object.entries(entry.include || {})];
  for (const [rel, f] of want) {
    const r = await fetch(f.url, { headers: { 'User-Agent': UA } });
    if (!r.ok) throw new Error(`${f.url}: HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    const md5 = crypto.createHash('md5').update(buf).digest('hex');
    if (f.md5 && md5 !== f.md5) throw new Error(`${rel}: MD5 ${md5} != ${f.md5}`);
    const out = path.join(dir, rel);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, buf);
  }
  return {
    main: path.join(dir, want[0][0]),
    meta: {
      site: 'Poly Haven', remoteId: id, name: info.name, author: Object.keys(info.authors || {}).join(', '),
      pageUrl: `https://polyhaven.com/a/${id}`, downloadUrl: entry.url, license: 'CC0-1.0',
      licenseUrl: 'https://polyhaven.com/license', polycount: info.polycount ?? null, files: want.length,
    },
  };
}

const SKETCHFAB_LICENSE = {
  cc0: 'CC0-1.0', by: 'CC-BY-4.0', 'by-sa': 'CC-BY-SA-4.0', 'by-nd': 'CC-BY-ND-4.0', 'by-nc': 'CC-BY-NC-4.0',
  'by-nc-sa': 'CC-BY-NC-SA-4.0', 'by-nc-nd': 'CC-BY-NC-ND-4.0', st: 'Sketchfab-Standard', 'free-st': 'Sketchfab-Standard', ed: 'Sketchfab-Editorial',
};

/** Sketchfab public search; license = cc0 | by | ... (Sketchfab slugs). Results are candidates, not downloads. */
export async function searchSketchfab(q, { license = 'cc0', count = 24, animated, rigged } = {}) {
  const u = new URL('https://api.sketchfab.com/v3/search');
  u.searchParams.set('type', 'models');
  u.searchParams.set('downloadable', 'true');
  u.searchParams.set('q', q);
  u.searchParams.set('count', String(count));
  if (license) u.searchParams.set('license', license);
  if (animated) u.searchParams.set('animated', 'true');
  if (rigged) u.searchParams.set('rigged', 'true');
  const [d, lic] = await Promise.all([getJson(u), getJson('https://api.sketchfab.com/v3/licenses')]);
  const slugOf = Object.fromEntries((lic.results || []).map((l) => [l.uri.split('/').pop(), l.slug]));
  return (d.results || []).map((m) => ({
    site: 'Sketchfab', remoteId: m.uid, name: m.name, author: m.user?.displayName || m.user?.username,
    pageUrl: m.viewerUrl, license: SKETCHFAB_LICENSE[slugOf[m.license?.uid]] || `sketchfab:${m.license?.label}`,
    licenseLabel: m.license?.label, faces: m.faceCount, animations: m.animationCount, downloadable: false,
    note: 'download needs a Sketchfab login (OAuth); credit the author and Sketchfab',
  }));
}
