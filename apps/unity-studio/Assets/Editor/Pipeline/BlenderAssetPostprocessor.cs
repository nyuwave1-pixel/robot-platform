using System.Collections.Generic;
using System.IO;
using System.Linq;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEditor.Animations;
using UnityEngine;

namespace SpecialSoldier.EditorTools.Pipeline
{
    /// <summary>
    /// Unity side of the Blender pipeline (BlenderPipeline~/). For files under Assets/Art/ that have a sidecar
    /// (&lt;Name&gt;.pipeline.json):
    ///  - model import settings: metre scale, no embedded materials, Generic rig for characters, one clip per Blender
    ///    action (take "SK_Dummy|Walk" → clip "Walk") with loop flags and AnimationEvents from the sidecar;
    ///  - texture import: _Normal → normal map, _MetallicGloss → linear, max 1024;
    ///  - after import: LODGroup from the _LODn children (heights from Core LodPolicy), the _Collider child becomes a
    ///    convex MeshCollider with its renderer removed;
    ///  - when Assets/Art/pipeline-manifest.json changes: URP Lit material + prefab (Assets/Prefabs/Generated/) and,
    ///    for characters, an AnimatorController — only for assets whose source hash changed (Core ManifestDiff).
    /// What was generated for which hash is kept in Library/BlenderPipelineState.json (per PC, not committed).
    /// </summary>
    public class BlenderAssetPostprocessor : AssetPostprocessor
    {
        public const string PrefabFolder = "Assets/Prefabs/Generated";
        public const string MaterialFolder = "Assets/Art/Materials/Generated";
        public const string StatePath = "Library/BlenderPipelineState.json";
        const int MaxTexture = 1024;

        public override uint GetVersion() => 1;

        void OnPreprocessModel()
        {
            var side = PipelineSidecar.ForAsset(assetPath);
            if (side == null) return;
            var mi = (ModelImporter)assetImporter;
            mi.globalScale = 1f;
            mi.useFileScale = true;
            mi.bakeAxisConversion = false;
            mi.materialImportMode = ModelImporterMaterialImportMode.None;   // materials come from the baked textures
            mi.importBlendShapes = false;
            mi.isReadable = false;
            mi.meshCompression = ModelImporterMeshCompression.Low;
            mi.addCollider = false;   // the _Collider child is handled in OnPostprocessModel
            if (side.IsCharacter)
            {
                mi.animationType = ModelImporterAnimationType.Generic;
                mi.importAnimation = true;
                            }
            else
            {
                mi.animationType = ModelImporterAnimationType.None;
                mi.importAnimation = false;
            }
        }

        void OnPreprocessAnimation()
        {
            var side = PipelineSidecar.ForAsset(assetPath);
            if (side == null || !side.IsCharacter) return;
            var mi = (ModelImporter)assetImporter;
            var takes = mi.importedTakeInfos;
            var clips = new List<ModelImporterClipAnimation>();
            foreach (var take in takes)
            {
                // Blender names the takes "<Object>|<Action>"
                var action = take.name.Contains("|") ? take.name.Substring(take.name.LastIndexOf('|') + 1) : take.name;
                var spec = side.clips.FirstOrDefault(c => c.name == action);
                if (spec == null) continue;
                float fps = take.sampleRate > 0 ? take.sampleRate : 30f;
                float length = Mathf.Max(1f, spec.last - spec.first);
                clips.Add(new ModelImporterClipAnimation
                {
                    name = spec.name,
                    takeName = take.name,
                    firstFrame = take.startTime * fps,
                    lastFrame = take.stopTime * fps,
                    loopTime = spec.loop,
                    loopPose = spec.loop,
                    lockRootRotation = true,
                    lockRootHeightY = true,
                    events = spec.events.Select(e => new AnimationEvent
                    {
                        functionName = e.function,
                        time = Mathf.Clamp01((e.frame - spec.first) / length),   // normalised clip time
                    }).ToArray(),
                });
            }
            if (clips.Count > 0) mi.clipAnimations = clips.ToArray();
        }

