using System.Collections.Generic;
using System.Linq;
using NUnit.Framework;
using SpecialSoldier.Core.Pipeline;

namespace SpecialSoldier.Core.Tests
{
    /// <summary>Blender → Unity pipeline rules: hash-based change detection, naming, LOD heights, licence classes.</summary>
    public class AssetPipelineTests
    {
        static ManifestEntry E(string name, string hash) => new ManifestEntry { Name = name, Sha256 = hash };

        [Test]
        public void OnlyChangedAndNewAssetsAreReimported()
        {
            var before = new Dictionary<string, string> { ["SM_Crate"] = "aa", ["SM_Barrel"] = "bb", ["SM_Old"] = "cc" };
            var now = new[] { E("SM_Crate", "AA"), E("SM_Barrel", "b2"), E("WP_Blade", "dd") };
            var diff = ManifestDiff.Compare(before, now);
            Assert.AreEqual(ChangeKind.Unchanged, diff.Single(d => d.Name == "SM_Crate").Kind, "hash compare ignores case");
            Assert.AreEqual(ChangeKind.Changed, diff.Single(d => d.Name == "SM_Barrel").Kind);
            Assert.AreEqual(ChangeKind.Added, diff.Single(d => d.Name == "WP_Blade").Kind);
            Assert.AreEqual(ChangeKind.Removed, diff.Single(d => d.Name == "SM_Old").Kind);
            CollectionAssert.AreEquivalent(new[] { "SM_Barrel", "WP_Blade" }, ManifestDiff.NeedsImport(diff).ToArray());
            Assert.IsTrue(ManifestDiff.Compare(null, now).All(d => d.Kind == ChangeKind.Added));
        }

        [TestCase("SM_Crate", "props", true)]
        [TestCase("SK_Soldier", "characters", true)]
        [TestCase("WP_Blade2", "weapons", true)]
        [TestCase("crate", "props", false)]
        [TestCase("SM_crate", "props", false)]
        [TestCase("SM_Crate-01", "props", false)]
        [TestCase("SK_Soldier", "props", false)]
        public void AssetNames(string name, string category, bool ok) => Assert.AreEqual(ok, AssetNaming.IsValidAssetName(name, category, out _));

        [Test]
        public void LodAndColliderChildNames()
        {
            Assert.AreEqual(0, AssetNaming.LodIndex("SM_Crate_LOD0"));
            Assert.AreEqual(2, AssetNaming.LodIndex("SM_Crate_LOD2"));
            Assert.AreEqual(-1, AssetNaming.LodIndex("SM_Crate"));
            Assert.AreEqual(-1, AssetNaming.LodIndex("SM_Crate_LODx"));
            Assert.IsTrue(AssetNaming.IsCollider("SM_Crate_Collider"));
            Assert.IsTrue(AssetNaming.IsCollider("UCX_SM_Crate"));
            Assert.IsFalse(AssetNaming.IsCollider("SM_Crate_LOD0"));
        }

        [Test]
        public void LodHeightsDecreaseAndStayInRange()
        {
            var h = LodPolicy.TransitionHeights(new[] { 2000, 1000, 500 });
            Assert.AreEqual(3, h.Length);
            for (int i = 0; i < h.Length; i++)
            {
                Assert.That(h[i], Is.GreaterThan(LodPolicy.CullHeight).And.LessThan(1f));
                if (i > 0) Assert.Less(h[i], h[i - 1]);
            }
            Assert.IsEmpty(LodPolicy.TransitionHeights(new int[0]));
        }

        [Test]
        public void LodChainCheckFlagsLevelsThatDoNotShrink()
        {
            Assert.IsEmpty(LodPolicy.Check("SM_Crate", new[] { 100, 50, 25 }));
            Assert.AreEqual(1, LodPolicy.Check("SM_Crate", new[] { 100, 120, 25 }).Count);
            Assert.AreEqual(1, LodPolicy.Check("SM_Crate", new int[0]).Count);
        }

        [Test]
        public void LicenceClasses()
        {
            Assert.AreEqual(LicenseClass.Permissive, LicenseClassifier.Classify("MIT License\nPermission is hereby granted, free of charge, to any person"));
            Assert.AreEqual(LicenseClass.PublicDomain, LicenseClassifier.Classify("This is free and unencumbered software released into the public domain."));
            Assert.AreEqual(LicenseClass.PublicDomain, LicenseClassifier.Classify("Creative Commons Legal Code\n\nCC0 1.0 Universal"));
            Assert.AreEqual(LicenseClass.CopyleftStrong, LicenseClassifier.Classify("GNU GENERAL PUBLIC LICENSE Version 3"));
            Assert.AreEqual(LicenseClass.UnityCompanion, LicenseClassifier.Classify("Licensed under the Unity Companion License for Unity-dependent projects"));
            Assert.AreEqual(LicenseClass.NonCommercial, LicenseClassifier.Classify("CC BY-NC 4.0"));
            Assert.AreEqual(LicenseClass.Unknown, LicenseClassifier.Classify(""));
            Assert.IsFalse(LicenseClassifier.CommercialUseAllowed(LicenseClass.CopyleftStrong));
            Assert.IsTrue(LicenseClassifier.CommercialUseAllowed(LicenseClass.UnityCompanion));
            Assert.IsFalse(LicenseClassifier.MayCopyCode(LicenseClass.UnityCompanion), "Unity Companion code stays Unity-only, not copied wholesale");
        }
    }
}
