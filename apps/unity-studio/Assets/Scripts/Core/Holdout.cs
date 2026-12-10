using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core
{
    /// <summary>Wave modifiers: each changes the rules of the wave, not only its numbers (web HOLD_MODS).</summary>
    public enum HoldoutMod { Standard, Armor, Sniper, Elite }

    /// <summary>One hostile of a wave: its enemy type id (web ENEMY_TYPES key) and where it comes in.
    /// Source &gt;= 0 is an index into <see cref="Holdout.Sources"/>; -1 is the APC on the taxiway; -2 and -3 are the two sniper perches.</summary>
    public readonly struct HoldoutSpawn
    {
        public readonly string Kind; public readonly int Source;
        public HoldoutSpawn(string kind, int source) { Kind = kind; Source = source; }
        public override string ToString() => Kind + "@" + Source;
    }

    /// <summary>Wave n of a HOLDOUT run: the rule change, the entries it uses and the hostiles.</summary>
    public sealed class HoldoutWave
    {
        public readonly int N; public readonly HoldoutMod Mod; public readonly int[] Sources; public readonly HoldoutSpawn[] Spawns;
        public HoldoutWave(int n, HoldoutMod mod, int[] sources, HoldoutSpawn[] spawns) { N = n; Mod = mod; Sources = sources; Spawns = spawns; }
    }

    /// <summary>HOLDOUT, the endless wave-survival mode on the airfield — the rules and prices only (no scene code).
    /// Same numbers and the same wave plan as the web game's pure config (apps/special-soldier/src/config/holdout.js);
    /// HoldoutRulesTests compares them against HoldoutFixture.g.cs, written from that file by Tools~/gen-holdout-fixture.mjs.</summary>
    public static class Holdout
    {
        public readonly struct Entry
        {
            public readonly string Id; public readonly float X, Z;
            public Entry(string id, float x, float z) { Id = id; X = x; Z = z; }
        }

        /// <summary>Where waves come in (island coordinates; Unity world through IslandTerrain.ToWorld).</summary>
        public static readonly Entry[] Sources =
        {
            new Entry("RUNWAY", 120, -300), new Entry("PORT ROAD", 150, -338), new Entry("EAST HANGARS", 238, -262), new Entry("TAXIWAY", 160, -270),
        };
        /// <summary>Sniper perches for SNIPER OVERWATCH (sources -2 and -3).</summary>
        public static readonly (float x, float z)[] Snipers = { (232, -300), (160, -270) };

        public const float BreakSeconds = 15, FirstSeconds = 6, StallSeconds = 75;
        public const int MaxAlive = 12;
        /// <summary>Points for clearing wave n: <c>ClearBonusPerWave * n</c>.</summary>
        public const int ClearBonusPerWave = 100;

        /// <summary>Supply prices at the first break, and what each cleared wave adds (income climbs ~6x by wave 10; flat prices made late buys free).</summary>
        public const int MedkitBase = 400, MedkitStep = 50, MortarBase = 1200, MortarStep = 150;

        /// <summary>Mortar strike: red smoke marks the next wave's entry; shells follow the group that comes in there.</summary>
        public const int MortarShells = 5;
        public const float MortarDelay = 2.5f, MortarGap = 0.45f, MortarRadius = 9f, MortarDamage = 230f;

        public static string ModName(HoldoutMod m) => m switch
        {
            HoldoutMod.Armor => "ARMOUR COLUMN", HoldoutMod.Sniper => "SNIPER OVERWATCH", HoldoutMod.Elite => "ELITE STRIKE", _ => "ASSAULT WAVE",
        };
        public static string ModLine(HoldoutMod m) => m switch
        {
            HoldoutMod.Armor => "An APC parks on the taxiway with heavy escorts. Grenades and launchers crack it.",
            HoldoutMod.Sniper => "Two snipers take the high ground while a small team pushes. Stay off their lines.",
            HoldoutMod.Elite => "COBRA ELITES from two entries at once. They throw grenades — keep moving.",
            _ => "Infantry from one entry — hold the pad.",
        };

        /// <summary>What an item ("medkit" or "mortar") costs in the break after <paramref name="cleared"/> waves.</summary>
        public static int Price(string item, int cleared)
        {
            int c = Math.Max(0, cleared);
            return item switch
            {
                "medkit" => MedkitBase + MedkitStep * c,
                "mortar" => MortarBase + MortarStep * c,
                _ => throw new ArgumentException("unknown HOLDOUT supply item: " + item, nameof(item)),
            };
        }

        /// <summary>Supply points = score earned this run minus what was spent.</summary>
        public static int SupplyLeft(double score, int spent) => Math.Max(0, (int)Math.Floor(score) - spent);

        /// <summary>Wave n (1-based). Pure: same input, same plan (web holdoutWave).</summary>
        public static HoldoutWave Wave(int n)
        {
            var mod = n % 5 == 0 ? HoldoutMod.Armor : n % 5 == 3 && n >= 3 ? HoldoutMod.Sniper : n % 5 == 4 && n >= 4 ? HoldoutMod.Elite : HoldoutMod.Standard;
            int count = Sources.Length;
            var src = new List<int> { (n * 3 + 1) % count };
            var list = new List<HoldoutSpawn>();
            int size = Math.Min(MaxAlive - 1, 3 + (int)Math.Floor(n * 0.9));
            string Pick(int k)
            {
                int r = (n * 7 + k * 13) % 10;
                if (n >= 6 && r < 2) return "heavy";
                if (n >= 3 && r < 4) return "elite";
                return r < 7 ? "assault" : "guard";
            }
            switch (mod)
            {
                case HoldoutMod.Armor:
                    list.Add(new HoldoutSpawn("apc", -1));
                    for (int k = 0; k < Math.Min(6, 2 + (n >> 1)); k++) list.Add(new HoldoutSpawn(k % 3 == 0 ? "heavy" : "assault", src[0]));
                    break;
                case HoldoutMod.Sniper:
                    list.Add(new HoldoutSpawn("sniper", -2)); list.Add(new HoldoutSpawn("sniper", -3));
                    for (int k = 0; k < Math.Max(2, size - 3); k++) list.Add(new HoldoutSpawn(Pick(k), src[0]));
                    break;
                case HoldoutMod.Elite:
                    src.Add((src[0] + 2) % count);
                    for (int k = 0; k < Math.Max(3, size - 1); k++) list.Add(new HoldoutSpawn(k % 2 == 1 ? "assault" : "elite", src[k % 2]));
                    break;
                default:
                    for (int k = 0; k < size; k++) list.Add(new HoldoutSpawn(Pick(k), src[0]));
                    break;
            }
            return new HoldoutWave(n, mod, src.ToArray(), list.ToArray());
        }

        /// <summary>Points a clean wave pays without headshots: every kill's type score plus the clear bonus.</summary>
        public static int CleanWaveIncome(int n)
        {
            int sum = ClearBonusPerWave * n;
            foreach (var s in Wave(n).Spawns) sum += Array.Find(EnemyType.All, t => t.Id == s.Kind).Score;
            return sum;
        }
    }
}
