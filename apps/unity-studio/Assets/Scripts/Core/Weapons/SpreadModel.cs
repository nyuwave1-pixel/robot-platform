using System;

namespace SpecialSoldier.Core.Weapons
{
    /// <summary>
    /// Bullet cone for one weapon. Bloom uses the web game's rule (per-shot gain from the base cone, decay 3 + 2·bloom deg/s,
    /// cap <see cref="SpreadProfile.BloomMax"/>); movement, jumping and crouching add on top.
    /// Pellet directions come from <see cref="ShotSeed"/>, a deterministic hash of (match seed, shooter, shot number), so a
    /// server can re-derive the exact pellets a client fired instead of trusting the client's directions.
    /// </summary>
    public sealed class SpreadModel
    {
        public SpreadProfile Profile;
        public float Bloom { get; private set; }

        public SpreadModel(SpreadProfile profile) { Profile = profile ?? throw new ArgumentNullException(nameof(profile)); }

        public float BaseCone(bool aiming) => aiming ? Profile.Ads : Profile.Hip;

        /// <summary>Cone half-angle in degrees for the next shot.</summary>
        public float Cone(ShooterStance s)
        {
            var p = Profile;
            float c = BaseCone(s.Aiming) + Bloom;
            c += p.MoveAdd * Clamp01(s.Speed01) * (s.Aiming ? 0.25f : 1f);
            if (s.Airborne) c += p.AirAdd;
            if (s.Crouching) c += p.CrouchAdd;
            return Math.Max(0.01f, c);
        }

        /// <summary>Can this stance fire at all (sprinting blocks it unless the profile allows it).</summary>
        public bool CanFire(ShooterStance s) => !(s.Sprinting && Profile.SprintBlocked >= 1f);

        public void Shot(bool aiming) => Bloom = Math.Min(Profile.BloomMax, Bloom + (BaseCone(aiming) * 0.3f + 0.25f) * 0.16f * 3f);

        public void Tick(float dt) => Bloom = Math.Max(0f, Bloom - (3f + 2f * Bloom) * dt);

        public void Reset() => Bloom = 0f;

        static float Clamp01(float v) => v < 0 ? 0 : v > 1 ? 1 : v;

        /// <summary>Offset of one pellet inside a cone of <paramref name="coneDeg"/>, as (right, up) multiples of the forward vector:
        /// direction = normalize(forward + right·x + up·y). Uniform over the disc, deterministic for a seed.</summary>
        public static (float x, float y) PelletOffset(uint seed, int pellet, float coneDeg)
        {
            uint s = Mix(seed ^ (uint)(pellet * 0x9E3779B1));
            float a = Next(ref s) * 6.2831853f, r = (float)Math.Sqrt(Next(ref s)) * (float)Math.Tan(coneDeg * Math.PI / 180.0);
            return ((float)Math.Cos(a) * r, (float)Math.Sin(a) * r);
        }

        /// <summary>Seed for one shot: same inputs give the same pellets on every machine.</summary>
        public static uint ShotSeed(uint matchSeed, uint shooter, uint shotNumber) => Mix(matchSeed ^ Mix(shooter * 0x85EBCA6Bu ^ Mix(shotNumber + 0x27D4EB2Fu)));

        static uint Mix(uint x) { x ^= x >> 16; x *= 0x7FEB352Du; x ^= x >> 15; x *= 0x846CA68Bu; x ^= x >> 16; return x == 0 ? 1u : x; }

        // xorshift32 → [0, 1): identical on every platform (System.Random is not guaranteed to be).
        static float Next(ref uint s) { s ^= s << 13; s ^= s >> 17; s ^= s << 5; return (s >> 8) * (1f / 16777216f); }
    }
}
