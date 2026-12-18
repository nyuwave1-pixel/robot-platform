---
name: environment-vfx
description: Add or tune environment effects in the Unity FPS: dust, fire, smoke columns, rain, wind particles, heat distortion, volumetric fog, glass shatter and ambient particles, within performance budgets.
---

# Environment VFX

Today: `SmokeColumn`, sky presets (`Core/SkyPresets.cs`, `Runtime/SkyDirector.cs`, Poly Haven CC0 HDRIs), storm/rain in missions, vegetation GPU instancing.

## Effects (guidance)
| Effect | Tool | Notes |
|---|---|---|
| Ambient dust / pollen / insects | Shuriken, camera-local volume | 50–150 particles, follow camera, no collisions |
| Rain | Shuriken camera-local + splash decals on ground | match sky preset; indoor occlusion volumes stop rain |
| Wind | shader wind on vegetation + leaves particles | one global wind vector shared with smoke |
| Fire (burning wreck) | VFX Graph (Shuriken fallback) | + light flicker (1 light), + heat shimmer quad (no full-screen effect) |
| Smoke columns | existing `SmokeColumn` → move under `Assets/Game/VFX/Smoke` | distance LOD to impostor billboard > 200 m |
| Glass shatter | pre-fractured mesh pool or shard particles | panes switch to broken state; sync via authority in MP |
| Volumetric fog | URP: height/exponential fog + optional custom volumetric pass | measure cost; Low/Medium presets disable volumetrics |
| Heat distortion | URP Renderer Feature, opaque texture | Cinematic/Ultra only |

## Rules
- Visual clarity first: no fog/smoke/particles that hide players more for one team than the other in competitive modes; competitive presets cap density.
- All effects respect quality presets (Cinematic/Ultra/High/Medium/Low) through the VFX manager's quality level.
- No runtime shader keyword toggling; use separate materials per quality level.

## Shared island
Placement data comes from the shared island (`Core/IslandTerrain.cs`, `IslandVegetation.cs`); keep parity with the web world when placement changes.

## Done means
- [ ] Each effect tied to a preset level and a budget.
- [ ] PC: screenshots per preset, frame time at the densest spot (record scene and camera position).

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
