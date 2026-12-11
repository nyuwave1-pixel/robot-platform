"""
Rigged characters: Blender 5.3 -> Unity Humanoid FBX (category "character").

One source (a .blend / .fbx / .glb with one armature and skinned meshes, or a procedural build from characters.py) becomes
  <out>/<Name>/<Name>.fbx    armature + <Name>_LOD0.. skinned meshes + one take per action (in-place clips)
  manifest entry with  rig {type, bones, maxInfluences, humanoidMap, missing}  and  clips [{name, frames, fps, loop, speed}]
Unity side: Editor/Pipeline/BlenderModelPostprocessor sets Animation Type = Humanoid (avatar from this model) and the clip
loop flags from the manifest; Editor/Pipeline/CharacterAnimatorBuilder makes an Animator Controller from the clips.

Functions: find_armature, skinned_meshes, normalize_bone_name, humanoid_map, join_skinned, limit_influences,
           unweighted_vertices, max_influences, character_lods, collect_clips, export_character_fbx, process_character
"""
import json
import os
import re

import bpy
from mathutils import Vector

import pipeline


# ---------------------------------------------------------------- rig checks

def find_armature(objs):
    arms = [o for o in objs if o.type == "ARMATURE"]
    if len(arms) != 1:
        raise ValueError(f"a character needs exactly one armature, found {len(arms)}")
    return arms[0]


def skinned_meshes(objs, arm):
    """Meshes deformed by `arm` (Armature modifier or armature parent)."""
    out = []
    for o in objs:
        if o.type != "MESH":
            continue
        if any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers) or (o.parent == arm and o.parent_type in ("ARMATURE", "OBJECT")):
            out.append(o)
    if not out:
        raise ValueError("no mesh is skinned to the armature")
    return out


_PREFIX = re.compile(r"^(mixamorig[:_]|def[-_]|org[-_]|bip0?1[ _]|cc_base_|b_)", re.I)
_SIDE_SUFFIX = re.compile(r"[._ -]?(l|r|left|right)$", re.I)

# canonical (Unity HumanBodyBones name) -> normalised aliases without side; side is handled separately
_ALIASES = {
    "Hips": ["hips", "hip", "pelvis", "root_hips"],
    "Spine": ["spine", "spine01", "spine1", "abdomen"],
    "Chest": ["chest", "spine02", "spine2", "upperbody"],
    "UpperChest": ["upperchest", "spine03", "spine3"],
    "Neck": ["neck", "neck01"],
    "Head": ["head"],
    "Shoulder": ["shoulder", "clavicle", "collar"],
    "UpperArm": ["upperarm", "arm", "uparm"],
    "LowerArm": ["lowerarm", "forearm", "elbow"],
    "Hand": ["hand", "wrist"],
    "UpperLeg": ["upperleg", "upleg", "thigh"],
    "LowerLeg": ["lowerleg", "leg", "calf", "shin", "knee"],
    "Foot": ["foot", "ankle"],
    "Toes": ["toes", "toe", "toebase", "ball"],
}
_SIDED = {"Shoulder", "UpperArm", "LowerArm", "Hand", "UpperLeg", "LowerLeg", "Foot", "Toes"}


def normalize_bone_name(name):
    """'mixamorig:LeftUpLeg' -> ('Left', 'upleg'); 'thigh.L' -> ('Left', 'thigh'); 'Hips' -> (None, 'hips')."""
    n = _PREFIX.sub("", name.strip())
    side = None
    low = n.lower()
    for word, s in (("left", "Left"), ("right", "Right")):
        if low.startswith(word):
            side, n = s, n[len(word):]
            break
    if side is None:
        m = _SIDE_SUFFIX.search(n)
        if m and len(n) > len(m.group(0)):
            tag = m.group(1).lower()
            side = "Left" if tag in ("l", "left") else "Right"
            n = n[: m.start()]
    return side, re.sub(r"[^a-z0-9]", "", n.lower())


def humanoid_map(arm, required):
    """Maps Unity Humanoid bone names to this armature's bones. Returns (map, missing_required)."""
    found = {}
    for b in arm.data.bones:
        side, key = normalize_bone_name(b.name)
        for canon, aliases in _ALIASES.items():
            if key in aliases:
                if canon in _SIDED and side:
                    found.setdefault(side + canon, b.name)
                elif canon not in _SIDED and side is None:
                    found.setdefault(canon, b.name)
                break
    missing = [r for r in required if r not in found]
    return dict(sorted(found.items())), missing


