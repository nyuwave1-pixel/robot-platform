using System;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>VFX Manager rules (UnityEngine.VFX.VFXManager): clock per quality, when to flush empty batches, batch summary.</summary>
    public class VfxManagerRulesTests
    {
        [Test]
        public void EveryQualityHasAValidClockAndMidTiersKeepTheProjectAsset()
        {
            foreach (VfxQuality q in Enum.GetValues(typeof(VfxQuality)))
                Assert.IsTrue(VfxManagerRules.ClockFor(q).IsValid, q + ": " + VfxManagerRules.ClockFor(q));
            // ProjectSettings/VFXManager.asset: m_FixedTimeStep 0.016666668, m_MaxDeltaTime 0.05
            Assert.AreEqual(0.016666668f, VfxClockSettings.ProjectDefault.FixedTimeStep, 1e-7f);
            Assert.AreEqual(0.05f, VfxClockSettings.ProjectDefault.MaxDeltaTime, 1e-7f);
            foreach (var q in new[] { VfxQuality.Medium, VfxQuality.High, VfxQuality.Ultra })
                Assert.AreEqual(VfxClockSettings.ProjectDefault, VfxManagerRules.ClockFor(q));
        }

        [Test]
        public void LowStepsLessOftenAndCinematicMoreOften()
        {
            var low = VfxManagerRules.ClockFor(VfxQuality.Low); var high = VfxManagerRules.ClockFor(VfxQuality.High); var cine = VfxManagerRules.ClockFor(VfxQuality.Cinematic);
            Assert.Greater(low.FixedTimeStep, high.FixedTimeStep);
            Assert.Less(cine.FixedTimeStep, high.FixedTimeStep);
            Assert.GreaterOrEqual(low.MaxDeltaTime, low.FixedTimeStep);
        }

        [Test]
        public void InvalidClocksAreRejected()
        {
            Assert.IsFalse(new VfxClockSettings(0f, 0.05f).IsValid);
            Assert.IsFalse(new VfxClockSettings(0.1f, 0.05f).IsValid, "a step longer than the cap never runs");
            Assert.IsFalse(new VfxClockSettings(1f / 60f, 0.5f).IsValid, "cap above a quarter second");
            Assert.IsFalse(new VfxClockSettings(float.NaN, 0.05f).IsValid);
            Assert.IsTrue(new VfxClockSettings(0.05f, 0.05f).IsValid, "step equal to the cap is fine");
        }

        [Test]
        public void FlushOnlyWhereTheMemoryIsNotComingBack()
        {
            Assert.IsTrue(VfxManagerRules.ShouldFlush(VfxFlushReason.SceneUnloaded));
            Assert.IsTrue(VfxManagerRules.ShouldFlush(VfxFlushReason.MissionEnded));
            Assert.IsTrue(VfxManagerRules.ShouldFlush(VfxFlushReason.QualityLowered));
            Assert.IsFalse(VfxManagerRules.ShouldFlush(VfxFlushReason.Paused));
            Assert.IsFalse(VfxManagerRules.ShouldFlush(VfxFlushReason.QualityRaised));
        }

        [Test]
        public void SummaryAddsUpAndFlagsIdleAndUnbatched()
        {
            var s = VfxManagerRules.Summarize(new[]
            {
                new VfxBatchSample { Asset = "explosion.large", ActiveBatches = 1, InactiveBatches = 3, ActiveInstances = 2, InstanceCapacity = 16, CpuBytes = 4096, GpuBytes = 65536 },
                new VfxBatchSample { Asset = "smoke.column", ActiveBatches = 0, InactiveBatches = 2, UnbatchedInstances = 1, CpuBytes = 2048, GpuBytes = 32768 },
            });
            Assert.AreEqual(2, s.Assets); Assert.AreEqual(1, s.ActiveBatches); Assert.AreEqual(5, s.InactiveBatches);
            Assert.AreEqual(6144, s.CpuBytes); Assert.AreEqual(98304, s.GpuBytes);
            Assert.IsTrue(s.IdleHeavy);
            Assert.IsTrue(s.Warnings.Any(w => w.StartsWith("smoke.column")));
            Assert.IsTrue(s.Warnings.Any(w => w.Contains("idle batches")));
            Assert.IsTrue(VfxManagerRules.ShouldFlush((VfxFlushReason)99, s), "unknown reason: flush only when idle-heavy");
            var empty = VfxManagerRules.Summarize(null);
            Assert.AreEqual(0, empty.Assets); Assert.IsFalse(empty.IdleHeavy);
        }
    }
}
