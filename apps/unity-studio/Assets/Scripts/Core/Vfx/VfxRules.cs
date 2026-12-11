using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>What a bullet hit. Picks the impact effect, decal, sound and whether sparks fly.</summary>
    public enum Surface { Concrete, Metal, Wood, Glass, Dirt, Sand, Water, Flesh }

    public sealed class SurfaceDefinition
    {
        public Surface Surface;
        public string ImpactVfx = "", Decal = "", Sound = "";
        public float DecalSize = 0.08f;        // metres
        public bool Sparks;                    // metal: bright sparks + a short light
        public float DebrisScale = 1f;
        public bool LeavesDecal = true;        // water and flesh do not keep a bullet hole
    }

    /// <summary>Surface rules. Unity maps a collider to a surface by PhysicsMaterial name, then object name (same keywords as
    /// the web game's impact sounds), so artists change surfaces with materials, not code.</summary>
    public static class Surfaces
    {
        static readonly Dictionary<Surface, SurfaceDefinition> Table = new Dictionary<Surface, SurfaceDefinition>
        {
            [Surface.Concrete] = new SurfaceDefinition { Surface = Surface.Concrete, ImpactVfx = "impact.concrete", Decal = "hole.concrete", Sound = "impact:concrete", DecalSize = 0.09f },
            [Surface.Metal] = new SurfaceDefinition { Surface = Surface.Metal, ImpactVfx = "impact.metal", Decal = "hole.metal", Sound = "impact:metal", DecalSize = 0.06f, Sparks = true, DebrisScale = 0.4f },
            [Surface.Wood] = new SurfaceDefinition { Surface = Surface.Wood, ImpactVfx = "impact.wood", Decal = "hole.wood", Sound = "impact:wood", DecalSize = 0.08f, DebrisScale = 1.2f },
            [Surface.Glass] = new SurfaceDefinition { Surface = Surface.Glass, ImpactVfx = "impact.glass", Decal = "hole.glass", Sound = "impact:glass", DecalSize = 0.14f, DebrisScale = 0.8f },
            [Surface.Dirt] = new SurfaceDefinition { Surface = Surface.Dirt, ImpactVfx = "impact.dirt", Decal = "hole.dirt", Sound = "impact:dirt", DecalSize = 0.12f, DebrisScale = 1.4f },
            [Surface.Sand] = new SurfaceDefinition { Surface = Surface.Sand, ImpactVfx = "impact.sand", Decal = "hole.sand", Sound = "impact:sand", DecalSize = 0.12f, DebrisScale = 1.6f },
            [Surface.Water] = new SurfaceDefinition { Surface = Surface.Water, ImpactVfx = "impact.water", Sound = "impact:water", LeavesDecal = false, DebrisScale = 0f },
            [Surface.Flesh] = new SurfaceDefinition { Surface = Surface.Flesh, ImpactVfx = "impact.flesh", Sound = "impact:flesh", LeavesDecal = false, DebrisScale = 0f },
        };

        public static SurfaceDefinition Get(Surface s) => Table[s];

        /// <summary>Surface from a name (PhysicsMaterial or GameObject). Unknown names are concrete, like the web game.</summary>
        public static Surface FromName(string name)
        {
            if (string.IsNullOrEmpty(name)) return Surface.Concrete;
            string n = name.ToLowerInvariant();
            if (n.Contains("water") || n.Contains("sea") || n.Contains("river")) return Surface.Water;
            if (n.Contains("glass") || n.Contains("window")) return Surface.Glass;
            if (n.Contains("metal") || n.Contains("container") || n.Contains("steel") || n.Contains("vehicle") || n.Contains("barrel")) return Surface.Metal;
            if (n.Contains("wood") || n.Contains("crate") || n.StartsWith("cover") || n.Contains("plank")) return Surface.Wood;
            if (n.StartsWith("ground") || n.Contains("sand") || n.Contains("beach")) return Surface.Sand;
            if (n.Contains("dirt") || n.Contains("mud") || n.Contains("grass") || n.Contains("soil")) return Surface.Dirt;
            if (n.Contains("flesh") || n.Contains("body") || n.Contains("hitzone")) return Surface.Flesh;
            return Surface.Concrete;
        }

        /// <summary>Surface key the existing SliceFx sounds use ("sand", "wood", "metal", "concrete").</summary>
        public static string SoundKey(Surface s) => s.ToString().ToLowerInvariant();
    }

    public enum VfxQuality { Low, Medium, High, Ultra, Cinematic }

    /// <summary>Per-preset limits. Particle counts scale every emitter; distances are metres from the camera.</summary>
    public sealed class VfxBudget
    {
        public VfxQuality Quality;
        public int MaxLiveEffects, MaxDecals, MaxEffectLights;
        public float ParticleScale, LodNear, LodFar, Cull, DecalLifetime;
        public bool SoftParticles, HeatDistortion, VolumetricSmoke;

        public static VfxBudget For(VfxQuality q)
        {
            switch (q)
            {
                case VfxQuality.Low: return new VfxBudget { Quality = q, MaxLiveEffects = 48, MaxDecals = 64, MaxEffectLights = 2, ParticleScale = 0.4f, LodNear = 12, LodFar = 40, Cull = 90, DecalLifetime = 10 };
                case VfxQuality.Medium: return new VfxBudget { Quality = q, MaxLiveEffects = 96, MaxDecals = 128, MaxEffectLights = 4, ParticleScale = 0.65f, LodNear = 18, LodFar = 60, Cull = 140, DecalLifetime = 20, SoftParticles = true };
                case VfxQuality.High: return new VfxBudget { Quality = q, MaxLiveEffects = 160, MaxDecals = 256, MaxEffectLights = 6, ParticleScale = 0.85f, LodNear = 25, LodFar = 90, Cull = 200, DecalLifetime = 40, SoftParticles = true, HeatDistortion = true };
                case VfxQuality.Ultra: return new VfxBudget { Quality = q, MaxLiveEffects = 256, MaxDecals = 512, MaxEffectLights = 8, ParticleScale = 1f, LodNear = 35, LodFar = 130, Cull = 300, DecalLifetime = 60, SoftParticles = true, HeatDistortion = true, VolumetricSmoke = true };
                default: return new VfxBudget { Quality = q, MaxLiveEffects = 384, MaxDecals = 1024, MaxEffectLights = 12, ParticleScale = 1.25f, LodNear = 50, LodFar = 180, Cull = 400, DecalLifetime = 120, SoftParticles = true, HeatDistortion = true, VolumetricSmoke = true };
            }
        }
    }

    public enum VfxCategory { MuzzleFlash, Impact, Explosion, Smoke, BulletTrail, Environment, WeaponEffect, CharacterEffect, Decal }

    /// <summary>One registered effect. The Unity side maps <see cref="Id"/> to a prefab (Shuriken or VFX Graph).</summary>
    public sealed class EffectDefinition
    {
        public string Id = "";
        public VfxCategory Category;
        public int PoolSize = 8;
        public float Lifetime = 1f;            // seconds until it returns to the pool
        public int Priority = 1;               // 0 cosmetic … 3 gameplay-critical (never culled: e.g. grenade explosion)
        public bool HasLight;
        public bool Large;                     // use VFX Graph when available (explosions, big smoke, fire)
    }

    public struct VfxDecision
    {
        public bool Spawn;
        public int Lod;                        // 0 full, 1 reduced, 2 minimal
        public float ParticleScale;
        public bool Light;
    }

    /// <summary>
    /// Registry + spawn decisions. Effects are identified by string ids (weapon definitions name them: muzzle.rifle, ...),
    /// so content can change without code. <see cref="Decide"/> applies quality, distance LOD, culling and the live-effect
    /// budget; gameplay-critical effects (priority 3) always spawn so a grenade is never invisible.
    /// </summary>
    public sealed class VfxRegistry
    {
        readonly Dictionary<string, EffectDefinition> _byId = new Dictionary<string, EffectDefinition>();
        public IEnumerable<EffectDefinition> All => _byId.Values;
        public int Count => _byId.Count;

        public void Register(EffectDefinition e)
        {
            if (string.IsNullOrEmpty(e.Id)) throw new ArgumentException("effect id is empty");
            if (_byId.ContainsKey(e.Id)) throw new ArgumentException("duplicate effect id " + e.Id);
            if (e.PoolSize <= 0 || e.Lifetime <= 0) throw new ArgumentException("pool size and lifetime must be > 0: " + e.Id);
            _byId[e.Id] = e;
        }

        public bool TryGet(string id, out EffectDefinition e) => _byId.TryGetValue(id ?? "", out e);

        public static VfxDecision Decide(EffectDefinition e, float distance, VfxBudget b, int liveEffects, int liveLights)
        {
            var d = new VfxDecision { Spawn = true, ParticleScale = b.ParticleScale };
            bool critical = e.Priority >= 3;
            if (!critical)
            {
                if (distance > b.Cull) return default;
                if (liveEffects >= b.MaxLiveEffects && e.Priority <= 1) return default;
            }
            d.Lod = distance <= b.LodNear ? 0 : distance <= b.LodFar ? 1 : 2;
            if (d.Lod == 1) d.ParticleScale *= 0.6f; else if (d.Lod == 2) d.ParticleScale *= 0.3f;
            d.Light = e.HasLight && liveLights < b.MaxEffectLights && (d.Lod == 0 || critical);
            return d;
        }

        /// <summary>The ids every weapon definition and surface references, with sensible pools and lifetimes.</summary>
        public static VfxRegistry Default()
        {
            var r = new VfxRegistry();
            foreach (var f in new[] { "rifle", "smg", "pistol", "shotgun", "sniper", "launcher" })
            {
                r.Register(new EffectDefinition { Id = "muzzle." + f, Category = VfxCategory.MuzzleFlash, PoolSize = 10, Lifetime = 0.75f, Priority = 2, HasLight = true });   // flash 0.05 s + smoke puff
                r.Register(new EffectDefinition { Id = "tracer." + f, Category = VfxCategory.BulletTrail, PoolSize = 24, Lifetime = 0.12f, Priority = 1 });
                r.Register(new EffectDefinition { Id = "shell." + f, Category = VfxCategory.WeaponEffect, PoolSize = 24, Lifetime = 2.5f, Priority = 0 });
            }
            foreach (Surface s in Enum.GetValues(typeof(Surface)))
            {
                var sd = Surfaces.Get(s);
                r.Register(new EffectDefinition { Id = sd.ImpactVfx, Category = s == Surface.Flesh ? VfxCategory.CharacterEffect : VfxCategory.Impact, PoolSize = 16, Lifetime = 1.2f, Priority = s == Surface.Flesh ? 2 : 1, HasLight = sd.Sparks });
                if (sd.LeavesDecal) r.Register(new EffectDefinition { Id = sd.Decal, Category = VfxCategory.Decal, PoolSize = 64, Lifetime = 60f, Priority = 0 });
            }
            r.Register(new EffectDefinition { Id = "explosion.grenade", Category = VfxCategory.Explosion, PoolSize = 4, Lifetime = 6f, Priority = 3, HasLight = true, Large = true });
            r.Register(new EffectDefinition { Id = "explosion.barrel", Category = VfxCategory.Explosion, PoolSize = 4, Lifetime = 8f, Priority = 3, HasLight = true, Large = true });
            r.Register(new EffectDefinition { Id = "explosion.vehicle", Category = VfxCategory.Explosion, PoolSize = 2, Lifetime = 12f, Priority = 3, HasLight = true, Large = true });
            r.Register(new EffectDefinition { Id = "smoke.grenade", Category = VfxCategory.Smoke, PoolSize = 4, Lifetime = 30f, Priority = 3, Large = true });
            r.Register(new EffectDefinition { Id = "smoke.column", Category = VfxCategory.Smoke, PoolSize = 4, Lifetime = 60f, Priority = 0, Large = true });
            r.Register(new EffectDefinition { Id = "fire.small", Category = VfxCategory.Environment, PoolSize = 6, Lifetime = 15f, Priority = 1, HasLight = true, Large = true });
            r.Register(new EffectDefinition { Id = "glass.shatter", Category = VfxCategory.Environment, PoolSize = 6, Lifetime = 3f, Priority = 1 });
            r.Register(new EffectDefinition { Id = "dust.land", Category = VfxCategory.CharacterEffect, PoolSize = 8, Lifetime = 1f, Priority = 0 });
            return r;
        }
    }

    /// <summary>Fixed-size pool bookkeeping without engine types: hands out slot indices, and when every slot is busy it
    /// recycles the oldest one (an effect that vanishes early beats an allocation spike in a firefight).</summary>
    public sealed class PoolLedger
    {
        readonly float[] _until; readonly bool[] _busy;
        public int Capacity => _until.Length;
        public int Live { get; private set; }
        public int Recycled { get; private set; }

        public PoolLedger(int capacity) { if (capacity <= 0) throw new ArgumentException("capacity"); _until = new float[capacity]; _busy = new bool[capacity]; }

        /// <summary>Takes a slot until <paramref name="now"/> + <paramref name="lifetime"/>.</summary>
        public int Take(float now, float lifetime)
        {
            Expire(now);
            int pick = -1; float oldest = float.MaxValue;
            for (int i = 0; i < _until.Length; i++)
            {
                if (!_busy[i]) { pick = i; break; }
                if (_until[i] < oldest) { oldest = _until[i]; pick = i; }
            }
            if (_busy[pick]) Recycled++; else Live++;
            _busy[pick] = true; _until[pick] = now + lifetime;
            return pick;
        }

        public void Expire(float now) { for (int i = 0; i < _until.Length; i++) if (_busy[i] && _until[i] <= now) { _busy[i] = false; Live--; } }
        public bool Busy(int slot) => _busy[slot];
    }

    /// <summary>One beat of an explosion. Light and flash are on the blast; sound arrives at the speed of sound.</summary>
    public struct ExplosionBeat
    {
        public string Part; public float At; public float Duration;
    }

    /// <summary>Times the layers of an explosion so flash, fireball, shockwave, debris, smoke and sound line up.</summary>
    public static class ExplosionTimeline
    {
        public const float SpeedOfSound = 343f;

        public static List<ExplosionBeat> Build(float radius, float listenerDistance, VfxBudget b)
        {
            float k = Math.Max(0.5f, radius / 6f);
            var beats = new List<ExplosionBeat>
            {
                new ExplosionBeat { Part = "flash", At = 0f, Duration = 0.06f },
                new ExplosionBeat { Part = "light", At = 0f, Duration = 0.35f * k },
                new ExplosionBeat { Part = "fireball", At = 0.01f, Duration = 0.5f * k },
                new ExplosionBeat { Part = "shockwave", At = 0.02f, Duration = 0.25f },
                new ExplosionBeat { Part = "debris", At = 0.03f, Duration = 2.2f },
                new ExplosionBeat { Part = "smoke", At = 0.15f, Duration = 6f * k * (b.VolumetricSmoke ? 1.3f : 1f) },
                new ExplosionBeat { Part = "sound", At = Math.Max(0f, listenerDistance) / SpeedOfSound, Duration = 2.5f },
            };
            if (b.HeatDistortion) beats.Add(new ExplosionBeat { Part = "distortion", At = 0.02f, Duration = 0.6f * k });
            return beats;
        }

        /// <summary>Camera shake strength for the local player (0..1.4, like the web game: 1.6 − d/30).</summary>
        public static float Shake(float distance) => Math.Max(0f, Math.Min(1.4f, 1.6f - distance / 30f));
    }

    /// <summary>First-person readability: the muzzle flash must not hide the target.</summary>
    public static class MuzzleRules
    {
        /// <summary>Flash scale for the shooter's own view (third-person observers always see full size).</summary>
        public static float FirstPersonScale(bool aiming, bool scope) => scope && aiming ? 0f : aiming ? 0.45f : 1f;
        /// <summary>Frames a flash stays (2 for fast guns, up to 4 for slow heavy ones) at 60 fps.</summary>
        public static int Frames(float rpm) => rpm >= 900 ? 2 : rpm >= 500 ? 3 : 4;

        /// <summary>Muzzle effect id for a weapon class as the game names it ("ASSAULT RIFLE", "SMG", "LMG", "SNIPER RIFLE"…).</summary>
        public static string IdFor(string weaponClass)
        {
            var c = (weaponClass ?? "").ToUpperInvariant();
            if (c.Contains("SMG")) return "muzzle.smg";
            if (c.Contains("PISTOL")) return "muzzle.pistol";
            if (c.Contains("SHOTGUN")) return "muzzle.shotgun";
            if (c.Contains("SNIPER") || c.Contains("DMR")) return "muzzle.sniper";
            if (c.Contains("LAUNCHER") || c.Contains("RPG")) return "muzzle.launcher";
            return "muzzle.rifle";
        }
    }
}
