using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;
using UnityEngine;

namespace SpecialSoldier.Vfx
{
    /// <summary>
    /// Plays the registry's effects (muzzle.*, impact.*, explosion.*, smoke.*, fire.small, glass.shatter, dust.land) as pooled
    /// Shuriken particle systems built from Core <see cref="VfxRecipes"/>: works on every platform, WebGL included.
    /// Each spawn goes through <see cref="VfxRegistry.Decide"/> (quality, distance LOD, culling, live budget, light budget).
    /// Textures are generated at start (no texture assets, nothing to license). Created on first use.
    /// Large effects can later switch to VFX Graph per <see cref="VfxBackendRules"/> once .vfx assets exist.
    /// </summary>
    public sealed class VfxSpawner : MonoBehaviour
    {
        static VfxSpawner _i;
        public static VfxSpawner I { get { if (!_i) _i = new GameObject("VfxSpawner").AddComponent<VfxSpawner>(); return _i; } }

        public VfxBudget Budget { get; private set; } = VfxBudget.For(VfxQuality.High);
        public int Spawned { get; private set; }
        public int Culled { get; private set; }
        public int LiveEffects { get; private set; }
        public int LiveLights { get; private set; }

        readonly VfxRegistry _registry = VfxRegistry.Default();
        readonly Dictionary<string, EffectRecipe> _recipes = VfxRecipes.Default();
        readonly Dictionary<string, Pool> _pools = new Dictionary<string, Pool>();
        readonly Dictionary<ParticleTexture, Texture2D> _tex = new Dictionary<ParticleTexture, Texture2D>();
        readonly Dictionary<(ParticleTexture, bool), Material> _mats = new Dictionary<(ParticleTexture, bool), Material>();
        Light[] _lights; float[] _lightUntil, _lightFull, _lightLen;

        sealed class Pool
        {
            public EffectDefinition Def; public EffectRecipe Recipe; public PoolLedger Ledger;
            public GameObject[] Slots; public ParticleSystem[][] Systems;
        }

        void Awake()
        {
            _i = this;
            DontDestroyOnLoad(gameObject);
            _lights = new Light[12]; _lightUntil = new float[12]; _lightFull = new float[12]; _lightLen = new float[12];
            for (int k = 0; k < _lights.Length; k++)
            {
                var l = new GameObject("VfxLight" + k).AddComponent<Light>();
                l.transform.SetParent(transform); l.type = LightType.Point; l.shadows = LightShadows.None; l.enabled = false;
                _lights[k] = l;
            }
        }

        public void SetQuality(VfxQuality q)
        {
            Budget = VfxBudget.For(q);
            VfxManagerSetup.Apply(q);
        }

        public bool Has(string id) => _recipes.ContainsKey(id ?? "") && _registry.TryGet(id, out _);

        /// <summary>Plays <paramref name="id"/> at <paramref name="position"/> facing <paramref name="forward"/> (muzzle direction or
        /// surface normal). <paramref name="scale"/> multiplies size (e.g. MuzzleRules.FirstPersonScale). Returns false when culled.</summary>
        public bool Play(string id, Vector3 position, Vector3 forward, float scale = 1f)
        {
            if (!_registry.TryGet(id, out var def) || !_recipes.TryGetValue(id, out var recipe) || scale <= 0f) return false;
            var cam = Camera.main;
            float dist = cam ? Vector3.Distance(cam.transform.position, position) : 0f;
            var d = VfxRegistry.Decide(def, dist, Budget, LiveEffects, LiveLights);
            if (!d.Spawn) { Culled++; return false; }

            var pool = GetPool(def, recipe);
            int slot = pool.Ledger.Take(Time.time, def.Lifetime);
            var go = pool.Slots[slot];
            go.transform.SetPositionAndRotation(position, Quaternion.LookRotation(forward.sqrMagnitude > 1e-6f ? forward : Vector3.up));
            go.transform.localScale = Vector3.one * scale;
            go.SetActive(true);
            for (int k = 0; k < recipe.Layers.Count; k++)
            {
                var ps = pool.Systems[slot][k];
                var layer = recipe.Layers[k];
                ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
                int n = VfxRecipes.CountAt(layer, d);
                var em = ps.emission; em.SetBurst(0, new ParticleSystem.Burst(0f, (short)n));
                var main = ps.main; main.maxParticles = Mathf.Max(1, n);
                var col = ps.collision; col.enabled = VfxRecipes.CollideAt(layer, Budget, d);
                if (n > 0) ps.Play(true);
            }
            if (d.Light && recipe.LightRange > 0f) FireLight(position + forward * 0.1f, recipe, scale);
            Spawned++;
            return true;
        }

