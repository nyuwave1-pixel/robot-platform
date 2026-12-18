using System;
using System.Collections.Generic;
using System.Text;

namespace SpecialSoldier.Core.Net
{
    /// <summary>One shot riding along in a 'st' message (mp.js onShot): muzzle origin and the normalised direction.
    /// Visual only for the other clients — damage comes only from a 'hit' claim the Authority accepted.</summary>
    public readonly struct ShotReport
    {
        public readonly double Ox, Oy, Oz, Dx, Dy, Dz;
        public ShotReport(double ox, double oy, double oz, double dx, double dy, double dz) { Ox = ox; Oy = oy; Oz = oz; Dx = dx; Dy = dy; Dz = dz; }
    }

    /// <summary>Custom room rules (leader, lobby only). Null = leave out (the server keeps the mode's value); the server clamps the rest.</summary>
    public sealed class RulesInput
    {
        public int? ScoreLimit, TimeLimit, RoundsToWin, RoundTime, Respawn, PerTeam;
    }

    /// <summary>Client → server messages, byte-identical to what the web client (apps/special-soldier/src/net/mp.js) sends, so the
    /// unchanged JS Authority / mp-server.mjs accept a Unity client. All positions are web (island) coordinates — convert from
    /// Unity with IslandTerrain.ToIsland first. The server stamps the sender id ('f') itself; it is never sent from here.
    /// Rounding follows mp.js: positions r2 (cm), angles and directions r3, damage to 0.1, using JavaScript Math.round.</summary>
    public static class NetMessages
    {
        /// <summary>mp.js onShot keeps at most 4 shots per position message; the rest are dropped (visual only).</summary>
        public const int MaxShotsPerState = 4;
        /// <summary>mp.js / mp-server.mjs name and room limits.</summary>
        public const int MaxNameLength = 16, MaxRoomLength = 12, MaxChatLength = 120;

        public static double R1(double v) => MiniJson.JsRound(v * 10) / 10;
        public static double R2(double v) => MiniJson.JsRound(v * 100) / 100;
        public static double R3(double v) => MiniJson.JsRound(v * 1000) / 1000;
        static double[] V2(double x, double y, double z) => new[] { R2(x), R2(y), R2(z) };
        static string Msg(string k) => new JsonObject { { "k", k } }.ToString();

        /// <summary>'st' — our state, sent at the transport's rate (dedicated server: 20 Hz). stance: 0 standing, &gt;0 crouched/prone
        /// (the web client's P.stance); weapon: WeaponTable key ("m4", "ak", …); shots since the last 'st' (at most 4 are sent).</summary>
        public static string State(double x, double y, double z, double yaw, double pitch, int stance, string weapon, bool alive, IReadOnlyList<ShotReport> shots = null)
        {
            var m = new JsonObject { { "k", "st" }, { "p", V2(x, y, z) }, { "y", R3(yaw) }, { "pt", R3(pitch) }, { "s", stance }, { "w", string.IsNullOrEmpty(weapon) ? "m4" : weapon }, { "a", alive ? 1 : 0 } };
            if (shots != null && shots.Count > 0)
            {
                var sh = new List<double[]>();
                for (int i = 0; i < shots.Count && i < MaxShotsPerState; i++) { var s = shots[i]; sh.Add(new[] { R2(s.Ox), R2(s.Oy), R2(s.Oz), R3(s.Dx), R3(s.Dy), R3(s.Dz) }); }
                m.Set("sh", sh);
            }
            return m.ToString();
        }

        /// <summary>'hit' — claim that our bullet hit player <paramref name="target"/>. zone: "head" | "torso" | "limb". shooter = our feet
        /// position, eye = camera; impact = where the ray met the target (required by the strict dedicated server — without it the
        /// claim is rejected with 'no impact point').</summary>
        public static string Hit(string target, double damage, string zone, (double x, double y, double z) shooter, (double x, double y, double z) eye, (double x, double y, double z)? impact)
        {
            var m = new JsonObject { { "k", "hit" }, { "t", target }, { "d", R1(damage) }, { "z", zone }, { "sp", V2(shooter.x, shooter.y, shooter.z) }, { "o", V2(eye.x, eye.y, eye.z) } };
            if (impact.HasValue) m.Set("h", V2(impact.Value.x, impact.Value.y, impact.Value.z));
            return m.ToString();
        }

        /// <summary>'nade' — a grenade left our hand: register it (the Authority counts NadesPerLife) and let the others draw it.
        /// id: unique per throw for this player (see <see cref="NadeIds"/>); p = throw point, v = launch velocity.</summary>
        public static string Nade(string id, (double x, double y, double z) p, (double x, double y, double z) v) =>
            new JsonObject { { "k", "nade" }, { "id", id }, { "p", V2(p.x, p.y, p.z) }, { "v", V2(v.x, v.y, v.z) } }.ToString();

        /// <summary>'boom' — our grenade <paramref name="id"/> went off at p. Each id is accepted once (the Authority forgets it after the
        /// first boom), so a resend can never deal damage twice.</summary>
        public static string Boom(string id, (double x, double y, double z) p) =>
            new JsonObject { { "k", "boom" }, { "id", id }, { "p", V2(p.x, p.y, p.z) } }.ToString();

