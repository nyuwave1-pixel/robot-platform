---
name: gunplay-feel
description: Tune how shooting feels in the Unity FPS: fire cadence, ADS transition, bloom and spread by stance/movement/jump, hit feedback, camera shake, weapon switch and reload timing.
---

# Gunplay feel

Today (`Runtime/WeaponController.cs`): hip/ADS spread + bloom (max 3.5°, decays 3+2b °/s), crouch −0.2°, camera recoil via
`PlayerMotor.AddRecoil` (recovers 8×/s), ADS FOV lerp over `Ads` seconds, hit marker 0.22 s, tracer 0.04 s, muzzle light 0.05 s.

## Principles
1. **Responsiveness first**: the shot happens on the frame the trigger is read; nothing (animation, VFX) delays the raycast.
2. **Readable cost**: moving, jumping and hip fire are worse than standing ADS — visibly (crosshair) and predictably (numbers in `SpreadProfile`).
3. **Feedback stack per shot** (all local, same frame): muzzle flash + light, camera kick, weapon kick, audio layer, tracer (every N rounds
   for automatics), impact; on hit: hit marker + hit sound; on kill: stronger marker + sound.
4. **Separation**: what you see (kick, sway, flash) never changes where the bullet goes except through `RecoilModel` camera kick and `SpreadModel`.

## SpreadModel inputs (guidance)
| State | Multiplier on base cone |
|---|---|
| standing ADS | 1.0 × ADS spread |
| crouched | 0.8 |
| walking | 1.4 |
| sprinting | can't fire (sprint-to-fire delay 0.1–0.25 s by weight) |
| airborne | 2.5 |
| landing (0.2 s) | 1.6 |
Bloom per shot and decay stay per weapon. Keep values in `SpreadProfile`; tests assert ordering (ADS < hip, crouch < stand < move < air).

## Timings (guidance; per-weapon data)
- ADS in 0.15–0.35 s (SMG fast, sniper slow); FOV and viewmodel use the same curve (ease-out).
- Weapon swap: lower 0.2–0.35 s + raise 0.25–0.4 s; pistol fastest.
- Reload: tactical vs empty (empty adds bolt/charge, +15–30%). The magazine refills at a marked moment, not at the start.
- Camera shake on fire: tiny (0.1–0.3° noise, 0.05–0.1 s); explosions use distance-based shake.

## Hit feedback
- Hit marker within the same frame as the local raycast in single player; in multiplayer show the local marker optimistically only
  as a faint tick, and the confirmed marker/kill on the authority's `dmg`/`kill` event (avoids lying to the player).
- Head hits: different sound + marker colour.

## Testing
- Core: spread ordering, bloom growth/decay, cadence (shots per second within 1 of rpm/60) with `WeaponState` tests.
- PC: record a 10 s full-auto spray at a wall from 15 m for each AR/SMG/LMG (screenshot of impact pattern), and frame time while firing.

## Done means
- [ ] All new feel numbers live in profiles (grep shows no new literals in MonoBehaviours).
- [ ] Core tests for the rules pass.
- [ ] PC spray screenshots + subjective notes recorded, or marked PC 확인 전.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
