# Round-trip check: re-imports every exported FBX/GLB into an empty scene and compares with the sidecar
# (objects, LOD triangle counts, collider, bones, animation clips, size in metres). Exit 1 on any mismatch.
#   python3 scripts/verify_exports.py      (or: blender -b -P scripts/verify_exports.py)
import json, os, sys
import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXP = os.path.join(ROOT, 'exports')


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def check(meta, d):
    bad = []
    for kind in ('fbx', 'glb'):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        path = os.path.join(d, meta[kind])
        if kind == 'fbx':
            bpy.ops.import_scene.fbx(filepath=path)
        else:
            bpy.ops.import_scene.gltf(filepath=path)
        objs = {o.name.split('.')[0]: o for o in bpy.context.scene.objects}
        lods = sorted([o for n, o in objs.items() if o.type == 'MESH' and '_LOD' in n], key=lambda o: o.name)
        if meta['rig']:
            meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
            arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
            if not arms: bad.append(f'{kind}: no armature')
            elif len(arms[0].data.bones) != meta['rig']['bones']: bad.append(f"{kind}: {len(arms[0].data.bones)} bones, sidecar {meta['rig']['bones']}")
            want = sorted(c['name'] for c in meta['clips'])
            got = sorted({a.name.split('|')[-1] for a in bpy.data.actions})
            missing = [c for c in want if not any(c in g for g in got)]
            if missing: bad.append(f'{kind}: clips missing {missing} (got {got})')
            if not any(m.find_armature() for m in meshes): bad.append(f'{kind}: mesh not skinned to the armature')
            h = max((v.co.z for m in meshes for v in m.data.vertices), default=0) * max(meshes[0].matrix_world.to_scale()) if meshes else 0
        else:
            got = [tris(o) for o in lods]
            if got != meta['lodTriangles']: bad.append(f"{kind}: LOD tris {got}, sidecar {meta['lodTriangles']}")
            if meta['collider'] and meta['collider'] not in objs: bad.append(f'{kind}: collider {meta["collider"]} missing')
        # size sanity: the asset's largest dimension must be 5 cm .. 5 m after import (catches 100x unit errors).
        # Only meshes under the asset root count (the glTF importer adds an unparented bone-display Icosphere).
        roots = [o for o in bpy.context.scene.objects if o.parent is None and o.name.split('.')[0] == meta['name']]
        mine = [c for r in roots for c in [r] + list(r.children_recursive) if c.type == 'MESH' and not c.name.startswith(meta['name'] + '_Collider')]
        pts = [o.matrix_world @ v.co for o in mine for v in o.data.vertices]
        dims = [max(p[i] for p in pts) - min(p[i] for p in pts) for i in range(3)] if pts else [0, 0, 0]
        size = max(dims)
        if not 0.05 < size < 5: bad.append(f'{kind}: imported size {size:.3f} m')
        if not roots: bad.append(f"{kind}: no root object named {meta['name']}")
        print(f"  {meta['name']} {kind}: size {dims[0]:.2f} x {dims[1]:.2f} x {dims[2]:.2f} m (Blender axes), {len(mine)} meshes" + (f", actions {len(bpy.data.actions)}" if meta['rig'] else ''))
    return bad


fails = 0
for cat in sorted(os.listdir(EXP)):
    cd = os.path.join(EXP, cat)
    if not os.path.isdir(cd): continue
    for name in sorted(os.listdir(cd)):
        side = os.path.join(cd, name, name + '.pipeline.json')
        if not os.path.exists(side): continue
        meta = json.load(open(side))
        bad = check(meta, os.path.join(cd, name))
        for b in bad: print(f'  FAIL {name}: {b}')
        fails += len(bad)
print('verify:', 'OK' if not fails else f'{fails} problems')
sys.exit(1 if fails else 0)
