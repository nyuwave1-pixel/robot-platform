using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Net
{
    /// <summary>A player as this client knows it: the last roster row, updated by spawn / dmg / kill events in between.</summary>
    public sealed class PlayerInfo
    {
        public string Id, Name, Team; public int Hp = NetModes.MaxHp, Kills, Deaths, Assists; public bool Alive;
    }

    /// <summary>A plant / defuse in progress (S&amp;D 'use'). Until = local time it completes if nothing cancels it.</summary>
    public sealed class UseProgress { public string PlayerId, What, Site; public double Until; }

    /// <summary>The planted bomb. EndsAt = local time of the detonation.</summary>
    public sealed class PlantedBomb { public string Site; public double X, Z, EndsAt; }

    public enum MatchOutcome { None, Won, Lost, Draw }

    /// <summary>Client-side match model: applies the Authority's events in order, the way mp.js onEvent / mpobj.js do, and answers
    /// what the HUD and the game need (score, players, my team and life, clocks, objectives, result, who may be shot).
    /// It decides nothing: health, kills, score and objectives only change from server events. Times are local seconds
    /// (the caller's clock, passed to <see cref="Apply"/>); server times (endsAt) are never used, only the 'left' durations.</summary>
    public sealed class MatchState
    {
        public readonly string MyId;
        public MatchState(string myId) { MyId = myId; }

        // ---- room ----
        public string Mode { get; private set; }
        public string Phase { get; private set; } = "lobby";
        public RulesView Rules { get; private set; }
        public Dictionary<string, int> Custom { get; private set; } = new Dictionary<string, int>();
        public string Leader { get; private set; }
        public string[] PeerIds { get; private set; } = Array.Empty<string>();
        public bool RoomFull { get; private set; }
        public bool Disconnected { get; private set; }
        public bool IsLeader => Leader != null && Leader == MyId;

        /// <summary>The mode's table row (null for a mode this build does not know).</summary>
        public ModeDef ModeDef => NetModes.Get(Mode);
        /// <summary>Effective kind: the rules the server sent, else the mode table.</summary>
        public ModeKind Kind => Rules != null && NetModes.TryParseKind(Rules.KindId, out var k) ? k : ModeDef?.Kind ?? ModeKind.Dm;
        public bool IsBombMode => ModeDef?.Bomb ?? false;
        public bool IsFreeForAll => Kind == ModeKind.Solo;

        // ---- match ----
        /// <summary>A match is running on this client (mp.js 'active'): from 'start' / a live roster until 'end' / a lobby roster.</summary>
        public bool Active { get; private set; }
        public TeamScore Score { get; private set; }
        public EndEvent Result { get; private set; }
        public RoundEvent LastRound { get; private set; }
        public string MyTeam { get; private set; }
        public readonly HashSet<int> Broken = new HashSet<int>();
        readonly List<PlayerInfo> players = new List<PlayerInfo>();
        public IReadOnlyList<PlayerInfo> Players => players;
        public PlayerInfo Player(string id) { foreach (var p in players) if (p.Id == id) return p; return null; }

        // ---- me ----
        public bool MyAlive { get; private set; }
        public int MyHp { get; private set; } = NetModes.MaxHp;
        /// <summary>Local time I respawn (0 = not waiting, or waiting for the next round — see <see cref="WaitingForNextRound"/>).</summary>
        public double MyRespawnAt { get; private set; }
        public bool WaitingForNextRound { get; private set; }
        public SpawnEvent MySpawn { get; private set; }
        public string LastReject { get; private set; }
        public int RejectCount { get; private set; }
        public double RespawnLeft(double now) => MyRespawnAt > 0 ? Math.Max(0, MyRespawnAt - now) : 0;

        // ---- clocks ----
        /// <summary>Local time the match clock runs out (0 = no clock).</summary>
        public double MatchEndsAt { get; private set; }
        public int RoundN { get; private set; }
        public bool RoundOver { get; private set; }
        public double RoundEndsAt { get; private set; }
        public bool HasRound => RoundN > 0;
        /// <summary>Seconds the HUD clock shows (mpobj.js clock): the round clock while a round is on, else the match clock; −1 = no clock.</summary>
        public double ClockLeft(double now)
        {
            if (HasRound && !RoundOver) return Math.Max(0, RoundEndsAt - now);
            return MatchEndsAt > 0 ? Math.Max(0, MatchEndsAt - now) : -1;
        }

        // ---- objectives ----
        public PlantedBomb Bomb { get; private set; }
        public DomPointState[] Points { get; private set; }
        public readonly Dictionary<string, FlagState> Flags = new Dictionary<string, FlagState>();
        public readonly Dictionary<string, UseProgress> Uses = new Dictionary<string, UseProgress>();
        public UseProgress MyUse => Uses.TryGetValue(MyId, out var u) ? u : null;

        // ---- other players ----
        public readonly Dictionary<string, RemotePlayer> Remotes = new Dictionary<string, RemotePlayer>();

        /// <summary>Can my bullets hurt a player of remoteTeam? Free for all: everyone else is a target; team modes: the other team
        /// (mp.js hitTest). The Authority checks again — this only decides whether a hit claim is worth sending.</summary>
        public bool IsTarget(string remoteTeam) => MyTeam == NetModes.Ffa || remoteTeam != MyTeam;
        /// <summary>A living remote player my bullets can hurt.</summary>
        public bool IsTargetId(string id) => id != MyId && Remotes.TryGetValue(id, out var r) && r.Alive && IsTarget(r.Team);

        /// <summary>Did I win? FFA: the winner is a player id; team modes: a team (or "draw").</summary>
        public MatchOutcome Outcome
        {
            get
            {
                if (Result == null) return MatchOutcome.None;
                if (Result.IsDraw) return MatchOutcome.Draw;
                return Result.Winner == (IsFreeForAll ? MyId : MyTeam) ? MatchOutcome.Won : MatchOutcome.Lost;
            }
        }

        public string NameOf(string id) { var p = Player(id); return p != null ? p.Name : "?"; }
        public string TeamOf(string id) { if (id == MyId && MyTeam != null) return MyTeam; var p = Player(id); return p?.Team; }

        /// <summary>Interpolated pose of a remote player at local time now.</summary>
        public bool Sample(string id, double now, out RemotePose pose) { pose = default; return Remotes.TryGetValue(id, out var r) && r.Buffer.Sample(now, out pose); }

        /// <summary>Apply one server event received at local time now. Null and unknown events are ignored.</summary>
        public void Apply(NetEvent e, double now)
        {
            switch (e)
            {
                case RosterEvent r: OnRoster(r, now); break;
                case StartEvent s:
                    Mode = s.Mode ?? Mode; if (s.Rules != null) Rules = s.Rules; Phase = "live";
                    MatchEndsAt = s.Left > 0 ? now + s.Left : 0;
                    Begin(true); break;
                case RoundEvent r:
                    Score = r.Score; LastRound = r;
                    if (r.IsStart) { RoundN = r.N; RoundOver = false; RoundEndsAt = now + r.Left; Bomb = null; Uses.Clear(); }
                    else if (r.IsEnd) RoundOver = true;
                    break;
                case ObjEvent o: OnObj(o, now); break;
                case ScoreEvent s: Score = s.Score; break;
                case SpawnEvent s:
                {
                    var p = Player(s.Id); if (p != null) { p.Alive = true; p.Hp = NetModes.MaxHp; }
                    if (s.Id == MyId) { MyAlive = true; MyHp = NetModes.MaxHp; MyRespawnAt = 0; WaitingForNextRound = false; MySpawn = s; }
                    else if (s.Id != null && Remotes.TryGetValue(s.Id, out var rp)) { rp.Alive = true; rp.Buffer.Clear(); rp.SpawnX = s.X; rp.SpawnZ = s.Z; rp.SpawnYaw = s.Yaw; rp.HasSpawn = true; }
                    break;
                }
                case DamageEvent d:
                {
                    var p = Player(d.Id); if (p != null) p.Hp = d.Hp;
                    if (d.Id == MyId && MyAlive) MyHp = d.Hp;
                    break;
                }
                case KillEvent k: OnKill(k, now); break;
                case EndEvent en:
                    Result = en; Score = en.Score; Phase = "ended"; Active = false; Uses.Clear(); break;
                case PropEvent pr: if (pr.Idx >= 0) Broken.Add(pr.Idx); break;
                case LeftEvent l: if (l.Id != null) { Remotes.Remove(l.Id); Uses.Remove(l.Id); players.RemoveAll(p => p.Id == l.Id); } break;
                case FullEvent f: if (f.Id == MyId) RoomFull = true; break;
                case RejectEvent rj: if (rj.Id == MyId) { LastReject = rj.Why; RejectCount++; } break;
                case PeersEvent pe:
                    PeerIds = pe.Ids; Leader = pe.Leader;
                    foreach (var id in new List<string>(Remotes.Keys)) if (Array.IndexOf(pe.Ids, id) < 0) Remotes.Remove(id);
                    break;
                case SnapEvent sn: foreach (var row in sn.Rows) Ingest(row, now); break;
                case StateEvent st: if (st.Row != null) Ingest(st.Row, now); break;
                case DisconnectedEvent _: Disconnected = true; Active = false; break;
            }
        }

        void OnRoster(RosterEvent r, double now)
        {
            Mode = r.Mode ?? Mode; Phase = r.Phase ?? Phase; Score = r.Score; if (r.Rules != null) Rules = r.Rules; Custom = r.Custom;
            players.Clear();
            foreach (var p in r.Players) if (p.Id != null) players.Add(new PlayerInfo { Id = p.Id, Name = p.Name, Team = p.Team, Hp = p.Hp, Alive = p.Alive, Kills = p.Kills, Deaths = p.Deaths, Assists = p.Assists });
            var me = Player(MyId); if (me != null) MyTeam = me.Team;
            foreach (var p in players) if (Remotes.TryGetValue(p.Id, out var rp)) { rp.Name = p.Name; rp.Team = p.Team; }
            if (Phase == "live") MatchEndsAt = r.Left > 0 ? now + r.Left : 0;
            if (Phase == "live" && !Active)
            { // joined mid-match (or a missed 'start'): take the roster's snapshot, like mpobj.js fromRoster
                Begin(false);
                if (me != null) { MyAlive = me.Alive; MyHp = me.Hp; }
                if (r.RoundN.HasValue) { RoundN = r.RoundN.Value; RoundOver = r.RoundOver; RoundEndsAt = now + r.RoundLeft; }
                if (r.Obj != null)
                {
                    if (r.Obj.Bomb != null) Bomb = new PlantedBomb { Site = r.Obj.Bomb.Site, X = r.Obj.Bomb.X, Z = r.Obj.Bomb.Z, EndsAt = now + r.Obj.Bomb.Left };
                    if (r.Obj.Points != null) Points = r.Obj.Points;
                    if (r.Obj.Flags != null) foreach (var f in r.Obj.Flags) Flags[f.Team] = f;
                }
            }
            if (Active) foreach (var b in r.Broken) Broken.Add(b); // catch up on props broken before we joined
            if (Phase == "lobby" && Active) { Active = false; Result = null; }
        }

        /// <summary>mp.js beginMatch: a match starts on this client. fresh = a 'start' event (the Authority's start(): new score, stats and
        /// props); otherwise a live roster (joined mid-match), whose score, stats and broken props are already the current ones.</summary>
        void Begin(bool fresh)
        {
            Active = true; Result = null; LastRound = null;
            RoundN = 0; RoundOver = false; RoundEndsAt = 0; Bomb = null; Points = null; Flags.Clear(); Uses.Clear();
            MyAlive = false; MyRespawnAt = 0; WaitingForNextRound = false; MySpawn = null;
            if (!fresh) return;
            Score = default; Broken.Clear();
            foreach (var p in players) { p.Kills = p.Deaths = p.Assists = 0; p.Alive = false; p.Hp = NetModes.MaxHp; }
        }

        void OnKill(KillEvent k, double now)
        {
            Score = k.Score;
            foreach (var p in players)
            {
                if (p.Id == k.By && k.By != k.Id) p.Kills++;
                if (p.Id == k.Id) { p.Deaths++; p.Alive = false; p.Hp = 0; }
                if (Array.IndexOf(k.Assists, p.Id) >= 0) p.Assists++;
            }
            if (k.Id != null) Uses.Remove(k.Id); // the Authority drops a dead player's plant / defuse without sending 'cancel'
            if (k.Id == MyId) { MyAlive = false; MyHp = 0; MyRespawnAt = k.Respawn > 0 ? now + k.Respawn : 0; WaitingForNextRound = k.Respawn <= 0; }
            else if (k.Id != null && Remotes.TryGetValue(k.Id, out var r)) { r.Alive = false; r.KilledAt = now; }
        }

        void OnObj(ObjEvent o, double now)
        {
            switch (o.Type)
            {
                case ObjKind.Use: if (o.PlayerId != null) Uses[o.PlayerId] = new UseProgress { PlayerId = o.PlayerId, What = o.What, Site = o.Site, Until = now + o.Duration }; break;
                case ObjKind.Cancel: if (o.PlayerId != null) Uses.Remove(o.PlayerId); break;
                case ObjKind.Plant: if (o.PlayerId != null) Uses.Remove(o.PlayerId); Bomb = new PlantedBomb { Site = o.Site, X = o.X, Z = o.Z, EndsAt = now + o.Fuse }; break;
                case ObjKind.Defuse: Uses.Clear(); Bomb = null; break;
                case ObjKind.Detonate: Uses.Clear(); Bomb = null; break;
                case ObjKind.Cap:
                    if (Points != null) foreach (var p in Points) if (p.Id == o.PointId) { p.Owner = o.Team; p.By = null; p.Progress = 0; }
                    break;
                case ObjKind.Dom: if (o.Points != null) Points = o.Points; break;
                case ObjKind.Flag: if (o.Team != null) Flags[o.Team] = new FlagState { Team = o.Team, State = o.State, Carrier = o.Carrier, X = o.X, Z = o.Z }; break;
                case ObjKind.Capture: if (o.Score.HasValue) Score = o.Score.Value; break;
            }
        }

        void Ingest(SnapRow row, double now)
        {
            if (row.Id == null || row.Id == MyId) return;
            if (!Remotes.TryGetValue(row.Id, out var r))
            {
                var info = Player(row.Id);
                r = new RemotePlayer(row.Id) { Name = info?.Name ?? "?", Team = info?.Team ?? "red" }; // mp.js remote(): unknown team draws as red
                Remotes[row.Id] = r;
            }
            r.Ingest(row, now);
        }
    }
}
