using System.IO;
using SpecialSoldier.Core.Vfx;
using SpecialSoldier.Vfx;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>
    /// Builds starter Shuriken prefabs for the registered effects (Core.Vfx.VfxRegistry) into
    /// <c>Assets/Resources/Vfx/Particles/&lt;id&gt;.prefab</c>, so VfxDirector plays real effects on every platform (WebGL too)
    /// before hand-made VFX Graph versions exist. A VFX Graph prefab with the same id in <c>Resources/Vfx/Graph/</c> wins on
    /// devices with compute shaders. Existing prefabs are left alone unless <c>overwrite</c>; tracers, shells and decals are
    /// skipped (tracers stay LineRenderers, decals need a decal projector).
    /// Menu: Tools ▸ Special Soldier ▸ VFX ▸ Build Starter Particle Prefabs. Batch: -executeMethod
    /// SpecialSoldier.PipelineEditor.VfxPrefabBuilder.BuildBatch
    /// </summary>
    public static class VfxPrefabBuilder
    {
        const string Root = "Assets/Resources/Vfx", Out = Root + "/Particles", Mats = Root + "/Materials";

        [MenuItem("Tools/Special Soldier/VFX/Build Starter Particle Prefabs", priority = 40)]
        public static void BuildMenu() => Debug.Log("[vfx] " + Build(false));

        [MenuItem("Tools/Special Soldier/VFX/Rebuild Starter Particle Prefabs (overwrite)", priority = 41)]
        public static void RebuildMenu() => Debug.Log("[vfx] " + Build(true));

        public static void BuildBatch() { Debug.Log("[vfx] " + Build(false)); }

        public static string Build(bool overwrite)
        {
            Directory.CreateDirectory(Out); Directory.CreateDirectory(Mats);
            var dot = SoftDot();
            var alpha = Mat("VfxAlpha", dot, false);
            var add = Mat("VfxAdditive", dot, true);
            int made = 0, kept = 0, skipped = 0;
            foreach (var e in VfxRegistry.Default().All)
            {
                string path = Out + "/" + e.Id + ".prefab";
                if (!overwrite && File.Exists(path)) { kept++; continue; }
                var go = Make(e, alpha, add);
                if (!go) { skipped++; continue; }
                PrefabUtility.SaveAsPrefabAsset(go, path);
                Object.DestroyImmediate(go);
                made++;
            }
            AssetDatabase.SaveAssets(); AssetDatabase.Refresh();
            return $"particle prefabs: {made} built, {kept} kept, {skipped} skipped (tracer/shell/decal) → {Out}";
        }

        static GameObject Make(EffectDefinition e, Material alpha, Material add)
        {
            string id = e.Id;
            if (id.StartsWith("tracer.") || id.StartsWith("shell.") || e.Category == VfxCategory.Decal) return null;
            var root = new GameObject(id);
            if (id.StartsWith("muzzle."))
            {
                bool big = id.EndsWith("shotgun") || id.EndsWith("launcher") || id.EndsWith("sniper");
                Burst(root, "Flash", add, new Color(1f, 0.8f, 0.45f), 6, big ? 0.35f : 0.22f, 0.5f, 0.05f, 0f, 12f, 0f);
                Burst(root, "Sparks", add, new Color(1f, 0.7f, 0.3f), 8, 0.015f, 0.03f, 0.12f, 0f, 18f, 0.5f, stretch: 0.03f);
                AddLight(root, new Color(1f, 0.78f, 0.45f), 7f, big ? 8f : 6f, 0.06f, 0f);
            }
            else if (e.Category == VfxCategory.Impact || id == "impact.flesh")
            {
                var s = SurfaceFromId(id); var def = Surfaces.Get(s);
                var (c, n, speed, grav) = ImpactLook(s);
                Burst(root, "Puff", alpha, c, n, 0.08f, 0.28f, 0.6f, speed, 35f, grav);
                if (def.DebrisScale > 0f) Burst(root, "Chips", alpha, c * 0.7f, Mathf.RoundToInt(6 * def.DebrisScale), 0.02f, 0.05f, 0.8f, speed * 1.8f, 30f, 1.2f);
                if (def.Sparks) { Burst(root, "Sparks", add, new Color(1f, 0.75f, 0.35f), 14, 0.012f, 0.03f, 0.25f, 9f, 40f, 0.8f, stretch: 0.04f); AddLight(root, new Color(1f, 0.7f, 0.4f), 3f, 2.5f, 0.08f, 0f); }
            }
            else if (id.StartsWith("explosion."))
            {
                float k = id.EndsWith("vehicle") ? 1.8f : id.EndsWith("barrel") ? 1.3f : 1f;
                Burst(root, "Flash", add, new Color(1f, 0.95f, 0.8f), 1, 3.5f * k, 4f * k, 0.08f, 0f, 0f, 0f);
                Burst(root, "Fireball", add, new Color(1f, 0.55f, 0.15f), Mathf.RoundToInt(28 * k), 0.8f * k, 1.8f * k, 0.6f * k, 5f * k, 90f, -0.2f);
                Burst(root, "Debris", alpha, new Color(0.18f, 0.15f, 0.12f), Mathf.RoundToInt(36 * k), 0.05f, 0.14f, 2.2f, 14f * k, 70f, 2.2f);
                Burst(root, "Embers", add, new Color(1f, 0.6f, 0.2f), Mathf.RoundToInt(40 * k), 0.02f, 0.05f, 1.6f, 11f * k, 80f, 0.6f, stretch: 0.03f);
                var smoke = Burst(root, "Smoke", alpha, new Color(0.22f, 0.21f, 0.2f, 0.7f), Mathf.RoundToInt(18 * k), 1.4f * k, 3.2f * k, 6f * k, 1.6f, 60f, -0.05f);
                var sm = smoke.main; sm.startDelay = 0.15f;
                AddLight(root, new Color(1f, 0.6f, 0.25f), 18f * k, 14f * k, 0.35f * k, 0f);
            }
            else if (id.StartsWith("smoke."))
            {
                bool col = id == "smoke.column";
                Loop(root, "Smoke", alpha, col ? new Color(0.12f, 0.12f, 0.12f, 0.75f) : new Color(0.85f, 0.86f, 0.88f, 0.8f), col ? 5f : 14f, col ? 2.5f : 1.8f, col ? 5f : 3.5f, col ? 14f : 9f, col ? 1.6f : 0.6f, col ? 10f : 70f, col ? -0.04f : -0.01f, e.Lifetime);
            }
            else if (id == "fire.small")
            {
                Loop(root, "Flames", add, new Color(1f, 0.5f, 0.12f), 30f, 0.25f, 0.6f, 0.8f, 1.6f, 15f, -0.3f, e.Lifetime);
                Loop(root, "Smoke", alpha, new Color(0.15f, 0.14f, 0.13f, 0.5f), 6f, 0.6f, 1.4f, 3f, 1.2f, 15f, -0.05f, e.Lifetime);
                AddLight(root, new Color(1f, 0.55f, 0.2f), 6f, 3f, e.Lifetime, 0.35f);
            }
            else if (id == "glass.shatter")
                Burst(root, "Shards", alpha, new Color(0.75f, 0.9f, 1f, 0.85f), 30, 0.02f, 0.07f, 1.5f, 4f, 70f, 2f);
            else if (id == "dust.land")
                Burst(root, "Dust", alpha, new Color(0.7f, 0.64f, 0.52f, 0.6f), 10, 0.15f, 0.4f, 0.8f, 1.5f, 85f, -0.02f);
            else { Object.DestroyImmediate(root); return null; }
            return root;
        }

        static Surface SurfaceFromId(string id)
        {
            foreach (Surface s in System.Enum.GetValues(typeof(Surface))) if (Surfaces.Get(s).ImpactVfx == id) return s;
            return Surface.Concrete;
        }

        static (Color c, int n, float speed, float grav) ImpactLook(Surface s)
        {
            switch (s)
            {
                case Surface.Metal: return (new Color(0.55f, 0.55f, 0.58f, 0.7f), 6, 2.5f, 0.3f);
                case Surface.Wood: return (new Color(0.55f, 0.4f, 0.25f, 0.8f), 10, 3f, 0.6f);
                case Surface.Glass: return (new Color(0.8f, 0.9f, 1f, 0.6f), 8, 3f, 0.8f);
                case Surface.Dirt: return (new Color(0.4f, 0.32f, 0.22f, 0.85f), 14, 3.2f, 0.7f);
                case Surface.Sand: return (new Color(0.78f, 0.7f, 0.52f, 0.85f), 16, 3.5f, 0.6f);
                case Surface.Water: return (new Color(0.85f, 0.93f, 1f, 0.8f), 18, 4.5f, 1.4f);
                case Surface.Flesh: return (new Color(0.45f, 0.04f, 0.04f, 0.9f), 8, 2.2f, 1.2f);
                default: return (new Color(0.62f, 0.6f, 0.56f, 0.8f), 12, 3f, 0.5f);
            }
        }

        static ParticleSystem Burst(GameObject root, string name, Material m, Color c, int count, float sizeMin, float sizeMax, float life, float speed, float angle, float gravity, float stretch = 0f)
        {
            var ps = Make(root, name, m, c, sizeMin, sizeMax, life, speed, angle, gravity, stretch);
            var em = ps.emission; em.enabled = true; em.rateOverTime = 0f;
            em.SetBursts(new[] { new ParticleSystem.Burst(0f, (short)count) });
            var main = ps.main; main.loop = false; main.duration = Mathf.Max(0.05f, life);
            return ps;
        }

        static ParticleSystem Loop(GameObject root, string name, Material m, Color c, float rate, float sizeMin, float sizeMax, float life, float speed, float angle, float gravity, float duration)
        {
            var ps = Make(root, name, m, c, sizeMin, sizeMax, life, speed, angle, gravity, 0f);
            var em = ps.emission; em.enabled = true; em.rateOverTime = rate;
            var main = ps.main; main.loop = false; main.duration = Mathf.Max(0.1f, duration - life);
            return ps;
        }

        static ParticleSystem Make(GameObject root, string name, Material m, Color c, float sizeMin, float sizeMax, float life, float speed, float angle, float gravity, float stretch)
        {
            var go = new GameObject(name); go.transform.SetParent(root.transform, false);
            go.transform.localRotation = Quaternion.Euler(-90f, 0f, 0f);   // cone along the effect's up / surface normal (+Z of the root)
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main; main.playOnAwake = false; main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startColor = c; main.startSize = new ParticleSystem.MinMaxCurve(sizeMin, sizeMax);
            main.startSpeed = new ParticleSystem.MinMaxCurve(speed * 0.4f, speed); main.startLifetime = new ParticleSystem.MinMaxCurve(life * 0.6f, life);
            main.gravityModifier = gravity; main.maxParticles = 256; main.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            var sh = ps.shape; sh.enabled = true; sh.shapeType = angle >= 85f ? ParticleSystemShapeType.Sphere : ParticleSystemShapeType.Cone; sh.angle = Mathf.Min(angle, 85f); sh.radius = 0.03f;
            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient(); g.SetKeys(new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(new Color(0.6f, 0.6f, 0.6f), 1f) }, new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(0.6f, 0.3f), new GradientAlphaKey(0f, 1f) });
            col.color = g;
            var sz = ps.sizeOverLifetime; sz.enabled = true; sz.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.EaseInOut(0f, 0.5f, 1f, 1.6f));
            var r = go.GetComponent<ParticleSystemRenderer>(); r.sharedMaterial = m;
            if (stretch > 0f) { r.renderMode = ParticleSystemRenderMode.Stretch; r.velocityScale = stretch; r.lengthScale = 1f; }
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off; r.receiveShadows = false;
            return ps;
        }

        static void AddLight(GameObject root, Color c, float peak, float range, float duration, float flicker)
        {
            var go = new GameObject("Light"); go.transform.SetParent(root.transform, false); go.transform.localPosition = new Vector3(0f, 0f, 0.2f);
            var l = go.AddComponent<Light>(); l.type = LightType.Point; l.color = c; l.range = range; l.intensity = peak; l.shadows = LightShadows.None;
            var f = go.AddComponent<VfxLightFade>(); f.peak = peak; f.duration = duration; f.flicker = flicker;
        }

        static Texture2D SoftDot()
        {
            string path = Mats + "/SoftDot.png";
            if (!File.Exists(path))
            {
                const int N = 64; var t = new Texture2D(N, N, TextureFormat.RGBA32, false);
                for (int y = 0; y < N; y++) for (int x = 0; x < N; x++)
                {
                    float dx = (x + 0.5f) / N * 2f - 1f, dy = (y + 0.5f) / N * 2f - 1f, d = Mathf.Sqrt(dx * dx + dy * dy);
                    float a = Mathf.Clamp01(1f - d); t.SetPixel(x, y, new Color(1f, 1f, 1f, a * a * (3f - 2f * a)));
                }
                File.WriteAllBytes(path, t.EncodeToPNG()); Object.DestroyImmediate(t);
                AssetDatabase.ImportAsset(path);
                var imp = (TextureImporter)AssetImporter.GetAtPath(path); imp.alphaIsTransparency = true; imp.mipmapEnabled = false; imp.wrapMode = TextureWrapMode.Clamp; imp.SaveAndReimport();
            }
            return AssetDatabase.LoadAssetAtPath<Texture2D>(path);
        }

        static Material Mat(string name, Texture2D tex, bool additive)
        {
            string path = Mats + "/" + name + ".mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m) return m;
            // URP's particle shader when present; the built-in sprite shader (alpha only) otherwise, like SliceFx
            var sh = Shader.Find("Universal Render Pipeline/Particles/Unlit") ?? Shader.Find("Sprites/Default");
            m = new Material(sh) { name = name };
            if (m.HasProperty("_BaseMap")) m.SetTexture("_BaseMap", tex);
            m.mainTexture = tex;
            if (sh.name.StartsWith("Universal"))
            {
                m.SetFloat("_Surface", 1f); m.SetFloat("_Blend", additive ? 2f : 0f); m.SetFloat("_ZWrite", 0f);
                m.SetFloat("_SrcBlend", (float)UnityEngine.Rendering.BlendMode.SrcAlpha);
                m.SetFloat("_DstBlend", (float)(additive ? UnityEngine.Rendering.BlendMode.One : UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha));
                m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); if (additive) m.EnableKeyword("_BLENDMODE_ADD");
                m.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent;
            }
            AssetDatabase.CreateAsset(m, path);
            return m;
        }
    }
}
