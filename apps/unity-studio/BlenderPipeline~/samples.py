"""
Procedural island props made in Blender by code (no outside assets, so no licence question): the pipeline's
sample set and the props the Unity island can place. Every builder is deterministic (fixed seeds).
Each returns the list of new objects; pipeline.process_asset does the rest.
"""
import math
import random

import bpy
import bmesh
from mathutils import Vector, noise


def _mat(name, rgb, rough=0.8, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (*rgb, 1.0)
        b.inputs["Roughness"].default_value = rough
        b.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*rgb, 1.0)
    return m


def _obj(name, bm, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = False
    return o


def _box(bm, size, center):
    r = bmesh.ops.create_cube(bm, size=1.0)
    for v in r["verts"]:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(center)


def crate():
    """0.9 m supply crate: plank body + frame edges."""
    bm = bmesh.new()
    s = 0.9
    _box(bm, (s - 0.04, s - 0.04, s - 0.04), (0, 0, s / 2))
    t = 0.07
    for x in (-1, 1):
        for y in (-1, 1):
            _box(bm, (t + 0.012, t + 0.012, s + 0.016), (x * (s - t) / 2, y * (s - t) / 2, s / 2))  # posts stand proud (no coplanar faces)
    for z in (t / 2, s - t / 2):
        for a in (-1, 1):
            _box(bm, (s, t, t), (0, a * (s - t) / 2, z))
            _box(bm, (t, s, t), (a * (s - t) / 2, 0, z))
    for a in (-1, 1):  # diagonal brace on two faces
        r = bmesh.ops.create_cube(bm, size=1.0)
        for v in r["verts"]:
            v.co = Vector((v.co.x * s * 1.2, v.co.y * 0.03, v.co.z * t))
        bmesh.ops.rotate(bm, verts=r["verts"], cent=(0, 0, 0), matrix=_rot_y(math.radians(45)))
        bmesh.ops.translate(bm, verts=r["verts"], vec=(0, a * (s / 2 + 0.005), s / 2))
    return [_obj("crate", bm, _mat("crate_wood", (0.42, 0.30, 0.17)))]


def _rot_y(a):
    from mathutils import Matrix
    return Matrix.Rotation(a, 3, "Y")


def barrel():
    """200 L steel drum: 0.58 m wide, 0.88 m tall, two rolling hoops."""
    bm = bmesh.new()
    r, h = 0.29, 0.88
    bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=r, radius2=r, depth=h,
                          matrix=_tr(0, 0, h / 2))
    for z in (0.3, 0.58):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=r + 0.012, radius2=r + 0.012, depth=0.03,
                              matrix=_tr(0, 0, z))
    return [_obj("barrel", bm, _mat("barrel_steel", (0.12, 0.28, 0.20), rough=0.55, metal=0.7))]


def _tr(x, y, z):
    from mathutils import Matrix
    return Matrix.Translation((x, y, z))


def rock(seed=7):
    """Weathered rock ~1.4 m: subdivided ico sphere pushed by fBm noise, flattened bottom."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=0.7)
    rnd = random.Random(seed)
    off = Vector((rnd.uniform(0, 100), rnd.uniform(0, 100), rnd.uniform(0, 100)))
    for v in bm.verts:
        n = v.co.normalized()
        d = noise.fractal(v.co * 1.6 + off, 0.5, 2.0, 4)
        v.co = n * (0.7 + 0.22 * d)
        v.co.x *= 1.25
        v.co.z *= 0.72
        if v.co.z < -0.25:
            v.co.z = -0.25 + (v.co.z + 0.25) * 0.15
    return [_obj("rock", bm, _mat("rock_basalt", (0.33, 0.32, 0.30), rough=0.95))]


def _append(bm, part):
    """Adds the geometry of a separate bmesh to bm (each part built and placed on its own)."""
    me = bpy.data.meshes.new("_part")
    part.to_mesh(me)
    part.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)


def sandbag_wall():
    """Fighting position: 3 staggered rows of rounded sandbags, 2.3 m long, 0.48 m high."""
    bm = bmesh.new()
    bag_l, bag_w, bag_h = 0.56, 0.32, 0.16
    for row in range(3):
        n = 4 if row % 2 == 0 else 3
        x0 = -(n - 1) * bag_l / 2
        for i in range(n):
            bag = bmesh.new()
            bmesh.ops.create_cube(bag, size=1.0)
            for v in bag.verts:
                v.co = Vector((v.co.x * bag_l * 0.96, v.co.y * bag_w, v.co.z * bag_h))
            bmesh.ops.bevel(bag, geom=list(bag.edges), offset=0.05, segments=2, affect="EDGES", profile=0.7)
            bmesh.ops.translate(bag, verts=bag.verts, vec=(x0 + i * bag_l, (row % 2) * 0.02, bag_h / 2 + row * bag_h))
            _append(bm, bag)
    return [_obj("sandbags", bm, _mat("sandbag_canvas", (0.55, 0.49, 0.34), rough=0.95))]


def jersey_barrier():
    """Concrete road barrier: classic profile extruded 3 m."""
    prof = [(-0.30, 0.0), (0.30, 0.0), (0.30, 0.08), (0.20, 0.33), (0.08, 0.81), (-0.08, 0.81), (-0.20, 0.33), (-0.30, 0.08)]
    bm = bmesh.new()
    L = 3.0
    a = [bm.verts.new((-L / 2, y, z)) for y, z in prof]
    b = [bm.verts.new((L / 2, y, z)) for y, z in prof]
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    n = len(prof)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return [_obj("barrier", bm, _mat("barrier_concrete", (0.62, 0.61, 0.58), rough=0.9))]


SAMPLES = {
    # name: (builder, category, height or None)
    "SupplyCrate": (crate, "prop", None),
    "SteelDrum": (barrel, "prop", None),
    "BasaltRock": (rock, "environment", 1.1),
    "SandbagWall": (sandbag_wall, "environment", None),
    "JerseyBarrier": (jersey_barrier, "environment", None),
}
