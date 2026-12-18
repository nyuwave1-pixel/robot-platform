using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Rendering;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Roadmap phase 9: graphics tiers, the automatic first choice and the dynamic-resolution governor.</summary>
    public class GraphicsQualityTests
    {
        static GraphicsQuality.DeviceInfo Dev(int gpu, int cores, bool web = false, bool mobile = false) => new GraphicsQuality.DeviceInfo(gpu, cores, web, mobile);

        [Test]
        public void TiersAreInOrderAndEveryStepUpCostsMore()
        {
            var a = GraphicsQuality.All;
            Assert.AreEqual(4, a.Length);
            for (int i = 0; i < a.Length; i++) Assert.AreEqual((GraphicsTier)i, a[i].Tier);
            for (int i = 1; i < a.Length; i++)
            {
                GraphicsPreset lo = a[i - 1], hi = a[i];
                Assert.GreaterOrEqual(hi.RenderScale, lo.RenderScale, hi.Id);
                Assert.Greater(hi.ShadowDistance, lo.ShadowDistance, hi.Id);
                Assert.GreaterOrEqual(hi.ShadowCascades, lo.ShadowCascades, hi.Id);
                Assert.Greater(hi.LodBias, lo.LodBias, hi.Id);
                Assert.LessOrEqual(hi.MaxLodLevel, lo.MaxLodLevel, hi.Id);
                Assert.GreaterOrEqual(hi.VegetationDistance, lo.VegetationDistance, hi.Id);
                Assert.GreaterOrEqual(hi.Msaa, lo.Msaa, hi.Id);
                Assert.Greater(hi.Vfx, lo.Vfx, hi.Id);
                Assert.GreaterOrEqual(hi.MinRenderScale, lo.MinRenderScale, hi.Id);
            }
        }

        [Test]
        public void EveryPresetIsUsable()
        {
            foreach (var p in GraphicsQuality.All)
            {
                Assert.That(p.MinRenderScale, Is.InRange(0.5, p.RenderScale), p.Id);
                Assert.That(p.MaxRenderScale, Is.InRange(p.RenderScale, 1.0), p.Id, "render scale never above 1 (no supersampling)");
                Assert.That(new[] { 1, 2, 4, 8 }, Does.Contain(p.Msaa), p.Id);
                Assert.That(p.ShadowCascades, Is.InRange(1, 4), p.Id);
                Assert.Greater(p.VegetationDistance, 150, p.Id + ": the base and nearest jungle stay drawn");
                Assert.AreSame(p, GraphicsQuality.For(p.Tier));
            }
        }

        [Test]
        public void IdsRoundTrip()
        {
            CollectionAssert.AreEqual(new[] { "auto", "low", "medium", "high", "ultra" }, GraphicsQuality.Ids);
            var d = Dev(2000, 4);
            foreach (var p in GraphicsQuality.All) Assert.AreEqual(p.Tier, GraphicsQuality.Resolve(p.Id, d));
            Assert.AreEqual(GraphicsQuality.AutoTier(d), GraphicsQuality.Resolve("auto", d));
            Assert.AreEqual(GraphicsQuality.AutoTier(d), GraphicsQuality.Resolve("potato", d));
            Assert.IsFalse(GraphicsQuality.IsValidId("ULTRA"));
        }

        [Test]
        public void AutoTierFollowsTheDevice()
        {
            Assert.AreEqual(GraphicsTier.Ultra, GraphicsQuality.AutoTier(Dev(12000, 16)));
            Assert.AreEqual(GraphicsTier.High, GraphicsQuality.AutoTier(Dev(8000, 6)), "8 GB but 6 cores");
            Assert.AreEqual(GraphicsTier.High, GraphicsQuality.AutoTier(Dev(4096, 4)));
            Assert.AreEqual(GraphicsTier.Medium, GraphicsQuality.AutoTier(Dev(2048, 2)));
            Assert.AreEqual(GraphicsTier.Low, GraphicsQuality.AutoTier(Dev(1024, 8)), "integrated GPU");
            Assert.AreEqual(GraphicsTier.Low, GraphicsQuality.AutoTier(Dev(0, 4)), "unknown memory");
            Assert.AreEqual(GraphicsTier.Low, GraphicsQuality.AutoTier(Dev(12000, 16, mobile: true)));
            Assert.AreEqual(GraphicsTier.Medium, GraphicsQuality.AutoTier(Dev(12000, 16, web: true)), "WebGL capped at Medium");
            Assert.AreEqual(GraphicsTier.Low, GraphicsQuality.AutoTier(Dev(0, 8, web: true)), "browsers often report no GPU memory");
        }

        static int Run(ResolutionGovernor g, double ms, double seconds)
        {
            int changes = 0;
            for (double t = 0; t < seconds; t += ms / 1000) if (g.Tick(ms)) changes++;
            return changes;
        }

        [Test]
        public void SteadyFramesOnTargetLeaveTheScaleAlone()
        {
            var g = new ResolutionGovernor(GraphicsQuality.For(GraphicsTier.High));
            Assert.AreEqual(0, Run(g, 16.7, 30));
            Assert.AreEqual(1.0, g.Scale);
        }

        [Test]
        public void SlowFramesLowerTheScaleStepByStepToTheFloor()
        {
            var p = GraphicsQuality.For(GraphicsTier.High);
            var g = new ResolutionGovernor(p);
            Run(g, 25, 1.0);                       // warm-up: nothing moves
            Assert.AreEqual(1.0, g.Scale);
            Run(g, 25, 1.05);                      // 25 ms ≫ 16.7 × 1.15 for a second → one step
            Assert.AreEqual(0.95, g.Scale, 1e-9);
            Run(g, 25, 30);
            Assert.AreEqual(p.MinRenderScale, g.Scale, 1e-9, "never below the tier's floor");
        }

        [Test]
        public void FastFramesRaiseTheScaleSlowlyToTheCeiling()
        {
            var p = GraphicsQuality.For(GraphicsTier.Low);
            var g = new ResolutionGovernor(p);
            Run(g, 8, 1.0);
            Run(g, 8, 2.9);
            Assert.AreEqual(p.RenderScale, g.Scale, 1e-9, "under 3 s of headroom: no change yet");
            Run(g, 8, 0.2);
            Assert.AreEqual(p.RenderScale + ResolutionGovernor.Step, g.Scale, 1e-9);
            Run(g, 8, 60);
            Assert.AreEqual(p.MaxRenderScale, g.Scale, 1e-9);
        }

        [Test]
        public void HitchesAndTheWarmupAreIgnored()
        {
            var g = new ResolutionGovernor(GraphicsQuality.For(GraphicsTier.Medium));
            Run(g, 16, 2);
            double avg = g.AverageMs;
            for (int i = 0; i < 20; i++) Assert.IsFalse(g.Tick(900), "a 900 ms loading hitch");
            Assert.IsFalse(g.Tick(0)); Assert.IsFalse(g.Tick(double.NaN)); Assert.IsFalse(g.Tick(-5));
            Assert.AreEqual(avg, g.AverageMs, 1e-9, "hitches do not enter the average");
            Assert.AreEqual(0.9, g.Scale, 1e-9);
        }

        [Test]
        public void ResetWarmsUpAgainAndDisabledHolds()
        {
            var g = new ResolutionGovernor(GraphicsQuality.For(GraphicsTier.High));
            Run(g, 30, 1.0); g.Reset();
            Assert.AreEqual(0, Run(g, 30, 0.95), "the second after a reset only warms up");
            var off = new ResolutionGovernor(GraphicsQuality.For(GraphicsTier.High)) { Enabled = false };
            Assert.AreEqual(0, Run(off, 40, 20));
            Assert.AreEqual(1.0, off.Scale);
            Assert.Greater(off.AverageMs, 30, "still measures while disabled (shown in the HUD / Control Center)");
        }

        [Test]
        public void BorderlineFramesDoNotPump()
        {
            // frames between 0.75× and 1.15× of the budget are fine: no move either way for a long run
            var g = new ResolutionGovernor(GraphicsQuality.For(GraphicsTier.Medium));
            Assert.AreEqual(0, Run(g, 18.5, 60));
            Assert.AreEqual(0, Run(g, 13.0, 60));
        }

        [Test]
        public void SettingsKeepTheGraphicsChoice()
        {
            var s = new GameSettings();
            Assert.AreEqual("auto", s.GraphicsId);
            Assert.IsTrue(s.DynamicResolution);
            s.GraphicsId = "ultra"; s.DynamicResolution = false;
            var t = GameSettings.FromJson(s.ToJson());
            Assert.AreEqual("ultra", t.GraphicsId);
            Assert.IsFalse(t.DynamicResolution);
            s.GraphicsId = "rtx-on";
            Assert.AreEqual("auto", s.GraphicsId);
            Assert.AreEqual("auto", GameSettings.FromJson("{\"graphics\":\"mars\"}").GraphicsId);
            Assert.IsTrue(GameSettings.FromJson("{\"fov\":80}").DynamicResolution, "old saves get the default");
            Assert.That(GraphicsQuality.Ids.All(GraphicsQuality.IsValidId));
        }
    }
}