# ---------------------------------------------------------------- mesh / weights

def join_skinned(meshes, arm, name):
    """One skinned mesh (vertex groups and the Armature modifier survive the join)."""
    if len(meshes) > 1:
        pipeline._select_only(meshes)
        bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
    else:
        obj = meshes[0]
    obj.name = obj.data.name = name
    if not any(m.type == "ARMATURE" for m in obj.modifiers):
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
    obj.parent = arm
    return obj


def limit_influences(obj, max_influences):
    """Keeps the strongest `max_influences` weights per vertex and normalises (Unity skins with up to 4 by default)."""
    pipeline._select_only([obj])
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=max_influences)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)


def max_influences(obj):
    return max((sum(1 for g in v.groups if g.weight > 1e-4) for v in obj.data.vertices), default=0)


def unweighted_vertices(obj, bone_names):
    idx = {g.index for g in obj.vertex_groups if g.name in bone_names}
    return sum(1 for v in obj.data.vertices if not any(g.group in idx and g.weight > 1e-4 for g in v.groups))


def character_lods(obj, arm, budgets, count):
    """Decimated LODs that keep the weights. The Armature modifier is lifted off while decimating so the reduction runs on
    the rest mesh, then put back on every LOD."""
    for m in [m for m in obj.modifiers if m.type == "ARMATURE"]:
        obj.modifiers.remove(m)
    lods = pipeline.generate_lods(obj, budgets["lodRatios"], count, budgets["lodMinTris"])
    for lod, _ in lods:
        mod = lod.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        lod.parent = arm
    return lods


# ---------------------------------------------------------------- clips / export

def collect_clips(arm, loop_keywords):
    """Clip metadata: from the builder (characters.py stores it on the armature) or read from the file's actions."""
    meta = {}
    if "ss_clips" in arm.keys():
        for c in json.loads(arm["ss_clips"]):
            meta[c["name"]] = c
    fps = bpy.context.scene.render.fps
    clips = []
    for act in sorted(bpy.data.actions, key=lambda a: a.name):
        if act.users == 0 and not act.use_fake_user:
            continue
        if act.name in meta:
            clips.append(dict(meta[act.name]))
            continue
        start, end = act.frame_range
        loop = any(k in act.name.lower() for k in loop_keywords)
        clips.append({"name": act.name, "frames": int(round(end - start)), "fps": fps, "loop": loop, "speed": None})
    return clips


