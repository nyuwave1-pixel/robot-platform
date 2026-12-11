# DEVELOPMENT ROADMAP — 13-phase Unity × Blender pipeline request

Status words: **done** (built and verified, with the check named), **done, PC check pending** (compiles against Unity's DLLs, not yet
run in the Editor), **partial**, **not started**. Nothing is "done" without a check. Target project: `apps/unity-studio` (SPECIAL SOLDIER).

| # | Phase | Status | Evidence / next step |
|---|---|---|---|
| 1 | Environment analysis + 6 documents | **done** (cloud scope) | this folder; Editor-only facts (Hub version, frame times) wait for a PC |
| 2 | GitHub research, licences, registry | **done** | `LICENSE_AUDIT.md`, `apps/unity-studio/ASSET_SOURCE_REGISTRY.json`, `THIRD_PARTY_NOTICES.md`; policy test passes. Stars not recorded (API unreachable) |
| 3 | Blender automation + Unity auto-import | **done**, Unity side **PC check pending** | `BlenderPipeline~/pipeline.py` 24 functions, `test_pipeline.py` 13/13; `Editor/Pipeline/BlenderModelPostprocessor.cs` (LODGroup, UCX colliders, hash record) compiles vs 6000.6.9f1 |
| 4 | VFX + shaders | **partial — runtime written, PC check pending** | `Core/Vfx/VfxRules.cs` + `VfxRuntimeRules.cs` (VFXManager fixedTimeStep/maxDeltaTime per quality, Graph↔Shuriken choice; dotnet tests), `Runtime/Vfx/VfxDirector.cs` (pool, LOD, cull, budgets, sets `VFXManager`), `Editor/Pipeline/VfxPrefabBuilder.cs` (starter Shuriken prefabs for every registered id), SliceFx routes muzzle/impact/explosion through it. VFX Graph 17.6.0 added to the manifest. **Blender VFX sources**: `BlenderPipeline~/vfx.py` renders flipbooks (Explosion/Smoke/Fire/MuzzleFlash/Glow) + FX_ meshes (shockwave ring, debris, shell, muzzle cone) → `Art/VFX/vfx-manifest.json` (sheets and meshes rendered and committed 2026-12-11); `Core/Vfx/VfxContent.cs` layer recipes for every non-decal id (explosion layers timed by `ExplosionTimeline`); `Editor/Pipeline/VfxRecipePrefabBuilder.cs` builds them into the prefabs VfxDirector plays (Unity compile check passes). Also `Runtime/Vfx/VfxManagerSetup.cs` (`VFXManager.FlushEmptyBatches` on scene unload, `GetBatchedEffectInfos` stats → `Core/Vfx/VfxBatchReport.cs`, shown in Control Center ▸ Performance with quality buttons and a test burst); muzzle effects per weapon class aimed down the barrel (`MuzzleRules.IdFor`), none when scoped. Next: PC resolves packages, builds prefabs, checks visuals + frame time; hand-made Graph effects (`keijiro/VfxGraphAssets`, licence check first). Fallback when no prefab exists: per-surface impact bursts `Core/Vfx/ImpactLook.cs` (tested), counts scaled by the quality budget |
| 5 | SFX, spatial audio | **partial — mix written, PC check pending** | Surface-aware footsteps: `Core/Audio/Footsteps.cs` (tested), `Runtime/Audio/FootstepAudio.cs`. **Mix**: `Core/Audio/AudioMix.cs` (bus tree Master→Music/Ambience/Sfx{Weapons,World,Footsteps}/Ui/Voice, snapshots Explore/Combat/Cinematic/Paused with timed blends, deafen overlay after a nearby blast), `ShotLayers.cs` (near/far/echo layers by distance, speed-of-sound delay, air low-pass, hearing range per weapon class, indoor room slap), `VoiceLimiter.cs` (rate limit, per-sound cap, priority stealing); 20 dotnet tests. `Runtime/Audio/AudioMixDirector.cs` (32-voice pool with low-pass per voice, gains refreshed every frame); SliceFx and FootstepAudio play through it (compiles against the Unity DLLs). Code-driven, no `.mixer` asset (see `AUDIO.md`). Next: PC listens (pause muffle, blast deafen, far shots), PlayMode test; dedicated far/tail recordings Also from the parallel audio branch, kept: step take variation and combat-music hysteresis (6 s calm before leaving combat) in `Core/Audio/AudioRules.cs` (`Variation`, `MusicDirector`; its voice limiter is `VoicePool`), wired into `SliceFx`; ducking/distance rules in `MixRules.cs` (`Ducker`, `ShotDistance`, tested) are not used at runtime since `AudioMixDirector` covers them |
| 6 | Characters + animation | **done (pipeline), PC check pending** | `BlenderPipeline~/characters.py` (SK_Operator: 21 Humanoid-named bones, 2 LODs, 7 in-place loops Idle/Walk/Run/CrouchIdle/CrouchWalk/ProneIdle/Crawl), `rig_pipeline.py` (bone-name normalising, Humanoid map, weight limit, armature FBX with one take per action). Blender tests 20/20 (seamless loops, stride = speed, all vertices weighted). Unity: postprocessor v4 (Humanoid avatar, clip names + loop flags from the manifest), `Editor/Pipeline/CharacterAnimatorBuilder.cs` (Stand/Crouch/Prone 1D blend trees, prefab), `Runtime/Characters/CharacterLocomotion.cs` (speed → blend + playback rate). Placeholder look (procedural); the existing UAL soldier is unchanged |
| 7 | World / environment CGI | **partial — placed in the builder, PC check pending** | Terrain/foliage already in Core (earlier work). **Dressing** (`WORLD.md`): `Core/World/WorldDressing.cs` puts the 5 Blender props where the web props stand — SM_SandbagWall tiled into every sandbag wall, SM_SupplyCrate / SM_SteelDrum / SM_JerseyBarrier fitted to crates, barrels and the gate barriers, SM_BasaltRock (LOD1, instanced) at the ≈300 web rock places. Only the drawing changes: colliders stay the web boxes (multiplayer line of sight unchanged). `Editor/Pipeline/PipelineDressing.cs` + two hooks in `SliceBuilder`; falls back to the web mesh when an FBX is missing. 13 dotnet tests (manifest sizes, exact fill of each box, stretch limits, colliders unchanged). Next: PC look, more environment meshes, rock LODs |
| 8 | Core gameplay systems | existing | weapons/missions/AI in Core (401 earlier tests); no new work this round |
| 9 | Rendering pipeline + optimisation | decided (URP); **quality tiers + dynamic resolution built, no measurements** | `RENDERING.md`: four tiers (LOW–ULTRA) plus AUTO from the device. Each tier sets render scale, shadow distance and cascades, LOD, vegetation distance and shadows, MSAA, anisotropic filtering and the VFX tier. A dynamic-resolution governor holds 60 fps through URP render scale. There is a GRAPHICS row in the pause menu. 11 dotnet tests. Next: PC frame times per tier (`PERFORMANCE_BASELINE.md`), then tune the values |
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

1. PC: open project, Control Center ▸ Asset Pipeline ▸ Import changed → confirm LODGroup + colliders; place props in IslandSlice.
2. PC: walk on sand / wood / concrete in IslandSlice, confirm `FootstepAudio.Played` grows and the surfaces change.
3. PC: Control Center ▸ Asset Pipeline ▸ Import changed → SK_Operator gets a Humanoid avatar (Inspector ▸ Rig ▸ Configure all green) → **Build Animator** → drop `SK_Operator.prefab` in a scene, move it, check walk/run/crouch/prone.
4. PC: Tools ▸ Special Soldier ▸ VFX ▸ Build Blender VFX Prefabs, then Play IslandSlice → Control Center ▸ Performance ▸ "Test effects in front of the camera"; shoot sand / crates / metal; throw a grenade; try each quality button.
5. Phase 4b: first VFX Graph assets (explosion, smoke) on the PC; `VfxBackendRules` then routes large effects to them.
6. Phase 5: AudioMixer + shot distance layers.
7. Phase 9: baseline numbers on the PC, then LOD/culling work driven by them.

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
