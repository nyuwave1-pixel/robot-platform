using System.Globalization;
using System.Linq;
using System.Threading;
using NUnit.Framework;
using SpecialSoldier.Core.Rendering;
using SpecialSoldier.Core.World;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Roadmap phase 10: the data the Control Center's Rendering and World tabs show comes from Core and matches what
    /// the game and the scene builder use.</summary>
    public class ControlCenterDataTests
    {
        [Test]
        public void TierLinesNameEveryValueInEveryCulture()
        {
            var saved = Thread.CurrentThread.CurrentCulture;
            try
            {
                Thread.CurrentThread.CurrentCulture = new CultureInfo("de-DE");   // decimal comma must not leak into the tab
                foreach (var p in GraphicsQuality.All)
                {
                    var line = p.Describe();
                    StringAssert.StartsWith(p.Id.ToUpperInvariant() + " · scale ", line);
                    StringAssert.Contains($"shadows {p.ShadowDistance:0} m × {p.ShadowCascades}", line);
                    StringAssert.Contains($"vegetation {p.VegetationDistance:0} m", line);
                    StringAssert.Contains("VFX " + p.Vfx, line);
                    Assert.IsFalse(System.Text.RegularExpressions.Regex.IsMatch(line, @"\d,\d"), "no decimal commas: " + line);
                }
                StringAssert.Contains("scale 0.75 (0.50–0.85)", GraphicsQuality.For(GraphicsTier.Low).Describe());
                StringAssert.Contains("no shadows · aniso off · MSAA off", GraphicsQuality.For(GraphicsTier.Low).Describe());
                StringAssert.Contains("MSAA 4×", GraphicsQuality.For(GraphicsTier.Ultra).Describe());
            }
            finally { Thread.CurrentThread.CurrentCulture = saved; }
        }

        [Test]
        public void DressingReportCountsEveryDressedPropOnce()
        {
            var zones = DressingReport.Island();
            CollectionAssert.AreEqual(new[] { "Jungle", "Generator outpost", "Base", "Airfield", "Facility", "Beach" }, zones.Select(z => z.zone));
            var rows = DressingReport.Count(zones);

            var dressed = zones.SelectMany(z => z.set.Calls).Where(WorldDressing.Dresses).ToList();
            Assert.Greater(dressed.Count, 0);
            Assert.AreEqual(dressed.Count, rows.Sum(r => r.Props), "every dressed prop counted once");
            Assert.AreEqual(dressed.Sum(c => WorldDressing.Dress(c).Count), rows.Sum(r => r.Pieces), "pieces = what the builder places");
            Assert.IsTrue(rows.All(r => r.Pieces >= r.Props && r.Props > 0));
            // one row per zone and mesh
            Assert.AreEqual(rows.Count, rows.Select(r => r.Zone + "|" + r.Mesh).Distinct().Count());
            // props only use the four prop meshes; the basalt rock is the vegetation field's
            var propMeshes = WorldDressing.All.Where(m => m.Name != WorldDressing.BasaltRock.Name).Select(m => m.Name).ToList();
            Assert.IsTrue(rows.All(r => propMeshes.Contains(r.Mesh)), string.Join("; ", rows));
            Assert.IsTrue(rows.Any(r => r.Zone == "Base" && r.Mesh == WorldDressing.SandbagWall.Name), "base sandbag walls are tiled");
            Assert.IsTrue(rows.Any(r => r.Mesh == WorldDressing.JerseyBarrier.Name), "base gate barriers");
        }

        [Test]
        public void RockCountIsTheVegetationRockField()
        {
            var layout = IslandVegetation.Build();
            Assert.AreEqual(layout.Rocks.Count, DressingReport.Rocks(layout));
            Assert.Greater(DressingReport.Rocks(layout), 100);
        }
    }
}
