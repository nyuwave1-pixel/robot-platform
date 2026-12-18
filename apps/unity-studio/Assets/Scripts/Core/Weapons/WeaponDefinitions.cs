using System;
using System.Collections.Generic;
using System.Linq;

namespace SpecialSoldier.Core.Weapons
{
    /// <summary>
    /// Built-in weapon definitions: the balance numbers come from <see cref="WeaponTable"/> (generated from the web game's
    /// weapons.js, so both editions stay equal), the feel layer (recoil pattern, visual kick, movement spread, swap and
    /// empty-reload times, animation set, effects) from the weapon's category. A Unity <c>WeaponDefinition</c> asset starts
    /// as a copy of one of these and can then be tuned in the Inspector.
    /// </summary>
    public static class WeaponDefinitions
    {
        static readonly Dictionary<string, WeaponCategory> ById = new Dictionary<string, WeaponCategory>
        {
            ["dmr"] = WeaponCategory.DesignatedMarksmanRifle, ["bolt"] = WeaponCategory.SniperRifle,
        };

        public static WeaponCategory CategoryOf(WeaponStats s)
        {
            if (ById.TryGetValue(s.Id, out var c)) return c;
            switch (s.Class)
            {
                case "ASSAULT RIFLE": return WeaponCategory.AssaultRifle;
                case "SMG": return WeaponCategory.SubmachineGun;
                case "SNIPER RIFLE": return WeaponCategory.SniperRifle;
                case "SHOTGUN": return WeaponCategory.Shotgun;
                case "LMG": return WeaponCategory.LightMachineGun;
                case "SIDEARM": return WeaponCategory.Pistol;
                default: return WeaponCategory.Launcher;
            }
        }

        /// <summary>Category feel: recoil pattern (horizontal drift per shot, × Horizontal), kick, movement spread, handling times.</summary>
        sealed class Feel
        {
            public float[] Pattern; public float FirstShot, KickBack, KickPitch, KickRoll, KickReturn, MoveAdd, AirAdd, EmptyExtra, SwapIn, SwapOut, SprintToFire;
            public string Anim, Fx, Sound; public AttachmentSlot[] Slots;
        }

        static readonly AttachmentSlot[] RifleSlots = { AttachmentSlot.Optic, AttachmentSlot.Muzzle, AttachmentSlot.Barrel, AttachmentSlot.Underbarrel, AttachmentSlot.Magazine, AttachmentSlot.Stock };

