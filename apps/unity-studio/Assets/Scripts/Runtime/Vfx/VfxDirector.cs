using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;
using UnityEngine;
#if SS_HAS_VFX
using UnityEngine.VFX;
#endif

namespace SpecialSoldier.Vfx
{
    /// <summary>
    /// Plays registered effects (Core.Vfx.VfxRegistry ids: "impact.metal", "explosion.grenade", …) from prefabs, with pooling,
    /// quality budgets, distance LOD and culling (VfxRegistry.Decide). Prefabs live in Resources:
    /// <c>Vfx/Graph/&lt;id&gt;</c> (a VisualEffect — VFX Graph, needs compute shaders) and/or <c>Vfx/Particles/&lt;id&gt;</c>
    /// (Shuriken, runs everywhere incl. WebGL). The Graph prefab wins when the device supports compute shaders.
    /// <see cref="Play"/> returns false when the id has no prefab, so callers (SliceFx) keep their built-in effect.
    /// <see cref="SetQuality"/> also sets Unity's global <c>VFXManager.fixedTimeStep</c> / <c>maxDeltaTime</c>
    /// (Core.Vfx.VfxManagerSettings). Visual only: nothing here touches damage, hits or game state.
    /// </summary>
    public sealed class VfxDirector : MonoBehaviour
    {
        static VfxDirector _i;
        public static VfxDirector I { get { if (!_i) { _i = new GameObject("VfxDirector").AddComponent<VfxDirector>(); DontDestroyOnLoad(_i.gameObject); } return _i; } }
        public static bool Exists => _i;

        /// <summary>Counters for PlayMode tests and the profiler overlay.</summary>
        public static int Spawned, Culled, Missing, Recycled;

        /// <exclude />
        sealed class Slot
        {
            public GameObject Go; public ParticleSystem[] Systems; public short[][] Bursts; public Light[] Lights;
            public float Until; public bool Lit;
#if SS_HAS_VFX
            public VisualEffect Graph;
#endif
        }

        sealed class Pool
        {
            public EffectDefinition Def; public VfxBackend Backend; public GameObject Prefab;
            public Slot[] Slots; public PoolLedger Ledger;
        }

        readonly VfxRegistry _registry = VfxRegistry.Default();
        readonly Dictionary<string, Pool> _pools = new Dictionary<string, Pool>();
        readonly HashSet<string> _absent = new HashSet<string>();
        VfxBudget _budget = VfxBudget.For(VfxQuality.High);
        public VfxQuality Quality => _budget.Quality;
        public VfxRegistry Registry => _registry;
        static readonly int ParticleScaleId = Shader.PropertyToID("ParticleScale");

        void Awake() { if (_i && _i != this) { Destroy(gameObject); return; } _i = this; SetQuality(_budget.Quality); }

        /// <summary>Quality preset: effect budgets plus the global VFX Graph simulation step.</summary>
        public void SetQuality(VfxQuality q)
        {
            var old = _budget.Quality;
            _budget = VfxBudget.For(q);
#if SS_HAS_VFX
            var s = VfxManagerSettings.For(q);
            VFXManager.fixedTimeStep = s.FixedTimeStep;
            VFXManager.maxDeltaTime = s.MaxDeltaTime;
            // Lowering the preset frees the now-empty VFX Graph batches (same or higher keeps them for reuse).
            VfxBatchMemory.OnQualityChanged(old, q);
#endif
        }

        /// <summary>True when the id has a prefab this device can play (after the first lookup the answer is cached).</summary>
        public bool Has(string id) => GetPool(id) != null;

