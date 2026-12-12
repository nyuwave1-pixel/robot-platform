# TECH STACK — decisions and reasons (2026-12-06)

Rule from the request: keep the existing project's structure and compatibility first; pick sensible defaults for small things.

| Area | Choice | Why (and what was not chosen) |
|---|---|---|
| Engine | Unity **6000.6.9f1** (existing) | Pinned in `tools/dev-env/versions.json`; changing versions mid-project risks every scene. |
| Render pipeline | **URP 17.6** (existing) | Already set up, Windows + WebGL builds; HDRP would drop WebGL and the BIT PARK in-browser build. HDRP samples (Spaceship, VFX Graph samples) are studied only. |
| DCC | **Blender 5.3** (pinned) | Same version as the web game's asset build (`apps/special-soldier/tools/blender`). |
| Blender automation | Python `bpy` scripts in `apps/unity-studio/BlenderPipeline~/` | Runs with the Blender binary (`BLENDER_EXE`) **or** `pip install bpy==5.3.0` (headless, CI, cloud). Written from scratch; GPL add-ons (ACT, OptiFlow) are artist tools only. |
| Exchange format | **FBX** for Unity (+ optional GLB) | Unity builds LODGroups from `_LOD<n>` names and the convention for `UCX_` hulls is well known; the existing glTFast path stays for the web GLB. |
| Units / axes | metres, Blender Z-up → Unity Y-up baked (`bake_space_transform`, `bakeAxisConversion`) | Import scale 1, rotation 0 (tested by re-import in `test_pipeline.py`). |
| Naming | `SM_` static, `SK_` skinned, `FX_` effect mesh, `M_` material, `UCX_` collision, `_LOD<n>` | Industry-standard prefixes, checked in Python and C#. |
| Budgets | `BlenderPipeline~/budgets.json` = `Core/Pipeline/AssetRules.cs` | One table, parity test fails on drift. |
| Reimport | hash-based (`ImportPlanner`) | Only changed FBX are reimported; recipe hash on the Blender side skips unchanged builds. |
| Gameplay rules | engine-free **Core** + dotnet tests (existing pattern) | Everything testable without Unity lives in Core; MonoBehaviours stay thin. |
| Data | ScriptableObjects for authored data (existing `WeaponDefinition`) | ECS/DOTS only when a measured hot path needs it (not yet). |
| Audio | Unity AudioSource + pooling (existing); recorded CC0 + synthesised | FMOD/Wwise not installed; licence + install cost not justified yet. |
| VFX | Shuriken now, **VFX Graph** after the package is installed on the PC | `keijiro/VfxGraphAssets` (Unlicense) approved for then. |
| Compile check without a licence | `UnityCompileCheck~` + editor managed DLLs | Catches API errors (Unity 6000.6 deprecations) before a PC session. |
| Large binaries | committed directly (no LFS today) | Decision left to the user before adding big art (LFS quota on GitHub). |
