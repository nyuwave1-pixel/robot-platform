// Roadmap phase 9: applies the graphics tier (Core/Rendering/GraphicsQuality.cs) and runs dynamic resolution.
// It starts itself after the first scene loads, reads SettingsStore.Current and follows SettingsStore.Changed.
//  - URP asset: renderScale, shadowDistance, shadowCascadeCount, msaaSampleCount. Set by reflection so this file needs no
//    URP reference (and builds in UnityCompileCheck~); a missing property is skipped and logged once.
//  - QualitySettings: lodBias, maximumLODLevel, anisotropicFiltering.
//  - InstancedVegetation reads VegetationDistance / VegetationShadows; VfxDirector gets the tier's VFX quality.
// In the Editor the URP asset and QualitySettings are project assets: the values found at start are put back when play
// mode ends, so playing never edits the project.
using System;
using System.Collections.Generic;
using System.Reflection;
using SpecialSoldier.Core;
using SpecialSoldier.Core.Rendering;
using UnityEngine;
using UnityEngine.Rendering;
using GraphicsTier = SpecialSoldier.Core.Rendering.GraphicsTier;   // UnityEngine.Rendering has its own GraphicsTier

namespace SpecialSoldier.Rendering
{
    public sealed class GraphicsDirector : MonoBehaviour
    {
        static GraphicsDirector _i;
        public static GraphicsDirector I => _i;

        /// <summary>Vegetation draw distance and shadows for <c>InstancedVegetation</c> (no director: no limit).</summary>
        public static float VegetationDistance => _i ? (float)_i.Preset.VegetationDistance : float.MaxValue;
        public static bool VegetationShadows => !_i || _i.Preset.VegetationShadows;

        public GraphicsPreset Preset { get; private set; } = GraphicsQuality.For(GraphicsTier.High);
        public ResolutionGovernor Governor { get; private set; }
        /// <summary>The settings id this tier came from ("auto" or the tier's id).</summary>
        public string SourceId { get; private set; } = "auto";
        public int ScaleChanges { get; private set; }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Boot()
        {
            if (_i || Application.isBatchMode) return;   // batch-mode tests and builds keep the project's own settings
            var go = new GameObject("GraphicsDirector");
            DontDestroyOnLoad(go);
            go.AddComponent<GraphicsDirector>();
        }

        void Awake()
        {
            if (_i && _i != this) { Destroy(gameObject); return; }
            _i = this;
            Remember();
            Apply(SettingsStore.Current);
            SettingsStore.Changed += Apply;
            UnityEngine.SceneManagement.SceneManager.sceneLoaded += OnSceneLoaded;
        }

        void OnDestroy()
        {
            if (_i != this) return;
            SettingsStore.Changed -= Apply;
            UnityEngine.SceneManagement.SceneManager.sceneLoaded -= OnSceneLoaded;
            Restore();
            _i = null;
        }

        void OnApplicationQuit() => Restore();

        void OnSceneLoaded(UnityEngine.SceneManagement.Scene s, UnityEngine.SceneManagement.LoadSceneMode m) => Governor?.Reset();

        public static GraphicsQuality.DeviceInfo Device() => new GraphicsQuality.DeviceInfo(
            SystemInfo.graphicsMemorySize, SystemInfo.processorCount,
            Application.platform == RuntimePlatform.WebGLPlayer, Application.isMobilePlatform);

