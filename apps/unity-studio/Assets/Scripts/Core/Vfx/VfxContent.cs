using System;
using System.Collections.Generic;
using SpecialSoldier.Core.Net;

namespace SpecialSoldier.Core.Vfx
{
    // What each effect id in VfxRegistry is made of: Blender flipbooks and FX_ meshes (BlenderPipeline~/vfx.py) put
    // together as layers. Engine-free, so the recipes are unit-tested here and the Editor's VfxPrefabBuilder turns them
    // into Shuriken prefabs (works on WebGL too; VFX Graph needs compute shaders, which WebGL lacks).

    public enum FlipbookBlend { Alpha, Additive }

    /// <summary>One sprite sheet from Assets/_Project/Art/VFX/vfx-manifest.json. Frame 0 is top-left, left→right,
    /// top→bottom, the order Unity's Texture Sheet Animation plays.</summary>
    public sealed class FlipbookInfo
    {
        public string Name = "", Texture = "", Sha256 = "";
        public int Cols = 1, Rows = 1, Frames = 1, FramePx = 128, Width = 128, Height = 128;
        public float Fps;
        public bool Loop;
        public FlipbookBlend Blend;
        public List<string> Uses = new List<string>();

        /// <summary>UV rectangle (x, y, w, h; origin bottom-left as in Unity) of frame <paramref name="i"/>.</summary>
        public (float x, float y, float w, float h) FrameUv(int i)
        {
            if (i < 0 || i >= Frames) throw new ArgumentOutOfRangeException(nameof(i));
            float w = 1f / Cols, h = 1f / Rows;
            int col = i % Cols, row = i / Cols;
            return (col * w, 1f - (row + 1) * h, w, h);
        }

        /// <summary>Frame shown <paramref name="seconds"/> after start: loops wrap, one-shots hold the last frame.</summary>
        public int FrameAt(float seconds)
        {
            if (Fps <= 0f || Frames <= 1) return 0;
            int f = (int)Math.Floor(Math.Max(0f, seconds) * Fps);
            return Loop ? f % Frames : Math.Min(f, Frames - 1);
        }

        public float Duration => Fps > 0f ? Frames / Fps : 0f;
    }

    public static class FlipbookRules
    {
        public const string Schema = "ss-vfx-manifest/1";
        public const int MaxSheet = 2048;          // BlenderPipeline~/vfx.py MAX_SHEET
        public const string ManifestPath = "Assets/_Project/Art/VFX/vfx-manifest.json";
        public const string FlipbookFolder = "Assets/_Project/Art/VFX/Flipbooks";

        public static bool IsFlipbook(string assetPath) =>
            assetPath != null && assetPath.Replace('\\', '/').StartsWith(FlipbookFolder + "/", StringComparison.Ordinal) &&
            assetPath.EndsWith(".png", StringComparison.OrdinalIgnoreCase);

        static bool PowerOfTwo(int v) => v > 0 && (v & (v - 1)) == 0;

        /// <summary>Problems with one sheet (empty when fine): grid matches size, power-of-two, under the cap.</summary>
        public static List<string> Check(FlipbookInfo f)
        {
            var p = new List<string>();
            if (f.Cols < 1 || f.Rows < 1) p.Add(f.Name + ": empty grid");
            if (f.Frames != f.Cols * f.Rows) p.Add(f.Name + ": frames != cols*rows");
            if (f.Width != f.Cols * f.FramePx || f.Height != f.Rows * f.FramePx) p.Add(f.Name + ": size does not match the grid");
            if (!PowerOfTwo(f.Width) || !PowerOfTwo(f.Height)) p.Add(f.Name + ": sheet is not power-of-two");
            if (f.Width > MaxSheet || f.Height > MaxSheet) p.Add(f.Name + ": sheet over " + MaxSheet);
            if (!f.Texture.StartsWith("Flipbooks/T_FX_", StringComparison.Ordinal)) p.Add(f.Name + ": texture must be Flipbooks/T_FX_*");
            return p;
        }
    }

    public sealed class VfxManifest
    {
        public readonly Dictionary<string, FlipbookInfo> Flipbooks = new Dictionary<string, FlipbookInfo>();
        public readonly List<string> Meshes = new List<string>();
        public string Blender = "";