        void Update()
        {
            float now = Time.time;
            int live = 0;
            foreach (var p in _pools.Values)
            {
                p.Ledger.Expire(now);
                for (int s = 0; s < p.Slots.Length; s++)
                    if (!p.Ledger.Busy(s)) { if (p.Slots[s].activeSelf) p.Slots[s].SetActive(false); }
                live += p.Ledger.Live;
            }
            LiveEffects = live;
            int lights = 0;
            for (int k = 0; k < _lights.Length; k++)
            {
                var l = _lights[k];
                if (!l.enabled) continue;
                float left = _lightUntil[k] - now;
                if (left <= 0f) { l.enabled = false; continue; }
                l.intensity = _lightFull[k] * Mathf.Clamp01(left / Mathf.Max(0.01f, _lightLen[k]));
                lights++;
            }
            LiveLights = lights;
        }

        void FireLight(Vector3 at, EffectRecipe r, float scale)
        {
            int best = 0;
            for (int k = 0; k < _lights.Length; k++) { if (!_lights[k].enabled) { best = k; break; } if (_lightUntil[k] < _lightUntil[best]) best = k; }
            var l = _lights[best];
            l.transform.position = at;
            l.range = r.LightRange * scale; l.color = new Color(r.LightColor[0], r.LightColor[1], r.LightColor[2]);
            _lightFull[best] = r.LightIntensity; _lightLen[best] = r.LightDuration; _lightUntil[best] = Time.time + r.LightDuration;
            l.intensity = r.LightIntensity; l.enabled = true;
        }

        Pool GetPool(EffectDefinition def, EffectRecipe recipe)
        {
            if (_pools.TryGetValue(def.Id, out var p)) return p;
            p = new Pool { Def = def, Recipe = recipe, Ledger = new PoolLedger(def.PoolSize), Slots = new GameObject[def.PoolSize], Systems = new ParticleSystem[def.PoolSize][] };
            for (int s = 0; s < def.PoolSize; s++)
            {
                var root = new GameObject(def.Id + "#" + s);
                root.transform.SetParent(transform);
                p.Systems[s] = new ParticleSystem[recipe.Layers.Count];
                for (int k = 0; k < recipe.Layers.Count; k++) p.Systems[s][k] = Build(recipe.Layers[k], root.transform);
                root.SetActive(false);
                p.Slots[s] = root;
            }
            _pools[def.Id] = p;
            return p;
        }

