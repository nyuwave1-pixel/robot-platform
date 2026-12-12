using System.Collections.Generic;
using SpecialSoldier.Audio;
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
        AudioSource _stealth, _combat, _battle;
        AudioClip _explosion;
        AudioLowPassFilter _loopLp;
        // step take variation (no immediate repeats) and combat-music hysteresis (6 s calm before leaving combat):
        // engine-free rules in Core/Audio/AudioRules.cs (EditMode tests: AudioRulesTests)
        readonly Variation _var = new Variation();
        readonly MusicDirector _music = new MusicDirector();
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

            // one-shots play through AudioMixDirector's pool (buses, snapshots, voice budget); the loops below stay here
            _explosion = Resources.Load<AudioClip>("Audio/explosion");
            // the web game's procedural sounds, rendered once by the engine-free Core.SfxSynth (reload, click, hit, kill, hurt, whiz, impacts)
            _gen = new SfxSynth();
            foreach (var r in SfxSynth.Recipes) _synth[r] = Pcm(r, _gen.Render(r));
            foreach (var c in SfxSynth.ShotProfiles.Keys) _shotBody[c] = Pcm("shot:" + c, _gen.RenderShot(c));
            _battle = Loop("Audio/battle", 0f);
            _stealth = Loop("Audio/music_stealth", 0.35f);
            _combat = Loop("Audio/music_combat", 0f);
            _loopLp = gameObject.AddComponent<AudioLowPassFilter>(); _loopLp.cutoffFrequency = AudioMix.OpenHz;   // muffles the loops after a blast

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

        void Play(AudioClip clip, Vector3 pos, bool spatial, float vol, float pitch, Bus bus = Bus.World, string key = null, int priority = 1)
        {
            AudioMixDirector.I.Play(clip, pos, spatial, vol, pitch, bus, key, priority);
        }

        /// <summary>Bus, rate-limit key and priority of each synthetic sound (Core/Audio/VoiceLimiter priorities: 0 steps … 5 UI).</summary>
        static (Bus bus, string key, int priority) Route(string name)
        {
            if (name.StartsWith("impact:")) return (Bus.World, "impact", 1);
            switch (name)
            {
                case "click": case "ui": return (Bus.Ui, name, 5);
                case "hit": case "kill": return (Bus.Ui, "hit", 5);
                case "hurt": return (Bus.Voice, name, 4);
                case "whiz": return (Bus.Weapons, name, 2);
                case "thunder": return (Bus.Ambience, name, 1);
                case "alarm": return (Bus.World, name, 3);
                case "explosion-body": return (Bus.World, name, 4);
                default: return (Bus.World, name, 1);
            }
        }

        /// <summary>A gunshot. Player shots are 2D and louder; enemy shots are positional so you can hear where they come from.
        /// With a weapon class (web: play('shot:CLASS')) it layers the class's synthetic body under the recording at the class's
        /// playback rate and gain — a heavy shotgun, a quick SMG, a near-silent suppressed pistol (no recording at all).</summary>
        public void Shot(Vector3 pos, bool player, float loudness = 1f, string weaponClass = null)
        {
            Shots++;
            string cls = weaponClass ?? (player ? null : "ENEMY");
            if (cls == null || !SfxSynth.ShotProfiles.TryGetValue(cls, out var p))
            {
                if (player) Play(_shot, pos, false, 0.55f * Mathf.Clamp01(loudness), Random.Range(0.92f, 1.08f), Bus.Weapons, "shot", 3);
                else AudioMixDirector.I.PlayShotAtDistance(_shot, null, pos, null, 0.8f * Mathf.Clamp01(loudness), 0.95f * Random.Range(0.92f, 1.08f), 1f);
                return;
            }
            float vol = (player ? 0.7f : 0.85f) * Mathf.Clamp01(loudness);
            _shotBody.TryGetValue(cls, out var body);
            if (!player)
            {   // enemies: near / far / echo layers by distance, delayed by the speed of sound (Core/Audio/ShotLayers)
                AudioMixDirector.I.PlayShotAtDistance(_shot, body, pos, cls, vol, p.rate, p.sampleGain);
                return;
            }
            if (body) Play(body, pos, false, vol, 1f, Bus.Weapons, "shot", 3);
            if (p.rate > 0f) Play(_shot, pos, false, Mathf.Clamp01(vol * p.sampleGain), p.rate * Random.Range(0.96f, 1.04f), Bus.Weapons, "shot", 3);
        }

        void Synth(string name, Vector3 pos, bool spatial, float vol = 1f)
        {
            if (_synth.TryGetValue(name, out var c)) { Sounds++; var r = Route(name); Play(c, pos, spatial, vol, 1f, r.bus, r.key, r.priority); }
        }

        /// <summary>Grenade / barrel blast: the CC0 recording plus the synthetic low-end body, positional.</summary>
        public void Explosion(Vector3 pos)
        {
            Sounds++;
            Play(_explosion, pos, true, 1f, Random.Range(0.9f, 1.1f), Bus.World, "explosion", 4);
            AudioMixDirector.I.Blast(pos, Explosives.HandGrenadeRadius);   // ears ring: the mix dips and muffles by distance
            Synth("explosion-body", pos, true, 0.9f);
            Vfx.VfxDirector.I.Play("explosion.grenade", pos, Quaternion.identity);   // layered on Grenade.Flash when a prefab exists
        }

        public void Reload(float reloadSeconds) { Sounds++; Play(ReloadClip(reloadSeconds), Vector3.zero, false, 1f, 1f, Bus.Weapons, "reload", 3); }
        public void Click() => Synth("click", Vector3.zero, false);
        public void HitConfirm(bool kill) => Synth(kill ? "kill" : "hit", Vector3.zero, false);
        public void Hurt() => Synth("hurt", Vector3.zero, false);
        /// <summary>A bullet passed within 1.6 m of your head (web: fx bullets → 'whiz').</summary>
        public void Whiz() => Synth("whiz", Vector3.zero, false);
        /// <summary>Distant thunder after a storm lightning strike (web: play('thunder')).</summary>
        public void Thunder() => Synth("thunder", Vector3.zero, false, 0.9f);
        /// <summary>Base alarm siren (web audio 'alarm', played at HQ).</summary>
        public void Alarm(Vector3 pos) => Synth("alarm", pos, true, 1f);

        /// <summary>Surface of a collider for impact sounds, from the slice's object names (Ground = sand, Cover = wood crates,
        /// walls = concrete). Real projects would use a PhysicsMaterial or a tag.</summary>
        public static string SurfaceOf(Collider c)
        {
            if (!c) return "concrete";
            string n = c.gameObject.name;
            if (n.StartsWith("Ground")) return "sand";
            if (n.StartsWith("Cover") || n.Contains("Crate")) return "wood";
            if (n.Contains("Metal") || n.Contains("Container")) return "metal";
            return "concrete";
        }

        public void Step(Vector3 pos, bool sprint)
        {
            Steps++;
            if (Audio.FootstepAudio.Active) return;   // surface-aware recorded steps play instead (Runtime/Audio/FootstepAudio)
            Play(_steps[_var.Pick("step", _steps.Length)], pos, false, sprint ? 0.32f : 0.2f, _var.Around1(0.1f), Bus.Footsteps, "step", 0);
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

        /// <summary>Bullet impact: dust on the ground and walls, a spark burst when it hits a character.</summary>
        public void Impact(Vector3 point, Vector3 normal, bool character, string surface = null)
        {
            Impacts++;
            Synth("impact:" + (character ? "flesh" : surface ?? "concrete"), point, true, 0.8f);
            // authored impact prefab per surface (Core.Vfx.Surfaces) when one exists; otherwise the built-in dust / sparks
            string id = Core.Vfx.Surfaces.Get(character ? Core.Vfx.Surface.Flesh : Core.Vfx.Surfaces.FromName(surface ?? "concrete")).ImpactVfx;
            if (Vfx.VfxDirector.I.Play(id, point + normal * 0.03f, Quaternion.LookRotation(normal.sqrMagnitude > 0 ? normal : Vector3.up))) return;
            var ps = character ? _spark : _dust;
            ps.transform.SetPositionAndRotation(point + normal * 0.03f, Quaternion.LookRotation(normal.sqrMagnitude > 0 ? normal : Vector3.up));
            ps.Emit(character ? 6 : 10);
        }

        void Update()
        {
            if (_flashT > 0f && (_flashT -= Time.deltaTime) <= 0f) _flash.intensity = 0f;

            // stealth music while nobody is fighting, combat music once any enemy is in COMBAT; MusicDirector holds combat
            // until 6 s of calm, then both loops cross-fade over ~1.5 s
            bool fighting = false;
            var d = GameDirector.Instance;
            if (d) foreach (var e in d.enemies) if (e && e.Alive && e.Brain != null && e.Brain.State == Core.AlertState.Combat) { fighting = true; break; }
            float k = Time.deltaTime / 1.5f;
            // music level from the settings (0.5 = the levels tuned on the PC); master volume is AudioListener.volume
            var set = SettingsStore.Current;
            AudioListener.volume = set.Volume;
            // mix snapshot (Core/Audio/AudioMix): pause menu > intro shots > combat > explore; bus gains scale the loops too
            var mix = AudioMixDirector.I;
            _music.Update(Time.deltaTime, fighting);
            bool combat = _music.State == MusicState.Combat;
            mix.Feed(PauseMenu.IsOpen, d && d.Cinematic, combat);
            float music = set.Music / 0.5f * mix.Gain(Bus.Music), amb = mix.Gain(Bus.Ambience);
            float kk = Mathf.Max(k, Time.unscaledDeltaTime / 1.5f);   // keep fading while the pause menu stops game time
            if (_combat.clip) _combat.volume = Mathf.MoveTowards(_combat.volume, combat ? 0.4f * music : 0f, kk * 0.4f);
            if (_stealth.clip) _stealth.volume = Mathf.MoveTowards(_stealth.volume, combat ? 0f : 0.35f * music, kk * 0.35f);
            if (_combat.clip && !_combat.isPlaying) _combat.Play();
            if (_battle.clip) _battle.volume = Mathf.MoveTowards(_battle.volume, combat ? 0.18f * amb : 0f, kk * 0.18f);   // distant firefight bed (web: loop 'battle')
            _loopLp.cutoffFrequency = mix.LowpassHz(Bus.Music);
        }

        void OnDestroy() { if (_i == this) _i = null; }
    }
}
