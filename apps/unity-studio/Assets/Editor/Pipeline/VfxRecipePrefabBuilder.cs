using System.Collections.Generic;
using System.IO;
using System.Linq;
using SpecialSoldier.Core.Vfx;
using SpecialSoldier.Vfx;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>
    /// Builds Shuriken prefabs from the Blender VFX sources: the flipbooks in Assets/_Project/Art/VFX/Flipbooks
    /// (vfx-manifest.json), the FX_ meshes in Art/Pipeline and the layer recipes in Core.Vfx.VfxRecipes. Output goes to
    /// <c>Resources/Vfx/Particles/&lt;id&gt;.prefab</c>, the path VfxDirector plays, so it replaces the soft-dot starter prefabs of
    /// VfxPrefabBuilder. A layer whose flipbook or mesh is missing is left out; an effect with nothing left keeps its old prefab.
    /// Axis convention (matches VfxDirector callers): impacts and muzzles emit along the root's +Z (SliceFx passes
    /// LookRotation(normal) / the barrel); explosions, smoke, fire, dust and glass emit along the root's +Y (world up).
    /// Menu: Tools ▸ Special Soldier ▸ VFX ▸ Build Blender VFX Prefabs. Batch: -executeMethod
    /// SpecialSoldier.PipelineEditor.VfxRecipePrefabBuilder.BuildBatch
    /// </summary>
    public static class VfxRecipePrefabBuilder
    {
        const string Out = "Assets/Resources/Vfx/Particles", Mats = "Assets/_Project/Art/VFX/Materials";
        const string MeshRoot = "Assets/_Project/Art/Pipeline";

        [MenuItem("Tools/Special Soldier/VFX/Build Blender VFX Prefabs", priority = 42)]
        public static void BuildMenu() => Debug.Log("[vfx] " + Build());

        public static void BuildBatch() => Debug.Log("[vfx] " + Build());

        public static string Build()
        {
            if (!File.Exists(FlipbookRules.ManifestPath)) return "no " + FlipbookRules.ManifestPath + ": run BlenderPipeline~/run.py --vfx";
            var manifest = VfxManifest.Parse(File.ReadAllText(FlipbookRules.ManifestPath));
            Directory.CreateDirectory(Out); Directory.CreateDirectory(Mats);
            int made = 0, partial = 0, none = 0;
            var missing = new SortedSet<string>();
            foreach (var recipe in VfxRecipes.All(VfxRegistry.Default()))
            {
                if (recipe.Id.StartsWith("tracer.")) continue;     // tracers stay LineRenderers (WeaponController)
                var root = new GameObject(recipe.Id);
                bool up = !(recipe.Id.StartsWith("impact.") || recipe.Id.StartsWith("muzzle.") || recipe.Id.StartsWith("shell."));
                int built = 0;
                foreach (var layer in recipe.Layers)
                {
                    if (AddLayer(root, layer, up, manifest, out string why)) built++;
                    else missing.Add(why);
                }
                if (recipe.Light != null) AddLight(root, recipe.Light);
                if (built == 0) { Object.DestroyImmediate(root); none++; continue; }
                if (built < recipe.Layers.Count) partial++;
                PrefabUtility.SaveAsPrefabAsset(root, Out + "/" + recipe.Id + ".prefab");
                Object.DestroyImmediate(root);
                made++;
            }
            AssetDatabase.SaveAssets(); AssetDatabase.Refresh();
            return $"Blender VFX prefabs: {made} built ({partial} with layers left out), {none} skipped" +
                   (missing.Count > 0 ? "; missing: " + string.Join(", ", missing) : "") + " → " + Out;
        }

        // ------------------------------------------------------------------ one layer

        static bool AddLayer(GameObject root, VfxLayer l, bool up, VfxManifest manifest, out string why)
        {
            why = null;
            FlipbookInfo fb = null; Mesh mesh = null;
            if (l.Flipbook.Length > 0 && !manifest.Flipbooks.TryGetValue(l.Flipbook, out fb)) { why = "flipbook " + l.Flipbook; return false; }
            Texture2D tex = fb != null ? AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/_Project/Art/VFX/" + fb.Texture) : null;
            if (fb != null && !tex) { why = fb.Texture; return false; }
            if (l.Mesh.Length > 0)
            {
                mesh = AssetDatabase.LoadAllAssetsAtPath($"{MeshRoot}/{l.Mesh}/{l.Mesh}.fbx").OfType<Mesh>().FirstOrDefault();
                if (!mesh) { why = "mesh " + l.Mesh; return false; }
            }

            var go = new GameObject(l.Name); go.transform.SetParent(root.transform, false);
            // Shuriken shapes emit along their local +Z: point it at the effect axis
            go.transform.localRotation = up ? Quaternion.Euler(-90f, 0f, 0f) : Quaternion.identity;
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);

            var main = ps.main;
            main.playOnAwake = false; main.loop = false; main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startDelay = l.Delay;
            main.startLifetime = new ParticleSystem.MinMaxCurve(l.LifeMin, l.LifeMax);
            main.startSpeed = new ParticleSystem.MinMaxCurve(l.SpeedMin, l.SpeedMax);
            main.startSize = new ParticleSystem.MinMaxCurve(l.SizeMin, l.SizeMax);
            main.gravityModifier = l.Gravity;
            main.startColor = Color.white;
            main.maxParticles = Mathf.Clamp(l.Burst + Mathf.CeilToInt(l.Rate * l.LifeMax) + 4, 8, 512);
            main.duration = Mathf.Max(0.05f, l.Rate > 0f ? l.RateDuration : l.LifeMax);
            bool meshRender = l.Render == LayerRender.Mesh || l.Render == LayerRender.GroundMesh;
            if (meshRender && l.Render == LayerRender.Mesh)
            {
                main.startRotation3D = true;
                main.startRotationX = main.startRotationY = main.startRotationZ = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            }
            else if (!meshRender && l.Render == LayerRender.Billboard)
                main.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);

            var em = ps.emission; em.enabled = true; em.rateOverTime = l.Rate;
            em.SetBursts(l.Burst > 0 ? new[] { new ParticleSystem.Burst(0f, (short)l.Burst) } : new ParticleSystem.Burst[0]);

            var sh = ps.shape; sh.enabled = true; sh.radius = Mathf.Max(0.001f, l.ShapeRadius);
            switch (l.Shape)
            {
                case LayerShape.Sphere: sh.shapeType = ParticleSystemShapeType.Sphere; break;
                case LayerShape.Hemisphere: sh.shapeType = ParticleSystemShapeType.Hemisphere; break;
                case LayerShape.Cone: sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = l.ShapeAngle; break;
                case LayerShape.Circle: sh.shapeType = ParticleSystemShapeType.Circle; break;
                default: sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 0f; sh.radius = 0.001f; break;   // point, along the axis
            }

            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient();
            g.SetKeys(new[] { new GradientColorKey(C(l.ColorStart), 0f), new GradientColorKey(C(l.ColorEnd), 1f) },
                      new[] { new GradientAlphaKey(l.ColorStart.A, 0f), new GradientAlphaKey(l.ColorEnd.A, 1f) });
            col.color = g;

            float mult = Mathf.Max(1f, l.SizeEnd);
            var sz = ps.sizeOverLifetime; sz.enabled = true;
            sz.size = new ParticleSystem.MinMaxCurve(mult, AnimationCurve.EaseInOut(0f, 1f / mult, 1f, l.SizeEnd / mult));

            if (l.Spin > 0f)
            {
                var rot = ps.rotationOverLifetime; rot.enabled = true;
                float r = l.Spin * Mathf.Deg2Rad;
                rot.separateAxes = l.Render == LayerRender.Mesh;
                rot.z = new ParticleSystem.MinMaxCurve(-r, r);
                if (rot.separateAxes) { rot.x = new ParticleSystem.MinMaxCurve(-r, r); rot.y = new ParticleSystem.MinMaxCurve(-r, r); }
            }
            if (l.Drag > 0f)
            {
                var lim = ps.limitVelocityOverLifetime; lim.enabled = true; lim.drag = l.Drag; lim.multiplyDragByParticleSize = false;
                lim.limit = 1000f;
            }
            if (l.Collide)
            {
                var c = ps.collision; c.enabled = true; c.type = ParticleSystemCollisionType.World; c.mode = ParticleSystemCollisionMode.Collision3D;
                c.bounce = l.Render == LayerRender.Stretched ? 0.4f : 0.25f; c.dampen = 0.35f; c.lifetimeLoss = 0f;
                c.quality = ParticleSystemCollisionQuality.Medium; c.radiusScale = 0.5f;
            }
            if (fb != null && fb.Frames > 1)
            {
                var ts = ps.textureSheetAnimation; ts.enabled = true;
                ts.mode = ParticleSystemAnimationMode.Grid; ts.numTilesX = fb.Cols; ts.numTilesY = fb.Rows;
                ts.animation = ParticleSystemAnimationType.WholeSheet;
                if (l.RandomFrame)
                {   // one still variant per particle (muzzle stars)
                    ts.frameOverTime = new ParticleSystem.MinMaxCurve(0f);
                    ts.startFrame = new ParticleSystem.MinMaxCurve(0f, fb.Frames - 0.01f);
                }
                else
                {   // one-shots span the sheet over a particle's life; loops cycle at the authored fps
                    ts.frameOverTime = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 0f, 1f, 1f));
                    ts.cycleCount = fb.Loop && fb.Fps > 0f ? Mathf.Max(1, Mathf.RoundToInt((l.LifeMin + l.LifeMax) * 0.5f * fb.Fps / fb.Frames)) : 1;
                    if (fb.Loop) ts.startFrame = new ParticleSystem.MinMaxCurve(0f, fb.Frames - 0.01f);
                }
            }

            var pr = go.GetComponent<ParticleSystemRenderer>();
            pr.shadowCastingMode = ShadowCastingMode.Off; pr.receiveShadows = false;
            bool additive = l.Blend == FlipbookBlend.Additive;
            switch (l.Render)
            {
                case LayerRender.Stretched:
                    pr.renderMode = ParticleSystemRenderMode.Stretch; pr.velocityScale = l.StretchLength; pr.lengthScale = 1f; break;
                case LayerRender.Mesh:
                case LayerRender.GroundMesh:
                    pr.renderMode = ParticleSystemRenderMode.Mesh; pr.mesh = mesh;
                    // Blender up (+Z) is the mesh's +Y after import: lay ground meshes and the muzzle cone along the axis
                    pr.alignment = ParticleSystemRenderSpace.Local;
                    if (l.Render == LayerRender.GroundMesh || l.Mesh == "FX_MuzzleCone")
                        go.transform.localRotation = up ? Quaternion.identity : Quaternion.Euler(90f, 0f, 0f);
                    break;
                default:
                    pr.renderMode = ParticleSystemRenderMode.Billboard; pr.sortMode = ParticleSystemSortMode.Distance; break;
            }
            pr.sharedMaterial = Material(fb, tex, additive, l.ReceivesLight);
            return true;
        }

        static Color C(VfxColor c) => new Color(c.R, c.G, c.B, 1f);

        static void AddLight(GameObject root, VfxLight v)
        {
            var go = new GameObject("Light"); go.transform.SetParent(root.transform, false); go.transform.localPosition = new Vector3(0f, 0.2f, 0.2f);
            var l = go.AddComponent<Light>(); l.type = LightType.Point; l.color = C(v.Color); l.range = v.Range; l.intensity = v.Intensity; l.shadows = LightShadows.None;
            var f = go.AddComponent<VfxLightFade>(); f.peak = v.Intensity; f.duration = v.Duration; f.flicker = v.Flicker ? 0.35f : 0f;
        }

        // ------------------------------------------------------------------ materials (URP particle shaders)

        static Material Material(FlipbookInfo fb, Texture2D tex, bool additive, bool lit)
        {
            string name = "M_Vfx_" + (fb != null ? fb.Name : "Mesh") + (additive ? "_Add" : "_Alpha") + (lit ? "_Lit" : "");
            string path = Mats + "/" + name + ".mat";
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (m) return m;
            var sh = Shader.Find(lit ? "Universal Render Pipeline/Particles/Lit" : "Universal Render Pipeline/Particles/Unlit")
                     ?? Shader.Find("Universal Render Pipeline/Particles/Unlit") ?? Shader.Find("Sprites/Default");
            m = new Material(sh) { name = name };
            if (tex) { if (m.HasProperty("_BaseMap")) m.SetTexture("_BaseMap", tex); m.mainTexture = tex; }
            if (sh.name.StartsWith("Universal"))
            {
                bool transparent = fb != null || additive;    // FX_ meshes (debris, shells) are opaque
                m.SetFloat("_Surface", transparent ? 1f : 0f);
                if (transparent)
                {
                    m.SetFloat("_Blend", additive ? 2f : 0f); m.SetFloat("_ZWrite", 0f);
                    m.SetFloat("_SrcBlend", (float)BlendMode.SrcAlpha);
                    m.SetFloat("_DstBlend", (float)(additive ? BlendMode.One : BlendMode.OneMinusSrcAlpha));
                    m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); if (additive) m.EnableKeyword("_BLENDMODE_ADD");
                    if (m.HasProperty("_SoftParticlesEnabled")) { m.SetFloat("_SoftParticlesEnabled", 1f); m.EnableKeyword("_SOFTPARTICLES_ON"); }
                    m.renderQueue = (int)RenderQueue.Transparent;
                }
                if (m.HasProperty("_FlipbookBlending") && fb != null && fb.Frames > 1 && !fb.Name.StartsWith("Muzzle"))
                {   // blend neighbouring frames so 32 fps sheets stay smooth when slowed down
                    m.SetFloat("_FlipbookBlending", 1f); m.EnableKeyword("_FLIPBOOKBLENDING_ON");
                }
            }
            AssetDatabase.CreateAsset(m, path);
            return m;
        }
    }
}
