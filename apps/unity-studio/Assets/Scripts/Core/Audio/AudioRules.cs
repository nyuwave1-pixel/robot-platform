using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>Sound priority. When the pool is full a sound may take the voice of a lower or equal priority sound (the
    /// oldest one); it never takes a higher one. Ambient sounds never steal.</summary>
    public enum SoundPriority { Ambient = 0, Footstep = 1, Ui = 2, Combat = 3, Critical = 4 }

    /// <summary>
    /// A fixed set of voices (pooled AudioSources) shared by every sound. Decides which voice a new sound uses:
    /// a free voice first; otherwise it steals the lowest-priority, oldest voice whose priority is not higher than its own.
    /// It also caps how many copies of one sound play at once (so 30 enemies firing are not 30 overlapping gunshots):
    /// over the cap, the oldest copy of that same sound is reused. Times are seconds on any clock the caller uses.
    /// </summary>
    public sealed class VoiceLimiter
    {
        struct Voice { public string Id; public int Priority; public double Start, End; }
        readonly Voice[] _v;
        readonly Dictionary<string, int> _caps = new Dictionary<string, int>();
        public int DefaultCap = 6;
        public int Dropped { get; private set; }
        public int Stolen { get; private set; }

        public VoiceLimiter(int voices)
        {
            if (voices <= 0) throw new ArgumentOutOfRangeException(nameof(voices));
            _v = new Voice[voices];
            for (int i = 0; i < voices; i++) _v[i].End = double.NegativeInfinity;
        }

        public int Count => _v.Length;
        public void SetCap(string soundId, int maxConcurrent) => _caps[soundId] = Math.Max(1, maxConcurrent);

        public int Playing(double now) { int n = 0; foreach (var v in _v) if (v.End > now) n++; return n; }
        public int Playing(string id, double now) { int n = 0; foreach (var v in _v) if (v.End > now && v.Id == id) n++; return n; }

        /// <summary>Returns the voice index to play on, or -1 when the sound is dropped. <paramref name="duration"/> is the clip
        /// length (divided by pitch) so the voice counts as busy for exactly as long as it sounds.</summary>
        public int Allocate(string id, SoundPriority priority, double now, double duration)
        {
            int p = (int)priority, cap = _caps.TryGetValue(id ?? "", out var c) ? c : DefaultCap;
            int pick = -1;
            if (Playing(id, now) >= cap)
            {
                // reuse the oldest copy of the same sound
                for (int i = 0; i < _v.Length; i++)
                    if (_v[i].End > now && _v[i].Id == id && (pick < 0 || _v[i].Start < _v[pick].Start)) pick = i;
            }
            if (pick < 0) for (int i = 0; i < _v.Length; i++) if (_v[i].End <= now) { pick = i; break; }
            if (pick < 0)
            {
                for (int i = 0; i < _v.Length; i++)
                {
                    if (_v[i].Priority > p) continue;
                    if (pick < 0 || _v[i].Priority < _v[pick].Priority || (_v[i].Priority == _v[pick].Priority && _v[i].Start < _v[pick].Start)) pick = i;
                }
                if (pick < 0 || (_v[pick].Priority == p && p == (int)SoundPriority.Ambient)) { Dropped++; return -1; }
                Stolen++;
            }
            _v[pick] = new Voice { Id = id, Priority = p, Start = now, End = now + Math.Max(0.01, duration) };
            return pick;
        }
    }

    /// <summary>Random variation without obvious repeats: never the same take twice in a row, and small pitch/volume
    /// jitter. Deterministic for a seed (xorshift32) so tests and replays hear the same sequence.</summary>
    public sealed class Variation
    {
        uint _s;
        readonly Dictionary<string, int> _last = new Dictionary<string, int>();
        public Variation(uint seed = 0x2545F491u) { _s = seed == 0 ? 1u : seed; }

        public float Next01() { _s ^= _s << 13; _s ^= _s >> 17; _s ^= _s << 5; return (_s >> 8) / 16777216f; }

        /// <summary>Index in [0, count) that differs from the previous pick for <paramref name="key"/> when count &gt; 1.</summary>
        public int Pick(string key, int count)
        {
            if (count <= 1) return 0;
            int prev = _last.TryGetValue(key ?? "", out var p) ? p : -1;
            int i = (int)(Next01() * (prev >= 0 ? count - 1 : count));
            if (prev >= 0 && i >= prev) i++;
            if (i >= count) i = count - 1;
            _last[key ?? ""] = i;
            return i;
        }

        /// <summary>1 ± <paramref name="spread"/> (e.g. 0.08 → 0.92 … 1.08).</summary>
        public float Around1(float spread) => 1f + (Next01() * 2f - 1f) * spread;
    }

    public enum MusicState { Explore, Combat, Victory, Defeat }

    /// <summary>
    /// Dynamic music with hysteresis: combat music starts as soon as a fight begins, but only returns to exploration
    /// after <see cref="CalmHold"/> seconds without fighting, so a firefight with short pauses does not flap between tracks.
    /// Victory / Defeat are terminal until <see cref="Reset"/>. Layer volumes cross-fade at <see cref="FadeSeconds"/>.
    /// </summary>
    public sealed class MusicDirector
    {
        public float CalmHold = 6f, FadeSeconds = 1.5f;
        public MusicState State { get; private set; } = MusicState.Explore;
        public float ExploreLevel { get; private set; } = 1f;
        public float CombatLevel { get; private set; }
        public int Transitions { get; private set; }
        float _calm;

        public void Reset() { State = MusicState.Explore; _calm = 0f; ExploreLevel = 1f; CombatLevel = 0f; }
        public void End(bool won) { if (State != MusicState.Victory && State != MusicState.Defeat) { State = won ? MusicState.Victory : MusicState.Defeat; Transitions++; } }

        public void Update(float dt, bool fighting)
        {
            if (State == MusicState.Explore && fighting) { State = MusicState.Combat; _calm = 0f; Transitions++; }
            else if (State == MusicState.Combat)
            {
                _calm = fighting ? 0f : _calm + dt;
                if (_calm >= CalmHold) { State = MusicState.Explore; Transitions++; }
            }
            float step = FadeSeconds <= 0f ? 1f : dt / FadeSeconds;
            float ex = State == MusicState.Explore ? 1f : 0f, cb = State == MusicState.Combat ? 1f : 0f;
            ExploreLevel = Toward(ExploreLevel, ex, step);
            CombatLevel = Toward(CombatLevel, cb, step);
        }

        static float Toward(float v, float target, float step) => v < target ? Math.Min(target, v + step) : Math.Max(target, v - step);
    }

    /// <summary>Distance attenuation the pooled voices use (Unity's AudioRolloffMode.Custom curve evaluates the same
    /// function): full volume inside <c>min</c>, then inverse-distance falloff faded linearly to silence at <c>max</c>.</summary>
    public static class Attenuation
    {
        public static float Gain(float distance, float min, float max)
        {
            if (max <= min) return distance <= min ? 1f : 0f;
            if (distance <= min) return 1f;
            if (distance >= max) return 0f;
            float inv = min / distance;
            float fade = 1f - (distance - min) / (max - min);
            return inv * fade;
        }
    }
}
