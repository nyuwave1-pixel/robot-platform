using System;
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>VFXManager settings, backend choice, batch stats and the Shuriken recipes behind VfxSpawner.</summary>
    public class VfxRuntimeTests
    {
        [Test]
        public void SimSettingsStayInVfxManagerRangesAndHighMatchesUnityDefault()
        {
            foreach (VfxQuality q in Enum.GetValues(typeof(VfxQuality)))
            {
                var s = VfxSimSettings.For(q);
                Assert.That(s.FixedTimeStep, Is.InRange(1f / 240f, 1f / 20f), q.ToString());
                Assert.That(s.MaxDeltaTime, Is.GreaterThanOrEqualTo(s.FixedTimeStep), q + ": cap below one step would freeze fixed systems");
                Assert.That(s.MaxDeltaTime, Is.LessThanOrEqualTo(0.1f));
            }
            var high = VfxSimSettings.For(VfxQuality.High);
            Assert.That(high.FixedTimeStep, Is.EqualTo(VfxSimSettings.UnityDefault.FixedTimeStep).Within(1e-6f));
            Assert.That(high.MaxDeltaTime, Is.EqualTo(VfxSimSettings.UnityDefault.MaxDeltaTime).Within(1e-6f));
            Assert.That(VfxSimSettings.For(VfxQuality.Low).FixedTimeStep, Is.GreaterThan(high.FixedTimeStep));
        }

        [Test]
        public void MaxDeltaTimeCapsStepsAfterAHitch()
        {
            var s = VfxSimSettings.For(VfxQuality.High);   // 1/60 step, 0.05 cap
            float carry = 0f;
            Assert.That(s.StepsFor(1f / 60f, ref carry), Is.EqualTo(1));
            carry = 0f;
            Assert.That(s.StepsFor(0.5f, ref carry), Is.EqualTo(3), "a 500 ms hitch advances at most 50 ms");
            carry = 0f;
            int total = 0;
            for (int i = 0; i < 120; i++) total += s.StepsFor(1f / 120f, ref carry);
            Assert.That(total, Is.InRange(59, 60), "120 fps still simulates 60 steps a second");
        }

        [Test]
        public void BackendUsesVfxGraphOnlyForLargeEffectsWithComputeAndAnAsset()
        {
            var reg = VfxRegistry.Default();
            reg.TryGet("explosion.grenade", out var boom);
            reg.TryGet("muzzle.rifle", out var muzzle);
            Assert.That(VfxBackendRules.Choose(boom, true, true, true), Is.EqualTo(VfxBackend.VfxGraph));
            Assert.That(VfxBackendRules.Choose(boom, false, true, true), Is.EqualTo(VfxBackend.Shuriken), "WebGL: no compute shaders");
            Assert.That(VfxBackendRules.Choose(boom, true, false, true), Is.EqualTo(VfxBackend.Shuriken), "no .vfx asset yet");
            Assert.That(VfxBackendRules.Choose(muzzle, true, true, true), Is.EqualTo(VfxBackend.Shuriken), "small frequent effects stay pooled Shuriken");
            Assert.That(VfxBackendRules.Choose(muzzle, false, false, false), Is.EqualTo(VfxBackend.None));
        }

        [Test]
        public void BatchReportFlagsIdleBatchesUnbatchedInstancesAndMemory()
        {
            var stats = new List<VfxBatchStat>
            {
                new VfxBatchStat { Asset = "Explosion", ActiveBatches = 1, InactiveBatches = 2, ActiveInstances = 1, InstanceCapacity = 64, GpuBytes = 40L << 20, CpuBytes = 1 << 20 },
                new VfxBatchStat { Asset = "Smoke", ActiveBatches = 1, ActiveInstances = 3, UnbatchedInstances = 2, InstanceCapacity = 4, GpuBytes = 30L << 20 },
            };
            Assert.That(VfxBatchReport.ShouldFlush(stats), Is.True);
            Assert.That(VfxBatchReport.ShouldFlush(stats.Skip(1)), Is.False);
            var w = VfxBatchReport.Warnings(stats, VfxBatchReport.GpuBudgetBytes(VfxQuality.High));
            Assert.That(w.Any(x => x.StartsWith("Smoke") && x.Contains("not batched")));
            Assert.That(w.Any(x => x.StartsWith("Explosion") && x.Contains("capacity 64")));
            Assert.That(w.Any(x => x.Contains("over the 64.0 MB budget")));
            StringAssert.Contains("2 VFX Graph asset(s), 4 live instance(s)", VfxBatchReport.Summary(stats));
            Assert.That(VfxBatchReport.Summary(new VfxBatchStat[0]), Is.EqualTo("no VFX Graph assets in use"));
        }

        [Test]
        public void EverySpawnableRegistryEffectHasAShurikenRecipe()
        {
            var reg = VfxRegistry.Default();
            var recipes = VfxRecipes.Default();
            var drawnElsewhere = new[] { VfxCategory.BulletTrail, VfxCategory.WeaponEffect, VfxCategory.Decal };
            foreach (var e in reg.All.Where(e => !drawnElsewhere.Contains(e.Category)))
                Assert.That(recipes.ContainsKey(e.Id), e.Id + " has no recipe");
            foreach (var r in recipes.Values)
            {
                Assert.That(reg.TryGet(r.Id, out var def), r.Id + " is not in the registry");
                Assert.That(r.Layers.Count, Is.GreaterThan(0), r.Id);
                foreach (var l in r.Layers)
                {
                    Assert.That(l.LifeMin, Is.GreaterThan(0f).And.LessThanOrEqualTo(l.LifeMax), r.Id + "/" + l.Name);
                    Assert.That(l.Delay + l.LifeMax, Is.LessThanOrEqualTo(def.Lifetime + 1e-4f), $"{r.Id}/{l.Name} outlives its pool slot ({def.Lifetime}s)");
                    Assert.That(l.Start.Length == 4 && l.End.Length == 4);
                }
                Assert.That(r.LightRange > 0, Is.EqualTo(def.HasLight), r.Id + ": light in recipe vs registry");
            }
        }

        [Test]
        public void ExplosionLayersFollowTheTimelineAndScaleWithQuality()
        {
            var r = VfxRecipes.Default()["explosion.grenade"];
            var beats = ExplosionTimeline.Build(6f, 0f, VfxBudget.For(VfxQuality.Ultra)).ToDictionary(b => b.Part);
            Assert.That(r.Layers.Single(l => l.Name == "flash").Delay, Is.EqualTo(beats["flash"].At));
            Assert.That(r.Layers.Single(l => l.Name == "smoke").Delay, Is.EqualTo(beats["smoke"].At));
            Assert.That(r.Layers.Select(l => l.Delay), Is.Ordered, "flash → fireball → shockwave → debris → smoke");
            int low = r.TotalParticles(VfxBudget.For(VfxQuality.Low).ParticleScale), cine = r.TotalParticles(VfxBudget.For(VfxQuality.Cinematic).ParticleScale);
            Assert.That(low, Is.LessThan(cine));
            Assert.That(cine, Is.LessThanOrEqualTo(250), "one grenade stays a few hundred particles even at Cinematic");
            // far away a gameplay-critical explosion still spawns, reduced
            var d = VfxRegistry.Decide(VfxRegistry.Default().All.First(e => e.Id == "explosion.grenade"), 500f, VfxBudget.For(VfxQuality.Low), 999, 99);
            Assert.That(d.Spawn && d.Lod == 2);
            Assert.That(r.Layers.All(l => VfxRecipes.CountAt(l, d) >= 1));
            Assert.That(r.Layers.Any(l => VfxRecipes.CollideAt(l, VfxBudget.For(VfxQuality.Low), d)), Is.False, "no particle collision on Low");
        }

        [Test]
        public void MetalImpactsSparkAndWaterDoesNotCollide()
        {
            var metal = VfxRecipes.Impact(Surface.Metal);
            var water = VfxRecipes.Impact(Surface.Water);
            Assert.That(metal.Layers.Any(l => l.Name == "sparks" && l.Additive));
            Assert.That(metal.LightRange, Is.GreaterThan(0f));
            Assert.That(water.Layers.Any(l => l.Name == "sparks"), Is.False);
            Assert.That(water.Layers.All(l => !l.Collide));
        }

        [Test]
        public void WeaponClassesMapToMuzzleEffects()
        {
            Assert.That(VfxRecipes.MuzzleIdFor("ASSAULT RIFLE"), Is.EqualTo("muzzle.rifle"));
            Assert.That(VfxRecipes.MuzzleIdFor("LMG"), Is.EqualTo("muzzle.rifle"));
            Assert.That(VfxRecipes.MuzzleIdFor("smg"), Is.EqualTo("muzzle.smg"));
            Assert.That(VfxRecipes.MuzzleIdFor("SNIPER RIFLE"), Is.EqualTo("muzzle.sniper"));
            Assert.That(VfxRecipes.MuzzleIdFor(null), Is.EqualTo("muzzle.rifle"));
            Assert.That(VfxRecipes.Default().ContainsKey(VfxRecipes.MuzzleIdFor("PISTOL")));
        }

        [Test]
        public void GeneratedTexturesAreRoundAndFadeToTheEdge()
        {
            foreach (ParticleTexture t in Enum.GetValues(typeof(ParticleTexture)))
            {
                Assert.That(VfxTextures.Alpha(t, 0f, 0f), Is.GreaterThan(0.4f), t + " centre");
                Assert.That(VfxTextures.Alpha(t, 0.99f, 0.1f), Is.LessThan(0.05f), t + " edge");
                Assert.That(VfxTextures.Alpha(t, 1f, 1f), Is.EqualTo(0f), t + " corner");
            }
            for (int i = 0; i < 200; i++)
            {
                float n = VfxTextures.Noise(i * 0.37f, i * 0.91f);
                Assert.That(n, Is.InRange(0f, 1f));
            }
        }
    }
}