        public static VfxManifest Parse(string json)
        {
            if (!(MiniJson.Parse(json) is JsonObject j)) throw new FormatException("vfx manifest: not an object");
            if (j.Str("schema") != FlipbookRules.Schema) throw new FormatException("vfx manifest: schema must be " + FlipbookRules.Schema);
            var m = new VfxManifest { Blender = j.Str("blender", "") };
            foreach (var o in j.Arr("meshes") ?? new List<object>()) if (o is string s) m.Meshes.Add(s);
            foreach (var o in j.Arr("flipbooks") ?? new List<object>())
            {
                if (!(o is JsonObject e)) continue;
                var f = new FlipbookInfo
                {
                    Name = e.Str("name", ""), Texture = e.Str("texture", ""), Sha256 = e.Str("sha256", ""),
                    Cols = e.Int("cols", 1), Rows = e.Int("rows", 1), Frames = e.Int("frames", 1), FramePx = e.Int("framePx", 128),
                    Width = e.Int("width", 0), Height = e.Int("height", 0), Fps = (float)e.Num("fps"), Loop = e.Bool("loop"),
                    Blend = e.Str("blend") == "additive" ? FlipbookBlend.Additive : FlipbookBlend.Alpha,
                };
                foreach (var u in e.Arr("uses") ?? new List<object>()) if (u is string s) f.Uses.Add(s);
                if (f.Name.Length == 0) throw new FormatException("vfx manifest: flipbook without a name");
                m.Flipbooks[f.Name] = f;
            }
            return m;
        }
    }

    // ------------------------------------------------------------------ recipes

    public readonly struct VfxColor
    {
        public readonly float R, G, B, A;
        public VfxColor(float r, float g, float b, float a = 1f) { R = r; G = g; B = b; A = a; }
        public VfxColor WithAlpha(float a) => new VfxColor(R, G, B, a);
        public static readonly VfxColor White = new VfxColor(1, 1, 1);
        public static readonly VfxColor Clear = new VfxColor(1, 1, 1, 0);
        public override string ToString() => $"({R:0.##},{G:0.##},{B:0.##},{A:0.##})";
    }

    /// <summary>How one layer looks: a camera-facing flipbook, a stretched streak (sparks, tracers), a 3D mesh, or a
    /// flat mesh lying on the ground (shockwave).</summary>
    public enum LayerRender { Billboard, Stretched, Mesh, GroundMesh }

    public enum LayerShape { Point, Sphere, Hemisphere, Cone, Circle }

    /// <summary>One particle layer. Sizes in metres, speeds in m/s, times in seconds. Recipes describe the full (LOD 0,
    /// Ultra) look; the director scales counts by VfxDecision.ParticleScale.</summary>
    public sealed class VfxLayer
    {
        public string Name = "";
        public LayerRender Render;
        public string Flipbook = "";              // vfx-manifest flipbook name (Billboard / Stretched)
        public string Mesh = "";                  // FX_ mesh name (Mesh / GroundMesh)
        public FlipbookBlend Blend;
        public bool RandomFrame;                  // pick one frame per particle (muzzle variants), no playback
        public int Burst;                         // particles at start
        public float Rate;                        // particles per second while the effect runs (0 = burst only)
        public float RateDuration;                // how long Rate keeps emitting (0 = the effect's lifetime)
        public float Delay;                       // start delay, from ExplosionTimeline for explosions
        public float LifeMin = 1f, LifeMax = 1f;
        public float SpeedMin, SpeedMax;
        public float SizeMin = 0.1f, SizeMax = 0.1f;
        public float SizeEnd = 1f;                // size multiplier at end of life
        public float Gravity;                     // multiplier of Physics gravity (negative rises)
        public float Drag;                        // velocity damping 0..1 per second
        public LayerShape Shape;
        public float ShapeRadius, ShapeAngle;     // Cone angle in degrees
        public float Spin;                        // degrees per second, random sign
        public bool Collide;                      // bounce off world colliders (debris, shells, sparks)
        public float StretchLength;               // Stretched: length scale from speed
        public VfxColor ColorStart = VfxColor.White, ColorEnd = VfxColor.Clear;
        public bool ReceivesLight;                // lit smoke/debris; unlit for glow and fire

        public float LifeAvg => (LifeMin + LifeMax) * 0.5f;
        public float EndTime => Delay + Math.Max(LifeMax, 0f) + (Rate > 0f ? RateDuration : 0f);
    }

    public sealed class VfxLight
    {
        public VfxColor Color = VfxColor.White;
        public float Intensity = 4f, Range = 6f, Duration = 0.1f, Delay;
        public bool Flicker;                       // fire: keeps flickering for the effect's life
    }

