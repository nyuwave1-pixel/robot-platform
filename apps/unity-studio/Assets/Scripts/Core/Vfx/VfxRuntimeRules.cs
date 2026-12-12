using System;

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>
    /// Values for Unity's <c>UnityEngine.VFX.VFXManager</c> (Unity 6 script reference): <c>fixedTimeStep</c> is the interval
    /// VFX Graph simulates at, <c>maxDeltaTime</c> caps how much time one update may simulate (both in seconds, both scaled by
    /// <c>Time.timeScale</c>). The project default (ProjectSettings/VFXManager.asset) is 1/60 s and 0.05 s.
    /// Lower presets simulate less often; every preset keeps maxDeltaTime ≥ fixedTimeStep and at most
    /// <see cref="MaxCatchUpSteps"/> fixed steps per frame, so a hitch never turns into a burst of catch-up simulation.
    /// </summary>
    public readonly struct VfxManagerSettings
    {
        public readonly float FixedTimeStep, MaxDeltaTime;
        public VfxManagerSettings(float fixedTimeStep, float maxDeltaTime) { FixedTimeStep = fixedTimeStep; MaxDeltaTime = maxDeltaTime; }

        public const float ProjectFixedTimeStep = 1f / 60f, ProjectMaxDeltaTime = 0.05f;
        public const int MaxCatchUpSteps = 4;

        public static VfxManagerSettings For(VfxQuality q)
        {
            switch (q)
            {
                case VfxQuality.Low: return new VfxManagerSettings(1f / 30f, 0.1f);
                case VfxQuality.Medium: return new VfxManagerSettings(1f / 45f, 0.0666667f);
                case VfxQuality.High: return new VfxManagerSettings(ProjectFixedTimeStep, ProjectMaxDeltaTime);
                case VfxQuality.Ultra: return new VfxManagerSettings(ProjectFixedTimeStep, ProjectMaxDeltaTime);
                default: return new VfxManagerSettings(1f / 120f, ProjectMaxDeltaTime);   // Cinematic: smoother slow motion
            }
        }

        /// <summary>Fixed steps one update may run (maxDeltaTime / fixedTimeStep, rounded down).</summary>
        public int CatchUpSteps => (int)Math.Floor(MaxDeltaTime / FixedTimeStep + 1e-4f);
    }

    /// <summary>Which kind of prefab an effect plays with.</summary>
    public enum VfxBackend { None, Graph, Particles }

    /// <summary>
    /// VFX Graph needs compute shaders (not available on WebGL and some low-end devices); Shuriken particles run everywhere.
    /// Big effects prefer a Graph prefab when the device can run it; anything else, or a missing Graph prefab, falls back to
    /// the Particles prefab; with neither the caller keeps its old built-in effect.
    /// </summary>
    public static class VfxBackendRules
    {
        public static VfxBackend Choose(bool supportsCompute, bool hasGraphPrefab, bool hasParticlePrefab)
        {
            if (supportsCompute && hasGraphPrefab) return VfxBackend.Graph;
            if (hasParticlePrefab) return VfxBackend.Particles;
            return VfxBackend.None;
        }

        /// <summary>Resources path of an effect prefab: Graph prefabs in <c>Resources/Vfx/Graph</c>, Shuriken in
        /// <c>Resources/Vfx/Particles</c>, file name = effect id ("impact.metal" → "Vfx/Graph/impact.metal").</summary>
        public static string Path(VfxBackend b, string id) => b == VfxBackend.Graph ? "Vfx/Graph/" + id : b == VfxBackend.Particles ? "Vfx/Particles/" + id : "";

        /// <summary>Burst size after quality and LOD scaling: never 0 for a spawned effect, so a far impact still shows a puff.</summary>
        public static int ScaledCount(int authored, float particleScale) => authored <= 0 ? 0 : Math.Max(1, (int)Math.Round(authored * Math.Max(0f, particleScale)));
    }
}
