using SpecialSoldier.Core.Audio;
using UnityEngine;

namespace SpecialSoldier.Audio
{
    /// <summary>
    /// Plays every one-shot sound of the game through one pool of AudioSources and keeps them in the mix:
    /// <list type="bullet">
    /// <item>each voice belongs to a <see cref="Bus"/>; its volume is its own level × <see cref="MixState.Gain"/>, refreshed every
    /// frame, so a snapshot change or a blast also reaches sounds that are already playing;</item>
    /// <item>each voice has an AudioLowPassFilter (pause muffle, deafen after a nearby blast, air absorption on far shots);</item>
    /// <item><see cref="VoiceLimiter"/> picks the slot: per-sound rate limit, per-sound cap, lowest-priority stealing;</item>
    /// <item>enemy gunshots go through <see cref="ShotLayers"/>: near / far / echo layers, delayed by the speed of sound.</item>
    /// </list>
    /// Snapshot inputs (paused, cinematic, combat) are fed by SliceFx each frame; without them the pause is read from
    /// Time.timeScale. All rules and numbers are in Core/Audio (dotnet tests); this class only applies them.
    /// </summary>
    public sealed class AudioMixDirector : MonoBehaviour
    {
        public const int VoiceCount = 32;

        static AudioMixDirector _i;
        public static AudioMixDirector I { get { if (!_i) _i = new GameObject("AudioMix").AddComponent<AudioMixDirector>(); return _i; } }
        public static bool Exists => _i;

        /// <summary>Counters PlayMode tests read.</summary>
        public static int Played, ShotLayersPlayed;

        public readonly MixState Mix = new MixState();
        VoiceLimiter _limiter;
        AudioSource[] _src;
        AudioLowPassFilter[] _lp;
        Bus[] _bus;
        float[] _base, _ownHz;
        AnimationCurve _flat;
        AudioListener _listener;
        bool _fedThisFrame; bool _paused, _cinematic, _combat;

        void Awake()
        {
            _i = this;
            _limiter = new VoiceLimiter(VoiceCount, 0.03f, 4);
            // repeats that pile up: impact puffs and hit ticks (rate), steps (count); shots keep up with full-auto fire
            _limiter.SetRule("impact", 0.04f, 3);
            _limiter.SetRule("step", 0.08f, 2);
            _limiter.SetRule("hit", 0.05f, 2);
            _limiter.SetRule("shot", 0f, 6);
            _limiter.SetRule("shot-far", 0f, 4);
            _limiter.SetRule("shot-tail", 0.06f, 3);

            _src = new AudioSource[VoiceCount]; _lp = new AudioLowPassFilter[VoiceCount];
            _bus = new Bus[VoiceCount]; _base = new float[VoiceCount]; _ownHz = new float[VoiceCount];
            _flat = AnimationCurve.Constant(0f, 1f, 1f);
            for (int k = 0; k < VoiceCount; k++)
            {
                var go = new GameObject("Voice" + k); go.transform.SetParent(transform);
                var a = go.AddComponent<AudioSource>(); a.playOnAwake = false; a.dopplerLevel = 0f;
                _src[k] = a;
                _lp[k] = go.AddComponent<AudioLowPassFilter>(); _lp[k].cutoffFrequency = AudioMix.OpenHz;
                _ownHz[k] = AudioMix.OpenHz;
            }
        }

        void OnDestroy() { if (_i == this) _i = null; }

        /// <summary>Snapshot inputs for this frame.</summary>
        public void Feed(bool paused, bool cinematic, bool combat) { _paused = paused; _cinematic = cinematic; _combat = combat; _fedThisFrame = true; }

        public float Gain(Bus b) => Mix.Gain(b);
        public float LowpassHz(Bus b) => Mix.LowpassHz(b);

        /// <summary>A blast <paramref name="pos"/> with the given radius: deafens the mix by distance to the listener.</summary>
        public void Blast(Vector3 pos, float radius) => Mix.Deafen(Vector3.Distance(pos, ListenerPos), radius);

        public Vector3 ListenerPos
        {
            get
            {
                if (!_listener) _listener = FindAnyObjectByType<AudioListener>();
                if (_listener) return _listener.transform.position;
                var cam = Camera.main;
                return cam ? cam.transform.position : Vector3.zero;
            }
        }

