using System;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Per-surface impact bursts and sounds (Core/Vfx/ImpactLook.cs).</summary>
    public class ImpactLookTests
    {
        static readonly Surface[] All = (Surface[])Enum.GetValues(typeof(Surface));

        [Test]
        public void EverySurfaceHasAValidColourAndAnExistingSound()
        {
            foreach (var s in All)
            {
                var c = ImpactLook.DustColor(s);
                foreach (var v in new[] { c.r, c.g, c.b, c.a }) Assert.That(v, Is.InRange(0f, 1f), s.ToString());
                Assert.Contains(ImpactLook.Sound(s), SfxSynth.Recipes, $"{s}: synth recipe must exist");
            }
        }

        [Test]
        public void MetalSparksSandThrowsMoreDustThanMetalAndFleshLeavesNoDust()
        {
            var high = VfxBudget.For(VfxQuality.High);
            var metal = ImpactLook.Burst(Surface.Metal, high);
            var sand = ImpactLook.Burst(Surface.Sand, high);
            var flesh = ImpactLook.Burst(Surface.Flesh, high);
            var concrete = ImpactLook.Burst(Surface.Concrete, high);
            Assert.Greater(metal.sparks, 0);
            Assert.AreEqual(0, concrete.sparks);
            Assert.Greater(sand.dust, metal.dust);
            Assert.AreEqual(0, flesh.dust);
            Assert.Greater(flesh.sparks, 0, "hit marker burst on characters");
            Assert.Greater(ImpactLook.Burst(Surface.Water, high).dust, 0, "splash");
        }

        [Test]
        public void LowerQualityNeverEmitsMoreAndStillEmitsSomething()
        {
            var low = VfxBudget.For(VfxQuality.Low);
            var ultra = VfxBudget.For(VfxQuality.Ultra);
            foreach (var s in All)
            {
                var a = ImpactLook.Burst(s, low); var b = ImpactLook.Burst(s, ultra);
                Assert.LessOrEqual(a.dust, b.dust, s.ToString());
                Assert.LessOrEqual(a.sparks, b.sparks, s.ToString());
                Assert.Greater(a.dust + a.sparks, 0, $"{s}: something visible even on Low");
            }
            Assert.AreEqual(ImpactLook.Burst(Surface.Concrete, null), (ImpactLook.BaseDust, 0), "no budget = scale 1");
        }

        [Test]
        public void SurfaceNamesFromTheSliceMapAsBefore()
        {
            // SliceFx.SurfaceOf used to return sand / wood / metal / concrete from object names; the shared rules keep that
            Assert.AreEqual("impact:sand", ImpactLook.Sound(Surfaces.FromName("Ground")));
            Assert.AreEqual("impact:wood", ImpactLook.Sound(Surfaces.FromName("Cover_03")));
            Assert.AreEqual("impact:wood", ImpactLook.Sound(Surfaces.FromName("AmmoCrate")));
            Assert.AreEqual("impact:metal", ImpactLook.Sound(Surfaces.FromName("Container_A")));
            Assert.AreEqual("impact:concrete", ImpactLook.Sound(Surfaces.FromName("Bunker")));
        }
    }
}
