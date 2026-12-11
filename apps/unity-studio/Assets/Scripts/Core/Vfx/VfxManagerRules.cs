using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>
    /// The values this game gives Unity's VFX Manager (UnityEngine.VFX.VFXManager, Unity 6000.0 scripting reference).
    /// <see cref="FixedTimeStep"/> is "the fixed interval in which the frame rate updates" and <see cref="MaxDeltaTime"/> is
    /// "the maximum allowed delta time for an update interval"; both are in seconds, and at run time the VFX deltaTime and
    /// fixedDeltaTime stay at or below MaxDeltaTime (Time.timeScale still applies). Engine-free so the rules are tested in the cloud;
    /// Runtime/Vfx/VfxManagerDriver.cs copies them into VFXManager when the VFX Graph package is installed.
    /// </summary>
    public readonly struct VfxClockSettings
    {
        public readonly float FixedTimeStep, MaxDeltaTime;
        public VfxClockSettings(float fixedTimeStep, float maxDeltaTime) { FixedTimeStep = fixedTimeStep; MaxDeltaTime = maxDeltaTime; }

        /// <summary>ProjectSettings/VFXManager.asset as committed (Unity's defaults): 1/60 s step, 0.05 s cap.</summary>
        public static readonly VfxClockSettings ProjectDefault = new VfxClockSettings(1f / 60f, 0.05f);

        /// <summary>Positive, finite, step no longer than the cap (a step above the cap could never run), cap at most a quarter
        /// second (longer hitches would make effects jump instead of catching up).</summary>
        public bool IsValid => Finite(FixedTimeStep) && Finite(MaxDeltaTime) && FixedTimeStep > 0f && MaxDeltaTime > 0f
                               && FixedTimeStep <= MaxDeltaTime + 1e-6f && MaxDeltaTime <= 0.25f;

        static bool Finite(float v) => !float.IsNaN(v) && !float.IsInfinity(v);
        public override string ToString() => $"step {FixedTimeStep:0.#####}s, max {MaxDeltaTime:0.###}s";
    }

    public enum VfxFlushReason { SceneUnloaded, QualityLowered, QualityRaised, Paused, MissionEnded }

    /// <summary>One VisualEffectAsset's batching, as VFXManager.GetBatchedEffectInfos reports it (the Runtime driver copies the
    /// struct's fields here so the summary is testable without Unity).</summary>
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
        /// <summary>Kept-for-reuse batches outweigh the live ones: <see cref="VfxManagerRules.ShouldFlush"/> may reclaim them.</summary>
        public bool IdleHeavy;
        public readonly List<string> Warnings = new List<string>();
        public override string ToString() =>
            $"VFX {Assets} assets · batches {ActiveBatches} live / {InactiveBatches} idle · instances {ActiveInstances} ({UnbatchedInstances} unbatched) · " +
            $"CPU {CpuBytes / 1024} KB · GPU {GpuBytes / 1024} KB";
    }

    public static class VfxManagerRules
    {
        /// <summary>
        /// VFX clock per quality preset. Low (phones, WebGL) steps the VFX Graph simulation at 30 Hz: half the fixed-step
        /// updates, and the cap of 0.1 s keeps a slow frame from bursting particles. Medium–Ultra keep the project default.
        /// Cinematic steps at 120 Hz so slow-motion captures stay smooth. Reduced motion never changes timing (it changes
        /// what spawns: see VfxBudget), so the same quality always gives the same clock.
        /// </summary>
        public static VfxClockSettings ClockFor(VfxQuality q)
        {
            switch (q)
            {
                case VfxQuality.Low: return new VfxClockSettings(1f / 30f, 0.1f);
                case VfxQuality.Cinematic: return new VfxClockSettings(1f / 120f, 1f / 30f);
                default: return VfxClockSettings.ProjectDefault;
            }
        }

        /// <summary>
        /// When to call VFXManager.FlushEmptyBatches ("deallocates all empty batches used in the VFX runtime"; Unity otherwise keeps
        /// them for reuse, for m_BatchEmptyLifetime = 300 s in the project settings). Flush where a hitch is invisible and the
        /// memory is not coming back soon: scene unload, end of a mission, a lower quality preset. Never on pause (the same
        /// effects resume) or on a higher preset (nothing was freed).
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

        /// <summary>Totals and warnings for the debug overlay / logs from GetBatchedEffectInfos samples.</summary>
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
            if (s.IdleHeavy) s.Warnings.Add($"{s.InactiveBatches} idle batches kept for reuse (flush on the next scene change)");
            return s;
        }
    }
}
