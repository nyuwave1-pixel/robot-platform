using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>VFX Graph batch memory rules (VFXManager.FlushEmptyBatches / GetBatchedEffectInfos).</summary>
    public class VfxBatchRulesTests
    {
        [Test]
        public void FlushOnlyWhereTheMemoryIsNotComingBack()
        {
            Assert.IsTrue(VfxBatchRules.ShouldFlush(VfxFlushReason.SceneUnloaded));
            Assert.IsTrue(VfxBatchRules.ShouldFlush(VfxFlushReason.MissionEnded));
            Assert.IsTrue(VfxBatchRules.ShouldFlush(VfxFlushReason.QualityLowered));
            Assert.IsFalse(VfxBatchRules.ShouldFlush(VfxFlushReason.Paused));
            Assert.IsFalse(VfxBatchRules.ShouldFlush(VfxFlushReason.QualityRaised));
            Assert.IsFalse(VfxBatchRules.ShouldFlush(VfxFlushReason.Check), "a periodic check without numbers never flushes");
        }

        [Test]
        public void QualityChangeDirection()
        {
            Assert.AreEqual(VfxFlushReason.QualityLowered, VfxBatchRules.ForQualityChange(VfxQuality.Ultra, VfxQuality.Low));
            Assert.AreEqual(VfxFlushReason.QualityRaised, VfxBatchRules.ForQualityChange(VfxQuality.Low, VfxQuality.High));
            Assert.AreEqual(VfxFlushReason.QualityRaised, VfxBatchRules.ForQualityChange(VfxQuality.High, VfxQuality.High), "same preset frees nothing");
        }

        [Test]
        public void SummaryAddsUpAndFlagsIdleAndUnbatched()
        {
            var s = VfxBatchRules.Summarize(new[]
            {
                new VfxBatchSample { Asset = "explosion.large", ActiveBatches = 1, InactiveBatches = 3, ActiveInstances = 2, InstanceCapacity = 16, CpuBytes = 4096, GpuBytes = 65536 },
                new VfxBatchSample { Asset = "smoke.column", ActiveBatches = 0, InactiveBatches = 2, UnbatchedInstances = 1, CpuBytes = 2048, GpuBytes = 32768 },
            });
            Assert.AreEqual(2, s.Assets); Assert.AreEqual(1, s.ActiveBatches); Assert.AreEqual(5, s.InactiveBatches);
            Assert.AreEqual(6144, s.CpuBytes); Assert.AreEqual(98304, s.GpuBytes);
            Assert.IsTrue(s.IdleHeavy);
            Assert.IsTrue(s.Warnings.Any(w => w.StartsWith("smoke.column")));
            Assert.IsTrue(VfxBatchRules.ShouldFlush(VfxFlushReason.Check, s), "periodic check flushes when idle batches dominate");
        }

        [Test]
        public void EmptyOrBalancedIsQuiet()
        {
            var empty = VfxBatchRules.Summarize(null);
            Assert.AreEqual(0, empty.Assets); Assert.IsFalse(empty.IdleHeavy); Assert.IsEmpty(empty.Warnings);
            var busy = VfxBatchRules.Summarize(new[] { new VfxBatchSample { Asset = "muzzle.rifle", ActiveBatches = 2, InactiveBatches = 1, ActiveInstances = 6, InstanceCapacity = 32 } });
            Assert.IsFalse(busy.IdleHeavy); Assert.IsEmpty(busy.Warnings);
            Assert.IsFalse(VfxBatchRules.ShouldFlush(VfxFlushReason.Check, busy));
        }
    }
}
