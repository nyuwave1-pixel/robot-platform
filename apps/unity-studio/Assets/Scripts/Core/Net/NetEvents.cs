using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Net
{
    /// <summary>Team score { blue, red }. Free for all leaves it at 0:0 (players' kills decide).</summary>
    public readonly struct TeamScore : IEquatable<TeamScore>
    {
        public readonly int Blue, Red;
        public TeamScore(int blue, int red) { Blue = blue; Red = red; }
        public int Of(string team) => team == "blue" ? Blue : team == "red" ? Red : 0;
        internal static TeamScore From(JsonObject o) => o == null ? default : new TeamScore(o.Int("blue"), o.Int("red"));
        public bool Equals(TeamScore o) => Blue == o.Blue && Red == o.Red;
        public override bool Equals(object obj) => obj is TeamScore o && Equals(o);
        public override int GetHashCode() => Blue * 397 ^ Red;
        public override string ToString() => Blue + ":" + Red;
    }

    /// <summary>The effective rules of the room (authority.js rulesView): the mode's table row with the custom rules on top.</summary>
    public sealed class RulesView
    {
        public ModeKind Kind; public string KindId;
        public int PerTeam, ScoreLimit, TimeLimit, RoundsToWin, RoundTime, Respawn; public bool Custom;
        internal static RulesView From(JsonObject o)
        {
            if (o == null) return null;
            var r = new RulesView { KindId = o.Str("kind"), PerTeam = o.Int("perTeam"), ScoreLimit = o.Int("scoreLimit"), TimeLimit = o.Int("timeLimit"),
                RoundsToWin = o.Int("roundsToWin"), RoundTime = o.Int("roundTime"), Respawn = o.Int("respawn"), Custom = o.Bool("custom") };
            NetModes.TryParseKind(r.KindId, out r.Kind); return r;
        }
    }

    /// <summary>A roster row: i, n, tm ("blue" | "red" | "ffa"), hp, al, k, d, a.</summary>
    public sealed class RosterPlayer
    {
        public string Id, Name, Team; public int Hp, Kills, Deaths, Assists; public bool Alive;
        internal static RosterPlayer From(JsonObject o) => new RosterPlayer { Id = o.Str("i"), Name = o.Str("n", "?"), Team = o.Str("tm"), Hp = o.Int("hp"), Alive = o.Bool("al"), Kills = o.Int("k"), Deaths = o.Int("d"), Assists = o.Int("a") };
    }

    /// <summary>End-of-match scoreboard row (board(): sorted by kills, then fewer deaths).</summary>
    public sealed class BoardRow
    {
        public string Id, Name, Team; public int Kills, Deaths, Assists;
        internal static BoardRow From(JsonObject o) => new BoardRow { Id = o.Str("i"), Name = o.Str("n", "?"), Team = o.Str("tm"), Kills = o.Int("k"), Deaths = o.Int("d"), Assists = o.Int("a") };
    }

    /// <summary>Planted bomb (S&amp;D). Left = fuse seconds left (roster snapshot only; the 'plant' event carries the full fuse).</summary>
    public sealed class BombState { public string Site; public double X, Z, Left; }
    /// <summary>Domination point: owner and the team capturing it (by) with progress 0..1.</summary>
    public sealed class DomPointState { public string Id, Owner, By; public double Progress; }
    /// <summary>CTF flag: state "base" | "carried" | "dropped"; carrier = player id while carried.</summary>
    public sealed class FlagState { public string Team, State, Carrier; public double X, Z; }

    /// <summary>The roster's "obj" field, whose shape depends on the mode: S&amp;D → planted bomb object or null; dom → point array;
    /// ctf → flag array; other modes → null.</summary>
    public sealed class ObjectiveSnapshot
    {
        public BombState Bomb; public DomPointState[] Points; public FlagState[] Flags;
        internal static ObjectiveSnapshot From(object v)
        {
            if (v is JsonObject o && o.Has("site")) return new ObjectiveSnapshot { Bomb = new BombState { Site = o.Str("site"), X = o.Num("x"), Z = o.Num("z"), Left = o.Num("left") } };
            if (!(v is List<object> list)) return null;
            var s = new ObjectiveSnapshot(); var pts = new List<DomPointState>(); var flags = new List<FlagState>();
            foreach (var e in list)
            {
                if (!(e is JsonObject x)) continue;
                if (x.Has("state")) flags.Add(NetEvents.Flag(x)); else if (x.Has("id")) pts.Add(NetEvents.Point(x));
            }
            if (pts.Count > 0) s.Points = pts.ToArray();
            if (flags.Count > 0) s.Flags = flags.ToArray();
            return s;
        }
    }

    /// <summary>One snapshot row (mp-server.mjs pack): [id, x, y, z, yaw, pitch, stance, weapon, alive, shots?]. Also built from a
    /// raw 'st' relay in browser-hosted rooms.</summary>
    public sealed class SnapRow
    {
        public string Id, Weapon; public double X, Y, Z, Yaw, Pitch; public int Stance;
        /// <summary>1 = alive, 0 = dead, null = not reported (a client that left the field out).</summary>
        public int? Alive;
        /// <summary>[ox, oy, oz, dx, dy, dz] per shot since the last row, or null.</summary>
        public double[][] Shots;
    }

    public abstract class NetEvent
    {
        /// <summary>The message kind ('k').</summary>
        public string Kind;
        /// <summary>The parsed message, for fields this model does not map.</summary>
        public JsonObject Raw;
    }

    public sealed class RosterEvent : NetEvent
    {
        public string Mode, Phase; public double EndsAt, Left; public TeamScore Score; public RulesView Rules;
        /// <summary>The leader's custom rules only (cleanRules output), e.g. { scoreLimit: 500 }.</summary>
        public Dictionary<string, int> Custom = new Dictionary<string, int>();
        /// <summary>Round modes while live: round number, whether it is decided, seconds left (rounded); otherwise null.</summary>
        public int? RoundN; public bool RoundOver; public double RoundLeft;
        public ObjectiveSnapshot Obj; public int[] Broken = Array.Empty<int>(); public RosterPlayer[] Players = Array.Empty<RosterPlayer>();
    }
    /// <summary>Match start. Left = match clock in seconds (0 = no clock). EndsAt is on the Authority's clock — use Left.</summary>
    public sealed class StartEvent : NetEvent { public string Mode; public double EndsAt, Left; public RulesView Rules; }
    public sealed class SpawnEvent : NetEvent { public string Id; public double X, Z, Yaw; }
    /// <summary>Damage dealt: victim Id, attacker By, the victim's health after it (a living player never shows 0), zone
    /// ("head" | "torso" | "limb" for bullets, "nade" for grenades, "boom" for barrels / vehicles / the bomb), and where it came from.</summary>
    public sealed class DamageEvent : NetEvent { public string Id, By, Zone; public int Hp; public double Damage, FromX, FromZ; }
    /// <summary>A kill. By == Id: own grenade / blast (a death, no kill). Respawn 0 = out until the next round.</summary>
    public sealed class KillEvent : NetEvent
    {
        public string By, Id, Zone; public string[] Assists = Array.Empty<string>(); public TeamScore Score; public double Respawn;
        public bool SelfKill => By == Id;
        public bool OutUntilNextRound => Respawn <= 0;
    }
    /// <summary>Match over. Winner: "blue" | "red" | "draw" in team modes, a player id (or "draw") in free for all.</summary>
    public sealed class EndEvent : NetEvent
    {
        public string Winner; public TeamScore Score; public BoardRow[] Board = Array.Empty<BoardRow>();
        public bool IsDraw => Winner == NetModes.Draw;
    }
    /// <summary>Round start (N, Left) or end (N, Winner "blue" | "red" | "draw", Why eliminated / wipe / time / defused / detonated).</summary>
    public sealed class RoundEvent : NetEvent
    {
        public string Phase; public int N; public double EndsAt, Left; public string Winner, Why; public TeamScore Score;
        public bool IsStart => Phase == "start";
        public bool IsEnd => Phase == "end";
    }

    public enum ObjKind { Unknown, Use, Cancel, Plant, Defuse, Detonate, Cap, Dom, Flag, Return, Capture }

    /// <summary>An objective event ('obj'); which fields are set depends on <see cref="Type"/>:
    /// use: PlayerId, What ("plant" | "defuse"), Site, Duration · cancel: PlayerId · plant: PlayerId, Site, X, Z, Fuse ·
    /// defuse: PlayerId, Site · detonate: Site, X, Z · cap: PointId, Team · dom: Points · flag: Team (flag's team), State, Carrier, X, Z ·
    /// return: Team, PlayerId · capture: Team (scoring team), PlayerId, Score.</summary>
    public sealed class ObjEvent : NetEvent
    {
        public ObjKind Type; public string T;
        public string PlayerId, What, Site, PointId, Team, State, Carrier;
        public double Duration, Fuse, X, Z; public DomPointState[] Points; public TeamScore? Score;
    }
    public sealed class ScoreEvent : NetEvent { public TeamScore Score; }
    /// <summary>A prop broke (claimed first by player By). The Authority sends each index once per match.</summary>
    public sealed class PropEvent : NetEvent { public string By; public int Idx; }
    /// <summary>A grenade the Authority accepted went off (thrower By). The web client draws grenades from the 'nade' relay instead.</summary>
    public sealed class BoomEvent : NetEvent { public string By; public double X, Y, Z; }
    public sealed class LeftEvent : NetEvent { public string Id; }
    /// <summary>No slot for player Id (both teams / the FFA room full).</summary>
    public sealed class FullEvent : NetEvent { public string Id; }
    /// <summary>A claim by player Id was refused (Why: "spawn protection", "wall", "unknown grenade", …). Broadcast to everyone.</summary>
    public sealed class RejectEvent : NetEvent { public string Id, Why; }
    /// <summary>Dedicated server: who is connected and who leads (mode / rules / start / reset).</summary>
    public sealed class PeersEvent : NetEvent { public string[] Ids = Array.Empty<string>(); public string Leader; }
    public sealed class SnapEvent : NetEvent { public SnapRow[] Rows = Array.Empty<SnapRow>(); }
    /// <summary>A raw 'st' relay (browser-hosted rooms send positions peer to peer instead of 'snap').</summary>
    public sealed class StateEvent : NetEvent { public SnapRow Row; }
    /// <summary>Another player's grenade throw (visual only: simulate it locally; damage comes from 'dmg').</summary>
    public sealed class NadeEvent : NetEvent { public string From, Id; public double[] P, V; }
    public sealed class ChatEvent : NetEvent { public string From, Text; }
    /// <summary>Synthesised by a transport when the socket closes (never sent by the server).</summary>
    public sealed class DisconnectedEvent : NetEvent { }
    /// <summary>A kind this client does not know. Kept, never thrown on.</summary>
    public sealed class UnknownEvent : NetEvent { }

    /// <summary>Server → client parsing. Unwraps the browser-host wrapper {k:'ev', e:{…}}. Never throws: malformed JSON or a
    /// non-object gives null, an unknown kind gives <see cref="UnknownEvent"/>, wrong field types give defaults.</summary>
    public static class NetEvents
    {
        public static NetEvent Parse(string json) => MiniJson.TryParse(json, out var v) && v is JsonObject o ? From(o) : null;

        public static NetEvent From(JsonObject o)
        {
            if (o == null) return null;
            string k = o.Str("k");
            if (k == "ev") { var inner = o.Obj("e"); return inner != null ? From(inner) : new UnknownEvent { Kind = k, Raw = o }; }
            NetEvent e;
            try { e = Build(k, o); }
            catch (Exception ex) when (ex is InvalidCastException || ex is NullReferenceException || ex is ArgumentException || ex is OverflowException) { e = null; } // a malformed field never takes the client down
            e ??= new UnknownEvent();
            e.Kind = k; e.Raw = o; return e;
        }

        static NetEvent Build(string k, JsonObject o)
        {
            switch (k)
            {
                case "roster":
                {
                    var r = new RosterEvent { Mode = o.Str("mode"), Phase = o.Str("phase"), EndsAt = o.Num("endsAt"), Left = o.Num("left"), Score = TeamScore.From(o.Obj("score")), Rules = RulesView.From(o.Obj("rules")), Obj = ObjectiveSnapshot.From(o["obj"]) };
                    var c = o.Obj("custom"); if (c != null) foreach (var kv in c) if (kv.Value is double d) r.Custom[kv.Key] = (int)Math.Round(d);
                    var rd = o.Obj("round"); if (rd != null) { r.RoundN = rd.Int("n"); r.RoundOver = rd.Bool("over"); r.RoundLeft = rd.Num("left"); }
                    r.Broken = Ints(o.Arr("broken"));
                    var ps = new List<RosterPlayer>(); foreach (var p in Objs(o.Arr("players"))) ps.Add(RosterPlayer.From(p)); r.Players = ps.ToArray();
                    return r;
                }
                case "start": return new StartEvent { Mode = o.Str("mode"), EndsAt = o.Num("endsAt"), Left = o.Num("left"), Rules = RulesView.From(o.Obj("rules")) };
                case "spawn": return new SpawnEvent { Id = o.Str("i"), X = o.Num("x"), Z = o.Num("z"), Yaw = o.Num("yaw") };
                case "dmg": return new DamageEvent { Id = o.Str("i"), By = o.Str("by"), Hp = o.Int("hp"), Zone = o.Str("z"), Damage = o.Num("d"), FromX = o.Num("fx"), FromZ = o.Num("fz") };
                case "kill": return new KillEvent { By = o.Str("by"), Id = o.Str("i"), Zone = o.Str("z"), Assists = Strs(o.Arr("as")), Score = TeamScore.From(o.Obj("score")), Respawn = o.Num("respawn") };
                case "end":
                {
                    var b = new List<BoardRow>(); foreach (var r in Objs(o.Arr("board"))) b.Add(BoardRow.From(r));
                    return new EndEvent { Winner = o.Str("winner"), Score = TeamScore.From(o.Obj("score")), Board = b.ToArray() };
                }
                case "round": return new RoundEvent { Phase = o.Str("t"), N = o.Int("n"), EndsAt = o.Num("endsAt"), Left = o.Num("left"), Winner = o.Str("winner"), Why = o.Str("why"), Score = TeamScore.From(o.Obj("score")) };
                case "obj": return Obj(o);
                case "score": return new ScoreEvent { Score = TeamScore.From(o.Obj("score")) };
                case "prop": return new PropEvent { By = o.Str("i"), Idx = o.Int("idx", -1) };
                case "boom": return new BoomEvent { By = o.Str("i"), X = o.Num("x"), Y = o.Num("y"), Z = o.Num("z") };
                case "left": return new LeftEvent { Id = o.Str("i") };
                case "full": return new FullEvent { Id = o.Str("i") };
                case "reject": return new RejectEvent { Id = o.Str("i"), Why = o.Str("why") };
                case "peers": return new PeersEvent { Ids = Strs(o.Arr("ids")), Leader = o.Str("leader") };
                case "snap":
                {
                    var rows = new List<SnapRow>(); var s = o.Arr("s");
                    if (s != null) foreach (var x in s) { var row = Row(x as List<object>); if (row != null) rows.Add(row); }
                    return new SnapEvent { Rows = rows.ToArray() };
                }
                case "st":
                {
                    var p = o.Arr("p"); if (p == null || p.Count < 3) return null;
                    return new StateEvent { Row = new SnapRow { Id = o.Str("f"), X = D(p[0]), Y = D(p[1]), Z = D(p[2]), Yaw = o.Num("y"), Pitch = o.Num("pt"), Stance = o.Int("s"), Weapon = o.Str("w"),
                        Alive = o.NumOrNull("a").HasValue ? (int?)o.Int("a") : null, Shots = Shots(o.Arr("sh")) } };
                }
                case "nade": return new NadeEvent { From = o.Str("f"), Id = o.Str("id"), P = Nums(o.Arr("p")), V = Nums(o.Arr("v")) };
                case "chat": return new ChatEvent { From = o.Str("f"), Text = o.Str("t", "") };
                case "disconnected": return new DisconnectedEvent();
                default: return null;
            }
        }

        static ObjEvent Obj(JsonObject o)
        {
            string t = o.Str("t");
            var e = new ObjEvent
            {
                T = t, Type = t switch
                {
                    "use" => ObjKind.Use, "cancel" => ObjKind.Cancel, "plant" => ObjKind.Plant, "defuse" => ObjKind.Defuse, "detonate" => ObjKind.Detonate,
                    "cap" => ObjKind.Cap, "dom" => ObjKind.Dom, "flag" => ObjKind.Flag, "return" => ObjKind.Return, "capture" => ObjKind.Capture, _ => ObjKind.Unknown,
                },
                PlayerId = o.Str("i"), What = o.Str("what"), Site = o.Str("site"), Team = o.Str("team"), State = o.Str("state"), Carrier = o.Str("carrier"),
                Duration = o.Num("dur"), Fuse = o.Num("fuse"), X = o.Num("x"), Z = o.Num("z"),
            };
            if (e.Type == ObjKind.Cap) e.PointId = o.Str("id");
            if (e.Type == ObjKind.Dom) { var pts = new List<DomPointState>(); foreach (var p in Objs(o.Arr("pts"))) pts.Add(Point(p)); e.Points = pts.ToArray(); }
            if (o.Obj("score") != null) e.Score = TeamScore.From(o.Obj("score"));
            return e;
        }

        internal static DomPointState Point(JsonObject p) => new DomPointState { Id = p.Str("id"), Owner = p.Str("owner"), By = p.Str("by"), Progress = p.Num("prog") };
        internal static FlagState Flag(JsonObject f) => new FlagState { Team = f.Str("team"), State = f.Str("state"), Carrier = f.Str("carrier"), X = f.Num("x"), Z = f.Num("z") };

        static SnapRow Row(List<object> r)
        {
            if (r == null || r.Count < 4 || !(r[0] is string id)) return null;
            return new SnapRow
            {
                Id = id, X = D(r[1]), Y = D(r[2]), Z = D(r[3]), Yaw = D(At(r, 4)), Pitch = D(At(r, 5)), Stance = (int)Math.Round(D(At(r, 6))), Weapon = At(r, 7) as string,
                Alive = At(r, 8) is double a ? (int?)(int)Math.Round(a) : null, Shots = Shots(At(r, 9) as List<object>),
            };
        }
        static object At(List<object> l, int i) => i < l.Count ? l[i] : null;
        static double D(object v) => v is double d ? d : 0;
        static double[][] Shots(List<object> sh)
        {
            if (sh == null) return null;
            var list = new List<double[]>(); foreach (var s in sh) { var n = Nums(s as List<object>); if (n != null && n.Length >= 6) list.Add(n); }
            return list.ToArray();
        }
        static double[] Nums(List<object> l) { if (l == null) return null; var a = new double[l.Count]; for (int i = 0; i < a.Length; i++) a[i] = D(l[i]); return a; }
        static int[] Ints(List<object> l) { if (l == null) return Array.Empty<int>(); var a = new List<int>(); foreach (var x in l) if (x is double d) a.Add((int)Math.Round(d)); return a.ToArray(); }
        static string[] Strs(List<object> l) { if (l == null) return Array.Empty<string>(); var a = new List<string>(); foreach (var x in l) if (x is string s) a.Add(s); return a.ToArray(); }
        static IEnumerable<JsonObject> Objs(List<object> l) { if (l == null) yield break; foreach (var x in l) if (x is JsonObject o) yield return o; }
    }
}
