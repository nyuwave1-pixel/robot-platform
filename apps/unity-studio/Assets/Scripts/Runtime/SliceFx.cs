using System.Collections.Generic;
using SpecialSoldier.Core;
using SpecialSoldier.Core.Audio;
using SpecialSoldier.Core.Vfx;
using UnityEngine;

namespace SpecialSoldier
{
    /// <summary>Sound and small visual effects for the slice: gunshots (2D for the player, 3D for enemies), footsteps,
    /// muzzle flashes, impact dust and the stealth / combat music loop. Clips are the web game's CC0 Freesound files
    /// (apps/special-soldier/public/audio, ledger: apps/special-soldier/docs/ASSET_LICENSES.md), copied to Resources/Audio.
    /// Created on first use, so scenes and tests need no setup; every call is safe when a clip is missing.</summary>
    public sealed class SliceFx : MonoBehaviour
    {
        static SliceFx _i;
        public static SliceFx I { get { if (!_i) _i = new GameObject("SliceFx").AddComponent<SliceFx>(); return _i; } }

        /// <summary>How many effects were played since load (PlayMode tests read these).</summary>
        public static int Shots, Steps, Impacts, Sounds;

        AudioClip _shot; AudioClip[] _steps;
        AudioSource[] _pool;
        // which pooled voice a sound gets (priority, per-sound caps), take variation and the combat-music hysteresis:
        // engine-free rules in Core/Audio/AudioRules.cs (EditMode tests: AudioRulesTests)
        readonly VoiceLimiter _voices = new VoiceLimiter(16);
        readonly Variation _var = new Variation();
        readonly MusicDirector _music = new MusicDirector();
        // distance layers for shots (speed-of-sound delay, low-pass, duller far boom) and music/ambience ducking on loud
        // events: Core/Audio/MixRules.cs (EditMode tests: MixRulesTests)
        readonly Ducker _duck = new Ducker();
        AudioLowPassFilter[] _lp;
        AudioListener _listener;
        /// <summary>Current music/ambience gain from ducking (1 = none) and how many sounds were started late for distance.</summary>
        public static float DuckLevel => _i ? _i._duck.Level : 1f;
        public static int DelayedSounds;
        /// <summary>Sounds skipped because every voice was busy with something more important (Control Center / tests).</summary>
        public static int VoicesDropped => _i ? _i._voices.Dropped : 0;
        AudioSource _stealth, _combat, _battle;
        AudioClip _explosion;
        readonly Dictionary<string, AudioClip> _synth = new Dictionary<string, AudioClip>();
        readonly Dictionary<string, AudioClip> _shotBody = new Dictionary<string, AudioClip>();
        SfxSynth _gen;
        ParticleSystem _dust, _spark;
        Light _flash; float _flashT;

        void Awake()
        {
            _i = this;
            _shot = Resources.Load<AudioClip>("Audio/shot");
            _steps = new AudioClip[4];
            for (int k = 0; k < 4; k++) _steps[k] = Resources.Load<AudioClip>($"Audio/step_gravel{k + 1}");

            _voices.SetCap("shot", 6); _voices.SetCap("impact", 8); _voices.SetCap("step", 4);
            _pool = new AudioSource[_voices.Count];
            _lp = new AudioLowPassFilter[_pool.Length];
            for (int k = 0; k < _pool.Length; k++)
            {
                var go = new GameObject("Sfx" + k); go.transform.SetParent(transform);
                var a = go.AddComponent<AudioSource>(); a.playOnAwake = false; a.rolloffMode = AudioRolloffMode.Linear; a.minDistance = 4f; a.maxDistance = 140f; a.dopplerLevel = 0f;
                _pool[k] = a;
                _lp[k] = go.AddComponent<AudioLowPassFilter>(); _lp[k].cutoffFrequency = 22000f;
            }
            _explosion = Resources.Load<AudioClip>("Audio/explosion");
            // the web game's procedural sounds, rendered once by the engine-free Core.SfxSynth (reload, click, hit, kill, hurt, whiz, impacts)
            _gen = new SfxSynth();
            foreach (var r in SfxSynth.Recipes) _synth[r] = Pcm(r, _gen.Render(r));
            foreach (var c in SfxSynth.ShotProfiles.Keys) _shotBody[c] = Pcm("shot:" + c, _gen.RenderShot(c));
            _battle = Loop("Audio/battle", 0f);
            _stealth = Loop("Audio/music_stealth", 0.35f);
            _combat = Loop("Audio/music_combat", 0f);

            var mat = new Material(Shader.Find("Sprites/Default"));
            _dust = MakeParticles("ImpactDust", mat, new Color(0.62f, 0.56f, 0.45f, 0.85f), 0.12f, 0.35f, 2.2f, 0.55f, 0.6f);
            _spark = MakeParticles("HitSpark", mat, new Color(1f, 0.75f, 0.35f, 1f), 0.03f, 0.06f, 7f, 0.15f, 0f);

            _flash = new GameObject("MuzzleFlash").AddComponent<Light>(); _flash.transform.SetParent(transform);
            _flash.type = LightType.Point; _flash.range = 7f; _flash.intensity = 0f; _flash.color = new Color(1f, 0.78f, 0.45f);
        }

