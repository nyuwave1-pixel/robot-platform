using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Roadmap phase 10: Control Center ▸ Gameplay. The shipped data has no problems, the checks catch broken data,
    /// and the rows use the same numbers as Ballistics and the campaign.</summary>
    public class GameplayReportTests
    {
        [Test]
        public void ShippedDataHasNoProblems()
        {
            var p = GameplayReport.Problems();
            Assert.IsEmpty(p, string.Join("\n", p));
        }

        [Test]
        public void EveryWeaponAndMissionGetsOneRow()
        {
            var w = GameplayReport.Weapons();
            Assert.AreEqual(WeaponTable.All.Count, w.Count);
            CollectionAssert.AreEquivalent(WeaponTable.All.Keys, w.Select(r => r.Id));
            Assert.IsTrue(w.Select(r => r.Unlock).SequenceEqual(w.Select(r => r.Unlock).OrderBy(u => u)), "sorted by unlock");

            var m4 = w.Single(r => r.Id == "m4");
            var (shots, time) = Ballistics.TimeToKill(WeaponTable.Get("m4"), EnemyType.Sentry.Hp, EnemyType.Sentry.Armor, GameplayReport.TtkDistance);
            Assert.AreEqual(shots, m4.TtkShots);
            Assert.AreEqual(time, m4.TtkSeconds, 1e-9);
            Assert.AreEqual(Ballistics.BurstDps(WeaponTable.Get("m4")), m4.BurstDps, 1e-9);
            StringAssert.Contains("unlock M01", m4.ToString());

            var missions = GameplayReport.Missions();
            Assert.AreEqual(Campaign.All.Length, missions.Count);
            foreach (var row in missions) Assert.Greater(row.Total, 0, row.Id);
            var m1 = Campaign.All[0];
            int expected = m1.Spawns.Length + (m1.AlarmWave?.Length ?? 0) + m1.Waves.Values.Sum(x => x.Length);
            Assert.AreEqual(expected, missions[0].Total);
        }

        [Test]
        public void ChecksCatchBrokenData()
        {
            var good = WeaponTable.Get("m4");
            var bad = new WeaponStats("m4", "BROKEN", "ASSAULT RIFLE", "backpack", dmg: 0f, rpm: 600f, mag: 30, reserve: -1, reload: 2f,
                ads: 0.2f, zoom: 1.2f, recoilV: 1f, recoilH: 0.3f, spread: 2f, adsSpread: 0.1f,
                rangeStart: 90f, rangeEnd: 40f, minMul: 1.5f, vel: 800f, weight: 3f, pellets: 1, loud: 100f, unlock: 9,
                modes: new FireMode[0], shellReload: false, scope: true, explosive: 0f);
            var mission = new CampaignMission
            {
                Id = "m01", Code = "M01", Name = "X", Zone = "Y", Brief = new string[0],
                Spawns = new[] { new SpawnDef("dragon", 0, 0, "a") },
                Waves = new Dictionary<string, SpawnDef[]>(),
            };
            var shop = new[]
            {
                new ShopItem("special-soldier-x", "X", "엑스", ShopKind.Cosmetic, 0, ""),
                new ShopItem("other-game-y", "Y", "", ShopKind.Cosmetic, 10, ""),
                new ShopItem("special-soldier-x", "X2", "엑스2", ShopKind.Cosmetic, 10, ""),
            };
            var p = GameplayReport.Problems(new[] { good, bad }, new[] { mission, mission }, shop, EnemyType.All);
            string all = string.Join("\n", p);
            foreach (var expect in new[]
            {
                "weapon id 'm4' is used twice", "must be positive", "negative reserve", "range end 40 m is before range start 90 m",
                "far damage multiplier", "no fire mode", "unknown slot 'backpack'", "unlocks after mission 10", "scoped but zoom",
                "no sidearm", "mission id 'm01' is used twice", "no briefing", "unknown enemy kind 'dragon'",
                "shop id 'special-soldier-x' is used twice", "price must be positive", "must start with 'special-soldier-'", "no Korean name",
            })
                StringAssert.Contains(expect, all);
            Assert.IsFalse(all.Contains("ranked"), "shop effects are switched off in ranked play");
        }
    }
}
