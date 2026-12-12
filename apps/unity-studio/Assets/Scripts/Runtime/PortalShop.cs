using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using SpecialSoldier.Core;
using UnityEngine;

namespace SpecialSoldier
{
    /// <summary>PP SHOP for the Unity edition (Core.Shop, docs/game-dev/PORTAL_ECONOMY.md): asks the portal page that embeds the
    /// WebGL build for the player's items and wallet, asks it to sell (the portal shows its own confirm window and charges on its
    /// server) and to spend consumables (useGameItem — the effect follows only the server's yes). Remembers owned permanent items
    /// in PlayerPrefs so unlocks also work offline; consumable counts always come from the server. Outside a portal nothing is sold.</summary>
    public sealed class PortalShop : MonoBehaviour
    {
        public const string CacheKey = "special-soldier.shop";
        static PortalShop _i;
        public static bool Exists => _i;
        public static PortalShop I { get { if (!_i) { var go = new GameObject("PortalShop"); DontDestroyOnLoad(go); _i = go.AddComponent<PortalShop>(); } return _i; } }

        /// <summary>Tests: answers SDK calls instead of a portal page — (call, argsJson) → reply JSON { "ok":..., "result":..., "error":... }.</summary>
        public static Func<string, string, string> FakePortal;

        Shop.Ownership _own = new Shop.Ownership(); ShopEffects _fx;
        public Shop.Ownership Own { get => _own; private set { _own = value; _fx = null; } }
        /// <summary>Cached: GearController asks every frame.</summary>
        public ShopEffects Fx => _fx ??= Shop.Effects(_own);
        public int? WalletPP { get; private set; }
        public bool Live { get; private set; }
        public string Status { get; private set; }
        public event Action Changed;

        readonly Dictionary<int, Action<bool, string, string>> _pending = new Dictionary<int, Action<bool, string, string>>();
        int _req;

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] static extern int SS_IsEmbedded();
        [DllImport("__Internal")] static extern void SS_PortalCall(string slug, string call, string args, int req, string obj, int timeoutMs);
        [DllImport("__Internal")] static extern void SS_PortalEvent(string slug, string evt, string data);
        public static bool Embedded => FakePortal != null || SS_IsEmbedded() == 1;
#else
        public static bool Embedded => FakePortal != null;
#endif

        void Awake()
        {
            if (_i && _i != this) { Destroy(gameObject); return; }
            _i = this;
            string cached = null;
            if (!SettingsStore.Volatile) try { cached = PlayerPrefs.GetString(CacheKey, null); } catch (Exception) { /* no storage */ }
            if (!string.IsNullOrEmpty(cached)) foreach (var id in cached.Split(',')) if (Shop.Get(id) is ShopItem it && it.Kind != ShopKind.Consumable) Own.Owned.Add(id);
            Status = Embedded ? "Connecting to BIT PARK…" : null;
            Event("ready", "{}");   // the portal player waits for this
            Refresh();
        }

        /// <summary>Tests read the SDK events sent so far ("ready", "levelStart {\"level\":1}", …).</summary>
        public static readonly List<string> SentEvents = new List<string>();

        /// <summary>BIT PARK SDK event (fire and forget). No levelClear: the portal records clears only after replaying them with a
        /// verifier, and SPECIAL SOLDIER has none (docs/game-dev/bitpark/SHOP_CONTRACT.md).</summary>
        public static void Event(string evt, string dataJson)
        {
            SentEvents.Add(dataJson == "{}" ? evt : evt + " " + dataJson);
#if UNITY_WEBGL && !UNITY_EDITOR
            SS_PortalEvent(Shop.Slug, evt, dataJson);
#endif
        }

        /// <summary>A campaign mission starts (1-based, like the web game's levelStart).</summary>
        public static void LevelStart(int level) => Event("levelStart", "{\"level\":" + level.ToString(CultureInfo.InvariantCulture) + "}");

        void OnDestroy() { if (_i == this) _i = null; }

        /// <summary>Tests: forget everything (no cache read or written while SettingsStore is volatile).</summary>
        public static void ResetForTests() { if (_i) { Destroy(_i.gameObject); _i = null; } }

        // ---- SDK calls ----
        void Call(string call, string argsJson, int timeoutMs, Action<bool, string, string> done)
        {
            int req = ++_req;
            if (FakePortal != null) { OnPortalReply(Wrap(req, FakePortal(call, argsJson))); _pending.Remove(req); done(LastOk, LastResult, LastError); return; }
            if (!Embedded) { done(false, null, "standalone"); return; }
            _pending[req] = done;
#if UNITY_WEBGL && !UNITY_EDITOR
            SS_PortalCall(Shop.Slug, call, argsJson, req, gameObject.name, timeoutMs);
#endif
        }

        static string Wrap(int req, string reply) => "{\"req\":" + req.ToString(CultureInfo.InvariantCulture) + "," + (reply ?? "{\"ok\":false,\"error\":\"unknown_call\"}").Trim().TrimStart('{');
        bool LastOk; string LastResult, LastError;