    public sealed class VfxRecipe
    {
        public string Id = "";
        public readonly List<VfxLayer> Layers = new List<VfxLayer>();
        public VfxLight Light;
        public bool Looping;                       // runs until the director stops it (smoke grenade, fire)
        public float Shake;                        // camera trauma at 0 m, scaled by ExplosionTimeline.Shake

        /// <summary>When the last particle is gone; the pool lifetime in VfxRegistry must cover it.</summary>
        public float Duration
        {
            get
            {
                float d = Light != null ? Light.Delay + Light.Duration : 0f;
                foreach (var l in Layers) d = Math.Max(d, l.EndTime);
                return d;
            }
        }

        public IEnumerable<string> Flipbooks { get { foreach (var l in Layers) if (l.Flipbook.Length > 0) yield return l.Flipbook; } }
        public IEnumerable<string> Meshes { get { foreach (var l in Layers) if (l.Mesh.Length > 0) yield return l.Mesh; } }
    }

    /// <summary>Recipes for every non-decal id in VfxRegistry.Default(). Decals (hole.*) belong to the decal system.</summary>
    public static class VfxRecipes
    {
        static readonly VfxColor Fire = new VfxColor(1f, 0.62f, 0.25f);
        static readonly VfxColor Spark = new VfxColor(1f, 0.78f, 0.42f);
        static readonly VfxColor Soot = new VfxColor(0.18f, 0.17f, 0.16f);

        public static VfxRecipe For(string id)
        {
            if (string.IsNullOrEmpty(id)) return null;
            int dot = id.IndexOf('.');
            string kind = dot < 0 ? id : id.Substring(0, dot), arg = dot < 0 ? "" : id.Substring(dot + 1);
            switch (kind)
            {
                case "muzzle": return Muzzle(id, arg);
                case "tracer": return Tracer(id, arg);
                case "shell": return Shell(id, arg);
                case "impact": return Impact(id, Surfaces.FromName(arg));
                case "explosion": return Explosion(id, arg);
                case "smoke": return Smoke(id, arg);
                case "fire": return FireSmall(id);
                case "glass": return Glass(id);
                case "dust": return DustLand(id);
                default: return null;
            }
        }

        public static List<VfxRecipe> All(VfxRegistry registry)
        {
            var list = new List<VfxRecipe>();
            foreach (var e in registry.All)
            {
                if (e.Category == VfxCategory.Decal) continue;
                var r = For(e.Id);
                if (r != null) list.Add(r);
            }
            list.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
            return list;
        }

        /// <summary>Weapon class → flash size (rifle = 1).</summary>
        public static float MuzzleScale(string weapon)
        {
            switch (weapon)
            {
                case "pistol": return 0.65f;
                case "smg": return 0.8f;
                case "shotgun": return 1.35f;
                case "sniper": return 1.3f;
                case "launcher": return 1.5f;
                default: return 1f;
            }
        }

        // ---------------------------------------------------------- weapons

        static VfxRecipe Muzzle(string id, string weapon)
        {
            float k = MuzzleScale(weapon);
            var r = new VfxRecipe { Id = id, Light = new VfxLight { Color = Fire, Intensity = 6f * k, Range = 5f * k, Duration = 0.05f } };
            // front star (seen from behind the gun and by other players) + side cone (seen side-on)
            r.Layers.Add(new VfxLayer { Name = "star", Render = LayerRender.Billboard, Flipbook = "MuzzleFlash", Blend = FlipbookBlend.Additive,
                RandomFrame = true, Burst = 1, LifeMin = 0.04f, LifeMax = 0.05f, SizeMin = 0.22f * k, SizeMax = 0.3f * k, SizeEnd = 1.15f,
                ColorStart = VfxColor.White, ColorEnd = Fire.WithAlpha(0f) });
            r.Layers.Add(new VfxLayer { Name = "cone", Render = LayerRender.Mesh, Mesh = "FX_MuzzleCone", Blend = FlipbookBlend.Additive,
                Burst = 1, LifeMin = 0.04f, LifeMax = 0.05f, SizeMin = 0.9f * k, SizeMax = 1.1f * k, SizeEnd = 1.2f, Spin = 0f,
                ColorStart = VfxColor.White, ColorEnd = Fire.WithAlpha(0f) });
            r.Layers.Add(new VfxLayer { Name = "smoke", Render = LayerRender.Billboard, Flipbook = "Smoke", Blend = FlipbookBlend.Alpha,
                Burst = weapon == "launcher" || weapon == "shotgun" ? 3 : 1, Delay = 0.02f, LifeMin = 0.4f, LifeMax = 0.7f,
                SpeedMin = 0.3f, SpeedMax = 0.8f, SizeMin = 0.12f * k, SizeMax = 0.2f * k, SizeEnd = 3f, Gravity = -0.03f, Drag = 0.6f,
                Shape = LayerShape.Cone, ShapeAngle = 12f, ColorStart = new VfxColor(0.75f, 0.74f, 0.72f, 0.35f), ColorEnd = VfxColor.Clear,
                ReceivesLight = true });
            return r;
        }

