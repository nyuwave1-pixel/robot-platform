"""
Tests for the Blender -> Unity pipeline. Run:
  blender --background --factory-startup --python test_pipeline.py      or      python test_pipeline.py   (bpy 5.3)
Builds the samples into a temp folder, re-imports the FBX files and checks what Unity will see.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import bmesh  # noqa: E402
import pipeline  # noqa: E402
import samples  # noqa: E402
import characters  # noqa: E402
import rig_pipeline  # noqa: E402

OUT = tempfile.mkdtemp(prefix="ss-pipeline-")
BUDGETS = pipeline.load_budgets()


def setUpModule():
    entries = []
    for name, (build, cat, height) in samples.SAMPLES.items():
        spec = {"name": name, "category": cat, "height": height, "source": f"samples.py:{name}", "sourceHash": "procedural"}
        entries.append(pipeline.process_asset(spec, OUT, BUDGETS, build=build))
    for name, (build, cat, height) in characters.CHARACTERS.items():
        spec = {"name": name, "category": cat, "source": f"characters.py:{name}", "sourceHash": "procedural"}
        entries.append(rig_pipeline.process_character(spec, OUT, BUDGETS, build=build))
    pipeline.write_manifest(entries, OUT)


def tearDownModule():
    shutil.rmtree(OUT, ignore_errors=True)


def manifest():
    with open(os.path.join(OUT, "pipeline-manifest.json"), encoding="utf-8") as f:
        return json.load(f)


def reimport(entry):
    pipeline.reset_scene()
    bpy.ops.import_scene.fbx(filepath=os.path.join(OUT, entry["fbx"]))
    return {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}


def props():
    return [e for e in manifest()["assets"] if e["category"] != "character"]


def character(name="SK_Operator"):
    return next(e for e in manifest()["assets"] if e["name"] == name)


class Naming(unittest.TestCase):
    def test_pascal_case_with_category_prefix(self):
        self.assertEqual(pipeline.asset_name("old wooden-crate.fbx", "prop", BUDGETS), "SM_OldWoodenCrate")
        self.assertEqual(pipeline.asset_name("SM_Barrel", "prop", BUDGETS), "SM_Barrel")
        self.assertEqual(pipeline.asset_name("soldier_body.glb", "character", BUDGETS), "SK_SoldierBody")
        self.assertEqual(pipeline.asset_name("dust puff", "vfx", BUDGETS), "FX_DustPuff")


class Manifest(unittest.TestCase):
    def test_schema_and_sorted_entries(self):
        m = manifest()
        self.assertEqual(m["schema"], "ss-asset-manifest/1")
        names = [e["name"] for e in m["assets"]]
        self.assertEqual(names, sorted(names))
        self.assertEqual(len(names), len(samples.SAMPLES) + len(characters.CHARACTERS))

    def test_hash_matches_file(self):
        for e in manifest()["assets"]:
            self.assertEqual(pipeline.sha256_file(os.path.join(OUT, e["fbx"])), e["fbxSha256"], e["name"])

    def test_lods_shrink_and_respect_budget(self):
        for e in manifest()["assets"]:
            rules = BUDGETS["categories"][e["category"]]
            tris = [l["tris"] for l in e["lods"]]
            self.assertLessEqual(tris[0], rules["maxTrisLod0"], e["name"])
            self.assertLessEqual(len(tris), rules["lods"], e["name"])
            for a, b in zip(tris, tris[1:]):
                self.assertLess(b, a * 0.86, f"{e['name']} LOD {tris}")
            self.assertEqual(len(e["lodScreenHeights"]), len(tris))

    def test_no_ngons_left_and_lightmap_uv(self):
        for e in props():
            self.assertTrue(e["lightmapUV"], e["name"])
            self.assertFalse(any("n-gon" in w for w in e["warnings"]), e["warnings"])


class FbxForUnity(unittest.TestCase):
    def test_lod_and_collision_names(self):
        for e in props():
            objs = reimport(e)
            for i in range(len(e["lods"])):
                self.assertIn(f"{e['name']}_LOD{i}", objs, e["name"])
            has_ucx = any(n.startswith("UCX_" + e["name"]) for n in objs)
            self.assertEqual(has_ucx, e["collision"] == "convex", e["name"])

    def test_pivot_bottom_center_and_size(self):
        for e in props():
            objs = reimport(e)
            lod0 = objs[e["name"] + "_LOD0"]
            ws = [lod0.matrix_world @ v.co for v in lod0.data.vertices]
            # imported back into Blender (Z up): bottom at 0, centred on X/Y
            self.assertAlmostEqual(min(w.z for w in ws), 0.0, places=3)
            self.assertAlmostEqual((min(w.x for w in ws) + max(w.x for w in ws)) / 2, 0.0, places=3)
            self.assertAlmostEqual((min(w.y for w in ws) + max(w.y for w in ws)) / 2, 0.0, places=3)
            self.assertAlmostEqual(max(w.z for w in ws), e["size"][1], places=2, msg=e["name"])

    def test_unit_scale_one(self):
        for e in props():
            objs = reimport(e)
            lod0 = objs[e["name"] + "_LOD0"]
            for c in lod0.matrix_world.to_scale():
                self.assertAlmostEqual(abs(c), 1.0, places=3)

    def test_height_normalised(self):
        e = next(x for x in manifest()["assets"] if x["name"] == "SM_BasaltRock")
        self.assertAlmostEqual(e["size"][1], 1.1, places=3)


class Characters(unittest.TestCase):
    """Rigged characters: what Unity's Humanoid importer and the Animator builder rely on."""

    def test_rig_is_humanoid_with_every_required_bone(self):
        e = character()
        self.assertEqual(e["rig"]["type"], "humanoid")
        self.assertEqual(e["rig"]["missing"], [])
        for b in BUDGETS["rig"]["humanoidRequired"]:
            self.assertIn(b, e["rig"]["humanoidMap"])
        self.assertLessEqual(e["rig"]["bones"], BUDGETS["rig"]["maxBones"])
        self.assertLessEqual(e["rig"]["maxInfluences"], BUDGETS["rig"]["maxInfluences"])

    def test_fbx_has_armature_skinned_lods_and_one_take_per_clip(self):
        e = character()
        reimport(e)
        arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
        self.assertEqual(len(arms), 1)
        self.assertEqual(len(arms[0].data.bones), e["rig"]["bones"])
        for i in range(len(e["lods"])):
            lod = bpy.context.scene.objects[f"{e['name']}_LOD{i}"]
            self.assertTrue(any(m.type == "ARMATURE" and m.object == arms[0] for m in lod.modifiers), lod.name)
            groups = {g.name for g in lod.vertex_groups}
            self.assertTrue(set(e["rig"]["humanoidMap"].values()) <= groups, lod.name)
        takes = {a.name.split("|")[-1]: a for a in bpy.data.actions}
        for c in e["clips"]:
            self.assertIn(c["name"], takes)
            self.assertEqual(c["take"], f"{e['name']}_Rig|{c['name']}")
            start, end = takes[c["name"]].frame_range
            self.assertEqual(int(round(end - start)), c["frames"], c["name"])

    def test_every_vertex_is_weighted_and_feet_at_origin(self):
        e = character()
        self.assertFalse(any("follow no bone" in w for w in e["warnings"]), e["warnings"])
        self.assertFalse(any("feet are" in w for w in e["warnings"]), e["warnings"])
        self.assertAlmostEqual(e["size"][1], 1.82, delta=0.05)

    def test_loops_are_seamless(self):
        """First and last key of every looping clip are the same pose (no pop when Unity wraps the clip)."""
        pipeline.reset_scene()
        arm, _ = characters.build_operator()
        for c in json.loads(arm["ss_clips"]):
            act = bpy.data.actions[c["name"]]
            arm.animation_data.action = act
            poses = []
            for f in (1, c["frames"] + 1):
                bpy.context.scene.frame_set(f)
                poses.append({pb.name: pb.matrix.copy() for pb in arm.pose.bones})
            for n in poses[0]:
                diff = max(abs(a - b) for ra, rb in zip(poses[0][n], poses[1][n]) for a, b in zip(ra, rb))
                self.assertLess(diff, 1e-4, f"{c['name']} {n}")

    def test_stride_matches_speed(self):
        """Thigh swing covers the ground the game moves the character over: 4 * L * sin(a) == speed * cycle."""
        for name, (frames, _, speed) in characters.CLIPS.items():
            a = characters.stride_swing(speed, frames)
            if speed == 0:
                self.assertEqual(a, 0.0)
                continue
            if a < 48.0:  # not capped
                import math
                self.assertAlmostEqual(4 * characters.LEG * math.sin(math.radians(a)), speed * frames / characters.FPS, places=4)

    def test_bone_name_aliases(self):
        n = rig_pipeline.normalize_bone_name
        self.assertEqual(n("mixamorig:LeftUpLeg"), ("Left", "upleg"))
        self.assertEqual(n("thigh.L"), ("Left", "thigh"))
        self.assertEqual(n("calf_r"), ("Right", "calf"))
        self.assertEqual(n("Hips"), (None, "hips"))
        self.assertEqual(n("DEF-forearm.R"), ("Right", "forearm"))

    def test_missing_bones_make_a_generic_rig(self):
        pipeline.reset_scene()
        arm, mesh = characters.build_operator()
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="EDIT")
        arm.data.edit_bones.remove(arm.data.edit_bones["LeftHand"])
        bpy.ops.object.mode_set(mode="OBJECT")
        _, missing = rig_pipeline.humanoid_map(arm, BUDGETS["rig"]["humanoidRequired"])
        self.assertEqual(missing, ["LeftHand"])