        void OnPreprocessTexture()
        {
            if (!assetPath.StartsWith("Assets/Art/") || !assetPath.Contains("/textures/")) return;
            var ti = (TextureImporter)assetImporter;
            var n = Path.GetFileNameWithoutExtension(assetPath);
            ti.maxTextureSize = Mathf.Min(ti.maxTextureSize, MaxTexture);
            ti.mipmapEnabled = true;
            if (n.EndsWith("_Normal")) { ti.textureType = TextureImporterType.NormalMap; ti.sRGBTexture = false; }
            else if (n.EndsWith("_MetallicGloss")) { ti.textureType = TextureImporterType.Default; ti.sRGBTexture = false; }
            else if (n.EndsWith("_BaseColor")) { ti.textureType = TextureImporterType.Default; ti.sRGBTexture = true; }
        }

        void OnPostprocessModel(GameObject root)
        {
            var side = PipelineSidecar.ForAsset(assetPath);
            if (side == null) return;

            // collider child → convex MeshCollider, no renderer
            foreach (var t in root.GetComponentsInChildren<Transform>(true).Where(t => AssetNaming.IsCollider(t.name)).ToArray())
            {
                var mf = t.GetComponent<MeshFilter>();
                if (mf && mf.sharedMesh)
                {
                    var mc = t.gameObject.AddComponent<MeshCollider>();
                    mc.sharedMesh = mf.sharedMesh;
                    mc.convex = true;
                }
                var mr = t.GetComponent<MeshRenderer>();
                if (mr) Object.DestroyImmediate(mr);
                if (mf) Object.DestroyImmediate(mf);
            }

            // LODGroup from <Name>_LOD0.._LODn
            var lods = root.GetComponentsInChildren<Renderer>(true)
                .Select(r => (r, i: AssetNaming.LodIndex(r.name)))
                .Where(x => x.i >= 0).OrderBy(x => x.i).ToArray();
            if (lods.Length > 1)
            {
                var tris = lods.Select(x => TriangleCount(x.r)).ToArray();
                var heights = LodPolicy.TransitionHeights(tris);
                var group = root.GetComponent<LODGroup>();
                if (!group) group = root.AddComponent<LODGroup>();
                group.SetLODs(lods.Select((x, k) => new LOD(heights[k], new[] { x.r })).ToArray());
                group.RecalculateBounds();
                foreach (var problem in LodPolicy.Check(side.name, tris)) context.LogImportWarning("[Pipeline] " + problem);
            }
        }

        static int TriangleCount(Renderer r)
        {
            Mesh m = null;
            if (r is SkinnedMeshRenderer s) m = s.sharedMesh;
            else { var mf = r.GetComponent<MeshFilter>(); if (mf) m = mf.sharedMesh; }
            if (!m) return 0;
            int n = 0;
            for (int i = 0; i < m.subMeshCount; i++) n += (int)m.GetIndexCount(i) / 3;
            return n;
        }

        static void OnPostprocessAllAssets(string[] imported, string[] deleted, string[] moved, string[] movedFrom)
        {
            if (imported.Contains(UnityManifest.Path)) EditorApplication.delayCall += () => GenerateFromManifest(false);
        }

        [System.Serializable] class State { public List<string> names = new List<string>(); public List<string> hashes = new List<string>(); }

        static Dictionary<string, string> LoadState()
        {
            if (!File.Exists(StatePath)) return new Dictionary<string, string>();
            var s = JsonUtility.FromJson<State>(File.ReadAllText(StatePath));
            var d = new Dictionary<string, string>();
            for (int i = 0; i < s.names.Count && i < s.hashes.Count; i++) d[s.names[i]] = s.hashes[i];
            return d;
        }

        static void SaveState(Dictionary<string, string> d)
        {
            var s = new State { names = d.Keys.ToList(), hashes = d.Values.ToList() };
            File.WriteAllText(StatePath, JsonUtility.ToJson(s, true));
        }

