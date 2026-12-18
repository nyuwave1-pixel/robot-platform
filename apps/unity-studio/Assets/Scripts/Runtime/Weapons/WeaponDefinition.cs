using System;
using System.Collections.Generic;
using SpecialSoldier.Core;
using SpecialSoldier.Core.Weapons;
using UnityEngine;

namespace SpecialSoldier
{
    /// <summary>
    /// One gun as an asset (Create ▸ Special Soldier ▸ Weapon Definition). The numbers mirror
    /// <see cref="WeaponDefinitionData"/> (engine-free, unit-tested in CoreTests~); this asset adds the Unity references:
    /// first-person model, third-person model, animator overrides, audio and VFX ids. New guns are new assets, not new code.
    /// "Reset From Weapon Table" (context menu) fills the numbers from the web game's balance table for <see cref="id"/>.
    /// </summary>
    [CreateAssetMenu(menuName = "Special Soldier/Weapon Definition", fileName = "Weapon_")]
    public sealed class WeaponDefinition : ScriptableObject
    {
        [Header("Identity")]
        public string id = "m4";
        public string displayName = "M4A1 CARBINE";
        public WeaponCategory category = WeaponCategory.AssaultRifle;
        public string slot = "primary";
        public int unlock;

        [Header("Presentation (client only, never sent over the network)")]
        public GameObject firstPersonModel;
        public GameObject thirdPersonModel;
        public AnimatorOverrideController firstPersonAnimator;
        public AnimatorOverrideController thirdPersonAnimator;
        public AudioClip fireClose, fireFar, reloadClip, emptyReloadClip, dryFireClip;
        public string muzzleVfx = "muzzle.rifle", tracerVfx = "tracer.rifle", shellVfx = "shell.rifle", fireSound = "rifle";
        public string animationSet = "rifle";
        public bool hasEmptyReload = true, hasInspect = true, hasMelee = true;

        [Header("Handling")]
        public FireMode[] fireModes = { FireMode.Auto, FireMode.Semi };
        [Min(1)] public float rpm = 800f;
        [Min(1)] public int burstCount = 3;
        [Min(1)] public int magazine = 30;
        [Min(0)] public int reserve = 210;
        [Min(0.05f)] public float reload = 2.3f, emptyReload = 2.8f;
        public bool shellReload;
        [Min(0)] public float swapIn = 0.45f, swapOut = 0.3f, sprintToFire = 0.18f, weight = 3.4f, loudness = 110f;

        [Header("Aim down sights")]
        [Min(0.05f)] public float adsTime = 0.24f;
        [Min(1)] public float adsZoom = 1.35f;
        public bool scope;
        [Range(0.2f, 1f)] public float adsMoveMul = 0.7f;

        [Header("Recoil — camera (changes aim)")]
        public float recoilVertical = 0.95f, recoilHorizontal = 0.35f;
        [Tooltip("Horizontal drift per shot of a spray, × recoilHorizontal; the last value repeats")]
        public float[] recoilPattern = { 0f, 0.2f, 0.5f, 0.3f, -0.2f, -0.5f };
        public float firstShotMul = 0.8f, adsRecoilMul = 0.55f, crouchRecoilMul = 0.85f, airRecoilMul = 1.6f, recovery = 0.7f, sprayReset = 0.35f;

        [Header("Recoil — gun model (visual only)")]
        public float kickBack = 0.04f, kickPitch = 2.5f, kickRoll = 1.2f, kickReturn = 18f;

        [Header("Spread (degrees)")]
        public float hipSpread = 2.2f, adsSpread = 0.12f, bloomMax = 3.5f, moveSpread = 1.2f, airSpread = 3f, crouchSpread = -0.2f;

        [Header("Damage")]
        public float damage = 30f;
        [Min(1)] public int pellets = 1;
        public float headMul = WeaponTable.HeadMult, torsoMul = WeaponTable.TorsoMult, limbMul = WeaponTable.LimbMult;
        public float rangeStart = 45f, rangeEnd = 130f;
        [Range(0, 1)] public float minDamageMul = 0.6f;
        public float explosiveRadius, muzzleVelocity = 880f;

        [Header("Attachments")]
        public AttachmentSlot[] attachmentSlots = { AttachmentSlot.Optic, AttachmentSlot.Muzzle, AttachmentSlot.Underbarrel };
        [Tooltip("Ids from WeaponDefinitions.Attachments (reddot, acog, comp, suppressor, longbarrel, vgrip, extmag, lightstock)")]
        public string[] attachments = Array.Empty<string>();