        ParticleSystem Build(ParticleLayer l, Transform parent)
        {
            var go = new GameObject(l.Name);
            go.transform.SetParent(parent, false);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main;
            main.playOnAwake = false; main.loop = false;
            main.duration = Mathf.Max(0.05f, l.LifeMax);
            main.startDelay = l.Delay;
            main.startLifetime = new ParticleSystem.MinMaxCurve(l.LifeMin, l.LifeMax);
            main.startSpeed = new ParticleSystem.MinMaxCurve(l.SpeedMin, l.SpeedMax);
            main.startSize = new ParticleSystem.MinMaxCurve(l.SizeMin, l.SizeMax);
            main.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            main.startColor = Col(l.Start);
            main.gravityModifier = l.Gravity;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.scalingMode = ParticleSystemScalingMode.Hierarchy;
            main.maxParticles = Mathf.Max(1, l.Count);

            var em = ps.emission; em.rateOverTime = 0f; em.SetBursts(new[] { new ParticleSystem.Burst(0f, (short)l.Count) });

            var sh = ps.shape;
            switch (l.Shape)
            {
                case EmitShape.Point: sh.enabled = false; break;
                case EmitShape.Sphere: sh.shapeType = ParticleSystemShapeType.Sphere; sh.radius = l.ShapeSize; break;
                case EmitShape.Hemisphere: sh.shapeType = ParticleSystemShapeType.Hemisphere; sh.radius = l.ShapeSize; sh.rotation = new Vector3(-90f, 0f, 0f); break;
                default: sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = l.ShapeSize; sh.radius = 0.01f; break;
            }

            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Col(l.Start), 0f), new GradientColorKey(Col(l.End), 1f) },
                      new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(1f, 0.15f), new GradientAlphaKey(l.End[3] / Mathf.Max(0.01f, l.Start[3]), 1f) });
            col.color = g;

            if (Mathf.Abs(l.SizeGrowth - 1f) > 0.01f)
            {
                float top = Mathf.Max(1f, l.SizeGrowth);
                var sz = ps.sizeOverLifetime; sz.enabled = true;
                sz.size = new ParticleSystem.MinMaxCurve(top, AnimationCurve.EaseInOut(0f, 1f / top, 1f, l.SizeGrowth / top));
            }
            if (l.Drag > 0f) { var lv = ps.limitVelocityOverLifetime; lv.enabled = true; lv.drag = l.Drag; lv.multiplyDragByParticleSize = false; }
            if (l.Collide)
            {
                var c = ps.collision; c.enabled = false; c.type = ParticleSystemCollisionType.World; c.mode = ParticleSystemCollisionMode.Collision3D;
                c.quality = ParticleSystemCollisionQuality.Low; c.dampen = 0.5f; c.bounce = 0.3f; c.lifetimeLoss = 0.2f;
            }

            var r = go.GetComponent<ParticleSystemRenderer>();
            r.sharedMaterial = Mat(l.Texture, l.Additive);
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            r.receiveShadows = false;
            if (l.Stretch) { r.renderMode = ParticleSystemRenderMode.Stretch; r.velocityScale = 0.03f; r.lengthScale = 2f; }
            else r.renderMode = ParticleSystemRenderMode.Billboard;
            return ps;
        }

        static Color Col(float[] c) => new Color(c[0], c[1], c[2], c[3]);

        Material Mat(ParticleTexture t, bool additive)
        {
            if (_mats.TryGetValue((t, additive), out var m)) return m;
            var urp = Shader.Find("Universal Render Pipeline/Particles/Unlit");
            if (urp)
            {
                m = new Material(urp);
                m.SetFloat("_Surface", 1f);                         // transparent
                m.SetFloat("_Blend", additive ? 2f : 0f);           // 2 additive, 0 alpha
                m.SetFloat("_SrcBlend", (float)UnityEngine.Rendering.BlendMode.SrcAlpha);
                m.SetFloat("_DstBlend", (float)(additive ? UnityEngine.Rendering.BlendMode.One : UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha));
                m.SetFloat("_ZWrite", 0f);
                m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
                if (Budget.SoftParticles) { m.SetFloat("_SoftParticlesEnabled", 1f); m.EnableKeyword("_SOFTPARTICLES_ON"); }
                m.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent;
                m.SetTexture("_BaseMap", Tex(t));
            }
            else
            {
                m = new Material(Shader.Find("Sprites/Default")) { mainTexture = Tex(t) };   // same fallback as SliceFx
            }
            m.name = $"Vfx_{t}_{(additive ? "Add" : "Alpha")}";
            _mats[(t, additive)] = m;
            return m;
        }

        Texture2D Tex(ParticleTexture t)
        {
            if (_tex.TryGetValue(t, out var tex)) return tex;
            const int n = 64;
            tex = new Texture2D(n, n, TextureFormat.RGBA32, true) { name = "VfxTex_" + t, wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[n * n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float u = (x + 0.5f) / n * 2f - 1f, v = (y + 0.5f) / n * 2f - 1f;
                    px[y * n + x] = new Color32(255, 255, 255, (byte)(255f * Mathf.Clamp01(VfxTextures.Alpha(t, u, v))));
                }
            tex.SetPixels32(px);
            tex.Apply(true, true);
            _tex[t] = tex;
            return tex;
        }
    }
}
