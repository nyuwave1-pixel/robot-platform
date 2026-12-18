---
name: muzzle-vfx
description: Create or tune muzzle flash, muzzle smoke, barrel heat, shell ejection, weapon light and bullet tracers for the Unity FPS, per weapon, without blocking the player's view.
---

# Muzzle and ballistic visuals

Today: one point light (`SliceFx.MuzzleFlash`, intensity 6 for 0.05 s) and one tracer `LineRenderer` (0.04 s) shared by all weapons.

## Folder
`Assets/Game/VFX/MuzzleFlash`, `Smoke`, `BulletTrail`, `WeaponEffects`, shared `Materials`/`Textures`/`Prefabs`. Effects referenced by id from
`WeaponDefinition` (e.g. `muzzle.ar.standard`, `shell.556`, `tracer.default`), resolved by the VFX manager registry.

## Muzzle flash (Shuriken, pooled)
- Lifetime 2–4 frames at 60 fps (0.03–0.06 s); random rotation around the barrel axis and 2–3 sprite variants so autos don't strobe identically.
- Size by category: pistol small, AR medium, shotgun wide, sniper/LMG large; suppressor attachment → tiny flash + no light.
- First-person flash is drawn in the viewmodel layer and kept small/additive-low so it never hides the target; third-person flash is larger for readability.
- Light: one pooled point light per shooter, range 3–6 m, 1–2 frames; skip lights for remote shooters beyond 30 m (LOD).

## Smoke and heat
- Muzzle smoke wisp after a burst (≥ 5 shots in 1 s), soft particles, 0.5–1.5 s, low alpha (≤ 0.25), drifts up; never in front of the sight when ADS
  (spawn at muzzle, velocity forward/up, cull when within 0.3 m of the camera).
- Barrel heat: material emission/heat shimmer after sustained fire; optional; cheap (no full-screen distortion in first person).

## Shells
- Shuriken mesh particles or pooled rigid-less meshes: eject from the `Eject` socket, velocity right/up/back + randomness, gravity, 1–2 bounces,
  lifetime 1.5–3 s, max 30 alive per shooter (oldest reused). Shell sound on first ground contact (audio skill).
- Shotgun: shells only on pump/reload events.

## Tracers
- Every shot for snipers/LMG (or every 3rd round for AR/SMG). Stretched quad/trail, speed 300–900 m/s visual (not the hit time), fade 0.05–0.1 s.
- Start the tracer at the muzzle socket, end at the hit point (hitscan) — never at the camera.

## Budgets (per shooter, guidance)
≤ 1 light, ≤ 60 particles alive, ≤ 3 draw calls for muzzle+smoke+shell. Pool everything; zero allocations per shot (verify with Profiler GC Alloc).

## Network
Never send flash/tracer data. Remote shots arrive as game events (web snapshot `sh` arrays today); the receiving client spawns the effect.

## Done means
- [ ] Effect ids added to the registry and referenced from weapon data.
- [ ] PC: screenshots of hip and ADS for AR/SMG/sniper/shotgun showing the target is still visible; GC Alloc 0 B while firing; frame time recorded.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.

## Code that already exists (Core, dotnet-tested)
`apps/unity-studio/Assets/Scripts/Core/Vfx/VfxRules.cs` (tests: `Tests/EditMode/VfxRulesTests.cs`):
`Surface` / `SurfaceDefinition` / `Surfaces.FromName` (keeps the old `SliceFx.SurfaceOf` mapping), `VfxQuality` + `VfxBudget.For`
(Low…Cinematic limits), `EffectDefinition` + `VfxRegistry.Default()` (every id the weapon definitions and surfaces name),
`VfxRegistry.Decide` (distance LOD, culling, live-effect and light budgets; priority 3 always spawns), `PoolLedger` (fixed pool,
oldest recycled), `ExplosionTimeline.Build` (flash/light/fireball/shockwave/debris/smoke/sound at 343 m/s, distortion on High+),
`MuzzleRules` (first-person flash scale, flash frames by rpm). The Unity `VfxManager` MonoBehaviour that spawns prefabs from these
decisions is **not written yet** — build it on these rules instead of re-deciding budgets in Runtime code.