        /// <summary>Plays a one-shot on a bus. Returns false when the voice budget dropped it or the clip is missing.</summary>
        /// <param name="key">sound family for the rate limit and per-sound cap ("shot", "impact", "step", …)</param>
        /// <param name="priority">0 steps · 1 world · 2 enemy weapons · 3 player weapons · 4 explosions · 5 UI</param>
        public bool Play(AudioClip clip, Vector3 pos, bool spatial, float volume, float pitch, Bus bus, string key, int priority,
                         float delay = 0f, float lowpassHz = AudioMix.OpenHz, bool flatRolloff = false, float spatialBlend = 1f)
        {
            if (!clip || volume <= 0f) return false;
            pitch = Mathf.Max(0.05f, pitch);
            int k = _limiter.Acquire(key ?? clip.name, Time.unscaledTime, delay + clip.length / pitch, priority);
            if (k < 0) return false;
            var a = _src[k];
            a.Stop();
            a.transform.position = pos;
            a.spatialBlend = spatial ? spatialBlend : 0f;
            if (flatRolloff) { a.rolloffMode = AudioRolloffMode.Custom; a.SetCustomCurve(AudioSourceCurveType.CustomRolloff, _flat); a.maxDistance = 1000f; }
            else { a.rolloffMode = AudioRolloffMode.Linear; a.minDistance = 4f; a.maxDistance = 140f; }
            a.clip = clip; a.pitch = pitch;
            _bus[k] = bus; _base[k] = volume; _ownHz[k] = lowpassHz;
            Apply(k);
            if (delay > 0.001f) a.PlayDelayed(delay); else a.Play();
            Played++;
            return true;
        }

        /// <summary>
        /// A gunshot heard at a distance: the near layer (synthetic body + recording), a dull far layer and a delayed echo,
        /// all positional with level and low-pass from <see cref="ShotLayers"/> (the 3D rolloff is flat so the distance
        /// falloff is not applied twice). Returns false when out of hearing range.
        /// </summary>
        public bool PlayShotAtDistance(AudioClip crack, AudioClip body, Vector3 pos, string weaponClass, float volume, float crackRate, float crackGain)
        {
            var listener = ListenerPos;
            float d = Vector3.Distance(pos, listener);
            bool indoor = Physics.Raycast(listener + Vector3.up * 0.2f, Vector3.up, 8f, ~0, QueryTriggerInteraction.Ignore);   // a roof overhead
            var m = ShotLayers.For(d, weaponClass, 1f, indoor);
            if (!m.Audible) return false;
            ShotLayersPlayed++;
            float jitter = Random.Range(0.96f, 1.04f);
            if (m.Near > 0.001f)
            {
                if (body) Play(body, pos, true, volume * m.Near, 1f, Bus.Weapons, "shot", 2, m.Delay, m.LowpassHz, true);
                if (crack && crackRate > 0f) Play(crack, pos, true, Mathf.Clamp01(volume * crackGain) * m.Near, crackRate * jitter, Bus.Weapons, "shot", 2, m.Delay, m.LowpassHz, true);
            }
            if (m.Far > 0.001f && crack)
                Play(crack, pos, true, volume * m.Far, (crackRate > 0f ? crackRate : 1f) * m.FarPitch * jitter, Bus.Weapons, "shot-far", 2, m.Delay, Mathf.Min(m.LowpassHz, 3000f), true);
            if (m.Tail > 0.001f && crack)
                Play(crack, pos, true, volume * m.Tail * 0.6f, 0.7f * jitter, Bus.Weapons, "shot-tail", 1, m.Delay + m.TailDelay, indoor ? 2500f : 1200f, true, 0.5f);   // echo is diffuse: half 2D
            return true;
        }

        void Apply(int k)
        {
            _src[k].volume = Mathf.Clamp01(_base[k] * Mix.Gain(_bus[k]));
            _lp[k].cutoffFrequency = Mathf.Min(_ownHz[k], Mix.LowpassHz(_bus[k]));
        }

        void Update()
        {
            if (!_fedThisFrame) _paused = Time.timeScale <= 0f;
            Mix.Set(AudioMix.Pick(_paused, _cinematic, _combat));
            Mix.Tick(Time.unscaledDeltaTime);
            _fedThisFrame = false;
            for (int k = 0; k < VoiceCount; k++) if (_src[k].isPlaying) Apply(k);
        }
    }
}
