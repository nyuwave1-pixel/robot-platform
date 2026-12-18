using System;
using System.Collections.Generic;
using System.Linq;
using SpecialSoldier.Core.Net;

namespace SpecialSoldier.Core.Pipeline
{
    /// <summary>One asset of the BIT PARK 3D library catalog (<c>asset-library/catalog.json</c>, written by
    /// <c>tools/asset3d/cli.mjs catalog</c>). Read-only in Unity: the library CLI owns the registry.</summary>
    public sealed class LibraryAsset
    {
        public string Id = "", Name = "", Category = "", Profile = "", Stage = "", Approval = "";
        public string License = "", CreditText = "", Author = "", SourceUrl = "", Rig = "none";
        public bool NeedsCredit;
        public int Tris = -1, TextureMax, Version = 1;
        public float[] Size = new float[0];
        public List<int> Lods = new List<int>();
        public List<string> Games = new List<string>(), Platforms = new List<string>(), Tags = new List<string>(),
            Clips = new List<string>(), Previews = new List<string>(), Blockers = new List<string>();
        public List<LibraryFile> Files = new List<LibraryFile>();

        public bool Approved => Approval == "approved" && Blockers.Count == 0;

        /// <summary>Files Unity imports: the processed FBX/GLB, or the file itself for assets registered in place.</summary>
        public IEnumerable<LibraryFile> ImportFiles =>
            Files.Where(f => f.Role == "processed" || f.Role == "in-place" || f.Role == "processed-glb");
    }

    public sealed class LibraryFile
    {
        public string Role = "", Path = "", Format = "", Sha256 = "";
        public long Bytes;
    }

    /// <summary>The catalog plus the rules the Unity side applies: only approved assets with no blockers are imported or
    /// bundled; each category has one folder under <c>Assets/BITPARK/3D</c>; bundles are named per game.</summary>
    public sealed class AssetLibrary
    {
        public const string Schema = "bitpark-3d-catalog/1";
        public const string UnityRoot = "Assets/BITPARK/3D";
        public readonly List<LibraryAsset> Assets = new List<LibraryAsset>();

        static readonly Dictionary<string, string> Folders = new Dictionary<string, string>
        {
            ["CHR"] = "Characters", ["MON"] = "Monsters", ["NPC"] = "NPC", ["WPN"] = "Weapons", ["ARM"] = "Armor",
            ["PET"] = "Pets", ["VEH"] = "Vehicles", ["BLD"] = "Buildings", ["ENV"] = "Environment", ["PRP"] = "Props",
            ["ITM"] = "Items", ["FX"] = "Effects", ["ANM"] = "Animations", ["UI"] = "UI", ["MNT"] = "Mounts", ["MAT"] = "Materials",
        };

        public static AssetLibrary Parse(string json)
        {
            if (!(MiniJson.Parse(json) is JsonObject root)) throw new FormatException("catalog is not an object");
            if (root.Str("schema") != Schema) throw new FormatException($"unknown catalog schema '{root.Str("schema")}'");
            var lib = new AssetLibrary();
            foreach (var o in root.Arr("assets") ?? new List<object>())
            {
                if (!(o is JsonObject j)) continue;
                var lic = j.Obj("license") ?? new JsonObject();
                var st = j.Obj("stats") ?? new JsonObject();
                var a = new LibraryAsset
                {
                    Id = j.Str("id", ""), Name = j.Str("name", ""), Category = j.Str("category", ""), Profile = j.Str("profile", "") ?? "",
                    Stage = j.Str("stage", ""), Approval = j.Str("approval", ""), Author = j.Str("author", ""), SourceUrl = j.Str("sourceUrl", ""),
                    License = lic.Str("spdx", ""), NeedsCredit = lic.Bool("attribution"), CreditText = lic.Str("text", ""),
                    Tris = st.Has("tris") ? st.Int("tris") : -1, TextureMax = st.Int("textureMax"), Rig = st.Str("rig", "none"),
                    Version = j.Int("version", 1),
                };
                a.Games = Strings(j.Arr("games")); a.Platforms = Strings(j.Arr("platforms")); a.Tags = Strings(j.Arr("tags"));
                a.Clips = Strings(st.Arr("clips")); a.Previews = Strings(j.Arr("previews")); a.Blockers = Strings(j.Arr("blockers"));
                a.Lods = (st.Arr("lods") ?? new List<object>()).OfType<double>().Select(d => (int)d).ToList();
                a.Size = (st.Arr("size") ?? new List<object>()).OfType<double>().Select(d => (float)d).ToArray();
                foreach (var f in (j.Arr("files") ?? new List<object>()).OfType<JsonObject>())
                    a.Files.Add(new LibraryFile { Role = f.Str("role", ""), Path = f.Str("path", ""), Format = f.Str("format", ""), Sha256 = f.Str("sha256", ""), Bytes = (long)f.Num("bytes") });
                if (a.Id.Length == 0) throw new FormatException("catalog asset without id");
                lib.Assets.Add(a);
            }
            return lib;
        }

        static List<string> Strings(List<object> arr) => (arr ?? new List<object>()).OfType<string>().ToList();

        public LibraryAsset Find(string id) => Assets.FirstOrDefault(a => a.Id == id);

