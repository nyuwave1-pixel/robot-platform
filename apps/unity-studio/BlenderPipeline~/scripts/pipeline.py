# Blender -> Unity asset pipeline (Blender 5.3, headless). One entry point for every step:
#
#   python3 scripts/pipeline.py build   [--only SM_Crate,...] [--no-preview]   # with `pip install bpy==5.3.0`
#   blender -b --factory-startup -P scripts/pipeline.py -- build [...]          # with a Blender install
#   python3 scripts/pipeline.py process --blend my_asset.blend --name SM_Thing --category props   # artist-made .blend
#
# For each asset spec (templates/assets.json) or artist .blend it: builds / opens the model, cleans it (names, applied
# transforms, merged doubles, removed loose and degenerate geometry), unwraps UVs, makes a PBR material and bakes
# BaseColor / Normal / Mask textures, makes LODs and a convex collider, rigs and keys animation clips (characters), checks
# normals / tangents / bones / textures, exports FBX (Unity axes and scale) + GLB, renders a preview PNG and writes a
# metadata sidecar and exports/manifest.json. Every problem goes into exports/report.json and the exit code.
# Unity side: scripts/sync_unity.py copies only changed assets (content hash) into Assets/Art/, and
# Assets/Editor/Pipeline/BlenderAssetPostprocessor.cs wires LODGroup, colliders, materials, clips and prefabs on import.
import hashlib
import json
import math
import os
import random
import struct
import sys
import time
import traceback

import bpy
import bmesh
from mathutils import Vector, Matrix, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                       # BlenderPipeline~
EXPORTS = os.path.join(ROOT, 'exports')
PIPELINE_VERSION = 1
PREFIX = {'props': 'SM_', 'characters': 'SK_', 'weapons': 'WP_', 'environments': 'ENV_'}
MAX_TEX = 1024


class Report:
    def __init__(self):
        self.items = []

    def add(self, asset, level, check, msg):
        self.items.append({'asset': asset, 'level': level, 'check': check, 'message': msg})
        print(f'  [{level}] {asset}: {check}: {msg}')

    @property
    def errors(self):
        return [i for i in self.items if i['level'] == 'error']


# ---------------------------------------------------------------- scene helpers
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.unit_settings.system = 'METRIC'
    s.unit_settings.scale_length = 1.0
    s.render.fps = 30
    return s


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_from_bmesh(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


def select_only(*objs):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def apply_transforms(obj):
    select_only(obj)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def shade_smooth_by_angle(obj, angle_deg=40):
    """Smooth faces whose neighbours meet under the angle, sharp edges above it (no modifiers, exported as-is)."""
    me = obj.data
    bm = bmesh.new(); bm.from_mesh(me)
    for f in bm.faces:
        f.smooth = True
    lim = math.radians(angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
            e.smooth = False
    bm.to_mesh(me); bm.free()


# ---------------------------------------------------------------- procedural models (test assets)
def build_crate(spec):
    s = spec.get('size', 0.8)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=s)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=s * 0.04, segments=2, affect='EDGES', profile=0.5)
    # plank grooves: inset every face twice for frame + panel
    faces = bm.faces[:]
    big = [f for f in faces if f.calc_area() > (s * 0.5) ** 2]
    bmesh.ops.inset_individual(bm, faces=big, thickness=s * 0.09, depth=0)   # the inset keeps `big` as the inner faces
    # the panel inside the frame is recessed; a second inset gives the panel a bevelled lip
    bmesh.ops.inset_individual(bm, faces=big, thickness=s * 0.015, depth=-s * 0.035)
    return mesh_from_bmesh(spec['name'], bm)


