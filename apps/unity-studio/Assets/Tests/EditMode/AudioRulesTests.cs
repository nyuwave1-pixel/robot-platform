using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Audio;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Audio rules: footstep surfaces, voice limiting/priority, variation, dynamic music, attenuation.</summary>
    public class AudioRulesTests
    {
        [TestCase("Grass_Layer", FootSurface.Grass)]
        [TestCase("TL_Rock_Cliff", FootSurface.Stone)]
        [TestCase("Concrete_Wall", FootSurface.Stone)]
        [TestCase("Container_Roof", FootSurface.Metal)]
        [TestCase("Pier_Planks", FootSurface.Wood)]
        [TestCase("Shallow_Water", FootSurface.Water)]
        [TestCase("SnowField", FootSurface.Snow)]
        [TestCase("Beach_Sand", FootSurface.Sand)]
        [TestCase("Mud_Path", FootSurface.Dirt)]
        [TestCase("Ground_03", FootSurface.Gravel)]
        [TestCase("", FootSurface.Gravel)]
        [TestCase(null, FootSurface.Gravel)]
        public void FootSurfaceFromName(string name, FootSurface expected) => Assert.AreEqual(expected, FootSurfaces.FromName(name));

        [Test]
        public void StrongestTerrainLayerWins()
        {
            var names = new[] { "Sand", "Grass", "Rock" };
            Assert.AreEqual(FootSurface.Grass, FootSurfaces.FromLayerWeights(names, new[] { 0.2f, 0.7f, 0.1f }));
            Assert.AreEqual(FootSurface.Stone, FootSurfaces.FromLayerWeights(names, new[] { 0.1f, 0.1f, 0.8f }));
            Assert.AreEqual(FootSurface.Gravel, FootSurfaces.FromLayerWeights(new string[0], new float[0]));
        }

        [Test]
        public void EverySurfaceHasAClipName()
        {
            foreach (FootSurface s in System.Enum.GetValues(typeof(FootSurface)))
                StringAssert.StartsWith("step-", FootSurfaces.ClipBase(s));
            Assert.AreEqual("step-mud", FootSurfaces.ClipBase(FootSurface.Dirt));
            Assert.AreEqual("step-grass", FootSurfaces.ClipBase(FootSurface.Grass));
        }

        [Test]
        public void FreeVoicesAreUsedFirstAndFinishedVoicesAreReused()
        {
            var v = new VoiceLimiter(2);
            Assert.AreEqual(0, v.Allocate("a", SoundPriority.Combat, 0, 1));
            Assert.AreEqual(1, v.Allocate("b", SoundPriority.Combat, 0, 1));
            Assert.AreEqual(0, v.Allocate("c", SoundPriority.Combat, 1.5, 1), "voice 0 finished at t=1");
            Assert.AreEqual(0, v.Stolen);
        }

        [Test]
        public void HigherPriorityStealsLowestPriorityNeverTheReverse()
        {
            var v = new VoiceLimiter(2);
            v.Allocate("step", SoundPriority.Footstep, 0, 5);
            v.Allocate("shot", SoundPriority.Combat, 0.1, 5);
            Assert.AreEqual(0, v.Allocate("boom", SoundPriority.Critical, 0.2, 5), "takes the footstep's voice");
            Assert.AreEqual(1, v.Stolen);
            Assert.AreEqual(-1, v.Allocate("step", SoundPriority.Footstep, 0.3, 5), "a footstep cannot take a combat or critical voice");
            Assert.AreEqual(1, v.Dropped);
        }

        [Test]
        public void EqualPriorityTakesTheOldestButAmbientNeverSteals()
        {
            var v = new VoiceLimiter(2);
            v.Allocate("a", SoundPriority.Combat, 0, 5);
            v.Allocate("b", SoundPriority.Combat, 1, 5);
            Assert.AreEqual(0, v.Allocate("c", SoundPriority.Combat, 2, 5));
            var w = new VoiceLimiter(1);
            w.Allocate("wind", SoundPriority.Ambient, 0, 5);
            Assert.AreEqual(-1, w.Allocate("birds", SoundPriority.Ambient, 1, 5));
        }

        [Test]
        public void PerSoundCapReusesTheOldestCopy()
        {
            var v = new VoiceLimiter(16);
            v.SetCap("shot", 3);
            var used = Enumerable.Range(0, 3).Select(i => v.Allocate("shot", SoundPriority.Combat, i * 0.1, 2)).ToList();
            int fourth = v.Allocate("shot", SoundPriority.Combat, 0.35, 2);
            Assert.AreEqual(used[0], fourth, "the oldest gunshot voice is reused");
            Assert.AreEqual(3, v.Playing("shot", 0.4));
            Assert.AreEqual(3, v.Playing(0.4));
        }

        [Test]
        public void VariationNeverRepeatsATakeBackToBackAndIsDeterministic()
        {
            var a = new Variation(42); var b = new Variation(42);
            int prev = -1; var counts = new int[4];
            for (int i = 0; i < 400; i++)
            {
                int k = a.Pick("step-grass", 4);
                Assert.AreEqual(k, b.Pick("step-grass", 4));
                Assert.AreNotEqual(prev, k); prev = k; counts[k]++;
            }
            Assert.That(counts, Has.All.GreaterThan(60), "all four takes are used");
            for (int i = 0; i < 200; i++) { float p = a.Around1(0.08f); Assert.That(p, Is.InRange(0.92f, 1.08f)); }
            Assert.AreEqual(0, a.Pick("one", 1));
        }

        [Test]
        public void CombatMusicStartsAtOnceAndWaitsBeforeLeaving()
        {
            var m = new MusicDirector { CalmHold = 6f, FadeSeconds = 1.5f };
            m.Update(0.1f, true);
            Assert.AreEqual(MusicState.Combat, m.State);
            for (int i = 0; i < 50; i++) m.Update(0.1f, i % 20 != 0);   // short pauses inside a fight
            Assert.AreEqual(MusicState.Combat, m.State, "short pauses keep the combat track");
            Assert.AreEqual(1f, m.CombatLevel, 1e-4); Assert.AreEqual(0f, m.ExploreLevel, 1e-4);
            for (int i = 0; i < 59; i++) m.Update(0.1f, false);
            Assert.AreEqual(MusicState.Combat, m.State, "5.9 s of calm is not enough");
            m.Update(0.2f, false);
            Assert.AreEqual(MusicState.Explore, m.State);
            Assert.AreEqual(2, m.Transitions);
            m.End(true); m.Update(1f, true);
            Assert.AreEqual(MusicState.Victory, m.State, "victory is terminal");
        }

        [Test]
        public void AttenuationIsFullInsideMinSilentAtMaxAndMonotonic()
        {
            Assert.AreEqual(1f, Attenuation.Gain(2f, 4f, 140f));
            Assert.AreEqual(0f, Attenuation.Gain(140f, 4f, 140f));
            float prev = 1f;
            for (float d = 4f; d <= 140f; d += 2f) { float g = Attenuation.Gain(d, 4f, 140f); Assert.LessOrEqual(g, prev + 1e-6f); prev = g; }
        }
    }
}