        static VfxRecipe Tracer(string id, string weapon)
        {
            var r = new VfxRecipe { Id = id };
            if (weapon == "launcher") return r;               // the projectile carries its own smoke trail; no streak
            float w = weapon == "sniper" ? 0.035f : weapon == "shotgun" ? 0.015f : 0.022f;
            r.Layers.Add(new VfxLayer { Name = "streak", Render = LayerRender.Stretched, Flipbook = "Glow", Blend = FlipbookBlend.Additive,
                Burst = 1, LifeMin = 0.12f, LifeMax = 0.12f, SpeedMin = 0f, SpeedMax = 0f, SizeMin = w, SizeMax = w, SizeEnd = 0.6f,
                StretchLength = 1f, ColorStart = new VfxColor(1f, 0.85f, 0.55f), ColorEnd = new VfxColor(1f, 0.6f, 0.3f, 0f) });
            return r;
        }

        static VfxRecipe Shell(string id, string weapon)
        {
            var r = new VfxRecipe { Id = id };
            if (weapon == "launcher") return r;                 // no case ejected; empty recipe keeps the id valid
            float k = weapon == "shotgun" ? 1.6f : weapon == "sniper" ? 1.4f : weapon == "pistol" ? 0.75f : 1f;
            var tint = weapon == "shotgun" ? new VfxColor(0.7f, 0.12f, 0.1f) : VfxColor.White;
            r.Layers.Add(new VfxLayer { Name = "case", Render = LayerRender.Mesh, Mesh = "FX_ShellCasing", Burst = 1,
                LifeMin = 2.2f, LifeMax = 2.4f, SpeedMin = 2.2f, SpeedMax = 3f, SizeMin = k, SizeMax = k, SizeEnd = 1f, Gravity = 1f,
                Shape = LayerShape.Cone, ShapeAngle = 18f, Spin = 900f, Collide = true, ColorStart = tint, ColorEnd = tint,
                ReceivesLight = true });
            return r;
        }

        // ---------------------------------------------------------- impacts

