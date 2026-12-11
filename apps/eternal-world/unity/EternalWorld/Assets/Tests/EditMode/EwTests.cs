using System.IO;
using EternalWorld.Data;
using EternalWorld.Net;
using EternalWorld.UI;
using EternalWorld.Vfx;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.VFX;

namespace EternalWorld.Tests
{
    public class DataTests
    {
        [Test]
        public void LoadsExportedGameData()
        {
            var d = EwData.Load();
            Assert.AreEqual(4, d.classes.Length, "직업 4개");
            Assert.GreaterOrEqual(d.zones.Length, 4);
            Assert.GreaterOrEqual(d.monsters.Length, 12);
            Assert.GreaterOrEqual(d.nodes.Length, 13);
            foreach (var z in d.zones)
            {
                foreach (var m in z.monsters) Assert.NotNull(d.Monster(m), $"{z.id} 몬스터 {m}");
                foreach (var n in z.nodes) Assert.AreEqual(z.id, d.ZoneOfNode(n).id, $"{n} 지역");
            }
            foreach (var c in d.classes)
            {
                Assert.NotNull(d.StrikeOf(c.id), $"{c.id} 스킬");
                Assert.Greater(c.interval, 0);
            }
        }

        [Test]
        public void UnknownIdsFallBackSafely()
        {
            var d = EwData.Load();
            Assert.AreEqual(d.classes[0].id, d.Class("nope").id);
            Assert.IsNull(d.Monster("nope"));
            Assert.IsNull(d.Zone(null));
        }

        [Test]
        public void HexColor()
        {
            var c = EwData.Hex("#ff8000");
            Assert.AreEqual(1f, c.r, 0.01f);
            Assert.AreEqual(0.5f, c.g, 0.01f);
            Assert.AreEqual(0f, c.b, 0.01f);
            Assert.AreEqual(0.5f, EwData.Hex("#ff8000", 0.5f).r, 0.01f);
        }
    }

    public class ApiParseTests
    {
        static string Fixture(string name) => File.ReadAllText(Path.Combine(Application.dataPath, "Tests/EditMode/Fixtures", name));

        [Test]
        public void CharacterWithoutSummary()
        {
            var r = EwApi.ParseCharacter(Fixture("character_no_summary.json"));
            Assert.IsFalse(r.hasSummary, "summary:null 은 정산 결과 없음");
            Assert.AreEqual("mage", r.character.classId);
            Assert.AreEqual(1, r.character.level);
            Assert.AreEqual(120, r.character.expToNext);
            Assert.AreEqual(1.5f, r.character.derived.interval, 0.001f);
            Assert.NotNull(r.character.activity);
            Assert.AreEqual("hunt", r.character.activity.type);
            Assert.AreEqual("boar", r.character.activity.monsterId);
            Assert.AreEqual(28800f, r.character.capSec);
            Assert.IsFalse(r.character.derived.skills != null && r.character.derived.skills.strike != null && r.character.derived.skills.strike.IsSet, "1레벨은 스킬 없음");
        }

        [Test]
        public void CharacterWithSummaryAndNoActivity()
        {
            var r = EwApi.ParseCharacter(Fixture("character_with_summary.json"));
            Assert.IsTrue(r.hasSummary);
            Assert.AreEqual(120, r.summary.kills);
            Assert.AreEqual(4200, r.summary.exp);
            Assert.AreEqual(2, r.summary.levelsGained);
            Assert.IsNull(r.character.activity, "activity:null 은 null 로 (JsonUtility 빈 객체 대신)");
        }

        [Test]
        public void MeResponse()
        {
            var me = JsonUtility.FromJson<MeResponse>(Fixture("me.json"));
            Assert.AreEqual("guest", me.account.kind);
            Assert.AreEqual(1, me.characters.Length);
            Assert.AreEqual(0, me.wallet.GP);
        }

        [Test]
        public void NullHelpers()
        {
            Assert.IsFalse(EwApi.HasNonNull("{\"summary\":null}", "summary"));
            Assert.IsFalse(EwApi.HasNonNull("{\"summary\": null}", "summary"));
            Assert.IsTrue(EwApi.HasNonNull("{\"summary\":{\"a\":1}}", "summary"));
            Assert.IsFalse(EwApi.HasNonNull("{}", "summary"));
            Assert.AreEqual("{\"b\":\"}{\",\"c\":{}}", EwApi.Section("{\"a\":1,\"x\":{\"b\":\"}{\",\"c\":{}},\"z\":2}", "x"));
        }

        [Test]
        public void RequestBodiesMatchServer()
        {
            Assert.AreEqual("{\"activity\":{\"type\":\"hunt\",\"zoneId\":\"z\",\"monsterId\":\"m\",\"nodeId\":\"\"}}",
                JsonUtility.ToJson(new ActivityRequest { activity = Activity.Hunt("z", "m") }), "JsonUtility 는 null 문자열을 \"\" 로 쓴다 — 서버는 hunt 에서 nodeId 를 무시");
            Assert.AreEqual("{\"name\":\"용사\",\"classId\":\"warrior\"}", JsonUtility.ToJson(new CreateCharacterRequest { name = "용사", classId = "warrior" }));
        }
    }

    public class VfxSettingsTests
    {
        [TearDown] public void Reset() => EwVfxSettings.Set(FxQuality.High);

        [Test]
        public void QualityDrivesVfxManagerAndBudget()
        {
            EwVfxSettings.Set(FxQuality.High);
            Assert.AreEqual(1200, EwVfxSettings.Budget);
            Assert.AreEqual(1f / 60f, VFXManager.fixedTimeStep, 1e-5f);
            Assert.AreEqual(0.05f, VFXManager.maxDeltaTime, 1e-5f);
            Assert.IsTrue(EwVfxSettings.AllowShake);

            EwVfxSettings.Set(FxQuality.Low);
            Assert.AreEqual(300, EwVfxSettings.Budget);
            Assert.AreEqual(1f / 30f, VFXManager.fixedTimeStep, 1e-5f);
            Assert.AreEqual(0.1f, VFXManager.maxDeltaTime, 1e-5f);
            Assert.IsFalse(EwVfxSettings.AllowShake);
            Assert.AreEqual("low", PlayerPrefs.GetString(EwVfxSettings.PrefKey));
        }

        [Test]
        public void ScreenFlashIsCapped() => Assert.LessOrEqual(EwVfx.MaxScreenFlash, 0.22f);

        [Test]
        public void TexturesAreGenerated()
        {
            foreach (var n in new[] { "dot", "glow", "ring", "spark", "flare", "shard", "smoke" })
            {
                var t = EwFxTextures.Get(n);
                Assert.NotNull(t, n);
                Assert.AreSame(t, EwFxTextures.Get(n), "캐시");
            }
        }
    }

    public class UiTests
    {
        [Test]
        public void Durations()
        {
            Assert.AreEqual("45초", Ui.Duration(45));
            Assert.AreEqual("2분 5초", Ui.Duration(125));
            Assert.AreEqual("8시간 0분", Ui.Duration(28800));
            Assert.AreEqual("0초", Ui.Duration(-3));
        }

        [Test]
        public void ErrorMessages()
        {
            Assert.AreEqual("서버에 연결할 수 없습니다", Hud.ErrorText("network"));
            Assert.AreEqual("some_new_code", Hud.ErrorText("some_new_code"));
        }
    }
}
