using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Net
{
    /// <summary>Mode kinds (modes.js MODES[].kind): dm = kills score for the team, solo = free for all, rounds = elimination-style
    /// rounds (Search &amp; Destroy is rounds + bomb), dom = domination, ctf = capture the flag, training = no score, no end.</summary>
    public enum ModeKind { Dm, Solo, Rounds, Dom, Ctf, Training }

    /// <summary>One row of the web game's MODES table.</summary>
    public sealed class ModeDef
    {
        public string Id, Name; public ModeKind Kind; public bool Bomb;
        public int PerTeam, ScoreLimit, TimeLimit, RoundsToWin, RoundTime, Respawn;
        /// <summary>What the objective HUD shows (mpobj.js build: bomb ? 'snd' : kind).</summary>
        public string HudKind => Bomb ? "snd" : NetModes.KindId(Kind);
    }

    /// <summary>A 2D point on the arena ground (web / island coordinates; Unity goes through IslandTerrain.ToWorld).</summary>
    public readonly struct ArenaPoint
    {
        public readonly string Id; public readonly double X, Z;
        public ArenaPoint(string id, double x, double z) { Id = id; X = x; Z = z; }
    }

    /// <summary>C# mirror of apps/special-soldier/src/net/modes.js (MODES, RULE_LIMITS, SND, DOM, CTF) and the authority.js
    /// constants a client needs. Kept equal by NetProtocolTests against the generated NetFixture.Tables.</summary>
    public static class NetModes
    {
        public static readonly string[] Teams = { "blue", "red" };
        public const string Ffa = "ffa", Draw = "draw";
        public static readonly IReadOnlyDictionary<string, string> TeamName = new Dictionary<string, string> { ["blue"] = "SQUAD 07", ["red"] = "BLACK COBRA" };

        // authority.js
        public const int MaxHp = 100, RespawnS = 4, NadesPerLife = 2;
        public const double SpawnProtectS = 2;
        // modes.js
        public const double RoundGapS = 4, AssistMin = 20, AssistWindowS = 10;

        public static readonly IReadOnlyDictionary<string, ModeDef> All = new Dictionary<string, ModeDef>
        {
            ["duel"] = new ModeDef { Id = "duel", Name = "1v1 DUEL", Kind = ModeKind.Dm, PerTeam = 1, ScoreLimit = 7, TimeLimit = 300 },
            ["tdm"] = new ModeDef { Id = "tdm", Name = "TEAM DEATHMATCH", Kind = ModeKind.Dm, PerTeam = 15, ScoreLimit = 50, TimeLimit = 600 },
            ["ffa"] = new ModeDef { Id = "ffa", Name = "FREE FOR ALL", Kind = ModeKind.Solo, PerTeam = 16, ScoreLimit = 25, TimeLimit = 600 },
            ["elim"] = new ModeDef { Id = "elim", Name = "ELIMINATION", Kind = ModeKind.Rounds, PerTeam = 8, RoundsToWin = 5, RoundTime = 120, TimeLimit = 0 },
            ["snd"] = new ModeDef { Id = "snd", Name = "SEARCH & DESTROY", Kind = ModeKind.Rounds, Bomb = true, PerTeam = 8, RoundsToWin = 6, RoundTime = 110, TimeLimit = 0 },
            ["dom"] = new ModeDef { Id = "dom", Name = "DOMINATION", Kind = ModeKind.Dom, PerTeam = 15, ScoreLimit = 150, TimeLimit = 600 },
            ["ctf"] = new ModeDef { Id = "ctf", Name = "CAPTURE THE FLAG", Kind = ModeKind.Ctf, PerTeam = 15, ScoreLimit = 3, TimeLimit = 600 },
            ["training"] = new ModeDef { Id = "training", Name = "TRAINING", Kind = ModeKind.Training, PerTeam = 15, ScoreLimit = 0, TimeLimit = 0, Respawn = 1 },
        };

        /// <summary>Custom room rules the leader may set in the lobby, with their allowed range (the server clamps; clients may pre-clamp for the UI).</summary>
        public static readonly IReadOnlyDictionary<string, (int lo, int hi)> RuleLimits = new Dictionary<string, (int, int)>
        {
            ["scoreLimit"] = (1, 500), ["timeLimit"] = (0, 3600), ["roundsToWin"] = (1, 15), ["roundTime"] = (30, 600), ["respawn"] = (1, 15), ["perTeam"] = (1, 16),
        };

        // Search & Destroy: red attacks, blue defends.
        public const string SndAttack = "red", SndDefend = "blue";
        public static readonly ArenaPoint[] SndSites = { new ArenaPoint("A", -60, -52), new ArenaPoint("B", 60, -52) };
        public const double SndRadius = 4, SndPlant = 3, SndDefuse = 6, SndFuse = 40, SndBlastR = 12, SndBlastDmg = 300, SndMoveLimit = 1.5;
        // Domination
        public static readonly ArenaPoint[] DomPoints = { new ArenaPoint("A", -70, -98), new ArenaPoint("B", 0, -98), new ArenaPoint("C", 70, -98) };
        public const double DomRadius = 7, DomCapture = 5, DomPerSecond = 1;
        // Capture the flag
        public static readonly IReadOnlyDictionary<string, ArenaPoint> CtfBases = new Dictionary<string, ArenaPoint> { ["blue"] = new ArenaPoint("blue", 0, -22), ["red"] = new ArenaPoint("red", 0, -174) };
        public const double CtfRadius = 3, CtfReturnS = 20;

        public static ModeDef Get(string mode) => mode != null && All.TryGetValue(mode, out var m) ? m : null;

        public static string KindId(ModeKind k) => k switch
        {
            ModeKind.Dm => "dm", ModeKind.Solo => "solo", ModeKind.Rounds => "rounds", ModeKind.Dom => "dom", ModeKind.Ctf => "ctf", _ => "training",
        };

        public static bool TryParseKind(string s, out ModeKind kind)
        {
            switch (s)
            {
                case "dm": kind = ModeKind.Dm; return true;
                case "solo": kind = ModeKind.Solo; return true;
                case "rounds": kind = ModeKind.Rounds; return true;
                case "dom": kind = ModeKind.Dom; return true;
                case "ctf": kind = ModeKind.Ctf; return true;
                case "training": kind = ModeKind.Training; return true;
                default: kind = ModeKind.Dm; return false;
            }
        }

        public static string OtherTeam(string team) => team == "blue" ? "red" : "blue";
        public static bool IsTeam(string s) => s == "blue" || s == "red";
    }
}
