using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.World
{
    /// <summary>A Blender pipeline mesh and its size in Unity axes (x, y up, z; metres), as in <c>pipeline-manifest.json</c>.
    /// Every pipeline prop has its pivot at the bottom centre.</summary>
    public readonly struct DressMesh
    {
        public readonly string Name;
        public readonly double Sx, Sy, Sz;
        public DressMesh(string name, double sx, double sy, double sz) { Name = name; Sx = sx; Sy = sy; Sz = sz; }
    }

    /// <summary>One pipeline mesh to place: island position of its bottom centre (x, z island axes, y = bottom), Unity world yaw
    /// in degrees, and the scale on the mesh's own axes.</summary>
    public readonly struct DressPiece
    {
        public readonly string Mesh;
        public readonly double X, Y, Z, YawDeg, ScaleX, ScaleY, ScaleZ;
        public DressPiece(string mesh, double x, double y, double z, double yawDeg, double sx, double sy, double sz)
        { Mesh = mesh; X = x; Y = y; Z = z; YawDeg = yawDeg; ScaleX = sx; ScaleY = sy; ScaleZ = sz; }
        public override string ToString() => $"{Mesh} ({X:0.##}, {Y:0.##}, {Z:0.##}) yaw {YawDeg:0} [{ScaleX:0.##} {ScaleY:0.##} {ScaleZ:0.##}]";
    }

    /// <summary>
    /// Roadmap phase 7: dresses the island with the Blender pipeline props. It only changes what is drawn. Every prop keeps the
    /// web game's box collider, position and size (<see cref="IslandProps"/>), so cover, line of sight and the multiplayer
    /// colliders (<c>apps/special-soldier/src/net/colliders.json</c>) stay the same as the web game.
    /// <list type="bullet">
    /// <item>P_sandbags → SM_SandbagWall, tiled: whole wall segments along the box, stacked rows, two bags deep.</item>
    /// <item>P_crate → SM_SupplyCrate, P_barrel → SM_SteelDrum, P_barrier → SM_JerseyBarrier: one mesh fitted to the box.</item>
    /// <item>The vegetation layout's rocks → SM_BasaltRock at the same place, yaw, tilt and footprint.</item>
    /// </list>
    /// Yaw follows <c>SliceBuilder.BuildProps</c> for boxes: Rot90 → −90°, else −RotY (the island's z is mirrored).
    /// </summary>
    public static class WorldDressing
    {
        public const string PipelineDir = "Assets/_Project/Art/Pipeline";
        public static string FbxPath(string mesh) => $"{PipelineDir}/{mesh}/{mesh}.fbx";

        // sizes from pipeline-manifest.json (WorldDressingTests checks them against the committed manifest)
        public static readonly DressMesh SandbagWall = new DressMesh("SM_SandbagWall", 2.2176, 0.48, 0.34);
        public static readonly DressMesh SupplyCrate = new DressMesh("SM_SupplyCrate", 0.912, 0.916, 0.94);
        public static readonly DressMesh SteelDrum = new DressMesh("SM_SteelDrum", 0.604, 0.88, 0.604);
        public static readonly DressMesh JerseyBarrier = new DressMesh("SM_JerseyBarrier", 3.0, 0.81, 0.6);
        public static readonly DressMesh BasaltRock = new DressMesh("SM_BasaltRock", 2.3244, 1.1, 1.8262);

        public static readonly DressMesh[] All = { SandbagWall, SupplyCrate, SteelDrum, JerseyBarrier, BasaltRock };

        /// <summary>Tiled pieces (wall segments): largest stretch or squash on any axis before the bags look wrong. The tightest
        /// on the island is the outpost's 3.2 m wall (two segments at ×0.72).</summary>
        public const double MinStretch = 0.7, MaxStretch = 1.4;

        /// <summary>Fitted props (one mesh per box): growing evenly is fine (the web's 1.4 m crate), but the largest axis scale
        /// over the smallest stays under this, so a drum or barrier keeps its shape.</summary>
        public const double MaxAspect = 1.4;

        public static bool IsTiled(string geo) => Rules.TryGetValue(geo ?? "", out var r) && r.tile;

        public static double Aspect(in DressPiece p) =>
            Math.Max(p.ScaleX, Math.Max(p.ScaleY, p.ScaleZ)) / Math.Min(p.ScaleX, Math.Min(p.ScaleY, p.ScaleZ));

        static readonly Dictionary<string, (DressMesh mesh, bool tile)> Rules = new Dictionary<string, (DressMesh, bool)>
        {
            ["P_sandbags"] = (SandbagWall, true),
            ["P_crate"] = (SupplyCrate, false),
            ["P_barrel"] = (SteelDrum, false),
            ["P_barrier"] = (JerseyBarrier, false),
        };

        /// <summary>The web geo names this dressing replaces.</summary>
        public static IEnumerable<string> DressedGeos => Rules.Keys;

        public static bool Dresses(PropCall c) => c != null && c.IsBox && c.Drawn && Rules.ContainsKey(c.Geo);

        /// <summary>The pipeline meshes that draw <paramref name="c"/>, or an empty list when it keeps its web mesh.</summary>
        public static List<DressPiece> Dress(PropCall c)
        {
            var list = new List<DressPiece>();
            if (!Dresses(c)) return list;
            var (mesh, tile) = Rules[c.Geo];
            double yaw = c.Rot90 ? -90 : -c.RotY * 180 / Math.PI;
            // the mesh's own x runs along the box's island x, or along island z when Rot90 (BuildProps swaps Sx/Sz the same way)
            double len = c.Rot90 ? c.Sz : c.Sx, depth = c.Rot90 ? c.Sx : c.Sz;
            if (!tile)
            {
                list.Add(new DressPiece(mesh.Name, c.X, c.Y, c.Z, Norm(yaw), len / mesh.Sx, c.Sy / mesh.Sy, depth / mesh.Sz));
                return list;
            }
            int n = Count(len, mesh.Sx), rows = Count(c.Sy, mesh.Sy), deep = Count(depth, mesh.Sz);
            double seg = len / n, rowH = c.Sy / rows, slab = depth / deep;
            double sx = seg / mesh.Sx, sy = rowH / mesh.Sy, sz = slab / mesh.Sz;
            // the box's own axes in island space (three.js rotation.y: local x → (cos, −sin), local z → (sin, cos)); Rot90 is a
            // quarter turn, which BuildProps draws as −90° in Unity
            double turn = c.Rot90 ? Math.PI / 2 : c.RotY, cos = Math.Cos(turn), sin = Math.Sin(turn);
            for (int r = 0; r < rows; r++)
                for (int d = 0; d < deep; d++)
                    for (int i = 0; i < n; i++)
                    {
                        double u = -len / 2 + (i + 0.5) * seg, v = -depth / 2 + (d + 0.5) * slab;   // along / across the wall
                        double dx = u * cos + v * sin, dz = -u * sin + v * cos;
                        // turn every other bag around so the rows and the back face do not repeat the same bag
                        double flip = ((r + d + i) & 1) == 1 ? 180 : 0;
                        list.Add(new DressPiece(mesh.Name, c.X + dx, c.Y + r * rowH, c.Z + dz, Norm(yaw + flip), sx, sy, sz));
                    }
            return list;
        }

        /// <summary>Whole pieces that fill <paramref name="span"/> with the least stretch or squash (at least one). Compared
        /// as ratios, not differences: 1.44 (one piece) loses to 0.72 (two), because ×0.72 is the smaller change.</summary>
        public static int Count(double span, double size)
        {
            int lo = Math.Max(1, (int)Math.Floor(span / size)), hi = lo + 1;
            return Math.Abs(Math.Log(span / (lo * size))) <= Math.Abs(Math.Log(span / (hi * size))) ? lo : hi;
        }

        static double Norm(double deg) { deg %= 360; if (deg <= -180) deg += 360; else if (deg > 180) deg -= 360; return deg; }

        // ---- rocks ----

        /// <summary>Width (x) of the web game's 'Rock' model and how far its bottom sits below its origin (assets.glb bounds:
        /// x −1.16…1.258, y −0.377…1.083).</summary>
        public const double WebRockWidth = 2.418, WebRockBottom = 0.377;

        /// <summary>Uniform scale that gives SM_BasaltRock the web rock's footprint.</summary>
        public static double RockScale => WebRockWidth / BasaltRock.Sx;

        /// <summary>The LOD the instanced rock field draws (InstancedVegetation has no LOD switching; LOD1 is 640 tris against
        /// LOD0's 1280, for about 300 rocks).</summary>
        public const int InstancedRockLod = 1;

        /// <summary>A vegetation rock moved to SM_BasaltRock's bottom pivot: same place, yaw and tilt, the web rock's bottom
        /// depth and width.</summary>
        public static IslandVegetation.Item Rock(IslandVegetation.Item it) =>
            new IslandVegetation.Item(it.X, it.Y - WebRockBottom * it.S, it.Z, it.R, it.S * RockScale, it.Tx, it.Tz);

        /// <summary>The mesh name suffix of one LOD (the pipeline exports <c>&lt;Name&gt;_LOD&lt;i&gt;</c>).</summary>
        public static string LodSuffix(int lod) => "_LOD" + lod;
    }
}