        static VfxRecipe Impact(string id, Surface s)
        {
            var sd = Surfaces.Get(s);
            var r = new VfxRecipe { Id = id };
            VfxColor dust;
            switch (s)
            {
                case Surface.Dirt: dust = new VfxColor(0.42f, 0.33f, 0.22f, 0.8f); break;
                case Surface.Sand: dust = new VfxColor(0.78f, 0.68f, 0.48f, 0.75f); break;
                case Surface.Wood: dust = new VfxColor(0.6f, 0.48f, 0.32f, 0.55f); break;
                case Surface.Concrete: dust = new VfxColor(0.7f, 0.69f, 0.66f, 0.7f); break;
                default: dust = new VfxColor(0.7f, 0.7f, 0.7f, 0.5f); break;
            }
            switch (s)
            {
                case Surface.Metal:
                    r.Light = new VfxLight { Color = Spark, Intensity = 2.5f, Range = 2.5f, Duration = 0.06f };
                    r.Layers.Add(Sparks(14, 4f, 9f));
                    r.Layers.Add(new VfxLayer { Name = "flash", Render = LayerRender.Billboard, Flipbook = "Glow", Blend = FlipbookBlend.Additive,
                        Burst = 1, LifeMin = 0.05f, LifeMax = 0.06f, SizeMin = 0.25f, SizeMax = 0.3f, ColorStart = Spark, ColorEnd = Spark.WithAlpha(0f) });
                    r.Layers.Add(Chunks("FX_DebrisMetal", 2, sd.DebrisScale, new VfxColor(0.4f, 0.4f, 0.42f)));
                    break;
                case Surface.Glass:
                    r.Layers.Add(new VfxLayer { Name = "glint", Render = LayerRender.Stretched, Flipbook = "Glow", Blend = FlipbookBlend.Additive,
                        Burst = 8, LifeMin = 0.2f, LifeMax = 0.4f, SpeedMin = 2f, SpeedMax = 5f, SizeMin = 0.015f, SizeMax = 0.025f, Gravity = 1f,
                        Shape = LayerShape.Hemisphere, StretchLength = 0.05f, ColorStart = new VfxColor(0.85f, 0.95f, 1f), ColorEnd = new VfxColor(0.85f, 0.95f, 1f, 0f) });
                    r.Layers.Add(Chunks("FX_DebrisMetal", 6, sd.DebrisScale * 0.5f, new VfxColor(0.75f, 0.88f, 0.92f, 0.6f)));
                    break;
                case Surface.Water:
                    r.Layers.Add(new VfxLayer { Name = "splash", Render = LayerRender.Billboard, Flipbook = "Smoke", Burst = 5,
                        LifeMin = 0.35f, LifeMax = 0.6f, SpeedMin = 2.5f, SpeedMax = 4.5f, SizeMin = 0.08f, SizeMax = 0.14f, SizeEnd = 1.8f, Gravity = 1f,
                        Shape = LayerShape.Cone, ShapeAngle = 14f, ColorStart = new VfxColor(0.85f, 0.92f, 0.95f, 0.8f), ColorEnd = new VfxColor(0.85f, 0.92f, 0.95f, 0f),
                        ReceivesLight = true });
                    r.Layers.Add(new VfxLayer { Name = "ring", Render = LayerRender.GroundMesh, Mesh = "FX_ShockwaveRing", Burst = 1,
                        LifeMin = 0.6f, LifeMax = 0.6f, SizeMin = 0.08f, SizeMax = 0.08f, SizeEnd = 4f,
                        ColorStart = new VfxColor(0.9f, 0.95f, 1f, 0.5f), ColorEnd = new VfxColor(0.9f, 0.95f, 1f, 0f) });
                    break;
                case Surface.Flesh:
                    r.Layers.Add(new VfxLayer { Name = "mist", Render = LayerRender.Billboard, Flipbook = "Smoke", Burst = 3,
                        LifeMin = 0.25f, LifeMax = 0.4f, SpeedMin = 0.6f, SpeedMax = 1.4f, SizeMin = 0.1f, SizeMax = 0.18f, SizeEnd = 2f, Gravity = 0.4f, Drag = 0.8f,
                        Shape = LayerShape.Cone, ShapeAngle = 30f, ColorStart = new VfxColor(0.45f, 0.04f, 0.04f, 0.7f), ColorEnd = new VfxColor(0.3f, 0.02f, 0.02f, 0f) });
                    break;
                default:   // concrete, dirt, sand, wood: a dust puff along the normal and a few chunks
                    r.Layers.Add(new VfxLayer { Name = "puff", Render = LayerRender.Billboard, Flipbook = "Smoke", Burst = 3,
                        LifeMin = 0.6f, LifeMax = 1.1f, SpeedMin = 0.8f, SpeedMax = 2.2f, SizeMin = 0.15f, SizeMax = 0.25f, SizeEnd = 3f,
                        Gravity = 0.05f, Drag = 1.5f, Shape = LayerShape.Cone, ShapeAngle = 25f, ColorStart = dust, ColorEnd = dust.WithAlpha(0f),
                        ReceivesLight = true });
                    r.Layers.Add(s == Surface.Wood
                        ? Chunks("FX_DebrisWood", 3, sd.DebrisScale * 0.5f, VfxColor.White)
                        : Chunks("FX_DebrisRock", s == Surface.Sand ? 2 : 4, sd.DebrisScale * 0.45f, dust.WithAlpha(1f)));
                    break;
            }
            return r;
        }

        static VfxLayer Sparks(int count, float speedMin, float speedMax) => new VfxLayer
        {
            Name = "sparks", Render = LayerRender.Stretched, Flipbook = "Glow", Blend = FlipbookBlend.Additive, Burst = count,
            LifeMin = 0.15f, LifeMax = 0.45f, SpeedMin = speedMin, SpeedMax = speedMax, SizeMin = 0.012f, SizeMax = 0.022f, SizeEnd = 0.4f,
            Gravity = 1f, Shape = LayerShape.Cone, ShapeAngle = 40f, Collide = true, StretchLength = 0.04f,
            ColorStart = new VfxColor(1f, 0.92f, 0.7f), ColorEnd = new VfxColor(1f, 0.45f, 0.1f, 0f),
        };

