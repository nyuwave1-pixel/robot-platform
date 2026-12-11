using System;
using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.Vfx
{
    public enum ParticleTexture { Soft, Spark, Smoke, Debris }
    public enum EmitShape { Point, Sphere, Cone, Hemisphere }

    /// <summary>One emitter of an effect. The Unity side turns it into a ParticleSystem; counts scale with the quality budget.</summary>
    public sealed class ParticleLayer
    {
        public string Name = "";
        public ParticleTexture Texture = ParticleTexture.Soft;
        public EmitShape Shape = EmitShape.Sphere;
        public float ShapeSize = 0.1f;              // radius, or cone angle in degrees
        public int Count = 10;                      // burst at full quality
        public float Delay;                         // seconds after the effect starts
        public float LifeMin = 0.3f, LifeMax = 0.6f;
        public float SpeedMin = 1f, SpeedMax = 3f;
        public float SizeMin = 0.1f, SizeMax = 0.2f;
        public float SizeGrowth = 1f;               // size multiplier at end of life
        public float Gravity;                       // gravity modifier (negative rises)
        public float Drag;                          // velocity damping per second
        public float[] Start = { 1, 1, 1, 1 }, End = { 1, 1, 1, 0 };   // linear RGBA; End alpha 0 fades out
        public bool Additive;                       // fire, flashes, sparks; smoke and dust are alpha-blended
        public bool Stretch;                        // stretched billboards (sparks, tracers)
        public bool Collide;                        // world collision (debris bouncing); costs CPU, skipped below High
    }

    public sealed class EffectRecipe
    {
        public string Id = "";
        public List<ParticleLayer> Layers = new List<ParticleLayer>();
        public float LightRange, LightIntensity, LightDuration;   // 0 range = no light
        public float[] LightColor = { 1f, 0.75f, 0.45f };
        public int TotalParticles(float scale) => Layers.Sum(l => VfxRecipes.ScaledCount(l.Count, scale));
    }

    /// <summary>
    /// Shuriken versions of the registry's effects, built from code so every platform (WebGL included) shows them without
    /// VFX Graph. Explosion layers are timed by <see cref="ExplosionTimeline"/>; impacts follow <see cref="Surfaces"/>.
    /// </summary>
    public static class VfxRecipes
    {
        public static int ScaledCount(int count, float scale) => count <= 0 ? 0 : Math.Max(1, (int)Math.Round(count * scale));

        static float[] C(float r, float g, float b, float a = 1f) => new[] { r, g, b, a };

        public static EffectRecipe Muzzle(string weapon)
        {
            float k = weapon == "pistol" ? 0.6f : weapon == "smg" ? 0.75f : weapon == "shotgun" ? 1.3f : weapon == "sniper" ? 1.4f : weapon == "launcher" ? 1.6f : 1f;
            return new EffectRecipe
            {
                Id = "muzzle." + weapon, LightRange = 6f * k, LightIntensity = 3f, LightDuration = 0.05f,
                Layers =
                {
                    new ParticleLayer { Name = "flash", Shape = EmitShape.Point, Count = 1, LifeMin = 0.04f, LifeMax = 0.05f, SpeedMin = 0, SpeedMax = 0, SizeMin = 0.22f * k, SizeMax = 0.3f * k, Start = C(1f, 0.85f, 0.55f), End = C(1f, 0.5f, 0.2f, 0f), Additive = true },
                    new ParticleLayer { Name = "petals", Texture = ParticleTexture.Spark, Shape = EmitShape.Cone, ShapeSize = 14f, Count = 6, LifeMin = 0.03f, LifeMax = 0.06f, SpeedMin = 6f, SpeedMax = 12f, SizeMin = 0.04f * k, SizeMax = 0.08f * k, Start = C(1f, 0.8f, 0.4f), End = C(1f, 0.45f, 0.1f, 0f), Additive = true, Stretch = true },
                    new ParticleLayer { Name = "smoke", Texture = ParticleTexture.Smoke, Shape = EmitShape.Cone, ShapeSize = 18f, Count = 3, Delay = 0.02f, LifeMin = 0.4f, LifeMax = 0.8f, SpeedMin = 0.6f, SpeedMax = 1.4f, SizeMin = 0.08f * k, SizeMax = 0.14f * k, SizeGrowth = 3f, Drag = 2f, Gravity = -0.05f, Start = C(0.7f, 0.7f, 0.68f, 0.35f), End = C(0.75f, 0.75f, 0.72f, 0f) },
                },
            };
        }

        public static EffectRecipe Impact(Surface s)
        {
            var sd = Surfaces.Get(s);
            var r = new EffectRecipe { Id = sd.ImpactVfx };
            float[] dust = s == Surface.Sand ? C(0.82f, 0.72f, 0.52f, 0.8f) : s == Surface.Dirt ? C(0.45f, 0.36f, 0.26f, 0.85f)
                         : s == Surface.Wood ? C(0.55f, 0.4f, 0.25f, 0.8f) : s == Surface.Water ? C(0.8f, 0.88f, 0.95f, 0.7f)
                         : s == Surface.Flesh ? C(0.45f, 0.03f, 0.03f, 0.9f) : C(0.62f, 0.6f, 0.57f, 0.8f);
            r.Layers.Add(new ParticleLayer { Name = "puff", Texture = ParticleTexture.Smoke, Shape = EmitShape.Hemisphere, ShapeSize = 0.04f, Count = s == Surface.Water ? 4 : 6, LifeMin = 0.35f, LifeMax = 0.8f, SpeedMin = 0.5f, SpeedMax = 1.6f, SizeMin = 0.06f, SizeMax = 0.14f, SizeGrowth = 2.6f, Drag = 3f, Start = dust, End = C(dust[0], dust[1], dust[2], 0f) });
            r.Layers.Add(new ParticleLayer { Name = s == Surface.Water ? "splash" : "chips", Texture = ParticleTexture.Debris, Shape = EmitShape.Cone, ShapeSize = s == Surface.Water ? 12f : 35f, Count = (int)Math.Round(8 * sd.DebrisScale), LifeMin = 0.3f, LifeMax = 0.7f, SpeedMin = 2f, SpeedMax = s == Surface.Water ? 4.5f : 5f, SizeMin = 0.01f, SizeMax = 0.03f, Gravity = 1f, Start = dust, End = C(dust[0], dust[1], dust[2], 0f), Collide = s != Surface.Water && s != Surface.Flesh });
            if (sd.Sparks)
            {
                r.Layers.Add(new ParticleLayer { Name = "sparks", Texture = ParticleTexture.Spark, Shape = EmitShape.Cone, ShapeSize = 40f, Count = 12, LifeMin = 0.12f, LifeMax = 0.3f, SpeedMin = 4f, SpeedMax = 9f, SizeMin = 0.01f, SizeMax = 0.02f, Gravity = 0.8f, Start = C(1f, 0.8f, 0.4f), End = C(1f, 0.4f, 0.1f, 0f), Additive = true, Stretch = true });
                r.LightRange = 2.5f; r.LightIntensity = 1.5f; r.LightDuration = 0.06f;
            }
            return r;
        }

        /// <summary>Layered explosion: flash, fireball, sparks/debris, shockwave dust, rising smoke, timed by <see cref="ExplosionTimeline"/>;
        /// smoke is cut to the pool slot (<paramref name="slotSeconds"/> = the registry lifetime) so a recycled slot never pops.</summary>
        public static EffectRecipe Explosion(string id, float radius, float slotSeconds)
        {
            var beats = ExplosionTimeline.Build(radius, 0f, VfxBudget.For(VfxQuality.Ultra)).ToDictionary(b => b.Part);
            float k = Math.Max(0.5f, radius / 6f);
            return new EffectRecipe
            {
                Id = id, LightRange = radius * 3f, LightIntensity = 8f, LightDuration = beats["light"].Duration, LightColor = new[] { 1f, 0.62f, 0.3f },
                Layers =
                {
                    new ParticleLayer { Name = "flash", Shape = EmitShape.Point, Count = 1, Delay = beats["flash"].At, LifeMin = beats["flash"].Duration, LifeMax = beats["flash"].Duration, SpeedMin = 0, SpeedMax = 0, SizeMin = 2.2f * k, SizeMax = 2.6f * k, Start = C(1f, 0.95f, 0.8f), End = C(1f, 0.7f, 0.4f, 0f), Additive = true },
                    new ParticleLayer { Name = "fireball", Shape = EmitShape.Sphere, ShapeSize = 0.4f * k, Count = 18, Delay = beats["fireball"].At, LifeMin = beats["fireball"].Duration * 0.6f, LifeMax = beats["fireball"].Duration, SpeedMin = 2f * k, SpeedMax = 5f * k, SizeMin = 0.8f * k, SizeMax = 1.5f * k, SizeGrowth = 1.8f, Drag = 4f, Gravity = -0.15f, Start = C(1f, 0.62f, 0.22f), End = C(0.5f, 0.12f, 0.04f, 0f), Additive = true },
                    new ParticleLayer { Name = "shockwave", Texture = ParticleTexture.Smoke, Shape = EmitShape.Hemisphere, ShapeSize = 0.3f * k, Count = 24, Delay = beats["shockwave"].At, LifeMin = beats["shockwave"].Duration, LifeMax = beats["shockwave"].Duration * 2f, SpeedMin = 8f * k, SpeedMax = 12f * k, SizeMin = 0.5f * k, SizeMax = 0.9f * k, SizeGrowth = 2.2f, Drag = 6f, Start = C(0.6f, 0.55f, 0.48f, 0.6f), End = C(0.6f, 0.55f, 0.48f, 0f) },
                    new ParticleLayer { Name = "sparks", Texture = ParticleTexture.Spark, Shape = EmitShape.Sphere, ShapeSize = 0.2f, Count = 40, Delay = beats["debris"].At, LifeMin = 0.5f, LifeMax = 1.4f, SpeedMin = 8f * k, SpeedMax = 18f * k, SizeMin = 0.02f, SizeMax = 0.05f, Gravity = 1f, Drag = 0.5f, Start = C(1f, 0.75f, 0.35f), End = C(1f, 0.35f, 0.08f, 0f), Additive = true, Stretch = true },
                    new ParticleLayer { Name = "debris", Texture = ParticleTexture.Debris, Shape = EmitShape.Hemisphere, ShapeSize = 0.3f * k, Count = 24, Delay = beats["debris"].At, LifeMin = 1.2f, LifeMax = beats["debris"].Duration, SpeedMin = 5f * k, SpeedMax = 11f * k, SizeMin = 0.04f, SizeMax = 0.12f, Gravity = 1f, Start = C(0.18f, 0.16f, 0.14f), End = C(0.18f, 0.16f, 0.14f, 0f), Collide = true },
                    new ParticleLayer { Name = "smoke", Texture = ParticleTexture.Smoke, Shape = EmitShape.Sphere, ShapeSize = 0.8f * k, Count = 16, Delay = beats["smoke"].At, LifeMin = Math.Min(beats["smoke"].Duration, slotSeconds - beats["smoke"].At) * 0.5f, LifeMax = Math.Min(beats["smoke"].Duration, slotSeconds - beats["smoke"].At), SpeedMin = 0.8f, SpeedMax = 2.5f * k, SizeMin = 1.2f * k, SizeMax = 2f * k, SizeGrowth = 3f, Drag = 1.2f, Gravity = -0.08f, Start = C(0.22f, 0.2f, 0.19f, 0.75f), End = C(0.45f, 0.44f, 0.42f, 0f) },
                },
            };
        }

        public static EffectRecipe Smoke(string id, float seconds, float[] tint, float height) => new EffectRecipe
        {
            Id = id,
            Layers = { new ParticleLayer { Name = "plume", Texture = ParticleTexture.Smoke, Shape = EmitShape.Cone, ShapeSize = 20f, Count = 40, LifeMin = seconds * 0.25f, LifeMax = seconds * 0.4f, SpeedMin = height * 0.04f, SpeedMax = height * 0.08f, SizeMin = 1.2f, SizeMax = 2.4f, SizeGrowth = 3.5f, Drag = 0.3f, Gravity = -0.02f, Start = tint, End = C(tint[0], tint[1], tint[2], 0f) } },
        };

        public static EffectRecipe Fire(string id) => new EffectRecipe
        {
            Id = id, LightRange = 6f, LightIntensity = 2.5f, LightDuration = 15f,
            Layers =
            {
                new ParticleLayer { Name = "flames", Shape = EmitShape.Sphere, ShapeSize = 0.35f, Count = 30, LifeMin = 0.5f, LifeMax = 0.9f, SpeedMin = 0.8f, SpeedMax = 1.8f, SizeMin = 0.35f, SizeMax = 0.6f, SizeGrowth = 0.4f, Gravity = -0.4f, Start = C(1f, 0.55f, 0.15f), End = C(0.6f, 0.12f, 0.02f, 0f), Additive = true },
                new ParticleLayer { Name = "embers", Texture = ParticleTexture.Spark, Shape = EmitShape.Sphere, ShapeSize = 0.3f, Count = 12, LifeMin = 0.8f, LifeMax = 1.6f, SpeedMin = 1f, SpeedMax = 2.5f, SizeMin = 0.01f, SizeMax = 0.025f, Gravity = -0.25f, Start = C(1f, 0.7f, 0.3f), End = C(1f, 0.3f, 0.05f, 0f), Additive = true },
                new ParticleLayer { Name = "smoke", Texture = ParticleTexture.Smoke, Shape = EmitShape.Sphere, ShapeSize = 0.3f, Count = 10, Delay = 0.3f, LifeMin = 2f, LifeMax = 3.5f, SpeedMin = 0.8f, SpeedMax = 1.5f, SizeMin = 0.6f, SizeMax = 1f, SizeGrowth = 3f, Gravity = -0.1f, Start = C(0.15f, 0.14f, 0.13f, 0.5f), End = C(0.3f, 0.3f, 0.3f, 0f) },
            },
        };

        /// <summary>Recipes for every registry id that has a Shuriken version (tracers, shells and decals are drawn elsewhere).</summary>
        public static Dictionary<string, EffectRecipe> Default()
        {
            var d = new Dictionary<string, EffectRecipe>();
            void Add(EffectRecipe r) => d[r.Id] = r;
            foreach (var w in new[] { "rifle", "smg", "pistol", "shotgun", "sniper", "launcher" }) Add(Muzzle(w));
            foreach (Surface s in Enum.GetValues(typeof(Surface))) Add(Impact(s));
            Add(Explosion("explosion.grenade", 6f, 6f));
            Add(Explosion("explosion.barrel", 7f, 8f));
            Add(Explosion("explosion.vehicle", 10f, 12f));
            Add(Smoke("smoke.grenade", 30f, C(0.82f, 0.82f, 0.8f, 0.9f), 4f));
            Add(Smoke("smoke.column", 60f, C(0.16f, 0.15f, 0.14f, 0.8f), 30f));
            Add(Fire("fire.small"));
            Add(new EffectRecipe { Id = "glass.shatter", Layers = { new ParticleLayer { Name = "shards", Texture = ParticleTexture.Debris, Shape = EmitShape.Cone, ShapeSize = 50f, Count = 30, LifeMin = 0.8f, LifeMax = 2f, SpeedMin = 2f, SpeedMax = 5f, SizeMin = 0.02f, SizeMax = 0.06f, Gravity = 1f, Start = C(0.8f, 0.9f, 0.95f, 0.8f), End = C(0.8f, 0.9f, 0.95f, 0f), Collide = true } } });
            Add(new EffectRecipe { Id = "dust.land", Layers = { new ParticleLayer { Name = "dust", Texture = ParticleTexture.Smoke, Shape = EmitShape.Hemisphere, ShapeSize = 0.3f, Count = 10, LifeMin = 0.4f, LifeMax = 0.9f, SpeedMin = 0.8f, SpeedMax = 1.8f, SizeMin = 0.15f, SizeMax = 0.3f, SizeGrowth = 2.5f, Drag = 3f, Start = C(0.6f, 0.55f, 0.45f, 0.6f), End = C(0.6f, 0.55f, 0.45f, 0f) } } });
            return d;
        }

        /// <summary>Muzzle effect id for a weapon class name as the game uses it ("ASSAULT RIFLE", "SMG", "LMG", ...).</summary>
        public static string MuzzleIdFor(string weaponClass)
        {
            var c = (weaponClass ?? "").ToUpperInvariant();
            if (c.Contains("SMG")) return "muzzle.smg";
            if (c.Contains("PISTOL")) return "muzzle.pistol";
            if (c.Contains("SHOTGUN")) return "muzzle.shotgun";
            if (c.Contains("SNIPER") || c.Contains("DMR")) return "muzzle.sniper";
            if (c.Contains("LAUNCHER") || c.Contains("RPG")) return "muzzle.launcher";
            return "muzzle.rifle";
        }

        /// <summary>Layer settings at a quality / LOD: counts scale, collisions only from High at full LOD.</summary>
        public static int CountAt(ParticleLayer l, VfxDecision d) => d.Spawn ? ScaledCount(l.Count, d.ParticleScale) : 0;
        public static bool CollideAt(ParticleLayer l, VfxBudget b, VfxDecision d) => l.Collide && b.Quality >= VfxQuality.High && d.Lod == 0;
    }
}

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>Alpha of the generated particle textures at (u, v) in [-1, 1]² (centre 0,0). Pure maths: no texture assets.</summary>
    public static class VfxTextures
    {
        public static float Alpha(ParticleTexture t, float u, float v)
        {
            float r = (float)Math.Sqrt(u * u + v * v);
            if (r >= 1f) return 0f;
            switch (t)
            {
                case ParticleTexture.Spark: return (float)Math.Pow(1f - r, 3.0);                     // hot core, fast falloff
                case ParticleTexture.Debris: return r < 0.55f + 0.15f * Noise(u * 3f, v * 3f) ? 1f : 0f; // hard irregular chip
                case ParticleTexture.Smoke:
                    float n = 0.55f * Noise(u * 2.5f, v * 2.5f) + 0.3f * Noise(u * 5f + 7f, v * 5f + 3f) + 0.15f * Noise(u * 10f + 1f, v * 10f + 9f);
                    float edge = 1f - Smooth(0.35f, 1f, r);
                    return edge * (0.45f + 0.75f * n);
                default: { float s = 1f - r; return s * s * (3f - 2f * s); }                     // soft round
            }
        }

        static float Smooth(float a, float b, float x) { float k = Math.Max(0f, Math.Min(1f, (x - a) / (b - a))); return k * k * (3f - 2f * k); }

        static float Hash(int x, int y) { unchecked { int h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) & 0xffff) / 65535f; } }

        /// <summary>Value noise in [0, 1].</summary>
        public static float Noise(float x, float y)
        {
            int xi = (int)Math.Floor(x), yi = (int)Math.Floor(y);
            float fx = x - xi, fy = y - yi;
            fx = fx * fx * (3f - 2f * fx); fy = fy * fy * (3f - 2f * fy);
            float a = Hash(xi, yi), b = Hash(xi + 1, yi), c = Hash(xi, yi + 1), d = Hash(xi + 1, yi + 1);
            return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
        }
    }
}
