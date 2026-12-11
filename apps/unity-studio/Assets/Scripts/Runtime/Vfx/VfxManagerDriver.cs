// Copies the engine-free VFX Manager rules (Core/Vfx/VfxManagerRules.cs) into Unity's UnityEngine.VFX.VFXManager.
// Compiled only when the Visual Effect Graph package is installed (SS_HAS_VFXGRAPH, see SpecialSoldier.Runtime.asmdef), so the
// project still builds without it. URP already calls VFXManager.PrepareCamera / ProcessCameraCommand every frame (the 6000.0
// reference says HDRP and URP implement those calls), so nothing here touches rendering: only the clock and batch memory.
#if SS_HAS_VFXGRAPH
using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.VFX;

namespace SpecialSoldier
{
    public static class VfxManagerDriver
    {
        /// <summary>Current preset. Phones and WebGL start at Low, desktop at High; settings code calls <see cref="SetQuality"/>.</summary>
        public static VfxQuality Quality { get; private set; } =
#if UNITY_WEBGL || UNITY_ANDROID || UNITY_IOS
            VfxQuality.Low;
#else
            VfxQuality.High;
#endif
        /// <summary>What was last written to VFXManager (PlayMode tests read it).</summary>
        public static VfxClockSettings Applied { get; private set; }
        public static int Flushes { get; private set; }

        static readonly List<VFXBatchedEffectInfo> _infos = new List<VFXBatchedEffectInfo>();
        static readonly List<VfxBatchSample> _samples = new List<VfxBatchSample>();

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Install()
        {
            SceneManager.sceneUnloaded -= OnUnloaded;
            SceneManager.sceneUnloaded += OnUnloaded;
            Apply(Quality);
        }

        static void OnUnloaded(Scene s) => Flush(VfxFlushReason.SceneUnloaded);

        /// <summary>Change preset: new clock now; a lower preset also frees the batches the richer one kept.</summary>
        public static void SetQuality(VfxQuality q)
        {
            var old = Quality; Quality = q; Apply(q);
            if (q < old) Flush(VfxFlushReason.QualityLowered);
        }

        static void Apply(VfxQuality q)
        {
            var c = VfxManagerRules.ClockFor(q);
            if (!c.IsValid) { Debug.LogWarning("[VFX] invalid clock for " + q + ": " + c); return; }
            VFXManager.maxDeltaTime = c.MaxDeltaTime;     // cap first so the step is never above it
            VFXManager.fixedTimeStep = c.FixedTimeStep;
            Applied = c;
        }

        /// <summary>FlushEmptyBatches "deallocates all empty batches used in the VFX runtime"; the rules decide when.</summary>
        public static bool Flush(VfxFlushReason reason)
        {
            if (!VfxManagerRules.ShouldFlush(reason, reason > VfxFlushReason.MissionEnded ? Report() : null)) return false;
            VFXManager.FlushEmptyBatches(); Flushes++;
            return true;
        }

        /// <summary>Batch use of every active VisualEffectAsset (VFXManager.GetBatchedEffectInfos), summarised for logs / debug HUD.</summary>
        public static VfxBatchSummary Report()
        {
            _infos.Clear(); _samples.Clear();
            VFXManager.GetBatchedEffectInfos(_infos);
            foreach (var i in _infos)
                _samples.Add(new VfxBatchSample
                {
                    Asset = i.vfxAsset ? i.vfxAsset.name : "(none)",
                    ActiveBatches = (int)i.activeBatchCount, InactiveBatches = (int)i.inactiveBatchCount,
                    ActiveInstances = (int)i.activeInstanceCount, UnbatchedInstances = (int)i.unbatchedInstanceCount,
                    InstanceCapacity = (int)i.totalInstanceCapacity,
                    CpuBytes = (long)i.totalCPUSizeInBytes, GpuBytes = (long)i.totalGPUSizeInBytes,
                });
            return VfxManagerRules.Summarize(_samples);
        }
    }
}
#endif
