using System;
using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Net;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Multiplayer protocol (Core/Net) against the web game's Authority: JSON, client messages, server events, the match
    /// model and snapshot interpolation. Samples come from NetFixture.g.cs (Tools~/gen-net-fixture.mjs runs authority.js and the
    /// real mp-server.mjs).</summary>
    public class NetProtocolTests
    {
        static List<(double t, NetEvent e)> Events((double t, string json)[] seq) => seq.Select(x => (x.t, NetEvents.Parse(x.json))).ToList();
        static string Builder(string name) => NetFixture.Builders.Single(b => b.name == name).json;
        static IEnumerable<string> AllSamples() => NetFixture.Ffa.Concat(NetFixture.Snd).Concat(NetFixture.Ctf).Concat(NetFixture.Dom).Select(x => x.json)
            .Concat(NetFixture.Builders.Select(b => b.json)).Concat(NetFixture.LiveA).Concat(NetFixture.LiveB);

        // ------------------------------------------------------------------ MiniJson
        [Test]
        public void JsonRoundTripIsByteIdenticalToJsonStringify()
        {
            int n = 0;
            foreach (var s in AllSamples()) { Assert.AreEqual(s, MiniJson.Serialize(MiniJson.Parse(s)), s); n++; }
            Assert.Greater(n, 150);
        }

        [Test]
        public void JsonReadsEveryValueKindAndEscape()
        {
            var o = (JsonObject)MiniJson.Parse(" {\"a\" : [1, -2.5e3, true, false, null, {\"b\":{}} , []],\n\"s\":\"q\\\"b\\\\s\\/n\\n\\t\\r\\b\\f\\u00e9\\ud83d\\ude00x\", \"e\":\"\"}\t");
            var a = o.Arr("a");
            Assert.AreEqual(7, a.Count); Assert.AreEqual(1.0, a[0]); Assert.AreEqual(-2500.0, a[1]); Assert.AreEqual(true, a[2]); Assert.AreEqual(false, a[3]); Assert.IsNull(a[4]);
            Assert.IsInstanceOf<JsonObject>(a[5]); Assert.IsInstanceOf<List<object>>(a[6]);
            Assert.AreEqual("q\"b\\s/n\n\t\r\b\fé\U0001F600x", o.Str("s")); Assert.AreEqual("", o.Str("e"));
            Assert.AreEqual(new[] { "a", "s", "e" }, o.Keys.ToArray(), "key order kept");
            // typed getters are lenient
            Assert.AreEqual(7, o.Num("missing", 7)); Assert.AreEqual(0, o.Int("s")); Assert.IsNull(o.Obj("a")); Assert.IsNull(o.Str("a"));
        }

        [Test]
        public void JsonWritesStringsLikeJsonStringify()
        {
            Assert.AreEqual("\"q\\\"b\\\\s/\\n\\t\\r\\b\\f\\u0001\\u001fé中\U0001F600\"", MiniJson.Serialize("q\"b\\s/\n\t\r\b\f\u0001\u001fé中\U0001F600"));
            Assert.AreEqual("\"\\ud800x\\udc00\"", MiniJson.Serialize("\ud800x\udc00"), "lone surrogates escaped (well-formed JSON.stringify)");
            var o = new JsonObject { { "k", "x" }, { "n", null }, { "l", new List<object> { 1, "a", false } }, { "d", new Dictionary<string, object> { ["z"] = 1.5f } } };
            Assert.AreEqual("{\"k\":\"x\",\"n\":null,\"l\":[1,\"a\",false],\"d\":{\"z\":1.5}}", o.ToString());
        }

        [Test]
        public void JsonNumbersMatchJavaScript()
        {
            var cases = new (double v, string js)[]
            {
                (0, "0"), (-0.0, "0"), (100, "100"), (-14, "-14"), (0.1 + 0.2, "0.30000000000000004"), (12.35, "12.35"), (-98.76, "-98.76"),
                (1e21, "1e+21"), (1.5e21, "1.5e+21"), (1e20, "100000000000000000000"), (123456789012345680000.0, "123456789012345680000"),
                (1e-7, "1e-7"), (1.25e-7, "1.25e-7"), (0.000001, "0.000001"), (0.0000015, "0.0000015"), (5e-324, "5e-324"),
                (1.7976931348623157e308, "1.7976931348623157e+308"), (3.141592653589793, "3.141592653589793"), (1796374247.477, "1796374247.477"),
                (double.NaN, "null"), (double.PositiveInfinity, "null"), (1e15 + 0.5, "1000000000000000.5"), (-2.5e-5, "-0.000025"),
            };
            foreach (var (v, js) in cases) Assert.AreEqual(js, MiniJson.FormatNumber(v), v.ToString("R"));
            int n = 0;
            // read with MiniJson (as the game does): Unity's Mono double.Parse can be one unit off (PC 2026-12-10)
            foreach (var js in NetFixture.Numbers) { Assert.AreEqual(js, MiniJson.FormatNumber((double)MiniJson.Parse(js)), js); n++; }
            Assert.Greater(n, 900);
            // JS Math.round: halves go up, not to even
            Assert.AreEqual(3, MiniJson.JsRound(2.5)); Assert.AreEqual(-2, MiniJson.JsRound(-2.5)); Assert.AreEqual(1, MiniJson.JsRound(0.5));
            Assert.AreEqual(0, MiniJson.JsRound(0.49999999999999994), "floor(x + 0.5) would say 1");
            Assert.AreEqual(0.13, NetMessages.R2(0.125)); Assert.AreEqual(-0.12, NetMessages.R2(-0.125));
        }

        [Test]
        public void JsonRejectsMalformedInputWithoutCrashing()
        {
            foreach (var bad in new[] { "", "{", "[1,]", "{\"a\" 1}", "tru", "\"\\x\"", "\"abc", "01", "1.", "-", "1e", "{\"a\":1}x", "\"a\nb\"", "\"\\u12\"", null })
            {
                Assert.IsFalse(MiniJson.TryParse(bad, out var v), bad ?? "null"); Assert.IsNull(v);
                Assert.Throws<FormatException>(() => MiniJson.Parse(bad));
            }
            Assert.IsFalse(MiniJson.TryParse(new string('[', 200) + new string(']', 200), out _), "depth limit");
            Assert.IsTrue(MiniJson.TryParse(new string('[', 60) + new string(']', 60), out _));
        }

        // ------------------------------------------------------------------ NetMessages (client → server)
        [Test]
        public void BuildersMatchTheWebClientByteForByte()
        {
            var shots = new[] { new ShotReport(0.125, -0.125, 1e-9, 0.0005, -0.0005, -0.9999996), new ShotReport(1, 2, 3, 0, 0, -1) };
            Assert.AreEqual(Builder("st"), NetMessages.State(12.345, 3.004999, -98.765, 3.14159265, -0.12345, 1, "ak", true, shots));
            Assert.AreEqual(Builder("st_dead"), NetMessages.State(-0.004, 0, -14, -3.14159, 0, 0, "m4", false));
            Assert.AreEqual(Builder("hit"), NetMessages.Hit("pB", 33.35, "head", (1.005, 0, -20.115), (1.005, 1.62, -20.115), (1.5, 1.7, -36.004)));
            Assert.AreEqual(Builder("hit_noimpact"), NetMessages.Hit("pB", 12, "limb", (1, 0, 2), (1, 1.6, 2), null));
            Assert.AreEqual(Builder("nade"), NetMessages.Nade("n1", (5.001, 1.6, -60), (3.333, 4.5, -12.25)));
            Assert.AreEqual(Builder("boom"), NetMessages.Boom("n1", (11.111, 0.4, -60)));
            Assert.AreEqual(Builder("prop"), NetMessages.Prop(17));
            Assert.AreEqual(Builder("team"), NetMessages.Team("red"));
            Assert.AreEqual(Builder("use_on"), NetMessages.Use(true)); Assert.AreEqual(Builder("use_off"), NetMessages.Use(false));
            Assert.AreEqual(Builder("mode"), NetMessages.Mode("snd"));
            Assert.AreEqual(Builder("start"), NetMessages.Start()); Assert.AreEqual(Builder("reset"), NetMessages.Reset());
            Assert.AreEqual(Builder("rules"), NetMessages.Rules(new RulesInput { ScoreLimit = 9999, TimeLimit = 10 }));
            Assert.AreEqual(Builder("rules_all"), NetMessages.Rules(new RulesInput { ScoreLimit = 30, TimeLimit = 600, RoundsToWin = 4, RoundTime = 90, Respawn = 3, PerTeam = 5 }));
            Assert.AreEqual(Builder("join"), NetMessages.Join("OPERATOR-7Q2"));
            Assert.AreEqual(Builder("join_team"), NetMessages.Join("OP \"Q\"\\", "blue"));
            Assert.AreEqual(Builder("chat"), NetMessages.Chat("gg\nwp \u00e9\u4e2d"));
            Assert.AreEqual(NetFixture.Builders.Length, 18, "every fixture builder is covered above");
        }

        [Test]
        public void StateSendsAtMostFourShotsAndDefaultsTheWeapon()
        {
            var six = Enumerable.Range(0, 6).Select(i => new ShotReport(i, 0, 0, 0, 0, -1)).ToArray();
            var m = (JsonObject)MiniJson.Parse(NetMessages.State(0, 0, 0, 0, 0, 0, null, true, six));
            Assert.AreEqual(NetMessages.MaxShotsPerState, m.Arr("sh").Count); Assert.AreEqual("m4", m.Str("w"));
            Assert.IsFalse(((JsonObject)MiniJson.Parse(NetMessages.State(0, 0, 0, 0, 0, 0, "m4", true, new ShotReport[0]))).Has("sh"), "no empty shot list");
        }

        [Test]
        public void TheServerEchoesOurStateInItsSnapshot()
        { // live run: the st builder output went into mp-server.mjs and came back as a snap row
            var snap = NetFixture.LiveA.Select(NetEvents.Parse).OfType<SnapEvent>().First();
            var row = snap.Rows.Single(r => r.Id == "uA"); // z: JS Math.round(-9876.5) = -9876 (halves go up) → -98.76
            // row.Alive is int?: Unity's NUnit 3.5 compares tuples with Equals, so (…, 1) ≠ (…, (int?)1) there (PC 2026-12-10)
            Assert.AreEqual((12.35, 3.0, -98.76, 3.142, -0.123, 1, "ak", 1), (row.X, row.Y, row.Z, row.Yaw, row.Pitch, row.Stance, row.Weapon, row.Alive ?? -1));
            Assert.AreEqual(2, row.Shots.Length); Assert.AreEqual(new[] { 0.13, -0.12, 0, 0.001, 0, -1 }, row.Shots[0]);
        }

        [Test]
        public void ConnectionHelpersFollowTheWebClient()
        {
            Assert.AreEqual("?room=ABC12&id=p1&name=OP%20ONE", NetMessages.ConnectQuery("ABC12", "p1", "OP ONE"));
            Assert.AreEqual("?room=R&id=p1&name=A%26B&team=red", NetMessages.ConnectQuery("R", "p1", "A&B", "red"));
            Assert.AreEqual("ABCDEF123456", NetMessages.NormalizeRoom("abc-def 123456789")); Assert.IsNull(NetMessages.NormalizeRoom("--"));
            Assert.AreEqual("Op_7 -x", NetMessages.CleanName("Op_7 <-x>!")); Assert.AreEqual(16, NetMessages.CleanName(new string('a', 40)).Length); Assert.IsNull(NetMessages.CleanName("@@"));
            var id = NetMessages.NewPlayerId(new Random(3)); Assert.AreEqual(9, id.Length); StringAssert.StartsWith("p", id);
            var ids = new NadeIds(); var seen = new HashSet<string>(); for (int i = 0; i < 2000; i++) Assert.IsTrue(seen.Add(ids.Next()));
            Assert.AreEqual("n1", new NadeIds().Next()); Assert.AreEqual("n10", new NadeIds(36).Next());
        }

        // ------------------------------------------------------------------ NetEvents (server → client)
        [Test]
        public void EveryRecordedEventParsesToItsType()
        {
            var expected = new Dictionary<string, Type>
            {
                ["roster"] = typeof(RosterEvent), ["start"] = typeof(StartEvent), ["spawn"] = typeof(SpawnEvent), ["dmg"] = typeof(DamageEvent), ["kill"] = typeof(KillEvent),
                ["end"] = typeof(EndEvent), ["round"] = typeof(RoundEvent), ["obj"] = typeof(ObjEvent), ["score"] = typeof(ScoreEvent), ["prop"] = typeof(PropEvent),
                ["boom"] = typeof(BoomEvent), ["left"] = typeof(LeftEvent), ["full"] = typeof(FullEvent), ["reject"] = typeof(RejectEvent), ["peers"] = typeof(PeersEvent),
                ["snap"] = typeof(SnapEvent), ["nade"] = typeof(NadeEvent), ["chat"] = typeof(ChatEvent),
            };
            var seen = new HashSet<string>();
            foreach (var s in NetFixture.Ffa.Concat(NetFixture.Snd).Concat(NetFixture.Ctf).Concat(NetFixture.Dom).Select(x => x.json).Concat(NetFixture.LiveA).Concat(NetFixture.LiveB))
            {
                var e = NetEvents.Parse(s); Assert.IsNotNull(e, s);
                Assert.IsTrue(expected.ContainsKey(e.Kind), "unexpected kind " + e.Kind); Assert.IsInstanceOf(expected[e.Kind], e, s); seen.Add(e.Kind);
                if (e is ObjEvent o) Assert.AreNotEqual(ObjKind.Unknown, o.Type, s);
            }
            CollectionAssert.AreEquivalent(expected.Keys, seen, "the fixture exercises every event kind");
            var objTypes = new HashSet<ObjKind>(NetFixture.Snd.Concat(NetFixture.Ctf).Concat(NetFixture.Dom).Select(x => NetEvents.Parse(x.json)).OfType<ObjEvent>().Select(o => o.Type));
            CollectionAssert.AreEquivalent(Enum.GetValues(typeof(ObjKind)).Cast<ObjKind>().Where(k => k != ObjKind.Unknown), objTypes, "every obj variant");
        }

        [Test]
        public void EventFieldsAreMapped()
        {
            var ffa = Events(NetFixture.Ffa).Select(x => x.e).ToList();
            var kill = ffa.OfType<KillEvent>().First();
            Assert.AreEqual(("A", "B", "head", 4.0), (kill.By, kill.Id, kill.Zone, kill.Respawn)); CollectionAssert.AreEqual(new[] { "C" }, kill.Assists); Assert.IsFalse(kill.SelfKill);
            var nadeDmg = ffa.OfType<DamageEvent>().First(d => d.Zone == "nade"); Assert.AreEqual(("C", "A", 22, 78.0, 14.0, -60.0), (nadeDmg.Id, nadeDmg.By, nadeDmg.Hp, nadeDmg.Damage, nadeDmg.FromX, nadeDmg.FromZ));
            var end = ffa.OfType<EndEvent>().Single(); Assert.AreEqual("A", end.Winner, "free for all: the winner is a player id"); Assert.AreEqual(3, end.Board.Length); Assert.AreEqual(2, end.Board[0].Kills);
            Assert.AreEqual(5, ffa.OfType<PropEvent>().Single().Idx, "a repeated prop claim is not re-broadcast");
            CollectionAssert.AreEqual(new[] { "unknown grenade", "unknown prop", "damage" }, ffa.OfType<RejectEvent>().Select(r => r.Why));
            Assert.AreEqual("D", ffa.OfType<FullEvent>().Single().Id);
            var start = ffa.OfType<StartEvent>().Single(); Assert.AreEqual(("ffa", 600.0, ModeKind.Solo, 2, 3, true), (start.Mode, start.Left, start.Rules.Kind, start.Rules.ScoreLimit, start.Rules.PerTeam, start.Rules.Custom));

            var snd = Events(NetFixture.Snd).Select(x => x.e).ToList();
            var plant = snd.OfType<ObjEvent>().First(o => o.Type == ObjKind.Plant); Assert.AreEqual(("R", "A", -60.0, -52.0, 40.0), (plant.PlayerId, plant.Site, plant.X, plant.Z, plant.Fuse));
            var use = snd.OfType<ObjEvent>().First(o => o.Type == ObjKind.Use); Assert.AreEqual(("plant", "A", 3.0), (use.What, use.Site, use.Duration));
            var ends = snd.OfType<RoundEvent>().Where(r => r.IsEnd).ToList();
            CollectionAssert.AreEqual(new[] { "defused", "detonated", "eliminated" }, ends.Select(r => r.Why)); CollectionAssert.AreEqual(new[] { "blue", "red", "blue" }, ends.Select(r => r.Winner));
            Assert.AreEqual(new TeamScore(2, 1), ends[2].Score);
            var bombKill = snd.OfType<KillEvent>().First(); Assert.IsTrue(bombKill.SelfKill); Assert.IsTrue(bombKill.OutUntilNextRound); Assert.AreEqual("boom", bombKill.Zone);
            var liveRoster = snd.OfType<RosterEvent>().First(r => r.Phase == "live"); Assert.AreEqual(1, liveRoster.RoundN); Assert.IsFalse(liveRoster.RoundOver); Assert.AreEqual(110, liveRoster.RoundLeft);
            Assert.AreEqual(2, liveRoster.Custom["roundsToWin"]); Assert.AreEqual(ModeKind.Rounds, liveRoster.Rules.Kind);

            var ctf = Events(NetFixture.Ctf).Select(x => x.e).ToList();
            var flags = ctf.OfType<ObjEvent>().Where(o => o.Type == ObjKind.Flag).ToList();
            CollectionAssert.AreEqual(new[] { "carried", "dropped", "base", "carried", "base" }, flags.Select(f => f.State));
            Assert.AreEqual(("red", "A"), (flags[0].Team, flags[0].Carrier)); Assert.IsNull(flags[1].Carrier);
            var cap = ctf.OfType<ObjEvent>().Single(o => o.Type == ObjKind.Capture); Assert.AreEqual(("blue", "A", new TeamScore(1, 0)), (cap.Team, cap.PlayerId, cap.Score.Value));
            Assert.AreEqual(("red", "B"), ctf.OfType<ObjEvent>().Where(o => o.Type == ObjKind.Return).Select(o => (o.Team, o.PlayerId)).Single());
            var ctfRoster = ctf.OfType<RosterEvent>().First(r => r.Phase == "live"); Assert.AreEqual(2, ctfRoster.Obj.Flags.Length); Assert.IsNull(ctfRoster.Obj.Points);

            var dom = Events(NetFixture.Dom).Select(x => x.e).ToList();
            var c = dom.OfType<ObjEvent>().Single(o => o.Type == ObjKind.Cap); Assert.AreEqual(("A", "blue"), (c.PointId, c.Team));
            var d = dom.OfType<ObjEvent>().First(o => o.Type == ObjKind.Dom); Assert.AreEqual(3, d.Points.Length); Assert.AreEqual(("A", "blue", 0.05), (d.Points[0].Id, d.Points[0].By, d.Points[0].Progress)); Assert.IsNull(d.Points[0].Owner);
            CollectionAssert.AreEqual(new[] { 1, 2, 3 }, dom.OfType<ScoreEvent>().Select(s => s.Score.Blue));
            var domRoster = dom.OfType<RosterEvent>().First(r => r.Phase == "live"); Assert.AreEqual(3, domRoster.Obj.Points.Length);

            var live = NetFixture.LiveA.Select(NetEvents.Parse).ToList();
            var peers = live.OfType<PeersEvent>().ToList(); Assert.AreEqual("uA", peers[0].Leader); CollectionAssert.AreEqual(new[] { "uA", "uB" }, peers[1].Ids);
            Assert.AreEqual(("uA", "gg\nwp \u00e9\u4e2d"), live.OfType<ChatEvent>().Select(x => (x.From, x.Text)).Single());
            var relay = NetFixture.LiveB.Select(NetEvents.Parse).OfType<NadeEvent>().Single();
            Assert.AreEqual(("uA", "n1"), (relay.From, relay.Id)); CollectionAssert.AreEqual(new[] { 5.0, 1.6, -60 }, relay.P); CollectionAssert.AreEqual(new[] { 3.33, 4.5, -12.25 }, relay.V);
            Assert.AreEqual(("uA", 11.11), live.OfType<BoomEvent>().Select(b => (b.By, b.X)).Single());
        }

        [Test]
        public void UnknownOrBrokenMessagesNeverThrow()
        {
            Assert.IsInstanceOf<UnknownEvent>(NetEvents.Parse("{\"k\":\"emote\",\"x\":[1]}")); Assert.AreEqual("emote", NetEvents.Parse("{\"k\":\"emote\"}").Kind);
            Assert.IsInstanceOf<UnknownEvent>(NetEvents.Parse("{\"nok\":1}"));
            Assert.IsNull(NetEvents.Parse("not json")); Assert.IsNull(NetEvents.Parse("[1,2]")); Assert.IsNull(NetEvents.Parse(null));
            var k = (KillEvent)NetEvents.Parse("{\"k\":\"kill\",\"as\":\"C\",\"score\":5,\"respawn\":\"4\",\"by\":7}");
            Assert.AreEqual(0, k.Assists.Length); Assert.AreEqual(default(TeamScore), k.Score); Assert.AreEqual(0, k.Respawn); Assert.IsNull(k.By);
            var snap = (SnapEvent)NetEvents.Parse("{\"k\":\"snap\",\"s\":[[\"a\",1,2,3,0.5,0,0,null,null],[1,2],\"x\",[\"b\",1,2,3]]}");
            Assert.AreEqual(2, snap.Rows.Length); Assert.IsNull(snap.Rows[0].Alive); Assert.IsNull(snap.Rows[0].Weapon); Assert.AreEqual("b", snap.Rows[1].Id);
            Assert.IsInstanceOf<UnknownEvent>(NetEvents.Parse("{\"k\":\"st\",\"p\":1}"));
            Assert.AreEqual(ObjKind.Unknown, ((ObjEvent)NetEvents.Parse("{\"k\":\"obj\",\"t\":\"hack\"}")).Type);
            var wrapped = NetEvents.Parse("{\"k\":\"ev\",\"e\":{\"k\":\"spawn\",\"i\":\"p1\",\"x\":1,\"z\":2,\"yaw\":0}}"); // browser-hosted rooms wrap events
            Assert.IsInstanceOf<SpawnEvent>(wrapped); Assert.AreEqual("p1", ((SpawnEvent)wrapped).Id);
            var st = (StateEvent)NetEvents.Parse("{\"k\":\"st\",\"p\":[1,2,3],\"y\":0.5,\"pt\":0,\"s\":0,\"w\":\"ak\",\"a\":0,\"f\":\"p9\"}");
            Assert.AreEqual(("p9", 1.0, 0), (st.Row.Id, st.Row.X, st.Row.Alive.Value));
            var m = new MatchState("me"); foreach (var s in new[] { "{\"k\":\"emote\"}", "{\"k\":\"kill\"}", "{\"k\":\"roster\"}", "{\"k\":\"obj\"}", "{\"k\":\"snap\"}" }) m.Apply(NetEvents.Parse(s), 1);
            m.Apply(null, 1);
        }

        // ------------------------------------------------------------------ MatchState
        static MatchState Play((double t, string json)[] seq, string me, Func<NetEvent, bool> stopAfter = null, Action<MatchState, double, NetEvent> each = null)
        {
            var m = new MatchState(me);
            foreach (var (t, e) in Events(seq)) { m.Apply(e, t); each?.Invoke(m, t, e); if (stopAfter != null && stopAfter(e)) break; }
            return m;
        }

        [Test]
        public void SearchAndDestroyMatchEndsWithTheRightScoreAndWinner()
        {
            bool sawPlant = false, sawDefuseBar = false, sawRoundOverClock = false;
            var m = Play(NetFixture.Snd, "B", e => e is EndEvent, (s, t, e) =>
            {
                if (e is ObjEvent o && o.Type == ObjKind.Plant && o.Site == "A") { sawPlant = true; Assert.AreEqual(t + 40, s.Bomb.EndsAt, 1e-9); Assert.IsNull(s.Uses.Values.FirstOrDefault(u => u.PlayerId == "R")); }
                if (e is ObjEvent u2 && u2.Type == ObjKind.Use && u2.What == "defuse") { sawDefuseBar = true; Assert.AreEqual(t + 6, s.MyUse.Until, 1e-9); }
                if (e is ObjEvent c && c.Type == ObjKind.Cancel) Assert.IsFalse(s.Uses.ContainsKey("R"));
                if (e is ObjEvent df && df.Type == ObjKind.Defuse) { Assert.IsNull(s.Bomb); Assert.IsNull(s.MyUse); }
                if (e is RoundEvent r && r.IsStart) { Assert.AreEqual(110, s.ClockLeft(t), 1e-9); Assert.AreEqual(100, s.ClockLeft(t + 10), 1e-9); Assert.IsNull(s.Bomb); }
                if (e is RoundEvent re && re.IsEnd) { sawRoundOverClock = true; Assert.AreEqual(-1, s.ClockLeft(t), "S&D has no match clock"); }
            });
            Assert.IsTrue(sawPlant && sawDefuseBar && sawRoundOverClock);
            Assert.AreEqual(new TeamScore(2, 1), m.Score); Assert.AreEqual("blue", m.Result.Winner); Assert.AreEqual(MatchOutcome.Won, m.Outcome);
            Assert.AreEqual("blue", m.MyTeam); Assert.AreEqual(ModeKind.Rounds, m.Kind); Assert.IsTrue(m.IsBombMode); Assert.AreEqual("snd", m.ModeDef.HudKind);
            Assert.IsFalse(m.Active); Assert.AreEqual("ended", m.Phase); Assert.AreEqual(3, m.RoundN);
            // the incremental kill / death / assist bookkeeping lands on the Authority's own scoreboard
            foreach (var row in m.Result.Board) { var p = m.Player(row.Id); Assert.AreEqual((row.Kills, row.Deaths, row.Assists), (p.Kills, p.Deaths, p.Assists), row.Id); }
            Assert.IsTrue(m.IsTarget("red")); Assert.IsFalse(m.IsTarget("blue"), "no friendly targets in team modes");

            // the attacker's view: out until the next round after its own bomb, then back; loses the match
            bool waited = false;
            var r = Play(NetFixture.Snd, "R", null, (s, t, e) =>
            {
                if (e is KillEvent k && k.SelfKill) { waited = true; Assert.IsTrue(s.WaitingForNextRound); Assert.IsFalse(s.MyAlive); Assert.AreEqual(0, s.MyRespawnAt); }
                if (e is SpawnEvent sp && sp.Id == "R" && waited) { Assert.IsFalse(s.WaitingForNextRound); Assert.IsTrue(s.MyAlive); waited = false; }
            });
            Assert.AreEqual(MatchOutcome.Lost, r.Outcome); Assert.AreEqual("ended", r.Phase, "the roster after 'end' keeps the result phase");
        }

        [Test]
        public void FreeForAllEveryoneIsATargetAndThePlayerIdWins()
        {
            var a = Play(NetFixture.Ffa, "A", e => e is EndEvent);
            Assert.AreEqual("ffa", a.MyTeam); Assert.IsTrue(a.IsFreeForAll);
            Assert.IsTrue(a.IsTarget("ffa"), "free for all: everyone else is a target"); Assert.IsTrue(a.IsTarget("red"));
            Assert.AreEqual(MatchOutcome.Won, a.Outcome); Assert.AreEqual(default(TeamScore), a.Score, "kills do not touch team score");
            Assert.AreEqual((2, 0), (a.Player("A").Kills, a.Player("A").Deaths)); Assert.AreEqual(1, a.Player("C").Assists);
            CollectionAssert.AreEquivalent(new[] { 5 }, a.Broken); Assert.AreEqual(("damage", 3), (a.LastReject, a.RejectCount)); Assert.IsFalse(a.RoomFull);
            foreach (var row in a.Result.Board) Assert.AreEqual((row.Kills, row.Deaths, row.Assists), (a.Player(row.Id).Kills, a.Player(row.Id).Deaths, a.Player(row.Id).Assists));
            Assert.AreEqual(MatchOutcome.Lost, Play(NetFixture.Ffa, "B", e => e is EndEvent).Outcome);
            Assert.IsTrue(Play(NetFixture.Ffa, "D").RoomFull);
            var after = Play(NetFixture.Ffa, "A"); Assert.IsNull(after.Player("B"), "left"); Assert.IsFalse(after.Active);

            // team mode with the same remote set: own team is not a target
            var t = new MatchState("me"); t.Apply(NetEvents.Parse("{\"k\":\"roster\",\"mode\":\"tdm\",\"phase\":\"lobby\",\"players\":[{\"i\":\"me\",\"tm\":\"blue\"}]}"), 0);
            Assert.IsFalse(t.IsTarget("blue")); Assert.IsTrue(t.IsTarget("red"));
            t.Apply(NetEvents.Parse("{\"k\":\"snap\",\"s\":[[\"x\",0,0,0,0,0,0,\"m4\",1],[\"me\",0,0,0,0,0,0,\"m4\",1]]}"), 1);
            Assert.IsTrue(t.IsTargetId("x"), "unknown team draws as red"); Assert.IsFalse(t.Remotes.ContainsKey("me"), "our own row is not a remote");
        }

        [Test]
        public void CaptureTheFlagAndDominationFollowTheObjectiveEvents()
        {
            var a = Play(NetFixture.Ctf, "A", null, (s, t, e) =>
            {
                if (e is KillEvent k && k.Id == "A") { Assert.AreEqual(t + 4, s.MyRespawnAt, 1e-9); Assert.AreEqual(2.5, s.RespawnLeft(t + 1.5), 1e-9); Assert.AreEqual("dropped", s.Flags["red"].State); }
                if (e is ObjEvent o && o.Type == ObjKind.Flag && o.State == "carried") Assert.AreEqual("A", s.Flags["red"].Carrier);
                if (e is StartEvent) Assert.AreEqual(600, s.ClockLeft(t), 1e-9);
            });
            Assert.AreEqual(new TeamScore(1, 0), a.Score); Assert.AreEqual(MatchOutcome.Won, a.Outcome); Assert.AreEqual("base", a.Flags["red"].State);
            Assert.AreEqual(MatchOutcome.Lost, Play(NetFixture.Ctf, "B").Outcome);

            var d = Play(NetFixture.Dom, "A", e => e is EndEvent);
            Assert.AreEqual("blue", d.Points.Single(p => p.Id == "A").Owner); Assert.AreEqual(new TeamScore(3, 0), d.Score); Assert.AreEqual(MatchOutcome.Won, d.Outcome);
        }

        [Test]
        public void JoiningMidMatchTakesTheRosterSnapshot()
        {
            const string roster = "{\"k\":\"roster\",\"mode\":\"snd\",\"phase\":\"live\",\"endsAt\":0,\"left\":0,\"score\":{\"blue\":1,\"red\":0},\"rules\":{\"kind\":\"rounds\",\"perTeam\":8,\"scoreLimit\":0,\"timeLimit\":0,\"roundsToWin\":6,\"roundTime\":110,\"respawn\":4,\"custom\":false},\"custom\":{},\"round\":{\"n\":2,\"over\":false,\"left\":50},\"obj\":{\"site\":\"B\",\"x\":60,\"z\":-52,\"left\":12},\"broken\":[3,9],\"players\":[{\"i\":\"me\",\"n\":\"ME\",\"tm\":\"blue\",\"hp\":100,\"al\":false,\"k\":0,\"d\":0,\"a\":0},{\"i\":\"x\",\"n\":\"X\",\"tm\":\"red\",\"hp\":64,\"al\":true,\"k\":2,\"d\":1,\"a\":1}]}";
            var m = new MatchState("me"); m.Apply(NetEvents.Parse(roster), 100);
            Assert.IsTrue(m.Active); Assert.AreEqual(new TeamScore(1, 0), m.Score); Assert.AreEqual(2, m.RoundN); Assert.AreEqual(40, m.ClockLeft(110), 1e-9);
            Assert.AreEqual(("B", 112.0), (m.Bomb.Site, m.Bomb.EndsAt)); CollectionAssert.AreEquivalent(new[] { 3, 9 }, m.Broken);
            Assert.AreEqual((2, 1, 1, 64), (m.Player("x").Kills, m.Player("x").Deaths, m.Player("x").Assists, m.Player("x").Hp), "mid-match stats are kept");
            Assert.IsFalse(m.MyAlive, "joins in at the next round");
            m.Apply(NetEvents.Parse(roster.Replace("\"phase\":\"live\"", "\"phase\":\"lobby\"")), 120); Assert.IsFalse(m.Active); Assert.IsNull(m.Result);
        }

        [Test]
        public void LiveServerSessionDrivesTheModel()
        {
            var m = new MatchState("uA"); double t = 0;
            bool wasActive = false;
            foreach (var s in NetFixture.LiveA) { m.Apply(NetEvents.Parse(s), t += 0.1); wasActive |= m.Active; }
            Assert.IsTrue(wasActive); Assert.IsFalse(m.Active, "reset → lobby"); Assert.AreEqual("lobby", m.Phase);
            Assert.IsTrue(m.IsLeader); CollectionAssert.AreEqual(new[] { "uA" }, m.PeerIds);
            Assert.AreEqual("ffa", m.Mode); Assert.AreEqual(500, m.Custom["scoreLimit"]); Assert.AreEqual(60, m.Custom["timeLimit"]);
            Assert.AreEqual("dead or unknown", m.LastReject); Assert.AreEqual(4, m.RejectCount); Assert.AreEqual(0, m.Remotes.Count);
            var b = new MatchState("uB"); t = 0; foreach (var s in NetFixture.LiveB) b.Apply(NetEvents.Parse(s), t += 0.1);
            Assert.IsFalse(b.IsLeader); Assert.AreEqual("uA", b.Leader);
            Assert.IsTrue(b.Remotes.ContainsKey("uA")); Assert.IsFalse(b.Remotes["uA"].Alive, "uA's own report said a = 0");
            b.Apply(new DisconnectedEvent(), t); Assert.IsTrue(b.Disconnected);
        }

        // ------------------------------------------------------------------ SnapshotBuffer
        [Test]
        public void SnapshotBufferInterpolatesDelayedAndCapsExtrapolation()
        {
            var b = new SnapshotBuffer(); Assert.IsFalse(b.Sample(0, out _));
            for (int i = 0; i <= 3; i++) b.Push(i * 0.1, i, 0, -i, 0, 0, i == 3 ? 1 : 0);
            Assert.AreEqual(0.1, b.Interval, 1e-12); Assert.AreEqual(0.15, b.Delay, 1e-12);
            Assert.IsTrue(b.Sample(0.25, out var p)); Assert.AreEqual(1, p.X, 1e-9); Assert.AreEqual(-1, p.Z, 1e-9);
            b.Sample(0.3, out p); Assert.AreEqual(1.5, p.X, 1e-9); Assert.AreEqual(0.5, p.K, 1e-9); Assert.AreEqual(0, p.Stance, "stance of the newer report");
            b.Sample(0.1, out p); Assert.AreEqual(0, p.X, 1e-9, "before the first report: hold it");
            // late report: rt past the newest sample → (oldest, newest) pair, at most 25 % past it, then hold
            b.Sample(0.5, out p); Assert.AreEqual(3.5, p.X, 1e-9); Assert.AreEqual(1, p.Stance);
            b.Sample(10, out p); Assert.AreEqual(3.75, p.X, 1e-9); Assert.AreEqual(SnapshotBuffer.MaxK, p.K, 1e-12);
            // interval smoothing: a long gap counts at most 0.5 s
            b.Push(5, 3, 0, -3, 0, 0, 0); Assert.AreEqual(0.1 * 0.8 + 0.5 * 0.2, b.Interval, 1e-12); Assert.AreEqual(0.27, b.Delay, 1e-12);
            b.Clear(); Assert.AreEqual(0, b.Count); Assert.AreEqual(0.18, b.Interval, 1e-12, "respawn keeps the interval estimate");
            for (int i = 0; i < 40; i++) b.Push(10 + i * 0.05, 0, 0, 0, 0, 0, 0); Assert.AreEqual(SnapshotBuffer.Capacity, b.Count);
        }

        [Test]
        public void SnapshotBufferTurnsTheShortWayRound()
        {
            var b = new SnapshotBuffer(); b.Push(0, 0, 0, 0, 3.1, 0, 0); b.Push(0.1, 0, 0, 0, -3.1, 0.2, 0);
            b.Sample(0.2, out var p); // rt = 0.05: halfway
            Assert.AreEqual(Math.PI, Math.Abs(SnapshotBuffer.WrapAngle(p.Yaw)), 1e-9, "through ±π, not through 0");
            Assert.AreEqual(0.1, p.Pitch, 1e-9);
            b.Sample(5, out p); Assert.AreEqual(3.1 + SnapshotBuffer.WrapAngle(-6.2), p.Yaw, 1e-9, "yaw does not extrapolate");
        }

        [Test]
        public void ARemoteStaysDeadAgainstAStaleAliveReport()
        {
            var m = new MatchState("me");
            const string row = "{\"k\":\"snap\",\"s\":[[\"x\",1,0,1,0,0,0,\"ak\",1]]}";
            m.Apply(NetEvents.Parse(row), 1.0); Assert.IsTrue(m.Remotes["x"].Alive); Assert.AreEqual("ak", m.Remotes["x"].Weapon);
            m.Apply(NetEvents.Parse("{\"k\":\"kill\",\"by\":\"me\",\"i\":\"x\",\"z\":\"torso\",\"as\":[],\"score\":{\"blue\":0,\"red\":0},\"respawn\":4}"), 1.1);
            m.Apply(NetEvents.Parse(row), 1.5); Assert.IsFalse(m.Remotes["x"].Alive, "a report sent before the kill arrived");
            m.Apply(NetEvents.Parse(row), 2.0); Assert.IsTrue(m.Remotes["x"].Alive, "its own report is the truth after 0.8 s");
            m.Apply(NetEvents.Parse(row.Replace(",1]]", ",0]]")), 2.1); Assert.IsFalse(m.Remotes["x"].Alive);
            m.Apply(NetEvents.Parse("{\"k\":\"spawn\",\"i\":\"x\",\"x\":5,\"z\":6,\"yaw\":1}"), 3);
            Assert.IsTrue(m.Remotes["x"].Alive); Assert.AreEqual(0, m.Remotes["x"].Buffer.Count); Assert.AreEqual((5.0, 6.0), (m.Remotes["x"].SpawnX, m.Remotes["x"].SpawnZ));
            m.Apply(NetEvents.Parse("{\"k\":\"peers\",\"ids\":[\"me\"],\"leader\":\"me\"}"), 4); Assert.AreEqual(0, m.Remotes.Count, "peers drop players who left");
        }

        // ------------------------------------------------------------------ NetModes mirror
        [Test]
        public void ModeTableMatchesModesJs()
        {
            var t = (JsonObject)MiniJson.Parse(NetFixture.Tables);
            var modes = t.Obj("MODES"); CollectionAssert.AreEquivalent(modes.Keys, NetModes.All.Keys);
            foreach (var kv in modes)
            {
                var js = (JsonObject)kv.Value; var c = NetModes.All[kv.Key];
                Assert.AreEqual((js.Str("name"), js.Str("kind"), js.Int("perTeam"), js.Int("scoreLimit"), js.Int("timeLimit"), js.Int("roundsToWin"), js.Int("roundTime"), js.Bool("bomb"), js.Int("respawn")),
                    (c.Name, NetModes.KindId(c.Kind), c.PerTeam, c.ScoreLimit, c.TimeLimit, c.RoundsToWin, c.RoundTime, c.Bomb, c.Respawn), kv.Key);
            }
            var lim = t.Obj("RULE_LIMITS"); CollectionAssert.AreEquivalent(lim.Keys, NetModes.RuleLimits.Keys);
            foreach (var kv in lim) { var a = (List<object>)kv.Value; Assert.AreEqual(((double)a[0], (double)a[1]), ((double)NetModes.RuleLimits[kv.Key].lo, (double)NetModes.RuleLimits[kv.Key].hi), kv.Key); }
            var snd = t.Obj("SND");
            Assert.AreEqual((snd.Str("attack"), snd.Str("defend"), snd.Num("radius"), snd.Num("plant"), snd.Num("defuse"), snd.Num("fuse"), snd.Num("blastR"), snd.Num("blastDmg"), snd.Num("moveLimit")),
                (NetModes.SndAttack, NetModes.SndDefend, NetModes.SndRadius, NetModes.SndPlant, NetModes.SndDefuse, NetModes.SndFuse, NetModes.SndBlastR, NetModes.SndBlastDmg, NetModes.SndMoveLimit));
            AssertPoints(snd.Arr("sites"), NetModes.SndSites);
            var dom = t.Obj("DOM"); AssertPoints(dom.Arr("points"), NetModes.DomPoints);
            Assert.AreEqual((dom.Num("radius"), dom.Num("capture"), dom.Num("perSecond")), (NetModes.DomRadius, NetModes.DomCapture, NetModes.DomPerSecond));
            var ctf = t.Obj("CTF"); Assert.AreEqual((ctf.Num("radius"), ctf.Num("returnS")), (NetModes.CtfRadius, NetModes.CtfReturnS));
            foreach (var team in NetModes.Teams) Assert.AreEqual((ctf.Obj("bases").Obj(team).Num("x"), ctf.Obj("bases").Obj(team).Num("z")), (NetModes.CtfBases[team].X, NetModes.CtfBases[team].Z), team);
            Assert.AreEqual((t.Num("ROUND_GAP_S"), t.Num("ASSIST_MIN"), t.Num("ASSIST_WINDOW_S"), t.Int("RESPAWN_S"), t.Int("MAX_HP"), t.Int("NADES_PER_LIFE"), t.Num("SPAWN_PROTECT_S")),
                (NetModes.RoundGapS, NetModes.AssistMin, NetModes.AssistWindowS, NetModes.RespawnS, NetModes.MaxHp, NetModes.NadesPerLife, NetModes.SpawnProtectS));
        }

        static void AssertPoints(List<object> js, ArenaPoint[] cs)
        {
            Assert.AreEqual(js.Count, cs.Length);
            for (int i = 0; i < cs.Length; i++) { var o = (JsonObject)js[i]; Assert.AreEqual((o.Str("id"), o.Num("x"), o.Num("z")), (cs[i].Id, cs[i].X, cs[i].Z)); }
        }
    }
}