        static VfxLayer Chunks(string mesh, int count, float scale, VfxColor tint) => new VfxLayer
        {
            Name = "chunks", Render = LayerRender.Mesh, Mesh = mesh, Burst = count, LifeMin = 0.8f, LifeMax = 1.2f,
            SpeedMin = 1.5f, SpeedMax = 3.5f, SizeMin = 0.6f * scale, SizeMax = 1f * scale, Gravity = 1f, Spin = 540f,
            Shape = LayerShape.Cone, ShapeAngle = 35f, Collide = true, ColorStart = tint, ColorEnd = tint, ReceivesLight = true,
        };

        // ---------------------------------------------------------- explosions

        /// <summary>Blast radius in metres per explosion id (grenade = the web game's frag radius).</summary>
        public static float ExplosionRadius(string kind) => kind == "vehicle" ? 12f : kind == "barrel" ? 8f : 6f;

        /// <summary>VfxRegistry pool lifetime of explosion.&lt;kind&gt; (VfxContentTests checks they agree).</summary>
        static float ExplosionSlot(string kind) => kind == "vehicle" ? 12f : kind == "barrel" ? 8f : 6f;

        static VfxRecipe Explosion(string id, string kind)
        {
            float radius = ExplosionRadius(kind), k = radius / 6f;
            var beats = new Dictionary<string, ExplosionBeat>();
            foreach (var b in ExplosionTimeline.Build(radius, 0f, VfxBudget.For(VfxQuality.Ultra))) beats[b.Part] = b;
            var r = new VfxRecipe { Id = id, Shake = 1.4f };
            var lightBeat = beats["light"];
            r.Light = new VfxLight { Color = new VfxColor(1f, 0.7f, 0.4f), Intensity = 18f * k, Range = 14f * k, Duration = lightBeat.Duration, Delay = lightBeat.At };

            var flash = beats["flash"];
            r.Layers.Add(new VfxLayer { Name = "flash", Render = LayerRender.Billboard, Flipbook = "Glow", Blend = FlipbookBlend.Additive, Burst = 1,
                Delay = flash.At, LifeMin = flash.Duration, LifeMax = flash.Duration, SizeMin = 3.5f * k, SizeMax = 3.5f * k, SizeEnd = 1.4f,
                ColorStart = new VfxColor(1f, 0.95f, 0.85f), ColorEnd = new VfxColor(1f, 0.8f, 0.5f, 0f) });

            var fb = beats["fireball"];
            r.Layers.Add(new VfxLayer { Name = "fireball", Render = LayerRender.Billboard, Flipbook = "Explosion", Blend = FlipbookBlend.Alpha,
                Burst = kind == "vehicle" ? 10 : 6, Delay = fb.At, LifeMin = fb.Duration * 1.6f, LifeMax = fb.Duration * 2.2f,
                SpeedMin = 0.5f * k, SpeedMax = 2.5f * k, SizeMin = 2.2f * k, SizeMax = 3.2f * k, SizeEnd = 1.3f, Gravity = -0.08f, Drag = 2f,
                Shape = LayerShape.Hemisphere, ShapeRadius = 0.5f * k, Spin = 30f, ColorStart = VfxColor.White, ColorEnd = VfxColor.White });

            var sw = beats["shockwave"];
            r.Layers.Add(new VfxLayer { Name = "shockwave", Render = LayerRender.GroundMesh, Mesh = "FX_ShockwaveRing", Blend = FlipbookBlend.Additive,
                Burst = 1, Delay = sw.At, LifeMin = sw.Duration, LifeMax = sw.Duration, SizeMin = 0.5f, SizeMax = 0.5f, SizeEnd = radius * 2.2f,
                ColorStart = new VfxColor(1f, 0.85f, 0.6f, 0.6f), ColorEnd = new VfxColor(1f, 0.85f, 0.6f, 0f) });

            var db = beats["debris"];
            r.Layers.Add(new VfxLayer { Name = "debris", Render = LayerRender.Mesh, Mesh = kind == "grenade" ? "FX_DebrisRock" : "FX_DebrisMetal",
                Burst = kind == "vehicle" ? 24 : 14, Delay = db.At, LifeMin = db.Duration * 0.7f, LifeMax = db.Duration, SpeedMin = 5f * k, SpeedMax = 11f * k,
                SizeMin = 0.8f, SizeMax = 2f * k, Gravity = 1f, Spin = 720f, Shape = LayerShape.Hemisphere, ShapeRadius = 0.3f, Collide = true,
                ColorStart = new VfxColor(0.35f, 0.33f, 0.3f), ColorEnd = new VfxColor(0.35f, 0.33f, 0.3f), ReceivesLight = true });
            r.Layers.Add(new VfxLayer { Name = "embers", Render = LayerRender.Stretched, Flipbook = "Glow", Blend = FlipbookBlend.Additive,
                Burst = kind == "vehicle" ? 60 : 36, Delay = db.At, LifeMin = 0.6f, LifeMax = 1.6f, SpeedMin = 4f * k, SpeedMax = 12f * k,
                SizeMin = 0.03f, SizeMax = 0.06f, SizeEnd = 0.3f, Gravity = 0.8f, Drag = 0.4f, Shape = LayerShape.Hemisphere, Collide = true,
                StretchLength = 0.05f, ColorStart = new VfxColor(1f, 0.85f, 0.5f), ColorEnd = new VfxColor(1f, 0.35f, 0.05f, 0f) });

            var sm = beats["smoke"];
            float smokeLife = Math.Min(sm.Duration, ExplosionSlot(kind) - sm.At);   // gone before the pool slot is reused
            var soot = kind == "grenade" ? new VfxColor(0.42f, 0.4f, 0.37f, 0.85f) : Soot.WithAlpha(0.9f);
            r.Layers.Add(new VfxLayer { Name = "smoke", Render = LayerRender.Billboard, Flipbook = "Smoke", Blend = FlipbookBlend.Alpha,
                Burst = kind == "vehicle" ? 12 : 8, Delay = sm.At, LifeMin = smokeLife * 0.6f, LifeMax = smokeLife, SpeedMin = 0.6f * k, SpeedMax = 2f * k,
                SizeMin = 2.5f * k, SizeMax = 4f * k, SizeEnd = 2.2f, Gravity = -0.06f, Drag = 0.8f, Shape = LayerShape.Hemisphere, ShapeRadius = 1f * k,
                Spin = 15f, ColorStart = soot, ColorEnd = soot.WithAlpha(0f), ReceivesLight = true });

            if (kind == "vehicle")
                r.Layers.Add(new VfxLayer { Name = "wreck-fire", Render = LayerRender.Billboard, Flipbook = "Fire", Blend = FlipbookBlend.Additive,
                    Rate = 14f, RateDuration = 6f, Delay = 0.3f, LifeMin = 0.8f, LifeMax = 1.2f, SpeedMin = 0.3f, SpeedMax = 0.8f, SizeMin = 1.2f, SizeMax = 2f,
                    SizeEnd = 0.8f, Gravity = -0.1f, Shape = LayerShape.Circle, ShapeRadius = 1.4f, ColorStart = VfxColor.White, ColorEnd = Fire.WithAlpha(0f) });
            return r;
        }

