using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using SpecialSoldier.Core.Net;
using SpecialSoldier.Core.Pipeline;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor
{
    /// <summary>Paths and machine-local import state for the Blender → Unity pipeline.</summary>
    public static class PipelineData
    {
        public const string ArtRoot = "Assets/_Project/Art/Pipeline";
        public const string ManifestAsset = ArtRoot + "/pipeline-manifest.json";

        public static string ProjectDir => Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
        public static string ManifestPath => Path.Combine(ProjectDir, ManifestAsset);
        public static string BlenderDir => Path.Combine(ProjectDir, "BlenderPipeline~");
        public static string RegistryPath => Path.Combine(ProjectDir, "ASSET_SOURCE_REGISTRY.json");
        /// <summary>Per machine, like Unity's own import cache: which FBX hash got our import settings last.</summary>
        static string StatePath => Path.Combine(ProjectDir, "Library", "SpecialSoldier", "pipeline-imported.json");

        public static bool IsPipelineModel(string assetPath) =>
            assetPath.StartsWith(ArtRoot + "/", StringComparison.Ordinal) && assetPath.EndsWith(".fbx", StringComparison.OrdinalIgnoreCase);

        public static AssetManifest LoadManifest(out string error)
        {
            error = null;
            try { return AssetManifest.Parse(File.ReadAllText(ManifestPath)); }
            catch (Exception e) { error = e.Message; return null; }
        }

        public static LicenseRegistry LoadRegistry(out string error)
        {
            error = null;
            try { return LicenseRegistry.Parse(File.ReadAllText(RegistryPath)); }
            catch (Exception e) { error = e.Message; return null; }
        }

        public static string Sha256(string path)
        {
            if (!File.Exists(path)) return null;
            using var s = File.OpenRead(path);
            using var h = SHA256.Create();
            return BitConverter.ToString(h.ComputeHash(s)).Replace("-", "").ToLowerInvariant();
        }

        public static string FileHash(ManifestAsset a) => Sha256(Path.Combine(ProjectDir, ArtRoot, a.Fbx));

        public static Dictionary<string, string> LoadImported()
        {
            var d = new Dictionary<string, string>();
            try
            {
                if (File.Exists(StatePath) && MiniJson.Parse(File.ReadAllText(StatePath)) is JsonObject o)
                    foreach (var k in o.Keys) d[k] = o.Str(k, "");
            }
            catch (FormatException) { }   // broken state file: everything counts as new, which is safe
            return d;
        }

        public static void MarkImported(string name, string hash)
        {
            var d = LoadImported();
            d[name] = hash;
            var o = new JsonObject();
            foreach (var kv in d) o.Set(kv.Key, kv.Value);
            Directory.CreateDirectory(Path.GetDirectoryName(StatePath));
            File.WriteAllText(StatePath, MiniJson.Serialize(o));
        }

        public static void ForgetImported(string name)
        {
            var d = LoadImported();
            if (!d.Remove(name)) return;
            var o = new JsonObject();
            foreach (var kv in d) o.Set(kv.Key, kv.Value);
            File.WriteAllText(StatePath, MiniJson.Serialize(o));
        }

        /// <summary>Blender to run the pipeline: BLENDER_EXE (set by tools/dev-env/setup.ps1), else BLENDER, else null.</summary>
        public static string BlenderExe()
        {
            foreach (var v in new[] { "BLENDER_EXE", "BLENDER" })
            {
                var p = Environment.GetEnvironmentVariable(v);
                if (!string.IsNullOrEmpty(p) && File.Exists(p)) return p;
            }
            return null;
        }
    }
}
