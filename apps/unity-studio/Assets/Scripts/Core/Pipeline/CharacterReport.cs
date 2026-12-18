using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;

namespace SpecialSoldier.Core.Pipeline
{
    /// <summary>
    /// What Control Center ▸ Characters shows for a pipeline character (roadmap phase 6/10): the locomotion blend of each
    /// stance with clip speed and stride, rig problems that stop a clean Humanoid import, and whether the speeds a
    /// built prefab's CharacterLocomotion uses still match the manifest (they drift when the Blender clips change and
    /// the Animator is not rebuilt).
    /// </summary>
    public static class CharacterReport
    {
        static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
        public const float SpeedTolerance = 0.01f;

        /// <summary>One line per stance, e.g. "Stand: Idle 0 m/s · Walk 1.4 m/s (1.87 m a cycle) · Run 4.2 m/s (3.15 m a cycle)".</summary>
        public static List<string> StanceLines(ManifestAsset a)
        {
            var set = LocomotionSet.From(a);
            var lines = new List<string>();
            foreach (LocoStance s in Enum.GetValues(typeof(LocoStance)))
            {
                if (!set.Has(s)) { lines.Add($"{s}: no clips"); continue; }
                lines.Add($"{s}: " + string.Join(" · ", set.ByStance[s].Select(c =>
                {
                    float v = c.Speed.Value;
                    string stride = v > 0 ? string.Format(Inv, " ({0:0.##} m a cycle)", v * c.Seconds) : "";
                    return string.Format(Inv, "{0} {1:0.##} m/s{2}{3}", c.Name, v, stride, c.Loop ? "" : ", NOT LOOPING");
                })));
            }
            return lines;
        }

        /// <summary>Things that stop the character from importing and animating cleanly (empty = fine).</summary>
        public static List<string> Problems(ManifestAsset a)
        {
            var p = new List<string>();
            if (a.Rig == null) { p.Add($"{a.Name}: no rig in the manifest"); return p; }
            if (!a.Rig.IsHumanoid) p.Add($"{a.Name}: rig is {a.Rig.Type}, not humanoid" + (a.Rig.Missing.Length > 0 ? " — missing " + string.Join(", ", a.Rig.Missing) : ""));
            if (a.Rig.MaxInfluences > 4) p.Add($"{a.Name}: {a.Rig.MaxInfluences} bone influences per vertex (Unity skins with 4 at most by default)");
            var set = LocomotionSet.From(a);
            if (!set.Has(LocoStance.Stand)) p.Add($"{a.Name}: no standing locomotion clips (Idle/Walk/Run)");
            foreach (var kv in set.ByStance)
            {
                var clips = kv.Value;
                if (clips[0].Speed.Value > 0.05f) p.Add($"{a.Name}: {kv.Key} has no idle (slowest clip {clips[0].Name} is {clips[0].Speed.Value.ToString("0.##", Inv)} m/s)");
                foreach (var c in clips.Where(c => !c.Loop)) p.Add($"{a.Name}: {c.Name} is a locomotion clip but does not loop");
                foreach (var g in clips.GroupBy(c => c.Speed.Value).Where(g => g.Count() > 1))
                    p.Add($"{a.Name}: {string.Join(" and ", g.Select(c => c.Name))} share {g.Key.ToString("0.##", Inv)} m/s, so the {kv.Key} blend cannot tell them apart");
            }
            return p;
        }

        /// <summary>Null when <paramref name="runtime"/> (a prefab's CharacterLocomotion speeds) matches the manifest for
        /// <paramref name="stance"/>, otherwise a line saying what differs and that the Animator needs rebuilding.</summary>
        public static string SpeedMismatch(ManifestAsset a, LocoStance stance, float[] runtime)
        {
            var set = LocomotionSet.From(a);
            var want = set.Has(stance) ? set.ByStance[stance].Select(c => c.Speed.Value).ToArray() : Array.Empty<float>();
            runtime = runtime ?? Array.Empty<float>();
            bool same = want.Length == runtime.Length && want.Zip(runtime, (x, y) => Math.Abs(x - y) <= SpeedTolerance).All(b => b);
            if (same) return null;
            return $"{stance}: prefab uses [{Join(runtime)}] m/s, manifest says [{Join(want)}] — press Build Animator";
        }

        static string Join(float[] v) => string.Join(", ", v.Select(x => x.ToString("0.##", Inv)));
    }
}