        /// <summary>Materials, prefabs and animator controllers for assets whose hash changed. Returns what was (re)built.</summary>
        public static List<string> GenerateFromManifest(bool force)
        {
            var manifest = UnityManifest.Load();
            var state = force ? new Dictionary<string, string>() : LoadState();
            var entries = manifest.assets.Select(a => new ManifestEntry
            {
                Name = a.name, Category = a.category, Fbx = a.fbx, Sha256 = a.sha256,
                LodTriangles = a.lodTriangles, Bones = a.bones, Clips = a.clips, Textures = a.textures, HasCollider = a.hasCollider,
            }).ToList();
            var todo = ManifestDiff.NeedsImport(ManifestDiff.Compare(state, entries)).ToList();
            var built = new List<string>();
            foreach (var name in todo)
            {
                var a = manifest.assets.First(x => x.name == name);
                var fbxPath = $"{a.unityFolder}/{a.name}.fbx";
                var model = AssetDatabase.LoadAssetAtPath<GameObject>(fbxPath);
                if (!model) { Debug.LogWarning($"[Pipeline] {fbxPath} is not imported yet"); continue; }
                var side = PipelineSidecar.ForAsset(fbxPath);
                var mat = BuildMaterial(a, side);
                BuildPrefab(a, side, model, mat);
                state[a.name] = a.sha256;
                built.Add(a.name);
            }
            if (built.Count > 0) { SaveState(state); AssetDatabase.SaveAssets(); }
            Debug.Log($"[Pipeline] generated {built.Count} prefab(s): {string.Join(", ", built)}; {entries.Count - built.Count} unchanged");
            return built;
        }

        static Material BuildMaterial(UnityManifest.Asset a, PipelineSidecar side)
        {
            EnsureFolder(MaterialFolder);
            var path = $"{MaterialFolder}/M_{a.name}.mat";
            var shader = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
            var mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (!mat) { mat = new Material(shader); AssetDatabase.CreateAsset(mat, path); }
            else mat.shader = shader;
            Texture2D Tex(string rel) => string.IsNullOrEmpty(rel) ? null : AssetDatabase.LoadAssetAtPath<Texture2D>($"{a.unityFolder}/{rel}");
            var tex = side?.textures;
            var baseMap = Tex(tex?.BaseColor); var normal = Tex(tex?.Normal); var mg = Tex(tex?.MetallicGloss);
            if (baseMap) { mat.SetTexture("_BaseMap", baseMap); mat.SetTexture("_MainTex", baseMap); }
            if (normal) { mat.SetTexture("_BumpMap", normal); mat.EnableKeyword("_NORMALMAP"); }
            if (mg)
            {
                mat.SetTexture("_MetallicGlossMap", mg); mat.EnableKeyword("_METALLICSPECGLOSSMAP");
                mat.SetFloat("_Smoothness", 1f); mat.SetFloat("_SmoothnessTextureChannel", 0f);   // alpha of the metallic map
            }
            EditorUtility.SetDirty(mat);
            return mat;
        }

        static void BuildPrefab(UnityManifest.Asset a, PipelineSidecar side, GameObject model, Material mat)
        {
            var folder = $"{PrefabFolder}/{Capital(a.category)}";
            EnsureFolder(folder);
            var go = (GameObject)PrefabUtility.InstantiatePrefab(model);
            try
            {
                go.name = a.name;
                foreach (var r in go.GetComponentsInChildren<Renderer>(true))
                    r.sharedMaterials = Enumerable.Repeat(mat, Mathf.Max(1, r.sharedMaterials.Length)).ToArray();
                if (side != null && side.IsCharacter && side.clips.Length > 0)
                {
                    var anim = go.GetComponent<Animator>();
                    if (!anim) anim = go.AddComponent<Animator>();
                    anim.runtimeAnimatorController = BuildController(a, side, AssetDatabase.GetAssetPath(model));
                }
                GameObjectUtility.SetStaticEditorFlags(go, a.category == "environments" || a.category == "props"
                    ? StaticEditorFlags.BatchingStatic | StaticEditorFlags.OccluderStatic | StaticEditorFlags.OccludeeStatic : 0);
                PrefabUtility.SaveAsPrefabAsset(go, $"{folder}/{a.name}.prefab");
            }
            finally { Object.DestroyImmediate(go); }
        }

