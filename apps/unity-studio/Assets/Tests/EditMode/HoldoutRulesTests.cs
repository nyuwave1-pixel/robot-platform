using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Core/Holdout.cs against the web game's HOLDOUT config (apps/special-soldier/src/config/holdout.js) through
    /// HoldoutFixture.g.cs — regenerate it with node "apps/unity-studio/Tools~/gen-holdout-fixture.mjs" after changing that file.</summary>
    public class HoldoutRulesTests
    {
        static string ModId(HoldoutMod m) => m.ToString().ToLowerInvariant();

        [Test]
        public void WavePlansMatchTheWebGame()
        {
            foreach (var w in HoldoutFixture.Waves)
            {
                var c = Holdout.Wave(w.n);
                Assert.AreEqual(w.mod, ModId(c.Mod), $"wave {w.n} modifier");
                Assert.AreEqual(w.src, string.Join(",", c.Sources), $"wave {w.n} entries");
                Assert.AreEqual(w.list, string.Join(" ", c.Spawns.Select(s => s.ToString())), $"wave {w.n} hostiles");
            }
        }

        [Test]
        public void PricesMatchTheWebGame()
        {
            foreach (var p in HoldoutFixture.Prices)
            {
                Assert.AreEqual(p.medkit, Holdout.Price("medkit", p.cleared), $"med kit after {p.cleared} waves");
                Assert.AreEqual(p.mortar, Holdout.Price("mortar", p.cleared), $"mortar after {p.cleared} waves");
            }
            Assert.AreEqual(Holdout.Price("medkit", 0), Holdout.Price("medkit", -3), "negative cleared counts as none");
            Assert.Throws<System.ArgumentException>(() => Holdout.Price("airstrike", 1));
        }

        [Test]
        public void ConstantsEntriesAndTextMatchTheWebGame()
        {
            Assert.AreEqual(HoldoutFixture.Sources.Length, Holdout.Sources.Length);
            for (int i = 0; i < Holdout.Sources.Length; i++)
            {
                Assert.AreEqual(HoldoutFixture.Sources[i].id, Holdout.Sources[i].Id);
                Assert.AreEqual(HoldoutFixture.Sources[i].x, Holdout.Sources[i].X);
                Assert.AreEqual(HoldoutFixture.Sources[i].z, Holdout.Sources[i].Z);
            }
            CollectionAssert.AreEqual(HoldoutFixture.Snipers, Holdout.Snipers);
            Assert.AreEqual(HoldoutFixture.BreakS, Holdout.BreakSeconds);
            Assert.AreEqual(HoldoutFixture.FirstS, Holdout.FirstSeconds);
            Assert.AreEqual(HoldoutFixture.StallS, Holdout.StallSeconds);
            Assert.AreEqual(HoldoutFixture.MaxAlive, Holdout.MaxAlive);
            Assert.AreEqual(HoldoutFixture.MortarShells, Holdout.MortarShells);
            Assert.AreEqual(HoldoutFixture.MortarDelay, Holdout.MortarDelay);
            Assert.AreEqual(HoldoutFixture.MortarGap, Holdout.MortarGap);
            Assert.AreEqual(HoldoutFixture.MortarRadius, Holdout.MortarRadius);
            Assert.AreEqual(HoldoutFixture.MortarDamage, Holdout.MortarDamage);
            foreach (var m in HoldoutFixture.Mods)
            {
                var mod = System.Enum.GetValues(typeof(HoldoutMod)).Cast<HoldoutMod>().Single(x => ModId(x) == m.id);
                Assert.AreEqual(m.name, Holdout.ModName(mod));
                Assert.AreEqual(m.line, Holdout.ModLine(mod));
            }
            foreach (var s in HoldoutFixture.Supply) Assert.AreEqual(s.left, Holdout.SupplyLeft(s.score, s.spent), $"supply {s.score} - {s.spent}");
        }

        [Test]
        public void EveryWaveFitsTheArenaAndUsesKnownTypes()
        {
            for (int n = 1; n <= 60; n++)
            {
                var w = Holdout.Wave(n);
                Assert.LessOrEqual(w.Spawns.Length, Holdout.MaxAlive, $"wave {n} fits the alive cap");
                foreach (var s in w.Spawns)
                {
                    Assert.IsTrue(EnemyType.All.Any(t => t.Id == s.Kind), $"wave {n}: {s.Kind} is an enemy type");
                    Assert.IsTrue(s.Source >= -3 && s.Source < Holdout.Sources.Length, $"wave {n}: source {s.Source}");
                }
            }
        }

        /// <summary>Same balance rules as the web economy test (tests/holdout.test.mjs): income is a clean wave without headshots.</summary>
        [Test]
        public void SupplyPricesStayMeaningfulAsIncomeGrows()
        {
            static int Med(int c) => Holdout.Price("medkit", c);
            static int Mor(int c) => Holdout.Price("mortar", c);
            Assert.LessOrEqual(Med(1), Holdout.CleanWaveIncome(1), "a clean wave 1 pays for the first med kit");
            Assert.LessOrEqual(Med(1) + Mor(3), Holdout.CleanWaveIncome(1) + Holdout.CleanWaveIncome(2) + Holdout.CleanWaveIncome(3), "med kit after wave 1 and a mortar by the wave 3 break");
            for (int n = 1; n <= 15; n++) Assert.GreaterOrEqual(Med(n) + Mor(n), Holdout.CleanWaveIncome(n), $"wave {n}: both items cost at least a wave's income");
            for (int n = 5; n <= 15; n++) Assert.LessOrEqual(Mor(n), Holdout.CleanWaveIncome(n), $"wave {n}: one clean wave still pays for a mortar");
            for (int n = 1; n < 30; n++) { Assert.Greater(Med(n + 1), Med(n)); Assert.Greater(Mor(n + 1), Mor(n)); }
        }
    }
}