        static Feel FeelOf(WeaponCategory c)
        {
            switch (c)
            {
                case WeaponCategory.AssaultRifle: return new Feel { Pattern = new[] { 0f, 0.2f, 0.5f, 0.3f, -0.2f, -0.5f, -0.3f, 0.2f, 0.6f, 0.4f, -0.1f, -0.4f }, FirstShot = 0.8f, KickBack = 0.04f, KickPitch = 2.5f, KickRoll = 1.2f, KickReturn = 18f, MoveAdd = 1.2f, AirAdd = 3f, EmptyExtra = 0.5f, SwapIn = 0.45f, SwapOut = 0.3f, SprintToFire = 0.18f, Anim = "rifle", Fx = "rifle", Sound = "rifle", Slots = RifleSlots };
                case WeaponCategory.SubmachineGun: return new Feel { Pattern = new[] { 0f, -0.3f, 0.4f, -0.5f, 0.5f, -0.4f, 0.3f }, FirstShot = 0.9f, KickBack = 0.03f, KickPitch = 1.8f, KickRoll = 1.6f, KickReturn = 22f, MoveAdd = 0.7f, AirAdd = 2f, EmptyExtra = 0.4f, SwapIn = 0.35f, SwapOut = 0.25f, SprintToFire = 0.12f, Anim = "smg", Fx = "smg", Sound = "smg", Slots = RifleSlots };
                case WeaponCategory.LightMachineGun: return new Feel { Pattern = new[] { 0f, 0.3f, 0.6f, 0.8f, 0.6f, 0.2f, -0.2f, -0.4f }, FirstShot = 1f, KickBack = 0.05f, KickPitch = 2f, KickRoll = 1f, KickReturn = 14f, MoveAdd = 2f, AirAdd = 4f, EmptyExtra = 1.2f, SwapIn = 0.7f, SwapOut = 0.5f, SprintToFire = 0.3f, Anim = "lmg", Fx = "rifle", Sound = "lmg", Slots = new[] { AttachmentSlot.Optic, AttachmentSlot.Muzzle, AttachmentSlot.Underbarrel, AttachmentSlot.Magazine } };
                case WeaponCategory.SniperRifle: return new Feel { Pattern = new[] { 0f }, FirstShot = 1f, KickBack = 0.09f, KickPitch = 6f, KickRoll = 2f, KickReturn = 9f, MoveAdd = 4f, AirAdd = 8f, EmptyExtra = 0.6f, SwapIn = 0.6f, SwapOut = 0.45f, SprintToFire = 0.3f, Anim = "sniper", Fx = "sniper", Sound = "sniper", Slots = new[] { AttachmentSlot.Optic, AttachmentSlot.Muzzle, AttachmentSlot.Barrel, AttachmentSlot.Stock } };
                case WeaponCategory.DesignatedMarksmanRifle: return new Feel { Pattern = new[] { 0f, 0.3f, -0.3f }, FirstShot = 1f, KickBack = 0.06f, KickPitch = 4f, KickRoll = 1.5f, KickReturn = 12f, MoveAdd = 3f, AirAdd = 6f, EmptyExtra = 0.5f, SwapIn = 0.5f, SwapOut = 0.35f, SprintToFire = 0.22f, Anim = "rifle", Fx = "rifle", Sound = "dmr", Slots = RifleSlots };
                case WeaponCategory.Shotgun: return new Feel { Pattern = new[] { 0f }, FirstShot = 1f, KickBack = 0.1f, KickPitch = 7f, KickRoll = 3f, KickReturn = 10f, MoveAdd = 0.5f, AirAdd = 1.5f, EmptyExtra = 0.6f, SwapIn = 0.5f, SwapOut = 0.35f, SprintToFire = 0.2f, Anim = "shotgun", Fx = "shotgun", Sound = "shotgun", Slots = new[] { AttachmentSlot.Optic, AttachmentSlot.Muzzle, AttachmentSlot.Underbarrel, AttachmentSlot.Stock } };
                case WeaponCategory.Pistol: return new Feel { Pattern = new[] { 0f, 0.4f, -0.4f }, FirstShot = 1f, KickBack = 0.05f, KickPitch = 5f, KickRoll = 2.5f, KickReturn = 16f, MoveAdd = 0.6f, AirAdd = 1.5f, EmptyExtra = 0.3f, SwapIn = 0.3f, SwapOut = 0.2f, SprintToFire = 0.1f, Anim = "pistol", Fx = "pistol", Sound = "pistol", Slots = new[] { AttachmentSlot.Optic, AttachmentSlot.Muzzle, AttachmentSlot.Magazine } };
                default: return new Feel { Pattern = new[] { 0f }, FirstShot = 1f, KickBack = 0.08f, KickPitch = 5f, KickRoll = 1f, KickReturn = 10f, MoveAdd = 1f, AirAdd = 3f, EmptyExtra = 0.8f, SwapIn = 0.6f, SwapOut = 0.45f, SprintToFire = 0.25f, Anim = "launcher", Fx = "launcher", Sound = "launcher", Slots = new[] { AttachmentSlot.Optic } };
            }
        }

