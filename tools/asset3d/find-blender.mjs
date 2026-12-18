// Where Blender is installed by default, so `process` works on a PC where BLENDER_EXE was never set.
// Lookup order (CLAUDE.md): --blender, BLENDER_EXE, the default install, a Python with bpy, `blender` on PATH.
import fs from 'node:fs';
import path from 'node:path';

const verOf = (name) => (/^Blender (\d+)\.(\d+)/.exec(name) || []).slice(1).map(Number);

/**
 * Candidate blender executables in the default install locations, best first:
 * the pinned version (tools/dev-env/versions.json) first, then newer before older.
 */
export function defaultBlenderPaths({ platform = process.platform, env = process.env, pinned = null, existsSync = fs.existsSync, readdirSync = fs.readdirSync } = {}) {
  const out = [];
  if (platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], 'C:\\Program Files'].filter(Boolean);
    for (const root of [...new Set(roots)]) {
      const base = path.win32.join(root, 'Blender Foundation');
      if (!existsSync(base)) continue;
      let dirs = [];
      try { dirs = readdirSync(base).filter((n) => verOf(n).length === 2); } catch { continue; }
      dirs.sort((a, b) => {
        const [am, an] = verOf(a), [bm, bn] = verOf(b);
        const ap = pinned && `${am}.${an}` === pinned, bp = pinned && `${bm}.${bn}` === pinned;
        if (ap !== bp) return ap ? -1 : 1;
        return bm - am || bn - an;
      });
      for (const d of dirs) out.push(path.win32.join(base, d, 'blender.exe'));
    }
  } else if (platform === 'darwin') {
    out.push('/Applications/Blender.app/Contents/MacOS/Blender');
  } // Linux installs put blender on PATH, which findBlender checks last
  return out.filter((p) => existsSync(p));
}

/** The Blender version pinned for every PC, or null. */
export function pinnedBlenderVersion(repoRoot) {
  try { return JSON.parse(fs.readFileSync(path.join(repoRoot, 'tools', 'dev-env', 'versions.json'), 'utf8')).blender || null; } catch { return null; }
}
