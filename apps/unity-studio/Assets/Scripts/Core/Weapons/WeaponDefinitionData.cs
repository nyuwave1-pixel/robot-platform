using System;
using System.Collections.Generic;

namespace SpecialSoldier.Core.Weapons
{
    /// <summary>Weapon families. Each family has default recoil / spread / handling (see <see cref="WeaponDefinitions"/>),
    /// so a new gun only states what makes it different.</summary>
    public enum WeaponCategory { AssaultRifle, SubmachineGun, SniperRifle, Shotgun, LightMachineGun, Pistol, DesignatedMarksmanRifle, Launcher }

    /// <summary>
    /// Recoil for one weapon. Camera recoil (where the bullets go next) and visual kick (how the gun model moves) are kept
    /// apart: <see cref="RecoilModel"/> turns a shot into both, and only the camera part changes aim.
    /// Angles in degrees, distances in metres.
    /// </summary>
    public sealed class RecoilProfile
    {
        public float Vertical = 1f;            // camera pitch per shot
        public float Horizontal = 0.35f;       // ± random camera yaw per shot
        /// <summary>Learnable horizontal drift per shot of a spray (multiplied by <see cref="Horizontal"/>); the last value repeats.</summary>
        public float[] Pattern = { 0f };
        public float FirstShot = 1f;           // first shot of a spray (single taps can be softer or harder)
        public float AdsMul = 0.55f;           // aiming down sights
        public float CrouchMul = 0.85f;
        public float AirMul = 1.6f;            // jumping / falling
        public float Recovery = 0.7f;          // share of camera pitch the motor pulls back after the spray (PlayerMotor recoil debt)
        public float SprayReset = 0.35f;       // seconds without a shot before the pattern starts again
        public float KickBack = 0.04f;         // gun model: metres back toward the eye per shot
        public float KickPitch = 2.5f;         // gun model: muzzle climb per shot
        public float KickRoll = 1.2f;          // gun model: ± roll per shot
        public float KickReturn = 18f;         // gun model: spring rate back to rest (1/s)

        public RecoilProfile Clone() { var c = (RecoilProfile)MemberwiseClone(); c.Pattern = (float[])Pattern.Clone(); return c; }
    }

    /// <summary>Bullet cone. Same bloom rule as the web game (gain per shot, decay 3 + 2·bloom deg/s, cap 3.5°), which its
    /// hit-chance balance model assumes; movement / air / stance add on top.</summary>
    public sealed class SpreadProfile
    {
        public float Hip = 2.2f, Ads = 0.12f;  // degrees
        public float BloomMax = 3.5f;
        public float MoveAdd = 1.2f;           // at full run speed, hip fire (ADS gets a quarter)
        public float AirAdd = 3f;
        public float CrouchAdd = -0.2f;        // web game: crouching tightens the cone by 0.2°
        public float SprintBlocked = 1f;       // 1: cannot fire while sprinting (current behaviour)
        public SpreadProfile Clone() => (SpreadProfile)MemberwiseClone();
    }

    public sealed class DamageProfile
    {
        public float Base = 30f;
        public int Pellets = 1;
        public float Head = WeaponTable.HeadMult, Torso = WeaponTable.TorsoMult, Limb = WeaponTable.LimbMult;
        public float RangeStart = 45f, RangeEnd = 130f, MinMul = 0.6f; // linear falloff, metres
        public float Explosive;                // blast radius in metres (0: bullet)
        public float Velocity = 880f;          // m/s, for tracers and future projectile travel
        public DamageProfile Clone() => (DamageProfile)MemberwiseClone();

        public float Multiplier(BodyPart part) => part == BodyPart.Head ? Head : part == BodyPart.Limb ? Limb : Torso;

        /// <summary>One projectile at a distance (same rule as <see cref="Ballistics.DamageAt"/>).</summary>
        public float At(float dist)
        {
            if (Explosive > 0 || dist <= RangeStart) return Base;
            if (dist >= RangeEnd) return Base * MinMul;
            return Base * (1f - (1f - MinMul) * ((dist - RangeStart) / (RangeEnd - RangeStart)));
        }
    }

    public sealed class AdsProfile
    {
        public float Time = 0.24f;             // seconds to full aim
        public float Zoom = 1.35f;             // FOV divisor
        public bool Scope;                     // full-screen scope overlay instead of iron sights
        public float MoveMul = 0.7f;           // walk speed while aiming
        public float SwayMul = 0.35f;          // idle sway while aiming
        public AdsProfile Clone() => (AdsProfile)MemberwiseClone();
    }

