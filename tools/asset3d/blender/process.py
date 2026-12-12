"""
BIT PARK universal model processor (Blender 5.3 / bpy). One source model (.glb .gltf .fbx .obj .blend) becomes
  <out>/<Name>.glb   for web games (three.js GLTFLoader, model-viewer) - LOD0, skin and every animation clip
  <out>/<Name>.fbx   for Unity - LOD0..n, UCX_ collision for static meshes, armature + one take per clip for characters
  <out>/preview.png  3/4 view for the library page and the approval review
  <out>/report.json  what was done, the measurements, missing clips for the game profile, problems and warnings

It reuses the SPECIAL SOLDIER pipeline (apps/unity-studio/BlenderPipeline~/pipeline.py and rig_pipeline.py: cleanup, pivot,
scale, UVs, materials, texture budget, LODs, collision, Humanoid bone map, weight limit, FBX export) and adds game-type
profiles (profiles.json) and the web GLB with animations.

Run through the library CLI:  node tools/asset3d/cli.mjs process BP-CHR-000001 --profile casual
Directly:  python process.py --source m.glb --out dir --id BP-CHR-000001 --name Knight --category CHR --profile mmorpg
           blender --background --factory-startup --python process.py -- (same arguments)
"""
import argparse
import json
import os
import shutil
import sys
import tempfile

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "apps", "unity-studio", "BlenderPipeline~"))
import pipeline  # noqa: E402
import rig_pipeline  # noqa: E402


def load_profiles():
    """The one profile file (tools/asset3d/profiles.json, bitpark-3d-profiles/1), shared with the CLI and Unity."""
    with open(os.path.join(HERE, "..", "profiles.json"), encoding="utf-8") as f:
        return json.load(f)


def budgets_for(profile_name, profiles, platform):
    """Character budgets come from the profile's per-platform numbers; other categories from budgets.json
    unless the profile overrides them (budgetsByCategory)."""
    budgets = pipeline.load_budgets()
    prof = profiles["characterProfiles"][profile_name]
    if profile_name != "prop":
        ch = dict(budgets["categories"]["character"])
        if platform in prof.get("triangles", {}):
            ch["maxTrisLod0"] = prof["triangles"][platform]
        if platform in prof.get("texture", {}):
            ch["maxTexture"] = prof["texture"][platform]
        if "lods" in prof:
            ch["lods"] = prof["lods"]
        budgets["categories"]["character"] = ch
    for cat, over in prof.get("budgetsByCategory", {}).items():
        budgets["categories"].setdefault(cat, dict(budgets["categories"]["prop"]))
        budgets["categories"][cat] = {**budgets["categories"][cat], **over}
    if "maxBones" in prof:
        budgets["rig"] = {**budgets["rig"], "maxBones": prof["maxBones"]}
    return budgets, prof


def has_armature(source):
    pipeline.reset_scene()
    objs = pipeline.import_source(source)
    arms = [o for o in objs if o.type == "ARMATURE"]
    meshes = [o for o in objs if o.type == "MESH"]
    return len(arms), len(meshes)


def match_clips(clip_names, wanted, aliases):
    """Which profile clips (Idle, Walk, ...) have a source clip, and which are missing."""
    lower = [c.lower() for c in clip_names]
    found, missing = {}, []
    for w in wanted:
        keys = aliases.get(w, [w.lower()])
        hit = next((clip_names[i] for i, c in enumerate(lower) if any(k in c for k in keys)), None)
        if hit:
            found[w] = hit
        else:
            missing.append(w)
    return found, missing


