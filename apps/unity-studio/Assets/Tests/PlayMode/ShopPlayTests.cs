using System.Collections;
using System.Collections.Generic;
using NUnit.Framework;
using SpecialSoldier.Core;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;
#if UNITY_EDITOR
using UnityEditor.SceneManagement;
#endif

namespace SpecialSoldier.PlayModeTests
{
    /// <summary>PP SHOP in the Unity edition with a fake portal answering like BIT PARK: owned EARLY GEAR gives the thermal imager in
    /// mission 1, and a FIELD REVIVE is spent on the "server" before the player gets up where they fell; a refused use changes nothing.</summary>
    public sealed class ShopPlayTests
    {
        readonly List<string> _calls = new List<string>();
        int _revives;
        bool _refuse;

        [SetUp]
        public void Setup()
        {
            SettingsStore.UseDefaultsForTests(); PortalShop.ResetForTests(); PortalShop.SentEvents.Clear(); _calls.Clear(); _revives = 1; _refuse = false;
            PortalShop.FakePortal = (call, args) =>
            {
                _calls.Add(call + " " + args);
                if (call == "getWallet") return "{\"ok\":true,\"result\":{\"PP\":500,\"HEART\":2}}";
                if (call == "getFxPrefs") return "{\"ok\":true,\"result\":{\"enabled\":true,\"quality\":\"auto\",\"shake\":true,\"flash\":false,\"reduced\":false}}";
                if (call == "getGameItems") return "{\"ok\":true,\"result\":[{\"id\":\"special-soldier-gear-early\",\"owned\":true},{\"id\":\"special-soldier-revive\",\"count\":" + _revives + "}]}";
                if (call == "useGameItem") { if (_refuse) return "{\"ok\":false,\"error\":\"unknown_call\"}"; _revives--; return "{\"ok\":true,\"result\":{\"ok\":true,\"left\":" + _revives + "}}"; }
                return "{\"ok\":false,\"error\":\"unknown_call\"}";
            };
        }

        [TearDown] public void TearDown() { PortalShop.FakePortal = null; PortalShop.ResetForTests(); PortalShop.ApplyFxPrefsForTests(""); }

        static IEnumerator Load()
        {
#if UNITY_EDITOR
            if (!System.IO.File.Exists("Assets/Scenes/Mission01.unity")) Assert.Ignore("Mission01 scene not built yet");
            yield return EditorSceneManager.LoadSceneAsyncInPlayMode("Assets/Scenes/Mission01.unity", new LoadSceneParameters(LoadSceneMode.Single));
#else
            yield return SceneManager.LoadSceneAsync("Mission01");
#endif
            yield return null; yield return null;
        }

        [UnityTest]
        public IEnumerator EarlyGear_And_FieldRevive_SpentOnTheServerFirst()
        {
            yield return Load();
            // BIT PARK SDK events (퍼즐 세션 점검 12-02: no 'ready' reached the portal player)
            CollectionAssert.Contains(PortalShop.SentEvents, "ready");
            CollectionAssert.Contains(PortalShop.SentEvents, "levelStart {\"level\":1}");
            var shop = PortalShop.I; shop.Refresh();
            Assert.AreEqual(500, shop.WalletPP); Assert.IsTrue(shop.Live);
            Assert.IsFalse(PortalShop.FlashAllowed, "BIT PARK FX 'flash off' turns the lightning screen flash off");
            PortalShop.ApplyFxPrefsForTests("{\"enabled\":true,\"flash\":true,\"reduced\":true}"); Assert.IsFalse(PortalShop.FlashAllowed, "reduced motion: no flash");
            PortalShop.ApplyFxPrefsForTests("{\"enabled\":true,\"flash\":true,\"reduced\":false}"); Assert.IsTrue(PortalShop.FlashAllowed);
            var g = GearController.Instance; Assert.NotNull(g);
            Assert.AreEqual(0, ProgressStore.Current.Progress, "fresh campaign");
            Assert.IsTrue(g.Has("thermal"), "EARLY GEAR: thermal imager in mission 1");

            var d = GameDirector.Instance; var hp = d.player.GetComponent<Damageable>();
            // refused by the portal: still down
            _refuse = true; hp.ApplyDamage(99999f, Vector3.zero);
            Assert.AreEqual(GameDirector.Outcome.Lost, d.State); Assert.IsTrue(d.CanRevive);
            d.RequestRevive(); yield return null;
            Assert.AreEqual(GameDirector.Outcome.Lost, d.State, "no revive without the server's yes");
            Assert.AreEqual(1, shop.Own.Count(Shop.Revive));
            StringAssert.Contains("not switched this on", d.ReviveNote);

            _refuse = false; d.RequestRevive(); yield return null;
            Assert.AreEqual(GameDirector.Outcome.Playing, d.State, "back in the fight");
            Assert.IsTrue(hp.Alive); Assert.AreEqual(Shop.ReviveHealth, hp.Model.Health, 0.01f);
            Assert.AreEqual(0, shop.Own.Count(Shop.Revive)); Assert.AreEqual(0, _revives, "the server spent one");
            Assert.IsTrue(_calls.Exists(c => c.StartsWith("useGameItem {\"id\":\"special-soldier-revive\",\"ref\":\"revive:")), string.Join(" | ", _calls));

            hp.ApplyDamage(99999f, Vector3.zero);
            Assert.IsFalse(d.CanRevive, "none left");
        }
    }
}
