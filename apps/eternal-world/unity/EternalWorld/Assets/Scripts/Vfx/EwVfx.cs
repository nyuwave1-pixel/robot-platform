using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.VFX;

namespace EternalWorld.Vfx
{
    /// <summary>
    /// 이펙트 관리자. Unity VFXManager 의 개념을 그대로 따른다.
    ///  - 배치(batch): 같은 텍스처 · 블렌드 · 중력 · 모양의 파티클은 ParticleSystem 하나를 같이 쓴다 (Emit 로 뿌림)
    ///  - FlushEmptyBatches: 한동안 비어 있던 배치를 정리한다 (VFX Graph 쪽은 VFXManager.FlushEmptyBatches 호출)
    ///  - 예산(budget) · 카메라 밖 생략 · 품질에 따른 개수 배율
    ///  - VFX Graph: 컴퓨트 셰이더를 지원하고 Resources/VFX/이름 에셋이 있으면 그것을 쓰고, 없으면 Shuriken 으로 대신한다.
    ///    (WebGL2 는 컴퓨트 셰이더가 없어 항상 Shuriken 경로)
    /// </summary>
    public class EwVfx : MonoBehaviour
    {
        public static EwVfx Instance { get; private set; }

        /// <summary>화면 흔들림 요청 (세기, 시간). 카메라 쪽에서 받는다.</summary>
        public static event Action<float, float> ShakeRequested;
        /// <summary>화면 번쩍임 요청 (색, 세기 0..1). UI 쪽에서 받는다. 세기는 22% 로 제한.</summary>
        public static event Action<Color, float> FlashRequested;

        public const float MaxScreenFlash = 0.22f;
        const float FlushIdleSec = 6f;

        public enum Shape { Shrink, Grow, Flat }

        class Batch
        {
            public string key;
            public ParticleSystem ps;
            public float lastUse;
            public int emits;
        }

        readonly Dictionary<string, Batch> batches = new Dictionary<string, Batch>();
        readonly Dictionary<string, Material> materials = new Dictionary<string, Material>();
        readonly Dictionary<string, VisualEffectAsset> graphAssets = new Dictionary<string, VisualEffectAsset>();
        readonly Dictionary<string, List<VisualEffect>> graphPool = new Dictionary<string, List<VisualEffect>>();

        // 통계 (window.__ewVfx() 와 같은 항목)
        public int Spawned { get; private set; }
        public int Emits { get; private set; }
        public int Reused { get; private set; }
        public int Flushed { get; private set; }
        public int Culled { get; private set; }
        public int Throttled { get; private set; }
        public int GraphPlays { get; private set; }

        float nextFlush;

        public static EwVfx Ensure()
        {
            if (Instance != null) return Instance;
            var go = new GameObject("EwVfx");
            DontDestroyOnLoad(go);
            return go.AddComponent<EwVfx>();
        }

        void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            EwVfxSettings.Load();
        }

        void OnDestroy()
        {
            if (Instance == this) Instance = null;
        }

        void Update()
        {
            if (Time.unscaledTime >= nextFlush)
            {
                nextFlush = Time.unscaledTime + 5f;
                FlushEmptyBatches();
            }
        }

        // ───────────────────────── 배치 ─────────────────────────

