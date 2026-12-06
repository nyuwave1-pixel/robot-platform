using System;
using System.Collections.Generic;
using SpecialSoldier.Core.Vfx;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>Recorded footstep sets (Kenney "Impact Sounds", CC0) under Resources/Audio/Footsteps/footstep_&lt;set&gt;_00N.</summary>
    public enum FootstepSet { Concrete, Grass, Wood, Snow }   // the pack's carpet set repeats recordings (2 of 5 are byte-identical), so it is not used

    public enum StepGait { Walk, Sprint, Crouch, Prone }

    public readonly struct FootstepEvent
    {
        public readonly FootstepSet Set;
        public readonly int Clip;            // 0..ClipsPerSet-1
        public readonly float Volume, Pitch;  // 0..1, ~0.85..1.15
        public FootstepEvent(FootstepSet set, int clip, float volume, float pitch) { Set = set; Clip = clip; Volume = volume; Pitch = pitch; }
        public string ResourcePath => $"Audio/Footsteps/footstep_{Footsteps.SetName(Set)}_{Clip:000}";
    }

    /// <summary>
    /// Footstep rules (engine-free): which set a surface uses, when the next step falls, how loud it is, and a clip
    /// order that never plays the same recording twice in a row. Runtime/FootstepAudio feeds it the player's speed,
    /// stance and the surface under the feet; this class decides everything else, so it is testable without Unity.
    /// </summary>
    public sealed class Footsteps
    {
        public const int ClipsPerSet = 5;
        public const float WalkSpeed = 4.2f;  // m/s; matches PlayerMotor's walk speed scale (not read from it)

        readonly Random rng;
        readonly Dictionary<FootstepSet, int> last = new Dictionary<FootstepSet, int>();
        float distance;   // metres walked since the last step

        public Footsteps(int seed) { rng = new Random(seed); }

        public static string SetName(FootstepSet s) => s.ToString().ToLowerInvariant();

        /// <summary>Game surface → recorded set. Kenney has no metal, sand, dirt or water steps: the nearest recording is used
        /// and the pitch offset below makes it read differently (documented in docs/game-dev/unity-aaa/pipeline/AUDIO.md).</summary>
        public static FootstepSet SetFor(Surface s) => s switch
        {
            Surface.Wood => FootstepSet.Wood,
            Surface.Dirt => FootstepSet.Grass,
            Surface.Sand => FootstepSet.Snow,     // soft crunch
            Surface.Water => FootstepSet.Snow,
            _ => FootstepSet.Concrete,            // concrete, metal, glass, flesh
        };

        /// <summary>Pitch centre per surface (metal rings higher, sand lower).</summary>
        public static float PitchFor(Surface s) => s switch
        {
            Surface.Metal => 1.18f,
            Surface.Glass => 1.1f,
            Surface.Sand => 0.82f,
            Surface.Water => 0.7f,
            _ => 1f,
        };

        /// <summary>Stride length in metres; one step each time the player covers it.</summary>
        public static float Stride(StepGait st) => st switch
        {
            StepGait.Sprint => 2.1f,
            StepGait.Crouch => 1.1f,
            StepGait.Prone => 0.9f,
            _ => 1.6f,
        };

        public static float VolumeFor(StepGait st) => st switch
        {
            StepGait.Sprint => 1f,
            StepGait.Crouch => 0.35f,
            StepGait.Prone => 0.25f,
            _ => 0.6f,
        };

        /// <summary>Picks a clip index different from the previous one for this set.</summary>
        public int NextClip(FootstepSet set)
        {
            int prev = last.TryGetValue(set, out var p) ? p : -1;
            int c = rng.Next(ClipsPerSet - (prev >= 0 ? 1 : 0));
            if (prev >= 0 && c >= prev) c++;
            last[set] = c;
            return c;
        }

        /// <summary>Advance by one frame. Returns true and the event when a foot lands. Airborne frames never step.</summary>
        public bool Tick(float dt, float horizontalSpeed, bool grounded, StepGait stance, Surface surface, out FootstepEvent step)
        {
            step = default;
            if (!grounded || horizontalSpeed < 0.3f || dt <= 0) return false;
            distance += horizontalSpeed * dt;
            if (distance < Stride(stance)) return false;
            distance -= Stride(stance);
            var set = SetFor(surface);
            float jitter = (float)(rng.NextDouble() * 0.12 - 0.06);
            float vol = VolumeFor(stance) * Math.Min(1f, 0.6f + horizontalSpeed / (WalkSpeed * 2.5f));
            step = new FootstepEvent(set, NextClip(set), Math.Min(1f, vol), PitchFor(surface) + jitter);
            return true;
        }

        /// <summary>Landing after a fall: louder the harder the impact; no sound under 2 m/s.</summary>
        public FootstepEvent? Land(float fallSpeed, Surface surface)
        {
            if (fallSpeed < 2f) return null;
            var set = SetFor(surface);
            distance = 0;
            return new FootstepEvent(set, NextClip(set), Math.Min(1f, 0.5f + fallSpeed / 16f), PitchFor(surface) * 0.92f);
        }
    }
}