def export_character_fbx(arm, meshes, path):
    """Armature + skinned meshes + one take per action. No bake_space_transform for armatures (it is experimental for
    animation in Blender's exporter); Unity bakes the axis conversion on import instead (ModelImporter.bakeAxisConversion)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pipeline._select_only([arm] + meshes)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={"ARMATURE", "MESH"},
        apply_unit_scale=True, apply_scale_options="FBX_SCALE_ALL",
        axis_forward="-Z", axis_up="Y", bake_space_transform=False,
        mesh_smooth_type="FACE", use_mesh_modifiers=False, use_tspace=True,
        use_armature_deform_only=True, add_leaf_bones=False, primary_bone_axis="Y", secondary_bone_axis="X",
        armature_nodetype="NULL",
        bake_anim=True, bake_anim_use_all_bones=True, bake_anim_use_nla_strips=False, bake_anim_use_all_actions=True,
        bake_anim_force_startend_keying=True, bake_anim_step=1.0, bake_anim_simplify_factor=0.0,
        path_mode="COPY", embed_textures=False,
    )
    return path


def _bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return lo, hi


# ---------------------------------------------------------------- one character

def process_character(spec, out_dir, budgets, build=None):
    cat = spec["category"]
    rules = budgets["categories"][cat]
    rig = budgets["rig"]
    pipeline.reset_scene()
    bpy.context.scene.render.fps = 24
    if build is not None:
        objs = build()
        src_hash = spec.get("sourceHash", "procedural")
        src_label = spec.get("source", "procedural")
    else:
        objs = pipeline.import_source(spec["source"])
        src_hash = pipeline.sha256_file(spec["source"])
        src_label = spec["source"]
    arm = find_armature(objs)
    meshes = skinned_meshes(objs, arm)
    name = pipeline.asset_name(spec.get("name") or spec.get("source", "Character"), cat, budgets)
    arm.name = name + "_Rig"
    for o in [o for o in objs if o not in meshes and o is not arm]:
        bpy.data.objects.remove(o, do_unlink=True)

    warnings = []
    if any(abs(c - 1.0) > 1e-4 for c in arm.scale) or any(abs(c) > 1e-4 for c in arm.rotation_euler):
        warnings.append("armature had unapplied transforms (applied)")
        pipeline._select_only([arm])
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    obj = join_skinned(meshes, arm, name)
    removed = pipeline.cleanup_mesh(obj)
    if removed:
        warnings.append(f"cleanup removed {removed} vertices")
    made_uv = pipeline.ensure_uvs(obj)
    if made_uv:
        warnings.append("generated UVs: " + "+".join(made_uv))
    for i, slot in enumerate(obj.material_slots):        # keep artist material names that already follow M_*
        if slot.material is None or not slot.material.name.startswith("M_"):
            slot.material = slot.material or bpy.data.materials.new("M_" + name[3:])
            slot.material.name = "M_" + name[3:] + ("" if i == 0 else f"_{i}")
    mats = [s.material.name for s in obj.material_slots]
    shrunk = pipeline.limit_textures(rules["maxTexture"])
    for n, a, b in shrunk:
        warnings.append(f"texture {n} {a[0]}x{a[1]} -> {b[0]}x{b[1]}")

    bone_names = {b.name for b in arm.data.bones}
    limit_influences(obj, rig["maxInfluences"])
    unweighted = unweighted_vertices(obj, bone_names)
    if unweighted:
        warnings.append(f"{unweighted} vertices follow no bone (they will stay in place)")
    hmap, missing = humanoid_map(arm, rig["humanoidRequired"])
    if missing:
        warnings.append("Humanoid bones not found: " + ", ".join(missing))
    if len(bone_names) > rig["maxBones"]:
        warnings.append(f"{len(bone_names)} bones over the budget {rig['maxBones']}")

    lods = character_lods(obj, arm, budgets, rules["lods"])
    if lods[0][1] > rules["maxTrisLod0"]:
        warnings.append(f"LOD0 {lods[0][1]} tris over budget {rules['maxTrisLod0']}")
    clips = collect_clips(arm, rig["loopClipKeywords"])
    for c in clips:   # Blender's FBX writer names each take "<armature>|<action>"; Unity lists clips by take name
        c["take"] = f"{arm.name}|{c['name']}"
    if not clips:
        warnings.append("no animation clips")

    lo, hi = _bounds([l for l, _ in lods[:1]])
    if abs(lo.z) > 0.03:
        warnings.append(f"feet are {lo.z:+.3f} m from the origin (pivot should be at the feet)")
    folder = os.path.join(out_dir, name)
    fbx = export_character_fbx(arm, [l for l, _ in lods], os.path.join(folder, name + ".fbx"))
    entry = {
        "name": name,
        "category": cat,
        "source": src_label.replace("\\", "/"),
        "sourceSha256": src_hash,
        "fbx": f"{name}/{name}.fbx",
        "fbxSha256": pipeline.sha256_file(fbx),
        "lods": [{"level": i, "tris": t} for i, (_, t) in enumerate(lods)],
        "lodScreenHeights": budgets["lodScreenHeights"][: len(lods)],
        "collision": "none",
        "materials": mats,
        "size": [round(hi.x - lo.x, 4), round(hi.z - lo.z, 4), round(hi.y - lo.y, 4)],
        "scale": 1.0,
        "pivot": "bottom-center",
        "lightmapUV": False,
        "rig": {
            "type": "humanoid" if not missing else "generic",
            "bones": len(bone_names),
            "maxInfluences": max_influences(lods[0][0]),
            "humanoidMap": hmap,
            "missing": missing,
        },
        "clips": clips,
        "warnings": warnings,
    }
    if spec.get("preview"):
        pipeline.render_preview([lods[0][0]], spec["preview"])
    return entry
