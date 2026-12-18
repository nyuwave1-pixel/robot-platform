using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Net
{
    /// <summary>The local player as the game sees it this frame, in Unity world coordinates.</summary>
    public struct LocalPlayerSample
    {
        /// <summary>Feet position (PlayerMotor transform), Unity world.</summary>
        public double X, Y, Z;
        /// <summary>Unity euler y of the body (degrees) and the camera pitch (PlayerMotor.Pitch, degrees, + = down).</summary>
        public double YawDeg, PitchDeg;
        /// <summary>0 standing, 1 crouched (the web player's stance index).</summary>
        public int Stance;
        /// <summary>WeaponTable key ("m4", "ak", …).</summary>
        public string Weapon;
        public bool Alive;
    }

    /// <summary>A remote player's pose to draw, Unity world (feet position, model euler y, camera pitch).</summary>
    public struct RemotePoseUnity
    {
        public double X, Y, Z, YawDeg, PitchDeg; public int Stance;
    }

    public enum SessionEventKind
    {
        Roster, Start, SpawnMe, RemoteSpawn, HurtMe, HitConfirm, Damage, Kill, DiedMe, Round, Objective, Score, End,
        Prop, Boom, Nade, Left, Reject, Full, Chat, Peers, Disconnected,
    }

    /// <summary>Something the runtime should react to, produced after <see cref="MatchState"/> applied the event. Positions are already
    /// Unity world: spawn point (X, Z — the runtime finds the ground height; Y is the island height converted, 0 = base flat),
    /// damage source, explosion point, grenade throw point and velocity (VX, VY, VZ).</summary>
    public struct SessionEvent
    {
        public SessionEventKind Kind; public NetEvent Event;
        public double X, Y, Z, YawDeg, VX, VY, VZ;
    }

    /// <summary>Glue between a transport, the match model and the game, run on the main thread once per frame:
    /// <see cref="Update"/> drains received messages into <see cref="Match"/> (remote interpolation buffers included), turns them
    /// into <see cref="SessionEvent"/>s, and sends our 'st' at <see cref="SendHz"/> while a match is on (mp.js: 20 Hz on the
    /// dedicated server). Claims (hit, grenade, prop, use) and leader commands go out through <see cref="NetMessages"/>.
    /// The game converts nothing itself: everything in and out is Unity world coordinates.</summary>
    public sealed class NetSession
    {
        public readonly INetTransport Transport;
        public readonly MatchState Match;
        public readonly string MyId, Name;
        /// <summary>Position reports per second (transport.js WsTransport.sendHz = 20).</summary>
        public double SendHz = 20;
        public int SentStates { get; private set; }
        public int Received { get; private set; }

        readonly List<SessionEvent> events = new List<SessionEvent>();
        readonly List<ShotReport> shots = new List<ShotReport>();
        readonly NadeIds nadeIds = new NadeIds();
        double sendT; bool useHeld;

        public NetSession(INetTransport transport, string myId, string name)
        {
            Transport = transport ?? throw new ArgumentNullException(nameof(transport));
            MyId = myId; Name = NetMessages.CleanName(name) ?? "OPERATOR"; Match = new MatchState(myId);
        }

        /// <summary>Join a room on the dedicated server ("ws://host:8787"). team: preferred "blue" / "red" (optional).</summary>
        public void Connect(string server, string room, string team = null) =>
            Transport.Connect(NetTransport.RoomUrl(server, NetMessages.NormalizeRoom(room) ?? "PUBLIC", MyId, Name, team));

        public bool Connected => Transport.State == NetTransportState.Open;

        /// <summary>Per frame: receive, apply, report. Returns this frame's events (the list is reused next frame).</summary>
        public IReadOnlyList<SessionEvent> Update(double dt, double now, LocalPlayerSample me)
        {
            events.Clear();
            while (Transport.TryReceive(out var text))
            {
                Received++;
                var e = NetEvents.Parse(text); if (e == null) continue;
                Match.Apply(e, now);
                Translate(e);
            }
            if (Match.Active && Transport.State == NetTransportState.Open)
            {
                sendT -= dt;
                if (sendT <= 0)
                {
                    // keep the remainder: mp.js resets to 1/sendHz, which at 60 fps waits 4 frames (15 Hz) instead of 3 (20 Hz)
                    double interval = 1.0 / Math.Max(1, SendHz); sendT = Math.Max(sendT + interval, 0);
                    var p = NetCoords.ToIsland(me.X, me.Y, me.Z);
                    Transport.Send(NetMessages.State(p.x, p.y, p.z, NetCoords.YawToWeb(me.YawDeg), NetCoords.PitchToWeb(me.PitchDeg), me.Stance, me.Weapon, me.Alive, shots));
                    shots.Clear(); SentStates++;
                }
            }
            else shots.Clear();
            return events;
        }

        void Translate(NetEvent e)
        {
            switch (e)
            {
                case RosterEvent _: Add(SessionEventKind.Roster, e); break;
                case StartEvent _: Add(SessionEventKind.Start, e); sendT = 0; break;
                case SpawnEvent s:
                {
                    var w = NetCoords.ToUnity(s.X, 16, s.Z); // the Authority sends ground x/z only; 16 m is the base flat → Unity y 0
                    Add(s.Id == MyId ? SessionEventKind.SpawnMe : SessionEventKind.RemoteSpawn, e, w.x, w.y, w.z, NetCoords.YawToUnityDeg(s.Yaw));
                    if (s.Id == MyId) sendT = 0; // report the new position at once
                    break;
                }
                case DamageEvent d:
                {
                    var w = NetCoords.ToUnity(d.FromX, 16, d.FromZ);
                    Add(d.Id == MyId ? SessionEventKind.HurtMe : d.By == MyId ? SessionEventKind.HitConfirm : SessionEventKind.Damage, e, w.x, w.y, w.z);
                    break;
                }
                case KillEvent k: Add(SessionEventKind.Kill, e); if (k.Id == MyId) Add(SessionEventKind.DiedMe, e); break;
                case RoundEvent _: Add(SessionEventKind.Round, e); break;
                case ObjEvent o: { var w = NetCoords.ToUnity(o.X, 16, o.Z); Add(SessionEventKind.Objective, e, w.x, w.y, w.z); break; }
                case ScoreEvent _: Add(SessionEventKind.Score, e); break;
                case EndEvent _: Add(SessionEventKind.End, e); break;
                case PropEvent _: Add(SessionEventKind.Prop, e); break;
                case BoomEvent b: { var w = NetCoords.ToUnity(b.X, b.Y, b.Z); Add(SessionEventKind.Boom, e, w.x, w.y, w.z); break; }
                case NadeEvent n when n.From != MyId && n.P != null && n.P.Length >= 3:
                {
                    var w = NetCoords.ToUnity(n.P[0], n.P[1], n.P[2]); var v = n.V != null && n.V.Length >= 3 ? NetCoords.DirToUnity(n.V[0], n.V[1], n.V[2]) : (x: 0.0, y: 0.0, z: 0.0);
                    events.Add(new SessionEvent { Kind = SessionEventKind.Nade, Event = e, X = w.x, Y = w.y, Z = w.z, VX = v.x, VY = v.y, VZ = v.z });
                    break;
                }
                case LeftEvent _: Add(SessionEventKind.Left, e); break;
                case RejectEvent r when r.Id == MyId: Add(SessionEventKind.Reject, e); break;
                case FullEvent f when f.Id == MyId: Add(SessionEventKind.Full, e); break;
                case ChatEvent _: Add(SessionEventKind.Chat, e); break;
                case PeersEvent _: Add(SessionEventKind.Peers, e); break;
                case DisconnectedEvent _: Add(SessionEventKind.Disconnected, e); break;
            }
        }

        void Add(SessionEventKind k, NetEvent e, double x = 0, double y = 0, double z = 0, double yawDeg = 0) =>
            events.Add(new SessionEvent { Kind = k, Event = e, X = x, Y = y, Z = z, YawDeg = yawDeg });

        /// <summary>Interpolated pose of a remote player at local time now, Unity world.</summary>
        public bool RemotePose(string id, double now, out RemotePoseUnity pose)
        {
            pose = default;
            if (!Match.Sample(id, now, out var p)) return false;
            var w = NetCoords.ToUnity(p.X, p.Y, p.Z);
            pose = new RemotePoseUnity { X = w.x, Y = w.y, Z = w.z, YawDeg = NetCoords.YawToUnityDeg(p.Yaw), PitchDeg = NetCoords.PitchToUnityDeg(p.Pitch), Stance = p.Stance };
            return true;
        }

        // ---------------------------------------------------------------- claims (Unity world in)
        /// <summary>One of our shots, for the others' tracers (visual only; at most 4 ride along per 'st').</summary>
        public void AddShot(double ox, double oy, double oz, double dx, double dy, double dz)
        {
            if (shots.Count >= NetMessages.MaxShotsPerState) return;
            var o = NetCoords.ToIsland(ox, oy, oz); var d = NetCoords.DirToIsland(dx, dy, dz);
            shots.Add(new ShotReport(o.x, o.y, o.z, d.x, d.y, d.z));
        }

        /// <summary>Our bullet hit remote player <paramref name="target"/> at <paramref name="impact"/>. shooter = our feet, eye = camera.
        /// Returns false (nothing sent) when the target cannot be hurt by us (team-mate, dead, unknown).</summary>
        public bool ClaimHit(string target, double damage, string zone, (double x, double y, double z) shooter, (double x, double y, double z) eye, (double x, double y, double z) impact)
        {
            if (!Match.Active || !Match.IsTargetId(target)) return false;
            Transport.Send(NetMessages.Hit(target, damage, zone, NetCoords.ToIsland(shooter.x, shooter.y, shooter.z), NetCoords.ToIsland(eye.x, eye.y, eye.z), NetCoords.ToIsland(impact.x, impact.y, impact.z)));
            return true;
        }

        /// <summary>Our grenade left the hand (throw point and velocity, Unity world). Returns its id for <see cref="ClaimBoom"/>.</summary>
        public string ThrowNade((double x, double y, double z) from, (double x, double y, double z) velocity)
        {
            string id = nadeIds.Next();
            Transport.Send(NetMessages.Nade(id, NetCoords.ToIsland(from.x, from.y, from.z), NetCoords.DirToIsland(velocity.x, velocity.y, velocity.z)));
            return id;
        }
        public void ClaimBoom(string id, (double x, double y, double z) at) => Transport.Send(NetMessages.Boom(id, NetCoords.ToIsland(at.x, at.y, at.z)));
        public void ClaimProp(int idx) => Transport.Send(NetMessages.Prop(idx));
        /// <summary>Interact key state; sent only when it changes (mpobj.js).</summary>
        public void SetUse(bool held) { if (held == useHeld) return; useHeld = held; Transport.Send(NetMessages.Use(held)); }
        public void SetTeam(string team) => Transport.Send(NetMessages.Team(team));
        public void Chat(string text) => Transport.Send(NetMessages.Chat(text));
        // leader only (ignored by the server otherwise)
        public void SetMode(string mode) => Transport.Send(NetMessages.Mode(mode));
        public void SetRules(RulesInput rules) => Transport.Send(NetMessages.Rules(rules));
        public void StartMatch() => Transport.Send(NetMessages.Start());
        public void BackToLobby() => Transport.Send(NetMessages.Reset());
        public void Leave() => Transport.Close();
    }
}
