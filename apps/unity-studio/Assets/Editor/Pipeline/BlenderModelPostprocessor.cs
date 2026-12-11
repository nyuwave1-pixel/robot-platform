using System.Collections.Generic;
using System.Linq;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>
    /// Import settings for FBX files written by BlenderPipeline~ (only under Assets/_Project/Art/Pipeline):
    /// scale 1 with axis conversion baked, normals/tangents from the file, our own lightmap UV (UV1),
    /// LODGroup heights from the manifest, UCX_ hulls → convex MeshColliders (renderers removed),
    /// "mesh" collision → MeshCollider on LOD0. Records the FBX hash so the Control Center only reimports what changed.
    /// </summary>
    public sealed class BlenderModelPostprocessor : AssetPostprocessor
    {
        public override uint GetVersion() => 4;   // bump when the rules below change: Unity reimports pipeline models

        void OnPreprocessModel()
        {
            if (!PipelineData.IsPipelineModel(assetPath)) return;
            var mi = (ModelImporter)assetImporter;
            mi.globalScale = 1f;
            mi.useFileScale = true;
            mi.bakeAxisConversion = true;
            mi.importNormals = ModelImporterNormals.Import;
            mi.importTangents = ModelImporterTangents.CalculateMikk;
            mi.generateSecondaryUV = false;              // Blender already wrote UV1 "Lightmap"
            mi.isReadable = false;
            mi.meshCompression = ModelImporterMeshCompression.Off;
            mi.importAnimation = false;
            mi.animationType = ModelImporterAnimationType.None;
            mi.importCameras = false;
            mi.importLights = false;
            mi.addCollider = false;                      // collision comes from UCX_ hulls / the manifest
            mi.materialImportMode = ModelImporterMaterialImportMode.ImportStandard;
            mi.materialLocation = ModelImporterMaterialLocation.InPrefab;

            var entry = EntryFor(assetPath);
            if (entry == null || !entry.IsCharacter || entry.Rig == null) return;
            // skinned character: Humanoid avatar when every required bone is there (retargetable clips), else Generic
            mi.animationType = entry.Rig.IsHumanoid ? ModelImporterAnimationType.Human : ModelImporterAnimationType.Generic;
            mi.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
            mi.optimizeGameObjects = false;              // keep bones visible for weapon / IK attach points
            mi.skinWeights = ModelImporterSkinWeights.Standard;   // 4 per vertex (pipeline writes <= RigBudget.MaxInfluences)
            mi.importAnimation = entry.Clips.Count > 0;
            mi.animationCompression = ModelImporterAnimationCompression.Optimal;
            mi.resampleCurves = true;
        }

        /// <summary>
        /// One Unity clip per Blender action. The FBX takes are "&lt;Armature&gt;|&lt;Clip&gt;" (manifest "take"); they become
        /// clips named after the action with loop flags from the manifest. Clips are in place: root rotation and XZ stay
        /// baked into the pose, root Y follows the original so crouch/prone keep their height.
        /// </summary>
        void OnPreprocessAnimation()
        {
            if (!PipelineData.IsPipelineModel(assetPath)) return;
            var entry = EntryFor(assetPath);
            if (entry == null || !entry.IsCharacter) return;
            var mi = (ModelImporter)assetImporter;
            var defaults = mi.defaultClipAnimations;
            if (defaults == null || defaults.Length == 0) return;
            var clips = new List<ModelImporterClipAnimation>();
            foreach (var d in defaults)
            {
                var info = entry.Clips.FirstOrDefault(c => c.Take == d.takeName)
                           ?? entry.Clips.FirstOrDefault(c => d.takeName.EndsWith("|" + c.Name));
                if (info == null) continue;                 // a take the manifest does not list (e.g. Blender's default action)
                d.name = info.Name;
                d.loopTime = info.Loop;
                d.loopPose = info.Loop;
                d.lockRootRotation = true;
                d.keepOriginalOrientation = true;
                d.lockRootPositionXZ = true;
                d.keepOriginalPositionXZ = true;
                d.lockRootHeightY = true;
                d.keepOriginalPositionY = true;
                clips.Add(d);
            }
            if (clips.Count > 0) mi.clipAnimations = clips.ToArray();
        }

        static ManifestAsset EntryFor(string path)
        {
            var manifest = PipelineData.LoadManifest(out _);
            return manifest?.Assets.FirstOrDefault(a => path.EndsWith(a.Fbx));
        }

        void OnPostprocessModel(GameObject root)
        {
            if (!PipelineData.IsPipelineModel(assetPath)) return;
            var manifest = PipelineData.LoadManifest(out var err);
            var entry = manifest?.Find(root.name) ?? manifest?.Assets.FirstOrDefault(a => assetPath.EndsWith(a.Fbx));
            if (entry == null)
            {
                context.LogImportWarning($"[Pipeline] {assetPath} is not in {PipelineData.ManifestAsset} ({err ?? "no entry"}); default import");
                return;
            }

            // convex hulls: keep the mesh for the collider, drop what would draw it
            foreach (var t in root.GetComponentsInChildren<Transform>(true).Where(t => t.name.StartsWith("UCX_")).ToList())
            {
                var mf = t.GetComponent<MeshFilter>();
                if (!mf || !mf.sharedMesh) continue;
                var col = t.gameObject.AddComponent<MeshCollider>();
                col.sharedMesh = mf.sharedMesh;
                col.convex = true;
                Object.DestroyImmediate(t.GetComponent<MeshRenderer>());
                Object.DestroyImmediate(mf);
            }

            var lodRenderers = new List<Renderer>[entry.LodTris.Length];
            foreach (var r in root.GetComponentsInChildren<Renderer>(true))
            {
                int i = r.name.LastIndexOf("_LOD");
                if (i < 0 || !int.TryParse(r.name.Substring(i + 4), out var level) || level >= lodRenderers.Length) continue;
                (lodRenderers[level] ??= new List<Renderer>()).Add(r);
            }
            if (lodRenderers.Length > 1 && lodRenderers.All(l => l != null))
            {
                var group = root.GetComponent<LODGroup>();   // Unity may already have built one from the _LOD names
                if (!group) group = root.AddComponent<LODGroup>();
                var heights = entry.LodScreenHeights.Length == lodRenderers.Length ? entry.LodScreenHeights : AssetRules.ScreenHeightsFor(lodRenderers.Length);
                group.SetLODs(lodRenderers.Select((l, i) => new LOD(heights[i], l.ToArray())).ToArray());
                group.RecalculateBounds();
            }

            if (AssetRules.ParseCollision(entry.Collision) == CollisionKind.Mesh && lodRenderers.Length > 0 && lodRenderers[0] != null)
            {
                var lod0 = lodRenderers[0][0].GetComponent<MeshFilter>();
                if (lod0 && lod0.sharedMesh) lod0.gameObject.AddComponent<MeshCollider>().sharedMesh = lod0.sharedMesh;
            }

            foreach (var issue in AssetRules.Check(entry))
                if (issue.Severity == Severity.Error) context.LogImportError("[Pipeline] " + issue);
                else if (issue.Severity == Severity.Warning) context.LogImportWarning("[Pipeline] " + issue);

            var hash = PipelineData.Sha256(System.IO.Path.Combine(PipelineData.ProjectDir, assetPath));
            if (hash != null) PipelineData.MarkImported(entry.Name, hash);
        }
    }
}
