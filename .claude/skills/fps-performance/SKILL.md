---
name: fps-performance
description: Measure and improve performance of the Unity FPS: frame time and input latency, pooling, GPU instancing, culling, LOD, Addressables, shaders, draw calls, Burst/Jobs, memory, and the Cinematic/Ultra/High/Medium/Low presets.
---

# FPS performance

**Rule: no number without a measurement.** Every claim needs scene, camera spot, preset, build type (Editor/Development/Release, Windows/WebGL),
hardware, and tool (Profiler, Frame Debugger, Memory Profiler, `com.unity.test-framework.performance`). All measurements are PC work.

## Targets (guidance, to be confirmed by measurement)
- Windows Release, High preset: 144 fps on a mid-range GPU in the slice; 1% low ≥ 100 fps. Low preset: 60 fps on integrated graphics.
- WebGL: 60 fps target on a mid laptop at Medium.
- Input latency: fire on the frame input is read; no `WaitForEndOfFrame`-based input; VSync off in competitive presets, frame cap option.
- GC: 0 B allocated per frame during combat (Profiler GC Alloc column).

## Techniques and where they apply
| Technique | Where | Status |
|---|---|---|
| GPU instancing | vegetation (`InstancedVegetation.cs`), props, decals | vegetation done |
| Object/VFX pooling | projectiles, shells, impacts, decals, explosions, audio voices | audio pool only |
| Frustum/occlusion culling | bake occlusion for bases/buildings in mission scenes | not baked |
| LOD | world weapon models, soldiers, props; VFX distance LOD in the VFX manager | partial |
| Addressables | weapons, VFX, missions loaded on demand | not installed (PC) |
| Async loading | `SceneManager.LoadSceneAsync` with loading screen | check per scene |
| Texture compression | BC7/DXT for Windows, ASTC/ETC2 for WebGL | audit |
| Shaders | URP Lit/Simple Lit, no runtime keyword toggles, SRP Batcher compatible | audit |
| Draw calls | SRP Batcher, static batching for static props, atlases | measure |
| Burst/Jobs | many-agent AI, vegetation, hit history checks | candidates only |

## Presets
`GameSettings`/`SettingsStore` hold quality; add a preset table (render scale, shadows distance/cascades, MSAA/FXAA, post effects, VFX quality,
volumetrics, decal cap, vegetation density, LOD bias). Competitive presets never add effects that hide players.

## Procedure
1. Development build with Profiler connected (or Editor with Deep Profile off). Warm up 30 s.
2. Fixed path (scripted camera / PlayMode test) for 60 s; record avg, 1% low, GC/frame, draw calls, SetPass, triangles.
3. Change one thing; repeat; write both rows in the perf log `docs/game-dev/unity-aaa/PERF_LOG.md`.

## Done means
- [ ] Before/after table in the perf log with full context.
- [ ] No regression in EditMode/PlayMode tests.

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
