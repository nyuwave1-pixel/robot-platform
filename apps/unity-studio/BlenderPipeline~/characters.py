"""
Procedural rigged character + animation clips for the Blender -> Unity character pipeline (Blender 5.3, bpy).

build_operator() makes SK_Operator: a 1.8 m soldier in T-pose (Unity Humanoid needs it) with
  - an armature whose bone names Unity's Humanoid auto-mapping recognises (Hips, Spine, Chest, Neck, Head,
    Left/Right Shoulder, UpperArm, LowerArm, Hand, UpperLeg, LowerLeg, Foot, Toes),
  - one skinned mesh (distance-based weights, at most 2 bones per vertex, normalised),
  - in-place clips: Idle, Walk, Run, CrouchIdle, CrouchWalk, ProneIdle, Crawl.
Leg swing comes from the stride: a clip at speed v with cycle T swings the thigh by asin(v*T/4 / leg length),
so the feet cover the ground the character moves over (no hand-tuned skating).

Blender axes: character faces -Y, up +Z, its left side is +X. The FBX export turns this into Unity's +Z forward, Y up.
"""
import json
import math

import bpy
import bmesh
from mathutils import Matrix, Quaternion, Vector

FPS = 24

# bone: (head, tail, parent) in metres, T-pose
BONES = {
    "Hips":          ((0, 0, 0.98), (0, 0, 1.08), None),
    "Spine":         ((0, 0, 1.08), (0, 0, 1.24), "Hips"),
    "Chest":         ((0, 0, 1.24), (0, 0, 1.48), "Spine"),
    "Neck":          ((0, 0, 1.48), (0, 0, 1.58), "Chest"),
    "Head":          ((0, 0, 1.58), (0, 0, 1.80), "Neck"),
    "LeftShoulder":  ((0.03, 0, 1.44), (0.17, 0, 1.44), "Chest"),
    "LeftUpperArm":  ((0.17, 0, 1.44), (0.45, 0, 1.44), "LeftShoulder"),
    "LeftLowerArm":  ((0.45, 0, 1.44), (0.71, 0, 1.44), "LeftUpperArm"),
    "LeftHand":      ((0.71, 0, 1.44), (0.88, 0, 1.44), "LeftLowerArm"),
    "RightShoulder": ((-0.03, 0, 1.44), (-0.17, 0, 1.44), "Chest"),
    "RightUpperArm": ((-0.17, 0, 1.44), (-0.45, 0, 1.44), "RightShoulder"),
    "RightLowerArm": ((-0.45, 0, 1.44), (-0.71, 0, 1.44), "RightUpperArm"),
    "RightHand":     ((-0.71, 0, 1.44), (-0.88, 0, 1.44), "RightLowerArm"),
    "LeftUpperLeg":  ((0.10, 0, 0.95), (0.10, 0, 0.52), "Hips"),
    "LeftLowerLeg":  ((0.10, 0, 0.52), (0.10, 0, 0.09), "LeftUpperLeg"),
    "LeftFoot":      ((0.10, 0, 0.09), (0.10, -0.13, 0.03), "LeftLowerLeg"),
    "LeftToes":      ((0.10, -0.13, 0.03), (0.10, -0.21, 0.03), "LeftFoot"),
    "RightUpperLeg": ((-0.10, 0, 0.95), (-0.10, 0, 0.52), "Hips"),
    "RightLowerLeg": ((-0.10, 0, 0.52), (-0.10, 0, 0.09), "RightUpperLeg"),
    "RightFoot":     ((-0.10, 0, 0.09), (-0.10, -0.13, 0.03), "RightLowerLeg"),
    "RightToes":     ((-0.10, -0.13, 0.03), (-0.10, -0.21, 0.03), "RightFoot"),
}
LEG = 0.86  # hip joint to ankle, metres

# clip: (frames, loop, speed m/s) — speed is what the game moves the character at while the clip plays
CLIPS = {
    "Idle":       (48, True, 0.0),
    "Walk":       (32, True, 1.4),
    "Run":        (18, True, 4.2),
    "CrouchIdle": (48, True, 0.0),
    "CrouchWalk": (36, True, 1.0),
    "ProneIdle":  (48, True, 0.0),
    "Crawl":      (48, True, 0.45),
}


# ---------------------------------------------------------------- mesh helpers