        // ---------------------------------------------------------- environment

        static VfxRecipe Smoke(string id, string kind)
        {
            var r = new VfxRecipe { Id = id, Looping = true };
            if (kind == "grenade")   // screening smoke: thick white wall that lasts ~25 s
                r.Layers.Add(new VfxLayer { Name = "screen", Render = LayerRender.Billboard, Flipbook = "Smoke", Rate = 10f, RateDuration = 22f,
                    LifeMin = 5f, LifeMax = 7f, SpeedMin = 0.4f, SpeedMax = 1.2f, SizeMin = 2.5f, SizeMax = 3.5f, SizeEnd = 2.2f, Gravity = -0.01f, Drag = 0.4f,
                    Shape = LayerShape.Hemisphere, ShapeRadius = 0.6f, Spin = 10f, ColorStart = new VfxColor(0.92f, 0.92f, 0.9f, 0.9f),
                    ColorEnd = new VfxColor(0.92f, 0.92f, 0.9f, 0f), ReceivesLight = true });
            else                     // distant smoke column over a burning wreck: dark, rising, drifting
                r.Layers.Add(new VfxLayer { Name = "column", Render = LayerRender.Billboard, Flipbook = "Smoke", Rate = 4f, RateDuration = 50f,
                    LifeMin = 8f, LifeMax = 10f, SpeedMin = 1.5f, SpeedMax = 2.5f, SizeMin = 3f, SizeMax = 4f, SizeEnd = 4f, Gravity = -0.02f,
                    Shape = LayerShape.Cone, ShapeAngle = 8f, ShapeRadius = 1f, Spin = 8f, ColorStart = Soot.WithAlpha(0.8f), ColorEnd = Soot.WithAlpha(0f),
                    ReceivesLight = true });
            return r;
        }