def build_barrel(spec):
    r, h, n = spec.get('radius', 0.3), spec.get('height', 0.9), 24
    bm = bmesh.new()
    rings = 9
    verts = []
    for i in range(rings):
        z = h * i / (rings - 1)
        bulge = 1 + 0.08 * math.sin(math.pi * i / (rings - 1))
        rib = 1.03 if i in (1, rings - 2) else 1.0
        ring = [bm.verts.new((r * bulge * rib * math.cos(2 * math.pi * k / n), r * bulge * rib * math.sin(2 * math.pi * k / n), z)) for k in range(n)]
        verts.append(ring)
    for i in range(rings - 1):
        for k in range(n):
            a, b = verts[i][k], verts[i][(k + 1) % n]
            c, d = verts[i + 1][(k + 1) % n], verts[i + 1][k]
            bm.faces.new((a, b, c, d))
    bm.faces.new(list(reversed(verts[0])))
    bm.faces.new(verts[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mesh_from_bmesh(spec['name'], bm)


def build_rock(spec):
    """High-poly sculpt-like rock (noise displaced icosphere). The low-poly game mesh is a decimated copy and the
    high-poly detail is baked into its normal map (high -> low, like a retopology bake)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=spec.get('radius', 0.8))
    seed = Vector((spec.get('seed', 3), 1.7, 4.2))
    for v in bm.verts:
        p = v.co.normalized()
        d = 0.35 * noise.fractal(p * 1.6 + seed, 0.6, 2.0, 5) + 0.08 * noise.noise(p * 7 + seed)
        v.co = v.co * (1 + d)
        v.co.z *= 0.65
    return mesh_from_bmesh(spec['name'] + '_High', bm)


def build_blade(spec):
    L = spec.get('length', 0.9)
    bm = bmesh.new()
    # blade: diamond cross-section, tapering to a point
    sec = 12
    rows = []
    for i in range(sec + 1):
        t = i / sec
        y = 0.18 + t * L
        w = 0.035 * (1 - t ** 3) + 0.002
        th = 0.007 * (1 - t) + 0.001
        rows.append([bm.verts.new(p) for p in ((w, y, 0), (0, y, th), (-w, y, 0), (0, y, -th))])
    for i in range(sec):
        for k in range(4):
            bm.faces.new((rows[i][k], rows[i][(k + 1) % 4], rows[i + 1][(k + 1) % 4], rows[i + 1][k]))
    bm.faces.new(list(reversed(rows[0])))
    bm.faces.new(rows[-1])
    # guard + grip + pommel (boxes / cylinder)
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.LocRotScale(Vector((0, 0.17, 0)), None, Vector((0.22, 0.03, 0.04))))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.018, radius2=0.018, depth=0.16,
                          matrix=Matrix.LocRotScale(Vector((0, 0.07, 0)), Matrix.Rotation(math.pi / 2, 4, 'X').to_quaternion(), None))
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.03, matrix=Matrix.Translation((0, -0.02, 0)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    obj = mesh_from_bmesh(spec['name'], bm)
    grip = bpy.data.objects.new('Socket_Grip', None)   # attachment point for the hand bone in Unity
    grip.empty_display_size = 0.05
    grip.location = (0, 0.07, 0)
    link(grip); grip.parent = obj
    return obj


BONES = [  # name, parent, head, tail  (metres, +Y forward in Blender is -Z... the character faces -Y in Blender = +Z in Unity)
    ('root', None, (0, 0, 0), (0, 0, 0.2)),
    ('hips', 'root', (0, 0, 0.95), (0, 0, 1.1)),
    ('spine', 'hips', (0, 0, 1.1), (0, 0, 1.3)),
    ('chest', 'spine', (0, 0, 1.3), (0, 0, 1.5)),
    ('neck', 'chest', (0, 0, 1.5), (0, 0, 1.6)),
    ('head', 'neck', (0, 0, 1.6), (0, 0, 1.85)),
]
for side, sx in (('l', 1), ('r', -1)):
    BONES += [
        (f'upperarm.{side}', 'chest', (0.2 * sx, 0, 1.45), (0.45 * sx, 0, 1.45)),
        (f'forearm.{side}', f'upperarm.{side}', (0.45 * sx, 0, 1.45), (0.68 * sx, 0, 1.45)),
        (f'hand.{side}', f'forearm.{side}', (0.68 * sx, 0, 1.45), (0.78 * sx, 0, 1.45)),
        (f'thigh.{side}', 'hips', (0.1 * sx, 0, 0.95), (0.1 * sx, 0, 0.5)),
        (f'shin.{side}', f'thigh.{side}', (0.1 * sx, 0, 0.5), (0.1 * sx, 0, 0.08)),
        (f'foot.{side}', f'shin.{side}', (0.1 * sx, 0, 0.08), (0.1 * sx, -0.15, 0.02)),
    ]

PARTS = [  # bone, centre, size  (box segments of the low-poly test character)
    ('hips', (0, 0, 1.0), (0.32, 0.18, 0.16)), ('spine', (0, 0, 1.2), (0.3, 0.17, 0.2)), ('chest', (0, 0, 1.4), (0.4, 0.22, 0.24)),
    ('neck', (0, 0, 1.55), (0.1, 0.1, 0.1)), ('head', (0, 0, 1.72), (0.22, 0.24, 0.26)),
]
for side, sx in (('l', 1), ('r', -1)):
    PARTS += [(f'upperarm.{side}', (0.33 * sx, 0, 1.45), (0.25, 0.1, 0.1)), (f'forearm.{side}', (0.57 * sx, 0, 1.45), (0.23, 0.085, 0.085)),
              (f'hand.{side}', (0.74 * sx, 0, 1.45), (0.09, 0.07, 0.1)), (f'thigh.{side}', (0.1 * sx, 0, 0.72), (0.14, 0.14, 0.45)),
              (f'shin.{side}', (0.1 * sx, 0, 0.29), (0.11, 0.11, 0.42)), (f'foot.{side}', (0.1 * sx, -0.05, 0.04), (0.11, 0.26, 0.08))]


def build_character(spec):
    """Low-poly test character: one skinned mesh (box segments, beveled), a 18-bone armature with weights by part, and
    keyed clips. It exists to prove rigging / clip export / Unity Animator wiring end to end, not as final art."""
    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    names = [b[0] for b in BONES]
    for bone, c, size in PARTS:
        r = bmesh.ops.create_cube(bm, size=1, matrix=Matrix.LocRotScale(Vector(c), None, Vector(size)))
        gi = names.index(bone)
        for v in r['verts']:
            v[dl][gi] = 1.0
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.012, segments=1, affect='EDGES')
    body = mesh_from_bmesh(spec['name'] + '_Mesh', bm)
    for n in names:
        body.vertex_groups.new(name=n)
    arm_data = bpy.data.armatures.new(spec['name'] + '_Rig')
    rig = link(bpy.data.objects.new(spec['name'] + '_Rig', arm_data))
    select_only(rig)
    bpy.ops.object.mode_set(mode='EDIT')
    for n, parent, head, tail in BONES:
        eb = arm_data.edit_bones.new(n)
        eb.head, eb.tail = head, tail
        eb.roll = 0
        if parent:
            eb.parent = arm_data.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    body.parent = rig
    mod = body.modifiers.new('Armature', 'ARMATURE')
    mod.object = rig
    make_clips(rig, spec.get('clips', []))
    return rig, body


CLIP_KEYS = {  # clip -> frames, {bone: [(frame, (rx, ry, rz) degrees)]}, root motion (frame, (x, y, z))
    'Idle': (60, {'chest': [(0, (0, 0, 0)), (30, (3, 0, 0)), (60, (0, 0, 0))], 'head': [(0, (0, 0, -4)), (30, (0, 0, 4)), (60, (0, 0, -4))]}, None),
    'Walk': (32, {'thigh.l': [(0, (25, 0, 0)), (16, (-25, 0, 0)), (32, (25, 0, 0))], 'thigh.r': [(0, (-25, 0, 0)), (16, (25, 0, 0)), (32, (-25, 0, 0))],
                  'shin.l': [(0, (0, 0, 0)), (8, (-35, 0, 0)), (16, (0, 0, 0)), (32, (0, 0, 0))], 'shin.r': [(0, (0, 0, 0)), (16, (0, 0, 0)), (24, (-35, 0, 0)), (32, (0, 0, 0))],
                  'upperarm.l': [(0, (0, -20, 0)), (16, (0, 20, 0)), (32, (0, -20, 0))], 'upperarm.r': [(0, (0, -20, 0)), (16, (0, 20, 0)), (32, (0, -20, 0))]}, None),
    'Run': (20, {'thigh.l': [(0, (45, 0, 0)), (10, (-40, 0, 0)), (20, (45, 0, 0))], 'thigh.r': [(0, (-40, 0, 0)), (10, (45, 0, 0)), (20, (-40, 0, 0))],
                 'shin.l': [(0, (0, 0, 0)), (5, (-70, 0, 0)), (10, (0, 0, 0)), (20, (0, 0, 0))], 'shin.r': [(0, (0, 0, 0)), (10, (0, 0, 0)), (15, (-70, 0, 0)), (20, (0, 0, 0))],
                 'spine': [(0, (10, 0, 0)), (20, (10, 0, 0))], 'forearm.l': [(0, (0, 0, -70)), (20, (0, 0, -70))], 'forearm.r': [(0, (0, 0, 70)), (20, (0, 0, 70))]}, None),
    'Attack': (24, {'upperarm.r': [(0, (0, 0, 0)), (6, (0, -60, 60)), (12, (0, 70, -20)), (24, (0, 0, 0))], 'chest': [(0, (0, 0, 0)), (6, (0, 0, 25)), (12, (0, 0, -30)), (24, (0, 0, 0))]}, None),
    'HitReact': (16, {'chest': [(0, (0, 0, 0)), (3, (-18, 0, 0)), (16, (0, 0, 0))], 'head': [(0, (0, 0, 0)), (3, (-20, 0, 0)), (16, (0, 0, 0))]}, None),
    'Death': (40, {'root': [(0, (0, 0, 0)), (30, (-88, 0, 0)), (40, (-90, 0, 0))], 'thigh.l': [(0, (0, 0, 0)), (30, (40, 0, 0))], 'thigh.r': [(0, (0, 0, 0)), (30, (30, 0, 0))]}, None),
}

# Unity event markers per clip (frame -> event name): written into the sidecar so the Unity importer adds AnimationEvents
# that the combat / audio systems listen to (footstep sounds, the frame the attack connects).
CLIP_EVENTS = {'Walk': [(0, 'Footstep'), (16, 'Footstep')], 'Run': [(0, 'Footstep'), (10, 'Footstep')], 'Attack': [(9, 'AttackHit')]}


def make_clips(rig, clips):
    rig.animation_data_create()
    rig.rotation_mode = 'XYZ'
    for clip in clips:
        frames, keys, _ = CLIP_KEYS[clip]
        act = bpy.data.actions.new(clip)
        act.use_fake_user = True
        rig.animation_data.action = act
        for pb in rig.pose.bones:
            pb.rotation_mode = 'XYZ'
            pb.rotation_euler = (0, 0, 0)
        for bone, ks in keys.items():
            pb = rig.pose.bones[bone]
            for f, rot in ks:
                pb.rotation_euler = tuple(math.radians(a) for a in rot)
                pb.keyframe_insert('rotation_euler', frame=f)
        # every bone gets a key on the first and last frame so clips do not inherit each other's poses
        for pb in rig.pose.bones:
            if pb.name not in keys:
                pb.rotation_euler = (0, 0, 0)
                pb.keyframe_insert('rotation_euler', frame=0)
                pb.keyframe_insert('rotation_euler', frame=frames)
        act.frame_range = (0, frames)
        act['loop'] = clip in ('Idle', 'Walk', 'Run')
    rig.animation_data.action = None


BUILDERS = {'crate': build_crate, 'barrel': build_barrel, 'rock': build_rock, 'blade': build_blade, 'character': build_character}


# ---------------------------------------------------------------- cleanup / uv / material / bake
def cleanup_mesh(obj, rep, name):
    me = obj.data
    bm = bmesh.new(); bm.from_mesh(me)
    before = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    degen = [f for f in bm.faces if f.calc_area() < 1e-10]
    bmesh.ops.delete(bm, geom=degen, context='FACES')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    removed = before - len(me.vertices)
    if removed:
        rep.add(name, 'info', 'cleanup', f'merged/removed {removed} vertices, {len(degen)} degenerate faces')


def triangulate_ngons(obj):
    bm = bmesh.new(); bm.from_mesh(obj.data)
    ngons = [f for f in bm.faces if len(f.verts) > 4]
    if ngons:
        bmesh.ops.triangulate(bm, faces=ngons)
    bm.to_mesh(obj.data); bm.free()


def unwrap(obj, margin=0.02):
    select_only(obj)
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


MATERIALS = {  # procedural PBR looks, baked to textures for Unity (URP Lit: BaseMap, NormalMap, MetallicGlossMap)
    'wood': dict(base=((0.28, 0.16, 0.07), (0.6, 0.4, 0.2)), scale=(1, 1, 1), rough=(0.55, 0.85), metal=0.0, bump=0.4, wave=True),
    'metal_painted': dict(base=((0.18, 0.28, 0.2), (0.3, 0.38, 0.3)), scale=(6, 6, 6), rough=(0.35, 0.7), metal=0.6, bump=0.15),
    'rock': dict(base=((0.32, 0.3, 0.28), (0.52, 0.5, 0.46)), scale=(3, 3, 3), rough=(0.75, 0.95), metal=0.0, bump=0.5),
    'steel': dict(base=((0.55, 0.56, 0.58), (0.72, 0.73, 0.75)), scale=(30, 2, 2), rough=(0.2, 0.45), metal=1.0, bump=0.05),
    'cloth': dict(base=((0.16, 0.2, 0.14), (0.26, 0.31, 0.22)), scale=(25, 25, 25), rough=(0.8, 0.95), metal=0.0, bump=0.2),
}


def make_pbr_material(name, look):
    L = MATERIALS[look]
    m = bpy.data.materials.new('M_' + name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = L['scale']
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 8.0
    if L.get('wave'):   # wood grain: distorted bands instead of plain noise
        wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.inputs['Scale'].default_value = 6.0
        wv.inputs['Distortion'].default_value = 9.0; wv.inputs['Detail'].default_value = 6.0
        nt.links.new(mp.outputs['Vector'], wv.inputs['Vector'])
        nz = wv
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*L['base'][0], 1); ramp.color_ramp.elements[1].color = (*L['base'][1], 1)
    rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value, rr.inputs['To Max'].default_value = L['rough']
    bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = L['bump']
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(nz.outputs['Fac'], rr.inputs['Value'])
    nt.links.new(rr.outputs['Result'], bsdf.inputs['Roughness'])
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = L['metal']
    return m


def bake_textures(obj, name, look, res, out_dir, rep, high=None):
    """Cycles bakes: diffuse colour, roughness and normals (tangent space, from `high` when given). Then packs URP's
    MetallicGlossMap (R = metallic, A = smoothness = 1 - roughness) with numpy-free pixel math."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 4
    scene.render.bake.margin = 8
    scene.cycles.seed = 0
    mat = obj.active_material
    nt = mat.node_tree
    paths = {}
    imgs = {}
    for kind in ('BaseColor', 'Roughness', 'Normal'):
        img = bpy.data.images.new(f'{name}_{kind}', res, res, alpha=False, float_buffer=False)
        if kind != 'BaseColor':
            img.colorspace_settings.name = 'Non-Color'
        imgs[kind] = img
    node = nt.nodes.new('ShaderNodeTexImage')
    nt.nodes.active = node
    for kind, btype in (('BaseColor', 'DIFFUSE'), ('Roughness', 'ROUGHNESS'), ('Normal', 'NORMAL')):
        node.image = imgs[kind]
        if high is not None and kind == 'Normal':
            # high -> low: the active (low) object receives, the selected high poly gives detail
            if not high.data.materials:
                high.data.materials.append(mat)
            select_only(obj, high); bpy.context.view_layer.objects.active = obj
            high.select_set(True)
            scene.render.bake.use_selected_to_active = True
            scene.render.bake.cage_extrusion = 0.08
        else:
            select_only(obj)
            scene.render.bake.use_selected_to_active = False
        kw = {'type': btype}
        if btype == 'DIFFUSE':
            kw['pass_filter'] = {'COLOR'}
        t0 = time.time()
        bpy.ops.object.bake(**kw)
        rep.add(name, 'info', 'bake', f'{kind} {res}px in {time.time() - t0:.1f}s')
    nt.nodes.remove(node)
    scene.render.bake.use_selected_to_active = False
    # MetallicGloss pack
    metal = MATERIALS[look]['metal']
    rough = list(imgs['Roughness'].pixels)
    mask = bpy.data.images.new(f'{name}_MetallicGloss', res, res, alpha=True)
    mask.colorspace_settings.name = 'Non-Color'
    px = [0.0] * (res * res * 4)
    for i in range(res * res):
        px[i * 4] = metal; px[i * 4 + 1] = 0.0; px[i * 4 + 2] = 0.0; px[i * 4 + 3] = 1.0 - rough[i * 4]
    mask.pixels = px
    imgs['MetallicGloss'] = mask
    del imgs['Roughness']
    os.makedirs(out_dir, exist_ok=True)
    for kind, img in imgs.items():
        p = os.path.join(out_dir, f'{name}_{kind}.png')
        img.filepath_raw = p; img.file_format = 'PNG'; img.save()
        paths[kind] = p
    return paths


def textures_material(name, paths):
    """Replace the procedural material by one that samples the baked textures (what Unity will see)."""
    m = bpy.data.materials.new('M_' + name + '_Baked')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    def tex(kind, noncolor):
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(paths[kind], check_existing=True)
        if noncolor: n.image.colorspace_settings.name = 'Non-Color'
        return n
    bc = tex('BaseColor', False); nt.links.new(bc.outputs['Color'], bsdf.inputs['Base Color'])
    nm = tex('Normal', True); nmap = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(nm.outputs['Color'], nmap.inputs['Color']); nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    mg = tex('MetallicGloss', True)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(mg.outputs['Color'], sep.inputs['Color']); nt.links.new(sep.outputs['Red'], bsdf.inputs['Metallic'])
    inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
    nt.links.new(mg.outputs['Alpha'], inv.inputs[1]); nt.links.new(inv.outputs['Value'], bsdf.inputs['Roughness'])
    return m


# ---------------------------------------------------------------- LOD / collider
def make_lods(obj, name, ratios):
    """LOD0 = the cleaned mesh, LODn = decimated copies (collapse), all sharing UVs and material."""
    obj.name = f'{name}_LOD0'
    lods = [obj]
    for i, r in enumerate(ratios[1:], start=1):
        c = obj.copy(); c.data = obj.data.copy(); c.name = f'{name}_LOD{i}'
        link(c)
        mod = c.modifiers.new('Decimate', 'DECIMATE'); mod.ratio = r; mod.use_collapse_triangulate = True
        select_only(c)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        lods.append(c)
    return lods


def make_collider(src, name):
    bm = bmesh.new(); bm.from_mesh(src.data)
    hull = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    keep = set(hull['geom'])
    bmesh.ops.delete(bm, geom=[g for g in hull['geom_interior'] + hull['geom_unused']], context='VERTS')
    col = mesh_from_bmesh(f'{name}_Collider', bm)
    col.matrix_world = src.matrix_world.copy()
    if len(col.data.polygons) > 255:   # Unity convex MeshCollider limit
        mod = col.modifiers.new('Decimate', 'DECIMATE'); mod.ratio = 250 / len(col.data.polygons)
        select_only(col); bpy.ops.object.modifier_apply(modifier=mod.name)
    col.display_type = 'WIRE'
    return col


# ---------------------------------------------------------------- checks
def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def check_mesh(obj, rep, name):
    me = obj.data
    bm = bmesh.new(); bm.from_mesh(me)
    nonmanifold = sum(1 for e in bm.edges if not e.is_manifold)
    zero = sum(1 for f in bm.faces if f.calc_area() < 1e-10)
    bm.free()
    if zero:
        rep.add(name, 'error', 'mesh', f'{obj.name}: {zero} zero-area faces')
    if nonmanifold:
        rep.add(name, 'warning', 'mesh', f'{obj.name}: {nonmanifold} non-manifold edges')
    if not me.uv_layers:
        rep.add(name, 'error', 'uv', f'{obj.name}: no UVs')
        return
    try:
        me.calc_tangents()
        bad = sum(1 for lp in me.loops if lp.tangent.length < 0.5)
        if bad:
            rep.add(name, 'warning', 'tangents', f'{obj.name}: {bad} loops with degenerate tangents')
    except RuntimeError as e:
        rep.add(name, 'error', 'tangents', f'{obj.name}: {e}')
    if any(abs(s - 1) > 1e-4 for s in obj.scale) or any(abs(r) > 1e-4 for r in obj.rotation_euler):
        rep.add(name, 'error', 'transform', f'{obj.name}: unapplied rotation/scale')


def check_rig(rig, rep, name):
    bones = rig.data.bones
    roots = [b for b in bones if b.parent is None]
    if len(roots) != 1:
        rep.add(name, 'error', 'rig', f'{len(roots)} root bones (want 1)')
    for b in bones:
        if not all(c.isalnum() or c in '._' for c in b.name) or b.name != b.name.lower():
            rep.add(name, 'error', 'rig', f'bone name "{b.name}" (lowercase letters, digits, . and _)')
        if b.length < 1e-3:
            rep.add(name, 'error', 'rig', f'bone "{b.name}" has zero length')
    if len(bones) > 75:
        rep.add(name, 'warning', 'rig', f'{len(bones)} bones (mobile skinning budget is 75)')


def check_texture(path, rep, name):
    img = bpy.data.images.load(path, check_existing=True)
    w, h = img.size
    pot = lambda n: n > 0 and (n & (n - 1)) == 0
    if not (pot(w) and pot(h)):
        rep.add(name, 'error', 'texture', f'{os.path.basename(path)} is {w}x{h}, not a power of two')
    if max(w, h) > MAX_TEX:
        img.scale(MAX_TEX, MAX_TEX); img.save()
        rep.add(name, 'info', 'texture', f'{os.path.basename(path)} downscaled {w}x{h} -> {MAX_TEX}')


# ---------------------------------------------------------------- change detection (source hash)
def source_hash(spec):
    """What decides whether an asset must be rebuilt / re-imported: the spec, this script (builders, materials, export
    settings) and the artist's .blend bytes. Not the outputs: Blender's UV island packing is multi-threaded and lays
    islands out differently on every run (measured 2026-12-06: smart_project / unwrap+pack give a different layout in
    each new process), and its PNG writer is not byte-stable, so output hashes would flag every asset as changed."""
    h = hashlib.sha256()
    h.update(f'pipeline:{PIPELINE_VERSION}'.encode())
    h.update(json.dumps({k: v for k, v in spec.items() if k != 'blend'}, sort_keys=True).encode())
    with open(os.path.abspath(__file__), 'rb') as f:
        h.update(f.read())
    if spec.get('blend'):
        with open(spec['blend'], 'rb') as f:
            h.update(f.read())
    return h.hexdigest()


def action_fcurves(action):
    """F-curves of an action (Blender 4.4+ stores them in layers/strips/channelbags; older builds in action.fcurves)."""
    if hasattr(action, 'layers') and len(action.layers):
        for layer in action.layers:
            for strip in layer.strips:
                for bag in getattr(strip, 'channelbags', []):
                    yield from bag.fcurves
    elif hasattr(action, 'fcurves'):
        yield from action.fcurves


# ---------------------------------------------------------------- export
def export_fbx(path, objs, with_anim):
    select_only(*objs)
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={'MESH', 'ARMATURE', 'EMPTY'},
        apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS', axis_forward='-Z', axis_up='Y', bake_space_transform=True,
        mesh_smooth_type='FACE', use_tspace=True, use_mesh_modifiers=True, add_leaf_bones=False, primary_bone_axis='Y',
        secondary_bone_axis='X', armature_nodetype='NULL', bake_anim=with_anim, bake_anim_use_all_actions=with_anim,
        bake_anim_use_nla_strips=False, bake_anim_force_startend_keying=True, bake_anim_simplify_factor=0.0,
        path_mode='STRIP', embed_textures=False)


def export_glb(path, objs, with_anim):
    select_only(*objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_animations=with_anim, export_yup=True)


def render_preview(path, objs, res=256):
    scene = bpy.context.scene
    bb = [o.matrix_world @ Vector(c) for o in objs if o.type == 'MESH' for c in o.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    centre, size = (lo + hi) / 2, (hi - lo).length
    cam = link(bpy.data.objects.new('PreviewCam', bpy.data.cameras.new('PreviewCam')))
    d = Vector((1.0, -1.4, 0.8)).normalized() * size * 1.6
    cam.location = centre + d
    cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    sun = link(bpy.data.objects.new('PreviewSun', bpy.data.lights.new('PreviewSun', 'SUN')))
    sun.data.energy = 4; sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    world = bpy.data.worlds.new('PreviewWorld'); world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.18, 0.2, 0.23, 1)
    scene.world = world
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 16; scene.cycles.device = 'CPU'
    scene.render.resolution_x = scene.render.resolution_y = res
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    hidden = [o for o in scene.objects if o.name.endswith('_Collider') or ('_LOD' in o.name and not o.name.endswith('_LOD0')) or o.name.endswith('_High')]
    for o in hidden:
        o.hide_render = True
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    for o in (cam, sun):
        bpy.data.objects.remove(o)


# ---------------------------------------------------------------- one asset
def process_asset(spec, rep, preview=True):
    name, cat = spec['name'], spec['category']
    print(f'== {name} ({cat})')
    if not name.startswith(PREFIX.get(cat, '')) or not name.split('_', 1)[-1][:1].isupper():
        rep.add(name, 'error', 'naming', f'asset name should be {PREFIX.get(cat, "")}PascalCase')
    out = os.path.join(EXPORTS, cat, name)
    os.makedirs(out, exist_ok=True)
    rig = None
    high = None
    if spec.get('blend'):
        bpy.ops.wm.open_mainfile(filepath=spec['blend'])
        meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        if not meshes:
            rep.add(name, 'error', 'source', 'no mesh in the .blend'); return None
        rigs = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
        rig = rigs[0] if rigs else None
        if len(meshes) > 1 and not rig:   # merge static parts into one game mesh
            select_only(*meshes); bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active if len(meshes) > 1 and not rig else meshes[0]
        obj.name = name + '_Mesh' if rig else name
    else:
        reset_scene()
        built = BUILDERS[spec['builder']](spec)
        if isinstance(built, tuple):
            rig, obj = built
        else:
            obj = built
    if obj.name.endswith('_High'):
        high = obj
        obj = high.copy(); obj.data = high.data.copy(); obj.name = name; link(obj)
        mod = obj.modifiers.new('Retopo', 'DECIMATE'); mod.ratio = spec.get('low_ratio', 0.06)
        select_only(obj); bpy.ops.object.modifier_apply(modifier=mod.name)
        rep.add(name, 'info', 'retopo', f'high {tri_count(high)} tris -> low {tri_count(obj)} tris')
    if rig is None:
        apply_transforms(obj)
    cleanup_mesh(obj, rep, name)
    triangulate_ngons(obj)
    shade_smooth_by_angle(obj, spec.get('smooth_angle', 40))
    unwrap(obj)
    if high is not None:
        unwrap(high)
    look = spec.get('material', 'wood')
    if not obj.data.materials:
        obj.data.materials.append(make_pbr_material(name, look))
    tex_dir = os.path.join(out, 'textures')
    res = spec.get('texture', 512)
    paths = bake_textures(obj, name, look, res, tex_dir, rep, high=high)
    for p in paths.values():
        check_texture(p, rep, name)
    obj.data.materials.clear()
    obj.data.materials.append(textures_material(name, paths))
    if high is not None:
        bpy.data.objects.remove(high)
    ratios = spec.get('lods', [1.0, 0.5, 0.25]) if rig is None else [1.0]
    lods = make_lods(obj, name, ratios) if len(ratios) > 1 else [obj]
    if len(ratios) == 1 and rig is None:
        obj.name = f'{name}_LOD0'
    collider = make_collider(lods[-1] if rig is None else obj, name) if spec.get('collider', rig is None) else None
    for o in lods:
        check_mesh(o, rep, name)
    if rig:
        check_rig(rig, rep, name)
    # parent everything under one root empty named after the asset (Unity: one prefab root)
    objs = list(lods) + ([collider] if collider else [])
    if rig is None:
        root = link(bpy.data.objects.new(name, None))
        for o in objs:
            o.parent = root
        export_objs = [root] + objs + [c for o in objs for c in o.children]
    else:
        rig.name = name
        export_objs = [rig] + objs
    tris = [tri_count(o) for o in lods]
    for i in range(1, len(tris)):
        if tris[i] >= tris[i - 1]:
            rep.add(name, 'error', 'lod', f'LOD{i} has {tris[i]} tris, not fewer than LOD{i - 1} ({tris[i - 1]})')
    fbx = os.path.join(out, name + '.fbx')
    glb = os.path.join(out, name + '.glb')
    anim = rig is not None
    export_fbx(fbx, export_objs, anim)
    export_glb(glb, export_objs, anim)
    png = os.path.join(out, name + '_preview.png')
    if preview:
        render_preview(png, lods)
    clips = []
    if rig:
        for a in bpy.data.actions:
            fs, fe = a.frame_range
            clips.append({'name': a.name, 'first': int(fs), 'last': int(fe), 'loop': bool(a.get('loop', False)),
                          'events': [{'frame': f, 'function': ev} for f, ev in CLIP_EVENTS.get(a.name, [])]})
    rel = lambda p: os.path.relpath(p, out).replace('\\', '/')
    meta = {
        'name': name, 'category': cat, 'pipelineVersion': PIPELINE_VERSION, 'blender': bpy.app.version_string,
        'fbx': rel(fbx), 'glb': rel(glb), 'preview': rel(png) if preview else '',
        'sha256': spec['_hash'],
        'fileSha256': {'fbx': hashlib.sha256(open(fbx, 'rb').read()).hexdigest()},
        'lodTriangles': tris, 'lodScreenHeights': [], 'collider': collider.name if collider else '',
        'rig': {'bones': len(rig.data.bones), 'root': [b.name for b in rig.data.bones if not b.parent][0]} if rig else None,
        'animationType': 'Generic' if rig else 'None', 'clips': clips,
        'textures': {k: rel(p) for k, p in paths.items()}, 'material': look,
        'sockets': [c.name for o in objs for c in o.children if c.type == 'EMPTY'],
        'scaleUnit': 'meter', 'axes': {'forward': '-Z', 'up': 'Y'},
        'source': spec.get('blend') or f'procedural:{spec["builder"]}',
    }
    with open(os.path.join(out, name + '.pipeline.json'), 'w') as f:
        json.dump(meta, f, indent=2)
    return meta


def write_manifest(metas, rep):
    m = {'pipelineVersion': PIPELINE_VERSION, 'blender': bpy.app.version_string,
         'assets': [{'name': a['name'], 'category': a['category'], 'sha256': a['sha256'], 'fbx': f"{a['category']}/{a['name']}/{a['fbx']}",
                     'lodTriangles': a['lodTriangles'], 'bones': (a['rig'] or {}).get('bones', 0), 'clips': [c['name'] for c in a['clips']],
                     'textures': list(a['textures'].values()), 'hasCollider': bool(a['collider'])} for a in metas if a]}
    with open(os.path.join(EXPORTS, 'manifest.json'), 'w') as f:
        json.dump(m, f, indent=2)
    with open(os.path.join(EXPORTS, 'report.json'), 'w') as f:
        json.dump({'errors': len(rep.errors), 'items': rep.items}, f, indent=2)


def main(argv):
    if not argv or argv[0] not in ('build', 'process'):
        print(__doc__ or 'usage: pipeline.py build [--only A,B] [--no-preview] | process --blend F --name N --category C')
        return 2
    preview = '--no-preview' not in argv
    rep = Report()
    if argv[0] == 'build':
        specs = json.load(open(os.path.join(ROOT, 'templates', 'assets.json')))['assets']
        if '--only' in argv:
            only = set(argv[argv.index('--only') + 1].split(','))
            specs = [s for s in specs if s['name'] in only]
    else:
        g = lambda k: argv[argv.index(k) + 1]
        specs = [{'name': g('--name'), 'category': g('--category'), 'blend': os.path.abspath(g('--blend')), 'material': 'rock'}]
    metas = []
    t0 = time.time()
    force = '--force' in argv
    for s in specs:
        s['_hash'] = source_hash(s)
        side = os.path.join(EXPORTS, s['category'], s['name'], s['name'] + '.pipeline.json')
        if not force and os.path.exists(side):
            old_meta = json.load(open(side))
            if old_meta.get('sha256') == s['_hash'] and os.path.exists(os.path.join(os.path.dirname(side), old_meta['fbx'])):
                print(f"== {s['name']}: unchanged (source hash), skipped")
                metas.append(old_meta)
                continue
        try:
            metas.append(process_asset(s, rep, preview))
        except Exception as e:  # keep going; the report says what failed
            traceback.print_exc()
            rep.add(s['name'], 'error', 'exception', f'{type(e).__name__}: {e}')
    # keep manifest entries of assets not rebuilt this run
    old = os.path.join(EXPORTS, 'manifest.json')
    if os.path.exists(old):
        names = {m['name'] for m in metas if m}   # built or skipped this run
        for cat in PREFIX:
            d = os.path.join(EXPORTS, cat)
            if not os.path.isdir(d):
                continue
            for n in os.listdir(d):
                p = os.path.join(d, n, n + '.pipeline.json')
                if n not in names and os.path.exists(p):
                    metas.append(json.load(open(p)))
    write_manifest(metas, rep)
    print(f'done: {len([m for m in metas if m])} assets, {len(rep.errors)} errors, {time.time() - t0:.0f}s -> {EXPORTS}')
    return 1 if rep.errors else 0


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    sys.exit(main(args))