        /// <summary>'prop' — we broke destructible prop idx (colliders.json index). Idempotent: repeats of a broken prop are ignored.</summary>
        public static string Prop(int idx) => new JsonObject { { "k", "prop" }, { "idx", idx } }.ToString();

        /// <summary>'team' — ask to switch team ("blue" | "red"); lobby only, ignored when full or in free for all.</summary>
        public static string Team(string team) => new JsonObject { { "k", "team" }, { "team", team } }.ToString();

        /// <summary>'use' — interact key pressed / released (Search &amp; Destroy plant and defuse). Send on change only.</summary>
        public static string Use(bool on) => new JsonObject { { "k", "use" }, { "on", on } }.ToString();

        /// <summary>Leader only (the server silently ignores everyone else): change mode (lobby), set custom rules (lobby), start, back to lobby.</summary>
        public static string Mode(string mode) => new JsonObject { { "k", "mode" }, { "mode", mode } }.ToString();
        public static string Rules(RulesInput r)
        {
            var o = new JsonObject();
            if (r != null)
            {
                o.SetIf("scoreLimit", r.ScoreLimit); o.SetIf("timeLimit", r.TimeLimit); o.SetIf("roundsToWin", r.RoundsToWin);
                o.SetIf("roundTime", r.RoundTime); o.SetIf("respawn", r.Respawn); o.SetIf("perTeam", r.PerTeam);
            }
            return new JsonObject { { "k", "rules" }, { "rules", o } }.ToString();
        }
        public static string Start() => Msg("start");
        public static string Reset() => Msg("reset");

        /// <summary>'join' — only for a browser-hosted (Supabase) room, where the host's Authority takes joins as messages. The dedicated
        /// server ignores it: there the join is the WebSocket URL (<see cref="ConnectQuery"/>).</summary>
        public static string Join(string name, string team = null) => new JsonObject { { "k", "join" }, { "n", name } }.SetIf("tm", team).ToString();

        /// <summary>'chat' — relayed to the room by the dedicated server (cut to 120 characters there).</summary>
        public static string Chat(string text) => new JsonObject { { "k", "chat" }, { "t", text ?? "" } }.ToString();

        /// <summary>Query string for the dedicated server's WebSocket URL: "?room=…&amp;id=…&amp;name=…[&amp;team=…]" (mp-server.mjs reads these on connect).</summary>
        public static string ConnectQuery(string room, string id, string name, string team = null)
        {
            var sb = new StringBuilder("?room=").Append(Uri.EscapeDataString(room ?? "")).Append("&id=").Append(Uri.EscapeDataString(id ?? "")).Append("&name=").Append(Uri.EscapeDataString(name ?? ""));
            if (!string.IsNullOrEmpty(team)) sb.Append("&team=").Append(Uri.EscapeDataString(team));
            return sb.ToString();
        }

        /// <summary>mp.js connect(): room code upper case, A–Z and 0–9 only, at most 12 characters. Empty → null (caller picks a random code).</summary>
        public static string NormalizeRoom(string room)
        {
            if (string.IsNullOrEmpty(room)) return null;
            var sb = new StringBuilder();
            foreach (char c in room.ToUpperInvariant()) if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) { sb.Append(c); if (sb.Length == MaxRoomLength) break; }
            return sb.Length > 0 ? sb.ToString() : null;
        }

        /// <summary>mp.js name setter: keeps A–Z a–z 0–9 _ - and space, at most 16 characters. Empty → null (caller keeps the old name).</summary>
        public static string CleanName(string name)
        {
            if (string.IsNullOrEmpty(name)) return null;
            var sb = new StringBuilder();
            foreach (char c in name) if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == ' ') { sb.Append(c); if (sb.Length == MaxNameLength) break; }
            return sb.Length > 0 ? sb.ToString() : null;
        }

        /// <summary>A player id like the web client's newId(): 'p' + 8 base-36 characters. Keep it for the session (rejoin = same id).</summary>
        public static string NewPlayerId(Random rnd)
        {
            const string digits = "0123456789abcdefghijklmnopqrstuvwxyz";
            var sb = new StringBuilder("p"); for (int i = 0; i < 8; i++) sb.Append(digits[rnd.Next(36)]); return sb.ToString();
        }
    }

    /// <summary>Grenade ids for one player session: "n" + a base-36 counter. The Authority keys throws by (player, id), so ids only need
    /// to be unique per player; a counter cannot collide the way the web client's random ids can (rarely).</summary>
    public sealed class NadeIds
    {
        int next;
        public NadeIds(int start = 1) { next = start; }
        public string Next()
        {
            const string digits = "0123456789abcdefghijklmnopqrstuvwxyz";
            int v = next++; var sb = new StringBuilder();
            do { sb.Insert(0, digits[v % 36]); v /= 36; } while (v > 0);
            return "n" + sb.ToString();
        }
    }
}
