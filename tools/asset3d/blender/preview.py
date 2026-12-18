"""
Thumbnail + measurements for a registered model (any of .glb .gltf .fbx .obj .blend), with Blender 5.3 / bpy.
Hides LOD1+ and UCX_ collision so only what the player sees is counted and drawn.
  python preview.py --source model.fbx --out preview.png [--size 256]
Prints one JSON line: {triangles, vertices, materials, bones, drawCalls, textures, maxTextureSize, animations,
sizeMeters (x, y-up, z)}.
"""
import argparse
import json
import os
import re
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "apps", "unity-studio", "BlenderPipeline~"))
import pipeline  # noqa: E402

HIDDEN = re.compile(r"(_LOD[1-9]\d*$)|(^UCX_)|(^UBX_)|(^USP_)", re.I)


def main(argv):
    p = argparse.ArgumentParser()
    p.add_argument("--source", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--size", type=int, default=256)
    a = p.parse_args(argv)
    pipeline.reset_scene()
    objs = pipeline.import_source(os.path.abspath(a.source))
    shown = []
    # the glTF importer adds a bone-display shape (an "Icosphere") for armatures: not part of the model
    bone_shapes = {pb.custom_shape for o in objs if o.type == "ARMATURE" for pb in o.pose.bones if pb.custom_shape}
    for o in objs:
        if o.type != "MESH" or o in bone_shapes:
            continue
        if HIDDEN.search(o.name):
            o.hide_render = True
        else:
            shown.append(o)
    dg = bpy.context.evaluated_depsgraph_get()
    tris = verts = 0
    for o in shown:
        me = o.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
        verts += len(me.vertices)
        o.evaluated_get(dg).to_mesh_clear()
    mats = {s.material.name for o in shown for s in o.material_slots if s.material}
    # draw calls like the glTF count: one per mesh and material it actually uses
    draws = 0
    for o in shown:
        draws += len({p.material_index for p in o.data.polygons})
    # textures the shown materials sample; a size is reported only when every image has pixels (an FBX whose
    # texture files are missing stays unmeasured instead of looking small)
    imgs = {}
    for o in shown:
        for sl in o.material_slots:
            if sl.material and sl.material.use_nodes:
                for n in sl.material.node_tree.nodes:
                    if n.type == "TEX_IMAGE" and n.image:
                        imgs[n.image.name] = n.image
    sizes = [max(i.size[0], i.size[1]) for i in imgs.values()]
    max_tex = max(sizes) if sizes and all(sizes) else None
    bones = sum(len(o.data.bones) for o in objs if o.type == "ARMATURE")
    pts = [o.matrix_world @ Vector(c) for o in shown for c in o.bound_box]
    size = None
    if pts:
        lo = Vector((min(q.x for q in pts), min(q.y for q in pts), min(q.z for q in pts)))
        hi = Vector((max(q.x for q in pts), max(q.y for q in pts), max(q.z for q in pts)))
        size = [round(hi.x - lo.x, 4), round(hi.z - lo.z, 4), round(hi.y - lo.y, 4)]
        pipeline.render_preview(shown, os.path.abspath(a.out), size=a.size)
    clips = sorted({act.name.split("|")[-1] for act in bpy.data.actions})
    print("BP3D_STATS " + json.dumps({"triangles": tris, "vertices": verts, "materials": len(mats), "bones": bones,
                                      "drawCalls": draws, "textures": len(imgs), "maxTextureSize": max_tex,
                                      "animations": clips, "sizeMeters": size, "preview": bool(pts)}))


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:])
