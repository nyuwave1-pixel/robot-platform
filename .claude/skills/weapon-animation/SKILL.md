---
name: weapon-animation
description: Build first-person weapon animation for the Unity FPS: viewmodel rig, idle/walk/sprint/ADS/fire/burst/reload/empty reload/swap/melee/jump/land/crouch/slide states, procedural sway/bob/kick layers, and hand IK grips.
---

# First-person weapon animation

Today there is **no viewmodel** (no first-person gun or arms). Third-person soldiers use Quaternius UAL (CC0) clips via `Runtime/SoldierAnimator.cs`.

## Rig layout (Runtime, PC to build)
```
CameraPivot
 └─ ViewmodelRoot        (procedural layers: sway, bob, kick, ADS offset)
     └─ WeaponPivot      (per-weapon offset from WeaponDefinition)
         ├─ Weapon model (prefab from WeaponDefinition; sockets: Muzzle, Eject, MagWell, GripR, GripL)
         └─ Arms         (skinned arms; IK targets follow GripR / GripL)
```
Render the viewmodel with its own camera FOV (55–65) or a URP Render Objects pass so it never clips into walls.

## State machine (per weapon animator; logic testable in Core)
Locomotion: Idle ↔ Walk ↔ Run ↔ Sprint (blend by speed), Crouch/Slide/Jump/Land as overlays.
Actions (upper body layer, interrupt rules): Fire, BurstFire, Reload, ReloadEmpty, SwapOut, SwapIn, Inspect, Melee, ADS (additive pose).
- Fire never waits for animation; animation follows the shot.
- Sprint blocks fire/ADS; pressing fire while sprinting plays sprint-out (0.1–0.25 s by weight) then fires.
- Reload can be cancelled by swap or sprint until the "mag in" event; after it, ammo is already added.
- Empty reload = reload + bolt/charge; chosen when `Mag == 0` at start.
- Shell reload (shotgun): loop insert clip per shell; fire interrupts (matches `WeaponState` pump rule).
Animation events (`MagOut`, `MagIn`, `BoltRelease`, `ShellInsert`) drive audio and the ammo refill moment — not timers in two places.

## Procedural layers (Runtime, data in the weapon's AnimationProfile)
- Sway from look delta (lag 0.05–0.1 s, max 2–4°), bob from speed (walk 1.5–2 Hz, sprint 2.5–3 Hz), landing dip, ADS offset lerp
  on the same curve as FOV, weapon kick spring from `RecoilModel`.

## IK grips
- Animation Rigging (`com.unity.animation.rigging`) is **not installed**; installing is a PC step (`StudioBootstrap.AddPackages`).
- Two Bone IK for each arm to `GripR`/`GripL`; left-hand weight to 0 during reload/inspect sections where the hand leaves the grip
  (curve in the clip), back to 1 by the end.
- Per weapon: grip sockets authored on the weapon prefab, so swapping weapons needs no rig code changes.

## Sources
Clips/arms only from licensed sources via `free-asset-pipeline` (CC0 first) or made in Blender in-repo. Record in `apps/unity-studio/ASSET_LICENSES.md`.

## Done means
- [ ] Interrupt/transition rules as Core tests (e.g. reload cancel before MagIn keeps ammo; after MagIn refills).
- [ ] PC: each state captured (screenshots or short video path) per weapon category; no hand detaching from grips.
- [ ] Frame cost of viewmodel animation measured on PC.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
