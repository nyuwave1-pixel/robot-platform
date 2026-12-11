using System;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>How a gunshot changes with distance, so a far firefight sounds far: it arrives later (speed of sound),
    /// loses its highs (low-pass), and the sharp near "crack" gives way to a duller far "boom" plus room tail.
    /// Engine-free; Runtime/SliceFx.cs applies it to the pooled AudioSources (PlayDelayed + AudioLowPassFilter).</summary>
    public static class ShotDistance
    {
        public const float SpeedOfSound = 343f;   // m/s in air at 20 °C
        /// <summary>Below this the shot is pure near layer; beyond <see cref="FarFull"/> it is pure far layer.</summary>
        public const float NearEnd = 25f, FarFull = 90f;
        /// <summary>Delays shorter than this are not audible as a gap and are skipped (avoids a delayed start for close shots).</summary>
        public const float MinAudibleDelay = 0.03f;

        /// <summary>Seconds before the sound reaches the listener; 0 when the gap would not be heard.</summary>
        public static float Delay(float distance)
        {
            if (!(distance > 0f)) return 0f;
            float d = distance / SpeedOfSound;
            return d < MinAudibleDelay ? 0f : d;
        }

        /// <summary>Weight of the near (bright) layer: 1 up to <see cref="NearEnd"/>, 0 from <see cref="FarFull"/>, smooth in between.</summary>
        public static float NearWeight(float distance)
        {
            if (distance <= NearEnd) return 1f;
            if (distance >= FarFull) return 0f;
            float t = (distance - NearEnd) / (FarFull - NearEnd);
            return 1f - t * t * (3f - 2f * t);
        }

        public static float FarWeight(float distance) => 1f - NearWeight(distance);

        /// <summary>Low-pass cutoff in Hz: open (22 kHz) close by, falling with distance (air absorbs highs), never below 900 Hz
        /// so the shot stays recognisable. Indoors the walls take even more of the top end.</summary>
        public static float LowPassHz(float distance, bool occluded = false)
        {
            float d = Math.Max(0f, distance);
            float hz = 22000f * (float)Math.Exp(-d / 110f);
            if (occluded) hz *= 0.35f;
            return Math.Max(900f, Math.Min(22000f, hz));
        }

        /// <summary>Playback rate for the far layer: slightly lower = heavier, duller boom (1 when near).</summary>
        public static float Pitch(float distance) => 1f - 0.12f * FarWeight(distance);
    }

    /// <summary>Side-chain style ducking: a loud event (explosion, being hit) briefly lowers music and ambience so the event
    /// reads clearly, then they come back. The strongest active duck wins; a weaker one never cuts a stronger one short.</summary>
    public sealed class Ducker
    {
        public float Attack = 0.05f, Release = 0.8f;
        float _target = 1f, _hold, _level = 1f;
        public int Triggers { get; private set; }

        /// <summary>Current gain for the ducked buses (1 = no ducking).</summary>
        public float Level => _level;

        /// <summary>Duck to <paramref name="gain"/> (0..1) for <paramref name="hold"/> seconds, then release.</summary>
        public void Duck(float gain, float hold)
        {
            gain = Math.Max(0f, Math.Min(1f, gain));
            hold = Math.Max(0f, hold);
            Triggers++;
            if (_hold > 0f && gain > _target) { _hold = Math.Max(_hold, hold * 0.5f); return; }   // weaker: just stretch a little
            _target = gain; _hold = Math.Max(_hold, hold);
        }

        public void Update(float dt)
        {
            if (dt <= 0f) return;
            if (_hold > 0f) { _hold -= dt; if (_hold <= 0f) { _hold = 0f; _target = 1f; } }
            float goal = _hold > 0f ? _target : 1f;
            float rate = goal < _level ? (1f / Math.Max(0.001f, Attack)) : (1f / Math.Max(0.001f, Release));
            _level = goal < _level ? Math.Max(goal, _level - rate * dt) : Math.Min(goal, _level + rate * dt);
        }
    }
}
