"""
Tests for the VFX sources (vfx.py). Run:
  blender --background --factory-startup --python test_vfx.py      or      python test_vfx.py   (bpy 5.3)
Builds the FX_ meshes into a temp folder through the normal pipeline, renders tiny flipbooks (few frames, small size)
and checks sheet layout and that one-shot effects grow and fade. The full-size sheets come from `run.py --vfx`.
"""
import json
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
import pipeline  # noqa: E402
import vfx  # noqa: E402

OUT = tempfile.mkdtemp(prefix="ss-vfx-")
BUDGETS = pipeline.load_budgets()
ENTRIES = {}


def setUpModule():
    for name, (build, cat, height) in vfx.VFX_MESHES.items():
        spec = {"name": name, "category": cat, "height": height, "source": f"vfx.py:{name}", "sourceHash": "procedural"}
        e = pipeline.process_asset(spec, OUT, BUDGETS, build=build)
        ENTRIES[e["name"]] = e


def tearDownModule():
    shutil.rmtree(OUT, ignore_errors=True)


def load_rgba(path):
    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1]          # row 0 = top


class Meshes(unittest.TestCase):
    def test_every_mesh_is_built_with_the_fx_prefix_and_budget(self):
        cap = BUDGETS["categories"]["vfx"]["maxTrisLod0"]
        self.assertEqual(sorted(ENTRIES), sorted("FX_" + n for n in vfx.VFX_MESHES))
        for name, e in ENTRIES.items():
            self.assertTrue(os.path.exists(os.path.join(OUT, e["fbx"])), name)
            self.assertEqual(len(e["lods"]), 1, name + ": vfx meshes have no LODs")
            self.assertLessEqual(e["lods"][0]["tris"], cap, name)
            self.assertEqual(e["collision"], "none", name)

    def test_shockwave_ring_uvs_run_inner_to_outer(self):
        pipeline.reset_scene()
        o = vfx.shockwave_ring()[0]
        uv = o.data.uv_layers["UVMap"].data
        for poly in o.data.polygons:
            for li in poly.loop_indices:
                r = o.data.vertices[o.data.loops[li].vertex_index].co.length
                self.assertAlmostEqual(uv[li].uv[1], 0.0 if r < 0.85 else 1.0, places=4)

    def test_muzzle_cone_points_along_plus_z_from_the_pivot(self):
        pipeline.reset_scene()
        o = vfx.muzzle_cone()[0]
        zs = [v.co.z for v in o.data.vertices]
        self.assertAlmostEqual(min(zs), 0.0, places=5)
        self.assertAlmostEqual(max(zs), 0.35, places=5)


class SheetLayout(unittest.TestCase):
    def test_every_sheet_fits_the_unity_rules(self):
        for name, spec in vfx.FLIPBOOKS.items():
            w, h = vfx.sheet_size(spec)
            self.assertLessEqual(max(w, h), vfx.MAX_SHEET, name)
            self.assertEqual(w & (w - 1), 0, name + " width power of two")
            self.assertEqual(h & (h - 1), 0, name + " height power of two")
            self.assertIn(spec["blend"], ("alpha", "additive"), name)
            self.assertTrue(spec["uses"], name + " is used by no effect")

    def test_frames_go_left_to_right_then_down(self):
        spec = {"cols": 8, "rows": 8, "framePx": 128}
        self.assertEqual(vfx.frame_origin(0, spec), (0, 0))
        self.assertEqual(vfx.frame_origin(7, spec), (896, 0))
        self.assertEqual(vfx.frame_origin(8, spec), (0, 128))

    def test_loops_do_not_repeat_the_first_frame(self):
        loop = dict(vfx.FLIPBOOKS["Fire"])
        t = vfx.frame_times(loop)
        self.assertEqual(t[0], 0.0)
        self.assertLess(t[-1], 1.0)
        once = vfx.frame_times(vfx.FLIPBOOKS["Explosion"])
        self.assertEqual(once[-1], 1.0)
        self.assertEqual(vfx.frame_times(vfx.FLIPBOOKS["Glow"]), [0.0])


class Render(unittest.TestCase):
    def _render(self, name, px=32, frames=None, samples=4):
        spec = dict(vfx.FLIPBOOKS[name])
        spec["samples"] = samples
        path = os.path.join(OUT, f"T_FX_{name}.png")
        cov = vfx.render_flipbook(name, spec, path, frame_px=px, frames=frames)
        return path, cov, spec

    def test_glow_is_a_soft_centred_dot(self):
        path, cov, _ = self._render("Glow", px=32)
        a = load_rgba(path)[..., 3]
        self.assertGreater(a[16, 16], 0.9)
        self.assertLess(a[0, 0], 0.05)

    def test_muzzle_variants_land_in_their_own_cells(self):
        path, cov, spec = self._render("MuzzleFlash", px=32)
        a = load_rgba(path)
        self.assertEqual(a.shape[:2], (64, 64))
        for i in range(4):
            x, y = vfx.frame_origin(i, {"cols": 2, "framePx": 32})
            self.assertGreater(a[y + 16, x + 16, 3], 0.8, f"variant {i} has a bright core")
        self.assertFalse(np.allclose(a[0:32, 0:32, 3], a[0:32, 32:64, 3], atol=0.05), "variants differ")

    def test_explosion_grows_then_fades(self):
        # 8 of 64 frames are enough to see the shape of the curve: frames 0..7 of a short test sequence at t = 0..1
        spec = dict(vfx.FLIPBOOKS["Explosion"])
        spec.update(cols=4, rows=2, samples=4)
        path = os.path.join(OUT, "T_FX_ExplosionTest.png")
        cov = vfx.render_flipbook("Explosion", spec, path, frame_px=32)
        self.assertGreater(max(cov), cov[0] * 1.5, f"fireball grows: {cov}")
        self.assertLess(cov[-1], max(cov) * 0.5, f"fades out at the end: {cov}")

    def test_manifest_entry_matches_the_sheet(self):
        path, _, spec = self._render("Glow", px=32)
        e = vfx.manifest_entry("Glow", vfx.FLIPBOOKS["Glow"], path, pipeline.sha256_file(path))
        self.assertEqual(e["texture"], "Flipbooks/T_FX_Glow.png")
        self.assertEqual((e["cols"], e["rows"], e["frames"]), (1, 1, 1))
        self.assertEqual(len(e["sha256"]), 64)
        man = vfx.write_manifest([e], os.path.join(OUT, "vfx-manifest.json"))
        with open(man, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data["schema"], vfx.SCHEMA)
        self.assertIn("FX_ShockwaveRing", data["meshes"])


if __name__ == "__main__":
    result = unittest.main(argv=["test_vfx"], exit=False, verbosity=2).result
    sys.exit(0 if result.wasSuccessful() else 1)