    public sealed class HandlingProfile
    {
        public float Rpm = 800f;
        public FireMode[] Modes = { FireMode.Auto, FireMode.Semi };
        public int BurstCount = WeaponState.BurstCount;
        public int Mag = 30, Reserve = 210;
        public float Reload = 2.3f;            // tactical reload (rounds left)
        public float EmptyReload = 2.8f;       // empty: also chambers a round
        public bool ShellReload;               // one round per Reload (pump shotguns)
        public float SwapIn = 0.45f, SwapOut = 0.3f;
        public float SprintToFire = 0.18f;     // seconds from sprint to first shot
        public float Weight = 3.4f;            // kg, slows the carrier
        public float Loud = 110f;              // metres enemies hear it
        public HandlingProfile Clone() { var c = (HandlingProfile)MemberwiseClone(); c.Modes = (FireMode[])Modes.Clone(); return c; }
    }

    /// <summary>Names the clips / layers a weapon uses; per-weapon overrides of a category's set.</summary>
    public sealed class AnimationProfile
    {
        public string Set = "rifle";           // animator override set (rifle, smg, pistol, shotgun, sniper, lmg, launcher)
        public float FireRateScale = 1f;       // fire clip speed relative to its authored rpm
        public bool HasEmptyReload = true, HasInspect = true, HasMelee = true;
        public AnimationProfile Clone() => (AnimationProfile)MemberwiseClone();
    }

    public enum AttachmentSlot { Optic, Muzzle, Barrel, Underbarrel, Magazine, Stock }

    /// <summary>An attachment changes numbers by multipliers / deltas only, so any weapon that accepts its slot can use it.</summary>
    public sealed class AttachmentDefinition
    {
        public string Id = "", Name = "";
        public AttachmentSlot Slot;
        public float RecoilMul = 1f, HipSpreadMul = 1f, AdsSpreadMul = 1f, AdsTimeMul = 1f, RangeMul = 1f, LoudMul = 1f, ReloadMul = 1f;
        public float ZoomOverride;             // optics: > 0 replaces the ADS zoom
        public int MagDelta;
        public string[] Categories = Array.Empty<string>(); // empty: any category; otherwise WeaponCategory names
        public bool Fits(WeaponCategory c) => Categories.Length == 0 || Array.IndexOf(Categories, c.ToString()) >= 0;
    }

    /// <summary>
    /// Everything that defines a gun, without engine types. The Unity <c>WeaponDefinition</c> ScriptableObject holds one of
    /// these plus model / animator / audio / VFX references, so designers tune guns in the Inspector and the rules stay
    /// testable here. <see cref="ToStats"/> feeds the existing <see cref="WeaponState"/> and <see cref="Ballistics"/>.
    /// </summary>
    public sealed class WeaponDefinitionData
    {
        public string Id = "", Name = "";
        public WeaponCategory Category;
        public string Slot = "primary";        // primary | sidearm
        public int Unlock;                     // campaign missions cleared before it can be picked
        public HandlingProfile Handling = new HandlingProfile();
        public AdsProfile Ads = new AdsProfile();
        public RecoilProfile Recoil = new RecoilProfile();
        public SpreadProfile Spread = new SpreadProfile();
        public DamageProfile Damage = new DamageProfile();
        public AnimationProfile Animation = new AnimationProfile();
        public string MuzzleVfx = "muzzle.rifle", TracerVfx = "tracer.rifle", ShellVfx = "shell.rifle", FireSound = "rifle";
        public AttachmentSlot[] AttachmentSlots = Array.Empty<AttachmentSlot>();
        public List<AttachmentDefinition> Attachments = new List<AttachmentDefinition>();

        public float ShotInterval => 60f / Handling.Rpm;

        public WeaponDefinitionData Clone()
        {
            var c = (WeaponDefinitionData)MemberwiseClone();
            c.Handling = Handling.Clone(); c.Ads = Ads.Clone(); c.Recoil = Recoil.Clone(); c.Spread = Spread.Clone();
            c.Damage = Damage.Clone(); c.Animation = Animation.Clone();
            c.AttachmentSlots = (AttachmentSlot[])AttachmentSlots.Clone(); c.Attachments = new List<AttachmentDefinition>(Attachments);
            return c;
        }