def _mat(name, rgb, rough=0.8, metal=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*rgb, 1)
    return m


def _tube(bm, a, b, ra, rb, seg=12, rings=4, flat=1.0, mat=0):
    """Capped tube from a to b with radius ra -> rb; `flat` squashes the cross-section (torso, vest)."""
    a, b = Vector(a), Vector(b)
    axis = (b - a)
    n = axis.normalized()
    ref = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((0, 1, 0))
    u = n.cross(ref).normalized()
    v = n.cross(u).normalized()
    loops = []
    for r in range(rings + 1):
        t = r / rings
        c = a + axis * t
        rad = ra + (rb - ra) * t
        loop = []
        for s in range(seg):
            ang = 2 * math.pi * s / seg
            p = c + u * (math.cos(ang) * rad) + v * (math.sin(ang) * rad * flat)
            loop.append(bm.verts.new(p))
        loops.append(loop)
    faces = []
    for r in range(rings):
        for s in range(seg):
            q = (loops[r][s], loops[r][(s + 1) % seg], loops[r + 1][(s + 1) % seg], loops[r + 1][s])
            faces.append(bm.faces.new(q))
    faces.append(bm.faces.new(list(reversed(loops[0]))))
    faces.append(bm.faces.new(loops[-1]))
    for f in faces:
        f.material_index = mat
    return faces


def _box(bm, center, size, mat=0):
    res = bmesh.ops.create_cube(bm, size=1.0)
    for v in res["verts"]:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(center)
    for f in {f for v in res["verts"] for f in v.link_faces}:
        f.material_index = mat


def _sphere(bm, center, radius, scale=(1, 1, 1), mat=0, half=False):
    res = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=radius)
    verts = res["verts"]
    if half:
        cut = [v for v in verts if v.co.z < -1e-4]
        bmesh.ops.delete(bm, geom=cut, context="VERTS")
        verts = [v for v in verts if v.is_valid]
    for v in verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2])) + Vector(center)
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat


# ---------------------------------------------------------------- build

def build_armature(name="SK_Operator_Rig"):
    arm = bpy.data.armatures.new(name)
    obj = bpy.data.objects.new(name, arm)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    for bname, (h, t, parent) in BONES.items():
        b = arm.edit_bones.new(bname)
        b.head, b.tail = Vector(h), Vector(t)
        b.roll = 0.0
        if parent:
            b.parent = arm.edit_bones[parent]
            b.use_connect = (Vector(arm.edit_bones[parent].tail) - b.head).length < 1e-5
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def build_body_mesh(name="SK_Operator"):
    """Low-poly soldier in T-pose. Returns the mesh object (no weights yet)."""
    mats = [_mat("M_Operator_Cloth", (0.22, 0.25, 0.16)), _mat("M_Operator_Vest", (0.33, 0.29, 0.20)),
            _mat("M_Operator_Skin", (0.62, 0.45, 0.35), 0.6), _mat("M_Operator_Gear", (0.08, 0.08, 0.08), 0.5, 0.2)]
    CLOTH, VEST, SKIN, GEAR = range(4)
    bm = bmesh.new()
    # torso and pelvis
    _tube(bm, (0, 0, 0.90), (0, 0, 1.10), 0.15, 0.14, seg=14, flat=0.70, mat=CLOTH)
    _tube(bm, (0, 0, 1.08), (0, 0, 1.47), 0.15, 0.19, seg=14, rings=6, flat=0.62, mat=CLOTH)
    _tube(bm, (0, -0.005, 1.12), (0, -0.005, 1.43), 0.175, 0.205, seg=14, rings=3, flat=0.70, mat=VEST)  # plate carrier
    _box(bm, (0, -0.15, 1.16), (0.24, 0.05, 0.10), mat=GEAR)                                             # mag pouches
    _box(bm, (0, 0.16, 1.30), (0.26, 0.09, 0.30), mat=VEST)                                              # back pack
    # neck, head, helmet
    _tube(bm, (0, 0, 1.46), (0, 0, 1.60), 0.055, 0.05, seg=10, rings=2, mat=SKIN)
    _sphere(bm, (0, -0.01, 1.69), 0.105, (0.92, 1.0, 1.08), mat=SKIN)
    _sphere(bm, (0, 0.0, 1.705), 0.125, (1.0, 1.05, 0.95), mat=GEAR, half=True)                         # helmet shell
    _box(bm, (0, -0.10, 1.71), (0.16, 0.03, 0.04), mat=GEAR)                                             # goggles band
    for side in (1, -1):
        x = 0.10 * side
        # legs and boots
        _tube(bm, (x, 0, 0.97), (x, 0, 0.52), 0.085, 0.065, rings=5, mat=CLOTH)
        _tube(bm, (x, 0, 0.53), (x, 0, 0.14), 0.062, 0.050, rings=5, mat=CLOTH)
        _box(bm, (x, -0.075, 0.57), (0.10, 0.03, 0.10), mat=GEAR)                                        # knee pad
        _box(bm, (x, -0.045, 0.06), (0.10, 0.25, 0.12), mat=GEAR)                                        # boot
        # arms and gloves
        sx = 1 if side > 0 else -1
        _tube(bm, (0.13 * sx, 0, 1.44), (0.45 * sx, 0, 1.44), 0.062, 0.050, rings=5, mat=CLOTH)
        _tube(bm, (0.44 * sx, 0, 1.44), (0.70 * sx, 0, 1.44), 0.048, 0.038, rings=5, mat=CLOTH)
        _box(bm, (0.79 * sx, 0, 1.44), (0.16, 0.05, 0.09), mat=GEAR)                                     # glove
        _box(bm, (0.30 * sx, -0.02, 1.47), (0.10, 0.05, 0.07), mat=VEST)                                 # shoulder pad
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    for p in me.polygons:
        p.use_smooth = True
    return obj


