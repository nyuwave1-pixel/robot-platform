using System.Collections.Generic;
using SpecialSoldier.Core;
using SpecialSoldier.Core.Audio;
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
        readonly Dictionary<FootSurface, AudioClip[]> _footsteps = new Dictionary<FootSurface, AudioClip[]>();
        /// <summary>Surface of the last footstep (PlayMode tests and the Control Center read it).</summary>
        public static FootSurface LastStepSurface;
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

            // per-surface footsteps (CC0 plinkfx takes, Resources/Audio/Footsteps/step-<surface>-1..4); gravel keeps the
            // original Freesound set when the folder is missing
            foreach (FootSurface fs in System.Enum.GetValues(typeof(FootSurface)))
            {
                var takes = new List<AudioClip>();
                for (int k = 1; k <= FootSurfaces.Takes; k++) { var c = Resources.Load<AudioClip>($"Audio/Footsteps/{FootSurfaces.ClipBase(fs)}-{k}"); if (c) takes.Add(c); }
                if (takes.Count > 0) _footsteps[fs] = takes.ToArray();
            }
            _voices.SetCap("shot", 6); _voices.SetCap("impact", 8); _voices.SetCap("step", 4);

            _pool = new AudioSource[_voices.Count];
            for (int k = 0; k < _pool.Length; k++)
            {
                var go = new GameObject("Sfx" + k); go.transform.SetParent(transform);
                var a = go.AddComponent<AudioSource>(); a.playOnAwake = false; a.rolloffMode = AudioRolloffMode.Linear; a.minDistance = 4f; a.maxDistance = 140f; a.dopplerLevel = 0f;
                _pool[k] = a;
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

        void Play(AudioClip clip, Vector3 pos, bool spatial, float vol, float pitch, SoundPriority priority = SoundPriority.Combat, string group = null)
        {
            if (!clip) return;
            int v = _voices.Allocate(group ?? clip.name, priority, Time.unscaledTimeAsDouble, clip.length / Mathf.Max(0.05f, Mathf.Abs(pitch)));
            if (v < 0) return;   // pool full of more important sounds
            var a = _pool[v];
            a.transform.position = pos; a.spatialBlend = spatial ? 1f : 0f; a.volume = vol; a.pitch = pitch; a.clip = clip; a.Play();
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
                Play(_shot, pos, !player, (player ? 0.55f : 0.8f) * Mathf.Clamp01(loudness), _var.Around1(0.08f) * (player ? 1f : 0.95f), player ? SoundPriority.Critical : SoundPriority.Combat, "shot");
                return;
            }
            float vol = (player ? 0.7f : 0.85f) * Mathf.Clamp01(loudness);
            var pri = player ? SoundPriority.Critical : SoundPriority.Combat;
            if (_shotBody.TryGetValue(cls, out var body)) Play(body, pos, !player, vol, 1f, pri, "shot");
            if (p.rate > 0f) Play(_shot, pos, !player, Mathf.Clamp01(vol * p.sampleGain), p.rate * _var.Around1(0.04f), pri, "shot");
        }

        void Synth(string name, Vector3 pos, bool spatial, float vol = 1f, SoundPriority priority = SoundPriority.Combat)
        {
            if (_synth.TryGetValue(name, out var c)) { Sounds++; Play(c, pos, spatial, vol, 1f, priority, name.StartsWith("impact:") ? "impact" : name); }
        }

        /// <summary>Grenade / barrel blast: the CC0 recording plus the synthetic low-end body, positional.</summary>
        public void Explosion(Vector3 pos)
        {
            Sounds++;
            Play(_explosion, pos, true, 1f, _var.Around1(0.1f), SoundPriority.Critical, "explosion");
            Synth("explosion-body", pos, true, 0.9f, SoundPriority.Critical);
        }

        public void Reload(float reloadSeconds) { Sounds++; Play(ReloadClip(reloadSeconds), Vector3.zero, false, 1f, 1f); }
        public void Click() => Synth("click", Vector3.zero, false, 1f, SoundPriority.Ui);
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

        /// <summary>What the feet stand on: terrain layer under the point (strongest weight), else the collider's
        /// PhysicsMaterial name, else its GameObject name (Core FootSurfaces rules).</summary>
        public static FootSurface SurfaceUnder(Vector3 pos)
        {
            if (!Physics.Raycast(pos + Vector3.up * 0.3f, Vector3.down, out var hit, 1.6f, ~0, QueryTriggerInteraction.Ignore)) return FootSurface.Gravel;
            if (hit.collider is TerrainCollider tc && tc.terrainData && tc.terrainData.terrainLayers.Length > 0)
            {
                var td = tc.terrainData; var t = tc.transform.position;
                int x = Mathf.Clamp((int)((hit.point.x - t.x) / td.size.x * td.alphamapWidth), 0, td.alphamapWidth - 1);
                int z = Mathf.Clamp((int)((hit.point.z - t.z) / td.size.z * td.alphamapHeight), 0, td.alphamapHeight - 1);
                var w = td.GetAlphamaps(x, z, 1, 1);
                var names = new string[td.terrainLayers.Length]; var weights = new float[names.Length];
                for (int i = 0; i < names.Length; i++) { names[i] = td.terrainLayers[i] ? td.terrainLayers[i].name : ""; weights[i] = w[0, 0, i]; }
                return FootSurfaces.FromLayerWeights(names, weights);
            }
            var pm = hit.collider.sharedMaterial;
            if (pm && FootSurfaces.FromName(pm.name) != FootSurface.Gravel) return FootSurfaces.FromName(pm.name);
            return FootSurfaces.FromName(hit.collider.gameObject.name);
        }

        public void Step(Vector3 pos, bool sprint)
        {
            Steps++;
            var surface = LastStepSurface = SurfaceUnder(pos);
            var takes = _footsteps.TryGetValue(surface, out var t) ? t : _steps;
            if (takes == null || takes.Length == 0) return;
            Play(takes[_var.Pick("step:" + surface, takes.Length)], pos, false, sprint ? 0.32f : 0.2f, _var.Around1(0.1f), SoundPriority.Footstep, "step");
        }

        public void MuzzleFlash(Vector3 pos)
        {
            _flash.transform.position = pos; _flash.intensity = 6f; _flashT = 0.05f;
        }

        /// <summary>Bullet impact: dust on the ground and walls, a spark burst when it hits a character.</summary>
        public void Impact(Vector3 point, Vector3 normal, bool character, string surface = null)
        {
            Impacts++;
            Synth("impact:" + (character ? "flesh" : surface ?? "concrete"), point, true, 0.8f);
            var ps = character ? _spark : _dust;
            ps.transform.SetPositionAndRotation(point + normal * 0.03f, Quaternion.LookRotation(normal.sqrMagnitude > 0 ? normal : Vector3.up));
            ps.Emit(character ? 6 : 10);
        }

        void Update()
        {
            if (_flashT > 0f && (_flashT -= Time.deltaTime) <= 0f) _flash.intensity = 0f;

            // stealth music while nobody is fighting, combat music once any enemy is in COMBAT; cross-fade over ~1.5 s
            bool fighting = false;
            var d = GameDirector.Instance;
            if (d) foreach (var e in d.enemies) if (e && e.Alive && e.Brain != null && e.Brain.State == Core.AlertState.Combat) { fighting = true; break; }
            // music level from the settings (0.5 = the levels tuned on the PC); master volume is AudioListener.volume.
            // MusicDirector: combat music starts at once, returns to stealth only after 6 s without fighting, 1.5 s fades.
            var set = SettingsStore.Current;
            float music = set.Music / 0.5f;
            AudioListener.volume = set.Volume;
            _music.Update(Time.deltaTime, fighting);
            if (_combat.clip) _combat.volume = 0.4f * music * _music.CombatLevel;
            if (_stealth.clip) _stealth.volume = 0.35f * music * _music.ExploreLevel;
            if (_combat.clip && !_combat.isPlaying) _combat.Play();
            if (_battle.clip) _battle.volume = 0.18f * _music.CombatLevel;   // distant firefight bed (web: loop 'battle')
        }

        void OnDestroy() { if (_i == this) _i = null; }
    }
}
