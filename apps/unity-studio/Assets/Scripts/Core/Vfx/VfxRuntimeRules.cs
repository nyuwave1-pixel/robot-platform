using System;
using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>
    /// Values for UnityEngine.VFX.VFXManager (Project Settings ▸ VFX, also settable at runtime):
    /// <see cref="FixedTimeStep"/> is the step of VFX Graph systems whose update mode is "Fixed Delta Time";
    /// <see cref="MaxDeltaTime"/> caps the step a system takes after a hitch (it limits both fixed and variable updates),
    /// so a 200 ms frame does not throw every particle 200 ms forward at once.
    /// </summary>
    public sealed class VfxSimSettings
    {
        public VfxQuality Quality;
        public float FixedTimeStep, MaxDeltaTime;

        /// <summary>Unity's defaults (ProjectSettings/VFXManager.asset as shipped): 1/60 s and 0.05 s.</summary>
        public static readonly VfxSimSettings UnityDefault = new VfxSimSettings { Quality = VfxQuality.High, FixedTimeStep = 1f / 60f, MaxDeltaTime = 0.05f };

        public static VfxSimSettings For(VfxQuality q)
        {
            switch (q)
            {
                // Low: half-rate simulation (fixed systems update every other frame at 60 fps) and a looser cap
                case VfxQuality.Low: return new VfxSimSettings { Quality = q, FixedTimeStep = 1f / 30f, MaxDeltaTime = 0.1f };
                case VfxQuality.Medium: return new VfxSimSettings { Quality = q, FixedTimeStep = 1f / 60f, MaxDeltaTime = 0.05f };
                case VfxQuality.High: return new VfxSimSettings { Quality = q, FixedTimeStep = 1f / 60f, MaxDeltaTime = 0.05f };
                case VfxQuality.Ultra: return new VfxSimSettings { Quality = q, FixedTimeStep = 1f / 90f, MaxDeltaTime = 0.05f };
                // Cinematic (capture, replays): fine steps and a tight cap so recorded frames stay smooth
                default: return new VfxSimSettings { Quality = q, FixedTimeStep = 1f / 120f, MaxDeltaTime = 1f / 30f };
            }
        }

        /// <summary>Fixed steps a system runs in a frame of <paramref name="frameDelta"/> seconds (what MaxDeltaTime clamps).</summary>
        public int StepsFor(float frameDelta, ref float carry)
        {
            float dt = Math.Min(Math.Max(0f, frameDelta), MaxDeltaTime) + carry;
            int n = (int)Math.Floor(dt / FixedTimeStep + 1e-4f);
            carry = Math.Max(0f, dt - n * FixedTimeStep);
            return n;
        }
    }

    public enum VfxBackend { None, Shuriken, VfxGraph }

    /// <summary>
    /// Which particle system plays an effect. VFX Graph simulates on the GPU and needs compute shaders (not available on
    /// WebGL 2 or very old GPUs); everything also has a Shuriken (CPU ParticleSystem) version so every platform shows it.
    /// Only large effects (explosions, big smoke, fire: <see cref="EffectDefinition.Large"/>) go to VFX Graph, and only when
    /// a VFX Graph asset exists for the id; small frequent ones (muzzle, impacts) stay on pooled Shuriken.
    /// </summary>
    public static class VfxBackendRules
    {
        public static VfxBackend Choose(EffectDefinition e, bool computeShaders, bool hasGraphAsset, bool hasShuriken)
        {
            if (e == null) return VfxBackend.None;
            if (e.Large && computeShaders && hasGraphAsset) return VfxBackend.VfxGraph;
            if (hasShuriken) return VfxBackend.Shuriken;
            return computeShaders && hasGraphAsset ? VfxBackend.VfxGraph : VfxBackend.None;
        }
    }

    /// <summary>Engine-free copy of UnityEngine.VFX.VFXBatchedEffectInfo (VFXManager.GetBatchedEffectInfos).</summary>
    public sealed class VfxBatchStat
    {
        public string Asset = "";
        public int ActiveBatches, InactiveBatches, ActiveInstances, UnbatchedInstances, MaxInstancesPerBatch, InstanceCapacity;
        public long CpuBytes, GpuBytes;
    }

    /// <summary>Reads VFX Graph batching stats: memory per asset, idle batches that FlushEmptyBatches would free, unbatched instances.</summary>
    public static class VfxBatchReport
    {
        public static long TotalGpuBytes(IEnumerable<VfxBatchStat> s) => s.Sum(x => x.GpuBytes);
        public static long TotalCpuBytes(IEnumerable<VfxBatchStat> s) => s.Sum(x => x.CpuBytes);

        /// <summary>Flush idle batches (VFXManager.FlushEmptyBatches) on a level change when any asset holds one: memory back
        /// right away instead of after the project's batch-empty lifetime.</summary>
        public static bool ShouldFlush(IEnumerable<VfxBatchStat> s) => s.Any(x => x.InactiveBatches > 0);

        public static List<string> Warnings(IEnumerable<VfxBatchStat> stats, long gpuBudgetBytes)
        {
            var list = new List<string>();
            var all = stats.ToList();
            foreach (var x in all)
            {
                if (x.UnbatchedInstances > 0)
                    list.Add($"{x.Asset}: {x.UnbatchedInstances} instance(s) not batched (exposed properties or per-instance settings differ)");
                if (x.InstanceCapacity > 0 && x.ActiveInstances * 4 < x.InstanceCapacity && x.InstanceCapacity >= 8)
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

        /// <summary>GPU memory budget for VFX Graph buffers per quality (MB).</summary>
        public static long GpuBudgetBytes(VfxQuality q) => (q == VfxQuality.Low ? 16L : q == VfxQuality.Medium ? 32L : q == VfxQuality.High ? 64L : q == VfxQuality.Ultra ? 128L : 256L) * 1048576L;
    }
}
