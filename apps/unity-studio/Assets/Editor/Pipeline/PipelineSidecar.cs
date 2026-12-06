using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace SpecialSoldier.EditorTools.Pipeline
{
    /// <summary>The &lt;Name&gt;.pipeline.json sidecar that BlenderPipeline~/scripts/pipeline.py writes next to every FBX.</summary>
    [Serializable]
    public class PipelineSidecar
    {
        [Serializable] public class ClipEvent { public int frame; public string function; }
        [Serializable] public class Clip { public string name; public int first; public int last; public bool loop; public ClipEvent[] events = new ClipEvent[0]; }
        [Serializable] public class Rig { public int bones; public string root; }
        [Serializable] public class Textures { public string BaseColor; public string Normal; public string MetallicGloss; }

        public string name, category, fbx, preview, sha256, collider, animationType, material, source, blender;
        public int pipelineVersion;
        public int[] lodTriangles = new int[0];
        public Rig rig;
        public Clip[] clips = new Clip[0];
        public Textures textures;
        public string[] sockets = new string[0];

        public bool IsCharacter => animationType == "Generic" || animationType == "Humanoid";

        /// <summary>Reads the sidecar beside an asset path ("Assets/Art/Props/SM_Crate/SM_Crate.fbx"); null when there is none.</summary>
        public static PipelineSidecar ForAsset(string assetPath)
        {
            var dir = Path.GetDirectoryName(assetPath);
            var name = Path.GetFileNameWithoutExtension(assetPath);
            var p = Path.Combine(dir ?? "", name + ".pipeline.json");
            if (!File.Exists(p)) return null;
            try { return JsonUtility.FromJson<PipelineSidecar>(File.ReadAllText(p)); }
            catch (Exception e) { Debug.LogWarning($"[Pipeline] bad sidecar {p}: {e.Message}"); return null; }
        }

        /// <summary>Is this asset path one the Blender pipeline owns (under Assets/Art/ with a sidecar)?</summary>
        public static bool IsPipelineAsset(string assetPath) =>
            assetPath.StartsWith("Assets/Art/", StringComparison.Ordinal) && ForAsset(assetPath) != null;
    }

    /// <summary>Assets/Art/pipeline-manifest.json written by sync_unity.py.</summary>
    [Serializable]
    public class UnityManifest
    {
        [Serializable]
        public class Asset
        {
            public string name, category, sha256, fbx, unityFolder;
            public int[] lodTriangles = new int[0];
            public int bones;
            public string[] clips = new string[0];
            public string[] textures = new string[0];
            public bool hasCollider;
        }
        public int pipelineVersion;
        public string blender, syncedAt;
        public List<Asset> assets = new List<Asset>();

        public const string Path = "Assets/Art/pipeline-manifest.json";
        public static UnityManifest Load()
        {
            if (!File.Exists(Path)) return new UnityManifest();
            try { return JsonUtility.FromJson<UnityManifest>(File.ReadAllText(Path)) ?? new UnityManifest(); }
            catch { return new UnityManifest(); }
        }
    }
}