        /// <summary>Definition for a web-game stat block: balance numbers 1:1, feel from the category.</summary>
        public static WeaponDefinitionData FromStats(WeaponStats s)
        {
            var cat = CategoryOf(s); var f = FeelOf(cat);
            return new WeaponDefinitionData
            {
                Id = s.Id, Name = s.Name, Category = cat, Slot = s.Slot, Unlock = s.Unlock,
                Handling = new HandlingProfile
                {
                    Rpm = s.Rpm, Modes = s.Modes.ToArray(), Mag = s.Mag, Reserve = s.Reserve, Reload = s.Reload,
                    EmptyReload = s.ShellReload ? s.Reload : s.Reload + f.EmptyExtra, ShellReload = s.ShellReload,
                    SwapIn = f.SwapIn, SwapOut = f.SwapOut, SprintToFire = f.SprintToFire, Weight = s.Weight, Loud = s.Loud,
                },
                Ads = new AdsProfile { Time = s.Ads, Zoom = s.Zoom, Scope = s.Scope },
                Recoil = new RecoilProfile
                {
                    Vertical = s.RecoilV, Horizontal = s.RecoilH, Pattern = (float[])f.Pattern.Clone(), FirstShot = f.FirstShot,
                    KickBack = f.KickBack, KickPitch = f.KickPitch, KickRoll = f.KickRoll, KickReturn = f.KickReturn,
                },
                Spread = new SpreadProfile { Hip = s.Spread, Ads = s.AdsSpread, MoveAdd = f.MoveAdd, AirAdd = f.AirAdd },
                Damage = new DamageProfile { Base = s.Dmg, Pellets = s.Pellets, RangeStart = s.RangeStart, RangeEnd = s.RangeEnd, MinMul = s.MinMul, Explosive = s.Explosive, Velocity = s.Vel },
                Animation = new AnimationProfile { Set = f.Anim, HasEmptyReload = !s.ShellReload },
                MuzzleVfx = "muzzle." + f.Fx, TracerVfx = "tracer." + f.Fx, ShellVfx = "shell." + f.Fx, FireSound = f.Sound,
                AttachmentSlots = (AttachmentSlot[])f.Slots.Clone(),
            };
        }

        static Dictionary<string, WeaponDefinitionData> _all;
        /// <summary>Every weapon in <see cref="WeaponTable"/>, as definitions (fresh copies: safe to modify).</summary>
        public static IReadOnlyDictionary<string, WeaponDefinitionData> All
        {
            get
            {
                if (_all == null) { _all = new Dictionary<string, WeaponDefinitionData>(); foreach (var kv in WeaponTable.All) _all[kv.Key] = FromStats(kv.Value); }
                return _all;
            }
        }

        public static WeaponDefinitionData Get(string id) => All.TryGetValue(id, out var d) ? d.Clone() : throw new KeyNotFoundException("unknown weapon " + id);

        /// <summary>Starter attachments that work on any gun with the slot (multipliers only, no new art required).</summary>
        public static readonly AttachmentDefinition[] Attachments =
        {
            new AttachmentDefinition { Id = "reddot", Name = "RED DOT", Slot = AttachmentSlot.Optic, AdsTimeMul = 0.95f, ZoomOverride = 1.4f },
            new AttachmentDefinition { Id = "acog", Name = "4X OPTIC", Slot = AttachmentSlot.Optic, AdsTimeMul = 1.15f, ZoomOverride = 2.6f, AdsSpreadMul = 0.85f, Categories = new[] { "AssaultRifle", "DesignatedMarksmanRifle", "LightMachineGun" } },
            new AttachmentDefinition { Id = "comp", Name = "COMPENSATOR", Slot = AttachmentSlot.Muzzle, RecoilMul = 0.85f, LoudMul = 1.1f },
            new AttachmentDefinition { Id = "suppressor", Name = "SUPPRESSOR", Slot = AttachmentSlot.Muzzle, LoudMul = 0.4f, RangeMul = 0.85f },
            new AttachmentDefinition { Id = "longbarrel", Name = "LONG BARREL", Slot = AttachmentSlot.Barrel, RangeMul = 1.25f, AdsTimeMul = 1.1f },
            new AttachmentDefinition { Id = "vgrip", Name = "VERTICAL GRIP", Slot = AttachmentSlot.Underbarrel, RecoilMul = 0.88f, HipSpreadMul = 0.92f, AdsTimeMul = 1.05f },
            new AttachmentDefinition { Id = "extmag", Name = "EXTENDED MAG", Slot = AttachmentSlot.Magazine, MagDelta = 10, ReloadMul = 1.12f, Categories = new[] { "AssaultRifle", "SubmachineGun", "LightMachineGun", "Pistol", "DesignatedMarksmanRifle" } },
            new AttachmentDefinition { Id = "lightstock", Name = "LIGHT STOCK", Slot = AttachmentSlot.Stock, AdsTimeMul = 0.85f, RecoilMul = 1.08f },
        };

        public static AttachmentDefinition Attachment(string id) => Array.Find(Attachments, a => a.Id == id) ?? throw new KeyNotFoundException("unknown attachment " + id);
    }
}