        /// <summary>The engine-free data the rules run on (attachments not yet applied; call Resolved() / ToStats()).</summary>
        public WeaponDefinitionData ToData()
        {
            var d = new WeaponDefinitionData
            {
                Id = id, Name = displayName, Category = category, Slot = slot, Unlock = unlock,
                Handling = new HandlingProfile { Rpm = rpm, Modes = (FireMode[])fireModes.Clone(), BurstCount = burstCount, Mag = magazine, Reserve = reserve, Reload = reload, EmptyReload = emptyReload, ShellReload = shellReload, SwapIn = swapIn, SwapOut = swapOut, SprintToFire = sprintToFire, Weight = weight, Loud = loudness },
                Ads = new AdsProfile { Time = adsTime, Zoom = adsZoom, Scope = scope, MoveMul = adsMoveMul },
                Recoil = new RecoilProfile { Vertical = recoilVertical, Horizontal = recoilHorizontal, Pattern = recoilPattern != null && recoilPattern.Length > 0 ? (float[])recoilPattern.Clone() : new[] { 0f }, FirstShot = firstShotMul, AdsMul = adsRecoilMul, CrouchMul = crouchRecoilMul, AirMul = airRecoilMul, Recovery = recovery, SprayReset = sprayReset, KickBack = kickBack, KickPitch = kickPitch, KickRoll = kickRoll, KickReturn = kickReturn },
                Spread = new SpreadProfile { Hip = hipSpread, Ads = adsSpread, BloomMax = bloomMax, MoveAdd = moveSpread, AirAdd = airSpread, CrouchAdd = crouchSpread },
                Damage = new DamageProfile { Base = damage, Pellets = pellets, Head = headMul, Torso = torsoMul, Limb = limbMul, RangeStart = rangeStart, RangeEnd = rangeEnd, MinMul = minDamageMul, Explosive = explosiveRadius, Velocity = muzzleVelocity },
                Animation = new AnimationProfile { Set = animationSet, HasEmptyReload = hasEmptyReload, HasInspect = hasInspect, HasMelee = hasMelee },
                MuzzleVfx = muzzleVfx, TracerVfx = tracerVfx, ShellVfx = shellVfx, FireSound = fireSound,
                AttachmentSlots = (AttachmentSlot[])attachmentSlots.Clone(),
            };
            foreach (var a in attachments) { var def = Array.Find(WeaponDefinitions.Attachments, x => x.Id == a); if (def != null) d.Attachments.Add(def); }
            return d;
        }

        /// <summary>Copies every number from engine-free data (model / audio / animator references are kept).</summary>
        public void FromData(WeaponDefinitionData d)
        {
            id = d.Id; displayName = d.Name; category = d.Category; slot = d.Slot; unlock = d.Unlock;
            var h = d.Handling; fireModes = (FireMode[])h.Modes.Clone(); rpm = h.Rpm; burstCount = h.BurstCount; magazine = h.Mag; reserve = h.Reserve; reload = h.Reload; emptyReload = h.EmptyReload; shellReload = h.ShellReload; swapIn = h.SwapIn; swapOut = h.SwapOut; sprintToFire = h.SprintToFire; weight = h.Weight; loudness = h.Loud;
            adsTime = d.Ads.Time; adsZoom = d.Ads.Zoom; scope = d.Ads.Scope; adsMoveMul = d.Ads.MoveMul;
            var r = d.Recoil; recoilVertical = r.Vertical; recoilHorizontal = r.Horizontal; recoilPattern = (float[])r.Pattern.Clone(); firstShotMul = r.FirstShot; adsRecoilMul = r.AdsMul; crouchRecoilMul = r.CrouchMul; airRecoilMul = r.AirMul; recovery = r.Recovery; sprayReset = r.SprayReset; kickBack = r.KickBack; kickPitch = r.KickPitch; kickRoll = r.KickRoll; kickReturn = r.KickReturn;
            var s = d.Spread; hipSpread = s.Hip; adsSpread = s.Ads; bloomMax = s.BloomMax; moveSpread = s.MoveAdd; airSpread = s.AirAdd; crouchSpread = s.CrouchAdd;
            var g = d.Damage; damage = g.Base; pellets = g.Pellets; headMul = g.Head; torsoMul = g.Torso; limbMul = g.Limb; rangeStart = g.RangeStart; rangeEnd = g.RangeEnd; minDamageMul = g.MinMul; explosiveRadius = g.Explosive; muzzleVelocity = g.Velocity;
            animationSet = d.Animation.Set; hasEmptyReload = d.Animation.HasEmptyReload; hasInspect = d.Animation.HasInspect; hasMelee = d.Animation.HasMelee;
            muzzleVfx = d.MuzzleVfx; tracerVfx = d.TracerVfx; shellVfx = d.ShellVfx; fireSound = d.FireSound;
            attachmentSlots = (AttachmentSlot[])d.AttachmentSlots.Clone();
            var ids = new List<string>(); foreach (var a in d.Attachments) ids.Add(a.Id); attachments = ids.ToArray();
        }

        [ContextMenu("Reset From Weapon Table")]
        void ResetFromTable() { if (WeaponTable.All.ContainsKey(id)) FromData(WeaponDefinitions.Get(id)); }

        void OnValidate()
        {
            foreach (var e in ToData().Validate()) Debug.LogWarning($"[WeaponDefinition] {name}: {e}", this);
        }
    }
}
