using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>Engine-free copy of UnityEngine.VFX.VFXBatchedEffectInfo (VFXManager.GetBatchedEffectInfos).</summary>
    public sealed class VfxBatchStat
    {
        public string Asset = "";
        public int ActiveBatches, InactiveBatches, ActiveInstances, UnbatchedInstances, MaxInstancesPerBatch, InstanceCapacity;
        public long CpuBytes, GpuBytes;
    }

    /// <summary>Reads VFX Graph batching stats: memory per asset, idle batches that VFXManager.FlushEmptyBatches frees,
    /// instances that could not be batched. Shown in Control Center ▸ Performance.</summary>
    public static class VfxBatchReport
    {
        public static long TotalGpuBytes(IEnumerable<VfxBatchStat> s) => s.Sum(x => x.GpuBytes);
        public static long TotalCpuBytes(IEnumerable<VfxBatchStat> s) => s.Sum(x => x.CpuBytes);

        /// <summary>Flush on a level change when any asset holds an idle batch: memory comes back at once instead of after the
        /// project's batch-empty lifetime (ProjectSettings/VFXManager.asset m_BatchEmptyLifetime).</summary>
        public static bool ShouldFlush(IEnumerable<VfxBatchStat> s) => s.Any(x => x.InactiveBatches > 0);

        public static List<string> Warnings(IEnumerable<VfxBatchStat> stats, long gpuBudgetBytes)
        {
            var list = new List<string>();
            var all = stats.ToList();
            foreach (var x in all)
            {
                if (x.UnbatchedInstances > 0)
                    list.Add($"{x.Asset}: {x.UnbatchedInstances} instance(s) not batched (exposed properties or per-instance settings differ)");
                if (x.InstanceCapacity >= 8 && x.ActiveInstances * 4 < x.InstanceCapacity)
                    list.Add($"{x.Asset}: capacity {x.InstanceCapacity} for {x.ActiveInstances} live instance(s); lower the pool or flush");
            }
            long gpu = TotalGpuBytes(all);
            if (gpuBudgetBytes > 0 && gpu > gpuBudgetBytes)
                list.Add($"VFX Graph GPU memory {gpu / 1048576f:0.0} MB over the {gpuBudgetBytes / 1048576f:0.0} MB budget");
            return list;
        }

        public static string Summary(IEnumerable<VfxBatchStat> stats)
        {
            var all = stats.ToList();
            if (all.Count == 0) return "no VFX Graph assets in use";
            return $"{all.Count} VFX Graph asset(s), {all.Sum(x => x.ActiveInstances)} live instance(s) in {all.Sum(x => x.ActiveBatches)} batch(es) " +
                   $"(+{all.Sum(x => x.InactiveBatches)} idle), GPU {TotalGpuBytes(all) / 1048576f:0.00} MB, CPU {TotalCpuBytes(all) / 1048576f:0.00} MB";
        }

        /// <summary>GPU memory budget for VFX Graph buffers per quality.</summary>
        public static long GpuBudgetBytes(VfxQuality q) =>
            (q == VfxQuality.Low ? 16L : q == VfxQuality.Medium ? 32L : q == VfxQuality.High ? 64L : q == VfxQuality.Ultra ? 128L : 256L) * 1048576L;
    }
}