        /// <summary>Plays an effect at a point. False = no prefab for this id, the caller should draw its own fallback.
        /// True also when the effect was deliberately culled (too far / over budget) — that is a decision, not a miss.</summary>
        public bool Play(string id, Vector3 position, Quaternion rotation)
        {
            var pool = GetPool(id);
            if (pool == null) { Missing++; return false; }
            var cam = Camera.main;
            float dist = cam ? Vector3.Distance(cam.transform.position, position) : 0f;
            float now = Time.time;
            int live = 0, lights = 0;
            foreach (var p in _pools.Values) { p.Ledger.Expire(now); live += p.Ledger.Live; foreach (var s in p.Slots) if (s != null && s.Lit && s.Until > now) lights++; }
            var d = VfxRegistry.Decide(pool.Def, dist, _budget, live, lights);
            if (!d.Spawn) { Culled++; return true; }

            int before = pool.Ledger.Recycled;
            int k = pool.Ledger.Take(now, pool.Def.Lifetime);
            if (pool.Ledger.Recycled > before) Recycled++;
            var slot = pool.Slots[k] ?? (pool.Slots[k] = MakeSlot(pool));
            slot.Until = now + pool.Def.Lifetime; slot.Lit = d.Light;
            slot.Go.SetActive(false);
            slot.Go.transform.SetPositionAndRotation(position, rotation);
            foreach (var l in slot.Lights) l.enabled = d.Light;
            slot.Go.SetActive(true);
#if SS_HAS_VFX
            if (slot.Graph)
            {
                if (slot.Graph.HasFloat(ParticleScaleId)) slot.Graph.SetFloat(ParticleScaleId, d.ParticleScale);
                slot.Graph.Reinit(); slot.Graph.Play();
            }
#endif
            for (int i = 0; i < slot.Systems.Length; i++)
            {
                var ps = slot.Systems[i]; var em = ps.emission;
                for (int b = 0; b < slot.Bursts[i].Length; b++)
                {
                    var burst = em.GetBurst(b);
                    burst.count = VfxBackendRules.ScaledCount(slot.Bursts[i][b], d.ParticleScale);
                    em.SetBurst(b, burst);
                }
                ps.Clear(false); ps.Play(false);
            }
            Spawned++;
            return true;
        }

        Pool GetPool(string id)
        {
            if (string.IsNullOrEmpty(id) || _absent.Contains(id)) return null;
            if (_pools.TryGetValue(id, out var pool)) return pool;
            if (!_registry.TryGet(id, out var def)) { _absent.Add(id); return null; }
            bool compute = SystemInfo.supportsComputeShaders;
            var graph = compute ? Resources.Load<GameObject>(VfxBackendRules.Path(VfxBackend.Graph, id)) : null;
#if !SS_HAS_VFX
            graph = null;
#endif
            var particles = graph ? null : Resources.Load<GameObject>(VfxBackendRules.Path(VfxBackend.Particles, id));
            var backend = VfxBackendRules.Choose(compute, graph, particles);
            if (backend == VfxBackend.None) { _absent.Add(id); return null; }
            pool = new Pool { Def = def, Backend = backend, Prefab = backend == VfxBackend.Graph ? graph : particles, Slots = new Slot[def.PoolSize], Ledger = new PoolLedger(def.PoolSize) };
            _pools[id] = pool;
            return pool;
        }

        Slot MakeSlot(Pool pool)
        {
            var go = Instantiate(pool.Prefab, transform);
            go.name = pool.Def.Id; go.SetActive(false);
            var s = new Slot { Go = go, Systems = go.GetComponentsInChildren<ParticleSystem>(true), Lights = go.GetComponentsInChildren<Light>(true) };
            s.Bursts = new short[s.Systems.Length][];
            for (int i = 0; i < s.Systems.Length; i++)
            {
                var ps = s.Systems[i]; var main = ps.main; main.playOnAwake = false; main.stopAction = ParticleSystemStopAction.None;
                var em = ps.emission; s.Bursts[i] = new short[em.burstCount];
                for (int b = 0; b < em.burstCount; b++) s.Bursts[i][b] = (short)Mathf.Clamp(Mathf.RoundToInt(em.GetBurst(b).count.constant), 0, short.MaxValue);
            }
#if SS_HAS_VFX
            s.Graph = go.GetComponentInChildren<VisualEffect>(true);
#endif
            return s;
        }

        void Update()
        {
            float now = Time.time;
            foreach (var p in _pools.Values)
                foreach (var s in p.Slots)
                    if (s != null && s.Go.activeSelf && s.Until <= now) s.Go.SetActive(false);
        }

        /// <summary>Drops every pooled instance (scene change, quality reload); prefabs are looked up again on the next play.</summary>
        public void Clear()
        {
            foreach (var p in _pools.Values) foreach (var s in p.Slots) if (s != null) Destroy(s.Go);
            _pools.Clear(); _absent.Clear();
        }

        void OnDestroy() { if (_i == this) _i = null; }
    }
}