def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-12)))
    return (a + ab * t - p).length


def _candidates(p):
    """Bones a vertex may follow: legs their own leg chain, arms their own arm chain, the torso the spine and head."""
    if p.z < 0.88:
        side = "Left" if p.x >= 0 else "Right"
        return ["Hips"] + [side + b for b in ("UpperLeg", "LowerLeg", "Foot", "Toes")]
    if abs(p.x) > 0.2:
        side = "Left" if p.x > 0 else "Right"
        return ["Chest"] + [side + b for b in ("Shoulder", "UpperArm", "LowerArm", "Hand")]
    c = ["Hips", "Spine", "Chest", "Neck", "Head", "LeftShoulder", "RightShoulder"]
    if p.z < 1.0:
        c += ["LeftUpperLeg" if p.x >= 0 else "RightUpperLeg"]
    return c


def skin(mesh_obj, arm_obj, max_bones=2, falloff=4.0):
    """Distance weights: each vertex follows its nearest allowed bones (distance to the bone segment), w ~ 1/d^falloff,
    at most `max_bones`, normalised. Allowed bones keep limbs from pulling on the other side of the body."""
    bones = {b.name: (Vector(b.head_local), Vector(b.tail_local)) for b in arm_obj.data.bones}
    groups = {n: mesh_obj.vertex_groups.new(name=n) for n in bones}
    for v in mesh_obj.data.vertices:
        p = v.co
        cands = sorted((max(_seg_dist(p, *bones[n]), 1e-3), n) for n in _candidates(p))
        ws = [(1.0 / d ** falloff, n) for d, n in cands[:max_bones]]
        tot = sum(w for w, _ in ws)
        for w, n in ws:
            if w / tot > 0.02:
                groups[n].add([v.index], w / tot, "REPLACE")
    mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    mesh_obj.parent = arm_obj
    return groups


# ---------------------------------------------------------------- animation

def _q(axis, deg):
    return Quaternion(Vector(axis).normalized(), math.radians(deg))


def _aim(rest_dir, target):
    """Shortest rotation that turns rest_dir into target."""
    return rest_dir.normalized().rotation_difference(target.normalized())


def _rest_rot(arm_obj):
    return {b.name: b.matrix_local.to_quaternion() for b in arm_obj.data.bones}