class CleanupAndValidate(unittest.TestCase):
    def test_validate_reports_and_cleanup_fixes(self):
        pipeline.reset_scene()
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, segments=8, radius=1)      # one 8-gon
        bm.verts.new((5, 5, 5))                                              # loose vertex
        bmesh.ops.create_cube(bm, size=1)
        me = bpy.data.meshes.new("t")
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new("t", me)
        bpy.context.scene.collection.objects.link(o)
        o.scale = (2, 2, 2)
        r = pipeline.validate_mesh(o)
        self.assertEqual(r["ngons"], 1)
        self.assertEqual(r["looseVerts"], 1)
        self.assertTrue(r["unappliedScale"])
        pipeline.apply_transforms(o)
        pipeline.cleanup_mesh(o)
        r = pipeline.validate_mesh(o)
        self.assertEqual((r["ngons"], r["looseVerts"], r["unappliedScale"]), (0, 0, False))

    def test_touching_parts_stay_separate(self):
        """Two cubes sharing a face position must not be welded (that flips normals on kit pieces)."""
        pipeline.reset_scene()
        bm = bmesh.new()
        for x in (0, 1):
            r = bmesh.ops.create_cube(bm, size=1)
            bmesh.ops.translate(bm, verts=r["verts"], vec=(x, 0, 0))
        me = bpy.data.meshes.new("t")
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new("t", me)
        bpy.context.scene.collection.objects.link(o)
        self.assertEqual(pipeline.cleanup_mesh(o), 0)
        self.assertEqual(pipeline.validate_mesh(o)["nonManifoldEdges"], 0)

    def test_texture_budget(self):
        pipeline.reset_scene()
        img = bpy.data.images.new("big", 4096, 2048)
        changed = pipeline.limit_textures(1024)
        self.assertEqual(changed[0][0], "big")
        self.assertEqual(list(img.size), [1024, 512])


