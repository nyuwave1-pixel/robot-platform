using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Pipeline;
using SpecialSoldier.Core.World;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Roadmap phase 7: the Blender pipeline props fill the web props' boxes on the island without changing colliders.</summary>
    public class WorldDressingTests
    {
        static string ProjectDir
        {
            get
            {
#if UNITY_5_3_OR_NEWER
                return Path.GetFullPath(Path.Combine(UnityEngine.Application.dataPath, ".."));
#else
                for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
                    if (Directory.Exists(Path.Combine(d.FullName, "Assets", "Scripts", "Core"))) return d.FullName;
                throw new DirectoryNotFoundException("apps/unity-studio not found above " + AppContext.BaseDirectory);
#endif
            }
        }

        static IEnumerable<PropSet> AllSets()
        {
            var h = IslandVegetation.GridHeights();
            yield return IslandProps.Jungle(h); yield return IslandProps.GenOutpost(h); yield return IslandProps.Base(h);
            yield return IslandProps.Airfield(h); yield return IslandProps.Facility(h); yield return IslandProps.Beach(h);
        }

        static IEnumerable<PropCall> DressedCalls() => AllSets().SelectMany(s => s.Calls).Where(WorldDressing.Dresses);

        static PropCall Box(string geo, double x, double z, double sx, double sy, double sz, bool rot90 = false, double rotY = 0) =>
            new PropCall("box", geo, "sand", x, 5, z, sx, sy, sz, rotY, false, false, rot90, false, "cover", "sand", null);

        [Test]
        public void MeshSizesMatchTheCommittedManifest()
        {
            var m = AssetManifest.Parse(File.ReadAllText(Path.Combine(ProjectDir, "Assets/_Project/Art/Pipeline/pipeline-manifest.json")));
            foreach (var mesh in WorldDressing.All)
            {
                var a = m.Assets.FirstOrDefault(x => x.Name == mesh.Name);
                Assert.IsNotNull(a, mesh.Name + " missing from the manifest");
                Assert.AreEqual("bottom-center", a.Pivot, mesh.Name);
                Assert.AreEqual(a.Size[0], mesh.Sx, 1e-3, mesh.Name + " x"); Assert.AreEqual(a.Size[1], mesh.Sy, 1e-3, mesh.Name + " y");
                Assert.AreEqual(a.Size[2], mesh.Sz, 1e-3, mesh.Name + " z");
                Assert.IsTrue(File.Exists(Path.Combine(ProjectDir, WorldDressing.FbxPath(mesh.Name))), WorldDressing.FbxPath(mesh.Name));
            }
        }

        [Test]
        public void TheIslandUsesEveryDressedGeo()
        {
            var used = new HashSet<string>(DressedCalls().Select(c => c.Geo));
            foreach (var g in WorldDressing.DressedGeos) Assert.IsTrue(used.Contains(g), g + " is never placed on the island");
            Assert.Greater(DressedCalls().Count(), 10);
        }

        [Test]
        public void NoPropOnTheIslandIsStretchedOutOfShape()
        {
            foreach (var c in DressedCalls())
                foreach (var p in WorldDressing.Dress(c))
                {
                    if (WorldDressing.IsTiled(c.Geo))
                        foreach (var s in new[] { p.ScaleX, p.ScaleY, p.ScaleZ })
                            Assert.That(s, Is.InRange(WorldDressing.MinStretch, WorldDressing.MaxStretch), $"{c} → {p}");
                    else Assert.LessOrEqual(WorldDressing.Aspect(p), WorldDressing.MaxAspect, $"{c} → {p}");
                }
        }

        /// <summary>The pieces fill exactly the web box (which stays the collider): same footprint, height and bottom.</summary>
        [Test]
        public void PiecesFillTheWebBoxExactly()
        {
            foreach (var c in DressedCalls())
            {
                var pieces = WorldDressing.Dress(c);
                var mesh = WorldDressing.All.First(m => m.Name == pieces[0].Mesh);
                // volume: the pieces add up to the box
                double vol = pieces.Sum(p => p.ScaleX * mesh.Sx * p.ScaleY * mesh.Sy * p.ScaleZ * mesh.Sz);
                Assert.AreEqual(c.Sx * c.Sy * c.Sz, vol, 1e-6 * c.Sx * c.Sy * c.Sz, c.ToString());
                // the bottom row sits on the box bottom, the top row ends at the box top
                Assert.AreEqual(c.Y, pieces.Min(p => p.Y), 1e-9, c.ToString());
                Assert.AreEqual(c.Y + c.Sy, pieces.Max(p => p.Y + p.ScaleY * mesh.Sy), 1e-9, c.ToString());
                // centred on the box
                Assert.AreEqual(c.X, pieces.Average(p => p.X), 1e-9, c.ToString());
                Assert.AreEqual(c.Z, pieces.Average(p => p.Z), 1e-9, c.ToString());
            }
        }

        [Test]
        public void SandbagWallTilesWholeSegments()
        {
            var p = WorldDressing.Dress(Box("P_sandbags", 10, 20, 6, 1.15, 0.8));
            // 6 m / 2.2176 → 3 segments, 1.15 m / 0.48 → 2 rows, 0.8 m / 0.34 → 2 bags deep
            Assert.AreEqual(3 * 2 * 2, p.Count);
            Assert.AreEqual(2.0 / WorldDressing.SandbagWall.Sx, p[0].ScaleX, 1e-9);
            var xs = p.Select(q => Math.Round(q.X, 6)).Distinct().OrderBy(v => v).ToArray();
            CollectionAssert.AreEqual(new[] { 8.0, 10.0, 12.0 }, xs);
            var zs = p.Select(q => Math.Round(q.Z, 6)).Distinct().OrderBy(v => v).ToArray();
            CollectionAssert.AreEqual(new[] { 19.8, 20.2 }, zs);
            // neighbours alternate 0° / 180° so the wall does not repeat one bag
            Assert.AreEqual(0, p[0].YawDeg, 1e-9); Assert.AreEqual(180, Math.Abs(p[1].YawDeg), 1e-9);
        }

        [Test]
        public void QuarterTurnedWallRunsAlongIslandZ()
        {
            var p = WorldDressing.Dress(Box("P_sandbags", 0, 0, 0.8, 1.15, 7, rot90: true));
            Assert.AreEqual(3 * 2 * 2, p.Count);
            Assert.AreEqual(7.0, p.Max(q => q.Z) - p.Min(q => q.Z) + 7.0 / 3, 1e-9, "segments span island z");
            Assert.AreEqual(0.4, p.Max(q => q.X) - p.Min(q => q.X), 1e-9, "two bags deep across island x");
            Assert.IsTrue(p.All(q => Math.Abs(q.YawDeg - -90) < 1e-9 || Math.Abs(q.YawDeg - 90) < 1e-9));
        }

        [Test]
        public void YawedWallFollowsItsBox()
        {
            // a box turned 90° by RotY lies along island z like Rot90 (three.js: local x → (cos, −sin))
            var p = WorldDressing.Dress(Box("P_sandbags", 0, 0, 6, 1.15, 0.8, rotY: Math.PI / 2));
            Assert.AreEqual(4.0, p.Max(q => q.Z) - p.Min(q => q.Z), 1e-9);
            Assert.AreEqual(0.4, p.Max(q => q.X) - p.Min(q => q.X), 1e-9);
        }

        [Test]
        public void FittedPropsAreOneMeshScaledToTheBox()
        {
            var crate = WorldDressing.Dress(Box("P_crate", 1, 2, 1.1, 1.1, 1.1));
            Assert.AreEqual(1, crate.Count);
            Assert.AreEqual("SM_SupplyCrate", crate[0].Mesh);
            Assert.AreEqual(1.1 / 0.912, crate[0].ScaleX, 1e-9); Assert.AreEqual(1.1 / 0.94, crate[0].ScaleZ, 1e-9);
            var barrier = WorldDressing.Dress(Box("P_barrier", 0, 0, 3, 1.1, 0.8, rot90: true));
            Assert.AreEqual("SM_JerseyBarrier", barrier[0].Mesh);
            Assert.AreEqual(-90, barrier[0].YawDeg, 1e-9);
            Assert.AreEqual(0.8 / 3.0, barrier[0].ScaleX, 1e-9, "Rot90: the mesh's length takes the box's z size");
        }

        [Test]
        public void OtherGeosAndHiddenBoxesKeepTheirWebMesh()
        {
            Assert.IsEmpty(WorldDressing.Dress(Box("P_desk", 0, 0, 1, 1, 1)));
            Assert.IsEmpty(WorldDressing.Dress(Box("", 0, 0, 1, 1, 1)));
            var hidden = new PropCall("box", "P_crate", "wood", 0, 0, 0, 1, 1, 1, 0, true, false, false, false, "crate", "wood", null);
            Assert.IsEmpty(WorldDressing.Dress(hidden));
            Assert.IsEmpty(WorldDressing.Dress(null));
        }

        [Test]
        public void DressingLeavesTheCollidersAlone()
        {
            foreach (var set in AllSets())
            {
                var before = set.Calls.Where(c => c.HasCollider).Select(c => c.ToString()).ToList();
                foreach (var c in set.Calls) WorldDressing.Dress(c);
                CollectionAssert.AreEqual(before, set.Calls.Where(c => c.HasCollider).Select(c => c.ToString()).ToList());
            }
            // every dressed web prop is a collider box, so cover and line of sight are the web game's
            Assert.IsTrue(DressedCalls().All(c => c.HasCollider));
        }

        [Test]
        public void BasaltRocksTakeTheWebRocksPlaceAndFootprint()
        {
            var layout = IslandVegetation.Build();
            Assert.Greater(layout.Rocks.Count, 100);
            foreach (var it in layout.Rocks.Take(50))
            {
                var r = WorldDressing.Rock(it);
                Assert.AreEqual(it.X, r.X); Assert.AreEqual(it.Z, r.Z); Assert.AreEqual(it.R, r.R); Assert.AreEqual(it.Tx, r.Tx); Assert.AreEqual(it.Tz, r.Tz);
                Assert.AreEqual(it.Y - WorldDressing.WebRockBottom * it.S, r.Y, 1e-9, "bottom at the web rock's bottom");
                Assert.AreEqual(WorldDressing.WebRockWidth * it.S, r.S * WorldDressing.BasaltRock.Sx, 1e-9, "same width");
            }
            Assert.That(WorldDressing.RockScale, Is.InRange(0.9, 1.15));
        }

        [Test]
        public void InstancedRockLodExists()
        {
            var m = AssetManifest.Parse(File.ReadAllText(Path.Combine(ProjectDir, "Assets/_Project/Art/Pipeline/pipeline-manifest.json")));
            var rock = m.Assets.First(a => a.Name == WorldDressing.BasaltRock.Name);
            Assert.Less(WorldDressing.InstancedRockLod, rock.LodTris.Length);
            Assert.LessOrEqual(rock.LodTris[WorldDressing.InstancedRockLod], 700, "≈300 instanced rocks");
        }

        [Test]
        public void CountRoundsToTheLeastStretch()
        {
            Assert.AreEqual(1, WorldDressing.Count(0.1, 2));
            Assert.AreEqual(2, WorldDressing.Count(4, 2.2176));
            Assert.AreEqual(3, WorldDressing.Count(7, 2.2176));
            Assert.AreEqual(2, WorldDressing.Count(1.15, 0.48));
            Assert.AreEqual(2, WorldDressing.Count(3.2, 2.2176), "×0.72 beats ×1.44");
        }
    }
}
