# Copies Blender pipeline exports into the Unity project, only for assets whose source hash changed.
#   python3 scripts/sync_unity.py [--dry-run] [--prune]
# Reads  BlenderPipeline~/exports/manifest.json  (written by pipeline.py)
# Writes Assets/Art/<Category>/<Name>/{<Name>.fbx, textures/*.png, <Name>.pipeline.json, <Name>_preview.png}
#        Assets/Art/pipeline-manifest.json   (what Unity has; the Editor's BlenderAssetPostprocessor reads both)
# GLB files are not copied: glTFast is installed, so a GLB next to the FBX would import the same model twice.
# Removed assets are only reported; --prune deletes their folders (never done by default).
# Plain Python (no bpy), so it runs anywhere.
import json
import os
import shutil
import sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
PIPE = os.path.dirname(HERE)
STUDIO = os.path.dirname(PIPE)
EXPORTS = os.path.join(PIPE, 'exports')
ART = os.path.join(STUDIO, 'Assets', 'Art')
UNITY_MANIFEST = os.path.join(ART, 'pipeline-manifest.json')
FOLDER = {'props': 'Props', 'characters': 'Characters', 'weapons': 'Weapons', 'environments': 'Environments'}


def load(p, default):
    return json.load(open(p)) if os.path.exists(p) else default


def main(argv):
    dry, prune = '--dry-run' in argv, '--prune' in argv
    src = load(os.path.join(EXPORTS, 'manifest.json'), None)
    if not src:
        print('no exports/manifest.json — run scripts/pipeline.py build first'); return 2
    report = load(os.path.join(EXPORTS, 'report.json'), {'errors': 0})
    if report.get('errors'):
        print(f"exports/report.json has {report['errors']} errors — fix them before syncing"); return 1
    have = load(UNITY_MANIFEST, {'assets': []})
    prev = {a['name']: a['sha256'] for a in have.get('assets', [])}
    out_assets, changed, same = [], [], []
    for a in src['assets']:
        name, cat = a['name'], a['category']
        dst = os.path.join(ART, FOLDER[cat], name)
        rel_dst = os.path.relpath(dst, STUDIO).replace('\\', '/')
        entry = dict(a, unityFolder=rel_dst)
        out_assets.append(entry)
        if prev.get(name, '').lower() == a['sha256'].lower() and os.path.exists(os.path.join(dst, name + '.fbx')):
            same.append(name); continue
        changed.append(name)
        if dry:
            continue
        srcdir = os.path.join(EXPORTS, cat, name)
        os.makedirs(os.path.join(dst, 'textures'), exist_ok=True)
        meta = json.load(open(os.path.join(srcdir, name + '.pipeline.json')))
        files = [meta['fbx'], name + '.pipeline.json'] + list(meta['textures'].values()) + ([meta['preview']] if meta.get('preview') else [])
        for f in files:
            shutil.copy2(os.path.join(srcdir, f), os.path.join(dst, f))
    removed = sorted(set(prev) - {a['name'] for a in src['assets']})
    for name in removed:
        old = next(a for a in have['assets'] if a['name'] == name)
        if prune and not dry:
            shutil.rmtree(os.path.join(STUDIO, old['unityFolder']), ignore_errors=True)
            for ext in ('.meta',):
                p = os.path.join(STUDIO, old['unityFolder']) + ext
                if os.path.exists(p): os.remove(p)
        elif not prune:
            out_assets.append(old)   # keep listing it until pruned
    if not dry:
        os.makedirs(ART, exist_ok=True)
        with open(UNITY_MANIFEST, 'w') as f:
            json.dump({'pipelineVersion': src['pipelineVersion'], 'blender': src['blender'],
                       'syncedAt': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
                       'assets': sorted(out_assets, key=lambda x: x['name'])}, f, indent=2)
    print(f"sync: {len(changed)} copied {changed}, {len(same)} unchanged, {len(removed)} removed in Blender {removed}"
          + (' (pruned)' if prune and removed else '') + (' [dry run]' if dry else ''))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
