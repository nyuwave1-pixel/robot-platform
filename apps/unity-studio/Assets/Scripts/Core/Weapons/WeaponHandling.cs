using System;

namespace SpecialSoldier.Core.Weapons
{
    /// <summary>
    /// Timing around the trigger that <see cref="WeaponState"/> does not cover: weapon swap (lower the old gun, raise the new
    /// one), sprint-to-fire delay and the ADS blend. The Unity side reads <see cref="Ads01"/> for the FOV / gun position and
    /// asks <see cref="CanFire"/> before passing the trigger to WeaponState.
    /// </summary>
    public sealed class WeaponHandling
    {
        public enum Phase { Ready, Lowering, Raising }

        public HandlingProfile Profile { get; private set; }
        public AdsProfile Ads { get; private set; }
        public Phase State { get; private set; } = Phase.Ready;
        public float Ads01 { get; private set; }          // 0 hip … 1 fully aimed
        public int PendingSlot { get; private set; } = -1;

        float _t, _sinceSprint = 999f;
        HandlingProfile _next; AdsProfile _nextAds;

        public WeaponHandling(HandlingProfile handling, AdsProfile ads) { Profile = handling; Ads = ads; }

        /// <summary>Starts a swap to <paramref name="slot"/>. The new weapon is usable after SwapOut (old) + SwapIn (new).</summary>
        public bool BeginSwap(int slot, HandlingProfile next, AdsProfile nextAds)
        {
            if (next == null || State == Phase.Lowering) return false;
            PendingSlot = slot; _next = next; _nextAds = nextAds ?? new AdsProfile();
            State = Phase.Lowering; _t = Profile.SwapOut; return true;
        }

        /// <summary>Advances timers. Returns the slot that just became current (swap finished lowering), or -1.</summary>
        public int Tick(float dt, bool wantAds, bool sprinting)
        {
            int switched = -1;
            _sinceSprint = sprinting ? 0f : _sinceSprint + dt;
            if (State != Phase.Ready && (_t -= dt) <= 0)
            {
                if (State == Phase.Lowering)
                {
                    Profile = _next; Ads = _nextAds; switched = PendingSlot; PendingSlot = -1;
                    State = Phase.Raising; _t += Profile.SwapIn; Ads01 = 0f;
                    if (_t <= 0) State = Phase.Ready;
                }
                else State = Phase.Ready;
            }
            bool aim = wantAds && !sprinting && State == Phase.Ready;
            float rate = dt / Math.Max(0.05f, Ads.Time);
            Ads01 = aim ? Math.Min(1f, Ads01 + rate) : Math.Max(0f, Ads01 - rate * 1.4f); // leaving ADS is a little quicker
            return switched;
        }

        /// <summary>Trigger allowed: no swap in progress, not sprinting, and the sprint-to-fire delay has passed.</summary>
        public bool CanFire(bool sprinting) => State == Phase.Ready && !sprinting && _sinceSprint >= Profile.SprintToFire;

        public bool Aimed => Ads01 >= 0.999f;
    }
}