        Material MaterialFor(string tex, bool additive)
        {
            var key = tex + (additive ? "+" : "a");
            if (materials.TryGetValue(key, out var m) && m != null) return m;
            var shader = Shader.Find("EW/Particle");
            if (shader == null) shader = Shader.Find("Sprites/Default");
            m = new Material(shader) { name = "fx_" + key, mainTexture = EwFxTextures.Get(tex) };
            if (m.HasProperty("_SrcBlend"))
            {
                m.SetFloat("_SrcBlend", additive ? (float)UnityEngine.Rendering.BlendMode.One : (float)UnityEngine.Rendering.BlendMode.SrcAlpha);
                m.SetFloat("_DstBlend", additive ? (float)UnityEngine.Rendering.BlendMode.One : (float)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
                m.SetFloat("_Boost", additive ? 1.4f : 1f);
            }
            materials[key] = m;
            return m;
        }

        Batch GetBatch(string tex, bool additive, float gravity, Shape shape, bool stretch, float drag)
        {
            var key = $"{tex}|{(additive ? 1 : 0)}|{gravity:0.0}|{shape}|{(stretch ? 1 : 0)}|{drag:0.0}";
            if (batches.TryGetValue(key, out var b) && b.ps != null)
            {
                Reused++;
                b.lastUse = Time.unscaledTime;
                return b;
            }
            var go = new GameObject("fx " + key);
            go.transform.SetParent(transform, false);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

            var main = ps.main;
            main.playOnAwake = false;
            main.loop = true;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = 2000;
            main.startSpeed = 0f;
            main.gravityModifier = gravity;
            main.scalingMode = ParticleSystemScalingMode.Shape;

            var em = ps.emission; em.enabled = false;
            var sh = ps.shape; sh.enabled = false;

            var col = ps.colorOverLifetime;
            col.enabled = true;
            var g = new Gradient();
            g.SetKeys(
                new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) },
                new[] { new GradientAlphaKey(1, 0), new GradientAlphaKey(0.9f, 0.55f), new GradientAlphaKey(0, 1) });
            col.color = g;

            var sz = ps.sizeOverLifetime;
            sz.enabled = true;
            var curve = shape switch
            {
                Shape.Grow => AnimationCurve.EaseInOut(0, 0.35f, 1, 1.6f),
                Shape.Flat => AnimationCurve.Linear(0, 1, 1, 1),
                _ => AnimationCurve.EaseInOut(0, 1, 1, 0.1f),
            };
            sz.size = new ParticleSystem.MinMaxCurve(1f, curve);

            if (drag > 0)
            {
                var lv = ps.limitVelocityOverLifetime;
                lv.enabled = true;
                lv.drag = drag;
                lv.multiplyDragByParticleSize = false;
                lv.multiplyDragByParticleVelocity = false;
                lv.limit = 1000f;
            }

            var r = go.GetComponent<ParticleSystemRenderer>();
            r.material = MaterialFor(tex, additive);
            r.renderMode = stretch ? ParticleSystemRenderMode.Stretch : ParticleSystemRenderMode.Billboard;
            if (stretch) { r.velocityScale = 0.05f; r.lengthScale = 1.2f; }
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            r.receiveShadows = false;
            r.sortingFudge = additive ? -10 : 0;

