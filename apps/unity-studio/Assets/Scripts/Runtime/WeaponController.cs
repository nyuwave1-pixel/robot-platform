using SpecialSoldier.Core;
using SpecialSoldier.Core.Weapons;
using UnityEngine;
using UnityEngine.InputSystem;

namespace SpecialSoldier
{
    /// <summary>Hitscan gun on the player camera. Each slot is a weapon definition (a <see cref="WeaponDefinition"/> asset, or the
    /// built-in one for the loadout id): ammo/cadence/reload run in Core.WeaponState, recoil in Core.Weapons.RecoilModel (camera
    /// kick → PlayerMotor, gun-model kick → <see cref="KickPosition"/>/<see cref="KickEuler"/>), spread in SpreadModel, swap /
    /// sprint-to-fire / ADS blend in WeaponHandling. Left mouse fire, right mouse aim (ADS), R reload, V fire mode, 1/2/3 switch weapon.</summary>
    public sealed class WeaponController : MonoBehaviour
    {
        public PlayerMotor motor;
        public Camera view;
        public string[] loadout = { "m4", "shotgun", "pistol" };
        [Tooltip("Optional assets per slot; an empty slot uses the built-in definition of the loadout id")]
        public WeaponDefinition[] definitions = new WeaponDefinition[0];
        public float hipFov = 70f;
        public LayerMask hitMask = ~0;

        public WeaponState Current { get; private set; }
        public float Bloom => _spread != null ? _spread[_slot].Bloom : 0f;   // extra spread from sustained fire, degrees
        public float Cone { get; private set; }             // full cone of the next shot (base + bloom + movement), degrees
        public WeaponDefinitionData Definition => _defs != null ? _defs[_slot] : null;
        public WeaponHandling Handling { get; private set; }
        public RecoilModel Recoil => _recoil != null ? _recoil[_slot] : null;
        /// <summary>Gun-model kick for the first-person view model (visual only; aim never reads it).</summary>
        public Vector3 KickPosition => Recoil != null ? new Vector3(0f, 0f, -Recoil.KickBack) : Vector3.zero;
        public Vector3 KickEuler => Recoil != null ? new Vector3(-Recoil.KickPitch, 0f, Recoil.KickRoll) : Vector3.zero;
        public int ShotNumber { get; private set; }         // local shot counter, seeds the pellet pattern (server can re-derive it)
        public float HitMarkerTime { get; private set; }    // > 0 while the hit marker shows
        public bool LastHitWasKill { get; private set; }
        public bool LastHitWasHead { get; private set; }
        public bool Aiming { get; private set; }

        WeaponState[] _slots;
        WeaponDefinitionData[] _defs;
        RecoilModel[] _recoil;
        SpreadModel[] _spread;
        int _slot;
        LineRenderer _tracer;
        float _tracerT;

        void Awake()
        {
            _slots = new WeaponState[loadout.Length]; _defs = new WeaponDefinitionData[loadout.Length];
            _recoil = new RecoilModel[loadout.Length]; _spread = new SpreadModel[loadout.Length];
            for (int i = 0; i < loadout.Length; i++)
            {
                var asset = definitions != null && i < definitions.Length ? definitions[i] : null;
                var d = (asset ? asset.ToData() : WeaponDefinitions.Get(loadout[i])).Resolved(); // attachments applied once
                loadout[i] = d.Id; _defs[i] = d;
                _slots[i] = new WeaponState(d.ToStats()); _recoil[i] = new RecoilModel(d.Recoil); _spread[i] = new SpreadModel(d.Spread);
            }
            Current = _slots[0];
            Handling = new WeaponHandling(_defs[0].Handling, _defs[0].Ads);
            _tracer = gameObject.AddComponent<LineRenderer>();
            _tracer.positionCount = 2; _tracer.startWidth = 0.02f; _tracer.endWidth = 0.005f; _tracer.enabled = false;
            _tracer.material = new Material(Shader.Find("Sprites/Default")); _tracer.startColor = new Color(1f, 0.85f, 0.4f, 0.9f); _tracer.endColor = new Color(1f, 0.85f, 0.4f, 0f);
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (HitMarkerTime > 0) HitMarkerTime -= dt;
            if (_tracerT > 0 && (_tracerT -= dt) <= 0) _tracer.enabled = false;
            var hp = motor ? motor.GetComponent<Damageable>() : null;
            var kb = Keyboard.current; var mouse = Mouse.current;
            bool canAct = kb != null && mouse != null && (!hp || hp.Alive) && GameDirector.CursorCaptured
                          && (!GameDirector.Instance || GameDirector.Instance.State == GameDirector.Outcome.Playing);

            if (canAct)
            {
                for (int i = 0; i < _slots.Length && i < 9; i++)
                    if (kb[(Key)((int)Key.Digit1 + i)].wasPressedThisFrame && i != _slot && i != Handling.PendingSlot) Handling.BeginSwap(i, _defs[i].Handling, _defs[i].Ads);
                if (kb.rKey.wasPressedThisFrame && Current.StartReload()) SliceFx.I.Reload(Current.Stats.Reload);
                if (kb.vKey.wasPressedThisFrame) Current.CycleMode();
            }

            bool sprinting = motor && motor.IsSprinting;
            int swapped = Handling.Tick(dt, canAct && mouse.rightButton.isPressed, sprinting);
            if (swapped >= 0) { _slot = swapped; Current = _slots[swapped]; _spread[swapped].Reset(); _recoil[swapped].Reset(); }
            for (int i = 0; i < _slots.Length; i++) { _recoil[i].Tick(dt); if (i != _slot) _spread[i].Tick(dt); }

            var w = Current.Stats;
            hipFov = SettingsStore.Current.Fov;   // field of view from the pause menu (web: settings.fov, 78 by default)
            Aiming = canAct && Handling.Ads01 > 0.5f;
            if (view) view.fieldOfView = Mathf.Lerp(hipFov, hipFov / w.Zoom, Handling.Ads01);
            Cone = _spread[_slot].Cone(Stance());

            bool trigger = canAct && mouse.leftButton.isPressed && Handling.CanFire(sprinting);
            bool wasReloading = Current.Reloading;
            if (trigger && mouse.leftButton.wasPressedThisFrame && Current.Mag == 0) SliceFx.I.Click();   // dry fire (web: 'click')
            int shots = Current.Tick(dt, trigger);
            if (!wasReloading && Current.Reloading) SliceFx.I.Reload(Current.Stats.Reload);                // auto-reload after the last round
            for (int s = 0; s < shots; s++) Fire(w);

            // bloom decays at (3 + 2b) deg/s, the same rule the web game's hitChance model assumes
            _spread[_slot].Tick(dt);
        }

