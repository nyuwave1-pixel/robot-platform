# DEVELOPMENT ROADMAP — 13-phase Unity × Blender pipeline request

Status words: **done** (built and verified, with the check named), **done, PC check pending** (compiles against Unity's DLLs, not yet
run in the Editor), **partial**, **not started**. Nothing is "done" without a check. Target project: `apps/unity-studio` (SPECIAL SOLDIER).

| # | Phase | Status | Evidence / next step |
|---|---|---|---|
| 1 | Environment analysis + 6 documents | **done** (cloud scope) | this folder; Editor-only facts (Hub version, frame times) wait for a PC |
| 2 | GitHub research, licences, registry | **done** | `LICENSE_AUDIT.md`, `apps/unity-studio/ASSET_SOURCE_REGISTRY.json`, `THIRD_PARTY_NOTICES.md`; policy test passes. Stars not recorded (API unreachable) |
| 3 | Blender automation + Unity auto-import | **done**, Unity side **PC check pending** | `BlenderPipeline~/pipeline.py` 24 functions, `test_pipeline.py` 13/13; `Editor/Pipeline/BlenderModelPostprocessor.cs` (LODGroup, UCX colliders, hash record) compiles vs 6000.6.9f1 |
| 4 | VFX + shaders | **partial — runtime written, PC check pending** | `Core/Vfx/VfxRules.cs` + `VfxRuntimeRules.cs` (VFXManager fixedTimeStep/maxDeltaTime per quality, Graph↔Shuriken choice; dotnet tests), `Runtime/Vfx/VfxDirector.cs` (pool, LOD, cull, budgets, sets `VFXManager`), `Editor/Pipeline/VfxPrefabBuilder.cs` (starter Shuriken prefabs for every registered id), SliceFx routes muzzle/impact/explosion through it. VFX Graph 17.6.0 added to the manifest. Next: PC resolves packages, builds prefabs, checks visuals + frame time; hand-made Graph effects (`keijiro/VfxGraphAssets`, licence check first). Fallback when no prefab exists: per-surface impact bursts `Core/Vfx/ImpactLook.cs` (tested), counts scaled by the quality budget |
| 5 | SFX, spatial audio | **partial** | Surface-aware footsteps: `Core/Audio/Footsteps.cs` (tested), `Runtime/Audio/FootstepAudio.cs` (compiles; PlayMode pending). Voice priority + per-sound caps, take variation and combat-music hysteresis (6 s calm before leaving combat): `Core/Audio/AudioRules.cs` (tested) wired into `Runtime/SliceFx.cs` (compiles against Unity 6 DLLs; PlayMode pending). Distance layers for other people's shots and explosions — speed-of-sound delay, low-pass by distance, duller far pitch, near crack fading out — and music/ambience ducking on blasts and when hurt: `Core/Audio/MixRules.cs` (tested) in `SliceFx` (compiles; PlayMode listening pending). Next: AudioMixer asset + snapshots (PC), indoor reverb zones |
| 6 | Characters + animation | not started (here) | existing UAL soldier animator; Animation Rigging not installed |
| 7 | World / environment CGI | partial | 5 procedural props ready for placement; terrain/foliage already in Core (earlier work) |
| 8 | Core gameplay systems | existing | weapons/missions/AI in Core (401 earlier tests); no new work this round |
| 9 | Rendering pipeline + optimisation | decided (URP), **no measurements** | `TECH_STACK.md`, `PERFORMANCE_BASELINE.md` plan |
| 10 | Control Center editor window | **partial, PC check pending** | `Tools ▸ Special Soldier ▸ Control Center`: Overview, Asset Pipeline, Licenses, Audio, Performance, Tests, Build (real actions); VFX/Shaders/Characters/World/Gameplay/Rendering/Multiplayer listed under Roadmap **without buttons** |
| 11 | Assets folder structure | started | new work under `Assets/_Project/` (`Art/Pipeline` now); existing folders are not moved (scenes and GUIDs would break) |
| 12 | Automated tests | **done for new code** | dotnet 425/426 (1 Live skipped), Blender 13/13, compile check green |
| 13 | Principles | followed | no fake buttons, nothing deleted, licences checked, nothing reported as verified in Unity that was not |

## Deliverables the request asks for that need a PC

- Playable Unity build and a Windows/Steam build: `run-batch.ps1` or Control Center ▸ Build on the PC. Steam upload needs the
  user's Steamworks app ID and SDK (not in the repo) — **user decision**.
  Ship builds go through `SliceBuilder.BuildReleaseIl2Cpp` (IL2CPP, not the Mono dev build; reason in `docs/game-dev/UNITY_COMMUNITY_LESSONS.md` §1).
- PlayMode check of footsteps and the pipeline import (requests filed in `docs/game-dev/STUDIO_HUB.md` "요청").

## Next order of work

Backlog as of 2026-12-06 (cloud = can be built and tested here with dotnet / Unity DLL compile; PC = needs the Unity Editor).

| # | Item | Where | Why now |
|---|---|---|---|
| 1 | Open project, Control Center ▸ Asset Pipeline ▸ Import changed → LODGroup + colliders; place the 5 props | PC | unblocks phase 3/7 "PC check pending" |
| 2 | Listen/look test in IslandSlice: footsteps per surface, far shots arrive late and dull, blast ducks music, impact colours per surface; read `SliceFx.DelayedSounds`, `DuckLevel`, `VoicesDropped` | PC | phase 4/5 changes this round are compile-checked only |
| 3 | First IL2CPP release build `SliceBuilder.BuildReleaseIl2Cpp` (size, time, no game DLLs in `Managed/`) | PC | Windows build is Mono today (`docs/game-dev/UNITY_COMMUNITY_LESSONS.md` §1) |
| 4 | ~~Effects quality setting → `SliceFx.Budget`~~ **done (cloud)**: pause menu ▸ EFFECTS QUALITY (Low…Cinematic), saved as `effects` in the settings JSON, default High; PC: look at the buttons and the impact counts | PC check | — |
| 5 | Occlusion **done (cloud)**: one line cast listener→source per enemy shot / explosion (soldiers and triggers ignored) → duller sound behind walls, counter `SliceFx.OccludedSounds`. Still open: indoor reverb zones (PC tuning) | PC | — |
| 6 | Data-driven pickups/modifiers for HOLDOUT-style runs (stack rules: add, multiply, cap; ScriptableObject data) | cloud | item-combo pattern from the study chat; only after a mode needs it |
| 7 | VFX Graph package + decals per surface (`SurfaceDefinition.Decal`) | PC | replaces the built-in particle bursts |
| 8 | Phase 9 baseline numbers, then LOD/culling work driven by them | PC | no measurements yet |
