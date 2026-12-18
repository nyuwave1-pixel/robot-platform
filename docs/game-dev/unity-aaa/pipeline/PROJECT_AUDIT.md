# PROJECT AUDIT — Unity × Blender pipeline (13-phase request, phase 1)

Written 2026-12-06 by a **cloud session** (Linux container) from the repository files. Builds on
[`../PHASE1_ANALYSIS.md`](../PHASE1_ANALYSIS.md) (FPS systems, 2026-12-04), which this file does not repeat.

## What could and could not be checked here

| Check | Here | How |
|---|---|---|
| Unity version, packages, settings, assemblies | ✅ | `ProjectSettings/*.asset`, `Packages/manifest.json`, `*.asmdef` |
| Core C# (engine-free) + EditMode tests | ✅ ran | `dotnet test "apps/unity-studio/CoreTests~"` → **425 passed, 1 skipped (Live server), 0 failed** |
| Runtime / Editor C# **compiles** against Unity 6000.6.9f1 | ✅ for the new pipeline files | `UnityCompileCheck~` + the editor's own managed DLLs (downloaded, not installed or activated) — `Build succeeded`, warnings as errors |
| Blender scripts | ✅ ran | Blender 5.3 `bpy` module: `BlenderPipeline~/test_pipeline.py` → **13/13 OK** |
| Opening the project, PlayMode, player builds, Profiler | ❌ | Needs the Unity Editor with a licence → PC (`run-batch.ps1`). Both Desktop Commander PCs were **offline** (last seen 52 h / 117 h). |

## Environment

| Item | Value | Source |
|---|---|---|
| Unity | **6000.6.9f1** (8c45277fb9c5) | `ProjectSettings/ProjectVersion.txt`; pinned in `tools/dev-env/versions.json` |
| Unity Hub | not recorded in the repo (PC-only) | — |
| Blender | **5.3** pinned; 5.3.0 `bpy` used here | `tools/dev-env/versions.json`, `bpy.app.version_string` |
| Render pipeline | **URP 17.6.0**, `Assets/Settings/URP_Pipeline.asset` + `URP_Renderer.asset`, Linear colour space | manifest, `ProjectSettings.asset m_ActiveColorSpace: 1` |
| Input | Input System 1.20.2, `activeInputHandler: 2` (Both) | `ProjectSettings.asset` |
| API level | `apiCompatibilityLevel: 6` (.NET Standard 2.1) | `ProjectSettings.asset` |
| Git LFS | installed on this machine; **no files tracked by LFS**. Binaries are marked `binary` in `.gitattributes` and committed directly (scenes 32 MB, UAL FBX 23 MB) | `git lfs ls-files` (empty), `.gitattributes` |
| Blender ↔ Unity exchange before this work | Web game GLB (`apps/special-soldier/src/assets/assets.glb`) copied and imported by glTFast (`StudioBootstrap.ImportAndBuild`); no FBX/LOD/collision convention | `Assets/Editor/StudioBootstrap.cs` |

## Packages (direct)

Installed: `ai.navigation 2.0.17`, `cloud.gltfast 6.21.0`, `inputsystem 1.20.2`, `pipeline 1.0.1`, `render-pipelines.universal 17.6.0`,
`test-framework 1.8.0`, IDE packages. **Not installed**: VFX Graph, Shader Graph as a direct dependency (only indirect via URP),
Animation Rigging, Cinemachine, Addressables, Timeline package. Installing needs the Editor → PC step (Control Center ▸ Overview lists them).

## Code and assemblies

| Assembly | Folder | Files / lines | Engine refs |
|---|---|---|---|
| `SpecialSoldier.Core` | `Assets/Scripts/Core` | 48 / 6 283 (+ new `Pipeline/`, `Audio/`) | **none** (`noEngineReferences`) → testable with dotnet |
| `SpecialSoldier.Runtime` | `Assets/Scripts/Runtime` | 34 / 4 312 | UnityEngine, Input System, URP, AI Navigation |
| `SpecialSoldier.Slice.Editor` | `Assets/Editor/Slice` | scene builders | Editor |
| `SpecialSoldier.Pipeline.Editor` (**new**) | `Assets/Editor/Pipeline` | 4 files | Editor |
| Tests | `Assets/Tests/EditMode` 41 files, `PlayMode` 17 files | — | — |

## Assets (see ASSET_INVENTORY.md)

147 C# files, 24 materials, 8 scenes, 6 FBX, 1 GLB, 5 HDRIs, 20 OGG (new footsteps) + 9 MP3. Largest folders: Scenes 32 MB,
ThirdParty 23 MB (Quaternius UAL), Resources 7.4 MB.

## VFX / SFX today

VFX: `Runtime/SliceFx.cs` (Shuriken built in code), `Core/Vfx/VfxRules.cs` (rules only). No VFX Graph assets.
SFX: `SliceFx` pool of 16 AudioSources, synthesised gun bodies (`Core/SfxSynth.cs`), a few recordings; footsteps were
one gravel set for every surface → **now surface-aware** (`Core/Audio/Footsteps.cs`, `Runtime/Audio/FootstepAudio.cs`).

## Performance

Nothing measured in this audit (no Editor). See PERFORMANCE_BASELINE.md for what exists and the measurement plan.

## Findings that matter for the pipeline

1. Unity 6000.6 **deprecates** `FindObjectsSortMode`, turns `GetInstanceID()` into a compile **error** (CS0619) and has no `UnityStats.batches`;
   the compile check caught all three in the new code before it reached a PC.
2. The Kenney "Impact Sounds" carpet footsteps contain **duplicate files** (2 pairs byte-identical) → not used.
3. Blender's FBX writer stamps a creation time, so an FBX hash changes on every export. Incremental builds therefore key on a
   **recipe hash** (source + scripts + budgets + spec); Unity keys on the FBX hash it last imported.
4. No LFS: new binaries are kept small (5 FBX = 0.8 MB, 20 OGG = 136 kB). Large future art should move to LFS (decision for the user).
