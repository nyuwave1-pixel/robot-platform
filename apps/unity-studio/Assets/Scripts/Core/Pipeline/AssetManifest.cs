using System;
using System.Collections.Generic;
using SpecialSoldier.Core.Net;

namespace SpecialSoldier.Core.Pipeline
{
    /// <summary>One asset written by the Blender pipeline (BlenderPipeline~/pipeline.py → pipeline-manifest.json).</summary>
    public sealed class ManifestAsset
    {
        public string Name = "", Category = "", Source = "", Fbx = "", FbxSha256 = "", Glb, SourceSha256 = "", RecipeSha256 = "";
        public string Collision = "none", Pivot = "";
        public int[] LodTris = Array.Empty<int>();
        public float[] LodScreenHeights = Array.Empty<float>();
        public string[] Materials = Array.Empty<string>();
        public string[] Warnings = Array.Empty<string>();
        /// <summary>Unity axes: x, y (up), z — metres.</summary>
        public float[] Size = { 0, 0, 0 };
        public bool LightmapUV;

        public int Lod0Tris => LodTris.Length > 0 ? LodTris[0] : 0;
    }

    public sealed class AssetManifest
    {
        public const string Schema = "ss-asset-manifest/1";
        public string Blender = "", Generator = "";
        public readonly List<ManifestAsset> Assets = new List<ManifestAsset>();

        public ManifestAsset Find(string name) => Assets.Find(a => a.Name == name);

        /// <summary>Parses the manifest. Throws <see cref="FormatException"/> on a wrong schema or broken JSON.</summary>
        public static AssetManifest Parse(string json)
        {
            if (!(MiniJson.Parse(json) is JsonObject root)) throw new FormatException("manifest is not an object");
            var schema = root.Str("schema");
            if (schema != Schema) throw new FormatException($"unknown manifest schema '{schema}' (expected {Schema})");
            var m = new AssetManifest { Blender = root.Str("blender", ""), Generator = root.Str("generator", "") };
            foreach (var o in root.Arr("assets") ?? new List<object>())
            {
                if (!(o is JsonObject e)) continue;
                var a = new ManifestAsset
                {
                    Name = e.Str("name", ""), Category = e.Str("category", ""), Source = e.Str("source", ""),
                    Fbx = e.Str("fbx", ""), FbxSha256 = e.Str("fbxSha256", ""), Glb = e.Str("glb"),
                    SourceSha256 = e.Str("sourceSha256", ""), RecipeSha256 = e.Str("recipeSha256", ""),
                    Collision = e.Str("collision", "none"), Pivot = e.Str("pivot", ""), LightmapUV = e.Bool("lightmapUV"),
                };
                var lods = e.Arr("lods") ?? new List<object>();
                a.LodTris = new int[lods.Count];
                for (int i = 0; i < lods.Count; i++) a.LodTris[i] = (lods[i] as JsonObject)?.Int("tris") ?? 0;
                a.LodScreenHeights = Floats(e.Arr("lodScreenHeights"));
                a.Size = Floats(e.Arr("size"));
                a.Materials = Strings(e.Arr("materials"));
                a.Warnings = Strings(e.Arr("warnings"));
                if (a.Name.Length == 0) throw new FormatException("asset without a name");
                m.Assets.Add(a);
            }
            return m;
        }

        static float[] Floats(List<object> l)
        {
            if (l == null) return Array.Empty<float>();
            var r = new float[l.Count];
            for (int i = 0; i < l.Count; i++) r[i] = l[i] is double d ? (float)d : 0f;
            return r;
        }

        static string[] Strings(List<object> l)
        {
            if (l == null) return Array.Empty<string>();
            var r = new List<string>();
            foreach (var x in l) if (x is string s) r.Add(s);
            return r.ToArray();
        }
    }

    public enum ImportAction { Import, Reimport, UpToDate, MissingFile, Removed }

    public readonly struct ImportPlanItem
    {
        public readonly string Name;
        public readonly ImportAction Action;
        public readonly string Reason;
        public ImportPlanItem(string name, ImportAction action, string reason) { Name = name; Action = action; Reason = reason; }
        public override string ToString() => $"{Action} {Name}: {Reason}";
    }

    /// <summary>
    /// Hash-based reimport decision. Unity keeps, per asset, the FBX sha256 it last applied settings for
    /// (<c>importedHashes</c>); the Editor passes the current file hash through <c>fileHash</c> (null = file missing).
    /// Only changed files are reimported, so a pipeline run that rebuilt nothing costs nothing in Unity.
    /// </summary>
    public static class ImportPlanner
    {
        public static List<ImportPlanItem> Plan(AssetManifest manifest, IReadOnlyDictionary<string, string> importedHashes,
                                                Func<ManifestAsset, string> fileHash)
        {
            var plan = new List<ImportPlanItem>();
            var names = new HashSet<string>();
            foreach (var a in manifest.Assets)
            {
                names.Add(a.Name);
                var now = fileHash(a);
                if (now == null) { plan.Add(new ImportPlanItem(a.Name, ImportAction.MissingFile, $"{a.Fbx} not found — run the Blender pipeline")); continue; }
                if (!string.Equals(now, a.FbxSha256, StringComparison.OrdinalIgnoreCase))
                {
                    plan.Add(new ImportPlanItem(a.Name, ImportAction.MissingFile, "file differs from the manifest (edited by hand or an old export) — rebuild it"));
                    continue;
                }
                if (importedHashes == null || !importedHashes.TryGetValue(a.Name, out var done)) plan.Add(new ImportPlanItem(a.Name, ImportAction.Import, "new asset"));
                else if (!string.Equals(done, a.FbxSha256, StringComparison.OrdinalIgnoreCase)) plan.Add(new ImportPlanItem(a.Name, ImportAction.Reimport, "FBX changed since the last import"));
                else plan.Add(new ImportPlanItem(a.Name, ImportAction.UpToDate, "unchanged"));
            }
            if (importedHashes != null)
                foreach (var k in importedHashes.Keys)
                    if (!names.Contains(k)) plan.Add(new ImportPlanItem(k, ImportAction.Removed, "no longer in the manifest"));
            plan.Sort((x, y) => string.CompareOrdinal(x.Name, y.Name));
            return plan;
        }
    }
}
