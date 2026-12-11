using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;
using UnityEngine;
using UnityEngine.SceneManagement;
#if SS_HAS_VFX
using UnityEngine.VFX;
#endif

namespace SpecialSoldier.Vfx
{
    /// <summary>
    /// The VFXManager calls VfxDirector does not make (docs: script-reference/unityengine/vfx/vfxmanager):
    ///  - on every scene unload, VFXManager.FlushEmptyBatches() frees VFX Graph batches the old level left idle
    ///    (otherwise they stay until the project's batch-empty lifetime, 300 s here);
    ///  - <see cref="Snapshot"/> reads VFXManager.GetBatchedEffectInfos for Control Center ▸ Performance.
    /// fixedTimeStep / maxDeltaTime are set by VfxDirector.SetQuality (Core VfxManagerSettings). URP itself calls
    /// PrepareCamera / ProcessCameraCommand each frame, so nothing here touches cameras.
    /// </summary>
    public static class VfxManagerSetup
    {
        public static int Flushes { get; private set; }

#if SS_HAS_VFX
        static readonly List<VFXBatchedEffectInfo> Infos = new List<VFXBatchedEffectInfo>();

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Boot()
        {
            Flushes = 0;
            SceneManager.sceneUnloaded -= OnUnloaded;
            SceneManager.sceneUnloaded += OnUnloaded;
        }

        static void OnUnloaded(Scene _)
        {
            if (!SystemInfo.supportsComputeShaders) return;
            VFXManager.FlushEmptyBatches();
            Flushes++;
        }

        public static void FlushNow() { if (SystemInfo.supportsComputeShaders) { VFXManager.FlushEmptyBatches(); Flushes++; } }
#else
        public static void FlushNow() { }
#endif

        /// <summary>Batching stats of every VFX Graph asset in use (empty when none is loaded or compute is unavailable).</summary>
        public static List<VfxBatchStat> Snapshot()
        {
            var list = new List<VfxBatchStat>();
#if SS_HAS_VFX
            if (!SystemInfo.supportsComputeShaders) return list;
            Infos.Clear();
            VFXManager.GetBatchedEffectInfos(Infos);
            foreach (var i in Infos)
                list.Add(new VfxBatchStat
                {
                    Asset = i.vfxAsset ? i.vfxAsset.name : "(unloaded)",
                    ActiveBatches = (int)i.activeBatchCount, InactiveBatches = (int)i.inactiveBatchCount,
                    ActiveInstances = (int)i.activeInstanceCount, UnbatchedInstances = (int)i.unbatchedInstanceCount,
                    MaxInstancesPerBatch = (int)i.maxInstancePerBatchCapacity, InstanceCapacity = (int)i.totalInstanceCapacity,
                    CpuBytes = (long)i.totalCPUSizeInBytes, GpuBytes = (long)i.totalGPUSizeInBytes,
                });
#endif
            return list;
        }
    }
}
