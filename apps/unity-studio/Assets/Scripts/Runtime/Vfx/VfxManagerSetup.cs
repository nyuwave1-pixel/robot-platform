using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.VFX;

namespace SpecialSoldier.Vfx
{
    /// <summary>
    /// Runtime side of UnityEngine.VFX.VFXManager (docs: script-reference/unityengine/vfx/vfxmanager):
    ///  - <see cref="Apply"/> sets VFXManager.fixedTimeStep / maxDeltaTime from the VFX quality preset (Core VfxSimSettings);
    ///  - on every scene unload, VFXManager.FlushEmptyBatches() frees VFX Graph batches left idle by the old level
    ///    (otherwise they live until the project's "batch empty lifetime");
    ///  - <see cref="Snapshot"/> reads VFXManager.GetBatchedEffectInfos for the Control Center ▸ Performance tab.
    /// URP itself calls PrepareCamera / ProcessCameraCommand each frame; nothing here touches cameras.
    /// The module ships with the engine, so this works before any VFX Graph asset exists (stats are then empty).
    /// </summary>
    public static class VfxManagerSetup
    {
        public static VfxSimSettings Current { get; private set; }
        public static int Flushes { get; private set; }
        public static bool ComputeShaders => SystemInfo.supportsComputeShaders;
        static readonly List<VFXBatchedEffectInfo> Infos = new List<VFXBatchedEffectInfo>();

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        static void Boot()
        {
            SceneManager.sceneUnloaded -= OnUnloaded;
            SceneManager.sceneUnloaded += OnUnloaded;
            Flushes = 0;
            Apply(VfxQuality.High);
        }

        public static void Apply(VfxQuality q)
        {
            Current = VfxSimSettings.For(q);
            VFXManager.fixedTimeStep = Current.FixedTimeStep;
            VFXManager.maxDeltaTime = Current.MaxDeltaTime;
        }

        static void OnUnloaded(Scene _)
        {
            if (!ComputeShaders) return;
            VFXManager.FlushEmptyBatches();
            Flushes++;
        }

        /// <summary>Batching stats of every VFX Graph asset in use (empty when none is loaded or compute is unavailable).</summary>
        public static List<VfxBatchStat> Snapshot()
        {
            var list = new List<VfxBatchStat>();
            if (!ComputeShaders) return list;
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
            return list;
        }
    }
}
