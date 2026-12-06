using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;
using NUnit.Framework;
using SpecialSoldier.Core.Net;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>NetSession (transport + MatchState + Unity coordinates) over a loopback transport, the island ↔ Unity conversions, and a
    /// live test against the real dedicated server (Category "Live": runs only with SS_LIVE_SERVER=ws://localhost:PORT and
    /// `node apps/special-soldier/server/mp-server.mjs` already running).</summary>
    public class NetSessionTests
    {
        const double Eps = 1e-9;
        static JsonObject J(string s) => (JsonObject)MiniJson.Parse(s);
        static List<object> L(JsonObject o, string k) => o.Arr(k);
        static double N(object o) => (double)o;

        static string Roster(string phase, string mode = "duel") =>
            "{\"k\":\"roster\",\"mode\":\"" + mode + "\",\"phase\":\"" + phase + "\",\"endsAt\":0,\"left\":300,\"score\":{\"blue\":0,\"red\":0},\"rules\":null,\"custom\":{},\"round\":null,\"obj\":null,\"broken\":[]," +
            "\"players\":[{\"i\":\"pA\",\"n\":\"ALPHA\",\"tm\":\"blue\",\"hp\":100,\"al\":false,\"k\":0,\"d\":0,\"a\":0},{\"i\":\"pB\",\"n\":\"BRAVO\",\"tm\":\"red\",\"hp\":100,\"al\":false,\"k\":0,\"d\":0,\"a\":0}]}";

        static LocalPlayerSample At(double ix, double iy, double iz, double webYaw = 0, bool alive = true)
        {
            var w = NetCoords.ToUnity(ix, iy, iz);
            return new LocalPlayerSample { X = w.x, Y = w.y, Z = w.z, YawDeg = NetCoords.YawToUnityDeg(webYaw), PitchDeg = 0, Stance = 0, Weapon = "m4", Alive = alive };
        }

        // ------------------------------------------------------------------ coordinates
        [Test]
        public void PositionsRoundTripAndTheBaseFlatIsUnityGround()
        {
            var w = NetCoords.ToUnity(0, 16, -95); Assert.AreEqual((0.0, 0.0, 0.0), w);
            foreach (var (x, y, z) in new[] { (12.5, 17.25, -60.0), (-130.0, 16.0, 2.0), (3.3, -1.0, 400.0) })
            {
                var u = NetCoords.ToUnity(x, y, z); var back = NetCoords.ToIsland(u.x, u.y, u.z);
                Assert.AreEqual(x, back.x, Eps); Assert.AreEqual(y, back.y, Eps); Assert.AreEqual(z, back.z, Eps);
            }
            Assert.AreEqual((1.0, 2.0, -3.0), NetCoords.DirToUnity(1, 2, 3)); Assert.AreEqual((1.0, 2.0, 3.0), NetCoords.DirToIsland(1, 2, -3));
        }

        [Test]
        public void APointAheadOfAWebPlayerIsAheadInUnity()
        {
            foreach (double yaw in new[] { 0, 0.4, 1.2, Math.PI / 2, 2.9, Math.PI, -0.7, -2.2, 7.0 })
                foreach (double pitch in new[] { 0, 0.3, -0.5, 1.2 })
                {
                    var p = (x: 10.0, y: 17.0, z: -60.0); var f = NetCoords.WebLook(yaw, pitch);
                    var q = (x: p.x + 10 * f.x, y: p.y + 10 * f.y, z: p.z + 10 * f.z);                 // 10 m ahead on the island
                    var pu = NetCoords.ToUnity(p.x, p.y, p.z); var qu = NetCoords.ToUnity(q.x, q.y, q.z);
                    var look = NetCoords.UnityLook(NetCoords.YawToUnityDeg(yaw), NetCoords.PitchToUnityDeg(pitch));
                    Assert.AreEqual(look.x, (qu.x - pu.x) / 10, 1e-9, $"yaw {yaw} pitch {pitch}");
                    Assert.AreEqual(look.y, (qu.y - pu.y) / 10, 1e-9, $"yaw {yaw} pitch {pitch}");
                    Assert.AreEqual(look.z, (qu.z - pu.z) / 10, 1e-9, $"yaw {yaw} pitch {pitch}");
                    Assert.AreEqual(0, SnapshotBuffer.WrapAngle(yaw - NetCoords.YawToWeb(NetCoords.YawToUnityDeg(yaw))), 1e-9);
                    Assert.AreEqual(pitch, NetCoords.PitchToWeb(NetCoords.PitchToUnityDeg(pitch)), 1e-12);
                }
            Assert.AreEqual(NetCoords.WrapDeg(WebAngles.PlayerYawToWorldDeg(0.8)), NetCoords.YawToUnityDeg(0.8), 1e-9, "same rule as the campaign's player yaw");
        }

        [Test]
        public void ServerSpawnYawFacesTheArenaInUnity()
        {
            // team spawns: blue at the south gate faces north (toward red), red faces south
            var blue = NetCoords.ToUnity(0, 16, -14); var red = NetCoords.ToUnity(0, 16, -182);
            var lb = NetCoords.UnityLook(NetCoords.YawToUnityDeg(0), 0); Assert.Greater(lb.z * (red.z - blue.z), 0, "blue looks toward red");
            var lr = NetCoords.UnityLook(NetCoords.YawToUnityDeg(Math.PI), 0); Assert.Greater(lr.z * (blue.z - red.z), 0, "red looks toward blue");
            // free for all: authority.js turns each spot toward ARENA_MID (0, −98); the fixture's spawn at (−42, −14) yaw −0.4636…
            var s = NetFixture.Ffa.Select(x => NetEvents.Parse(x.json)).OfType<SpawnEvent>().First(e => e.Id == "A");
            var from = NetCoords.ToUnity(s.X, 16, s.Z); var mid = NetCoords.ToUnity(0, 16, -98); var l = NetCoords.UnityLook(NetCoords.YawToUnityDeg(s.Yaw), 0);
            double dx = mid.x - from.x, dz = mid.z - from.z, len = Math.Sqrt(dx * dx + dz * dz);
            Assert.AreEqual(1, (l.x * dx + l.z * dz) / len, 1e-9, "looks exactly at the arena middle");
        }

        // ------------------------------------------------------------------ session over loopback
        [Test]
        public void SessionFlowOverLoopback()
        {
            var t = new LoopbackTransport { AutoOpen = false };
            var s = new NetSession(t, "pA", "ALPHA <1>");
            s.Connect("ws://host:8787/", "abc-1", "blue");
            Assert.AreEqual("ws://host:8787/?room=ABC1&id=pA&name=ALPHA%201&team=blue", t.Url);
            s.SetTeam("red"); Assert.AreEqual(0, t.Sent.Count, "held while connecting"); t.Open(); Assert.AreEqual("{\"k\":\"team\",\"team\":\"red\"}", t.Sent.Single());
            t.ClearSent();

            t.Deliver("{\"k\":\"peers\",\"ids\":[\"pA\",\"pB\"],\"leader\":\"pA\"}"); t.Deliver(Roster("lobby"));
            var ev = s.Update(0.016, 0, At(0, 16, -14)).Select(e => e.Kind).ToList();
            CollectionAssert.AreEqual(new[] { SessionEventKind.Peers, SessionEventKind.Roster }, ev);
            Assert.IsTrue(s.Match.IsLeader); Assert.AreEqual("blue", s.Match.MyTeam);
            s.Update(1, 1, At(0, 16, -14)); Assert.AreEqual(0, t.Sent.Count, "no position reports in the lobby");

            s.SetMode("duel"); s.StartMatch(); Assert.AreEqual(new[] { "{\"k\":\"mode\",\"mode\":\"duel\"}", "{\"k\":\"start\"}" }, t.Sent.ToArray()); t.ClearSent();
            t.Deliver("{\"k\":\"start\",\"mode\":\"duel\",\"endsAt\":5,\"left\":300,\"rules\":{\"kind\":\"dm\",\"perTeam\":1,\"scoreLimit\":7,\"timeLimit\":300,\"roundsToWin\":0,\"roundTime\":0,\"respawn\":4,\"custom\":false}}");
            t.Deliver("{\"k\":\"spawn\",\"i\":\"pA\",\"x\":4.2,\"z\":-14,\"yaw\":0}");
            t.Deliver("{\"k\":\"spawn\",\"i\":\"pB\",\"x\":-3,\"z\":-182,\"yaw\":3.141592653589793}");
            t.Deliver(Roster("live"));
            var frame = s.Update(0.016, 2, At(4.2, 16, -14)).ToList();
            CollectionAssert.AreEqual(new[] { SessionEventKind.Start, SessionEventKind.SpawnMe, SessionEventKind.RemoteSpawn, SessionEventKind.Roster }, frame.Select(e => e.Kind));
            var me = frame[1]; Assert.AreEqual((4.2, 0.0, -81.0, 0.0), (me.X, me.Y, me.Z, me.YawDeg), "island (4.2, −14) → Unity (4.2, 0, −81), facing +z");
            Assert.AreEqual(180, Math.Abs(frame[2].YawDeg), 1e-9);
            Assert.AreEqual(300, s.Match.ClockLeft(2), 1e-9);

            // st at once after the spawn, then 20 Hz
            var st = J(t.Sent.Single()); Assert.AreEqual("st", st.Str("k"));
            CollectionAssert.AreEqual(new[] { 4.2, 16, -14 }, L(st, "p").Select(N)); Assert.AreEqual(0, st.Num("y")); Assert.AreEqual(1, st.Int("a"));
            t.ClearSent();
            double now = 2; for (int i = 0; i < 60; i++) s.Update(1 / 60.0, now += 1 / 60.0, At(4.2, 16, -14));
            Assert.AreEqual(20, t.Sent.Count, 1, "about 20 reports per second");
            t.ClearSent();

            // our shots ride along, converted to island coordinates (z flips)
            s.AddShot(1, 1.6, -81, 0, 0, 1);
            var lookUnity = (y: 30.0, p: -10.0);   // turned right 30°, looking 10° up
            var sample = At(4.2, 16, -14); sample.YawDeg = lookUnity.y; sample.PitchDeg = lookUnity.p; sample.Stance = 1; sample.Weapon = "ak";
            for (int i = 0; i < 4; i++) s.Update(1 / 60.0, now += 1 / 60.0, sample);
            st = J(t.Sent.First(m => m.Contains("\"sh\""))); var sh = (List<object>)L(st, "sh")[0];
            CollectionAssert.AreEqual(new[] { 1, 17.6, -14, 0, 0, -1 }, sh.Select(N));
            Assert.AreEqual(NetMessages.R3(-30 * Math.PI / 180), st.Num("y")); Assert.AreEqual(NetMessages.R3(10 * Math.PI / 180), st.Num("pt"), "looking up = + in the web");
            Assert.AreEqual((1, "ak"), (st.Int("s"), st.Str("w")));
            t.ClearSent();

            // remote B: snapshot rows in island coordinates come out as Unity poses
            for (int i = 0; i < 5; i++) { t.Deliver("{\"k\":\"snap\",\"s\":[[\"pB\",10,16,-50,0.5,-0.2,0,\"m4\",1],[\"pA\",4.2,16,-14,0,0,0,\"m4\",1]]}"); s.Update(0.05, now += 0.05, sample); }
            Assert.IsTrue(s.RemotePose("pB", now, out var rp)); Assert.IsFalse(s.RemotePose("pA", now, out _), "we are not our own remote");
            Assert.AreEqual((10.0, 0.0, -45.0), (rp.X, rp.Y, rp.Z)); Assert.AreEqual(-0.5 * 180 / Math.PI, rp.YawDeg, 1e-9); Assert.AreEqual(0.2 * 180 / Math.PI, rp.PitchDeg, 1e-9);
            t.ClearSent();

            // claims: only living enemies; coordinates converted
            Assert.IsTrue(s.ClaimHit("pB", 33.35, "head", (4.2, 0, -81), (4.2, 1.6, -81), (10, 1.5, -45)));
            Assert.IsFalse(s.ClaimHit("pA", 30, "torso", (0, 0, 0), (0, 1.6, 0), (0, 1, 0)), "not ourselves");
            Assert.IsFalse(s.ClaimHit("nobody", 30, "torso", (0, 0, 0), (0, 1.6, 0), (0, 1, 0)));
            Assert.AreEqual(NetMessages.Hit("pB", 33.35, "head", (4.2, 16, -14), (4.2, 17.6, -14), (10, 17.5, -50)), t.Sent.Single());
            t.ClearSent();
            string id = s.ThrowNade((4.2, 1.6, -81), (0, 4, 12)); Assert.AreEqual("n1", id);
            s.ClaimBoom(id, (4.2, 0.3, -70)); s.ClaimProp(12); s.SetUse(true); s.SetUse(true); s.SetUse(false);
            CollectionAssert.AreEqual(new[]
            {
                NetMessages.Nade("n1", (4.2, 17.6, -14), (0, 4, -12)), NetMessages.Boom("n1", (4.2, 16.3, -25)), NetMessages.Prop(12), NetMessages.Use(true), NetMessages.Use(false),
            }, t.Sent.Where(m => !m.Contains("\"st\"")).ToArray());

            // events about us and from us
            t.Deliver("{\"k\":\"dmg\",\"i\":\"pA\",\"by\":\"pB\",\"hp\":64,\"z\":\"torso\",\"d\":36,\"fx\":10,\"fz\":-50}");
            t.Deliver("{\"k\":\"dmg\",\"i\":\"pB\",\"by\":\"pA\",\"hp\":40,\"z\":\"head\",\"d\":60,\"fx\":4.2,\"fz\":-14}");
            t.Deliver("{\"k\":\"nade\",\"f\":\"pB\",\"id\":\"n7\",\"p\":[10,17,-50],\"v\":[1,2,3]}");
            t.Deliver("{\"k\":\"nade\",\"f\":\"pA\",\"id\":\"n1\",\"p\":[0,0,0],\"v\":[0,0,0]}");
            t.Deliver("{\"k\":\"reject\",\"i\":\"pB\",\"why\":\"wall\"}"); t.Deliver("{\"k\":\"reject\",\"i\":\"pA\",\"why\":\"spawn protection\"}");
            t.Deliver("{\"k\":\"kill\",\"by\":\"pB\",\"i\":\"pA\",\"z\":\"head\",\"as\":[],\"score\":{\"blue\":0,\"red\":1},\"respawn\":4}");
            frame = s.Update(0.016, now += 0.016, sample).ToList();
            CollectionAssert.AreEqual(new[] { SessionEventKind.HurtMe, SessionEventKind.HitConfirm, SessionEventKind.Nade, SessionEventKind.Reject, SessionEventKind.Kill, SessionEventKind.DiedMe }, frame.Select(e => e.Kind));
            Assert.AreEqual((10.0, -45.0), (frame[0].X, frame[0].Z), "damage came from B (Unity)");
            Assert.AreEqual((10.0, 1.0, -45.0, 1.0, 2.0, -3.0), (frame[2].X, frame[2].Y, frame[2].Z, frame[2].VX, frame[2].VY, frame[2].VZ));
            Assert.AreEqual("spawn protection", s.Match.LastReject); Assert.IsFalse(s.Match.MyAlive); Assert.AreEqual(now + 4, s.Match.MyRespawnAt, 1e-9);
            Assert.AreEqual(40, s.Match.Player("pB").Hp);

            // the server drops us
            t.Drop("server gone"); t.ClearSent();
            frame = s.Update(0.1, now += 0.1, sample).ToList();
            Assert.AreEqual(SessionEventKind.Disconnected, frame.Single().Kind); Assert.IsTrue(s.Match.Disconnected); Assert.IsFalse(s.Match.Active);
            s.Update(1, now += 1, sample); s.SetUse(true); Assert.AreEqual(0, t.Sent.Count, "nothing goes out after the drop");
        }

        [Test]
        public void RoomUrlKeepsOnlyTheServerPart()
        {
            Assert.AreEqual("wss://mp.example/?room=R1&id=p&name=N", NetTransport.RoomUrl("wss://mp.example?room=OLD", "R1", "p", "N"));
            Assert.AreEqual("ws://localhost:8787/x/?room=R&id=p&name=N", NetTransport.RoomUrl(" ws://localhost:8787/x ", "R", "p", "N"));
        }

        [Test]
        public void WsTransportReportsARefusedConnectionAsDisconnected()
        {
            var t = new WsTransport(); t.Connect("ws://127.0.0.1:9/?room=X&id=p&name=N"); // port 9 (discard): nothing listens
            var sw = Stopwatch.StartNew(); string msg = null;
            while (sw.Elapsed.TotalSeconds < 10 && !t.TryReceive(out msg)) Thread.Sleep(10);
            Assert.AreEqual(NetTransport.DisconnectedMessage, msg); Assert.AreEqual(NetTransportState.Closed, t.State); Assert.IsNotNull(t.Error);
            Assert.IsFalse(t.TryReceive(out _), "exactly one disconnected message"); t.Send("{}"); t.Close();
        }

        // ------------------------------------------------------------------ live: the real mp-server.mjs
        sealed class LiveClient
        {
            public NetSession S; public LocalPlayerSample Me; public readonly List<SessionEvent> Log = new List<SessionEvent>();
        }

        static void Pump(Stopwatch clock, Func<bool> until, double timeoutS, string what, params LiveClient[] cs)
        {
            double t0 = clock.Elapsed.TotalSeconds, last = t0;
            while (true)
            {
                double now = clock.Elapsed.TotalSeconds;
                foreach (var c in cs) c.Log.AddRange(c.S.Update(now - last, now, c.Me));
                last = now;
                if (until()) return;
                if (now - t0 > timeoutS) Assert.Fail("live: timed out waiting for " + what + "\n" + string.Join("\n", cs.Select(c => c.S.MyId + ": " + string.Join(", ", c.Log.Select(e => e.Kind)) + " err=" + c.S.Transport.Error)));
                Thread.Sleep(10);
            }
        }

        [Test, Category("Live")]
        public void LiveDuelOnTheDedicatedServer()
        {
            string server = Environment.GetEnvironmentVariable("SS_LIVE_SERVER");
            if (string.IsNullOrEmpty(server)) Assert.Ignore("set SS_LIVE_SERVER=ws://localhost:PORT with apps/special-soldier/server/mp-server.mjs running");
            string room = "UL" + Guid.NewGuid().ToString("N").Substring(0, 6).ToUpperInvariant(), tag = Guid.NewGuid().ToString("N").Substring(0, 5);
            var clock = Stopwatch.StartNew();
            // A stands at island (0, 16, −60) looking toward −z; B 6 m in front of it at (0, 16, −66): open ground, no walls between (colliders.json)
            var a = new LiveClient { S = new NetSession(new WsTransport(), "uA" + tag, "UNITY A"), Me = At(0, 16, -60, 0) };
            var b = new LiveClient { S = new NetSession(new WsTransport(), "uB" + tag, "UNITY B"), Me = At(0, 16, -66, Math.PI) };
            try
            {
                a.S.Connect(server, room);
                Pump(clock, () => a.S.Match.IsLeader, 8, "A connected and leading", a);
                b.S.Connect(server, room);
                Pump(clock, () => a.S.Match.Players.Count == 2 && b.S.Match.Players.Count == 2, 8, "both in the roster", a, b);
                Assert.AreNotEqual(a.S.Match.MyTeam, b.S.Match.MyTeam, "opposite teams");

                a.S.SetMode("duel");
                Pump(clock, () => a.S.Match.Mode == "duel" && b.S.Match.Mode == "duel", 5, "mode duel", a, b);
                b.S.StartMatch(); // not the leader: ignored by the server
                a.S.StartMatch();
                Pump(clock, () => a.S.Match.MySpawn != null && b.S.Match.MySpawn != null, 5, "both spawned", a, b);
                Assert.IsTrue(a.S.Match.Active && b.S.Match.Active);
                Assert.IsTrue(a.Log.Any(e => e.Kind == SessionEventKind.SpawnMe) && b.Log.Any(e => e.Kind == SessionEventKind.SpawnMe));

                // wait out spawn protection (2 s) while both report their positions; B sees A through snapshots
                double spawned = clock.Elapsed.TotalSeconds;
                Pump(clock, () => clock.Elapsed.TotalSeconds - spawned > NetModes.SpawnProtectS + 1, 6, "spawn protection", a, b);
                Assert.Greater(a.S.SentStates, 20); Assert.Greater(b.S.SentStates, 20);
                Assert.IsTrue(b.S.RemotePose(a.S.MyId, clock.Elapsed.TotalSeconds, out var seen), "B draws A");
                Assert.AreEqual((a.Me.X, a.Me.Y, a.Me.Z), (Math.Round(seen.X, 2), Math.Round(seen.Y, 2), Math.Round(seen.Z, 2)), "A where A said it is");
                Assert.AreEqual(0, NetCoords.WrapDeg(seen.YawDeg), 1e-6, "A faces B: web yaw 0 → Unity 0 (+z), and B is at +z of A");
                Assert.IsTrue(a.S.Match.IsTargetId(b.S.MyId));

                // A shoots B in the chest: feet, eye 1.6 m up, impact 1.2 m up on B (Unity coordinates; the session converts)
                var eye = (a.Me.X, a.Me.Y + 1.6, a.Me.Z); var impact = (b.Me.X, b.Me.Y + 1.2, b.Me.Z);
                Assert.IsTrue(a.S.ClaimHit(b.S.MyId, 30, "torso", (a.Me.X, a.Me.Y, a.Me.Z), eye, impact));
                Pump(clock, () => b.Log.Any(e => e.Kind == SessionEventKind.HurtMe) && a.Log.Any(e => e.Kind == SessionEventKind.HitConfirm), 5, "B hurt by A", a, b);
                var hurt = (DamageEvent)b.Log.First(e => e.Kind == SessionEventKind.HurtMe).Event;
                Assert.AreEqual((a.S.MyId, 70, 30.0, "torso"), (hurt.By, hurt.Hp, hurt.Damage, hurt.Zone));
                Assert.AreEqual(70, b.S.Match.MyHp); Assert.AreEqual(70, a.S.Match.Player(b.S.MyId).Hp);
                var from = b.Log.First(e => e.Kind == SessionEventKind.HurtMe); Assert.AreEqual((a.Me.X, a.Me.Z), (Math.Round(from.X, 2), Math.Round(from.Z, 2)), "hit came from A (Unity)");

                // a claim through a body that is not there is refused by the strict server
                Assert.IsTrue(a.S.ClaimHit(b.S.MyId, 30, "torso", (a.Me.X, a.Me.Y, a.Me.Z), eye, (b.Me.X + 6, b.Me.Y + 1.2, b.Me.Z)));
                Pump(clock, () => a.S.Match.LastReject != null, 5, "reject", a, b);
                Assert.AreEqual("not on target", a.S.Match.LastReject); Assert.AreEqual(70, b.S.Match.MyHp);
                TestContext.WriteLine($"live: room {room}, A sent {a.S.SentStates} st / got {a.S.Received}, B sent {b.S.SentStates} st / got {b.S.Received}, B hp {b.S.Match.MyHp}, reject '{a.S.Match.LastReject}'");
            }
            finally
            {
                b.S.Leave();
                Pump(clock, () => b.S.Match.Disconnected && a.S.Match.Player(b.S.MyId) == null, 5, "B gone", a, b);
                a.S.Leave();
            }
        }
    }
}
