using System;
using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.Pipeline
{
    /// <summary>
    /// Rig budget for characters. Same numbers as the "rig" block of <c>BlenderPipeline~/budgets.json</c>
    /// (PipelineRulesTests.RigBudgetMatchesTheBlenderSide fails if they drift).
    /// </summary>
    public static class RigBudget
    {
        /// <summary>The 15 bones Unity's Humanoid avatar cannot do without (HumanBodyBones names).</summary>
        public static readonly string[] HumanoidRequired =
        {
            "Hips", "Spine", "Head", "LeftUpperLeg", "LeftLowerLeg", "LeftFoot", "RightUpperLeg", "RightLowerLeg",
            "RightFoot", "LeftUpperArm", "LeftLowerArm", "LeftHand", "RightUpperArm", "RightLowerArm", "RightHand",
        };
        public const int MaxBones = 75;
        public const int MaxInfluences = 4;
        public static readonly string[] LoopClipKeywords = { "idle", "walk", "run", "sprint", "crawl", "strafe", "loop" };

        public static bool LooksLikeLoop(string clip) => LoopClipKeywords.Any(k => (clip ?? "").ToLowerInvariant().Contains(k));
    }

    public enum LocoStance { Stand, Crouch, Prone }

    /// <summary>
    /// The locomotion clips of one character, by stance, ordered by ground speed. The Animator builder turns each stance into a
    /// 1D blend tree on "Speed" with these thresholds; <see cref="PlaybackRate"/> keeps the feet from sliding when the game
    /// moves the character faster or slower than the clip was made for.
    /// </summary>
    public sealed class LocomotionSet
    {
        static readonly Dictionary<LocoStance, string[]> Names = new Dictionary<LocoStance, string[]>
        {
            [LocoStance.Stand] = new[] { "Idle", "Walk", "Run", "Sprint" },
            [LocoStance.Crouch] = new[] { "CrouchIdle", "CrouchWalk", "CrouchRun" },
            [LocoStance.Prone] = new[] { "ProneIdle", "Crawl" },
        };

        public readonly Dictionary<LocoStance, List<ClipInfo>> ByStance = new Dictionary<LocoStance, List<ClipInfo>>();

        /// <summary>Locomotion clips found in the asset (unknown names are ignored; clips without a speed are skipped).</summary>
        public static LocomotionSet From(ManifestAsset a)
        {
            var set = new LocomotionSet();
            foreach (var kv in Names)
            {
                var list = kv.Value.Select(a.FindClip).Where(c => c != null && c.Speed.HasValue).OrderBy(c => c.Speed.Value).ToList();
                if (list.Count > 0) set.ByStance[kv.Key] = list;
            }
            return set;
        }

        public bool Has(LocoStance s) => ByStance.ContainsKey(s);

        /// <summary>Blend weights for 1D blending at <paramref name="speed"/> (sums to 1; clamps outside the range).</summary>
        public float[] Weights(LocoStance s, float speed)
        {
            var clips = ByStance[s];
            var w = new float[clips.Count];
            if (speed <= clips[0].Speed.Value) { w[0] = 1; return w; }
            if (speed >= clips[clips.Count - 1].Speed.Value) { w[clips.Count - 1] = 1; return w; }
            for (int i = 0; i < clips.Count - 1; i++)
            {
                float a = clips[i].Speed.Value, b = clips[i + 1].Speed.Value;
                if (speed >= a && speed <= b)
                {
                    float t = b > a ? (speed - a) / (b - a) : 0f;
                    w[i] = 1 - t; w[i + 1] = t;
                    break;
                }
            }
            return w;
        }

        /// <summary>Animator speed multiplier: the blended clip speed should equal the real ground speed (0.5x..1.6x).</summary>
        public float PlaybackRate(LocoStance s, float speed)
        {
            var clips = ByStance[s];
            var w = Weights(s, speed);
            float authored = 0f;
            for (int i = 0; i < clips.Count; i++) authored += w[i] * clips[i].Speed.Value;
            if (authored < 0.05f || speed < 0.05f) return 1f;   // standing still: idle plays at its own pace
            return Math.Max(0.5f, Math.Min(1.6f, speed / authored));
        }
    }

    public static class CharacterRules
    {
        /// <summary>Character-specific problems in a manifest entry (called by <see cref="AssetRules.Check"/>).</summary>
        public static void Check(ManifestAsset a, List<RuleIssue> list)
        {
            void Add(Severity s, string m) => list.Add(new RuleIssue(a.Name, s, m));
            if (a.Rig == null) { Add(Severity.Error, "character without a rig (run it through rig_pipeline.py)"); return; }
            var missing = RigBudget.HumanoidRequired.Where(b => !a.Rig.HumanoidMap.ContainsKey(b)).ToList();
            if (missing.Count > 0) Add(Severity.Error, "not Humanoid, missing bones: " + string.Join(", ", missing) + " (clips cannot retarget)");
            else if (!a.Rig.IsHumanoid) Add(Severity.Warning, "every Humanoid bone is mapped but the rig is marked " + a.Rig.Type);
            if (a.Rig.Bones > RigBudget.MaxBones) Add(Severity.Warning, $"{a.Rig.Bones} bones, budget {RigBudget.MaxBones}");
            if (a.Rig.MaxInfluences > RigBudget.MaxInfluences) Add(Severity.Error, $"{a.Rig.MaxInfluences} bone influences per vertex, Unity skins with at most {RigBudget.MaxInfluences}");
            if (a.Clips.Count == 0) Add(Severity.Warning, "no animation clips");
            var seen = new HashSet<string>();
            foreach (var c in a.Clips)
            {
                if (!seen.Add(c.Name)) Add(Severity.Error, $"clip '{c.Name}' twice");
                if (c.Frames <= 0 || c.Fps <= 0) Add(Severity.Error, $"clip '{c.Name}' has no frames");
                if (string.IsNullOrEmpty(c.Take)) Add(Severity.Warning, $"clip '{c.Name}' has no FBX take name");
                if (!c.Loop && RigBudget.LooksLikeLoop(c.Name)) Add(Severity.Warning, $"clip '{c.Name}' looks like a loop but is not marked loop");
                if (c.Speed.HasValue && (c.Speed < 0 || c.Speed > 12)) Add(Severity.Error, $"clip '{c.Name}' speed {c.Speed} m/s is not plausible");
            }
            if (a.Clips.Count > 0 && !LocomotionSet.From(a).Has(LocoStance.Stand)) Add(Severity.Info, "no standing locomotion clips (Idle/Walk/Run): no Animator is generated");
        }
    }
}