        /// <summary>Idle default; Speed float drives Idle/Walk/Run; Attack/Hit triggers; Dead bool → Death.</summary>
        static AnimatorController BuildController(UnityManifest.Asset a, PipelineSidecar side, string fbxPath)
        {
            var path = $"{PrefabFolder}/Characters/AC_{a.name}.controller";
            AssetDatabase.DeleteAsset(path);
            var ac = AnimatorController.CreateAnimatorControllerAtPath(path);
            ac.AddParameter("Speed", AnimatorControllerParameterType.Float);
            ac.AddParameter("Attack", AnimatorControllerParameterType.Trigger);
            ac.AddParameter("Hit", AnimatorControllerParameterType.Trigger);
            ac.AddParameter("Dead", AnimatorControllerParameterType.Bool);
            var clips = AssetDatabase.LoadAllAssetsAtPath(fbxPath).OfType<AnimationClip>()
                .Where(c => !c.name.StartsWith("__preview__")).ToDictionary(c => c.name);
            var sm = ac.layers[0].stateMachine;
            AnimatorState State(string n, Vector3 pos)
            {
                if (!clips.TryGetValue(n, out var clip)) return null;
                var s = sm.AddState(n, pos); s.motion = clip; return s;
            }
            var idle = State("Idle", new Vector3(300, 0)); var walk = State("Walk", new Vector3(550, 0));
            var run = State("Run", new Vector3(800, 0)); var attack = State("Attack", new Vector3(300, 150));
            var hit = State("HitReact", new Vector3(550, 150)); var death = State("Death", new Vector3(800, 150));
            if (idle) sm.defaultState = idle;
            void Link(AnimatorState from, AnimatorState to, AnimatorConditionMode mode, float th, string p, bool exit = false)
            {
                if (!from || !to) return;
                var t = from.AddTransition(to); t.hasExitTime = exit; t.duration = 0.15f; t.AddCondition(mode, th, p);
            }
            Link(idle, walk, AnimatorConditionMode.Greater, 0.1f, "Speed"); Link(walk, idle, AnimatorConditionMode.Less, 0.1f, "Speed");
            Link(walk, run, AnimatorConditionMode.Greater, 3.5f, "Speed"); Link(run, walk, AnimatorConditionMode.Less, 3.5f, "Speed");
            foreach (var back in new[] { attack, hit })
                if (back && idle) { var t = back.AddTransition(idle); t.hasExitTime = true; t.exitTime = 0.95f; t.duration = 0.1f; }
            if (attack) { var t = sm.AddAnyStateTransition(attack); t.AddCondition(AnimatorConditionMode.If, 0, "Attack"); t.AddCondition(AnimatorConditionMode.IfNot, 0, "Dead"); t.duration = 0.08f; }
            if (hit) { var t = sm.AddAnyStateTransition(hit); t.AddCondition(AnimatorConditionMode.If, 0, "Hit"); t.AddCondition(AnimatorConditionMode.IfNot, 0, "Dead"); t.duration = 0.05f; }
            if (death) { var t = sm.AddAnyStateTransition(death); t.AddCondition(AnimatorConditionMode.If, 0, "Dead"); t.canTransitionToSelf = false; t.duration = 0.1f; }
            return ac;
        }

        static string Capital(string s) => string.IsNullOrEmpty(s) ? "Misc" : char.ToUpperInvariant(s[0]) + s.Substring(1);

        public static void EnsureFolder(string path)
        {
            if (AssetDatabase.IsValidFolder(path)) return;
            var parent = Path.GetDirectoryName(path)!.Replace('\\', '/');
            EnsureFolder(parent);
            AssetDatabase.CreateFolder(parent, Path.GetFileName(path));
        }
    }
}
