using System;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Rendering
{
    public enum GraphicsTier { Low, Medium, High, Ultra }

    /// <summary>Everything one graphics tier sets. Engine-free; <c>Runtime/Rendering/GraphicsDirector.cs</c> applies it to the
    /// URP asset, QualitySettings, the instanced vegetation and the VFX director.</summary>
    public sealed class GraphicsPreset
    {
        public GraphicsTier Tier;
        /// <summary>URP render scale the tier starts at, and the floor/ceiling the dynamic resolution may move it to.</summary>
        public double RenderScale, MinRenderScale, MaxRenderScale;
        public double ShadowDistance;
        public int ShadowCascades;
        /// <summary>QualitySettings.lodBias (higher keeps detailed LODs farther) and maximumLODLevel (1 = never LOD0).</summary>
        public double LodBias;
        public int MaxLodLevel;
        /// <summary>Instanced vegetation (trees, palms, rocks): cell draw distance in metres and whether it casts shadows. The
        /// fog ends at 240 m, so anything past that is only for the clear sky preset.</summary>
        public double VegetationDistance;
        public bool VegetationShadows;
        public bool Anisotropic;
        public int Msaa;
        public VfxQuality Vfx;

        public string Id => Tier.ToString().ToLowerInvariant();

        /// <summary>One line for the Control Center's Rendering tab (and logs), e.g.
        /// "LOW · scale 0.75 (0.50–0.85) · shadows 40 m × 1 · LOD bias 0.6, max LOD 1 · vegetation 180 m, no shadows · aniso off · MSAA off · VFX Low".</summary>
        public string Describe()
        {
            var inv = System.Globalization.CultureInfo.InvariantCulture;
            return string.Format(inv, "{0} · scale {1:0.00} ({2:0.00}–{3:0.00}) · shadows {4:0} m × {5} · LOD bias {6:0.0#}, max LOD {7} · " +
                "vegetation {8:0} m, {9} · aniso {10} · MSAA {11} · VFX {12}",
                Id.ToUpperInvariant(), RenderScale, MinRenderScale, MaxRenderScale, ShadowDistance, ShadowCascades, LodBias, MaxLodLevel,
                VegetationDistance, VegetationShadows ? "shadows" : "no shadows", Anisotropic ? "on" : "off", Msaa > 1 ? Msaa + "×" : "off", Vfx);
        }
    }

    /// <summary>
    /// Roadmap phase 9: graphics tiers, the automatic first choice per device, and the dynamic-resolution governor.
    /// These are starting values chosen before any PC measurement (PERFORMANCE_BASELINE.md has none yet); the baseline run
    /// decides whether they move. Tests hold the tiers in order (every step up costs more, never less).
    /// </summary>
    public static class GraphicsQuality
    {
        /// <summary>Frame rate the governor aims for. 60 on every tier: a lower tier is how a slow PC reaches it.</summary>
        public const double TargetFps = 60;

        public static readonly GraphicsPreset[] All =
        {
            new GraphicsPreset { Tier = GraphicsTier.Low, RenderScale = 0.75, MinRenderScale = 0.5, MaxRenderScale = 0.85,
                ShadowDistance = 40, ShadowCascades = 1, LodBias = 0.6, MaxLodLevel = 1,
                VegetationDistance = 180, VegetationShadows = false, Anisotropic = false, Msaa = 1, Vfx = VfxQuality.Low },
            new GraphicsPreset { Tier = GraphicsTier.Medium, RenderScale = 0.9, MinRenderScale = 0.6, MaxRenderScale = 1.0,
                ShadowDistance = 70, ShadowCascades = 2, LodBias = 1.0, MaxLodLevel = 0,
                VegetationDistance = 260, VegetationShadows = false, Anisotropic = true, Msaa = 1, Vfx = VfxQuality.Medium },
            new GraphicsPreset { Tier = GraphicsTier.High, RenderScale = 1.0, MinRenderScale = 0.7, MaxRenderScale = 1.0,
                ShadowDistance = 110, ShadowCascades = 2, LodBias = 1.5, MaxLodLevel = 0,
                VegetationDistance = 420, VegetationShadows = true, Anisotropic = true, Msaa = 2, Vfx = VfxQuality.High },
            new GraphicsPreset { Tier = GraphicsTier.Ultra, RenderScale = 1.0, MinRenderScale = 0.8, MaxRenderScale = 1.0,
                ShadowDistance = 150, ShadowCascades = 4, LodBias = 2.0, MaxLodLevel = 0,
                VegetationDistance = 420, VegetationShadows = true, Anisotropic = true, Msaa = 4, Vfx = VfxQuality.Ultra },
        };

        public static GraphicsPreset For(GraphicsTier t) => All[(int)t];

        /// <summary>Settings ids: "auto" plus one per tier.</summary>
        public static readonly string[] Ids = { "auto", "low", "medium", "high", "ultra" };

        public static bool IsValidId(string id) => Array.IndexOf(Ids, id) >= 0;

        /// <summary>The tier for a settings id; "auto" (or anything unknown) asks <see cref="AutoTier"/>.</summary>
        public static GraphicsTier Resolve(string id, in DeviceInfo device)
        {
            for (int t = 0; t < All.Length; t++) if (All[t].Id == id) return (GraphicsTier)t;
            return AutoTier(device);
        }

        /// <summary>What Unity's SystemInfo tells about the device (the runtime fills it; tests make their own).</summary>
        public readonly struct DeviceInfo
        {
            public readonly int GpuMemoryMb, CpuCores;
            public readonly bool WebGL, Mobile;
            public DeviceInfo(int gpuMemoryMb, int cpuCores, bool webgl, bool mobile)
            { GpuMemoryMb = gpuMemoryMb; CpuCores = cpuCores; WebGL = webgl; Mobile = mobile; }
        }

        /// <summary>First choice before any frame is measured. Phones start Low. WebGL is held to Medium: browsers report little
        /// or no GPU memory, and the build already struggled with size (HANDOFF). Desktop goes by GPU memory and cores; the
        /// governor then trims the render scale if the guess was too high.</summary>
        public static GraphicsTier AutoTier(in DeviceInfo d)
        {
            if (d.Mobile) return GraphicsTier.Low;
            GraphicsTier t;
            if (d.GpuMemoryMb >= 8000 && d.CpuCores >= 8) t = GraphicsTier.Ultra;
            else if (d.GpuMemoryMb >= 4000 && d.CpuCores >= 4) t = GraphicsTier.High;
            else if (d.GpuMemoryMb >= 2000) t = GraphicsTier.Medium;
            else t = GraphicsTier.Low;
            if (d.WebGL && t > GraphicsTier.Medium) t = GraphicsTier.Medium;
            return t;
        }
    }

    /// <summary>
    /// Dynamic resolution: moves the render scale inside the tier's range from measured frame times. It lowers quickly when
    /// frames run long (1 s over budget) and raises slowly when there is room (3 s well under), so it does not pump back and
    /// forth. Hitches (a frame over 250 ms: loading, a GC, alt-tab) and the first second after a reset are ignored.
    /// </summary>
    public sealed class ResolutionGovernor
    {
        public const double Step = 0.05;
        public const double OverFactor = 1.15, UnderFactor = 0.75;
        public const double DownAfter = 1.0, UpAfter = 3.0, Warmup = 1.0, HitchMs = 250, Smoothing = 0.1;

        readonly GraphicsPreset _p;
        readonly double _targetMs;
        double _over, _under, _warm;

        public double Scale { get; private set; }
        /// <summary>Smoothed frame time in milliseconds (exponential average, 0 until the first frame counts).</summary>
        public double AverageMs { get; private set; }
        public bool Enabled = true;
        public double TargetMs => _targetMs;

        public ResolutionGovernor(GraphicsPreset preset, double targetFps = GraphicsQuality.TargetFps)
        {
            _p = preset ?? throw new ArgumentNullException(nameof(preset));
            _targetMs = 1000.0 / targetFps;
            Scale = preset.RenderScale;
            Reset();
        }

        /// <summary>Forget the history (after a scene load or a tier change): the next second only warms the average up.</summary>
        public void Reset() { _over = _under = 0; _warm = Warmup; AverageMs = 0; }

        /// <summary>Feeds one frame (unscaled milliseconds). True when <see cref="Scale"/> changed.</summary>
        public bool Tick(double frameMs)
        {
            if (!(frameMs > 0) || frameMs > HitchMs) return false;
            double dt = frameMs / 1000.0;
            AverageMs = AverageMs <= 0 ? frameMs : AverageMs + (frameMs - AverageMs) * Smoothing;
            if (_warm > 0) { _warm -= dt; return false; }
            if (!Enabled) return false;

            if (AverageMs > _targetMs * OverFactor) { _over += dt; _under = 0; }
            else if (AverageMs < _targetMs * UnderFactor) { _under += dt; _over = 0; }
            else { _over = 0; _under = 0; }

            double next = Scale;
            if (_over >= DownAfter) { next = Math.Max(_p.MinRenderScale, Scale - Step); _over = 0; }
            else if (_under >= UpAfter) { next = Math.Min(_p.MaxRenderScale, Scale + Step); _under = 0; }
            next = Math.Round(next, 4);
            if (next == Scale) return false;
            Scale = next;
            return true;
        }
    }
}
