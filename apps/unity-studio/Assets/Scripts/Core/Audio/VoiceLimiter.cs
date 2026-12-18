using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Audio
{
    /// <summary>
    /// Voice budget for a fixed pool of sources (engine-free). Each request names a sound key, a priority and how long it
    /// plays; the limiter answers with the pool slot to use, or -1 to drop it:
    /// <list type="bullet">
    /// <item>a key repeated faster than its minimum interval is dropped (ten bullets hitting one wall in a frame play once);</item>
    /// <item>a key already playing its maximum number of copies is dropped;</item>
    /// <item>with every slot busy, the lowest-priority voice (oldest among equals) is stolen if it is not above the new one.</item>
    /// </list>
    /// </summary>
    public sealed class VoiceLimiter
    {
        struct Voice { public string Key; public float End, Start; public int Priority; }

        readonly Voice[] slots;
        readonly Dictionary<string, (float interval, int max)> rules = new Dictionary<string, (float, int)>();
        readonly Dictionary<string, float> lastStart = new Dictionary<string, float>();
        readonly float defaultInterval;
        readonly int defaultMax;

        public VoiceLimiter(int voices, float defaultMinInterval = 0.03f, int defaultMaxPerKey = 4)
        {
            if (voices <= 0) throw new ArgumentOutOfRangeException(nameof(voices));
            slots = new Voice[voices];
            for (int i = 0; i < voices; i++) slots[i].End = float.NegativeInfinity;
            defaultInterval = defaultMinInterval; defaultMax = defaultMaxPerKey;
        }

        public int Voices => slots.Length;
        public int Dropped { get; private set; }
        public int Stolen { get; private set; }

        public void SetRule(string key, float minInterval, int maxConcurrent) => rules[key] = (minInterval, Math.Max(1, maxConcurrent));

        public int Playing(float now)
        {
            int n = 0;
            foreach (var v in slots) if (v.End > now) n++;
            return n;
        }

        /// <summary>Asks for a slot at time <paramref name="now"/> for a sound lasting <paramref name="duration"/> seconds.</summary>
        public int Acquire(string key, float now, float duration, int priority)
        {
            var (interval, max) = rules.TryGetValue(key, out var r) ? r : (defaultInterval, defaultMax);
            if (lastStart.TryGetValue(key, out var t) && now - t < interval) { Dropped++; return -1; }

            int same = 0, free = -1, victim = -1;
            for (int i = 0; i < slots.Length; i++)
            {
                var v = slots[i];
                if (v.End <= now) { if (free < 0) free = i; continue; }
                if (v.Key == key) same++;
                if (victim < 0 || v.Priority < slots[victim].Priority || (v.Priority == slots[victim].Priority && v.Start < slots[victim].Start)) victim = i;
            }
            if (same >= max) { Dropped++; return -1; }

            int slot = free;
            if (slot < 0)
            {
                if (victim < 0 || slots[victim].Priority > priority) { Dropped++; return -1; }
                slot = victim; Stolen++;
            }
            slots[slot] = new Voice { Key = key, Start = now, End = now + Math.Max(0.01f, duration), Priority = priority };
            lastStart[key] = now;
            return slot;
        }
    }
}
