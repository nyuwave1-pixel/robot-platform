---
name: explosion-vfx
description: Create or tune explosions in the Unity FPS (grenades, barrels, vehicles): timed flash/fireball/smoke/shockwave/debris/sound/camera shake, VFX Graph vs Shuriken choice, and damage-event-driven spawning.
---

# Explosion VFX

Today: `SliceFx.Explosion` plays a CC0 recording + synth body; `ExplosionFade` and `SmokeColumn` handle light fade and smoke columns. Web game
`fx.explode` is the behavioural reference (flash light, puffs, sparks, debris, water spray, chain damage of props).

## Tool choice
- **VFX Graph** (`com.unity.visualeffectgraph`, not installed — PC step; supported on URP, GPU compute: check WebGL target limits before relying on it)
  for large fireballs, smoke volumes, fire, many debris particles.
- **Shuriken** for small/short parts and as the WebGL-safe fallback. Keep a Shuriken version of each explosion until the WebGL decision is made.

## Timeline of one explosion (t = 0 at detonation)
| t | Element |
|---|---|
| 0 | flash light (range 10–20 m, 0.1–0.2 s), fireball core (0.2–0.4 s), shockwave ring/distortion (≤ 0.15 s, optional) |
| 0–0.05 | sound: near layer (close) / far layer (distance delayed by d / 343 m/s for > 50 m) |
| 0–0.1 | camera shake by distance (strong < 8 m, none > 40 m), HUD flash < 25 m |
| 0.05–0.8 | sparks + debris (pooled meshes or particles, gravity, bounce) |
| 0.2–4 | smoke plume, rising and spreading, wind-affected, alpha ≤ 0.6 |
| 2–20 | lingering smoke/fire for vehicles; scorch decal (fades 60 s) |
Sound, light and fireball must start on the same frame; author them in one prefab with a single `Play()`.

## Variants by source
Grenade (radius 7.5 m in web rules), barrel (explosive 6), vehicle (8–10, with burning wreck state). Scale size/duration from the explosive radius in data.

## Gameplay link
- Damage comes from rules (`Core/Explosives.cs` in single player; the authority's `boom`/`prop` events in multiplayer). VFX is spawned
  from those events, never deciding damage itself.
- Destructible props switch to a pre-made broken state (or hide + debris) and stay in sync via the authority (`prop` events).

## Budgets
≤ 2 lights per explosion (flash + fire), ≤ 1500 GPU particles (VFX Graph) or ≤ 300 Shuriken particles, smoke overdraw controlled by fewer,
larger, soft particles; LOD: beyond 150 m only flash + smoke column.

## Done means
- [ ] Explosion ids in the registry; data-driven size/duration.
- [ ] PC: frame capture (Frame Debugger) and frame-time spike measured for a grenade at 5 m and a barrel chain; screenshots at 0.1 s / 1 s / 3 s.
- [ ] WebGL fallback confirmed or explicitly out of scope.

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