        /// <summary>Applies the tier the settings ask for. Re-applying the same tier only updates the dynamic-resolution switch.</summary>
        public void Apply(GameSettings s)
        {
            var tier = GraphicsQuality.Resolve(s.GraphicsId, Device());
            bool same = Governor != null && Preset.Tier == tier;
            SourceId = s.GraphicsId;
            if (!same)
            {
                Preset = GraphicsQuality.For(tier);
                Governor = new ResolutionGovernor(Preset);
                ApplyPipeline(Preset, Preset.RenderScale);
                QualitySettings.lodBias = (float)Preset.LodBias;
                QualitySettings.maximumLODLevel = Preset.MaxLodLevel;
                QualitySettings.anisotropicFiltering = Preset.Anisotropic ? AnisotropicFiltering.Enable : AnisotropicFiltering.Disable;
                Vfx.VfxDirector.I.SetQuality(Preset.Vfx);
                Debug.Log($"[Graphics] tier {Preset.Id} ({SourceId}), scale {Preset.RenderScale:0.00}, shadows {Preset.ShadowDistance} m × {Preset.ShadowCascades}, MSAA {Preset.Msaa}");
            }
            Governor.Enabled = s.DynamicResolution;
            if (!s.DynamicResolution && Math.Abs(Governor.Scale - Preset.RenderScale) > 1e-6)
            {
                // switching dynamic resolution off goes back to the tier's own scale
                Governor = new ResolutionGovernor(Preset) { Enabled = false };
                SetPipeline("renderScale", (float)Preset.RenderScale);
            }
        }

        void Update()
        {
            if (Governor == null) return;
            if (Governor.Tick(Time.unscaledDeltaTime * 1000.0))
            {
                SetPipeline("renderScale", (float)Governor.Scale);
                ScaleChanges++;
            }
        }

        // ---- URP asset through reflection ----

        static RenderPipelineAsset Pipeline => QualitySettings.renderPipeline ? QualitySettings.renderPipeline : GraphicsSettings.defaultRenderPipeline;

        static void ApplyPipeline(GraphicsPreset p, double scale)
        {
            SetPipeline("renderScale", (float)scale);
            SetPipeline("shadowDistance", (float)p.ShadowDistance);
            SetPipeline("shadowCascadeCount", p.ShadowCascades);
            SetPipeline("msaaSampleCount", p.Msaa);
        }

        static readonly HashSet<string> Missing = new HashSet<string>();
        static readonly string[] Remembered = { "renderScale", "shadowDistance", "shadowCascadeCount", "msaaSampleCount" };
        readonly Dictionary<string, object> _original = new Dictionary<string, object>();
        float _lodBias; int _maxLod; AnisotropicFiltering _aniso; bool _remembered;

        static PropertyInfo Prop(object asset, string name)
        {
            var pi = asset?.GetType().GetProperty(name, BindingFlags.Public | BindingFlags.Instance);
            return pi != null && pi.CanRead && pi.CanWrite ? pi : null;
        }

        static void SetPipeline(string name, object value)
        {
            var asset = Pipeline;
            var pi = Prop(asset, name);
            if (pi == null)
            {
                if (Missing.Add(name)) Debug.LogWarning($"[Graphics] render pipeline {(asset ? asset.GetType().Name : "none")} has no settable '{name}': skipped");
                return;
            }
            try { pi.SetValue(asset, Convert.ChangeType(value, pi.PropertyType)); }
            catch (Exception e) { if (Missing.Add(name)) Debug.LogWarning($"[Graphics] could not set {name}: {e.Message}"); }
        }

        void Remember()
        {
            var asset = Pipeline;
            foreach (var n in Remembered) { var pi = Prop(asset, n); if (pi != null) _original[n] = pi.GetValue(asset); }
            _lodBias = QualitySettings.lodBias; _maxLod = QualitySettings.maximumLODLevel; _aniso = QualitySettings.anisotropicFiltering;
            _remembered = true;
        }

        void Restore()
        {
            if (!_remembered) return;
            var asset = Pipeline;
            foreach (var kv in _original) { var pi = Prop(asset, kv.Key); if (pi != null) try { pi.SetValue(asset, kv.Value); } catch (Exception) { } }
            QualitySettings.lodBias = _lodBias; QualitySettings.maximumLODLevel = _maxLod; QualitySettings.anisotropicFiltering = _aniso;
            _remembered = false;
        }
    }
}
