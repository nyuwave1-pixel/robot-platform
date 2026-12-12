// Tripo 3D official API client (server-side only). Docs: https://developers.tripo3d.ai (API v3).
//
// - The key comes only from the TRIPO_API_KEY environment variable of the machine that runs this tool
//   (a server, CI secret or the cloud environment's secret store). It is never written to disk, logged,
//   put in a URL, or shipped to Unity/web clients. Unity calls our tool/server, never Tripo directly.
// - API credits are prepaid on platform.tripo3d.ai and are separate from what a Studio subscription page
//   shows; this client never assumes Studio credits pay for API calls.
// - Licence: a model made with a paid API account is `Tripo-Paid`; made on a free plan it is `Tripo-Free`
//   (Tripo keeps the rights, so the library will refuse to approve it). The caller states the plan.
// - dryRun: true returns the exact request instead of sending it (no network, no credits).

export const BASE = 'https://openapi.tripo3d.ai/v3';

// Prices in USD from the pricing page (checked 2026-12). Failed tasks are not charged.
export const PRICES = {
  'text-to-model': { base: 0.10, textured: 0.20 },
  'image-to-model': { base: 0.20, textured: 0.30 },
  'rig-check': { base: 0 },
  rig: { base: 0.25 },
  'retarget-per-animation': { base: 0.10 },
  convert: { base: 0.05, advanced: 0.10 },
  segment: { base: 0.40 },
};

export const DEFAULT_MODEL = 'v3.1-20260211';
export const RIG_MODEL = 'v3.0-20260909';
export const BIPED_PRESETS = ['idle', 'walk', 'run', 'dive', 'climb', 'jump', 'slash', 'shoot', 'hurt', 'fall', 'turn'];
export const CONVERT_FORMATS = ['GLTF', 'FBX', 'USDZ', 'OBJ', 'STL', '3MF'];

// Profile clip → v3.0 biped preset. Clips with no preset (Skill, Death, Victory, Reload…) must come from another
// source (Mixamo on the PC, Quaternius UAL, hand animation) — listed in `unmapped`.
export const CLIP_TO_PRESET = { Idle: 'idle', Walk: 'walk', Run: 'run', Move: 'walk', Attack: 'slash', Fire: 'shoot', Hit: 'hurt', Jump: 'jump', Death: 'fall' };

export class TripoError extends Error {
  constructor(message, { status, code, suggestion, retryAfter } = {}) {
    super(message); this.status = status; this.code = code; this.suggestion = suggestion; this.retryAfter = retryAfter;
  }
}

/** Estimate cost of a full character job before spending anything. */
export function estimate({ source = 'text', textured = true, rig = false, animations = 0, convert = false } = {}) {
  const lines = [];
  const gen = PRICES[source === 'image' ? 'image-to-model' : 'text-to-model'];
  lines.push([`${source}-to-model${textured ? ' (textured)' : ''}`, textured ? gen.textured : gen.base]);
  if (rig) { lines.push(['rig-check', 0]); lines.push(['rig', PRICES.rig.base]); }
  if (animations) lines.push([`retarget × ${animations}`, animations * PRICES['retarget-per-animation'].base]);
  if (convert) lines.push(['convert', PRICES.convert.base]);
  const usd = Math.round(lines.reduce((s, [, v]) => s + v, 0) * 100) / 100;
  return { lines, usd, credits: Math.round(usd * 100) };
}

export function presetsFor(requiredClips) {
  const presets = [], unmapped = [];
  for (const c of requiredClips) {
    const p = CLIP_TO_PRESET[c];
    if (p && !presets.includes(`preset:${p}`)) presets.push(`preset:${p}`); else if (!p) unmapped.push(c);
  }
  return { presets, unmapped };
}