def _apply_pose(arm_obj, world, hips_offset, frame, rest):
    """world: bone -> armature-space delta rotation G (cumulative; missing bone = same as parent).
    Pose local rotation L = R^-1 · G_parent^-1 · G · R, so G is 'how this bone is turned, in world terms'."""
    ident = Quaternion()
    full = {}
    for name, (_, _, parent) in BONES.items():          # BONES is ordered parent-first
        full[name] = world.get(name, full.get(parent, ident) if parent else ident)
    for name, (_, _, parent) in BONES.items():
        R = rest[name]
        Gp = full[parent] if parent else ident
        L = R.inverted() @ Gp.inverted() @ full[name] @ R
        pb = arm_obj.pose.bones[name]
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = L
        pb.keyframe_insert("rotation_quaternion", frame=frame, group=name)
    hips = arm_obj.pose.bones["Hips"]
    hips.location = rest["Hips"].inverted() @ Vector(hips_offset)
    hips.keyframe_insert("location", frame=frame, group="Hips")


def _arms_down(G, side, down=72.0, swing=0.0, elbow=12.0, raise_fwd=0.0):
    """Upper arm from T-pose down along the body (about Y), swing forward/back (about X), elbow bend forward."""
    s = 1 if side == "Left" else -1
    up = G.get("Chest", Quaternion())
    arm = up @ _q((1, 0, 0), -swing - raise_fwd) @ _q((0, 1, 0), down * s)
    G[side + "UpperArm"] = arm
    G[side + "LowerArm"] = arm @ _q((0, 0, 1), -elbow * s)
    G[side + "Hand"] = G[side + "LowerArm"]


def _leg(G, side, thigh, knee, foot=0.0, base=None):
    """thigh > 0 swings forward, knee > 0 bends the shin back, foot > 0 lifts the toes."""
    base = base or G.get("Hips", Quaternion())
    up = base @ _q((1, 0, 0), -thigh)
    G[side + "UpperLeg"] = up
    G[side + "LowerLeg"] = up @ _q((1, 0, 0), knee)
    G[side + "Foot"] = G[side + "LowerLeg"] @ _q((1, 0, 0), -foot)
    G[side + "Toes"] = G[side + "Foot"]


def stride_swing(speed, frames, leg=LEG, cap=48.0):
    """Thigh swing amplitude (degrees) so one stride covers speed * cycle metres."""
    if speed <= 0:
        return 0.0
    half_step = speed * frames / FPS / 4.0
    return min(cap, math.degrees(math.asin(min(1.0, half_step / leg))))


