---
name: impact-vfx
description: Create or tune bullet impact effects in the Unity FPS: surface definitions (metal, concrete, wood, glass, dirt, sand, water, flesh), spark/dust/splash particles, bullet hole decals, impact sounds, and their selection from colliders.
---

# Impact VFX by surface

Today: `SliceFx.SurfaceOf(Collider)` guesses the surface from the GameObject **name** (Ground→sand, Cover/Crate→wood, Metal/Container→metal, else concrete)
and emits one of two shared particle systems (dust, spark) with a synth impact sound.

## Surface definitions (data)
- A `SurfaceDefinition` asset per surface: id, impact VFX id, decal set, impact sound set, penetration factor (for later), footstep set.
- Map colliders to surfaces by (in order): a `SurfaceTag` component on the collider → `PhysicsMaterial` → terrain layer at the hit point
  (`Terrain_sand/grass/rock/concrete`) → legacy name rule (keep `SurfaceOf` as fallback so nothing breaks).
- Put the mapping rule (string/material → surface id) in Core so it is testable; Runtime only reads components.

## Per surface (guidance)
| Surface | Particles | Decal | Sound |
|---|---|---|---|
| Metal | bright sparks 8–15, short streaks, tiny light flash 1 frame (player shots only) | small shiny dent | ricochet ping chance 20–30% |
| Concrete | grey dust puff + chips 6–10 | chipped hole | crack |
| Wood | splinters + brown dust | splintered hole | thud |
| Glass | shards + glint; breakable panes switch to broken state | crack star | tinkle |
| Dirt / Sand | dust plume, sand drifts down | soft crater (fades fast) | soft puff |
| Water | splash column + ring, no decal | none | splash |
| Flesh | small blood mist (configurable / can be off), no decals on characters | none | flesh hit |

## Decals
- URP Decal Projector or quad decals from a pool (cap 64–128 total, FIFO reuse); fade out after 20–40 s; none on moving objects or characters.
- Align to the hit normal with random roll; offset 1–2 mm to avoid z-fighting.

## Budgets
- Impact particle systems pooled per surface (e.g. 8 instances each); ≤ 30 particles per impact; overdraw: keep dust alpha ≤ 0.5 and size ≤ 1 m near the camera.
- Distance LOD: beyond 60 m only a puff; beyond 120 m nothing but sound.

## Network
Impacts are spawned locally from shot events (own raycast or remote shot ray). Do not network impact positions separately.

## Done means
- [ ] Mapping rule tests in Core (tag/material/name → surface).
- [ ] Legacy `SurfaceOf` still works for old scenes.
- [ ] PC: one screenshot per surface in the slice, decal pool cap verified (count stays ≤ cap after 500 shots), frame time recorded.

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
