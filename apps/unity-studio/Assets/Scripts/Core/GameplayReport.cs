using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace SpecialSoldier.Core
{
    /// <summary>
    /// Read-only view of the gameplay data for Control Center ▸ Gameplay (roadmap phase 10): one line per weapon with
    /// its real-world numbers (Ballistics), one line per campaign mission with the enemies it places, and a list of
    /// data problems (impossible numbers, unknown enemy kinds, duplicate ids, shop items that would touch ranked play).
    /// The data itself stays where it is (WeaponTable from the web weapons.js, Campaign, Shop, EnemyType).
    /// </summary>
    public static class GameplayReport
    {
        static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

        /// <summary>Distance and target used for the "time to kill" column: a SENTRY (no armour) at 20 m.</summary>
        public const double TtkDistance = 20;

        public sealed class WeaponRow
        {
            public string Id, Name, Class, Slot;
            public int Unlock;
            public double BurstDps, FieldDps40, TtkSeconds;
            public int TtkShots;

            public override string ToString() => string.Format(Inv,
                "{0} ({1}, {2}) · unlock M{3:00} · paper {4:0} dps · field {5:0} dps at 40 m · SENTRY at 20 m: {6} shot(s), {7:0.00} s",
                Name, Class, Slot, Unlock + 1, BurstDps, FieldDps40, TtkShots, TtkSeconds);
        }

        public sealed class MissionRow
        {
            public string Id, Code, Name, Zone;
            /// <summary>Enemy kind → count, over the opening spawns, the alarm wave and every scripted wave.</summary>
            public readonly SortedDictionary<string, int> Enemies = new SortedDictionary<string, int>(StringComparer.Ordinal);
            public int Total => Enemies.Values.Sum();

            public override string ToString() =>
                $"{Code} {Name} ({Zone}) · {Total} enemies: " + string.Join(", ", Enemies.Select(kv => $"{kv.Value} {kv.Key}"));
        }

        public static List<WeaponRow> Weapons(IEnumerable<WeaponStats> weapons = null)
        {
            var target = EnemyType.Sentry;
            return (weapons ?? WeaponTable.All.Values)
                .OrderBy(w => w.Unlock).ThenBy(w => w.Slot == "sidearm" ? 1 : 0).ThenBy(w => w.Id, StringComparer.Ordinal)
                .Select(w =>
                {
                    var (shots, time) = Ballistics.TimeToKill(w, target.Hp, target.Armor, TtkDistance);
                    return new WeaponRow
                    {
                        Id = w.Id, Name = w.Name, Class = w.Class, Slot = w.Slot, Unlock = w.Unlock,
                        BurstDps = Ballistics.BurstDps(w), FieldDps40 = Ballistics.EffectiveDps(w, 40), TtkShots = shots, TtkSeconds = time,
                    };
                }).ToList();
        }

        public static List<MissionRow> Missions(IEnumerable<CampaignMission> missions = null)
        {
            var rows = new List<MissionRow>();
            foreach (var m in missions ?? Campaign.All)
            {
                var row = new MissionRow { Id = m.Id, Code = m.Code, Name = m.Name, Zone = m.Zone };
                foreach (var s in AllSpawns(m)) row.Enemies[s.Kind] = row.Enemies.TryGetValue(s.Kind, out int n) ? n + 1 : 1;
                rows.Add(row);
            }
            return rows;
        }

        static IEnumerable<SpawnDef> AllSpawns(CampaignMission m)
        {
            foreach (var s in m.Spawns ?? Array.Empty<SpawnDef>()) yield return s;
            foreach (var s in m.AlarmWave ?? Array.Empty<SpawnDef>()) yield return s;
            if (m.Waves != null) foreach (var w in m.Waves.Values) foreach (var s in w ?? Array.Empty<SpawnDef>()) yield return s;
        }

        /// <summary>Problems in the shipped data (empty when everything is consistent).</summary>
        public static List<string> Problems() => Problems(WeaponTable.All.Values, Campaign.All, Shop.Items, EnemyType.All);

        public static List<string> Problems(IEnumerable<WeaponStats> weapons, IEnumerable<CampaignMission> missions,
                                            IEnumerable<ShopItem> shop, IEnumerable<EnemyType> enemies)
        {
            var p = new List<string>();
            var ws = weapons.ToList(); var ms = missions.ToList(); var es = enemies.ToList();

            foreach (var id in Duplicates(ws.Select(w => w.Id))) p.Add($"weapon id '{id}' is used twice");
            foreach (var w in ws)
            {
                string at = $"weapon {w.Id}: ";
                if (w.Dmg <= 0 || w.Rpm <= 0 || w.Mag <= 0 || w.Reload <= 0 || w.Pellets < 1) p.Add(at + "damage, rpm, magazine, reload and pellets must be positive");
                if (w.Reserve < 0) p.Add(at + "negative reserve ammo");
                if (w.RangeEnd < w.RangeStart) p.Add(at + $"range end {w.RangeEnd.ToString(Inv)} m is before range start {w.RangeStart.ToString(Inv)} m");
                if (w.MinMul <= 0 || w.MinMul > 1) p.Add(at + "far damage multiplier must be in (0, 1]");
                if (w.Modes == null || w.Modes.Count == 0) p.Add(at + "no fire mode");
                if (w.Slot != "primary" && w.Slot != "sidearm") p.Add(at + $"unknown slot '{w.Slot}'");
                if (w.Unlock < 0 || w.Unlock >= Math.Max(1, ms.Count)) p.Add(at + $"unlocks after mission {w.Unlock + 1}, but the campaign has {ms.Count}");
                if (w.Scope && w.Zoom < 2) p.Add(at + "scoped but zoom is under 2×");
            }
            if (!ws.Any(w => w.Unlock == 0 && w.Slot == "primary")) p.Add("no primary weapon is available from mission 1");
            if (!ws.Any(w => w.Unlock == 0 && w.Slot == "sidearm")) p.Add("no sidearm is available from mission 1");

            var kinds = new HashSet<string>(es.Select(e => e.Id));
            foreach (var e in es)
                if (e.Hp <= 0 || e.Rpm <= 0 || e.BurstMin < 1 || e.BurstMax < e.BurstMin) p.Add($"enemy {e.Id}: health, rpm and burst sizes must be positive and min ≤ max");

            foreach (var id in Duplicates(ms.Select(m => m.Id))) p.Add($"mission id '{id}' is used twice");
            foreach (var m in ms)
            {
                if (m.Spawns == null || m.Spawns.Length == 0) p.Add($"mission {m.Id}: no opening enemies");
                if (m.Brief == null || m.Brief.Length == 0) p.Add($"mission {m.Id}: no briefing");
                foreach (var k in AllSpawns(m).Select(s => s.Kind).Distinct())
                    if (!kinds.Contains(k)) p.Add($"mission {m.Id}: unknown enemy kind '{k}'");
            }

            var items = shop.ToList();
            foreach (var id in Duplicates(items.Select(i => i.Id))) p.Add($"shop id '{id}' is used twice");
            foreach (var i in items)
            {
                if (i.Price <= 0) p.Add($"shop {i.Id}: price must be positive (PP)");
                if (!i.Id.StartsWith(Shop.Slug + "-", StringComparison.Ordinal)) p.Add($"shop {i.Id}: id must start with '{Shop.Slug}-' (portal catalogue)");
                if (string.IsNullOrEmpty(i.Ko)) p.Add($"shop {i.Id}: no Korean name");
            }
            // PORTAL_ECONOMY: paid items are cosmetic or unranked only — owning everything must change nothing in ranked play
            var all = new Shop.Ownership();
            foreach (var i in items) all.Owned.Add(i.Id);
            var ranked = Shop.Effects(all, ranked: true);
            if (ranked.AllMissions || ranked.AllWeapons || ranked.EarlyGear) p.Add("shop items change ranked play (PORTAL_ECONOMY: cosmetic or unranked only)");
            return p;
        }

        static IEnumerable<string> Duplicates(IEnumerable<string> ids) =>
            ids.GroupBy(x => x, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key);
    }
}