def _pose_for(clip, t, speed, frames):
    """t in [0,1). Returns (G dict, hips offset)."""
    w = 2 * math.pi * t
    G = {}
    amp = stride_swing(speed, frames)
    if clip == "Idle":
        G["Hips"] = _q((0, 0, 1), 2 * math.sin(w))
        G["Spine"] = G["Hips"]
        G["Chest"] = G["Spine"] @ _q((1, 0, 0), 1.5 * math.sin(w * 2))           # breathing
        G["Head"] = G["Chest"] @ _q((0, 0, 1), 4 * math.sin(w))
        for s in ("Left", "Right"):
            _arms_down(G, s, elbow=14)
            _leg(G, s, 0, 0)
        return G, (0.01 * math.sin(w), 0, 0)
    if clip in ("Walk", "Run", "CrouchWalk"):
        run = clip == "Run"
        crouch = clip == "CrouchWalk"
        lean = 12.0 if run else 22.0 if crouch else 3.0
        yaw = _q((0, 0, 1), (7 if run else 5) * math.sin(w))
        G["Hips"] = yaw @ _q((1, 0, 0), lean * 0.4)                  # +X tilts an upward bone forward (-Y)
        G["Spine"] = G["Hips"] @ _q((1, 0, 0), lean * 0.6)
        G["Chest"] = G["Spine"] @ _q((0, 0, 1), -(10 if run else 7) * math.sin(w))
        G["Head"] = G["Chest"] @ _q((1, 0, 0), -lean * 0.8)        # keep the eyes level
        for s, ph in (("Left", 0.0), ("Right", math.pi)):
            c = math.sin(w + ph)
            swing_k = max(0.0, math.sin(w + ph + math.pi / 2))  # knee bends while the leg swings forward
            base_th, base_kn = (60.0, 100.0) if crouch else (0.0, 0.0)
            thigh = base_th + amp * c
            knee = base_kn + (5 if not run else 15) + (65 if run else 40) * swing_k
            _leg(G, s, thigh, knee, foot=-(10 if run else 5) * c, base=yaw)
            arm_swing = -(30 if run else 16) * c
            _arms_down(G, s, down=60 if run else 70, swing=arm_swing, elbow=80 if run else 18)
        bob = (0.05 if run else 0.025) * abs(math.sin(w))
        drop = -0.30 if crouch else (-0.06 if run else 0.0)
        return G, (0, 0, drop + bob)
    if clip == "CrouchIdle":
        G["Hips"] = _q((1, 0, 0), 18)
        G["Spine"] = G["Hips"] @ _q((1, 0, 0), 14)
        G["Chest"] = G["Spine"] @ _q((1, 0, 0), 1.5 * math.sin(w * 2))
        G["Head"] = G["Chest"] @ _q((1, 0, 0), -28)
        for s, k in (("Left", 1), ("Right", -1)):
            _leg(G, s, 62 + 3 * k, 112, foot=-28, base=Quaternion())
            _arms_down(G, s, down=66, swing=-25, elbow=55)
        return G, (0, 0, -0.38)
    if clip in ("ProneIdle", "Crawl"):
        body = _q((1, 0, 0), 88)                                       # lie on the front, head forward (-Y)
        G["Hips"] = body
        G["Spine"] = body @ _q((0, 0, 1), (4 * math.sin(w)) if clip == "Crawl" else 0)
        G["Chest"] = G["Spine"] @ _q((1, 0, 0), 1.5 * math.sin(w * 2))
        G["Head"] = G["Chest"] @ _q((1, 0, 0), -60)                    # look ahead
        for s, ph in (("Left", 0.0), ("Right", math.pi)):
            sx = 1 if s == "Left" else -1
            c = math.sin(w + ph) if clip == "Crawl" else 0.0
            # elbows on the ground ahead of the shoulders, forearms angled in (chest frame: +Z = toward the head,
            # -Y = the chest front, which faces the ground when prone)
            reach = 0.12 * c
            up_dir = Vector((0.38 * sx, -0.55, 0.74 + reach))
            lo_dir = Vector((-0.55 * sx, -0.25, 0.80 - reach))
            G[s + "UpperArm"] = G["Chest"] @ _aim(Vector((sx, 0, 0)), up_dir)
            G[s + "LowerArm"] = G["Chest"] @ _aim(Vector((sx, 0, 0)), lo_dir)
            G[s + "Hand"] = G[s + "LowerArm"]
            # legs straight behind, one knee drawn up when crawling
            draw = max(0.0, c)
            G[s + "UpperLeg"] = body @ _q((0, 1, 0), sx * (8 + 30 * draw)) @ _q((1, 0, 0), -10 * draw)
            G[s + "LowerLeg"] = G[s + "UpperLeg"] @ _q((1, 0, 0), 15 + 50 * draw)
            G[s + "Foot"] = G[s + "LowerLeg"] @ _q((1, 0, 0), -45)
            G[s + "Toes"] = G[s + "Foot"]
        return G, (0, 0.02 * math.sin(w) if clip == "Crawl" else 0.0, -0.80)
    raise ValueError("unknown clip " + clip)


def make_clips(arm_obj, clips=None):
    """One action per clip (keyed every 2 frames, last key == first so loops are seamless). Returns clip metadata."""
    clips = clips or CLIPS
    rest = _rest_rot(arm_obj)
    arm_obj.animation_data_create()
    out = []
    for name, (frames, loop, speed) in clips.items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_obj.animation_data.action = act
        for f in list(range(0, frames, 2)) + [frames]:
            G, off = _pose_for(name, (f % frames) / frames, speed, frames)
            _apply_pose(arm_obj, G, off, f + 1, rest)
        act.frame_range = (1, frames + 1)
        act.use_cyclic = loop
        out.append({"name": name, "frames": frames, "fps": FPS, "loop": loop, "speed": speed})
    arm_obj.animation_data.action = bpy.data.actions[next(iter(clips))]
    for pb in arm_obj.pose.bones:  # leave the rest pose visible for export / Humanoid avatar creation
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
    return out


def build_operator():
    """Returns [armature, mesh] with clips stored as actions; process_character() handles the rest."""
    arm = build_armature()
    mesh = build_body_mesh()
    skin(mesh, arm)
    arm["ss_clips"] = json.dumps(make_clips(arm))
    return [arm, mesh]


CHARACTERS = {
    # name: (build fn, category, height)
    "Operator": (build_operator, "character", None),
}
