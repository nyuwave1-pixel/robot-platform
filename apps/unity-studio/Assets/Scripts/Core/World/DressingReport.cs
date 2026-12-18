using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.World
{
    /// <summary>One row of the Control Center's World tab: how many web props of one zone a pipeline mesh replaces, and with how
    /// many pieces (a long sandbag wall is several SM_SandbagWall segments).</summary>
    public sealed class DressingRow
    {
        public string Zone = "", Mesh = "";
        public int Props, Pieces;
        public override string ToString() => $"{Zone}: {Mesh} × {Pieces} for {Props} props";
    }

    /// <summary>Roadmap phase 10: the numbers the World tab shows, from the same Core data the scene builder uses
    /// (IslandProps zones + <see cref="WorldDressing"/>), so the tab can say what the next scene build will place without building it.</summary>
    public static class DressingReport
    {
        /// <summary>The island's prop zones in the order build.js builds them (they share one random sequence).</summary>
        public static List<(string zone, PropSet set)> Island()
        {
            var h = IslandVegetation.GridHeights();
            return new List<(string, PropSet)>
            {
                ("Jungle", IslandProps.Jungle(h)), ("Generator outpost", IslandProps.GenOutpost(h)), ("Base", IslandProps.Base(h)),
                ("Airfield", IslandProps.Airfield(h)), ("Facility", IslandProps.Facility(h)), ("Beach", IslandProps.Beach(h)),
            };
        }

        /// <summary>Rows per zone and mesh, zones in the given order, meshes in <see cref="WorldDressing.All"/> order. Props
        /// that keep their web mesh are not counted.</summary>
        public static List<DressingRow> Count(IEnumerable<(string zone, PropSet set)> zones)
        {
            var order = WorldDressing.All.Select(m => m.Name).ToList();
            var rows = new List<DressingRow>();
            foreach (var (zone, set) in zones)
            {
                var byMesh = new Dictionary<string, DressingRow>();
                foreach (var call in set.Calls.Where(WorldDressing.Dresses))
                {
                    var pieces = WorldDressing.Dress(call);
                    if (pieces.Count == 0) continue;
                    var mesh = pieces[0].Mesh;
                    if (!byMesh.TryGetValue(mesh, out var row)) byMesh[mesh] = row = new DressingRow { Zone = zone, Mesh = mesh };
                    row.Props++;
                    row.Pieces += pieces.Count;
                }
                rows.AddRange(byMesh.Values.OrderBy(r => order.IndexOf(r.Mesh)));
            }
            return rows;
        }

        /// <summary>Rocks the instanced field draws with SM_BasaltRock (every web rock, same layout).</summary>
        public static int Rocks(IslandVegetation.Layout layout) => layout.Rocks.Count;
    }
}