        static VfxRecipe FireSmall(string id)
        {
            var r = new VfxRecipe { Id = id, Looping = true, Light = new VfxLight { Color = Fire, Intensity = 3f, Range = 6f, Duration = 13f, Flicker = true } };
            r.Layers.Add(new VfxLayer { Name = "flames", Render = LayerRender.Billboard, Flipbook = "Fire", Blend = FlipbookBlend.Additive, Rate = 12f, RateDuration = 12f,
                LifeMin = 0.7f, LifeMax = 1f, SpeedMin = 0.2f, SpeedMax = 0.5f, SizeMin = 0.6f, SizeMax = 0.9f, SizeEnd = 0.7f, Gravity = -0.05f,
                Shape = LayerShape.Circle, ShapeRadius = 0.3f, ColorStart = VfxColor.White, ColorEnd = Fire.WithAlpha(0f) });
            r.Layers.Add(new VfxLayer { Name = "embers", Render = LayerRender.Billboard, Flipbook = "Glow", Blend = FlipbookBlend.Additive, Rate = 6f, RateDuration = 12f,
                LifeMin = 1f, LifeMax = 2f, SpeedMin = 0.8f, SpeedMax = 1.6f, SizeMin = 0.02f, SizeMax = 0.04f, Gravity = -0.1f, Drag = 0.3f,
                Shape = LayerShape.Circle, ShapeRadius = 0.3f, ColorStart = Spark, ColorEnd = Fire.WithAlpha(0f) });
            r.Layers.Add(new VfxLayer { Name = "smoke", Render = LayerRender.Billboard, Flipbook = "Smoke", Rate = 2f, RateDuration = 12f, Delay = 0.5f,
                LifeMin = 2f, LifeMax = 3f, SpeedMin = 0.8f, SpeedMax = 1.2f, SizeMin = 0.6f, SizeMax = 0.9f, SizeEnd = 3f, Gravity = -0.03f,
                Shape = LayerShape.Circle, ShapeRadius = 0.2f, ColorStart = Soot.WithAlpha(0.5f), ColorEnd = Soot.WithAlpha(0f), ReceivesLight = true });
            return r;
        }

        static VfxRecipe Glass(string id)
        {
            var r = new VfxRecipe { Id = id };
            r.Layers.Add(Chunks("FX_DebrisMetal", 18, 0.9f, new VfxColor(0.75f, 0.88f, 0.92f, 0.6f)));
            r.Layers.Add(new VfxLayer { Name = "glint", Render = LayerRender.Billboard, Flipbook = "Glow", Blend = FlipbookBlend.Additive, Burst = 12,
                LifeMin = 0.3f, LifeMax = 0.8f, SpeedMin = 1.5f, SpeedMax = 4f, SizeMin = 0.03f, SizeMax = 0.06f, Gravity = 1f,
                Shape = LayerShape.Sphere, ShapeRadius = 0.4f, ColorStart = new VfxColor(0.9f, 0.97f, 1f), ColorEnd = new VfxColor(0.9f, 0.97f, 1f, 0f) });
            return r;
        }

        static VfxRecipe DustLand(string id)
        {
            var r = new VfxRecipe { Id = id };
            var dust = new VfxColor(0.72f, 0.66f, 0.55f, 0.55f);
            r.Layers.Add(new VfxLayer { Name = "ring", Render = LayerRender.Billboard, Flipbook = "Smoke", Burst = 6, LifeMin = 0.5f, LifeMax = 0.8f,
                SpeedMin = 1f, SpeedMax = 1.8f, SizeMin = 0.25f, SizeMax = 0.4f, SizeEnd = 2f, Drag = 2.5f, Shape = LayerShape.Circle, ShapeRadius = 0.25f,
                ColorStart = dust, ColorEnd = dust.WithAlpha(0f), ReceivesLight = true });
            return r;
        }
    }
}
