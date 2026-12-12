using System;

namespace SpecialSoldier.Core.Vfx
{
    /// <summary>How a bullet impact looks and sounds per surface for the slice's built-in particle bursts (before VFX Graph
    /// prefabs exist): dust colour, how many dust/spark particles, and which recorded/synth impact sound to use.
    /// Particle counts follow the surface's <see cref="SurfaceDefinition.DebrisScale"/> and the quality budget, so Low quality
    /// emits fewer. Engine-free; Runtime/SliceFx.cs uses it (EditMode tests: ImpactLookTests).</summary>
    public static class ImpactLook
    {
        public const int BaseDust = 10, BaseSparks = 6;

        /// <summary>Dust / splash colour (linear 0..1 RGBA).</summary>
        public static (float r, float g, float b, float a) DustColor(Surface s)
        {
            switch (s)
            {
                case Surface.Sand: return (0.78f, 0.68f, 0.48f, 0.85f);
                case Surface.Dirt: return (0.42f, 0.33f, 0.22f, 0.9f);
                case Surface.Wood: return (0.55f, 0.40f, 0.24f, 0.9f);
                case Surface.Metal: return (0.45f, 0.45f, 0.47f, 0.6f);
                case Surface.Glass: return (0.80f, 0.88f, 0.92f, 0.7f);
                case Surface.Water: return (0.85f, 0.92f, 1.00f, 0.75f);
                case Surface.Flesh: return (0.45f, 0.05f, 0.05f, 0.9f);
                default: return (0.62f, 0.60f, 0.57f, 0.85f);   // concrete
            }
        }

        /// <summary>Particles to emit: dust (or splash / chips) and sparks. Never negative; at least 1 dust particle unless
        /// the surface has no debris and no sparks (flesh uses sparks = the hit marker burst).</summary>
        public static (int dust, int sparks) Burst(Surface s, VfxBudget budget)
        {
            float scale = budget != null ? Math.Max(0f, budget.ParticleScale) : 1f;
            var def = Surfaces.Get(s);
            float debris = s == Surface.Water ? 1.4f : def.DebrisScale;   // water: a splash instead of debris
            int dust = (int)Math.Round(BaseDust * debris * scale);
            int sparks = def.Sparks ? (int)Math.Round(BaseSparks * 1.5f * scale) : s == Surface.Flesh ? (int)Math.Round(BaseSparks * scale) : 0;
            if (debris > 0f && dust < 1) dust = 1;
            if ((def.Sparks || s == Surface.Flesh) && sparks < 1) sparks = 1;
            return (dust, sparks);
        }

        /// <summary>Impact sound recipe in Core.SfxSynth ("impact:sand" …). Surfaces without their own recipe borrow the closest
        /// one: dirt → sand, glass → concrete, water → sand (soft splash), so every hit still makes a sound.</summary>
        public static string Sound(Surface s)
        {
            switch (s)
            {
                case Surface.Sand: case Surface.Dirt: case Surface.Water: return "impact:sand";
                case Surface.Wood: return "impact:wood";
                case Surface.Metal: return "impact:metal";
                case Surface.Flesh: return "impact:flesh";
                default: return "impact:concrete";
            }
        }
    }
}
