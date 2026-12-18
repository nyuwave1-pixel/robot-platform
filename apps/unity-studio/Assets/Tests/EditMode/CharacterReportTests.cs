using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Pipeline;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Roadmap phase 6/10: Control Center ▸ Characters. The committed SK_Operator is clean, stride and speed lines
    /// come from the manifest, and a prefab whose speeds drifted from the manifest is reported.</summary>
    public class CharacterReportTests
    {
        static ManifestAsset Operator()
        {
#if UNITY_5_3_OR_NEWER
            string dir = Path.GetFullPath(Path.Combine(UnityEngine.Application.dataPath, ".."));
#else
            string dir = null;
            for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null && dir == null; d = d.Parent)
                if (Directory.Exists(Path.Combine(d.FullName, "Assets", "Scripts", "Core"))) dir = d.FullName;
#endif
            var json = File.ReadAllText(Path.Combine(dir, "Assets", "_Project", "Art", "Pipeline", "pipeline-manifest.json"));
            return AssetManifest.Parse(json).Find("SK_Operator");
        }

        [Test]
        public void CommittedOperatorHasNoProblemsAndShowsStrides()
        {
            var a = Operator();
            var p = CharacterReport.Problems(a);
            Assert.IsEmpty(p, string.Join("\n", p));
            var lines = CharacterReport.StanceLines(a);
            Assert.AreEqual(3, lines.Count);
            StringAssert.StartsWith("Stand: Idle 0 m/s", lines[0]);
            StringAssert.Contains("Walk 1.4 m/s (1.87 m a cycle)", lines[0]);   // 1.4 m/s × 32 frames / 24 fps
            StringAssert.Contains("Run 4.2 m/s (3.15 m a cycle)", lines[0]);    // 4.2 m/s × 18 / 24
            StringAssert.StartsWith("Prone: ProneIdle 0 m/s · Crawl 0.45 m/s", lines[2]);
        }

        [Test]
        public void PrefabSpeedsAreComparedWithTheManifest()
        {
            var a = Operator();
            Assert.IsNull(CharacterReport.SpeedMismatch(a, LocoStance.Stand, new[] { 0f, 1.4f, 4.2f }));   // CharacterLocomotion defaults
            Assert.IsNull(CharacterReport.SpeedMismatch(a, LocoStance.Prone, new[] { 0f, 0.455f }));       // within tolerance
            StringAssert.Contains("press Build Animator", CharacterReport.SpeedMismatch(a, LocoStance.Stand, new[] { 0f, 1.2f, 4.2f }));
            StringAssert.Contains("prefab uses []", CharacterReport.SpeedMismatch(a, LocoStance.Crouch, null));
        }

        [Test]
        public void BrokenCharacterIsReported()
        {
            var a = new ManifestAsset { Name = "SK_Bad", Rig = new RigInfo { Type = "generic", MaxInfluences = 6, Missing = new[] { "Hips" } } };
            a.Clips.Add(new ClipInfo { Name = "Walk", Frames = 24, Loop = false, Speed = 1.4f });
            a.Clips.Add(new ClipInfo { Name = "Run", Frames = 24, Loop = true, Speed = 1.4f });
            var all = string.Join("\n", CharacterReport.Problems(a));
            foreach (var expect in new[] { "not humanoid — missing Hips", "6 bone influences", "Stand has no idle", "Walk is a locomotion clip but does not loop", "Walk and Run share 1.4 m/s" })
                StringAssert.Contains(expect, all);
            StringAssert.Contains("NOT LOOPING", CharacterReport.StanceLines(a)[0]);
            Assert.AreEqual("Crouch: no clips", CharacterReport.StanceLines(a)[1]);
            Assert.AreEqual(1, CharacterReport.Problems(new ManifestAsset { Name = "X" }).Count);
        }
    }
}
