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
        public override uint GetVersion() => 3;   // bump when the rules below change: Unity reimports pipeline models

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