export function createClient({ apiKey = process.env.TRIPO_API_KEY, fetchImpl = globalThis.fetch, dryRun = false, sleep, log = () => {} } = {}) {
  const wait = sleep || (ms => new Promise(r => setTimeout(r, ms)));
  function headers(json = true) {
    if (!apiKey && !dryRun) throw new TripoError('TRIPO_API_KEY is not set on this machine (server env / secret store only)');
    const h = { Authorization: `Bearer ${apiKey || '<TRIPO_API_KEY>'}` };
    if (json) h['Content-Type'] = 'application/json';
    return h;
  }
  async function call(method, path, body, { json = true } = {}) {
    const url = BASE + path;
    if (dryRun) return { dryRun: true, method, url, body: json ? body : '[multipart]' };
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(url, { method, headers: headers(json), body: body == null ? undefined : json ? JSON.stringify(body) : body });
      let data = null;
      try { data = await res.json(); } catch { /* non-JSON error page */ }
      const code = data?.code;
      if (res.ok && (code === 0 || code == null)) return data?.data ?? data;
      const retryAfter = Number(res.headers?.get?.('retry-after')) || null;
      if ((res.status === 429 || code === 2000 || code === 1007) && attempt < 4) {
        const ms = (retryAfter || 2 ** attempt * 2) * 1000;
        log(`tripo busy (${res.status}/${code}), retry in ${ms / 1000}s`);
        await wait(ms);
        continue;
      }
      throw new TripoError(`tripo ${method} ${path}: ${data?.message || res.status}`, { status: res.status, code, suggestion: data?.suggestion, retryAfter });
    }
  }
  const task = (type, body) => call('POST', type, body);

  return {
    /** POST /files (multipart). Returns { file_token }. */
    async upload(bytes, filename, mime) {
      if (dryRun) return call('POST', '/files', null, { json: false });
      const fd = new FormData();
      fd.append('file', new Blob([bytes], { type: mime }), filename);
      return call('POST', '/files', fd, { json: false });
    },
    textToModel(prompt, opts = {}) {
      if (!prompt || prompt.length > 1024) throw new TripoError('prompt must be 1–1024 characters');
      return task('/generation/text-to-model', { prompt, model: DEFAULT_MODEL, texture: true, pbr: true, ...opts });
    },
    imageToModel(input, opts = {}) { return task('/generation/image-to-model', { input, model: DEFAULT_MODEL, texture: true, pbr: true, ...opts }); },
    rigCheck(input) { return task('/animations/rig-check', { input }); },
    rig(input, { rigType = 'biped', spec = 'tripo', outFormat = 'glb', model = RIG_MODEL } = {}) {
      return task('/animations/rig', { input, model, rig_type: rigType, spec, out_format: outFormat });
    },
    retarget(rigTaskId, animations, { outFormat = 'glb', inPlace = true } = {}) {
      if (!animations.length || animations.length > 5) throw new TripoError('retarget takes 1–5 animations per task');
      return task('/animations/retarget', { input: rigTaskId, animations, out_format: outFormat, export_with_geometry: true, animate_in_place: inPlace });
    },
    convert(input, format, opts = {}) {
      if (!CONVERT_FORMATS.includes(format)) throw new TripoError(`convert format must be one of ${CONVERT_FORMATS.join(', ')} (GLB is the default output of generation, not a convert format)`);
      return task('/models/convert', { input, format, ...opts });
    },
    getTask(id) { return call('GET', `/tasks/${encodeURIComponent(id)}`); },
    /** Poll until success/failed. Outputs (signed URLs) expire — download right after success. */
    async waitTask(id, { intervalMs = 3000, timeoutMs = 10 * 60 * 1000, onProgress } = {}) {
      if (dryRun) return { dryRun: true, id };
      const t0 = Date.now();
      for (;;) {
        const t = await getTaskInner(id);
        onProgress?.(t);
        if (t.status === 'success') return t;
        if (['failed', 'cancelled', 'banned', 'expired'].includes(t.status)) throw new TripoError(`task ${id} ${t.status}`, { code: t.status });
        if (Date.now() - t0 > timeoutMs) throw new TripoError(`task ${id} still ${t.status} after ${timeoutMs / 1000}s`);
        await wait(intervalMs);
      }
    },
    /** Download a task output URL to bytes (URLs are signed and short-lived; never store them). */
    async download(url) {
      if (dryRun) return new Uint8Array();
      const res = await fetchImpl(url);
      if (!res.ok) throw new TripoError(`download failed ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
  function getTaskInner(id) { return call('GET', `/tasks/${encodeURIComponent(id)}`); }
}

/** Library record fields for a Tripo output. plan: 'paid' | 'free' (from the account that ran it). */
export function provenance({ taskId, prompt, plan, model = DEFAULT_MODEL, cost }) {
  return {
    source: { kind: 'tripo', author: 'Tripo API (project account)', url: 'https://platform.tripo3d.ai', taskId, prompt, model, cost, retrievedAt: new Date().toISOString().slice(0, 10) },
    license: plan === 'paid' ? 'Tripo-Paid' : plan === 'free' ? 'Tripo-Free' : 'Unknown',
    stage: 'Generated',
  };
}
