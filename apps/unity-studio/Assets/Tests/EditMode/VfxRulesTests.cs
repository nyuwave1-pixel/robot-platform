using System;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;
using SpecialSoldier.Core.Weapons;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>VFX rules: surfaces, registry coverage, quality budgets, distance LOD / culling, pooling, explosion timing.</summary>
    public class VfxRulesTests
    {
        [Test]
        public void SurfacesFromNamesKeepTheOldSliceMapping()
        {
            Assert.AreEqual(Surface.Sand, Surfaces.FromName("Ground_03"));        // SliceFx.SurfaceOf: Ground → sand
            Assert.AreEqual(Surface.Wood, Surfaces.FromName("Cover_A"));
            Assert.AreEqual(Surface.Wood, Surfaces.FromName("SupplyCrate"));
            Assert.AreEqual(Surface.Metal, Surfaces.FromName("Container_Blue"));
            Assert.AreEqual(Surface.Concrete, Surfaces.FromName("Wall_North"));
            Assert.AreEqual(Surface.Concrete, Surfaces.FromName(null));
            Assert.AreEqual(Surface.Glass, Surfaces.FromName("Window_Pane"));
            Assert.AreEqual(Surface.Water, Surfaces.FromName("SeaPlane"));
            Assert.AreEqual(Surface.Dirt, Surfaces.FromName("MudPatch"));
            Assert.AreEqual("sand", Surfaces.SoundKey(Surface.Sand));
        }

        [Test]
        public void EverySurfaceHasAnImpactAndOnlySolidOnesKeepHoles()
        {
            foreach (Surface s in Enum.GetValues(typeof(Surface)))
            {
                var d = Surfaces.Get(s); Assert.IsNotEmpty(d.ImpactVfx, s.ToString()); Assert.IsNotEmpty(d.Sound, s.ToString());
                Assert.AreEqual(s != Surface.Water && s != Surface.Flesh, d.LeavesDecal, s.ToString());
            }
            Assert.IsTrue(Surfaces.Get(Surface.Metal).Sparks); Assert.IsFalse(Surfaces.Get(Surface.Wood).Sparks);
        }

        [Test]
        public void DefaultRegistryCoversEveryWeaponAndSurfaceEffect()
        {
            var r = VfxRegistry.Default();
            foreach (var d in WeaponDefinitions.All.Values)
                foreach (var id in new[] { d.MuzzleVfx, d.TracerVfx, d.ShellVfx }) Assert.IsTrue(r.TryGet(id, out _), $"{d.Id} → {id}");
            foreach (Surface s in Enum.GetValues(typeof(Surface)))
            {
                var sd = Surfaces.Get(s); Assert.IsTrue(r.TryGet(sd.ImpactVfx, out _), sd.ImpactVfx);
                if (sd.LeavesDecal) Assert.IsTrue(r.TryGet(sd.Decal, out _), sd.Decal);
            }
            Assert.IsTrue(r.All.Where(e => e.Category == VfxCategory.Explosion).All(e => e.Priority == 3 && e.Large));
            Assert.Throws<ArgumentException>(() => r.Register(new EffectDefinition { Id = "muzzle.rifle" }));
            Assert.Throws<ArgumentException>(() => r.Register(new EffectDefinition { Id = "x", PoolSize = 0 }));
        }

        [Test]
        public void BudgetsGrowFromLowToCinematic()
        {
            var q = (VfxQuality[])Enum.GetValues(typeof(VfxQuality));
            for (int i = 1; i < q.Length; i++)
            {
                VfxBudget a = VfxBudget.For(q[i - 1]), b = VfxBudget.For(q[i]);
                Assert.Greater(b.MaxLiveEffects, a.MaxLiveEffects); Assert.GreaterOrEqual(b.ParticleScale, a.ParticleScale);
                Assert.Greater(b.Cull, a.Cull); Assert.Less(a.LodNear, a.LodFar);
            }
        }

        [Test]
        public void DistanceLodCullingAndBudget()
        {
            var r = VfxRegistry.Default(); var b = VfxBudget.For(VfxQuality.High);
            r.TryGet("impact.concrete", out var impact); r.TryGet("explosion.grenade", out var nade); r.TryGet("muzzle.rifle", out var muzzle);
            var near = VfxRegistry.Decide(impact, 5, b, 0, 0); Assert.IsTrue(near.Spawn); Assert.AreEqual(0, near.Lod); Assert.AreEqual(b.ParticleScale, near.ParticleScale, 1e-5);
            var mid = VfxRegistry.Decide(impact, 60, b, 0, 0); Assert.AreEqual(1, mid.Lod); Assert.Less(mid.ParticleScale, near.ParticleScale);
            Assert.AreEqual(2, VfxRegistry.Decide(impact, 150, b, 0, 0).Lod);
            Assert.IsFalse(VfxRegistry.Decide(impact, 500, b, 0, 0).Spawn, "culled beyond range");
            Assert.IsFalse(VfxRegistry.Decide(impact, 5, b, b.MaxLiveEffects, 0).Spawn, "budget full: cosmetic effect dropped");
            var far = VfxRegistry.Decide(nade, 500, b, b.MaxLiveEffects, b.MaxEffectLights);
            Assert.IsTrue(far.Spawn, "a grenade is never invisible"); Assert.IsFalse(far.Light, "but it gets no light over budget");
            Assert.IsTrue(VfxRegistry.Decide(muzzle, 1, b, 0, 0).Light); Assert.IsFalse(VfxRegistry.Decide(muzzle, 1, b, 0, b.MaxEffectLights).Light);
        }

        [Test]
        public void PoolReusesFreeSlotsThenRecyclesTheOldest()
        {
            var p = new PoolLedger(3);
            int a = p.Take(0f, 1f), b = p.Take(0.1f, 1f), c = p.Take(0.2f, 1f);
            Assert.AreEqual(3, new[] { a, b, c }.Distinct().Count()); Assert.AreEqual(3, p.Live);
            int d = p.Take(0.3f, 1f); Assert.AreEqual(a, d, "oldest recycled"); Assert.AreEqual(1, p.Recycled); Assert.AreEqual(3, p.Live);
            p.Expire(5f); Assert.AreEqual(0, p.Live);
            p.Take(5f, 1f); Assert.AreEqual(1, p.Live); Assert.AreEqual(1, p.Recycled);
        }

        [Test]
        public void ExplosionLayersLineUpAndSoundTravels()
        {
            var beats = ExplosionTimeline.Build(6f, 343f, VfxBudget.For(VfxQuality.Ultra));
            float At(string part) => beats.First(x => x.Part == part).At;
            Assert.AreEqual(0f, At("flash")); Assert.AreEqual(0f, At("light"));
            Assert.Less(At("fireball"), At("smoke")); Assert.AreEqual(1f, At("sound"), 1e-4, "343 m away → 1 s later");
            Assert.IsTrue(beats.Any(x => x.Part == "distortion"));
            Assert.IsFalse(ExplosionTimeline.Build(6f, 0f, VfxBudget.For(VfxQuality.Low)).Any(x => x.Part == "distortion"));
            Assert.AreEqual(1.4f, ExplosionTimeline.Shake(0)); Assert.AreEqual(0f, ExplosionTimeline.Shake(60));
        }

        [Test]
        public void MuzzleFlashNeverBlindsTheShooter()
        {
            Assert.AreEqual(1f, MuzzleRules.FirstPersonScale(false, false));
            Assert.Less(MuzzleRules.FirstPersonScale(true, false), 0.5f);
            Assert.AreEqual(0f, MuzzleRules.FirstPersonScale(true, true), "scoped: no flash in the scope");
            Assert.AreEqual(2, MuzzleRules.Frames(1000)); Assert.AreEqual(4, MuzzleRules.Frames(60));
        }
    }
}
