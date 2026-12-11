// Roadmap phase 7: puts the Blender pipeline props (Assets/_Project/Art/Pipeline/SM_*) where the island's web props stand.
// The rules (which prop, how many pieces, stretch, yaw) are engine-free in Core/World/WorldDressing.cs; this file only loads the
// FBX and instantiates. Colliders stay the web boxes that SliceBuilder.BuildProps makes: every collider the FBX import added
// (LOD0 MeshCollider, UCX_ hulls) is removed from the copies.
using System.Collections.Generic;
using System.Linq;
using SpecialSoldier.Core;
using SpecialSoldier.Core.World;
using UnityEditor;
using UnityEngine;

namespace SpecialSoldier.PipelineEditor
{
    public static class PipelineDressing
    {
        static readonly Dictionary<string, GameObject> Cache = new Dictionary<string, GameObject>();

        /// <summary>The imported FBX model of a pipeline mesh, or null when it is not in the project (not exported or not
        /// imported yet): the caller then keeps the web mesh.</summary>
        public static GameObject Load(string mesh)
        {
            if (Cache.TryGetValue(mesh, out var go) && go) return go;
            go = AssetDatabase.LoadAssetAtPath<GameObject>(WorldDressing.FbxPath(mesh));
            Cache[mesh] = go;
            return go;
        }

        /// <summary>Draws <paramref name="call"/> with pipeline meshes under <paramref name="parent"/>. Returns the number of
        /// pieces placed, or 0 when the call keeps its web mesh (not a dressed geo, or the FBX is missing).</summary>
        public static int Place(PropCall call, Transform parent)
        {
            var pieces = WorldDressing.Dress(call);
            if (pieces.Count == 0 || pieces.Any(p => !Load(p.Mesh))) return 0;
            var group = new GameObject(call.Geo + "_dressed");
            group.transform.SetParent(parent, false);
            foreach (var p in pieces)
            {
                var go = Object.Instantiate(Load(p.Mesh), group.transform);
                go.name = p.Mesh;
                foreach (var c in go.GetComponentsInChildren<Collider>(true)) Object.DestroyImmediate(c);
                var w = IslandTerrain.ToWorld(p.X, p.Y, p.Z);
                go.transform.position = new Vector3((float)w.x, (float)w.y, (float)w.z);
                go.transform.rotation = Quaternion.Euler(0f, (float)p.YawDeg, 0f);
                go.transform.localScale = new Vector3((float)p.ScaleX, (float)p.ScaleY, (float)p.ScaleZ);
                foreach (var t in go.GetComponentsInChildren<Transform>(true))
                    GameObjectUtility.SetStaticEditorFlags(t.gameObject, (StaticEditorFlags)~0 & ~StaticEditorFlags.BatchingStatic);
            }
            return pieces.Count;
        }

        /// <summary>The SM_BasaltRock model root and the name of the mesh the instanced rock field draws
        /// (<see cref="WorldDressing.InstancedRockLod"/>, else LOD0), or (null, null) when the FBX is not imported. The caller
        /// keeps the root so the mesh keeps its import transform.</summary>
        public static (Transform root, string mesh) RockSource()
        {
            var root = Load(WorldDressing.BasaltRock.Name);
            if (!root) return (null, null);
            var names = root.GetComponentsInChildren<MeshFilter>(true).Where(f => f.sharedMesh).Select(f => f.name).ToArray();
            string want = WorldDressing.BasaltRock.Name + WorldDressing.LodSuffix(WorldDressing.InstancedRockLod);
            string mesh = names.Contains(want) ? want : names.FirstOrDefault(n => n.EndsWith(WorldDressing.LodSuffix(0)));
            return mesh == null ? (null, null) : (root.transform, mesh);
        }
    }
}
