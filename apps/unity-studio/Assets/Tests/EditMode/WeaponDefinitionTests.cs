using System;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core;
using SpecialSoldier.Core.Weapons;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Data-driven weapon system: definitions keep the web game's balance, attachments, validation, recoil, spread, handling.</summary>
    public class WeaponDefinitionTests
    {
        [Test]
        public void EveryTableWeaponBecomesAValidDefinitionWithTheSameNumbers()
        {
            Assert.AreEqual(WeaponTable.All.Count, WeaponDefinitions.All.Count);
            foreach (var kv in WeaponTable.All)
            {
                var d = WeaponDefinitions.Get(kv.Key); var s = kv.Value; var t = d.ToStats();
                CollectionAssert.IsEmpty(d.Validate(), kv.Key);
                Assert.AreEqual(s.Dmg, t.Dmg, kv.Key); Assert.AreEqual(s.Rpm, t.Rpm, kv.Key); Assert.AreEqual(s.Mag, t.Mag, kv.Key);
                Assert.AreEqual(s.Reserve, t.Reserve, kv.Key); Assert.AreEqual(s.Reload, t.Reload, kv.Key); Assert.AreEqual(s.Pellets, t.Pellets, kv.Key);
                Assert.AreEqual(s.Spread, t.Spread, kv.Key); Assert.AreEqual(s.AdsSpread, t.AdsSpread, kv.Key);
                Assert.AreEqual(s.RecoilV, t.RecoilV, kv.Key); Assert.AreEqual(s.RecoilH, t.RecoilH, kv.Key);
                Assert.AreEqual(s.RangeStart, t.RangeStart, kv.Key); Assert.AreEqual(s.RangeEnd, t.RangeEnd, kv.Key); Assert.AreEqual(s.MinMul, t.MinMul, kv.Key);
                Assert.AreEqual(s.Class, t.Class, kv.Key); Assert.AreEqual(s.Explosive, t.Explosive, kv.Key);
                CollectionAssert.AreEqual(s.Modes.ToArray(), t.Modes.ToArray(), kv.Key);
                foreach (var dist in new[] { 5.0, 50.0, 90.0, 400.0 })
                    Assert.AreEqual(Ballistics.DamageAt(s, dist), d.Damage.At((float)dist), 1e-3, kv.Key + " @" + dist);
            }
        }

        [Test]
        public void AllSevenRequestedCategoriesAreCovered()
        {
            var cats = WeaponDefinitions.All.Values.Select(d => d.Category).Distinct().ToList();
            foreach (var c in new[] { WeaponCategory.AssaultRifle, WeaponCategory.SubmachineGun, WeaponCategory.SniperRifle, WeaponCategory.Shotgun,
                                      WeaponCategory.LightMachineGun, WeaponCategory.Pistol, WeaponCategory.DesignatedMarksmanRifle })
                CollectionAssert.Contains(cats, c);
            Assert.AreEqual(WeaponCategory.DesignatedMarksmanRifle, WeaponDefinitions.Get("dmr").Category);
            Assert.AreEqual("SNIPER RIFLE", WeaponDefinitions.Get("dmr").ToStats().Class, "DMR keeps the web class name for parity");
        }

        [Test]
        public void GetReturnsACopy()
        {
            var a = WeaponDefinitions.Get("m4"); a.Damage.Base = 999; a.Recoil.Pattern[0] = 9;
            var b = WeaponDefinitions.Get("m4"); Assert.AreEqual(30f, b.Damage.Base); Assert.AreEqual(0f, b.Recoil.Pattern[0]);
        }

        [Test]
        public void AttachmentsApplyAndAreValidated()
        {
            var d = WeaponDefinitions.Get("m4");
            d.Attachments.Add(WeaponDefinitions.Attachment("extmag")); d.Attachments.Add(WeaponDefinitions.Attachment("comp")); d.Attachments.Add(WeaponDefinitions.Attachment("acog"));
            CollectionAssert.IsEmpty(d.Validate());
            var r = d.Resolved(); var s = d.ToStats();
            Assert.AreEqual(40, r.Handling.Mag); Assert.AreEqual(40, s.Mag);
            Assert.AreEqual(0.95f * 0.85f, r.Recoil.Vertical, 1e-5); Assert.AreEqual(2.6f, r.Ads.Zoom);
            Assert.AreEqual(30, d.Handling.Mag, "resolving does not change the definition");

            var shotgun = WeaponDefinitions.Get("shotgun"); shotgun.Attachments.Add(WeaponDefinitions.Attachment("extmag"));
            Assert.IsTrue(shotgun.Validate().Any(e => e.Contains("no Magazine slot")));
            var pistol = WeaponDefinitions.Get("pistol"); pistol.Attachments.Add(WeaponDefinitions.Attachment("acog"));
            Assert.IsTrue(pistol.Validate().Any(e => e.Contains("does not fit")));
            var two = WeaponDefinitions.Get("m4"); two.Attachments.Add(WeaponDefinitions.Attachment("comp")); two.Attachments.Add(WeaponDefinitions.Attachment("suppressor"));
            Assert.IsTrue(two.Validate().Any(e => e.Contains("two attachments")));
        }

        [Test]
        public void ValidationCatchesBrokenNumbers()
        {
            var d = WeaponDefinitions.Get("m4"); d.Handling.Rpm = 0; d.Damage.RangeEnd = 10; d.Spread.Ads = 5; d.Handling.EmptyReload = 1;
            var e = d.Validate();
            Assert.IsTrue(e.Any(x => x.Contains("rpm"))); Assert.IsTrue(e.Any(x => x.Contains("range end")));
            Assert.IsTrue(e.Any(x => x.Contains("hip spread"))); Assert.IsTrue(e.Any(x => x.Contains("empty reload")));
        }

        [Test]
        public void DefinitionDrivesTheExistingWeaponState()
        {
            var d = WeaponDefinitions.Get("m4"); d.Attachments.Add(WeaponDefinitions.Attachment("extmag"));
            var w = new WeaponState(d.ToStats()); int shots = 0;
            for (int i = 0; i < 400 && w.Mag > 0; i++) shots += w.Tick(0.01f, true);
            Assert.AreEqual(40, shots); Assert.IsTrue(w.Reloading);
        }
    }

    public class RecoilSpreadHandlingTests
    {
        static ShooterStance Hip => new ShooterStance();

        [Test]
        public void RecoilFollowsThePatternAndResetsAfterAPause()
        {
            var p = WeaponDefinitions.Get("m4").Recoil; var m = new RecoilModel(p);
            var first = m.Shot(Hip, 0.5f);                                         // random 0.5 → no jitter
            Assert.AreEqual(p.Vertical * p.FirstShot, first.CameraPitch, 1e-5);
            Assert.AreEqual(0f, first.CameraYaw, 1e-5);
            m.Tick(0.05f); var second = m.Shot(Hip, 0.5f);
            Assert.AreEqual(p.Vertical, second.CameraPitch, 1e-5);
            Assert.AreEqual(p.Pattern[1] * p.Horizontal, second.CameraYaw, 1e-5);
            Assert.AreEqual(2, m.SprayIndex);
            m.Tick(p.SprayReset + 0.01f); m.Shot(Hip, 0.5f); Assert.AreEqual(1, m.SprayIndex, "pattern restarts");
        }

        [Test]
        public void SamePatternEverySpray_SoItCanBeLearned()
        {
            var p = WeaponDefinitions.Get("arx").Recoil;
            float[] Spray() { var m = new RecoilModel(p); var y = new float[10]; for (int i = 0; i < 10; i++) { y[i] = m.Shot(Hip, 0.5f).CameraYaw; m.Tick(0.09f); } return y; }
            CollectionAssert.AreEqual(Spray(), Spray());
        }

        [Test]
        public void StanceScalesCameraRecoil()
        {
            var p = WeaponDefinitions.Get("m4").Recoil;
            float Pitch(ShooterStance s) { var m = new RecoilModel(p); m.Shot(s, 0.5f); m.Tick(0.05f); return m.Shot(s, 0.5f).CameraPitch; }
            float hip = Pitch(Hip), ads = Pitch(new ShooterStance { Aiming = true }), air = Pitch(new ShooterStance { Airborne = true }), crouch = Pitch(new ShooterStance { Crouching = true });
            Assert.Less(ads, hip); Assert.Less(crouch, hip); Assert.Greater(air, hip);
        }

        [Test]
        public void VisualKickIsSeparateFromAimAndSettles()
        {
            var p = WeaponDefinitions.Get("m4").Recoil; var m = new RecoilModel(p);
            for (int i = 0; i < 30; i++) { m.Shot(Hip, 0.9f); m.Tick(0.075f); }
            Assert.LessOrEqual(m.KickPitch, p.KickPitch * 3f + 1e-4); Assert.LessOrEqual(m.KickBack, p.KickBack * 3f + 1e-4);
            for (int i = 0; i < 60; i++) m.Tick(1 / 60f);
            Assert.Less(m.KickPitch, 0.01f); Assert.Less(m.KickBack, 0.001f);
        }

        [Test]
        public void BloomMatchesTheWebRule()
        {
            var sp = new SpreadModel(WeaponDefinitions.Get("m4").Spread);
            sp.Shot(false); Assert.AreEqual((2.2f * 0.3f + 0.25f) * 0.16f * 3f, sp.Bloom, 1e-5);
            for (int i = 0; i < 100; i++) sp.Shot(false); Assert.AreEqual(3.5f, sp.Bloom, 1e-5, "cap");
            float b = sp.Bloom; sp.Tick(0.1f); Assert.AreEqual(b - (3f + 2f * b) * 0.1f, sp.Bloom, 1e-5);
            for (int i = 0; i < 100; i++) sp.Tick(0.05f); Assert.AreEqual(0f, sp.Bloom);
        }

        [Test]
        public void ConeGrowsWithMovementAndAirAndShrinksWhenCrouched()
        {
            var sp = new SpreadModel(WeaponDefinitions.Get("m4").Spread);
            float still = sp.Cone(Hip), run = sp.Cone(new ShooterStance { Speed01 = 1 }), air = sp.Cone(new ShooterStance { Airborne = true });
            float crouch = sp.Cone(new ShooterStance { Crouching = true }), ads = sp.Cone(new ShooterStance { Aiming = true }), adsRun = sp.Cone(new ShooterStance { Aiming = true, Speed01 = 1 });
            Assert.AreEqual(2.2f, still, 1e-5); Assert.Greater(run, still); Assert.Greater(air, run); Assert.AreEqual(2.0f, crouch, 1e-5);
            Assert.AreEqual(0.12f, ads, 1e-5); Assert.Less(adsRun - ads, run - still, "aiming damps movement spread");
            Assert.IsFalse(sp.CanFire(new ShooterStance { Sprinting = true }));
        }

        [Test]
        public void PelletsAreDeterministicAndInsideTheCone()
        {
            uint seed = SpreadModel.ShotSeed(42, 7, 1001);
            Assert.AreEqual(seed, SpreadModel.ShotSeed(42, 7, 1001)); Assert.AreNotEqual(seed, SpreadModel.ShotSeed(42, 7, 1002));
            float lim = (float)Math.Tan(4.2 * Math.PI / 180);
            double sx = 0, sy = 0; int n = 0;
            for (uint shot = 0; shot < 200; shot++)
                for (int p = 0; p < 9; p++)
                {
                    var o = SpreadModel.PelletOffset(SpreadModel.ShotSeed(1, 2, shot), p, 4.2f);
                    Assert.LessOrEqual(Math.Sqrt(o.x * o.x + o.y * o.y), lim + 1e-6); sx += o.x; sy += o.y; n++;
                    Assert.AreEqual(o, SpreadModel.PelletOffset(SpreadModel.ShotSeed(1, 2, shot), p, 4.2f));
                }
            Assert.Less(Math.Abs(sx / n), lim * 0.1); Assert.Less(Math.Abs(sy / n), lim * 0.1); // centred
        }

        [Test]
        public void SwapLowersThenRaisesAndBlocksFire()
        {
            var m4 = WeaponDefinitions.Get("m4"); var pistol = WeaponDefinitions.Get("pistol");
            var h = new WeaponHandling(m4.Handling, m4.Ads);
            Assert.IsTrue(h.CanFire(false));
            Assert.IsTrue(h.BeginSwap(2, pistol.Handling, pistol.Ads)); Assert.IsFalse(h.CanFire(false));
            int switched = -1; float t = 0;
            while (switched < 0 && t < 2) { switched = h.Tick(0.01f, false, false); t += 0.01f; }
            Assert.AreEqual(2, switched); Assert.AreEqual(m4.Handling.SwapOut, t, 0.011);
            Assert.AreEqual(WeaponHandling.Phase.Raising, h.State); Assert.IsFalse(h.CanFire(false));
            float up = 0; while (h.State != WeaponHandling.Phase.Ready && up < 2) { h.Tick(0.01f, false, false); up += 0.01f; }
            Assert.AreEqual(pistol.Handling.SwapIn, up, 0.011); Assert.IsTrue(h.CanFire(false));
        }

        [Test]
        public void SprintToFireDelayAndAdsBlend()
        {
            var d = WeaponDefinitions.Get("m4"); var h = new WeaponHandling(d.Handling, d.Ads);
            h.Tick(0.1f, true, true); Assert.IsFalse(h.CanFire(true)); Assert.AreEqual(0f, h.Ads01, "no ADS while sprinting");
            h.Tick(0.05f, false, false); Assert.IsFalse(h.CanFire(false), "still inside sprint-to-fire");
            h.Tick(d.Handling.SprintToFire, false, false); Assert.IsTrue(h.CanFire(false));
            for (int i = 0; i < 100 && !h.Aimed; i++) h.Tick(0.01f, true, false);
            Assert.IsTrue(h.Aimed);
        }
    }
}
