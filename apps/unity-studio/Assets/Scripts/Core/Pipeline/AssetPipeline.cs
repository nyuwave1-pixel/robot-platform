using System;
using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.Pipeline
{
    /// <summary>One exported asset as the Blender pipeline describes it in its manifest (BlenderPipeline~/exports/manifest.json,
    /// copied to Assets/Art/pipeline-manifest.json). The Unity side parses the JSON into this shape.</summary>
    public sealed class ManifestEntry
    {
        public string Name = "", Category = "", Fbx = "", Sha256 = "";
        public int[] LodTriangles = new int[0];
        public int Bones;
        public string[] Clips = new string[0];
        public string[] Textures = new string[0];
        public bool HasCollider;
    }

    public enum ChangeKind { Added, Changed, Removed, Unchanged }

    public struct AssetChange
    {
        public string Name;
        public ChangeKind Kind;
        public override string ToString() => Kind + " " + Name;
    }

    /// <summary>Which exported assets need re-importing. Compares the file hashes of the last import with the new manifest,
    /// so re-exporting from Blender only touches what really changed (a re-export with identical bytes is skipped).</summary>
    public static class ManifestDiff
    {
        public static List<AssetChange> Compare(IDictionary<string, string> previousHashes, IEnumerable<ManifestEntry> current)
        {
            var result = new List<AssetChange>();
            var seen = new HashSet<string>();
            foreach (var e in current)
            {
                seen.Add(e.Name);
                ChangeKind k;
                if (previousHashes == null || !previousHashes.TryGetValue(e.Name, out var old)) k = ChangeKind.Added;
                else k = string.Equals(old, e.Sha256, StringComparison.OrdinalIgnoreCase) ? ChangeKind.Unchanged : ChangeKind.Changed;
                result.Add(new AssetChange { Name = e.Name, Kind = k });
            }
            if (previousHashes != null)
                foreach (var name in previousHashes.Keys.Where(n => !seen.Contains(n)).OrderBy(n => n, StringComparer.Ordinal))
                    result.Add(new AssetChange { Name = name, Kind = ChangeKind.Removed });
            return result;
        }

        public static IEnumerable<string> NeedsImport(IEnumerable<AssetChange> changes) =>
            changes.Where(c => c.Kind == ChangeKind.Added || c.Kind == ChangeKind.Changed).Select(c => c.Name);
    }

    /// <summary>Naming rules shared by Blender (scripts/validate.py implements the same list) and Unity's import checks.
    /// Asset names: category prefix + PascalCase, e.g. SM_Crate (static mesh), SK_Soldier (skinned), WP_Blade (weapon),
    /// ENV_Rock (environment). Sub-objects: &lt;Asset&gt;_LOD0..3 and &lt;Asset&gt;_Collider; bones: lowercase with dots/underscores.</summary>
    public static class AssetNaming
    {
        public static readonly Dictionary<string, string> PrefixByCategory = new Dictionary<string, string>
        {
            ["props"] = "SM_", ["characters"] = "SK_", ["weapons"] = "WP_", ["environments"] = "ENV_",
        };

        public static bool IsValidAssetName(string name, string category, out string reason)
        {
            reason = null;
            if (string.IsNullOrEmpty(name)) { reason = "empty name"; return false; }
            if (PrefixByCategory.TryGetValue(category ?? "", out var prefix) && !name.StartsWith(prefix, StringComparison.Ordinal))
            { reason = $"'{name}' should start with {prefix} for {category}"; return false; }
            int u = name.IndexOf('_');
            string body = u >= 0 ? name.Substring(u + 1) : name;
            if (body.Length == 0 || !char.IsUpper(body[0])) { reason = $"'{name}': name after the prefix should be PascalCase"; return false; }
            foreach (char ch in body) if (!char.IsLetterOrDigit(ch)) { reason = $"'{name}': only letters and digits after the prefix"; return false; }
            return true;
        }

        /// <summary>LOD index from a child object name ("SM_Crate_LOD2" → 2), or -1.</summary>
        public static int LodIndex(string objectName)
        {
            if (string.IsNullOrEmpty(objectName)) return -1;
            int i = objectName.LastIndexOf("_LOD", StringComparison.Ordinal);
            if (i < 0 || i + 4 >= objectName.Length) return -1;
            return int.TryParse(objectName.Substring(i + 4), out var n) && n >= 0 && n <= 7 ? n : -1;
        }

        public static bool IsCollider(string objectName) =>
            !string.IsNullOrEmpty(objectName) && (objectName.EndsWith("_Collider", StringComparison.Ordinal) || objectName.StartsWith("UCX_", StringComparison.Ordinal));
    }

    /// <summary>LODGroup screen heights. Each level switches when the object fills less of the screen than the previous
    /// level, scaled by how much geometry the level drops, and the last level culls at <see cref="CullHeight"/>.</summary>
    public static class LodPolicy
    {
        public const float CullHeight = 0.01f;

        /// <summary>Screen-relative transition heights for <paramref name="triangles"/> (LOD0 first). Strictly decreasing,
        /// all in (CullHeight, 1). Fewer triangles in a level → that level can be used from farther away.</summary>
        public static float[] TransitionHeights(IReadOnlyList<int> triangles)
        {
            if (triangles == null || triangles.Count == 0) return new float[0];
            var h = new float[triangles.Count];
            float t0 = Math.Max(1, triangles[0]);
            float prev = 1f;
            for (int i = 0; i < triangles.Count; i++)
            {
                float ratio = Math.Max(1, triangles[i]) / t0;                 // 1, 0.5, 0.25 …
                float target = i == triangles.Count - 1 ? CullHeight * 2f : 0.6f * (float)Math.Pow(ratio, 0.75) * (float)Math.Pow(0.5, i);
                float v = Math.Min(prev * 0.85f, Math.Max(target, CullHeight * 1.5f));
                h[i] = v; prev = v;
            }
            return h;
        }

        /// <summary>Problems with a LOD chain: each level should have fewer triangles than the one before.</summary>
        public static List<string> Check(string asset, IReadOnlyList<int> triangles)
        {
            var issues = new List<string>();
            if (triangles == null || triangles.Count == 0) { issues.Add(asset + ": no LOD levels"); return issues; }
            for (int i = 1; i < triangles.Count; i++)
                if (triangles[i] >= triangles[i - 1]) issues.Add($"{asset}: LOD{i} has {triangles[i]} triangles, not fewer than LOD{i - 1} ({triangles[i - 1]})");
            return issues;
        }
    }

    public enum LicenseClass { PublicDomain, Permissive, CopyleftStrong, UnityCompanion, NonCommercial, Unknown }

    /// <summary>Classifies a LICENSE file's text so the Control Center's License Manager (and the research registry) can
    /// tell what may be shipped in a commercial build. Copyleft (GPL) code is study-only for this project; Unity Companion
    /// code may be used only inside Unity projects; non-commercial and unknown are never auto-imported.</summary>
    public static class LicenseClassifier
    {
        public static LicenseClass Classify(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return LicenseClass.Unknown;
            string t = text.ToLowerInvariant();
            if (t.Contains("noncommercial") || t.Contains("non-commercial") || t.Contains("by-nc")) return LicenseClass.NonCommercial;
            if (t.Contains("gnu general public license") || t.Contains("gnu affero") || t.Contains("gnu lesser general public")) return LicenseClass.CopyleftStrong;
            if (t.Contains("unity companion license")) return LicenseClass.UnityCompanion;
            if (t.Contains("cc0") || t.Contains("unencumbered software released into the public domain")) return LicenseClass.PublicDomain;
            if (t.Contains("permission is hereby granted, free of charge") || t.Contains("apache license") || t.Contains("redistribution and use in source and binary forms") || t.Contains("zlib")) return LicenseClass.Permissive;
            return LicenseClass.Unknown;
        }

        public static bool CommercialUseAllowed(LicenseClass c) => c == LicenseClass.PublicDomain || c == LicenseClass.Permissive || c == LicenseClass.UnityCompanion;
        public static bool MayCopyCode(LicenseClass c) => c == LicenseClass.PublicDomain || c == LicenseClass.Permissive;
    }
}
