using NUnit.Framework;
using SpecialSoldier.Core.Audio;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Distance layers for gunshots and music/ambience ducking (Core/Audio/MixRules.cs).</summary>
    public class MixRulesTests
    {
        [Test]
        public void SoundArrivesAtTheSpeedOfSoundButCloseShotsAreNotDelayed()
        {
            Assert.AreEqual(0f, ShotDistance.Delay(5f), "5 m = 15 ms, not audible as a gap");
            Assert.AreEqual(0f, ShotDistance.Delay(-1f));
            Assert.AreEqual(0f, ShotDistance.Delay(float.NaN));
            Assert.AreEqual(1f, ShotDistance.Delay(343f), 1e-4f);
            Assert.AreEqual(0.2915f, ShotDistance.Delay(100f), 1e-3f);
        }

        [Test]
        public void NearAndFarLayersCrossFadeSmoothlyAndSumToOne()
        {
            Assert.AreEqual(1f, ShotDistance.NearWeight(0f));
            Assert.AreEqual(1f, ShotDistance.NearWeight(ShotDistance.NearEnd));
            Assert.AreEqual(0f, ShotDistance.NearWeight(ShotDistance.FarFull));
            Assert.AreEqual(0.5f, ShotDistance.NearWeight((ShotDistance.NearEnd + ShotDistance.FarFull) / 2f), 1e-4f);
            float prev = 1.0001f;
            for (float d = 0; d <= 120f; d += 2.5f)
            {
                float n = ShotDistance.NearWeight(d);
                Assert.LessOrEqual(n, prev, "near weight never rises with distance");
                Assert.AreEqual(1f, n + ShotDistance.FarWeight(d), 1e-5f);
                prev = n;
            }
        }

        [Test]
        public void HighsFadeWithDistanceAndWallsButTheShotStaysAudible()
        {
            Assert.AreEqual(22000f, ShotDistance.LowPassHz(0f), 1f);
            Assert.Greater(ShotDistance.LowPassHz(20f), ShotDistance.LowPassHz(80f));
            Assert.Greater(ShotDistance.LowPassHz(30f), ShotDistance.LowPassHz(30f, occluded: true));
            Assert.AreEqual(900f, ShotDistance.LowPassHz(5000f), 1e-3f, "floor");
            Assert.AreEqual(900f, ShotDistance.LowPassHz(400f, occluded: true), 1e-3f);
            Assert.AreEqual(1f, ShotDistance.Pitch(10f));
            Assert.AreEqual(0.88f, ShotDistance.Pitch(500f), 1e-5f);
        }

        [Test]
        public void DuckDropsQuicklyHoldsThenRecovers()
        {
            var d = new Ducker();
            Assert.AreEqual(1f, d.Level);
            d.Duck(0.4f, 0.5f);
            for (int i = 0; i < 6; i++) d.Update(0.02f);   // 0.12 s > attack
            Assert.AreEqual(0.4f, d.Level, 1e-4f);
            for (int i = 0; i < 20; i++) d.Update(0.02f);  // hold ends at 0.5 s
            Assert.Greater(d.Level, 0.4f, "releasing");
            Assert.Less(d.Level, 1f);
            for (int i = 0; i < 60; i++) d.Update(0.02f);
            Assert.AreEqual(1f, d.Level, 1e-4f);
            Assert.AreEqual(1, d.Triggers);
        }

        [Test]
        public void AWeakerDuckDoesNotCutAStrongerOneShort()
        {
            var d = new Ducker();
            d.Duck(0.3f, 1f);
            for (int i = 0; i < 10; i++) d.Update(0.02f);
            d.Duck(0.8f, 0.2f);                            // being hit while the explosion duck is active
            for (int i = 0; i < 5; i++) d.Update(0.02f);
            Assert.AreEqual(0.3f, d.Level, 1e-4f, "stronger duck still holds");
            d = new Ducker();
            d.Duck(0.8f, 1f);
            for (int i = 0; i < 10; i++) d.Update(0.02f);
            d.Duck(0.3f, 0.5f);                            // a stronger one takes over at once
            for (int i = 0; i < 10; i++) d.Update(0.02f);
            Assert.AreEqual(0.3f, d.Level, 1e-4f);
        }

        [Test]
        public void ZeroOrNegativeTimeStepsChangeNothing()
        {
            var d = new Ducker(); d.Duck(0.5f, 1f);
            d.Update(0f); d.Update(-1f);
            Assert.AreEqual(1f, d.Level);
        }
    }
}
