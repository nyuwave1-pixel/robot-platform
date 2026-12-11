using System;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>How one gunshot is heard at a distance: three layers and their timing.</summary>
    public readonly struct ShotMix
    {
        public readonly float Near, Far, Tail;   // linear gains of the three layers (0..1, before the bus gain)
        public readonly float Delay;             // seconds until the direct sound arrives (speed of sound)
        public readonly float TailDelay;         // seconds after the direct sound that the echo / room tail starts
        public readonly float LowpassHz;         // air absorption on the direct layers
        public readonly float FarPitch;          // playback rate of the far layer (a dull, lower crack)
        public readonly bool Audible;
        public ShotMix(float near, float far, float tail, float delay, float tailDelay, float lowpassHz, float farPitch, bool audible)
        { Near = near; Far = far; Tail = tail; Delay = delay; TailDelay = tailDelay; LowpassHz = lowpassHz; FarPitch = farPitch; Audible = audible; }
    }

    /// <summary>
    /// Distance layers for gunshots (engine-free). Close up you hear the full crack ("near"); past ~25 m it cross-fades
    /// (equal power) into a duller, lower "far" layer that fades out at the class's hearing range; an echo ("tail")
    /// follows outdoors, a short room slap indoors. Sound travels at 343 m/s, so a shot 170 m away is heard half a
    /// second after its muzzle flash. The project has one recorded gunshot, so Runtime builds the far and tail layers
    /// from that recording (pitched down, low-passed, delayed); dedicated far/tail recordings can replace them later
    /// without changing these numbers.
    /// </summary>
    public static class ShotLayers
    {
        public const float SpeedOfSound = 343f;
        public const float NearEnd = 25f;      // full near layer up to here
        public const float FarStart = 70f;     // near layer gone, far layer full from here
        public const float MaxDelay = 2f;      // never hold a sound longer than this (the far end of the island)

        /// <summary>Metres at which a class can still be heard at all.</summary>
        public static float HearingRange(string weaponClass) => weaponClass switch
        {
            "SIDEARM" => 35f,          // suppressed pistol
            "SMG" => 220f,
            "SHOTGUN" => 260f,
            "SPECIAL" => 300f,
            "LMG" => 380f,
            "SNIPER RIFLE" => 600f,
            _ => 320f,                 // assault rifle, enemy rifles, unknown
        };

        public static ShotMix For(float distance, string weaponClass = null, float loudness = 1f, bool indoor = false)
        {
            float d = Math.Max(0f, distance);
            float range = HearingRange(weaponClass);
            float loud = AudioMix.Clamp01(loudness);
            if (d > range || loud <= 0f) return new ShotMix(0f, 0f, 0f, 0f, 0f, AudioMix.OpenHz, 1f, false);

            // equal-power cross-fade near → far between NearEnd and FarStart
            float x = AudioMix.Clamp01((d - NearEnd) / (FarStart - NearEnd));
            float nearW = (float)Math.Cos(x * Math.PI * 0.5);
            float farW = (float)Math.Sin(x * Math.PI * 0.5);

            // overall level: inverse-distance falloff from 4 m, clipped to 1, and pulled to silence at the hearing range
            float inv = Math.Min(1f, 4f / Math.Max(4f, d));
            float edge = 1f - (float)Math.Pow(d / range, 2.0);
            float level = loud * (0.35f + 0.65f * inv) * edge;   // the 0.35 floor keeps mid-range shots readable in play

            float near = level * nearW;
            float far = level * farW;

            // air absorbs highs: open close up, ~2.5 kHz at the far end of a rifle's range
            float lp = Math.Max(1500f, AudioMix.OpenHz * (float)Math.Exp(-d / 150f));
            if (indoor) lp = Math.Min(lp, 9000f);

            float tail, tailDelay;
            if (indoor) { tail = level * 0.5f; tailDelay = 0.04f; }   // room slap: close, short
            else { tail = level * (0.18f + 0.22f * x); tailDelay = Math.Min(0.6f, 0.12f + d * 0.0015f); }   // treeline / hill echo

            float delay = Math.Min(MaxDelay, d / SpeedOfSound);
            return new ShotMix(near, far, tail, delay, tailDelay, lp, 0.86f, true);
        }
    }
}
