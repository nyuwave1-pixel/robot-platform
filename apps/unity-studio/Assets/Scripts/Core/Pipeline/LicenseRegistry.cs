using System;
using System.Collections.Generic;
using SpecialSoldier.Core.Net;

namespace SpecialSoldier.Core.Pipeline
{
    /// <summary>How a source may be used. Decided by a person after reading the licence; checked against the policy here.</summary>
    public enum SourceDecision { Approved, Conditional, ReferenceOnly, ToolOnly, Rejected }

    public enum LicenseClass { Ship, UnityOnly, ToolOnly, Never, Unknown }

    public sealed class SourceEntry
    {
        public string Id = "", Repo = "", Url = "", Kind = "", License = "", Commit = "", Checked = "", Use = "", Notes = "";
        public SourceDecision Decision;
    }

    /// <summary>Reads <c>ASSET_SOURCE_REGISTRY.json</c> and answers "may this go into a shipped build?".</summary>
    public sealed class LicenseRegistry
    {
        public const string Schema = "ss-asset-sources/1";
        readonly Dictionary<string, LicenseClass> policy = new Dictionary<string, LicenseClass>(StringComparer.OrdinalIgnoreCase);
        public readonly List<SourceEntry> Sources = new List<SourceEntry>();

        public static LicenseRegistry Parse(string json)
        {
            if (!(MiniJson.Parse(json) is JsonObject root)) throw new FormatException("registry is not an object");
            if (root.Str("schema") != Schema) throw new FormatException($"unknown registry schema '{root.Str("schema")}'");
            var r = new LicenseRegistry();
            var p = root.Obj("policy") ?? throw new FormatException("registry has no policy");
            r.AddPolicy(p.Arr("ship"), LicenseClass.Ship);
            r.AddPolicy(p.Arr("unityOnly"), LicenseClass.UnityOnly);
            r.AddPolicy(p.Arr("toolOnly"), LicenseClass.ToolOnly);
            r.AddPolicy(p.Arr("never"), LicenseClass.Never);
            var ids = new HashSet<string>();
            foreach (var o in root.Arr("sources") ?? new List<object>())
            {
                if (!(o is JsonObject s)) continue;
                var e = new SourceEntry
                {
                    Id = s.Str("id", ""), Repo = s.Str("repo", ""), Url = s.Str("url", ""), Kind = s.Str("kind", ""),
                    License = s.Str("license", ""), Commit = s.Str("commit", ""), Checked = s.Str("checked", ""),
                    Use = s.Str("use", ""), Notes = s.Str("notes", ""), Decision = ParseDecision(s.Str("decision", "")),
                };
                if (e.Id.Length == 0 || !ids.Add(e.Id)) throw new FormatException($"missing or duplicate source id '{e.Id}'");
                r.Sources.Add(e);
            }
            return r;
        }

        void AddPolicy(List<object> list, LicenseClass c)
        {
            if (list == null) return;
            foreach (var x in list) if (x is string s) policy[s] = c;
        }

        public static SourceDecision ParseDecision(string s) => s switch
        {
            "approved" => SourceDecision.Approved,
            "conditional" => SourceDecision.Conditional,
            "reference-only" => SourceDecision.ReferenceOnly,
            "tool-only" => SourceDecision.ToolOnly,
            "rejected" => SourceDecision.Rejected,
            _ => throw new FormatException($"unknown decision '{s}'"),
        };

        public LicenseClass Classify(string spdx) => spdx != null && policy.TryGetValue(spdx, out var c) ? c : LicenseClass.Unknown;

        public SourceEntry Find(string id) => Sources.Find(s => s.Id == id);

        /// <summary>True only for an approved (or conditional, Unity-only) source whose licence the policy lets us ship.</summary>
        public bool CanShip(string id, bool unityBuild = true)
        {
            var s = Find(id);
            if (s == null) return false;
            var c = Classify(s.License);
            if (s.Decision == SourceDecision.Approved) return c == LicenseClass.Ship;
            if (s.Decision == SourceDecision.Conditional) return c == LicenseClass.Ship || (unityBuild && c == LicenseClass.UnityOnly);
            return false;
        }

        /// <summary>Decisions that contradict the licence policy (e.g. a GPL tool marked approved, an unknown licence anywhere).</summary>
        public List<string> PolicyViolations()
        {
            var bad = new List<string>();
            foreach (var s in Sources)
            {
                var c = Classify(s.License);
                if (c == LicenseClass.Unknown) bad.Add($"{s.Id}: licence '{s.License}' is not in the policy");
                else if (c == LicenseClass.Never && s.Decision != SourceDecision.Rejected) bad.Add($"{s.Id}: {s.License} may never be used");
                else if (c == LicenseClass.ToolOnly && (s.Decision == SourceDecision.Approved || s.Decision == SourceDecision.Conditional))
                    bad.Add($"{s.Id}: {s.License} code must not ship (tool-only or reference-only)");
                else if (c == LicenseClass.UnityOnly && s.Decision == SourceDecision.Approved)
                    bad.Add($"{s.Id}: Unity Companion License is conditional (Unity builds only), not approved");
                if (s.Commit.Length != 40) bad.Add($"{s.Id}: record the exact commit that was read");
            }
            return bad;
        }
    }
}