def export_glb_animated(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    pipeline._select_only(objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_animations=True, export_skins=True, export_animation_mode="ACTIONS",
        export_image_format="AUTO", export_apply=False,
    )
    return path


def fit_to_budget(source, max_tris, tmp):
    """Static models over the triangle budget: one collapse-decimate pass to the budget before the normal pipeline."""
    pipeline.reset_scene()
    objs = pipeline.import_source(source)
    meshes = [o for o in objs if o.type == "MESH"]
    obj = pipeline.join_meshes(meshes)
    before = pipeline.triangle_count(obj)
    if before <= max_tris:
        return source, before, before
    mod = obj.modifiers.new("FitBudget", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max_tris / before * 0.98
    pipeline._select_only([obj])
    bpy.ops.object.modifier_apply(modifier=mod.name)
    after = pipeline.triangle_count(obj)
    out = os.path.join(tmp, "fit_" + os.path.splitext(os.path.basename(source))[0] + ".glb")
    pipeline.export_glb([obj], out)
    return out, before, after


def action_fcurves():
    """Every F-curve of every action (Blender 5: layered actions, layers -> strips -> channelbags)."""
    for act in bpy.data.actions:
        for layer in getattr(act, "layers", []):
            for strip in layer.strips:
                for bag in getattr(strip, "channelbags", []):
                    yield from bag.fcurves


def scaled_rig_builder(source, height):
    """rig_pipeline.process_character does not scale characters, so --height is done here: import, scale the top-level
    objects so the skinned mesh is `height` metres tall, scale every translation key by the same factor (apply-scale
    does not touch animation), apply."""
    def build():
        pipeline.reset_scene()
        objs = pipeline.import_source(source)
        bpy.context.view_layer.update()
        arm = rig_pipeline.find_armature(objs)
        zs = [(o.matrix_world @ v.co).z for o in rig_pipeline.skinned_meshes(objs, arm) for v in o.data.vertices]
        h = (max(zs) - min(zs)) if zs else 0.0
        if h <= 0:
            return objs
        k = height / h
        for o in objs:
            if o.parent is None:
                o.scale = [c * k for c in o.scale]
                o.location = [c * k for c in o.location]
        for fc in action_fcurves():              # bone/object translation keys scale with the model
            if fc.data_path.endswith("location"):
                for kp in fc.keyframe_points:
                    kp.co.y *= k
                    kp.handle_left.y *= k
                    kp.handle_right.y *= k
        bpy.context.view_layer.update()
        pipeline._select_only(objs)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        return objs
    return build


def lod0_objects():
    return [o for o in bpy.data.objects if o.type == "MESH" and o.name.endswith("_LOD0")]


def run(args):
    profiles = load_profiles()
    if args.profile not in profiles["characterProfiles"]:
        raise SystemExit(f"unknown profile {args.profile} ({', '.join(profiles['characterProfiles'])})")
    platform = args.platform or profiles.get("defaultPlatform", "pc")
    if platform not in profiles["platforms"]:
        raise SystemExit(f"unknown platform {platform} ({', '.join(profiles['platforms'])})")
    budgets, prof = budgets_for(args.profile, profiles, platform)
    args.platform_used = platform
    cat = profiles["categoryMap"].get(args.category, "prop")
    n_arm, n_mesh = has_armature(args.source)
    problems, warnings = [], []
    if n_mesh == 0:
        problems.append("the source has no mesh")
        return finish(args, None, None, None, 0, {"type": "none", "bones": 0, "humanoidMissing": []}, [], problems, warnings, budgets, cat)
    rigged = n_arm == 1
    if n_arm > 1:
        warnings.append(f"{n_arm} armatures: processed as a static mesh (one armature per character)")
    if cat == "character" and not rigged:
        cat = profiles["staticFallback"]["character"]
        warnings.append("no armature: processed as a static model (rig it with Tripo auto-rig or in Blender before animating)")

    tmp = tempfile.mkdtemp(prefix="bp3d_")
    preview = os.path.join(tmp, "preview.png") if not args.no_preview else None
    spec = {"source": args.source, "category": cat, "name": args.name, "preview": preview}
    if args.height:
        spec["height"] = args.height
    clips = []
    if rigged:
        build = scaled_rig_builder(args.source, args.height) if args.height else None
        if build:
            spec["sourceHash"] = pipeline.sha256_file(args.source)
        entry = rig_pipeline.process_character(spec, tmp, budgets, build=build)
        name = entry["name"]
        arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
        glb_tmp = export_glb_animated([arm] + lod0_objects(), os.path.join(tmp, name, name + ".glb"))
        rig = entry["rig"]
        clips = [c["name"] for c in entry["clips"]]
        rig_info = {"type": rig["type"], "bones": rig["bones"], "humanoidMissing": rig["missing"], "maxInfluences": rig["maxInfluences"]}
        if prof.get("rig") == "humanoid" and args.category in ("CHR", "NPC") and rig["missing"]:
            problems.append("profile needs a Unity Humanoid rig; missing bones: " + ", ".join(rig["missing"]))
    else:
        spec["glb"] = True
        if args.fit_budget:
            fitted, before, after = fit_to_budget(args.source, budgets["categories"][cat]["maxTrisLod0"], tmp)
            if fitted != args.source:
                spec["source"] = fitted
                warnings.append(f"decimated to the {args.profile} budget: {before} -> {after} tris (--fit-budget)")
        entry = pipeline.process_asset(spec, tmp, budgets)
        name = entry["name"]
        glb_tmp = os.path.join(tmp, entry["glb"])
        rig_info = {"type": "none", "bones": 0, "humanoidMissing": []}
    warnings += entry["warnings"]

    rules = budgets["categories"][cat]
    if entry["lods"][0]["tris"] > rules["maxTrisLod0"] * 2:
        problems.append(f"LOD0 {entry['lods'][0]['tris']} tris is more than twice the {args.profile} budget {rules['maxTrisLod0']}")

    hm = prof.get("heightM")
    if hm and cat == "character" and entry.get("size"):
        h = entry["size"][1]
        if not (hm[0] <= h <= hm[1]):
            problems.append(f"height {h:.2f} m is outside the {args.profile} range {hm[0]}-{hm[1]} m (scale it with --height)")

    wanted = prof.get("requiredClips", []) if args.category in ("CHR", "MON", "NPC", "PET", "MNT") else prof.get("weaponClips", []) if args.category == "WPN" else []
    found, missing = match_clips(clips, wanted, profiles["clipAliases"])
    if missing:
        warnings.append(f"{args.profile} profile clips missing: {', '.join(missing)}")

    os.makedirs(args.out, exist_ok=True)
    fbx = os.path.join(args.out, name + ".fbx")
    glb = os.path.join(args.out, name + ".glb")
    shutil.copyfile(os.path.join(tmp, entry["fbx"]), fbx)
    shutil.copyfile(glb_tmp, glb)
    prev = None
    if preview and os.path.exists(preview):
        prev = os.path.join(args.out, "preview.png")
        shutil.copyfile(preview, prev)
    shutil.rmtree(tmp, ignore_errors=True)
    result = finish(args, name, glb, fbx, len(entry["lods"]), rig_info, clips, problems, warnings, budgets, cat,
                    extra={"lodTris": [l["tris"] for l in entry["lods"]], "materials": entry["materials"], "sizeUnity": entry["size"],
                           "collision": entry["collision"], "clipMap": found, "clipsMissing": missing, "preview": prev})
    return result


def finish(args, name, glb, fbx, lods, rig, clips, problems, warnings, budgets, cat, extra=None):
    rep = {
        "schema": "bp-asset-process/1",
        "id": args.id,
        "profile": args.profile,
        "platform": getattr(args, "platform_used", None),
        "pipelineCategory": cat,
        "blender": bpy.app.version_string,
        "source": os.path.basename(args.source),
        "sourceSha256": pipeline.sha256_file(args.source),
        "glb": os.path.basename(glb) if glb else None,
        "fbx": os.path.basename(fbx) if fbx else None,
        "lods": lods,
        "rig": rig,
        "clips": clips,
        "budget": {k: budgets["categories"].get(cat, {}).get(k) for k in ("maxTrisLod0", "maxTexture", "lods")},
        "problems": problems,
        "warnings": warnings,
    }
    if extra:
        if extra.get("preview"):
            extra["preview"] = os.path.basename(extra["preview"])
        rep.update(extra)
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "report.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(rep, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(json.dumps({k: rep[k] for k in ("id", "glb", "lods", "problems")}))
    return rep


def main(argv=None):
    if argv is None:
        argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--source", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--id", default="BP-TMP-000000")
    p.add_argument("--name", required=True)
    p.add_argument("--category", required=True)
    p.add_argument("--profile", default="prop")
    p.add_argument("--platform", default=None, help="pc | mobile | web (default: profiles.json defaultPlatform)")
    p.add_argument("--height", type=float, default=None)
    p.add_argument("--no-preview", action="store_true")
    p.add_argument("--fit-budget", action="store_true", help="decimate static models that are over the triangle budget")
    args = p.parse_args(argv)
    args.source = os.path.abspath(args.source)
    args.out = os.path.abspath(args.out)
    return run(args)


if __name__ == "__main__":
    main()
