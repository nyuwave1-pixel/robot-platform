// VFX Graph batch memory: frees empty batches at scene changes (VFXManager.FlushEmptyBatches) and reports batch use
// (VFXManager.GetBatchedEffectInfos). Rules in Core/Vfx/VfxBatchRules.cs. The simulation clock is VfxDirector.SetQuality's job;
// VfxDirector.SetQuality calls VfxBatchMemory.OnQualityChanged(old, new), so lowering the preset frees empty batches.
// URP already calls VFXManager.PrepareCamera / ProcessCameraCommand each frame (the 6000.0 reference: HDRP and URP implement
// those calls), so nothing here touches rendering.
#if SS_HAS_VFX
using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.VFX;

namespace SpecialSoldier
{
    public static class VfxBatchMemory
    {
        /// <summary>How many times empty batches were freed since load (PlayMode tests read it).</summary>
        public static int Flushes { get; private set; }

        static readonly List<VFXBatchedEffectInfo> _infos = new List<VFXBatchedEffectInfo>();
        static readonly List<VfxBatchSample> _samples = new List<VfxBatchSample>();

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Install()
        {
            SceneManager.sceneUnloaded -= OnUnloaded;
            SceneManager.sceneUnloaded += OnUnloaded;
        }

        static void OnUnloaded(Scene s) => Flush(VfxFlushReason.SceneUnloaded);

        public static void OnQualityChanged(VfxQuality from, VfxQuality to) => Flush(VfxBatchRules.ForQualityChange(from, to));

        /// <summary>Frees empty batches when the rules say so; a Check only reads the numbers first.</summary>
        public static bool Flush(VfxFlushReason reason)
        {
            if (!VfxBatchRules.ShouldFlush(reason, reason == VfxFlushReason.Check ? Report() : null)) return false;
            VFXManager.FlushEmptyBatches(); Flushes++;
            return true;
        }

        /// <summary>Batch use of every active VisualEffectAsset, summarised for logs / a debug HUD. Reuses its lists.</summary>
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
            return VfxBatchRules.Summarize(_samples);
        }
    }
}
#endif
