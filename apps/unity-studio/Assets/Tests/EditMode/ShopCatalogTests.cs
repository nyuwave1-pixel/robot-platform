using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using NUnit.Framework;
using SpecialSoldier.Core;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>The Unity edition sells the same PP items as the web game (apps/special-soldier/game.json `items`, made from
    /// src/config/shop.js) and reads the portal's answers with the same rules.</summary>
    public class ShopCatalogTests
    {
        static string GameJson => Path.GetFullPath(Path.Combine(DataPath, "../../special-soldier/game.json"));

        // Unity: the project's Assets folder. dotnet test (CoreTests~): walk up from the test binaries to apps/unity-studio/Assets.
        static string DataPath
        {
            get
            {
#if UNITY_5_3_OR_NEWER
                return UnityEngine.Application.dataPath;
#else
                for (var d = new DirectoryInfo(System.AppContext.BaseDirectory); d != null; d = d.Parent)
                    if (Directory.Exists(Path.Combine(d.FullName, "Assets", "Scripts", "Core"))) return Path.Combine(d.FullName, "Assets");
                return System.AppContext.BaseDirectory;
#endif
            }
        }

        [Test]
        public void SameItemsAndPricesAsTheWebGame()
        {
            if (!File.Exists(GameJson)) Assert.Ignore("web game not in this checkout: " + GameJson);
            string json = File.ReadAllText(GameJson);
            var web = Regex.Matches(json, "\"id\":\\s*\"(special-soldier-[a-z0-9-]+)\"[^}]*?\"price\":\\s*(\\d+)[^}]*?\"effect\":\\s*\"([a-z-]+)\"")
                .Cast<Match>().Select(m => (id: m.Groups[1].Value, price: int.Parse(m.Groups[2].Value), effect: m.Groups[3].Value)).ToArray();
            Assert.AreEqual(Shop.Items.Length, web.Length, "item count");
            foreach (var w in web)
            {
                var it = Shop.Get(w.id); Assert.IsNotNull(it, w.id);
                Assert.AreEqual(w.price, it.Price, w.id + " price");
                string kind = it.Kind == ShopKind.Cosmetic ? "cosmetic" : it.Kind == ShopKind.Unlock ? "unranked-unlock" : "unranked-consumable";
                Assert.AreEqual(w.effect, kind, w.id + " kind");
            }
        }

        [Test]
        public void ParseIgnoresUnknownIdsAndZeroCounts()
        {
            var own = Shop.Parse("[{\"id\":\"special-soldier-gear-early\",\"name\":\"x\",\"price\":300,\"owned\":true},{\"id\":\"special-soldier-camo-gold\",\"owned\":false}," +
                                 "{\"id\":\"evil-item\",\"owned\":true},{\"id\":\"special-soldier-revive\",\"count\":3},{\"id\":\"special-soldier-supply\",\"count\":0}]");
            CollectionAssert.AreEquivalent(new[] { "special-soldier-gear-early" }, own.Owned);
            Assert.AreEqual(3, own.Count(Shop.Revive)); Assert.AreEqual(0, own.Count(Shop.Supply));
            Assert.AreEqual(0, Shop.Parse("not json").Owned.Count);
            own.Spent(Shop.Revive, 0); Assert.AreEqual(0, own.Count(Shop.Revive));
        }

        [Test]
        public void EffectsOnlyOutsideRankedPlay()
        {
            var own = Shop.Parse("[{\"id\":\"special-soldier-mission-select\",\"owned\":true},{\"id\":\"special-soldier-gear-early\",\"owned\":true}]");
            var fx = Shop.Effects(own);
            Assert.IsTrue(fx.AllMissions); Assert.IsTrue(fx.EarlyGear); Assert.IsFalse(fx.AllWeapons);
            var ranked = Shop.Effects(own, ranked: true);
            Assert.IsFalse(ranked.AllMissions || ranked.EarlyGear || ranked.AllWeapons);
            Assert.IsFalse(Shop.MissionOpen(3, 1, ShopEffects.None)); Assert.IsTrue(Shop.MissionOpen(1, 1, null)); Assert.IsTrue(Shop.MissionOpen(4, 0, fx));
        }

        [Test]
        public void ReviveOnlyRaisesTheDead()
        {
            var h = new HealthModel(100);
            Assert.IsFalse(h.Revive(60), "alive: no effect");
            h.TakeDamage(500); Assert.IsFalse(h.Alive);
            Assert.IsTrue(h.Revive(Shop.ReviveHealth)); Assert.AreEqual(60f, h.Health); Assert.IsTrue(h.Alive);
        }
    }
}