        ShooterStance Stance() => new ShooterStance
        {
            Aiming = Aiming, Crouching = motor && motor.IsCrouching, Sprinting = motor && motor.IsSprinting,
            Airborne = motor && !motor.Grounded, Speed01 = motor ? motor.Speed01 : 0f,
        };

        void Fire(WeaponStats w)
        {
            Transform eye = view ? view.transform : transform;
            var stance = Stance();
            float cone = _spread[_slot].Cone(stance);
            uint seed = SpreadModel.ShotSeed(0, 0, (uint)++ShotNumber);   // single player: match / shooter ids are 0
            Vector3 end = eye.position + eye.forward * 300f;
            var stats = GameDirector.Instance && GameDirector.Instance.Mission != null ? GameDirector.Instance.Mission.Stats : null;
            if (stats != null) stats.Shots++;
            bool landed = false;
            for (int p = 0; p < w.Pellets; p++)
            {
                var r = SpreadModel.PelletOffset(seed, p, cone);
                Vector3 dir = (eye.forward + eye.right * r.x + eye.up * r.y).normalized;
                if (Physics.Raycast(eye.position, dir, out RaycastHit hit, 600f, hitMask, QueryTriggerInteraction.Ignore))
                {
                    end = hit.point;
                    var zone = hit.collider.GetComponent<HitZone>();
                    var target = zone ? zone.Owner : hit.collider.GetComponentInParent<Damageable>();
                    SliceFx.I.Impact(hit.point, hit.normal, target, SliceFx.SurfaceOf(hit.collider));
                    if (target && target.Alive && (!motor || target.gameObject != motor.gameObject))
                    {
                        float dmg = (float)Ballistics.DamageAt(w, hit.distance) * Ballistics.BodyMultiplier(zone ? zone.part : BodyPart.Torso);
                        target.ApplyDamage(dmg, eye.position, zone ? zone.part : BodyPart.Torso, true);
                        landed = true;
                        HitMarkerTime = 0.22f; LastHitWasKill = !target.Alive; LastHitWasHead = zone && zone.part == BodyPart.Head;   // web: hitMarker 0.22 s
                        SliceFx.I.HitConfirm(LastHitWasKill);
                    }
                }
            }
            if (landed && stats != null) stats.Hits++;
            _spread[_slot].Shot(Aiming);
            var kick = _recoil[_slot].Shot(stance, Random.value);
            if (motor) motor.AddRecoil(kick.CameraPitch, kick.CameraYaw, _defs[_slot].Recoil.Recovery);
            _tracer.SetPosition(0, eye.position + eye.forward * 0.6f - eye.up * 0.12f + eye.right * 0.12f);
            _tracer.SetPosition(1, end); _tracer.enabled = true; _tracerT = 0.04f;
            SliceFx.I.Shot(eye.position, true, 1f, w.Class); SliceFx.I.MuzzleFlash(eye.position + eye.forward * 0.7f - eye.up * 0.1f, eye.forward, w.Class, 0.6f * Core.Vfx.MuzzleRules.FirstPersonScale(Aiming, false));   // first-person: smaller, and smaller still when aiming, so the flash never hides the target
            if (GameDirector.Instance) GameDirector.Instance.ReportNoise(eye.position, w.Loud);
        }
    }
}
