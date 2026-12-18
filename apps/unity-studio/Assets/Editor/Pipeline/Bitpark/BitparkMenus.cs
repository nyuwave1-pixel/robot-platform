using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor.Bitpark
{
    /// <summary>BITPARK menu: Asset Manager, Import 3D Model, Character Setup, Animation Setup, Optimize Model, Build Asset Bundle.
    /// Every action only works on assets the library approved (licence gate, budgets, clips, a person's approval).</summary>
    public static class BitparkMenus
    {
        [MenuItem("BITPARK/Asset Manager", priority = 1)]
        public static void OpenManager() => BitparkAssetManagerWindow.Open();

        [MenuItem("BITPARK/Import 3D Model", priority = 2)]
        public static void ImportModel() => BitparkImportWindow.Open();

        /// <summary>Humanoid rig for characters and NPCs, Generic for monsters and pets; reports whether Unity built a valid avatar.</summary>
        [MenuItem("BITPARK/Character Setup", priority = 20)]
        public static void CharacterSetup()
        {
            foreach (var path in SelectedModels())
            {
                var imp = (ModelImporter)AssetImporter.GetAtPath(path);
                bool generic = path.Contains("/Monsters/") || path.Contains("/Pets/");
                imp.animationType = generic ? ModelImporterAnimationType.Generic : ModelImporterAnimationType.Human;
                imp.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
                imp.optimizeGameObjects = false;
                imp.SaveAndReimport();
                var avatar = AssetDatabase.LoadAllAssetsAtPath(path).OfType<Avatar>().FirstOrDefault();
                var state = avatar == null ? "no avatar" : $"avatar valid={avatar.isValid} human={avatar.isHuman}";
                Debug.Log($"[BITPARK] Character Setup {path}: {(generic ? "Generic" : "Humanoid")}, {state}");
                if (!generic && (avatar == null || !avatar.isHuman))
                    Debug.LogWarning($"[BITPARK] {path}: Humanoid mapping failed — fix bone names in the Blender rig step (BlenderPipeline~/rig_pipeline.py) and re-process.");
            }
        }

        /// <summary>Loops locomotion/idle clips and lists required clips the model's profile still misses.</summary>
        [MenuItem("BITPARK/Animation Setup", priority = 21)]
        public static void AnimationSetup()
        {
            var profiles = BitparkLibrary.LoadProfiles();
            var lib = BitparkLibrary.LoadCatalog(out _);
            foreach (var path in SelectedModels())
            {
                var imp = (ModelImporter)AssetImporter.GetAtPath(path);
                var clips = imp.clipAnimations.Length > 0 ? imp.clipAnimations : imp.defaultClipAnimations;
                foreach (var c in clips)
                {
                    var n = c.name.ToLowerInvariant();
                    c.loopTime = n.Contains("idle") || n.Contains("walk") || n.Contains("run") || n.Contains("move") || n.Contains("crawl");
                }
                imp.clipAnimations = clips;
                imp.SaveAndReimport();
                var asset = lib?.Find(IdFromPath(path));
                var missing = asset != null && profiles != null && !string.IsNullOrEmpty(asset.Profile)
                    ? profiles.MissingClips(asset.Profile, clips.Select(c => c.name)) : new List<string>();
                Debug.Log($"[BITPARK] Animation Setup {path}: {clips.Length} clips ({string.Join(", ", clips.Select(c => c.name + (c.loopTime ? "↻" : "")))})"
                          + (missing.Count > 0 ? $"; {asset.Profile} still needs: {string.Join(", ", missing)}" : ""));
            }
        }

        /// <summary>Builds a prefab with a LODGroup from the model's *_LOD0..n children (pipeline naming), sets per-platform
        /// screen heights from profiles.json and reports triangles against the asset's profile budgets.</summary>
        [MenuItem("BITPARK/Optimize Model", priority = 22)]
        public static void OptimizeModel()
        {
            var profiles = BitparkLibrary.LoadProfiles();
            var lib = BitparkLibrary.LoadCatalog(out _);
            var platform = EditorUserBuildSettings.activeBuildTarget == BuildTarget.Android || EditorUserBuildSettings.activeBuildTarget == BuildTarget.iOS ? "mobile"
                : EditorUserBuildSettings.activeBuildTarget == BuildTarget.WebGL ? "web" : "pc";
            foreach (var path in SelectedModels())
            {
                var model = AssetDatabase.LoadAssetAtPath<GameObject>(path);
                var inst = (GameObject)PrefabUtility.InstantiatePrefab(model);
                try
                {
                    var lods = inst.GetComponentsInChildren<Renderer>(true)
                        .Where(r => r.name.Contains("_LOD"))
                        .GroupBy(r => LodIndex(r.name)).OrderBy(g => g.Key).ToList();
                    int tris0 = Triangles(lods.Count > 0 ? lods[0] : inst.GetComponentsInChildren<Renderer>(true));
                    if (lods.Count > 1)
                    {
                        var heights = profiles?.LodScreenHeights(platform) ?? new[] { 0.5f, 0.2f, 0.05f };
                        var group = inst.GetComponent<LODGroup>() ?? inst.AddComponent<LODGroup>();
                        group.SetLODs(lods.Select((g, i) => new LOD(i < heights.Length ? heights[i] : heights.Last() * 0.5f, g.ToArray())).ToArray());
                        group.RecalculateBounds();
                    }
                    foreach (var col in inst.GetComponentsInChildren<Renderer>(true).Where(r => r.name.StartsWith("UCX_")))
                        col.enabled = false;   // collision hulls stay as colliders only
                    var prefab = Path.ChangeExtension(path, ".prefab");
                    PrefabUtility.SaveAsPrefabAsset(inst, prefab);
                    var asset = lib?.Find(IdFromPath(path));
                    var report = asset != null && profiles != null && !string.IsNullOrEmpty(asset.Profile)
                        ? string.Join(" | ", profiles.BudgetReport(asset.Profile, tris0, asset.TextureMax)) : "not in the library catalog";
                    Debug.Log($"[BITPARK] Optimize {path}: LOD0 {tris0} tris, {lods.Count} LODs ({platform} heights) -> {prefab}. {report}");
                }
                finally { UnityEngine.Object.DestroyImmediate(inst); }
            }
        }

        /// <summary>One AssetBundle per game and category from the imported, still-approved assets; output in AssetBundles/&lt;target&gt;.</summary>
        [MenuItem("BITPARK/Build Asset Bundle", priority = 40)]
        public static void BuildBundles()
        {
            var lib = BitparkLibrary.LoadCatalog(out var err);
            if (lib == null) { EditorUtility.DisplayDialog("BITPARK", err, "OK"); return; }
            var builds = new Dictionary<string, List<string>>();
            var refused = new List<string>();
            foreach (var (folder, id, games) in BitparkLibrary.ImportedAssets())
            {
                var a = lib.Find(id);
                if (a == null || AssetLibrary.ImportBlockers(a).Count > 0) { refused.Add(id); continue; }   // approval withdrawn since import
                var files = Directory.GetFiles(Path.Combine(BitparkLibrary.ProjectDir, folder))
                    .Where(f => !f.EndsWith(".meta") && !f.EndsWith(".bitpark.json"))
                    .Select(f => f.Replace('\\', '/').Substring(BitparkLibrary.ProjectDir.Replace('\\', '/').Length + 1)).ToList();
                foreach (var g in games.DefaultIfEmpty("shared"))
                {
                    var name = AssetLibrary.BundleName(g, a.Category);
                    if (!builds.TryGetValue(name, out var list)) builds[name] = list = new List<string>();
                    list.AddRange(files);
                }
            }
            if (builds.Count == 0) { EditorUtility.DisplayDialog("BITPARK", "No approved imported assets to bundle." + (refused.Count > 0 ? $"\nRefused (not approved any more): {string.Join(", ", refused)}" : ""), "OK"); return; }
            var target = EditorUserBuildSettings.activeBuildTarget;
            var outDir = Path.Combine(BitparkLibrary.ProjectDir, "AssetBundles", target.ToString());
            Directory.CreateDirectory(outDir);
            var map = builds.Select(kv => new AssetBundleBuild { assetBundleName = kv.Key, assetNames = kv.Value.Distinct().ToArray() }).ToArray();
            var manifest = BuildPipeline.BuildAssetBundles(outDir, map, BuildAssetBundleOptions.ChunkBasedCompression, target);
            Debug.Log(manifest == null ? "[BITPARK] Asset bundle build failed (see console)"
                : $"[BITPARK] {map.Length} bundles -> {outDir}: {string.Join(", ", map.Select(m => m.assetBundleName))}"
                  + (refused.Count > 0 ? $"; refused {string.Join(", ", refused)}" : ""));
        }

        // ---------------------------------------------------------------- helpers

        static IEnumerable<string> SelectedModels()
        {
            var paths = Selection.assetGUIDs.Select(AssetDatabase.GUIDToAssetPath)
                .Where(p => p.StartsWith(AssetLibrary.UnityRoot + "/") && AssetImporter.GetAtPath(p) is ModelImporter).ToList();
            if (paths.Count == 0)
                EditorUtility.DisplayDialog("BITPARK", $"Select one or more models under {AssetLibrary.UnityRoot} (import them from BITPARK ▸ Asset Manager first).", "OK");
            return paths;
        }

        static string IdFromPath(string path)
        {
            var parts = path.Split('/');
            return parts.Length >= 2 ? parts[parts.Length - 2] : "";
        }

        static int LodIndex(string name)
        {
            var i = name.LastIndexOf("_LOD", StringComparison.Ordinal);
            return i >= 0 && int.TryParse(new string(name.Skip(i + 4).TakeWhile(char.IsDigit).ToArray()), out var n) ? n : 0;
        }

        static int Triangles(IEnumerable<Renderer> rs)
        {
            int t = 0;
            foreach (var r in rs)
            {
                Mesh m = r is SkinnedMeshRenderer s ? s.sharedMesh : r.GetComponent<MeshFilter>()?.sharedMesh;
                if (m != null) for (int i = 0; i < m.subMeshCount; i++) t += (int)(m.GetIndexCount(i) / 3);
            }
            return t;
        }
    }
}
