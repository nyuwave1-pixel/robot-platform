using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Vfx
{
    // VFX Graph batch memory (UnityEngine.VFX.VFXManager, Unity 6000.0 scripting reference). The simulation clock per quality
    // (fixedTimeStep / maxDeltaTime) is VfxManagerSettings in VfxRuntimeRules.cs, applied by VfxDirector.SetQuality; this file
    // only covers the two batch APIs: FlushEmptyBatches ("deallocates all empty batches used in the VFX runtime"; Unity keeps
    // them for reuse, m_BatchEmptyLifetime = 300 s in ProjectSettings/VFXManager.asset) and GetBatchedEffectInfos.

    public enum VfxFlushReason { SceneUnloaded, QualityLowered, QualityRaised, Paused, MissionEnded, Check }

    /// <summary>One VisualEffectAsset's batching as VFXManager.GetBatchedEffectInfos reports it (copied out of the
    /// VFXBatchedEffectInfo struct by Runtime/Vfx/VfxBatchMemory.cs so the summary is testable without Unity).</summary>
    public struct VfxBatchSample
    {
        public string Asset;
        public int ActiveBatches, InactiveBatches, ActiveInstances, UnbatchedInstances, InstanceCapacity;
        public long CpuBytes, GpuBytes;
    }

    public sealed class VfxBatchSummary
    {
        public int Assets, ActiveBatches, InactiveBatches, ActiveInstances, UnbatchedInstances;
        public long CpuBytes, GpuBytes;
        /// <summary>Kept-for-reuse batches outweigh the live ones by more than 2:1.</summary>
        public bool IdleHeavy;
        public readonly List<string> Warnings = new List<string>();
        public override string ToString() =>
            $"VFX {Assets} assets · batches {ActiveBatches} live / {InactiveBatches} idle · instances {ActiveInstances} ({UnbatchedInstances} unbatched) · " +
            $"CPU {CpuBytes / 1024} KB · GPU {GpuBytes / 1024} KB";
    }

    public static class VfxBatchRules
    {
        /// <summary>
        /// When to flush empty batches: where a hitch is invisible and the memory is not coming back soon (scene unload, end of a
        /// mission, a lower quality preset). Never on pause (the same effects resume) or on a higher preset (nothing was freed).
        /// A periodic <see cref="VfxFlushReason.Check"/> flushes only when idle batches dominate.
        /// </summary>
        public static bool ShouldFlush(VfxFlushReason reason, VfxBatchSummary current = null)
        {
            switch (reason)
            {
                case VfxFlushReason.SceneUnloaded:
                case VfxFlushReason.MissionEnded:
                case VfxFlushReason.QualityLowered: return true;
                case VfxFlushReason.Paused:
                case VfxFlushReason.QualityRaised: return false;
                default: return current != null && current.IdleHeavy;
            }
        }

        /// <summary>Lower preset = a lower <see cref="VfxQuality"/> value (Low &lt; Medium &lt; … &lt; Cinematic).</summary>
        public static VfxFlushReason ForQualityChange(VfxQuality from, VfxQuality to) =>
            to < from ? VfxFlushReason.QualityLowered : VfxFlushReason.QualityRaised;

        /// <summary>Totals and warnings for the debug overlay / logs.</summary>
        public static VfxBatchSummary Summarize(IEnumerable<VfxBatchSample> samples)
        {
            var s = new VfxBatchSummary();
            if (samples == null) return s;
            foreach (var b in samples)
            {
                s.Assets++;
                s.ActiveBatches += Math.Max(0, b.ActiveBatches); s.InactiveBatches += Math.Max(0, b.InactiveBatches);
                s.ActiveInstances += Math.Max(0, b.ActiveInstances); s.UnbatchedInstances += Math.Max(0, b.UnbatchedInstances);
                s.CpuBytes += Math.Max(0L, b.CpuBytes); s.GpuBytes += Math.Max(0L, b.GpuBytes);
                if (b.UnbatchedInstances > 0) s.Warnings.Add($"{b.Asset}: {b.UnbatchedInstances} instance(s) not batched");
                if (b.InstanceCapacity > 0 && b.ActiveInstances > b.InstanceCapacity) s.Warnings.Add($"{b.Asset}: more instances than batch capacity");
            }
            s.IdleHeavy = s.InactiveBatches > 0 && s.InactiveBatches > s.ActiveBatches * 2;
            if (s.IdleHeavy) s.Warnings.Add($"{s.InactiveBatches} idle batches kept for reuse (flushed on the next scene change)");
            return s;
        }
    }
}
