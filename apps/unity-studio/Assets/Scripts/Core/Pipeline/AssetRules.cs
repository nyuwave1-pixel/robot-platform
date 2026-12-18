using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

namespace SpecialSoldier.Core.Pipeline
{
    public enum CollisionKind { None, Convex, Mesh }

    public sealed class CategoryBudget
    {
        public string Category = "", Prefix = "";
        public int MaxTrisLod0, MaxTexture, Lods;
        public CollisionKind Collision;
    }

    public enum Severity { Info, Warning, Error }

    public readonly struct RuleIssue
    {
        public readonly string Asset, Message;
        public readonly Severity Severity;
        public RuleIssue(string asset, Severity severity, string message) { Asset = asset; Severity = severity; Message = message; }
        public override string ToString() => $"[{Severity}] {Asset}: {Message}";
    }

    /// <summary>
    /// Asset budgets and naming rules. The same numbers live in <c>BlenderPipeline~/budgets.json</c>
    /// (PipelineRulesTests fails if the two drift apart).
    /// </summary>
    public static class AssetRules
    {
        public static readonly float[] LodRatios = { 1f, 0.5f, 0.25f, 0.1f };
        public const int LodMinTris = 64;
        public static readonly float[] LodScreenHeights = { 0.5f, 0.22f, 0.08f, 0.02f };

        public static readonly IReadOnlyDictionary<string, CategoryBudget> Budgets = new Dictionary<string, CategoryBudget>
        {
            ["prop"] = new CategoryBudget { Category = "prop", Prefix = "SM_", MaxTrisLod0 = 5000, MaxTexture = 1024, Lods = 3, Collision = CollisionKind.Convex },
            ["hero"] = new CategoryBudget { Category = "hero", Prefix = "SM_", MaxTrisLod0 = 30000, MaxTexture = 2048, Lods = 4, Collision = CollisionKind.Convex },
            ["environment"] = new CategoryBudget { Category = "environment", Prefix = "SM_", MaxTrisLod0 = 15000, MaxTexture = 2048, Lods = 4, Collision = CollisionKind.Mesh },
            ["character"] = new CategoryBudget { Category = "character", Prefix = "SK_", MaxTrisLod0 = 40000, MaxTexture = 2048, Lods = 2, Collision = CollisionKind.None },
            ["weapon"] = new CategoryBudget { Category = "weapon", Prefix = "SM_", MaxTrisLod0 = 12000, MaxTexture = 2048, Lods = 3, Collision = CollisionKind.None },
            ["vfx"] = new CategoryBudget { Category = "vfx", Prefix = "FX_", MaxTrisLod0 = 800, MaxTexture = 512, Lods = 1, Collision = CollisionKind.None },
        };

        static readonly Regex NameRule = new Regex("^(SM|SK|FX)_[A-Z][A-Za-z0-9]*$");

        public static bool IsValidName(string name, string category)
        {
            if (string.IsNullOrEmpty(name) || !NameRule.IsMatch(name)) return false;
            return !Budgets.TryGetValue(category ?? "", out var b) || name.StartsWith(b.Prefix, StringComparison.Ordinal);
        }

        public static CollisionKind ParseCollision(string s) => s switch
        {
            "convex" => CollisionKind.Convex,
            "mesh" => CollisionKind.Mesh,
            _ => CollisionKind.None,
        };

        /// <summary>Unity LODGroup transition heights for <paramref name="lodCount"/> levels (strictly decreasing, last &gt; 0).</summary>
        public static float[] ScreenHeightsFor(int lodCount)
        {
            lodCount = Math.Max(1, Math.Min(lodCount, LodScreenHeights.Length));
            var r = new float[lodCount];
            Array.Copy(LodScreenHeights, r, lodCount);
            return r;
        }

        /// <summary>Everything wrong with one manifest entry. Errors block import in the Control Center; warnings are shown.</summary>
        public static List<RuleIssue> Check(ManifestAsset a)
        {
            var list = new List<RuleIssue>();
            void Add(Severity s, string m) => list.Add(new RuleIssue(a.Name, s, m));
            if (!Budgets.TryGetValue(a.Category, out var b)) { Add(Severity.Error, $"unknown category '{a.Category}'"); return list; }
            if (!IsValidName(a.Name, a.Category)) Add(Severity.Error, $"name must be {b.Prefix}PascalCase");
            if (a.LodTris.Length == 0) Add(Severity.Error, "no LOD0 mesh");
            else
            {
                if (a.Lod0Tris > b.MaxTrisLod0) Add(Severity.Error, $"LOD0 {a.Lod0Tris} tris over the {a.Category} budget {b.MaxTrisLod0}");
                if (a.LodTris.Length > b.Lods) Add(Severity.Warning, $"{a.LodTris.Length} LODs, budget allows {b.Lods}");
                for (int i = 1; i < a.LodTris.Length; i++)
                    if (a.LodTris[i] >= a.LodTris[i - 1]) Add(Severity.Error, $"LOD{i} ({a.LodTris[i]}) is not lighter than LOD{i - 1} ({a.LodTris[i - 1]})");
            }
            if (a.LodScreenHeights.Length != a.LodTris.Length) Add(Severity.Error, "LOD screen heights do not match the LOD count");
            for (int i = 1; i < a.LodScreenHeights.Length; i++)
                if (a.LodScreenHeights[i] >= a.LodScreenHeights[i - 1]) Add(Severity.Error, "LOD screen heights must decrease");
            var col = ParseCollision(a.Collision);
            if (b.Collision != CollisionKind.None && col == CollisionKind.None) Add(Severity.Warning, $"{a.Category} should have {b.Collision} collision");
            if (a.Pivot != "bottom-center") Add(Severity.Warning, "pivot is not bottom-center");
            if (!a.LightmapUV && a.Category == "environment") Add(Severity.Warning, "no lightmap UV (UV1) for baked lighting");
            if (a.Size.Length == 3 && (a.Size[1] <= 0 || a.Size[1] > 100)) Add(Severity.Error, $"height {a.Size[1]} m is not plausible (scale error?)");
            if (string.IsNullOrEmpty(a.FbxSha256) || a.FbxSha256.Length != 64) Add(Severity.Error, "missing FBX sha256");
            if (a.Category == "character" || a.IsCharacter) CharacterRules.Check(a, list);
            foreach (var w in a.Warnings) Add(Severity.Info, w);
            return list;
        }
    }
}