class Incremental(unittest.TestCase):
    def test_second_run_skips_and_edit_forces_rebuild(self):
        out = tempfile.mkdtemp(prefix="ss-pipeline-run-")
        try:
            cmd = [sys.executable, os.path.join(HERE, "run.py"), "--samples", "--out", out]
            if "blender" in os.path.basename(sys.executable).lower():  # running inside Blender: use the same binary
                cmd = [sys.executable, "--background", "--factory-startup", "--python", os.path.join(HERE, "run.py"), "--", "--samples", "--out", out]
            first = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
            self.assertIn(f"built {len(samples.SAMPLES)}, unchanged 0, failed 0", first.stdout, first.stdout + first.stderr)
            second = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
            self.assertIn(f"built 0, unchanged {len(samples.SAMPLES)}, failed 0", second.stdout)
            with open(os.path.join(out, "SM_SteelDrum", "SM_SteelDrum.fbx"), "ab") as f:  # hand edit in the export
                f.write(b"\0")
            third = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
            self.assertIn(f"built 1, unchanged {len(samples.SAMPLES) - 1}, failed 0", third.stdout)
        finally:
            shutil.rmtree(out, ignore_errors=True)


if __name__ == "__main__":
    argv = [sys.argv[0]] + (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    result = unittest.main(argv=argv, exit=False, verbosity=2).result
    if not result.wasSuccessful():
        sys.exit(1)
