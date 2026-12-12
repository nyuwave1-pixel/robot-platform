using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using SpecialSoldier.Core.Pipeline;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor.Bitpark
{
    /// <summary>Paths and file I/O for the BIT PARK 3D library (repo-level <c>assets3d/</c> + <c>tools/asset-library/</c>).
    /// The registry is owned by the node CLI; Unity only reads the catalog and copies approved files in.</summary>
    public static class BitparkLibrary
    {
        public static string ProjectDir => Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
        public static string RepoRoot => Path.GetFullPath(Path.Combine(ProjectDir, "..", ".."));
        public static string DataDir => Path.Combine(RepoRoot, "assets3d");
        public static string CatalogPath => Path.Combine(DataDir, "catalog-all.json");
        public static string ProfilesPath => Path.Combine(RepoRoot, "tools", "asset-library", "profiles.json");
        public static string CliPath => Path.Combine(RepoRoot, "tools", "asset-library", "cli.mjs");

        public static AssetLibrary LoadCatalog(out string error)
        {
            error = null;
            try { return AssetLibrary.Parse(File.ReadAllText(CatalogPath)); }
            catch (Exception e) { error = $"{CatalogPath}: {e.Message}\nRun: node tools/asset-library/cli.mjs catalog --all"; return null; }
        }

        public static AssetProfiles LoadProfiles()
        {
            try { return AssetProfiles.Parse(File.ReadAllText(ProfilesPath)); }
            catch (Exception e) { UnityEngine.Debug.LogError($"[BITPARK] {ProfilesPath}: {e.Message}"); return null; }
        }

        /// <summary>Copies an approved asset's processed files into Assets/BITPARK/3D/&lt;Folder&gt;/&lt;ID&gt;/ and writes a
        /// <c>&lt;ID&gt;.bitpark.json</c> sidecar (id, licence, credit, games, hashes) so every imported file stays traceable.</summary>
        public static bool Import(LibraryAsset a, out string message)
        {
            var blockers = AssetLibrary.ImportBlockers(a);
            if (blockers.Count > 0) { message = $"{a.Id} can not be imported:\n- " + string.Join("\n- ", blockers); return false; }
            var copied = new List<string>();
            foreach (var f in a.ImportFiles)
            {
                var src = Path.GetFullPath(Path.Combine(DataDir, f.Path));
                if (!File.Exists(src)) { message = $"{a.Id}: missing {src}"; return false; }
                var dst = AssetLibrary.UnityPath(a, f);
                Directory.CreateDirectory(Path.Combine(ProjectDir, Path.GetDirectoryName(dst)));
                File.Copy(src, Path.Combine(ProjectDir, dst), true);
                // textures the FBX exporter copied next to it (<name>.fbm/) travel with it
                var fbm = Path.ChangeExtension(src, ".fbm");
                if (Directory.Exists(fbm))
                    foreach (var t in Directory.GetFiles(fbm))
                        File.Copy(t, Path.Combine(ProjectDir, Path.GetDirectoryName(dst), Path.GetFileName(t)), true);
                copied.Add(dst);
            }
            var side = $"{AssetLibrary.UnityFolder(a.Category)}/{a.Id}/{a.Id}.bitpark.json";
            File.WriteAllText(Path.Combine(ProjectDir, side), SidecarJson(a));
            AssetDatabase.Refresh();
            message = $"{a.Id} {a.Name} imported: {string.Join(", ", copied)}";
            return true;
        }

        static string SidecarJson(LibraryAsset a)
        {
            var o = new SpecialSoldier.Core.Net.JsonObject
            {
                ["id"] = a.Id, ["name"] = a.Name, ["category"] = a.Category, ["profile"] = a.Profile, ["version"] = (double)a.Version,
                ["license"] = a.License, ["credit"] = a.CreditText, ["author"] = a.Author, ["sourceUrl"] = a.SourceUrl,
                ["games"] = a.Games.Cast<object>().ToList(),
                ["files"] = a.ImportFiles.Select(f => (object)new SpecialSoldier.Core.Net.JsonObject { ["path"] = f.Path, ["sha256"] = f.Sha256 }).ToList(),
            };
            return SpecialSoldier.Core.Net.MiniJson.Serialize(o);
        }

        /// <summary>Imported BITPARK sidecars in the project: (asset folder, id, games).</summary>
        public static IEnumerable<(string folder, string id, List<string> games)> ImportedAssets()
        {
            var root = Path.Combine(ProjectDir, AssetLibrary.UnityRoot);
            if (!Directory.Exists(root)) yield break;
            foreach (var side in Directory.GetFiles(root, "*.bitpark.json", SearchOption.AllDirectories))
            {
                if (!(SpecialSoldier.Core.Net.MiniJson.Parse(File.ReadAllText(side)) is SpecialSoldier.Core.Net.JsonObject j)) continue;
                var games = (j.Arr("games") ?? new List<object>()).OfType<string>().ToList();
                var folder = Path.GetDirectoryName(side).Replace('\\', '/');
                folder = folder.Substring(folder.IndexOf("Assets/", StringComparison.Ordinal));
                yield return (folder, j.Str("id", ""), games);
            }
        }

        /// <summary>Runs the library CLI (node must be on PATH). Returns exit code; output goes to the console.</summary>
        public static int RunCli(params string[] args)
        {
            var psi = new ProcessStartInfo("node") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true, WorkingDirectory = RepoRoot };
            psi.ArgumentList.Add(CliPath);
            foreach (var a in args) psi.ArgumentList.Add(a);
            try
            {
                using var p = Process.Start(psi);
                var output = p.StandardOutput.ReadToEnd();
                var err = p.StandardError.ReadToEnd();
                p.WaitForExit();
                if (output.Length > 0) UnityEngine.Debug.Log("[BITPARK] " + output);
                if (err.Length > 0) UnityEngine.Debug.LogWarning("[BITPARK] " + err);
                return p.ExitCode;
            }
            catch (Exception e)
            {
                UnityEngine.Debug.LogError($"[BITPARK] could not run node ({e.Message}). Install Node 20+ and put it on PATH.");
                return -1;
            }
        }
    }
}