            ps.Play();
            b = new Batch { key = key, ps = ps, lastUse = Time.unscaledTime };
            batches[key] = b;
            return b;
        }

        /// <summary>비어 있고 한동안 안 쓴 배치를 정리한다 (VFXManager.FlushEmptyBatches 와 같은 역할)</summary>
        public int FlushEmptyBatches(bool force = false)
        {
            var dead = new List<string>();
            foreach (var kv in batches)
            {
                var b = kv.Value;
                if (b.ps == null) { dead.Add(kv.Key); continue; }
                if (b.ps.particleCount == 0 && (force || Time.unscaledTime - b.lastUse > FlushIdleSec)) dead.Add(kv.Key);
            }
            foreach (var k in dead)
            {
                if (batches[k].ps != null) Destroy(batches[k].ps.gameObject);
                batches.Remove(k);
            }
            Flushed += dead.Count;
            VFXManager.FlushEmptyBatches();
            return dead.Count;
        }

        public int Alive()
        {
            int n = 0;
            foreach (var b in batches.Values) if (b.ps != null) n += b.ps.particleCount;
            return n;
        }

        public struct Stats
        {
            public int batches, alive, spawned, emits, reused, flushed, culled, throttled, graphPlays, budget;
            public string quality;
            public bool computeShaders;
            public override string ToString() =>
                $"fx {quality} · batches {batches} · alive {alive}/{budget} · spawned {spawned} · emits {emits} · reused {reused} · flushed {flushed} · culled {culled} · throttled {throttled} · graph {graphPlays} (compute {(computeShaders ? "yes" : "no")})";
        }

        public Stats GetStats() => new Stats
        {
            batches = batches.Count, alive = Alive(), spawned = Spawned, emits = Emits, reused = Reused, flushed = Flushed,
            culled = Culled, throttled = Throttled, graphPlays = GraphPlays, budget = EwVfxSettings.Budget,
            quality = EwVfxSettings.Quality == FxQuality.High ? "high" : "low", computeShaders = SystemInfo.supportsComputeShaders,
        };

        // ───────────────────────── 뿌리기 ─────────────────────────

        public struct Burst
        {
            public string tex;
            public bool additive;
            public float gravity, drag;
            public Shape shape;
            public bool stretch;
            public int count;
            public Color color;
            public float size, sizeJitter;
            public float life, lifeJitter;
            public float speed, speedJitter;
            /// <summary>방향 (0 이면 모든 방향). spread 는 그 방향 주위 퍼짐 각(도)</summary>
            public Vector3 dir;
            public float spread;
            /// <summary>뿌리는 영역 반지름</summary>
            public float radius;
            /// <summary>true 면 XZ 평면으로만 퍼진다 (바닥 고리 · 먼지)</summary>
            public bool flat;
        }

        bool Visible(Vector3 pos)
        {
            var cam = Camera.main;
            if (cam == null) return true;
            var v = cam.WorldToViewportPoint(pos);
            return v.z > 0 && v.x > -0.2f && v.x < 1.2f && v.y > -0.2f && v.y < 1.2f;
        }

        /// <summary>파티클을 한 번에 뿌린다. 예산이 차면 개수를 줄이고, 카메라 밖이면 생략한다.</summary>
        public int Emit(Vector3 pos, Burst p)
        {
            if (!Visible(pos)) { Culled++; return 0; }
            int count = Mathf.Max(1, Mathf.RoundToInt(p.count * EwVfxSettings.CountScale));
            int room = EwVfxSettings.Budget - Alive();
            if (room <= 0) { Throttled++; return 0; }
            if (count > room) { Throttled++; count = room; }

            var b = GetBatch(p.tex ?? "dot", p.additive, p.gravity, p.shape, p.stretch, p.drag);
            b.lastUse = Time.unscaledTime;
            b.emits++;
            Emits++;
            var ep = new ParticleSystem.EmitParams();
            for (int i = 0; i < count; i++)
            {
                Vector3 d;
                if (p.dir == Vector3.zero)
                {
                    d = p.flat ? Flat(UnityEngine.Random.insideUnitCircle.normalized) : UnityEngine.Random.onUnitSphere;
                }
                else
                {
                    var q = Quaternion.AngleAxis(UnityEngine.Random.Range(-p.spread, p.spread), p.flat ? Vector3.up : UnityEngine.Random.onUnitSphere);
                    d = (q * p.dir.normalized);
                }
                var offset = p.radius > 0 ? (p.flat ? Flat(UnityEngine.Random.insideUnitCircle) : UnityEngine.Random.insideUnitSphere) * p.radius : Vector3.zero;
                ep.position = pos + offset;
                ep.velocity = d * Mathf.Max(0, p.speed + UnityEngine.Random.Range(-p.speedJitter, p.speedJitter));
                ep.startColor = p.color;
                ep.startSize = Mathf.Max(0.01f, p.size + UnityEngine.Random.Range(-p.sizeJitter, p.sizeJitter));
                ep.startLifetime = Mathf.Max(0.05f, p.life + UnityEngine.Random.Range(-p.lifeJitter, p.lifeJitter));
                ep.rotation = UnityEngine.Random.Range(0f, 360f);
                b.ps.Emit(ep, 1);
            }
            Spawned += count;
            return count;
        }

        static Vector3 Flat(Vector2 v) => new Vector3(v.x, 0, v.y);

        // ───────────────────────── VFX Graph (있을 때만) ─────────────────────────

        /// <summary>Resources/VFX/name 에셋이 있고 컴퓨트 셰이더를 지원하면 VFX Graph 로 재생한다.</summary>
        public bool TryGraph(string name, Vector3 pos, Color color)
        {
            if (!SystemInfo.supportsComputeShaders) return false;
            if (!graphAssets.TryGetValue(name, out var asset))
            {
                asset = Resources.Load<VisualEffectAsset>("VFX/" + name);
                graphAssets[name] = asset; // 없으면 null 을 기억해 다시 찾지 않는다
            }
            if (asset == null) return false;
            if (!Visible(pos)) { Culled++; return true; }
            if (!graphPool.TryGetValue(name, out var pool)) graphPool[name] = pool = new List<VisualEffect>();
            VisualEffect fx = null;
            foreach (var v in pool) if (v != null && v.aliveParticleCount == 0) { fx = v; Reused++; break; }
            if (fx == null)
            {
                var go = new GameObject("vfx " + name);
                go.transform.SetParent(transform, false);
                fx = go.AddComponent<VisualEffect>();
                fx.visualEffectAsset = asset;
                pool.Add(fx);
            }
            fx.transform.position = pos;
            if (fx.HasVector4("Color")) fx.SetVector4("Color", color);
            fx.SendEvent("OnPlay");
            GraphPlays++;
            return true;
        }

        // ───────────────────────── 이펙트 ─────────────────────────

        public static Color Lighten(Color c, float t) => Color.Lerp(c, Color.white, t);

        public void Shake(float amp, float dur)
        {
            if (EwVfxSettings.AllowShake) ShakeRequested?.Invoke(amp, dur);
        }

        public void ScreenFlash(Color c, float strength)
        {
            if (EwVfxSettings.AllowShake) FlashRequested?.Invoke(c, Mathf.Min(strength, MaxScreenFlash));
        }

        public void Hit(Vector3 pos, Color color, bool crit)
        {
            if (TryGraph(crit ? "HitCrit" : "Hit", pos, color)) return;
            Emit(pos, new Burst { tex = "glow", additive = true, shape = Shape.Shrink, count = 1, color = Lighten(color, 0.4f), size = crit ? 1.6f : 1.0f, life = 0.18f });
            Emit(pos, new Burst { tex = "spark", additive = true, stretch = true, drag = 3f, gravity = 0.4f, count = crit ? 16 : 9, color = Lighten(color, 0.3f), size = 0.18f, sizeJitter = 0.06f, life = 0.35f, lifeJitter = 0.1f, speed = crit ? 9f : 6f, speedJitter = 2f });
            Emit(pos, new Burst { tex = "ring", additive = true, shape = Shape.Grow, count = 1, color = color, size = crit ? 1.4f : 0.9f, life = 0.3f });
            if (crit)
            {
                Emit(pos, new Burst { tex = "flare", additive = true, shape = Shape.Shrink, count = 1, color = Color.white, size = 2.2f, life = 0.25f });
                Emit(pos, new Burst { tex = "shard", additive = false, gravity = 1.5f, count = 6, color = Lighten(color, 0.2f), size = 0.2f, life = 0.6f, speed = 5f, speedJitter = 2f, dir = Vector3.up, spread = 70 });
                Shake(0.12f, 0.15f);
            }
        }

        /// <summary>직업별 스킬 이펙트. 원거리는 투사체가 날아간 뒤 onHit 을 부른다.</summary>
        public void Strike(string classId, Vector3 from, Vector3 to, Color color, Action onHit)
        {
            var c2 = Lighten(color, 0.35f);
            switch (classId)
            {
                case "mage":
                    Emit(from, new Burst { tex = "glow", additive = true, count = 1, color = c2, size = 1.3f, life = 0.3f });
                    StartCoroutine(Projectile(from, to, 0.45f, color, "glow", 0.5f, () =>
                    {
                        Emit(to, new Burst { tex = "glow", additive = true, count = 2, color = c2, size = 2.4f, life = 0.35f });
                        Emit(to, new Burst { tex = "ring", additive = true, shape = Shape.Grow, flat = true, count = 2, color = color, size = 2.6f, life = 0.5f });
                        Emit(to, new Burst { tex = "dot", additive = true, drag = 2f, gravity = -0.3f, count = 24, color = c2, size = 0.14f, life = 0.8f, lifeJitter = 0.3f, speed = 4f, speedJitter = 2f });
                        Shake(0.15f, 0.2f);
                        ScreenFlash(color, 0.18f);
                        onHit?.Invoke();
                    }));
                    break;
                case "ranger":
                    StartCoroutine(Projectile(from, to, 0.18f, color, "spark", 0.25f, () =>
                    {
                        Emit(to, new Burst { tex = "spark", additive = true, stretch = true, drag = 4f, count = 12, color = c2, size = 0.14f, life = 0.3f, speed = 7f, speedJitter = 2f });
                        Emit(to, new Burst { tex = "ring", additive = true, shape = Shape.Grow, count = 1, color = color, size = 1.2f, life = 0.25f });
                        onHit?.Invoke();
                    }));
                    break;
                case "assassin":
                    // 잔상 — 대상 주위를 X 자로 가르는 빛줄기
                    for (int k = 0; k < 2; k++)
                    {
                        var axis = Quaternion.Euler(0, k == 0 ? 45 : -45, 0) * Vector3.right;
                        Emit(to, new Burst { tex = "spark", additive = true, stretch = true, count = 10, color = c2, size = 0.22f, life = 0.22f, speed = 14f, dir = axis, spread = 4, radius = 0.1f });
                        Emit(to, new Burst { tex = "spark", additive = true, stretch = true, count = 10, color = c2, size = 0.22f, life = 0.22f, speed = 14f, dir = -axis, spread = 4, radius = 0.1f });
                    }
                    Emit(to, new Burst { tex = "shard", gravity = 1f, count = 8, color = color, size = 0.16f, life = 0.5f, speed = 4f, speedJitter = 2f });
                    Shake(0.1f, 0.12f);
                    onHit?.Invoke();
                    break;
                default: // warrior — 큰 베기 + 바닥 충격파
                    for (int i = 0; i < 9; i++)
                    {
                        float a = Mathf.Lerp(-70, 70, i / 8f);
                        var d = Quaternion.Euler(0, a, 0) * (to - from).normalized;
                        Emit(to - (to - from).normalized * 0.4f + d * 0.6f + Vector3.up * (0.9f - i * 0.08f), new Burst { tex = "spark", additive = true, stretch = true, count = 2, color = c2, size = 0.3f, life = 0.2f, speed = 6f, dir = d, spread = 10 });
                    }
                    Emit(to, new Burst { tex = "ring", additive = true, shape = Shape.Grow, flat = true, count = 2, color = color, size = 2.2f, life = 0.45f });
                    Emit(to, new Burst { tex = "smoke", additive = false, shape = Shape.Grow, drag = 3f, flat = true, count = 10, color = new Color(0.8f, 0.75f, 0.7f, 0.5f), size = 0.6f, life = 0.7f, speed = 3f });
                    Shake(0.18f, 0.2f);
                    onHit?.Invoke();
                    break;
            }
        }

        IEnumerator Projectile(Vector3 from, Vector3 to, float dur, Color color, string tex, float size, Action onArrive)
        {
            float t = 0;
            var c2 = Lighten(color, 0.4f);
            while (t < dur)
            {
                t += Time.deltaTime;
                float k = Mathf.Clamp01(t / dur);
                var p = Vector3.Lerp(from, to, k) + Vector3.up * Mathf.Sin(k * Mathf.PI) * 0.6f;
                Emit(p, new Burst { tex = tex, additive = true, stretch = tex == "spark", count = 2, color = c2, size = size, sizeJitter = size * 0.2f, life = 0.25f, speed = 0.3f });
                yield return null;
            }
            onArrive?.Invoke();
        }

        public void Kill(Vector3 pos, Color color, bool boss = false)
        {
            if (TryGraph("Kill", pos, color)) return;
            float s = boss ? 2f : 1f;
            Emit(pos, new Burst { tex = "smoke", shape = Shape.Grow, drag = 2f, gravity = -0.15f, count = 10, color = new Color(color.r * 0.6f, color.g * 0.6f, color.b * 0.6f, 0.6f), size = 0.8f * s, sizeJitter = 0.2f, life = 0.9f, lifeJitter = 0.3f, speed = 1.6f * s, radius = 0.3f });
            Emit(pos, new Burst { tex = "shard", gravity = 2f, count = 12, color = color, size = 0.22f, life = 0.8f, speed = 5f * s, speedJitter = 2f, dir = Vector3.up, spread = 80 });
            Emit(pos, new Burst { tex = "ring", additive = true, shape = Shape.Grow, flat = true, count = 1, color = Lighten(color, 0.3f), size = 2.4f * s, life = 0.5f });
            Emit(pos, new Burst { tex = "glow", additive = true, count = 1, color = Lighten(color, 0.5f), size = 2f * s, life = 0.25f });
            // 경험치 구슬 — 위로 솟았다가 흩어진다
            Emit(pos + Vector3.up * 0.4f, new Burst { tex = "dot", additive = true, gravity = -0.6f, drag = 1.5f, count = 10, color = new Color(1f, 0.85f, 0.35f), size = 0.16f, life = 1.1f, lifeJitter = 0.3f, speed = 2.5f, dir = Vector3.up, spread = 50 });
            if (boss) { Shake(0.3f, 0.4f); ScreenFlash(color, 0.22f); }
        }

        public void LevelUp(Vector3 pos)
        {
            var gold = new Color(1f, 0.82f, 0.3f);
            if (TryGraph("LevelUp", pos, gold)) return;
            Emit(pos, new Burst { tex = "ring", additive = true, shape = Shape.Grow, flat = true, count = 3, color = gold, size = 3.2f, life = 0.9f, lifeJitter = 0.2f });
            Emit(pos, new Burst { tex = "spark", additive = true, stretch = true, gravity = -0.8f, count = 40, color = Lighten(gold, 0.3f), size = 0.16f, life = 1.3f, lifeJitter = 0.4f, speed = 3f, speedJitter = 1.5f, dir = Vector3.up, spread = 18, radius = 0.6f, flat = false });
            Emit(pos + Vector3.up * 1.2f, new Burst { tex = "flare", additive = true, count = 1, color = Color.white, size = 3f, life = 0.5f });
            Emit(pos + Vector3.up * 0.8f, new Burst { tex = "glow", additive = true, count = 2, color = gold, size = 3f, life = 0.7f });
            Shake(0.12f, 0.3f);
            ScreenFlash(gold, 0.2f);
        }

        public void Gather(Vector3 pos, Color color)
        {
            if (TryGraph("Gather", pos, color)) return;
            Emit(pos, new Burst { tex = "dot", additive = true, gravity = -0.25f, drag = 1f, count = 8, color = Lighten(color, 0.3f), size = 0.12f, life = 0.9f, lifeJitter = 0.3f, speed = 1.6f, dir = Vector3.up, spread = 40, radius = 0.25f });
            Emit(pos, new Burst { tex = "smoke", shape = Shape.Grow, drag = 2f, flat = true, count = 4, color = new Color(0.7f, 0.65f, 0.55f, 0.45f), size = 0.4f, life = 0.6f, speed = 1.2f });
        }

        /// <summary>지속 오라 (보스 · 고레벨 영웅). 대상에 붙는 작은 ParticleSystem 을 만든다.</summary>
        public ParticleSystem Aura(Transform target, Color color, float radius, float rate)
        {
            var go = new GameObject("aura");
            go.transform.SetParent(target, false);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main;
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startLifetime = 1.2f;
            main.startSpeed = 0.6f;
            main.startSize = 0.18f;
            main.startColor = Lighten(color, 0.3f);
            main.gravityModifier = -0.15f;
            main.maxParticles = 80;
            var em = ps.emission; em.rateOverTime = rate * EwVfxSettings.CountScale;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Circle; sh.radius = radius; sh.rotation = new Vector3(90, 0, 0);
            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1) }, new[] { new GradientAlphaKey(0, 0), new GradientAlphaKey(1, 0.3f), new GradientAlphaKey(0, 1) });
            col.color = g;
            var r = go.GetComponent<ParticleSystemRenderer>();
            r.material = MaterialFor("dot", true);
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            ps.Play();
            return ps;
        }
    }
}