        /// <summary>Checks the numbers a designer can break in the Inspector. Empty list: valid.</summary>
        public List<string> Validate()
        {
            var e = new List<string>();
            if (string.IsNullOrEmpty(Id)) e.Add("id is empty");
            if (Handling.Rpm <= 0) e.Add("rpm must be > 0");
            if (Handling.Mag <= 0) e.Add("magazine must be > 0");
            if (Handling.Reserve < 0) e.Add("reserve must be >= 0");
            if (Handling.Reload <= 0 || Handling.EmptyReload < Handling.Reload) e.Add("reload must be > 0 and empty reload >= reload");
            if (Handling.Modes == null || Handling.Modes.Length == 0) e.Add("needs at least one fire mode");
            if (Damage.Base <= 0 || Damage.Pellets <= 0) e.Add("damage and pellets must be > 0");
            if (Damage.Explosive <= 0 && Damage.RangeEnd <= Damage.RangeStart) e.Add("range end must be beyond range start");
            if (Damage.MinMul < 0 || Damage.MinMul > 1) e.Add("min damage multiplier must be 0..1");
            if (Ads.Time <= 0 || Ads.Zoom < 1) e.Add("ADS time must be > 0 and zoom >= 1");
            if (Spread.Hip < Spread.Ads) e.Add("hip spread must not be tighter than ADS spread");
            if (Recoil.Pattern == null || Recoil.Pattern.Length == 0) e.Add("recoil pattern needs at least one entry");
            foreach (var a in Attachments)
            {
                if (Array.IndexOf(AttachmentSlots, a.Slot) < 0) e.Add($"attachment {a.Id}: weapon has no {a.Slot} slot");
                else if (!a.Fits(Category)) e.Add($"attachment {a.Id}: does not fit {Category}");
            }
            for (int i = 0; i < Attachments.Count; i++)
                for (int j = i + 1; j < Attachments.Count; j++)
                    if (Attachments[i].Slot == Attachments[j].Slot) e.Add($"two attachments in the {Attachments[i].Slot} slot");
            return e;
        }

        /// <summary>A copy with the attachments' modifiers applied (the attachments list is kept for display).</summary>
        public WeaponDefinitionData Resolved()
        {
            var r = Clone();
            foreach (var a in Attachments)
            {
                r.Recoil.Vertical *= a.RecoilMul; r.Recoil.Horizontal *= a.RecoilMul;
                r.Spread.Hip *= a.HipSpreadMul; r.Spread.Ads *= a.AdsSpreadMul;
                r.Ads.Time *= a.AdsTimeMul; if (a.ZoomOverride > 0) r.Ads.Zoom = a.ZoomOverride;
                r.Damage.RangeStart *= a.RangeMul; r.Damage.RangeEnd *= a.RangeMul;
                r.Handling.Loud *= a.LoudMul; r.Handling.Reload *= a.ReloadMul; r.Handling.EmptyReload *= a.ReloadMul;
                r.Handling.Mag = Math.Max(1, r.Handling.Mag + a.MagDelta);
            }
            return r;
        }

        static string ClassName(WeaponCategory c)
        {
            switch (c)
            {
                case WeaponCategory.AssaultRifle: return "ASSAULT RIFLE";
                case WeaponCategory.SubmachineGun: return "SMG";
                case WeaponCategory.SniperRifle: case WeaponCategory.DesignatedMarksmanRifle: return "SNIPER RIFLE";
                case WeaponCategory.Shotgun: return "SHOTGUN";
                case WeaponCategory.LightMachineGun: return "LMG";
                case WeaponCategory.Pistol: return "SIDEARM";
                default: return "SPECIAL";
            }
        }

        /// <summary>The stat block the existing ammo / cadence / damage code reads (attachments applied).</summary>
        public WeaponStats ToStats()
        {
            var r = Resolved();
            return new WeaponStats(r.Id, r.Name, ClassName(r.Category), r.Slot, r.Damage.Base, r.Handling.Rpm, r.Handling.Mag, r.Handling.Reserve,
                r.Handling.Reload, r.Ads.Time, r.Ads.Zoom, r.Recoil.Vertical, r.Recoil.Horizontal, r.Spread.Hip, r.Spread.Ads,
                r.Damage.RangeStart, r.Damage.RangeEnd, r.Damage.MinMul, r.Damage.Velocity, r.Handling.Weight, r.Damage.Pellets,
                r.Handling.Loud, r.Unlock, (FireMode[])r.Handling.Modes.Clone(), r.Handling.ShellReload, r.Ads.Scope, r.Damage.Explosive);
        }
    }
}
