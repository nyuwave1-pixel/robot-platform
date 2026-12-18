using System;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>Mix buses. Weapons, World and Footsteps sit under Sfx; everything else sits directly under Master.</summary>
    public enum Bus { Master, Music, Ambience, Sfx, Weapons, World, Footsteps, Ui, Voice }

    /// <summary>Whole-game mix states. Priority when several apply: Paused > Cinematic > Combat > Explore.</summary>
    public enum MixSnapshot { Explore, Combat, Cinematic, Paused }

    /// <summary>
    /// The game's mix, engine-free: bus tree, snapshot levels (dB), snapshot transitions and the "deafened" overlay after
    /// a nearby blast. Runtime/Audio/AudioMixDirector ticks one MixState and multiplies each AudioSource's own volume by
    /// <see cref="MixState.Gain"/>; there is no AudioMixer asset, because Unity has no public API to author one from code
    /// and a hand-written .mixer file cannot be checked without the Editor. The numbers live here so tests can read them.
    /// </summary>
    public static class AudioMix
    {
        public const float SilentDb = -80f;
        public const float OpenHz = 22000f;   // low-pass fully open

        public static readonly Bus[] All = (Bus[])Enum.GetValues(typeof(Bus));

        public static Bus? Parent(Bus b) => b switch
        {
            Bus.Master => (Bus?)null,
            Bus.Weapons or Bus.World or Bus.Footsteps => Bus.Sfx,
            _ => Bus.Master,
        };

        public static float DbToGain(float db) => db <= SilentDb ? 0f : (float)Math.Pow(10.0, db / 20.0);
        public static float GainToDb(float gain) => gain <= 0.0001f ? SilentDb : Math.Max(SilentDb, 20f * (float)Math.Log10(gain));

        /// <summary>Snapshot level of one bus in dB, relative to its parent (0 = unchanged).</summary>
        public static float LevelDb(MixSnapshot s, Bus b) => s switch
        {
            // firefight: the ambience bed and own feet step back so shots and calls read; music is driven by SliceFx's own cross-fade
            MixSnapshot.Combat => b switch { Bus.Ambience => -6f, Bus.Footsteps => -3f, Bus.Voice => 2f, _ => 0f },
            // intro shots: dialogue and music lead, gameplay noise sits low
            MixSnapshot.Cinematic => b switch { Bus.Sfx => -4f, Bus.Weapons => -6f, Bus.Footsteps => -12f, Bus.Ambience => -3f, Bus.Ui => -6f, Bus.Voice => 2f, _ => 0f },
            // pause menu: the world keeps going under a muffled, quieter mix; menu sounds stay at full level
            MixSnapshot.Paused => b switch { Bus.Music => -10f, Bus.Ambience => -14f, Bus.Sfx => -18f, Bus.Voice => -18f, _ => 0f },
            _ => 0f,
        };

        /// <summary>Low-pass cutoff a snapshot puts on a bus (Hz). Only the pause menu muffles anything.</summary>
        public static float LowpassHz(MixSnapshot s, Bus b) =>
            s == MixSnapshot.Paused && (b == Bus.Sfx || b == Bus.Ambience || b == Bus.Voice) ? 900f : OpenHz;

        /// <summary>Seconds to move from one snapshot to the next. Pausing is near-instant; leaving combat lingers so the
        /// mix does not breathe in and out between bursts.</summary>
        public static float TransitionSeconds(MixSnapshot from, MixSnapshot to)
        {
            if (to == MixSnapshot.Paused) return 0.15f;
            if (from == MixSnapshot.Paused) return 0.3f;
            if (to == MixSnapshot.Combat) return 0.8f;
            if (from == MixSnapshot.Combat) return 3f;
            return 0.6f;
        }

        public static MixSnapshot Pick(bool paused, bool cinematic, bool combat) =>
            paused ? MixSnapshot.Paused : cinematic ? MixSnapshot.Cinematic : combat ? MixSnapshot.Combat : MixSnapshot.Explore;

        /// <summary>Buses the blast overlay muffles (the HUD and menu sounds stay clear so the game stays readable).</summary>
        public static bool Deafens(Bus b) => b != Bus.Ui && b != Bus.Master;

        public const float DeafenMaxDb = -18f;
        public const float DeafenMinHz = 600f;
        public const float DeafenHold = 0.25f;

        /// <summary>How hard a blast at <paramref name="distance"/> deafens (0..1): full at the centre, nothing beyond
        /// 2.5 × the blast radius.</summary>
        public static float DeafenStrength(float distance, float blastRadius)
        {
            float reach = Math.Max(0.1f, blastRadius * 2.5f);
            return Clamp01(1f - distance / reach);
        }

        /// <summary>Overlay length in seconds for a given strength (0.6 s for a far edge, 3 s point blank).</summary>
        public static float DeafenSeconds(float strength) => strength <= 0f ? 0f : 0.6f + 2.4f * strength;

        internal static float Clamp01(float v) => v < 0f ? 0f : v > 1f ? 1f : v;

        /// <summary>Interpolates two cutoffs on a log scale, so a sweep sounds even.</summary>
        public static float LerpHz(float a, float b, float t)
        {
            t = Clamp01(t);
            return (float)Math.Exp(Math.Log(a) + (Math.Log(b) - Math.Log(a)) * t);
        }
    }

    /// <summary>The live mix: current snapshot, a timed blend to the next one, and the deafen overlay.</summary>
    public sealed class MixState
    {
        static readonly int N = AudioMix.All.Length;
        readonly float[] fromDb = new float[N], fromHz = new float[N];
        float blendT = 1f, blendDur = 0.001f;
        float deafenStrength, deafenTotal, deafenAge;

        public MixSnapshot Current { get; private set; } = MixSnapshot.Explore;

        public MixState()
        {
            for (int i = 0; i < N; i++) { fromDb[i] = 0f; fromHz[i] = AudioMix.OpenHz; }
        }

        /// <summary>0..1 how far the blend to <see cref="Current"/> has gone.</summary>
        public float Blend => blendT;

        /// <summary>Starts a blend to <paramref name="next"/> from wherever the mix is now (also mid-blend).</summary>
        public void Set(MixSnapshot next)
        {
            if (next == Current) return;
            for (int i = 0; i < N; i++) { fromDb[i] = LocalDbNoDeafen((Bus)i); fromHz[i] = LocalHzNoDeafen((Bus)i); }
            blendDur = Math.Max(0.001f, AudioMix.TransitionSeconds(Current, next));
            blendT = 0f;
            Current = next;
        }

        /// <summary>Advance in real (unscaled) seconds: the pause menu stops game time but the mix must still move.</summary>
        public void Tick(float dt)
        {
            if (dt <= 0f) return;
            if (blendT < 1f) blendT = Math.Min(1f, blendT + dt / blendDur);
            if (deafenTotal > 0f) { deafenAge += dt; if (deafenAge >= deafenTotal) deafenStrength = deafenTotal = deafenAge = 0f; }
        }

        /// <summary>A blast at <paramref name="distance"/> metres. The strongest overlay wins (max, not sum) and restarts.</summary>
        public void Deafen(float distance, float blastRadius)
        {
            float s = AudioMix.DeafenStrength(distance, blastRadius);
            if (s <= 0f || s < DeafenAmount) return;
            deafenStrength = s; deafenTotal = AudioMix.DeafenSeconds(s); deafenAge = 0f;
        }

        /// <summary>Current overlay depth 0..1: holds briefly, then fades out linearly.</summary>
        public float DeafenAmount
        {
            get
            {
                if (deafenTotal <= 0f) return 0f;
                if (deafenAge <= AudioMix.DeafenHold) return deafenStrength;
                float fade = Math.Max(0.001f, deafenTotal - AudioMix.DeafenHold);
                return deafenStrength * AudioMix.Clamp01(1f - (deafenAge - AudioMix.DeafenHold) / fade);
            }
        }

        float Ease => blendT * blendT * (3f - 2f * blendT);

        float LocalDbNoDeafen(Bus b) => fromDb[(int)b] + (AudioMix.LevelDb(Current, b) - fromDb[(int)b]) * Ease;
        float LocalHzNoDeafen(Bus b) => AudioMix.LerpHz(fromHz[(int)b], AudioMix.LowpassHz(Current, b), Ease);

        /// <summary>This bus's own level in dB (not including its parents), deafen overlay included.</summary>
        public float LocalDb(Bus b) => LocalDbNoDeafen(b) + (AudioMix.Deafens(b) && AudioMix.Parent(b) == Bus.Master ? AudioMix.DeafenMaxDb * DeafenAmount : 0f);

        /// <summary>Linear gain of a bus including every parent: multiply an AudioSource's own volume by this.</summary>
        public float Gain(Bus b)
        {
            float db = 0f;
            for (Bus? x = b; x.HasValue; x = AudioMix.Parent(x.Value)) db += LocalDb(x.Value);
            return AudioMix.DbToGain(db);
        }

        /// <summary>Low-pass cutoff (Hz) for sources on this bus: the lowest along the chain, deafen overlay included.</summary>
        public float LowpassHz(Bus b)
        {
            float hz = AudioMix.OpenHz;
            for (Bus? x = b; x.HasValue; x = AudioMix.Parent(x.Value)) hz = Math.Min(hz, LocalHzNoDeafen(x.Value));
            if (AudioMix.Deafens(b)) hz = Math.Min(hz, AudioMix.LerpHz(AudioMix.OpenHz, AudioMix.DeafenMinHz, DeafenAmount));
            return hz;
        }
    }
}