        AudioSource Loop(string path, float vol)
        {
            var clip = Resources.Load<AudioClip>(path);
            var a = gameObject.AddComponent<AudioSource>(); a.clip = clip; a.loop = true; a.volume = vol; a.spatialBlend = 0f; a.playOnAwake = false;
            if (clip) a.Play();
            return a;
        }

        static AudioClip Pcm(string name, float[] samples)
        {
            var clip = AudioClip.Create(name, Mathf.Max(1, samples.Length), 1, SfxSynth.SampleRate, false);
            clip.SetData(samples, 0);
            return clip;
        }

        AudioClip ReloadClip(float reloadSeconds)
        {
            string key = "reload:" + reloadSeconds.ToString("0.00");
            if (!_synth.TryGetValue(key, out var c)) _synth[key] = c = Pcm(key, _gen.Render("reload", reloadSeconds * 0.55f));   // web: t2 = reload × 0.55
            return c;
        }

        ParticleSystem MakeParticles(string name, Material mat, Color c, float sizeMin, float sizeMax, float speed, float life, float gravity)
        {
            var go = new GameObject(name); go.transform.SetParent(transform);
            var ps = go.AddComponent<ParticleSystem>();
            ps.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = ps.main; main.playOnAwake = false; main.loop = false; main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.startColor = c; main.startSize = new ParticleSystem.MinMaxCurve(sizeMin, sizeMax); main.startSpeed = new ParticleSystem.MinMaxCurve(speed * 0.4f, speed);
            main.startLifetime = new ParticleSystem.MinMaxCurve(life * 0.6f, life); main.gravityModifier = gravity; main.maxParticles = 400;
            var em = ps.emission; em.enabled = false;
            var sh = ps.shape; sh.shapeType = ParticleSystemShapeType.Cone; sh.angle = 35f; sh.radius = 0.02f;
            var col = ps.colorOverLifetime; col.enabled = true;
            var g = new Gradient(); g.SetKeys(new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) }, new[] { new GradientAlphaKey(1f, 0f), new GradientAlphaKey(0f, 1f) });
            col.color = g;
            var sz = ps.sizeOverLifetime; sz.enabled = true; sz.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 0.6f, 1f, 1.6f));
            go.GetComponent<ParticleSystemRenderer>().sharedMaterial = mat;
            return ps;
        }

        void Play(AudioClip clip, Vector3 pos, bool spatial, float vol, float pitch, SoundPriority priority = SoundPriority.Combat, string group = null,
                  float delay = 0f, float cutoff = 22000f)
        {
            if (!clip) return;
            int v = _voices.Allocate(group ?? clip.name, priority, Time.unscaledTimeAsDouble, delay + clip.length / Mathf.Max(0.05f, Mathf.Abs(pitch)));
            if (v < 0) return;   // every voice is busy with something more important
            var a = _pool[v];
            a.transform.position = pos; a.spatialBlend = spatial ? 1f : 0f; a.volume = vol; a.pitch = pitch; a.clip = clip;
            _lp[v].cutoffFrequency = cutoff;
            if (delay > 0f) { DelayedSounds++; a.PlayDelayed(delay); } else a.Play();
        }

        /// <summary>Metres from the active AudioListener (the player's camera) to a sound; 0 when there is none.</summary>
        float ListenerDistance(Vector3 pos)
        {
            if (!_listener || !_listener.isActiveAndEnabled) _listener = FindAnyObjectByType<AudioListener>();
            return _listener ? Vector3.Distance(_listener.transform.position, pos) : 0f;
        }

        /// <summary>A gunshot. Player shots are 2D and louder; enemy shots are positional so you can hear where they come from.
        /// With a weapon class (web: play('shot:CLASS')) it layers the class's synthetic body under the recording at the class's
        /// playback rate and gain — a heavy shotgun, a quick SMG, a near-silent suppressed pistol (no recording at all).</summary>
        public void Shot(Vector3 pos, bool player, float loudness = 1f, string weaponClass = null)
        {
            Shots++;
            string cls = weaponClass ?? (player ? null : "ENEMY");
            // other people's shots: later, duller and lower the farther they are (the player's own gun stays dry and immediate)
            float dist = player ? 0f : ListenerDistance(pos);
            bool wall = !player && Occluded(pos, dist);
            if (wall) OccludedSounds++;
            float delay = ShotLayers.Delay(dist), cut = ShotLayers.LowPassHz(dist, wall), far = ShotLayers.Pitch(dist);
            if (cls == null || !SfxSynth.ShotProfiles.TryGetValue(cls, out var p))
            {
                Play(_shot, pos, !player, (player ? 0.55f : 0.8f) * Mathf.Clamp01(loudness), _var.Around1(0.08f) * (player ? 1f : 0.95f) * far, player ? SoundPriority.Critical : SoundPriority.Combat, "shot", delay, cut);
                return;
            }
            float vol = (player ? 0.7f : 0.85f) * Mathf.Clamp01(loudness);
            var pri = player ? SoundPriority.Critical : SoundPriority.Combat;
            if (_shotBody.TryGetValue(cls, out var body)) Play(body, pos, !player, vol, far, pri, "shot", delay, cut);
            // the bright recorded crack is the near layer: it fades out as the shot gets far, the synthetic body carries on
            float crack = Mathf.Clamp01(vol * p.sampleGain) * (player ? 1f : Mathf.Lerp(0.35f, 1f, ShotLayers.NearWeight(dist)));
            if (p.rate > 0f) Play(_shot, pos, !player, crack, p.rate * _var.Around1(0.04f) * far, pri, "shot", delay, cut);
        }

        void Synth(string name, Vector3 pos, bool spatial, float vol = 1f, SoundPriority priority = SoundPriority.Combat)
        {
            if (_synth.TryGetValue(name, out var c)) { Sounds++; Play(c, pos, spatial, vol, 1f, priority, name.StartsWith("impact:") ? "impact" : name); }
        }

        /// <summary>Grenade / barrel blast: the CC0 recording plus the synthetic low-end body, positional.</summary>
        public void Explosion(Vector3 pos)
        {
            Sounds++;
            float dist = ListenerDistance(pos);
            bool wall = Occluded(pos, dist);
            if (wall) OccludedSounds++;
            float delay = ShotLayers.Delay(dist), cut = ShotLayers.LowPassHz(dist, wall);
            Play(_explosion, pos, true, 1f, _var.Around1(0.1f), SoundPriority.Critical, "explosion", delay, cut);
            if (_synth.TryGetValue("explosion-body", out var b)) { Sounds++; Play(b, pos, true, 0.9f, 1f, SoundPriority.Critical, "explosion-body", delay, cut); }
            // a near blast pushes music and ambience down so it reads; a far one barely touches them
            if (dist < 60f) _duck.Duck(Mathf.Lerp(0.3f, 0.85f, dist / 60f), 0.6f);
            Vfx.VfxDirector.I.Play("explosion.grenade", pos, Quaternion.identity);   // layered on Grenade.Flash when a prefab exists
        }

        public void Reload(float reloadSeconds) { Sounds++; Play(ReloadClip(reloadSeconds), Vector3.zero, false, 1f, 1f); }
        public void Click() => Synth("click", Vector3.zero, false, 1f, SoundPriority.Ui);
        public void HitConfirm(bool kill) => Synth(kill ? "kill" : "hit", Vector3.zero, false);
        public void Hurt() { Synth("hurt", Vector3.zero, false); _duck.Duck(0.6f, 0.25f); }
        /// <summary>A bullet passed within 1.6 m of your head (web: fx bullets → 'whiz').</summary>
        public void Whiz() => Synth("whiz", Vector3.zero, false);
        /// <summary>Distant thunder after a storm lightning strike (web: play('thunder')).</summary>
        public void Thunder() => Synth("thunder", Vector3.zero, false, 0.9f);
        /// <summary>Base alarm siren (web audio 'alarm', played at HQ).</summary>
        public void Alarm(Vector3 pos) => Synth("alarm", pos, true, 1f);

        /// <summary>Surface of a collider for impacts: its PhysicsMaterial name first (artists change surfaces with materials),
        /// then the object name (Ground = sand, Cover / crates = wood, containers = metal, walls = concrete; terrain = sand).
        /// Shared keyword rules: Core/Vfx/VfxRules.cs Surfaces.FromName (same as the footsteps).</summary>
        public static string SurfaceOf(Collider c)
        {
            if (!c) return "concrete";
            var mat = c.sharedMaterial;
            if (mat && Surfaces.FromName(mat.name) != Surface.Concrete) return Surfaces.SoundKey(Surfaces.FromName(mat.name));
            return Surfaces.SoundKey(Surfaces.FromName(c is TerrainCollider ? "Ground" : c.gameObject.name));
        }

        /// <summary>Quality budget for impact particle counts: the pause menu's EFFECTS QUALITY (GameSettings.EffectsQuality,
        /// default High = the levels tuned on the PC). Cached per quality, so changing it applies to the next impact.</summary>
        public static VfxBudget Budget
        {
            get
            {
                var q = SettingsStore.Current.EffectsQuality;
                if (_budget == null || _budget.Quality != q) _budget = VfxBudget.For(q);
                return _budget;
            }
        }
        static VfxBudget _budget;

        /// <summary>Is there solid world between the listener and a sound? (one line cast, triggers ignored; the last metre at
        /// the source is skipped so the shooter's own body never counts; a soldier in the way is not a wall). Walls make far shots duller (ShotLayers.LowPassHz).</summary>
        bool Occluded(Vector3 pos, float dist)
        {
            if (!_listener || dist < 3f) return false;
            var from = _listener.transform.position;
            var to = Vector3.MoveTowards(pos, from, 1f);
            return Physics.Linecast(from, to, out var hit, ~0, QueryTriggerInteraction.Ignore) && !(hit.collider is CharacterController) && !hit.collider.GetComponentInParent<Damageable>();
        }
        public static int OccludedSounds;

        public void Step(Vector3 pos, bool sprint)
        {
            Steps++;
            if (Audio.FootstepAudio.Active) return;   // surface-aware recorded steps play instead (Runtime/Audio/FootstepAudio)
            Play(_steps[_var.Pick("step", _steps.Length)], pos, false, sprint ? 0.32f : 0.2f, _var.Around1(0.1f), SoundPriority.Footstep, "step");
        }

        public void MuzzleFlash(Vector3 pos) => MuzzleFlash(pos, Vector3.zero, null);

        /// <summary>Muzzle effect for the weapon class (muzzle.rifle / smg / sniper …, Core MuzzleRules.IdFor) aimed down the
        /// barrel (+Z = <paramref name="dir"/>; the prefabs emit along +Z). <paramref name="scale"/> = MuzzleRules.FirstPersonScale:
        /// 0 (scoped) = light only so the flash never hides the target; prefabs play at authored size otherwise.
        /// Without a prefab: the plain point light.</summary>
        public void MuzzleFlash(Vector3 pos, Vector3 dir, string weaponClass, float scale = 1f)
        {
            // an authored muzzle prefab (Resources/Vfx/{Graph,Particles}/muzzle.*) replaces the plain point light
            var rot = Quaternion.LookRotation(dir.sqrMagnitude > 1e-6f ? dir : Vector3.forward);
            if (scale > 0f && Vfx.VfxDirector.I.Play(MuzzleRules.IdFor(weaponClass), pos, rot)) return;
            _flash.transform.position = pos; _flash.intensity = 6f; _flashT = 0.05f;
        }

        /// <summary>Bullet impact, per surface (Core/Vfx/ImpactLook): sand and dirt throw a big tan/brown puff, wood brown chips,
        /// concrete grey dust, metal a little grey dust plus bright sparks, water a pale splash; characters a spark burst.
        /// Counts follow <see cref="Budget"/>; surfaces without their own sound borrow the closest one.</summary>
        public void Impact(Vector3 point, Vector3 normal, bool character, string surface = null)
        {
            Impacts++;
            var s = character ? Surface.Flesh : Surfaces.FromName(surface ?? "concrete");
            Synth(ImpactLook.Sound(s), point, true, 0.8f);
            // authored impact prefab per surface (Core.Vfx.Surfaces) when one exists; otherwise the built-in dust / sparks below
            string vfxId = Core.Vfx.Surfaces.Get(character ? Core.Vfx.Surface.Flesh : Core.Vfx.Surfaces.FromName(surface ?? "concrete")).ImpactVfx;
            if (Vfx.VfxDirector.I.Play(vfxId, point + normal * 0.03f, Quaternion.LookRotation(normal.sqrMagnitude > 0 ? normal : Vector3.up))) return;
            var (dust, sparks) = ImpactLook.Burst(s, Budget);
            var rot = Quaternion.LookRotation(normal.sqrMagnitude > 0 ? normal : Vector3.up);
            if (dust > 0)
            {
                var c = ImpactLook.DustColor(s);
                var main = _dust.main; main.startColor = new Color(c.r, c.g, c.b, c.a);   // applies to the particles emitted next
                _dust.transform.SetPositionAndRotation(point + normal * 0.03f, rot);
                _dust.Emit(dust);
            }
            if (sparks > 0)
            {
                _spark.transform.SetPositionAndRotation(point + normal * 0.03f, rot);
                _spark.Emit(sparks);
            }
        }

        void Update()
        {
            if (_flashT > 0f && (_flashT -= Time.deltaTime) <= 0f) _flash.intensity = 0f;

            // stealth music while nobody is fighting, combat music once any enemy is in COMBAT; cross-fade over ~1.5 s
            bool fighting = false;
            var d = GameDirector.Instance;
            if (d) foreach (var e in d.enemies) if (e && e.Alive && e.Brain != null && e.Brain.State == Core.AlertState.Combat) { fighting = true; break; }
            // music level from the settings (0.5 = the levels tuned on the PC); master volume is AudioListener.volume
            var set = SettingsStore.Current;
            float music = set.Music / 0.5f;
            AudioListener.volume = set.Volume;
            // MusicDirector: combat music starts at once and returns to stealth only after 6 s without fighting (1.5 s fades)
            _music.Update(Time.deltaTime, fighting);
            _duck.Update(Time.unscaledDeltaTime);
            float duck = _duck.Level;
            if (_combat.clip) _combat.volume = 0.4f * music * _music.CombatLevel * duck;
            if (_stealth.clip) _stealth.volume = 0.35f * music * _music.ExploreLevel * duck;
            if (_combat.clip && !_combat.isPlaying) _combat.Play();
            if (_battle.clip) _battle.volume = 0.18f * _music.CombatLevel * duck;   // distant firefight bed (web: loop 'battle')
        }

        void OnDestroy() { if (_i == this) _i = null; }
    }
}
