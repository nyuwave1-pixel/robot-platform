using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>What the player stands on, for footsteps. Finer than <see cref="Vfx.Surface"/> (bullet impacts) because a
    /// step on grass and on dirt sound different while a bullet hitting either just kicks up dirt.</summary>
    public enum FootSurface { Gravel, Dirt, Grass, Stone, Metal, Wood, Water, Snow, Sand }

    /// <summary>Footstep surface rules. Unity looks up, in order: the terrain layer under the player (TerrainLayer name),
    /// the PhysicsMaterial name, then the GameObject name. Artists change sounds by naming layers/materials, not code.
    /// Clip ids follow the CC0 plinkfx naming the pipeline renders: "step-&lt;surface&gt;" with 4 takes each
    /// (Resources/Audio/Footsteps/step-grass-1 … -4).</summary>
    public static class FootSurfaces
    {
        public const int Takes = 4;

        /// <summary>Surface from a name. Unknown and empty names are gravel — the island slice's original footstep set.</summary>
        public static FootSurface FromName(string name)
        {
            if (string.IsNullOrEmpty(name)) return FootSurface.Gravel;
            string n = name.ToLowerInvariant();
            if (n.Contains("water") || n.Contains("puddle") || n.Contains("shallow") || n.Contains("river")) return FootSurface.Water;
            if (n.Contains("snow") || n.Contains("ice")) return FootSurface.Snow;
            if (n.Contains("metal") || n.Contains("steel") || n.Contains("container") || n.Contains("grate") || n.Contains("deck")) return FootSurface.Metal;
            if (n.Contains("wood") || n.Contains("plank") || n.Contains("crate") || n.Contains("pier") || n.Contains("dock")) return FootSurface.Wood;
            if (n.Contains("grass") || n.Contains("moss") || n.Contains("meadow") || n.Contains("leaf")) return FootSurface.Grass;
            if (n.Contains("sand") || n.Contains("beach") || n.Contains("dune")) return FootSurface.Sand;
            if (n.Contains("mud") || n.Contains("dirt") || n.Contains("soil") || n.Contains("earth")) return FootSurface.Dirt;
            if (n.Contains("stone") || n.Contains("rock") || n.Contains("concrete") || n.Contains("asphalt") || n.Contains("cliff") || n.Contains("tile")) return FootSurface.Stone;
            return FootSurface.Gravel;
        }

        /// <summary>Picks the surface for a terrain point from its layer weights (the strongest layer wins; ties: first).</summary>
        public static FootSurface FromLayerWeights(IReadOnlyList<string> layerNames, IReadOnlyList<float> weights)
        {
            if (layerNames == null || weights == null || layerNames.Count == 0) return FootSurface.Gravel;
            int best = 0;
            for (int i = 1; i < Math.Min(layerNames.Count, weights.Count); i++) if (weights[i] > weights[best]) best = i;
            return FromName(layerNames[best]);
        }

        /// <summary>The sound name the plinkfx library uses for this surface (dirt plays its "mud" step).</summary>
        public static string ClipBase(FootSurface s) => s == FootSurface.Dirt ? "step-mud" : "step-" + s.ToString().ToLowerInvariant();
    }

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
