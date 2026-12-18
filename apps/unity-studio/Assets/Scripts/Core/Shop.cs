using System;
using System.Collections.Generic;
using System.Globalization;

namespace SpecialSoldier.Core
{
    public enum ShopKind { Cosmetic, Unlock, Consumable }

    /// <summary>One BIT PARK point (PP) item. Same catalog as the web game (apps/special-soldier/src/config/shop.js,
    /// listed for the portal in apps/special-soldier/game.json `items`) — ShopCatalogTests compares them.</summary>
    public sealed class ShopItem
    {
        public readonly string Id, Name, Ko, About; public readonly ShopKind Kind; public readonly int Price;
        public ShopItem(string id, string name, string ko, ShopKind kind, int price, string about) { Id = id; Name = name; Ko = ko; Kind = kind; Price = price; About = about; }
    }

    /// <summary>What the owned items do (web effects()). Multiplayer gets nothing — the Unity edition has no multiplayer, the rule is kept anyway.</summary>
    public sealed class ShopEffects
    {
        public bool AllMissions, EarlyGear, AllWeapons;
        public static readonly ShopEffects None = new ShopEffects();
    }

    /// <summary>The PP SHOP rules shared with the web edition (docs/game-dev/PORTAL_ECONOMY.md, docs/game-dev/bitpark/SHOP_CONTRACT.md).
    /// The portal sells (its own confirm window, server-side shop_buy) and spends consumables (useGameItem); this only reads its answers.</summary>
    public static class Shop
    {
        /// <summary>Purchases belong to the game, not the edition: both editions use the web slug.</summary>
        public const string Slug = "special-soldier";
        public const string Revive = "special-soldier-revive", Supply = "special-soldier-supply";
        public const int SupplyMedkits = 2, SupplyGrenades = 2;
        public const float ReviveHealth = 60f;

        public static readonly ShopItem[] Items =
        {
            new ShopItem("special-soldier-camo-desert", "DESERT CAMO", "사막 위장 무늬", ShopKind.Cosmetic, 150, "Sand-coloured finish on every weapon (classic edition)."),
            new ShopItem("special-soldier-camo-urban", "URBAN CAMO", "도시 위장 무늬", ShopKind.Cosmetic, 150, "Grey urban finish on every weapon (classic edition)."),
            new ShopItem("special-soldier-camo-gold", "GOLD FINISH", "황금 마감", ShopKind.Cosmetic, 600, "Polished gold on every weapon (classic edition)."),
            new ShopItem("special-soldier-callsign-gold", "GOLD CALLSIGN", "황금 콜사인", ShopKind.Cosmetic, 200, "Gold callsign (classic edition)."),
            new ShopItem("special-soldier-armory", "FULL ARMORY", "무기고 전체 해제", ShopKind.Unlock, 800, "Every campaign weapon from mission 1 (classic edition)."),
            new ShopItem("special-soldier-mission-select", "MISSION SELECT", "미션 전체 열기", ShopKind.Unlock, 500, "Play any campaign mission without finishing the earlier ones."),
            new ShopItem("special-soldier-gear-early", "EARLY GEAR", "전술 장비 조기 지급", ShopKind.Unlock, 300, "Recon drone and thermal imager from mission 1."),
            new ShopItem(Revive, "FIELD REVIVE", "현장 부활권", ShopKind.Consumable, 60, "When you go down, get up where you fell with 60 health."),
            new ShopItem(Supply, "SUPPLY DROP", "보급 상자", ShopKind.Consumable, 40, "2 extra med kits and 2 extra grenades for this mission."),
        };

        public static ShopItem Get(string id) { foreach (var i in Items) if (i.Id == id) return i; return null; }

        /// <summary>Owned permanent items and consumable counts. Unknown ids are ignored, so a stale or foreign list unlocks nothing.</summary>
        public sealed class Ownership
        {
            public readonly HashSet<string> Owned = new HashSet<string>();
            public readonly Dictionary<string, int> Counts = new Dictionary<string, int>();
            public int Count(string id) => Counts.TryGetValue(id, out int n) ? n : 0;
            public bool Has(string id) => Owned.Contains(id);
            public void Spent(string id, int left) { if (left > 0) Counts[id] = left; else Counts.Remove(id); }
        }

        /// <summary>Reads the portal's getGameItems answer: [{ "id": "...", "owned": true, "count": 2, ... }, ...]. Tolerant: bad input → nothing owned.</summary>
        public static Ownership Parse(string json)
        {
            var own = new Ownership();
            if (string.IsNullOrEmpty(json)) return own;
            int i = 0;
            while ((i = json.IndexOf('{', i)) >= 0)
            {
                int end = json.IndexOf('}', i); if (end < 0) break;
                string obj = json.Substring(i, end - i + 1); i = end + 1;
                var it = Get(Field(obj, "id")); if (it == null) continue;
                if (it.Kind == ShopKind.Consumable)
                {
                    if (int.TryParse(Field(obj, "count"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int n) && n > 0) own.Counts[it.Id] = n;
                }
                else if (Field(obj, "owned") == "true") own.Owned.Add(it.Id);
            }
            return own;
        }

        /// <summary>Value of "key" in a flat JSON object (string without quotes, or the bare literal).</summary>
        static string Field(string obj, string key)
        {
            int k = obj.IndexOf("\"" + key + "\"", StringComparison.Ordinal); if (k < 0) return null;
            int c = obj.IndexOf(':', k); if (c < 0) return null;
            int j = c + 1; while (j < obj.Length && obj[j] == ' ') j++;
            if (j < obj.Length && obj[j] == '"') { int e = obj.IndexOf('"', j + 1); return e < 0 ? null : obj.Substring(j + 1, e - j - 1); }
            int s = j; while (j < obj.Length && obj[j] != ',' && obj[j] != '}' && obj[j] != ' ') j++;
            return obj.Substring(s, j - s);
        }

        public static ShopEffects Effects(Ownership own, bool ranked = false)
        {
            if (own == null || ranked) return ShopEffects.None;
            return new ShopEffects { AllMissions = own.Has("special-soldier-mission-select"), EarlyGear = own.Has("special-soldier-gear-early"), AllWeapons = own.Has("special-soldier-armory") };
        }

        /// <summary>Campaign mission i is open: earned by progress, or MISSION SELECT.</summary>
        public static bool MissionOpen(int index, int progress, ShopEffects fx) => index >= 0 && (index <= progress || (fx != null && fx.AllMissions));
    }
}
