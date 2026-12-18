using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>VFXManager timing per quality preset and the VFX Graph / Shuriken backend choice.</summary>
    public class VfxRuntimeRulesTests
    {
        [Test]
        public void HighKeepsTheProjectVfxManagerDefaults()
        {
            var s = VfxManagerSettings.For(VfxQuality.High);
            Assert.AreEqual(1f / 60f, s.FixedTimeStep, 1e-6f);   // ProjectSettings/VFXManager.asset m_FixedTimeStep
            Assert.AreEqual(0.05f, s.MaxDeltaTime, 1e-6f);       // m_MaxDeltaTime
        }

        [Test]
        public void EveryPresetIsValidAndBoundsCatchUp()
        {
            foreach (VfxQuality q in System.Enum.GetValues(typeof(VfxQuality)))
            {
                var s = VfxManagerSettings.For(q);
                Assert.Greater(s.FixedTimeStep, 0f, q.ToString());
                Assert.GreaterOrEqual(s.MaxDeltaTime, s.FixedTimeStep, q.ToString());
                Assert.That(s.CatchUpSteps, Is.InRange(1, VfxManagerSettings.MaxCatchUpSteps + 2), q.ToString());
            }
        }

        [Test]
        public void LowerPresetsSimulateLessOften()
        {
            Assert.Greater(VfxManagerSettings.For(VfxQuality.Low).FixedTimeStep, VfxManagerSettings.For(VfxQuality.Medium).FixedTimeStep);
            Assert.Greater(VfxManagerSettings.For(VfxQuality.Medium).FixedTimeStep, VfxManagerSettings.For(VfxQuality.High).FixedTimeStep);
            Assert.Less(VfxManagerSettings.For(VfxQuality.Cinematic).FixedTimeStep, VfxManagerSettings.For(VfxQuality.Ultra).FixedTimeStep);
        }

        [Test]
        public void GraphNeedsComputeAndFallsBackToParticles()
        {
            Assert.AreEqual(VfxBackend.Graph, VfxBackendRules.Choose(true, true, true));
            Assert.AreEqual(VfxBackend.Particles, VfxBackendRules.Choose(false, true, true));   // WebGL: no compute
            Assert.AreEqual(VfxBackend.Particles, VfxBackendRules.Choose(true, false, true));
            Assert.AreEqual(VfxBackend.None, VfxBackendRules.Choose(false, true, false));       // caller keeps its built-in effect
            Assert.AreEqual(VfxBackend.None, VfxBackendRules.Choose(true, false, false));
        }

        [Test]
        public void PathsAndScaledCounts()
        {
            Assert.AreEqual("Vfx/Graph/impact.metal", VfxBackendRules.Path(VfxBackend.Graph, "impact.metal"));
            Assert.AreEqual("Vfx/Particles/explosion.grenade", VfxBackendRules.Path(VfxBackend.Particles, "explosion.grenade"));
            Assert.AreEqual("", VfxBackendRules.Path(VfxBackend.None, "x"));
            Assert.AreEqual(12, VfxBackendRules.ScaledCount(30, 0.4f));
            Assert.AreEqual(1, VfxBackendRules.ScaledCount(10, 0.01f));
            Assert.AreEqual(0, VfxBackendRules.ScaledCount(0, 1f));
        }
    }
}
