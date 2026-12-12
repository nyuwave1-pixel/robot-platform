using System;
using System.IO;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Pipeline;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>BIT PARK 3D library on the Unity side: the committed catalog and profiles parse, nothing unapproved can be
    /// imported, folders/bundles follow the category table, and the C# profile rules agree with the node CLI.</summary>
    public class AssetLibraryTests
    {
        static string RepoRoot()
        {
#if UNITY_5_3_OR_NEWER
            return Path.GetFullPath(Path.Combine(UnityEngine.Application.dataPath, "..", "..", ".."));
#else
            for (var d = new DirectoryInfo(AppContext.BaseDirectory); d != null; d = d.Parent)
                if (Directory.Exists(Path.Combine(d.FullName, "tools", "asset-library"))) return d.FullName;
            throw new DirectoryNotFoundException("repo root");
#endif
        }

        static AssetLibrary Catalog() => AssetLibrary.Parse(File.ReadAllText(Path.Combine(RepoRoot(), "assets3d", "catalog-all.json")));
        static AssetProfiles Profiles() => AssetProfiles.Parse(File.ReadAllText(Path.Combine(RepoRoot(), "tools", "asset-library", "profiles.json")));

        [Test]
        public void CommittedCatalogParsesAndNothingIsImportableWithoutApproval()
        {
            var lib = Catalog();
            Assert.GreaterOrEqual(lib.Assets.Count, 25);
            var crate = lib.Find("BP-PRP-000001");
            Assert.AreEqual("Wooden Crate 01", crate.Name);
            Assert.AreEqual("CC0-1.0", crate.License);
            Assert.AreEqual(6576, crate.Tris);
            Assert.AreEqual(new[] { 6576, 3288, 1643 }, crate.Lods.ToArray());
            Assert.IsTrue(crate.ImportFiles.Any(f => f.Format == "fbx"));
            foreach (var a in lib.Assets.Where(a => a.Approval != "approved"))
                Assert.IsNotEmpty(AssetLibrary.ImportBlockers(a), a.Id);
            var cesium = lib.Find("BP-CHR-000001");
            Assert.AreEqual("quarantine", cesium.Stage);
            Assert.IsTrue(AssetLibrary.ImportBlockers(cesium).Any(b => b.Contains("licence")));
        }

        [Test]
        public void ApprovedAssetWithoutBlockersMayBeImported()
        {
            const string json = "{\"schema\":\"bitpark-3d-catalog/1\",\"assets\":[{\"id\":\"BP-PRP-000009\",\"name\":\"Box\",\"category\":\"PRP\"," +
                "\"approval\":\"approved\",\"stage\":\"approved\",\"games\":[\"survival-world\"],\"platforms\":[\"pc\",\"web\"]," +
                "\"license\":{\"spdx\":\"CC-BY-4.0\",\"attribution\":true,\"text\":\"Box by A\"},\"stats\":{\"tris\":12}," +
                "\"files\":[{\"role\":\"processed\",\"path\":\"processed/BP-PRP-000009/SM_Box/SM_Box.fbx\",\"format\":\"fbx\",\"bytes\":10,\"sha256\":\"x\"}],\"blockers\":[]}]}";
            var lib = AssetLibrary.Parse(json);
            var a = lib.Find("BP-PRP-000009");
            Assert.IsEmpty(AssetLibrary.ImportBlockers(a));
            Assert.AreEqual("Assets/BITPARK/3D/Props/BP-PRP-000009/SM_Box.fbx", AssetLibrary.UnityPath(a, a.Files[0]));
            Assert.AreEqual("bitpark/survival-world/props", AssetLibrary.BundleName("Survival-World", "PRP"));
            Assert.AreEqual(1, lib.Search("box", game: "survival-world", platform: "web", approvedOnly: true).Count);
            Assert.AreEqual(0, lib.Search(platform: "mobile").Count);
            a.CreditText = "";
            Assert.IsTrue(AssetLibrary.ImportBlockers(a).Contains("credit text missing"));
            Assert.Throws<ArgumentException>(() => AssetLibrary.UnityFolder("XYZ"));
        }

        [Test]
        public void ProfilesMatchTheNodeRules()
        {
            var p = Profiles();
            CollectionAssert.IsSubsetOf(new[] { "mmorpg", "fps", "casual", "idle", "prop" }, p.Profiles.ToArray());
            Assert.AreEqual("humanoid", p.Rig("mmorpg"));
            // same expectations as tools/asset-library/test.mjs
            CollectionAssert.AreEqual(new[] { "Skill", "Victory" },
                p.MissingClips("mmorpg", new[] { "Idle_Loop", "Walk_Loop", "Sprint_Loop", "Sword_Attack", "Death01", "Jump_Start", "Hit_Chest" }));
            CollectionAssert.AreEqual(new[] { "Idle", "Jump", "Celebrate", "Emote" }, p.MissingClips("casual", new[] { "Run", "Survey", "Walk" }));
            var r = p.BudgetReport("prop", 6576, 1024);
            Assert.IsTrue(r.Any(l => l.StartsWith("pc OK")));
            Assert.IsTrue(r.Any(l => l.StartsWith("mobile OVER")));
            Assert.AreEqual(3, p.LodScreenHeights("mobile").Length);
            Assert.Throws<ArgumentException>(() => p.Rig("nope"));
        }
    }
}
