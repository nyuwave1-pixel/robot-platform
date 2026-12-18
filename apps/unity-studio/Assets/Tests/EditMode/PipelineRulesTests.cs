using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Audio;
using SpecialSoldier.Core.Net;
using SpecialSoldier.Core.Pipeline;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Blender→Unity pipeline rules, the committed manifest, the licence registry and footstep rules.</summary>
    public class PipelineRulesTests
    {
        static string ProjectDir
        {
            get
            {
#if UNITY_5_3_OR_NEWER
                return Path.GetFullPath(Path.Combine(UnityEngine.Application.dataPath, ".."));
#else
                for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
                    if (Directory.Exists(Path.Combine(d.FullName, "Assets", "Scripts", "Core"))) return d.FullName;
                throw new DirectoryNotFoundException("apps/unity-studio not found above " + AppContext.BaseDirectory);
#endif
            }
        }

        static string Read(params string[] parts) => File.ReadAllText(Path.Combine(new[] { ProjectDir }.Concat(parts).ToArray()));

        const string ManifestRel = "Assets/_Project/Art/Pipeline/pipeline-manifest.json";

        // ------------------------------------------------------------- budgets parity

        [Test]
        public void BudgetsMatchTheBlenderSide()
        {
            var j = (JsonObject)MiniJson.Parse(Read("BlenderPipeline~", "budgets.json"));
            Assert.AreEqual("ss-asset-budgets/1", j.Str("schema"));
            CollectionAssert.AreEqual(AssetRules.LodRatios, j.Arr("lodRatios").Select(x => (float)(double)x).ToArray());
            CollectionAssert.AreEqual(AssetRules.LodScreenHeights, j.Arr("lodScreenHeights").Select(x => (float)(double)x).ToArray());
            Assert.AreEqual(AssetRules.LodMinTris, j.Int("lodMinTris"));
            var cats = j.Obj("categories");
            CollectionAssert.AreEquivalent(AssetRules.Budgets.Keys.ToArray(), cats.Keys.ToArray());
            foreach (var kv in AssetRules.Budgets)
            {
                var c = cats.Obj(kv.Key);
                Assert.AreEqual(kv.Value.Prefix, c.Str("prefix"), kv.Key);
                Assert.AreEqual(kv.Value.MaxTrisLod0, c.Int("maxTrisLod0"), kv.Key);
                Assert.AreEqual(kv.Value.MaxTexture, c.Int("maxTexture"), kv.Key);
                Assert.AreEqual(kv.Value.Lods, c.Int("lods"), kv.Key);
                Assert.AreEqual(kv.Value.Collision, AssetRules.ParseCollision(c.Str("collision")), kv.Key);
            }
        }

        [Test]
        public void ScreenHeightsDecrease()
        {
            for (int n = 1; n <= 4; n++)
            {
                var h = AssetRules.ScreenHeightsFor(n);
                Assert.AreEqual(n, h.Length);
                for (int i = 1; i < n; i++) Assert.Less(h[i], h[i - 1]);
                Assert.Greater(h[n - 1], 0f);
            }
            Assert.AreEqual(4, AssetRules.ScreenHeightsFor(9).Length);
        }

        [TestCase("SM_SupplyCrate", "prop", true)]
        [TestCase("SK_Soldier", "character", true)]
        [TestCase("SM_Soldier", "character", false)]
        [TestCase("sm_crate", "prop", false)]
        [TestCase("SM_crate", "prop", false)]
        [TestCase("SM_Supply Crate", "prop", false)]
        [TestCase("FX_Dust", "vfx", true)]
        public void Naming(string name, string category, bool ok) => Assert.AreEqual(ok, AssetRules.IsValidName(name, category));

        // ------------------------------------------------------------- the committed manifest (real Blender output)

        [Test]
        public void CommittedManifestPassesEveryRule()
        {
            var m = AssetManifest.Parse(Read(ManifestRel));
            Assert.GreaterOrEqual(m.Assets.Count, 5);
            StringAssert.StartsWith("5.3", m.Blender);
            foreach (var a in m.Assets)
            {
                var errors = AssetRules.Check(a).Where(i => i.Severity == Severity.Error).ToList();
                Assert.IsEmpty(errors, string.Join("\n", errors));
                Assert.IsTrue(File.Exists(Path.Combine(ProjectDir, "Assets/_Project/Art/Pipeline", a.Fbx)), a.Fbx);
            }
        }

        [Test]
        public void CommittedFbxFilesMatchTheirHashes()
        {
            var m = AssetManifest.Parse(Read(ManifestRel));
            var dir = Path.Combine(ProjectDir, "Assets/_Project/Art/Pipeline");
            var plan = ImportPlanner.Plan(m, null, a => Sha256(Path.Combine(dir, a.Fbx)));
            Assert.IsTrue(plan.All(p => p.Action == ImportAction.Import), string.Join("\n", plan));
        }

        static string Sha256(string path)
        {
            if (!File.Exists(path)) return null;
            using var s = File.OpenRead(path);
            using var h = System.Security.Cryptography.SHA256.Create();
            return BitConverter.ToString(h.ComputeHash(s)).Replace("-", "").ToLowerInvariant();
        }

        // ------------------------------------------------------------- manifest parsing / planning

        const string Sample = @"{""schema"":""ss-asset-manifest/1"",""blender"":""5.3.0"",""assets"":[
          {""name"":""SM_A"",""category"":""prop"",""fbx"":""SM_A/SM_A.fbx"",""fbxSha256"":""" + H1 + @""",""lods"":[{""level"":0,""tris"":900},{""level"":1,""tris"":450}],
           ""lodScreenHeights"":[0.5,0.22],""collision"":""convex"",""pivot"":""bottom-center"",""size"":[1,0.9,1],""lightmapUV"":true,""materials"":[""M_A""],""warnings"":[""generated UVs: UV0""]},
          {""name"":""SM_B"",""category"":""prop"",""fbx"":""SM_B/SM_B.fbx"",""fbxSha256"":""" + H2 + @""",""lods"":[{""level"":0,""tris"":100}],""lodScreenHeights"":[0.5],
           ""collision"":""convex"",""pivot"":""bottom-center"",""size"":[1,1,1],""lightmapUV"":true}]}";
        const string H1 = "1111111111111111111111111111111111111111111111111111111111111111";
        const string H2 = "2222222222222222222222222222222222222222222222222222222222222222";

        [Test]
        public void ParsesEntries()
        {
            var m = AssetManifest.Parse(Sample);
            var a = m.Find("SM_A");
            CollectionAssert.AreEqual(new[] { 900, 450 }, a.LodTris);
            Assert.AreEqual(0.9f, a.Size[1], 1e-6);
            Assert.AreEqual("convex", a.Collision);
            CollectionAssert.AreEqual(new[] { "M_A" }, a.Materials);
            Assert.AreEqual(1, AssetRules.Check(a).Count(i => i.Severity == Severity.Info));
        }

        [Test]
        public void RejectsWrongSchemaAndBrokenJson()
        {
            Assert.Throws<FormatException>(() => AssetManifest.Parse(@"{""schema"":""other/1"",""assets"":[]}"));
            Assert.Throws<FormatException>(() => AssetManifest.Parse("{"));
            Assert.Throws<FormatException>(() => AssetManifest.Parse(@"{""schema"":""ss-asset-manifest/1"",""assets"":[{""category"":""prop""}]}"));
        }

        [Test]
        public void PlannerOnlyTouchesWhatChanged()
        {
            var m = AssetManifest.Parse(Sample);
            var imported = new Dictionary<string, string> { ["SM_A"] = H1, ["SM_B"] = "old", ["SM_Gone"] = H1 };
            var plan = ImportPlanner.Plan(m, imported, a => a.FbxSha256);
            Assert.AreEqual(ImportAction.UpToDate, plan.Single(p => p.Name == "SM_A").Action);
            Assert.AreEqual(ImportAction.Reimport, plan.Single(p => p.Name == "SM_B").Action);
            Assert.AreEqual(ImportAction.Removed, plan.Single(p => p.Name == "SM_Gone").Action);
            CollectionAssert.AreEqual(new[] { "SM_A", "SM_B", "SM_Gone" }, plan.Select(p => p.Name).ToArray());
        }

        [Test]
        public void PlannerFlagsMissingAndHandEditedFiles()
        {
            var m = AssetManifest.Parse(Sample);
            var plan = ImportPlanner.Plan(m, new Dictionary<string, string>(), a => a.Name == "SM_A" ? null : "edited");
            Assert.IsTrue(plan.All(p => p.Action == ImportAction.MissingFile));
            StringAssert.Contains("edited by hand", plan.Single(p => p.Name == "SM_B").Reason);
        }

        [Test]
        public void RulesCatchBudgetLodAndScaleErrors()
        {
            var a = AssetManifest.Parse(Sample).Find("SM_A");
            a.LodTris = new[] { 6000, 6000 };
            a.Size = new[] { 1f, 250f, 1f };
            a.Name = "SM_bad";
            var msgs = AssetRules.Check(a).Where(i => i.Severity == Severity.Error).Select(i => i.Message).ToList();
            Assert.IsTrue(msgs.Any(x => x.Contains("over the prop budget")), string.Join("|", msgs));
            Assert.IsTrue(msgs.Any(x => x.Contains("not lighter")));
            Assert.IsTrue(msgs.Any(x => x.Contains("not plausible")));
            Assert.IsTrue(msgs.Any(x => x.Contains("PascalCase")));
            a.Category = "spaceship";
            Assert.AreEqual("unknown category 'spaceship'", AssetRules.Check(a).Single().Message);
        }

        // ------------------------------------------------------------- characters (rig_pipeline.py)

        [Test]
        public void RigBudgetMatchesTheBlenderSide()
        {
            var rig = ((JsonObject)MiniJson.Parse(Read("BlenderPipeline~", "budgets.json"))).Obj("rig");
            CollectionAssert.AreEqual(RigBudget.HumanoidRequired, rig.Arr("humanoidRequired").Cast<string>().ToArray());
            Assert.AreEqual(RigBudget.MaxBones, rig.Int("maxBones"));
            Assert.AreEqual(RigBudget.MaxInfluences, rig.Int("maxInfluences"));
            CollectionAssert.AreEqual(RigBudget.LoopClipKeywords, rig.Arr("loopClipKeywords").Cast<string>().ToArray());
        }

        [Test]
        public void CommittedCharacterIsHumanoidWithLocomotion()
        {
            var a = AssetManifest.Parse(Read(ManifestRel)).Find("SK_Operator");
            Assert.IsNotNull(a, "run: python BlenderPipeline~/run.py --characters");
            Assert.IsTrue(a.IsCharacter && a.Rig.IsHumanoid);
            CollectionAssert.IsSubsetOf(RigBudget.HumanoidRequired, a.Rig.HumanoidMap.Keys.ToArray());
            Assert.LessOrEqual(a.Rig.MaxInfluences, RigBudget.MaxInfluences);
            foreach (var c in a.Clips)
            {
                Assert.IsTrue(c.Loop, c.Name);
                Assert.AreEqual("SK_Operator_Rig|" + c.Name, c.Take);
            }
            var loco = LocomotionSet.From(a);
            CollectionAssert.AreEqual(new[] { "Idle", "Walk", "Run" }, loco.ByStance[LocoStance.Stand].Select(c => c.Name).ToArray());
            CollectionAssert.AreEqual(new[] { "CrouchIdle", "CrouchWalk" }, loco.ByStance[LocoStance.Crouch].Select(c => c.Name).ToArray());
            CollectionAssert.AreEqual(new[] { "ProneIdle", "Crawl" }, loco.ByStance[LocoStance.Prone].Select(c => c.Name).ToArray());
        }

        [Test]
        public void LocomotionBlendsBySpeedAndStopsFootSliding()
        {
            var a = AssetManifest.Parse(Read(ManifestRel)).Find("SK_Operator");
            var loco = LocomotionSet.From(a);
            CollectionAssert.AreEqual(new[] { 1f, 0f, 0f }, loco.Weights(LocoStance.Stand, 0f));
            var mid = loco.Weights(LocoStance.Stand, 2.8f);                        // halfway between Walk 1.4 and Run 4.2
            Assert.AreEqual(0f, mid[0]); Assert.AreEqual(0.5f, mid[1], 1e-4); Assert.AreEqual(0.5f, mid[2], 1e-4);
            CollectionAssert.AreEqual(new[] { 0f, 0f, 1f }, loco.Weights(LocoStance.Stand, 9f));
            Assert.AreEqual(1f, loco.PlaybackRate(LocoStance.Stand, 1.4f), 1e-4);   // authored speed: normal rate
            Assert.AreEqual(1.6f, loco.PlaybackRate(LocoStance.Stand, 9f), 1e-4);   // faster than any clip: capped
            Assert.AreEqual(1f, loco.PlaybackRate(LocoStance.Stand, 0f));           // idle keeps its own pace
            Assert.AreEqual(0.6f / 0.45f, loco.PlaybackRate(LocoStance.Prone, 0.6f), 1e-4);
        }

        [Test]
        public void CharacterRulesCatchMissingBonesAndBadClips()
        {
            var a = AssetManifest.Parse(Read(ManifestRel)).Find("SK_Operator");
            a.Rig.HumanoidMap.Remove("LeftHand");
            a.Rig.MaxInfluences = 6;
            a.Clips[0].Loop = false;
            a.Clips.Add(new ClipInfo { Name = a.Clips[1].Name, Take = "x", Frames = 0, Fps = 24, Speed = 40 });
            var msgs = AssetRules.Check(a).Select(i => i.Severity + " " + i.Message).ToList();
            Assert.IsTrue(msgs.Any(m => m.StartsWith("Error not Humanoid, missing bones: LeftHand")), string.Join("|", msgs));
            Assert.IsTrue(msgs.Any(m => m.StartsWith("Error 6 bone influences")));
            Assert.IsTrue(msgs.Any(m => m.StartsWith("Warning clip 'Crawl' looks like a loop")));
            Assert.IsTrue(msgs.Any(m => m.Contains("twice")));
            Assert.IsTrue(msgs.Any(m => m.Contains("has no frames")));
            Assert.IsTrue(msgs.Any(m => m.Contains("not plausible")));
            a.Rig = null;
            Assert.IsTrue(AssetRules.Check(a).Any(i => i.Message.StartsWith("character without a rig")));
        }

        // ------------------------------------------------------------- licence registry

        [Test]
        public void RegistryFollowsThePolicy()
        {
            var r = LicenseRegistry.Parse(Read("ASSET_SOURCE_REGISTRY.json"));
            Assert.GreaterOrEqual(r.Sources.Count, 10);
            Assert.IsEmpty(r.PolicyViolations(), string.Join("\n", r.PolicyViolations()));
            Assert.IsTrue(r.CanShip("kenney-impact-sounds"));
            Assert.IsFalse(r.CanShip("blender-act"), "GPL add-on: tool only");
            Assert.IsFalse(r.CanShip("unity-vfxgraph-samples"), "reference only");
            Assert.IsFalse(r.CanShip("does-not-exist"));
        }

        [Test]
        public void PolicyCatchesWrongDecisions()
        {
            var json = Read("ASSET_SOURCE_REGISTRY.json")
                .Replace(@"""decision"": ""tool-only""", @"""decision"": ""approved""");
            var r = LicenseRegistry.Parse(json);
            Assert.IsTrue(r.PolicyViolations().Any(v => v.StartsWith("blender-act")));
            Assert.AreEqual(LicenseClass.Unknown, r.Classify("WTFPL-ish"));
            Assert.AreEqual(LicenseClass.UnityOnly, r.Classify("Unity-Companion-License"));
        }

        [Test]
        public void EveryShippedThirdPartyFileIsInTheLedger()
        {
            var ledger = Read("ASSET_LICENSES.md");
            foreach (var f in Directory.GetFiles(Path.Combine(ProjectDir, "Assets/Resources/Audio/Footsteps"), "*.ogg"))
                StringAssert.Contains("footstep_", ledger, Path.GetFileName(f));
            StringAssert.Contains("Kenney", ledger);
            StringAssert.Contains("kenney-impact-sounds", Read("THIRD_PARTY_NOTICES.md"));
        }

        // ------------------------------------------------------------- footsteps

        [Test]
        public void FootstepClipsExistForEverySet()
        {
            foreach (FootstepSet s in Enum.GetValues(typeof(FootstepSet)))
                for (int i = 0; i < Footsteps.ClipsPerSet; i++)
                {
                    var ev = new FootstepEvent(s, i, 1, 1);
                    Assert.IsTrue(File.Exists(Path.Combine(ProjectDir, "Assets/Resources", ev.ResourcePath + ".ogg")), ev.ResourcePath);
                }
        }

        [Test]
        public void NeverTheSameClipTwiceInARow()
        {
            var f = new Footsteps(42);
            int prev = -1;
            var seen = new HashSet<int>();
            for (int i = 0; i < 500; i++)
            {
                int c = f.NextClip(FootstepSet.Grass);
                Assert.AreNotEqual(prev, c);
                Assert.That(c, Is.InRange(0, Footsteps.ClipsPerSet - 1));
                seen.Add(c);
                prev = c;
            }
            Assert.AreEqual(Footsteps.ClipsPerSet, seen.Count, "every recording gets used");
        }

        [Test]
        public void StepCadenceFollowsStrideAndStance()
        {
            int Count(StepGait st, float speed)
            {
                var f = new Footsteps(1);
                int n = 0;
                for (int i = 0; i < 600; i++) if (f.Tick(1f / 60f, speed, true, st, Surface.Concrete, out _)) n++; // 10 s
                return n;
            }
            Assert.AreEqual(26, Count(StepGait.Walk, 4.2f));        // 42 m / 1.6 m
            Assert.AreEqual(30, Count(StepGait.Sprint, 6.5f));      // 65 m / 2.1 m
            Assert.AreEqual(18, Count(StepGait.Crouch, 2.0f));      // 20 m / 1.1 m
            Assert.AreEqual(0, Count(StepGait.Walk, 0.1f));         // standing still
        }

        [Test]
        public void AirborneNeverStepsAndLandingScales()
        {
            var f = new Footsteps(3);
            for (int i = 0; i < 300; i++) Assert.IsFalse(f.Tick(1f / 60f, 6f, false, StepGait.Sprint, Surface.Dirt, out _));
            Assert.IsNull(f.Land(1.5f, Surface.Dirt));
            var soft = f.Land(3f, Surface.Dirt).Value;
            var hard = f.Land(12f, Surface.Dirt).Value;
            Assert.Greater(hard.Volume, soft.Volume);
            Assert.AreEqual(FootstepSet.Grass, hard.Set);
        }

        [Test]
        public void SurfacesMapToRecordedSets()
        {
            Assert.AreEqual(FootstepSet.Wood, Footsteps.SetFor(Surfaces.FromName("SupplyCrate")));
            Assert.AreEqual(FootstepSet.Snow, Footsteps.SetFor(Surfaces.FromName("Ground_03")));   // beach sand
            Assert.AreEqual(FootstepSet.Concrete, Footsteps.SetFor(Surface.Metal));
            Assert.Greater(Footsteps.PitchFor(Surface.Metal), 1.1f);
            Assert.Less(Footsteps.VolumeFor(StepGait.Crouch), Footsteps.VolumeFor(StepGait.Walk));
            Assert.Less(Footsteps.VolumeFor(StepGait.Walk), Footsteps.VolumeFor(StepGait.Sprint));
        }
    }
}