        /// <summary>From the jslib: { "req": n, "ok": bool, "result": ..., "error": "..." }.</summary>
        public void OnPortalReply(string json)
        {
            LastOk = json.Contains("\"ok\":true"); LastError = Str(json, "error"); LastResult = Raw(json, "result");
            int.TryParse(Num(json, "req"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int req);
            if (_pending.TryGetValue(req, out var done)) { _pending.Remove(req); done(LastOk, LastResult, LastError); }
        }

        /// <summary>BIT PARK FX settings (SDK getFxPrefs, portal docs/VFX_GAME_GUIDE.md): the player turned screen flashes off, effects
        /// off, or asked for reduced motion → the full-screen lightning flash stays off. Default (outside a portal): allowed.</summary>
        public static bool FlashAllowed { get; private set; } = true;

        static void ReadFxPrefs(string prefs)
        {
            if (string.IsNullOrEmpty(prefs)) return;
            bool off(string key) => System.Text.RegularExpressions.Regex.IsMatch(prefs, "\"" + key + "\"\\s*:\\s*false");
            bool on(string key) => System.Text.RegularExpressions.Regex.IsMatch(prefs, "\"" + key + "\"\\s*:\\s*true");
            FlashAllowed = !(off("flash") || off("enabled") || on("reduced"));
        }

        /// <summary>Tests: what a portal's getFxPrefs answer does (same parser).</summary>
        public static void ApplyFxPrefsForTests(string prefs) { FlashAllowed = true; ReadFxPrefs(prefs); }

        public void Refresh()
        {
            if (!Embedded) return;
            Call("getFxPrefs", "{}", 8000, (ok, res, err) => { if (ok) { ReadFxPrefs(res); Changed?.Invoke(); } });
            Call("getWallet", "{}", 8000, (ok, res, err) => { if (ok && int.TryParse(Num(res, "PP"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int pp)) WalletPP = pp; Changed?.Invoke(); });
            Call("getGameItems", "{}", 8000, (ok, res, err) =>
            {
                if (ok && res != null && res.TrimStart().StartsWith("[")) { Own = Shop.Parse(res); Live = true; Status = null; SaveCache(); }
                else Status = "The BIT PARK shop is not available for this game yet (sign in, or the portal has not listed the items).";
                Changed?.Invoke();
            });
        }

        public void Buy(string id, Action<string> said)
        {
            Call("buyGameItem", "{\"id\":\"" + id + "\"}", 120000, (ok, res, err) => { said?.Invoke(ok ? $"{Shop.Get(id)?.Name} — purchased." : ErrText(err)); if (ok) Refresh(); });
        }

        /// <summary>Spends one consumable on the server; <paramref name="done"/> gets true only on the server's yes. ref makes it idempotent.</summary>
        public void Use(string id, string useRef, Action<bool, string> done)
        {
            if (Own.Count(id) <= 0) { done(false, "None left."); return; }
            Call("useGameItem", "{\"id\":\"" + id + "\",\"ref\":\"" + useRef + "\"}", 15000, (ok, res, err) =>
            {
                if (ok) { int left = int.TryParse(Num(res, "left"), NumberStyles.Integer, CultureInfo.InvariantCulture, out int l) ? l : Own.Count(id) - 1; Own.Spent(id, left); Changed?.Invoke(); }
                done(ok, ok ? null : ErrText(err));
            });
        }

        void SaveCache()
        {
            if (SettingsStore.Volatile) return;
            try { PlayerPrefs.SetString(CacheKey, string.Join(",", Own.Owned)); PlayerPrefs.Save(); } catch (Exception) { /* keep for this run */ }
        }

        public static string ErrText(string e) => e switch
        {
            "not_signed_in" => "Sign in to BIT PARK first.", "insufficient_funds" => "Not enough PP.", "already_owned" => "You already own this.",
            "cancelled" => "Purchase cancelled.", "item_unavailable" => "This item is not on sale right now.", "standalone" => "Open the game on BIT PARK to buy items.",
            "portal_timeout" => "The portal did not answer — try again.", "unknown_call" => "BIT PARK has not switched this on yet.", "none_left" => "None left.",
            _ => $"Portal error ({e ?? "unknown"}).",
        };

        // ---- tiny JSON readers (flat replies only) ----
        static int ValueStart(string json, string key) { if (json == null) return -1; int k = json.IndexOf("\"" + key + "\"", StringComparison.Ordinal); if (k < 0) return -1; int c = json.IndexOf(':', k); if (c < 0) return -1; c++; while (c < json.Length && json[c] == ' ') c++; return c; }
        static string Str(string json, string key) { int s = ValueStart(json, key); if (s < 0 || s >= json.Length || json[s] != '"') return null; int e = json.IndexOf('"', s + 1); return e < 0 ? null : json.Substring(s + 1, e - s - 1); }
        static string Num(string json, string key) { int s = ValueStart(json, key); if (s < 0) return null; int e = s; while (e < json.Length && (char.IsDigit(json[e]) || json[e] == '-')) e++; return json.Substring(s, e - s); }
        /// <summary>The raw value of "key": a balanced [...] / {...}, a string, or a literal.</summary>
        static string Raw(string json, string key)
        {
            int s = ValueStart(json, key); if (s < 0 || s >= json.Length) return null;
            char o = json[s];
            if (o == '[' || o == '{')
            {
                char c = o == '[' ? ']' : '}'; int depth = 0; bool inStr = false;
                for (int j = s; j < json.Length; j++)
                {
                    char ch = json[j];
                    if (ch == '"' && json[j - 1] != '\\') inStr = !inStr;
                    if (inStr) continue;
                    if (ch == o) depth++; else if (ch == c && --depth == 0) return json.Substring(s, j - s + 1);
                }
                return null;
            }
            int e = s; while (e < json.Length && json[e] != ',' && json[e] != '}') e++;
            return json.Substring(s, e - s).Trim();
        }
    }
}
