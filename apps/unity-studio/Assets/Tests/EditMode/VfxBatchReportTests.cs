using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>VFX Graph batch stats (VFXManager.GetBatchedEffectInfos) and the weapon-class → muzzle effect map.</summary>
    public class VfxBatchReportTests
    {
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
        public void WeaponClassesMapToMuzzleEffects()
        {
            Assert.That(MuzzleRules.IdFor("ASSAULT RIFLE"), Is.EqualTo("muzzle.rifle"));
            Assert.That(MuzzleRules.IdFor("LMG"), Is.EqualTo("muzzle.rifle"));
            Assert.That(MuzzleRules.IdFor("smg"), Is.EqualTo("muzzle.smg"));
            Assert.That(MuzzleRules.IdFor("SNIPER RIFLE"), Is.EqualTo("muzzle.sniper"));
            Assert.That(MuzzleRules.IdFor(null), Is.EqualTo("muzzle.rifle"));
            Assert.That(VfxRegistry.Default().TryGet(MuzzleRules.IdFor("PISTOL"), out _));
            Assert.That(VfxRecipes.For(MuzzleRules.IdFor("SMG")), Is.Not.Null);
        }
    }
}
