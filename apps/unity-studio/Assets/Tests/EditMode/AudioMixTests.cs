using NUnit.Framework;
using SpecialSoldier.Core.Audio;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Mix buses and snapshots, gunshot distance layers and the voice budget (Core/Audio).</summary>
    public class AudioMixTests
    {
        // ---------------- buses and snapshots ----------------

        [Test]
        public void BusTreeHasSfxChildrenAndEveryBusReachesMaster()
        {
            Assert.AreEqual(Bus.Sfx, AudioMix.Parent(Bus.Weapons));
            Assert.AreEqual(Bus.Sfx, AudioMix.Parent(Bus.Footsteps));
            Assert.AreEqual(Bus.Master, AudioMix.Parent(Bus.Music));
            Assert.IsNull(AudioMix.Parent(Bus.Master));
            foreach (var b in AudioMix.All)
            {
                int hops = 0;
                for (Bus? x = b; x.HasValue; x = AudioMix.Parent(x.Value)) Assert.Less(++hops, 4, b + " loops");
            }
        }

        [Test]
        public void DbAndGainRoundTripAndSilenceFloor()
        {
            Assert.AreEqual(1f, AudioMix.DbToGain(0f), 1e-5f);
            Assert.AreEqual(0.5f, AudioMix.DbToGain(-6.0206f), 1e-3f);
            Assert.AreEqual(0f, AudioMix.DbToGain(AudioMix.SilentDb));
            Assert.AreEqual(AudioMix.SilentDb, AudioMix.GainToDb(0f));
            Assert.AreEqual(-12f, AudioMix.GainToDb(AudioMix.DbToGain(-12f)), 1e-3f);
        }

        [Test]
        public void ExploreIsTheNeutralMix()
        {
            var m = new MixState();
            foreach (var b in AudioMix.All) { Assert.AreEqual(1f, m.Gain(b), 1e-5f, b.ToString()); Assert.AreEqual(AudioMix.OpenHz, m.LowpassHz(b), 1f); }
        }

        [Test]
        public void PickFollowsPriority()
        {
            Assert.AreEqual(MixSnapshot.Paused, AudioMix.Pick(true, true, true));
            Assert.AreEqual(MixSnapshot.Cinematic, AudioMix.Pick(false, true, true));
            Assert.AreEqual(MixSnapshot.Combat, AudioMix.Pick(false, false, true));
            Assert.AreEqual(MixSnapshot.Explore, AudioMix.Pick(false, false, false));
        }

        [Test]
        public void PauseMufflesTheWorldButNotTheMenu()
        {
            var m = new MixState();
            m.Set(MixSnapshot.Paused);
            m.Tick(1f);
            Assert.AreEqual(AudioMix.DbToGain(-18f), m.Gain(Bus.Weapons), 1e-4f, "weapons inherit the Sfx cut");
            Assert.AreEqual(900f, m.LowpassHz(Bus.Weapons), 1f, "children inherit the parent's low-pass");
            Assert.AreEqual(1f, m.Gain(Bus.Ui), 1e-5f);
            Assert.AreEqual(AudioMix.OpenHz, m.LowpassHz(Bus.Ui), 1f);
        }

        [Test]
        public void TransitionsTakeTheirTimeAndLeavingCombatLingers()
        {
            Assert.Less(AudioMix.TransitionSeconds(MixSnapshot.Combat, MixSnapshot.Paused), 0.2f);
            Assert.Greater(AudioMix.TransitionSeconds(MixSnapshot.Combat, MixSnapshot.Explore), AudioMix.TransitionSeconds(MixSnapshot.Explore, MixSnapshot.Combat));

            var m = new MixState();
            m.Set(MixSnapshot.Combat);
            m.Tick(0.4f);   // half of 0.8 s
            float mid = m.Gain(Bus.Ambience);
            Assert.Less(mid, 1f); Assert.Greater(mid, AudioMix.DbToGain(-6f));
            m.Tick(1f);
            Assert.AreEqual(AudioMix.DbToGain(-6f), m.Gain(Bus.Ambience), 1e-4f);

            m.Set(MixSnapshot.Explore);
            m.Tick(1.5f);   // half of 3 s
            Assert.Less(m.Gain(Bus.Ambience), 1f, "still easing back after 1.5 s");
            m.Tick(2f);
            Assert.AreEqual(1f, m.Gain(Bus.Ambience), 1e-4f);
        }

        [Test]
        public void ChangingSnapshotMidBlendStartsFromTheCurrentLevel()
        {
            var m = new MixState();
            m.Set(MixSnapshot.Paused);
            m.Tick(0.075f);   // half way into pause
            float before = m.Gain(Bus.Sfx);
            m.Set(MixSnapshot.Explore);
            Assert.AreEqual(before, m.Gain(Bus.Sfx), 1e-4f, "no jump when the target changes");
        }

        [Test]
        public void BlastDeafensByDistanceAndFades()
        {
            Assert.AreEqual(1f, AudioMix.DeafenStrength(0f, 6f), 1e-5f);
            Assert.AreEqual(0f, AudioMix.DeafenStrength(15f, 6f), 1e-5f, "nothing at 2.5 × radius");
            Assert.AreEqual(3f, AudioMix.DeafenSeconds(1f), 1e-5f);

            var m = new MixState();
            m.Deafen(3f, 6f);   // strength 0.8
            Assert.AreEqual(0.8f, m.DeafenAmount, 1e-4f);
            Assert.Less(m.Gain(Bus.Weapons), AudioMix.DbToGain(-14f));
            Assert.Less(m.LowpassHz(Bus.Music), 2000f);
            Assert.AreEqual(1f, m.Gain(Bus.Ui), 1e-5f, "HUD sounds stay clear");

            m.Tick(AudioMix.DeafenHold);
            Assert.AreEqual(0.8f, m.DeafenAmount, 1e-4f, "holds first");
            m.Tick(1f);
            Assert.Less(m.DeafenAmount, 0.8f);
            m.Tick(5f);
            Assert.AreEqual(0f, m.DeafenAmount);
            Assert.AreEqual(1f, m.Gain(Bus.Weapons), 1e-5f);
        }

        [Test]
        public void StrongestBlastWinsInsteadOfStacking()
        {
            var m = new MixState();
            m.Deafen(1f, 6f);
            float strong = m.DeafenAmount;
            m.Deafen(12f, 6f);   // a weaker, farther blast
            Assert.AreEqual(strong, m.DeafenAmount, 1e-5f);
            Assert.GreaterOrEqual(m.Gain(Bus.Sfx), AudioMix.DbToGain(AudioMix.DeafenMaxDb) - 1e-5f, "never deeper than the maximum");
        }

        // ---------------- gunshot distance layers ----------------

        [Test]
        public void CloseShotIsAllNearAndInstant()
        {
            var s = ShotLayers.For(5f);
            Assert.IsTrue(s.Audible);
            Assert.AreEqual(0f, s.Far, 1e-5f);
            Assert.Greater(s.Near, 0.8f);
            Assert.Less(s.Delay, 0.02f);
            Assert.Greater(s.LowpassHz, 15000f);
        }

        [Test]
        public void NearAndFarCrossFadeWithEqualPower()
        {
            Assert.AreEqual(0f, ShotLayers.For(ShotLayers.NearEnd).Far, 1e-5f);
            Assert.AreEqual(0f, ShotLayers.For(ShotLayers.FarStart).Near, 1e-4f);
            var mid = ShotLayers.For((ShotLayers.NearEnd + ShotLayers.FarStart) * 0.5f);
            Assert.AreEqual(mid.Near, mid.Far, 1e-4f, "equal halfway");
            Assert.Greater(mid.Near, 0f);
            var far = ShotLayers.For(120f);
            Assert.AreEqual(0f, far.Near, 1e-5f);
            Assert.Greater(far.Far, 0f);
        }

        [Test]
        public void SoundArrivesAtTheSpeedOfSound()
        {
            Assert.AreEqual(170f / 343f, ShotLayers.For(170f).Delay, 1e-4f);
            Assert.LessOrEqual(ShotLayers.For(590f, "SNIPER RIFLE").Delay, ShotLayers.MaxDelay);
        }

        [Test]
        public void LevelAndHighsFallWithDistanceAndStopAtTheHearingRange()
        {
            float prevLevel = float.MaxValue, prevHz = float.MaxValue;
            for (float d = 10f; d < 300f; d += 20f)
            {
                var s = ShotLayers.For(d);
                float level = s.Near + s.Far;
                Assert.LessOrEqual(s.Near * s.Near + s.Far * s.Far, prevLevel * prevLevel + 1e-5f, "level at " + d);
                Assert.LessOrEqual(s.LowpassHz, prevHz + 1e-3f);
                prevLevel = (float)System.Math.Sqrt(s.Near * s.Near + s.Far * s.Far); prevHz = s.LowpassHz;
                Assert.Greater(level, 0f);
            }
            Assert.IsFalse(ShotLayers.For(ShotLayers.HearingRange(null) + 1f).Audible);
            Assert.GreaterOrEqual(ShotLayers.For(319f).LowpassHz, 1500f);
        }

        [Test]
        public void SuppressedPistolCarriesLessThanASniper()
        {
            Assert.IsFalse(ShotLayers.For(60f, "SIDEARM").Audible);
            Assert.IsTrue(ShotLayers.For(500f, "SNIPER RIFLE").Audible);
            Assert.Greater(ShotLayers.HearingRange("LMG"), ShotLayers.HearingRange("SMG"));
        }

        [Test]
        public void IndoorShotsGetAShortRoomSlapInsteadOfAnEcho()
        {
            var inside = ShotLayers.For(20f, indoor: true);
            var outside = ShotLayers.For(20f);
            Assert.Less(inside.TailDelay, 0.06f);
            Assert.Greater(outside.TailDelay, inside.TailDelay);
            Assert.Greater(inside.Tail, outside.Tail);
            Assert.LessOrEqual(inside.LowpassHz, 9000f);
        }

        [Test]
        public void SilentWhenLoudnessIsZero() => Assert.IsFalse(ShotLayers.For(10f, loudness: 0f).Audible);

        // ---------------- voice budget ----------------

        [Test]
        public void SameKeyFasterThanItsIntervalIsDropped()
        {
            var v = new VoiceLimiter(8);
            v.SetRule("impact", 0.05f, 3);
            Assert.GreaterOrEqual(v.Acquire("impact", 0f, 0.3f, 1), 0);
            Assert.AreEqual(-1, v.Acquire("impact", 0.02f, 0.3f, 1));
            Assert.GreaterOrEqual(v.Acquire("impact", 0.06f, 0.3f, 1), 0);
            Assert.AreEqual(1, v.Dropped);
        }

        [Test]
        public void PerKeyCapHolds()
        {
            var v = new VoiceLimiter(8);
            v.SetRule("step", 0f, 2);
            Assert.GreaterOrEqual(v.Acquire("step", 0f, 1f, 0), 0);
            Assert.GreaterOrEqual(v.Acquire("step", 0.1f, 1f, 0), 0);
            Assert.AreEqual(-1, v.Acquire("step", 0.2f, 1f, 0));
            Assert.GreaterOrEqual(v.Acquire("step", 1.05f, 1f, 0), 0, "a slot frees when the first copy ends");
        }

        [Test]
        public void FullPoolStealsTheLowestPriorityOldestVoice()
        {
            var v = new VoiceLimiter(3, 0f, 10);
            int a = v.Acquire("a", 0f, 5f, 1);
            int b = v.Acquire("b", 0.1f, 5f, 0);
            int c = v.Acquire("c", 0.2f, 5f, 0);
            Assert.AreEqual(3, v.Playing(0.3f));
            Assert.AreEqual(b, v.Acquire("d", 0.3f, 5f, 2), "oldest of the lowest priority");
            Assert.AreEqual(c, v.Acquire("e", 0.4f, 5f, 1));
            Assert.AreEqual(2, v.Stolen);
            Assert.AreNotEqual(-1, a);
        }

        [Test]
        public void LowPriorityCannotStealFromHigher()
        {
            var v = new VoiceLimiter(2, 0f, 10);
            v.Acquire("x", 0f, 5f, 3);
            v.Acquire("y", 0f, 5f, 3);
            Assert.AreEqual(-1, v.Acquire("z", 0.1f, 5f, 1));
            Assert.AreEqual(1, v.Dropped);
        }
    }
}
