# DEVELOPMENT ROADMAP — 13-phase Unity × Blender pipeline request

Status words: **done** (built and verified, with the check named), **done, PC check pending** (compiles against Unity's DLLs, not yet
run in the Editor), **partial**, **not started**. Nothing is "done" without a check. Target project: `apps/unity-studio` (SPECIAL SOLDIER).

| # | Phase | Status | Evidence / next step |
|---|---|---|---|
| 1 | Environment analysis + 6 documents | **done** (cloud scope) | this folder; Editor-only facts (Hub version, frame times) wait for a PC |
| 2 | GitHub research, licences, registry | **done** | `LICENSE_AUDIT.md`, `apps/unity-studio/ASSET_SOURCE_REGISTRY.json`, `THIRD_PARTY_NOTICES.md`; policy test passes. Stars not recorded (API unreachable) |
| 3 | Blender automation + Unity auto-import | **done**, Unity side **PC check pending** | `BlenderPipeline~/pipeline.py` 24 functions, `test_pipeline.py` 13/13; `Editor/Pipeline/BlenderModelPostprocessor.cs` (LODGroup, UCX colliders, hash record) compiles vs 6000.6.9f1 |
| 4 | VFX + shaders | **partial — runtime written, PC check pending** | `Core/Vfx/VfxRules.cs` + `VfxRuntimeRules.cs` (VFXManager fixedTimeStep/maxDeltaTime per quality, Graph↔Shuriken choice; dotnet tests), `Runtime/Vfx/VfxDirector.cs` (pool, LOD, cull, budgets, sets `VFXManager`), `Editor/Pipeline/VfxPrefabBuilder.cs` (starter Shuriken prefabs for every registered id), SliceFx routes muzzle/impact/explosion through it. VFX Graph 17.6.0 added to the manifest. **Blender VFX sources**: `BlenderPipeline~/vfx.py` renders flipbooks (Explosion/Smoke/Fire/MuzzleFlash/Glow) + FX_ meshes (shockwave ring, debris, shell, muzzle cone) → `Art/VFX/vfx-manifest.json`; `Core/Vfx/VfxContent.cs` layer recipes for every non-decal id (explosion layers timed by `ExplosionTimeline`); `Editor/Pipeline/VfxRecipePrefabBuilder.cs` builds them into the prefabs VfxDirector plays (Unity compile check passes). Next: PC resolves packages, builds prefabs, checks visuals + frame time; hand-made Graph effects (`keijiro/VfxGraphAssets`, licence check first) |
| 5 | SFX, spatial audio | **partial** | Surface-aware footsteps: `Core/Audio/Footsteps.cs` (tested), `Runtime/Audio/FootstepAudio.cs` (compiles; PlayMode pending). Next: AudioMixer groups + snapshots, distance layers for shots |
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
- PlayMode check of footsteps and the pipeline import (requests filed in `docs/game-dev/STUDIO_HUB.md` "요청").

## Next order of work

1. PC: open project, Control Center ▸ Asset Pipeline ▸ Import changed → confirm LODGroup + colliders; place props in IslandSlice.
2. PC: walk on sand / wood / concrete in IslandSlice, confirm `FootstepAudio.Played` grows and the surfaces change.
3. Phase 4: VFX Graph package + first impact effects (cloud writes rules/tests; PC checks visuals).
4. Phase 5: AudioMixer + shot distance layers.
5. Phase 9: baseline numbers on the PC, then LOD/culling work driven by them.
