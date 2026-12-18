"""
Tests for tools/asset3d/blender/process.py with real Blender I/O (bpy 5.3):
OBJ, GLB (skinned + animated) and FBX sources, game profiles, missing clips, the triangle budget and --fit-budget.
Run:  python tools/asset3d/blender/test_process.py      (or blender --background --python ... )
"""
import json
import os
import shutil
import sys
import tempfile
import unittest

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import process  # noqa: E402
import preview  # noqa: E402
import pipeline  # noqa: E402  (added to sys.path by process)


def make_obj(path, subdiv=0):
    pipeline.reset_scene()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.5)
    o = bpy.context.active_object
    if subdiv:
        m = o.modifiers.new("S", "SUBSURF")
        m.levels = subdiv
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.wm.obj_export(filepath=path, export_selected_objects=False, export_materials=False)
    return path


def make_rigged_glb(path, clips=("Idle", "Walk")):
    """A two-bone armature with a skinned box and in-place clips, exported as GLB."""
    pipeline.reset_scene()
    bpy.ops.object.armature_add(location=(0, 0, 0))
    arm = bpy.context.active_object
    arm.name = "Rig"
    bpy.ops.object.mode_set(mode="EDIT")
    b0 = arm.data.edit_bones[0]
    b0.name, b0.head, b0.tail = "Hips", (0, 0, 0.5), (0, 0, 1.0)
    b1 = arm.data.edit_bones.new("Head")
    b1.head, b1.tail, b1.parent = (0, 0, 1.0), (0, 0, 1.5), b0
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0.75))
    body = bpy.context.active_object
    body.scale = (0.4, 0.3, 0.75)
    bpy.ops.object.transform_apply(scale=True)
    for b in ("Hips", "Head"):
        g = body.vertex_groups.new(name=b)
        g.add([v.index for v in body.data.vertices if (v.co.z > 0.75) == (b == "Head")], 1.0, "REPLACE")
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    body.parent = arm
    arm.animation_data_create()
    for i, name in enumerate(clips):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        pb = arm.pose.bones["Head"]
        for f, ang in ((1, 0.0), (12, 0.3 + i * 0.1), (24, 0.0)):
            pb.rotation_quaternion = (1.0, ang, 0.0, 0.0)
            pb.keyframe_insert("rotation_quaternion", frame=f)
    arm.animation_data.action = None
    pipeline._select_only([arm, body])
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_animations=True, export_animation_mode="ACTIONS")
    return path


def run(source, out, category, profile, name="TestAsset", fit=False, extra=()):
    argv = ["--source", source, "--out", out, "--name", name, "--category", category, "--profile", profile, "--no-preview", *extra]
    if fit:
        argv.append("--fit-budget")
    return process.main(argv)


class ProcessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="bp3d_test_")

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def out(self, name):
        return os.path.join(self.tmp, name)

    def test_obj_prop_gives_glb_fbx_lods_and_report(self):
        src = make_obj(self.out("ball.obj"))
        rep = run(src, self.out("ball"), "PRP", "prop", name="Ball")
        self.assertEqual(rep["problems"], [])
        self.assertTrue(os.path.exists(os.path.join(self.out("ball"), "SM_Ball.glb")))
        self.assertTrue(os.path.exists(os.path.join(self.out("ball"), "SM_Ball.fbx")))
        self.assertGreaterEqual(rep["lods"], 2)
        self.assertEqual(rep["rig"]["type"], "none")
        with open(os.path.join(self.out("ball"), "report.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["schema"], "bp-asset-process/1")
        # pivot at the feet, real size kept (1 m sphere)
        pipeline.reset_scene()
        objs = pipeline.import_source(os.path.join(self.out("ball"), "SM_Ball.glb"))
        m = [o for o in objs if o.type == "MESH"][0]
        zs = [(m.matrix_world @ v.co).z for v in m.data.vertices]
        self.assertAlmostEqual(min(zs), 0.0, places=3)
        self.assertAlmostEqual(max(zs), 1.0, places=2)

    def test_rigged_glb_keeps_skin_and_clips_and_reports_missing_profile_clips(self):
        src = make_rigged_glb(self.out("hero.glb"))
        rep = run(src, self.out("hero"), "CHR", "casual", name="Hero")
        self.assertIn(rep["rig"]["type"], ("generic", "humanoid"))
        self.assertEqual(rep["rig"]["bones"], 2)
        self.assertEqual(sorted(rep["clips"]), ["Idle", "Walk"])
        self.assertEqual(rep["clipMap"]["Move"], "Walk")
        self.assertEqual(sorted(rep["clipsMissing"]), ["Celebrate", "Emote", "Jump"])
        self.assertTrue(any("clips missing" in w for w in rep["warnings"]))
        self.assertEqual(rep["problems"], [], "a generic monster-style rig is fine for the casual profile")
        # the web GLB still has the armature and both clips
        pipeline.reset_scene()
        objs = pipeline.import_source(os.path.join(self.out("hero"), rep["glb"]))
        self.assertEqual(len([o for o in objs if o.type == "ARMATURE"]), 1)
        self.assertTrue({"Idle", "Walk"} <= {a.name.split("|")[-1] for a in bpy.data.actions} or len(bpy.data.actions) >= 2)

    def test_mmorpg_profile_needs_humanoid_bones_for_player_characters(self):
        src = make_rigged_glb(self.out("knight.glb"))
        rep = run(src, self.out("knight"), "CHR", "mmorpg", name="Knight")
        self.assertTrue(any("Humanoid" in p for p in rep["problems"]))
        rep = run(src, self.out("slime"), "MON", "mmorpg", name="Slime")   # monsters may use a Generic rig
        self.assertFalse(any("Humanoid" in p for p in rep["problems"]))

    def test_character_height_outside_profile_range_is_a_problem_until_scaled(self):
        src = make_rigged_glb(self.out("tall.glb"))
        rep = run(src, self.out("tall"), "CHR", "casual", name="Tall", extra=("--height", "40"))
        self.assertTrue(any("outside the casual range" in p for p in rep["problems"]))
        rep = run(src, self.out("tall2"), "CHR", "casual", name="Tall2", extra=("--height", "1.2"))
        self.assertFalse(any("range" in p for p in rep["problems"]))

    def test_height_scales_the_rig_and_its_translation_keys(self):
        src = make_rigged_glb(self.out("move.glb"))
        pipeline.reset_scene()
        objs = pipeline.import_source(src)
        arm = next(o for o in objs if o.type == "ARMATURE")
        act = bpy.data.actions.new("Run")
        arm.animation_data_create()
        arm.animation_data.action = act
        arm.pose.bones["Hips"].location = (0, 1.0, 0)
        arm.pose.bones["Hips"].keyframe_insert("location", frame=1)
        pipeline._select_only(objs)
        moving = self.out("move2.glb")
        bpy.ops.export_scene.gltf(filepath=moving, export_format="GLB", use_selection=True, export_animations=True, export_animation_mode="ACTIONS")

        def hips_z(path, clip):
            pipeline.reset_scene()
            arm = next(o for o in pipeline.import_source(path) if o.type == "ARMATURE")
            a = next(a for a in bpy.data.actions if a.name.endswith(clip))
            arm.animation_data.action = a
            if a.slots:
                arm.animation_data.action_slot = a.slots[0]
            bpy.context.scene.frame_set(1)
            bpy.context.view_layer.update()
            return (arm.matrix_world @ arm.pose.bones["Hips"].head).z

        before = hips_z(moving, "Idle"), hips_z(moving, "Run")
        rep = run(moving, self.out("move"), "CHR", "casual", name="Move", extra=("--height", "1.5"))   # 0.75 m -> 1.5 m
        self.assertAlmostEqual(rep["sizeUnity"][1], 1.5, places=2)
        after = hips_z(os.path.join(self.out("move"), rep["glb"]), "Idle"), hips_z(os.path.join(self.out("move"), rep["glb"]), "Run")
        self.assertAlmostEqual(after[0], before[0] * 2, places=2)
        self.assertAlmostEqual(after[1], before[1] * 2, places=2)

    def test_platform_picks_the_profile_budget(self):
        src = make_obj(self.out("ball4.obj"))
        rep = run(src, self.out("ball4"), "CHR", "casual", name="Ball4", extra=("--platform", "mobile"))
        self.assertEqual(rep["platform"], "mobile")
        self.assertEqual(rep["pipelineCategory"], "hero")   # no armature: static fallback, shared budgets
        rig = make_rigged_glb(self.out("mob.glb"))
        rep = run(rig, self.out("mob"), "CHR", "casual", name="Mob", extra=("--platform", "mobile"))
        self.assertEqual(rep["budget"]["maxTrisLod0"], 4000)
        self.assertEqual(rep["budget"]["maxTexture"], 512)

    def test_fbx_source_round_trip(self):
        src = make_obj(self.out("ball2.obj"))
        rep = run(src, self.out("ball2"), "PRP", "prop", name="Ball2")
        fbx = os.path.join(self.out("ball2"), rep["fbx"])
        rep2 = run(fbx, self.out("ball3"), "PRP", "prop", name="Ball3")
        self.assertEqual(rep2["problems"], [])
        self.assertTrue(os.path.exists(os.path.join(self.out("ball3"), "SM_Ball3.glb")))

    def test_budget_blocks_then_fit_budget_decimates(self):
        src = make_obj(self.out("dense.obj"), subdiv=2)   # ~16k triangles
        rep = run(src, self.out("dense"), "PRP", "casual", name="Dense")   # casual prop budget 2000
        self.assertTrue(any("more than twice" in p for p in rep["problems"]))
        rep = run(src, self.out("dense_fit"), "PRP", "casual", name="DenseFit", fit=True)
        self.assertEqual(rep["problems"], [])
        self.assertLessEqual(rep["lodTris"][0], 2000)
        self.assertTrue(any("--fit-budget" in w for w in rep["warnings"]))

    def test_preview_reports_draw_calls_and_texture_size(self):
        """Two materials on one mesh = two draw calls; the textured one samples a 64x32 image."""
        pipeline.reset_scene()
        bpy.ops.mesh.primitive_cube_add(size=1)
        cube = bpy.context.active_object
        img = bpy.data.images.new("Tex64", 64, 32)
        img.filepath_raw = self.out("tex64.png")
        img.file_format = "PNG"
        img.save()
        plain = bpy.data.materials.new("Plain")
        textured = bpy.data.materials.new("Textured")
        textured.use_nodes = True
        node = textured.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = img
        textured.node_tree.links.new(node.outputs["Color"], textured.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        cube.data.materials.append(plain)
        cube.data.materials.append(textured)
        for i, poly in enumerate(cube.data.polygons):
            poly.material_index = i % 2
        path = self.out("two_mats.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB")
        import contextlib, io
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            preview.main(["--source", path, "--out", self.out("two_mats.png"), "--size", "64"])
        line = next(l for l in buf.getvalue().splitlines() if l.startswith("BP3D_STATS "))
        stats = json.loads(line[len("BP3D_STATS "):])
        self.assertEqual(stats["drawCalls"], 2)
        self.assertEqual(stats["textures"], 1)
        self.assertEqual(stats["maxTextureSize"], 64)

    def test_no_mesh_is_a_problem(self):
        pipeline.reset_scene()
        bpy.ops.object.empty_add()
        path = self.out("empty.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB")
        rep = run(path, self.out("empty"), "PRP", "prop", name="Empty")
        self.assertIn("the source has no mesh", rep["problems"])


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]] + (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []), verbosity=1)