        /// <summary>All filters optional (null/empty = any). text matches id, name, tags and author.</summary>
        public List<LibraryAsset> Search(string text = null, string category = null, string game = null, string platform = null, bool approvedOnly = false)
        {
            var t = (text ?? "").Trim().ToLowerInvariant();
            return Assets.Where(a =>
                (t.Length == 0 || $"{a.Id} {a.Name} {string.Join(" ", a.Tags)} {a.Author}".ToLowerInvariant().Contains(t)) &&
                (string.IsNullOrEmpty(category) || a.Category == category) &&
                (string.IsNullOrEmpty(game) || a.Games.Contains(game)) &&
                (string.IsNullOrEmpty(platform) || a.Platforms.Contains(platform)) &&
                (!approvedOnly || a.Approved)).ToList();
        }

        /// <summary>Why the asset may not enter a Unity project yet; empty = it may.</summary>
        public static List<string> ImportBlockers(LibraryAsset a)
        {
            var r = new List<string>();
            if (a.Approval != "approved") r.Add($"not approved (approval '{a.Approval}', stage '{a.Stage}')");
            r.AddRange(a.Blockers);
            if (!a.ImportFiles.Any()) r.Add("no processed file");
            if (a.NeedsCredit && string.IsNullOrWhiteSpace(a.CreditText)) r.Add("credit text missing");
            return r;
        }

        public static string UnityFolder(string category) =>
            Folders.TryGetValue(category ?? "", out var f) ? $"{UnityRoot}/{f}" : throw new ArgumentException($"unknown category '{category}'");

        /// <summary>Asset path the file lands on: Assets/BITPARK/3D/&lt;Folder&gt;/&lt;ID&gt;/&lt;file name&gt;.</summary>
        public static string UnityPath(LibraryAsset a, LibraryFile f)
        {
            var name = f.Path.Replace('\\', '/');
            name = name.Substring(name.LastIndexOf('/') + 1);
            return $"{UnityFolder(a.Category)}/{a.Id}/{name}";
        }

        /// <summary>AssetBundle name: one bundle per game and category, e.g. <c>bitpark/survival-world/props</c>.</summary>
        public static string BundleName(string game, string category)
        {
            if (string.IsNullOrWhiteSpace(game)) throw new ArgumentException("game required");
            var folder = UnityFolder(category);
            return $"bitpark/{game.Trim().ToLowerInvariant()}/{folder.Substring(folder.LastIndexOf('/') + 1).ToLowerInvariant()}";
        }
    }

    /// <summary><c>tools/asset3d/profiles.json</c>: per-profile triangle/texture budgets, required clips (with aliases),
    /// heights and per-platform LOD screen heights. The same file the library CLI checks against.</summary>
    public sealed class AssetProfiles
    {
        public const string Schema = "bitpark-3d-profiles/1";
        readonly JsonObject profiles, aliases, platforms;

        AssetProfiles(JsonObject p, JsonObject a, JsonObject pl) { profiles = p; aliases = a; platforms = pl; }

        public static AssetProfiles Parse(string json)
        {
            if (!(MiniJson.Parse(json) is JsonObject root)) throw new FormatException("profiles is not an object");
            if (root.Str("schema") != Schema) throw new FormatException($"unknown profiles schema '{root.Str("schema")}'");
            return new AssetProfiles(root.Obj("characterProfiles") ?? new JsonObject(), root.Obj("clipAliases") ?? new JsonObject(), root.Obj("platforms") ?? new JsonObject());
        }

        public IEnumerable<string> Profiles => profiles.Select(kv => kv.Key);
        public IEnumerable<string> Platforms => platforms.Select(kv => kv.Key);

        JsonObject P(string id) => profiles.Obj(id ?? "") ?? throw new ArgumentException($"unknown profile '{id}'");

        public int Triangles(string profile, string platform) => P(profile).Obj("triangles")?.Int(platform) ?? 0;
        public int Texture(string profile, string platform) => P(profile).Obj("texture")?.Int(platform) ?? 0;
        public string Rig(string profile) => P(profile).Str("rig", "none");
        public List<string> RequiredClips(string profile) => (P(profile).Arr("requiredClips") ?? new List<object>()).OfType<string>().ToList();

        public float[] LodScreenHeights(string platform) =>
            (platforms.Obj(platform)?.Arr("lodScreenHeights") ?? new List<object>()).OfType<double>().Select(d => (float)d).ToArray();

        /// <summary>Required clips not found among <paramref name="clipNames"/> (alias substring match, case-insensitive).</summary>
        public List<string> MissingClips(string profile, IEnumerable<string> clipNames)
        {
            var names = clipNames.Select(n => (n ?? "").ToLowerInvariant()).ToList();
            var missing = new List<string>();
            foreach (var clip in RequiredClips(profile))
            {
                var syns = (aliases.Arr(clip) ?? new List<object> { clip.ToLowerInvariant() }).OfType<string>();
                if (!syns.Any(s => names.Any(n => n.Contains(s)))) missing.Add(clip);
            }
            return missing;
        }

        /// <summary>One line per platform: "pc OK 6576/10000 tris" or "mobile OVER 6576/3000 tris".</summary>
        public List<string> BudgetReport(string profile, int tris, int textureMax)
        {
            var lines = new List<string>();
            foreach (var pl in Platforms)
            {
                int bt = Triangles(profile, pl), bx = Texture(profile, pl);
                bool ok = tris <= bt && textureMax <= bx;
                lines.Add($"{pl} {(ok ? "OK" : "OVER")} {tris}/{bt} tris, texture {textureMax}/{bx}");
            }
            return lines;
        }
    }
}
