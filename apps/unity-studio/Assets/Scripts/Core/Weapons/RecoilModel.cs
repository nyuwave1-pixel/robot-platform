using System;

namespace SpecialSoldier.Core.Weapons
{
    /// <summary>What one shot does: camera recoil changes where the next bullets go; visual kick only moves the gun model.</summary>
    public struct RecoilImpulse
    {
        public float CameraPitch, CameraYaw;   // degrees (pitch up is positive)
        public float KickBack, KickPitch, KickRoll;
    }

    /// <summary>Stance at the moment of a shot; also drives <see cref="SpreadModel"/>.</summary>
    public struct ShooterStance
    {
        public bool Aiming, Crouching, Airborne, Sprinting;
        public float Speed01;                  // horizontal speed / run speed, 0..1
    }

    /// <summary>
    /// Per-weapon recoil state. Camera recoil follows the profile's learnable horizontal pattern plus a small random part,
    /// scaled by stance; the spray restarts after <see cref="RecoilProfile.SprayReset"/> seconds without a shot.
    /// The gun model's kick is a damped spring (<see cref="Tick"/>) that never touches aim.
    /// Camera recovery stays in PlayerMotor (it pulls back <see cref="RecoilProfile.Recovery"/> of the climb).
    /// </summary>
    public sealed class RecoilModel
    {
        public RecoilProfile Profile;
        public int SprayIndex { get; private set; }
        public float KickBack { get; private set; }
        public float KickPitch { get; private set; }
        public float KickRoll { get; private set; }

        float _sinceShot = 999f;

        public RecoilModel(RecoilProfile profile) { Profile = profile ?? throw new ArgumentNullException(nameof(profile)); }

        public static float StanceMul(RecoilProfile p, ShooterStance s) =>
            (s.Aiming ? p.AdsMul : 1f) * (s.Crouching ? p.CrouchMul : 1f) * (s.Airborne ? p.AirMul : 1f);

        /// <summary>Recoil of the next shot. <paramref name="random01"/> is a value in [0, 1) from the caller's RNG.</summary>
        public RecoilImpulse Shot(ShooterStance stance, float random01)
        {
            var p = Profile;
            if (_sinceShot > p.SprayReset) SprayIndex = 0;
            float k = StanceMul(p, stance) * (SprayIndex == 0 ? p.FirstShot : 1f);
            float pattern = p.Pattern[Math.Min(SprayIndex, p.Pattern.Length - 1)];
            float jitter = (random01 * 2f - 1f) * 0.5f;              // ± half of Horizontal on top of the pattern
            var r = new RecoilImpulse
            {
                CameraPitch = p.Vertical * k,
                CameraYaw = (pattern + jitter) * p.Horizontal * k,
                KickBack = p.KickBack * (stance.Aiming ? 0.6f : 1f),
                KickPitch = p.KickPitch * (stance.Aiming ? 0.5f : 1f),
                KickRoll = (random01 * 2f - 1f) * p.KickRoll,
            };
            KickBack = Math.Min(KickBack + r.KickBack, p.KickBack * 3f);
            KickPitch = Math.Min(KickPitch + r.KickPitch, p.KickPitch * 3f);
            KickRoll = Math.Max(-p.KickRoll * 2f, Math.Min(p.KickRoll * 2f, KickRoll + r.KickRoll));
            SprayIndex++; _sinceShot = 0f;
            return r;
        }

        /// <summary>Lets the gun model settle back toward rest (exponential, frame-rate independent).</summary>
        public void Tick(float dt)
        {
            _sinceShot += dt;
            float f = (float)Math.Exp(-Profile.KickReturn * dt);
            KickBack *= f; KickPitch *= f; KickRoll *= f;
        }

        public void Reset() { SprayIndex = 0; _sinceShot = 999f; KickBack = KickPitch = KickRoll = 0f; }
    }
}
