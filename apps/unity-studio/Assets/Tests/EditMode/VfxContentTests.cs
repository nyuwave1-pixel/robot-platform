using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Blender VFX sources (vfx-manifest.json, FX_ meshes) and the recipes that turn registry ids into effects.</summary>
    public class VfxContentTests
    {
        static string ProjectDir
        {
            get
            {
#if UNITY_5_3_OR_NEWER
                return Path.GetFullPath(Path.Combine(UnityEngine.Application.dataPath, ".."));
#else
                for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
                    if (Directory.Exists(Path.Combine(d.FullName, "Assets", "Scripts", "Core"))) return d.FullName;
                throw new DirectoryNotFoundException("apps/unity-studio not found above " + AppContext.BaseDirectory);
#endif
            }
        }

        static VfxManifest Manifest => VfxManifest.Parse(File.ReadAllText(Path.Combine(ProjectDir, FlipbookRules.ManifestPath)));

        // ------------------------------------------------------------- flipbook math

        static FlipbookInfo Grid(int cols, int rows, float fps = 30f, bool loop = false) =>
            new FlipbookInfo { Name = "T", Texture = "Flipbooks/T_FX_T.png", Cols = cols, Rows = rows, Frames = cols * rows, FramePx = 128,
                               Width = cols * 128, Height = rows * 128, Fps = fps, Loop = loop };

        [Test]
        public void FrameZeroIsTopLeftAndRowsGoDown()
        {
            var f = Grid(8, 8);
            var a = f.FrameUv(0);
            Assert.AreEqual(0f, a.x, 1e-6); Assert.AreEqual(0.875f, a.y, 1e-6); Assert.AreEqual(0.125f, a.w, 1e-6);
            var b = f.FrameUv(9);                                   // second row, second column
            Assert.AreEqual(0.125f, b.x, 1e-6); Assert.AreEqual(0.75f, b.y, 1e-6);
            var last = f.FrameUv(63);
            Assert.AreEqual(0.875f, last.x, 1e-6); Assert.AreEqual(0f, last.y, 1e-6);
            Assert.Throws<ArgumentOutOfRangeException>(() => f.FrameUv(64));
        }

        [Test]
        public void OneShotsHoldTheLastFrameAndLoopsWrap()
        {
            var once = Grid(8, 8, 32f);
            Assert.AreEqual(0, once.FrameAt(0f));
            Assert.AreEqual(32, once.FrameAt(1f));
            Assert.AreEqual(63, once.FrameAt(10f));
            Assert.AreEqual(2f, once.Duration, 1e-6);
            var loop = Grid(8, 8, 32f, true);
            Assert.AreEqual(0, loop.FrameAt(2f));
            Assert.AreEqual(5, loop.FrameAt(2f + 5f / 32f + 1e-4f));
            Assert.AreEqual(0, Grid(2, 2, 0f).FrameAt(3f), "fps 0 = a still (random variant), never plays");
        }

        [Test]
        public void SheetRulesCatchBadGrids()
        {
            Assert.IsEmpty(FlipbookRules.Check(Grid(8, 8)));
            var bad = Grid(8, 8); bad.Width = 1000;
            Assert.IsNotEmpty(FlipbookRules.Check(bad));
            Assert.IsNotEmpty(FlipbookRules.Check(Grid(32, 32)), "4096 px is over the 2048 cap");
            Assert.IsTrue(FlipbookRules.IsFlipbook("Assets/_Project/Art/VFX/Flipbooks/T_FX_Smoke.png"));
            Assert.IsFalse(FlipbookRules.IsFlipbook("Assets/_Project/Art/Pipeline/FX_DebrisRock/FX_DebrisRock.fbx"));
        }

        [Test]
        public void ManifestRejectsAnotherSchema()
        {
            Assert.Throws<FormatException>(() => VfxManifest.Parse("{\"schema\":\"ss-asset-manifest/1\"}"));
        }

        // ------------------------------------------------------------- committed Blender output

        [Test]
        public void CommittedManifestIsValidAndItsFilesExist()
        {
            var m = Manifest;
            CollectionAssert.IsSubsetOf(new[] { "Explosion", "Smoke", "Fire", "MuzzleFlash", "Glow" }, m.Flipbooks.Keys.ToList());
            foreach (var f in m.Flipbooks.Values)
            {
                CollectionAssert.IsEmpty(FlipbookRules.Check(f), f.Name);
                Assert.IsTrue(File.Exists(Path.Combine(ProjectDir, "Assets/_Project/Art/VFX", f.Texture)), f.Texture);
                Assert.AreEqual(64, f.Sha256.Length, f.Name + " sha256");
            }
            foreach (var mesh in m.Meshes)
                Assert.IsTrue(File.Exists(Path.Combine(ProjectDir, "Assets/_Project/Art/Pipeline", mesh, mesh + ".fbx")), mesh);
        }

        [Test]
        public void ManifestUsesMatchTheRecipes()
        {
            // Both ways, all at once: every sheet a recipe reads lists that recipe, and no sheet lists a recipe that does not read it.
            var m = Manifest;
            var want = new Dictionary<string, HashSet<string>>();
            foreach (var r in VfxRecipes.All(VfxRegistry.Default()))
                foreach (var fb in r.Flipbooks.Distinct())
                {
                    Assert.IsTrue(m.Flipbooks.ContainsKey(fb), r.Id + " uses missing flipbook " + fb);
                    if (!want.TryGetValue(fb, out var set)) want[fb] = set = new HashSet<string>();
                    set.Add(r.Id);
                }
            var wrong = new List<string>();
            foreach (var f in m.Flipbooks.Values)
            {
                var need = want.TryGetValue(f.Name, out var s) ? s : new HashSet<string>();
                foreach (var id in need.Where(id => !f.Uses.Contains(id))) wrong.Add($"FLIPBOOKS[\"{f.Name}\"][\"uses\"] is missing {id}");
                foreach (var id in f.Uses.Where(id => !need.Contains(id))) wrong.Add($"FLIPBOOKS[\"{f.Name}\"][\"uses\"] lists {id}, which does not read it");
            }
            CollectionAssert.IsEmpty(wrong, "vfx.py: " + string.Join("; ", wrong));
        }

        [Test]
        public void EveryRecipeMeshIsBuiltByBlender()
        {
            var meshes = new HashSet<string>(Manifest.Meshes);
            foreach (var r in VfxRecipes.All(VfxRegistry.Default()))
                foreach (var mesh in r.Meshes) Assert.IsTrue(meshes.Contains(mesh), r.Id + " uses missing mesh " + mesh);
        }

        // ------------------------------------------------------------- recipes vs registry

        [Test]
        public void EveryNonDecalRegistryIdHasARecipe()
        {
            var reg = VfxRegistry.Default();
            foreach (var e in reg.All)
            {
                var r = VfxRecipes.For(e.Id);
                if (e.Category == VfxCategory.Decal) continue;
                Assert.IsNotNull(r, e.Id);
                Assert.AreEqual(e.Id, r.Id);
                if (e.Id != "shell.launcher" && e.Id != "tracer.launcher") Assert.IsNotEmpty(r.Layers, e.Id);
            }
            Assert.IsNull(VfxRecipes.For("nope.thing"));
        }

        [Test]
        public void PoolLifetimeCoversEveryOneShot()
        {
            var reg = VfxRegistry.Default();
            foreach (var r in VfxRecipes.All(reg))
            {
                reg.TryGet(r.Id, out var e);
                if (r.Looping) continue;          // looping effects are stopped by the director, then fade out
                Assert.LessOrEqual(r.Duration, e.Lifetime + 1e-4f, $"{r.Id}: recipe lasts {r.Duration:0.00}s, pool slot {e.Lifetime}s");
            }
        }

        [Test]
        public void LightsOnlyWhereTheRegistrySaysSo()
        {
            var reg = VfxRegistry.Default();
            foreach (var r in VfxRecipes.All(reg))
            {
                reg.TryGet(r.Id, out var e);
                Assert.AreEqual(e.HasLight, r.Light != null, r.Id);
            }
        }

        [Test]
        public void ExplosionLayersFollowTheTimeline()
        {
            var beats = ExplosionTimeline.Build(VfxRecipes.ExplosionRadius("grenade"), 0f, VfxBudget.For(VfxQuality.Ultra)).ToDictionary(b => b.Part);
            var r = VfxRecipes.For("explosion.grenade");
            Assert.AreEqual(beats["flash"].At, r.Layers.Single(l => l.Name == "flash").Delay, 1e-6);
            Assert.AreEqual(beats["fireball"].At, r.Layers.Single(l => l.Name == "fireball").Delay, 1e-6);
            Assert.AreEqual(beats["shockwave"].At, r.Layers.Single(l => l.Name == "shockwave").Delay, 1e-6);
            Assert.AreEqual(beats["smoke"].At, r.Layers.Single(l => l.Name == "smoke").Delay, 1e-6);
            Assert.AreEqual(beats["light"].Duration, r.Light.Duration, 1e-6);
            var vehicle = VfxRecipes.For("explosion.vehicle");
            Assert.Greater(vehicle.Layers.Single(l => l.Name == "fireball").SizeMax, r.Layers.Single(l => l.Name == "fireball").SizeMax, "bigger blast, bigger fireball");
            Assert.IsTrue(vehicle.Layers.Any(l => l.Flipbook == "Fire"), "a wreck keeps burning");
        }

        [Test]
        public void MuzzleFlashScalesByWeaponAndPicksARandomVariant()
        {
            var pistol = VfxRecipes.For("muzzle.pistol"); var shotgun = VfxRecipes.For("muzzle.shotgun");
            Assert.Less(pistol.Light.Intensity, shotgun.Light.Intensity);
            var star = VfxRecipes.For("muzzle.rifle").Layers.Single(l => l.Name == "star");
            Assert.IsTrue(star.RandomFrame);
            Assert.AreEqual(FlipbookBlend.Additive, star.Blend);
            Assert.LessOrEqual(star.LifeMax, 0.08f, "a flash lasts one or two frames");
        }

        [Test]
        public void SurfacesLookDifferent()
        {
            var metal = VfxRecipes.For("impact.metal"); var dirt = VfxRecipes.For("impact.dirt"); var water = VfxRecipes.For("impact.water");
            Assert.IsTrue(metal.Layers.Any(l => l.Name == "sparks" && l.Collide));
            Assert.IsFalse(dirt.Layers.Any(l => l.Name == "sparks"));
            Assert.IsTrue(water.Layers.Any(l => l.Render == LayerRender.GroundMesh), "a ripple ring on water");
            var dirtPuff = dirt.Layers.Single(l => l.Name == "puff").ColorStart;
            var sandPuff = VfxRecipes.For("impact.sand").Layers.Single(l => l.Name == "puff").ColorStart;
            Assert.AreNotEqual(dirtPuff.ToString(), sandPuff.ToString());
        }

        [Test]
        public void LayersAreSane()
        {
            foreach (var r in VfxRecipes.All(VfxRegistry.Default()))
                foreach (var l in r.Layers)
                {
                    string at = r.Id + "/" + l.Name;
                    Assert.IsTrue(l.Burst > 0 || l.Rate > 0f, at + " emits nothing");
                    Assert.LessOrEqual(l.LifeMin, l.LifeMax, at); Assert.LessOrEqual(l.SizeMin, l.SizeMax, at); Assert.LessOrEqual(l.SpeedMin, l.SpeedMax, at);
                    Assert.Greater(l.LifeMin, 0f, at); Assert.Greater(l.SizeMin, 0f, at);
                    bool needsFlipbook = l.Render == LayerRender.Billboard || l.Render == LayerRender.Stretched;
                    Assert.AreEqual(needsFlipbook, l.Flipbook.Length > 0, at + " flipbook");
                    Assert.AreEqual(!needsFlipbook, l.Mesh.Length > 0, at + " mesh");
                    Assert.LessOrEqual(l.Burst + l.Rate * l.LifeMax, 400f, at + " too many live particles (steady state)");
                }
        }
    }
}
