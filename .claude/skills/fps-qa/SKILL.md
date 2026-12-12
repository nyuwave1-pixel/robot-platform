---
name: fps-qa
description: Plan, run and report QA for the Unity FPS: EditMode tests via dotnet, PlayMode/build checks on the PC, web multiplayer tests, regression and performance checks, with exact results and honest gaps.
---

# FPS QA

## Where each test runs
| Suite | Command | Where |
|---|---|---|
| Core + EditMode | `dotnet test "apps/unity-studio/CoreTests~"` (C# 9, warnings as errors) | cloud or PC |
| Unity EditMode (in Editor) | `run-batch.ps1` step `tests` | PC |
| PlayMode | `run-batch.ps1` (after EditMode) | PC |
| Windows / WebGL build | `run-batch.ps1` (`-WebGL` for browser) | PC |
| Authority unit | `cd apps/special-soldier && npm test` | cloud |
| Multiplayer browsers | `node tests/mp.mjs` (ws), `MP=supabase node tests/mp.mjs` | cloud (Supabase needs internet) |
| Web e2e | `npm run build && node tests/e2e.mjs` | cloud |

Last recorded Unity results live in `docs/game-dev/UNITY_SETUP.md` (latest PC run, 2026-12-04: EditMode 351/351, PlayMode 40/42 with 2 skipped, 0 failed, WebGL 23.0 MB).

## Test matrix for FPS features
Fire, ammo decrement, reload (tactical/empty/shell), weapon switch, ADS, recoil (pattern/limits/recovery), spread by state, hit detection
(parts, falloff), ballistics/collision, surface impacts, explosions, VFX end (pool returns, no leaks), animation blending, network sync
(claims accepted/rejected, duplicates), latency (50/100/200 ms), frame time, memory.
For each: a Core test where the rule can be pure; a PlayMode test where it needs the scene; a manual PC check only when neither works (write steps).

## Writing tests
- Core tests in `Assets/Tests/EditMode/*Tests.cs` (namespace `SpecialSoldier.Core.Tests`), NUnit 3, no UnityEngine (or guard with `#if UNITY_5_3_OR_NEWER`).
- PlayMode tests: drive the player through code (the PC sessions do this for mouse-look limits), use `WaitForSeconds` sparingly, assert state not pixels.
- Fixtures generated from the web game end in `.g.cs` (regenerate, don't edit).

## Reporting
- Paste exact result lines (e.g. `Passed! - Failed: 0, Passed: 351`). List skipped tests and why.
- State what was **not** run (PC-only suites) as "PC 확인 전". Never infer a pass.
- Record PC results with date and commit in `docs/game-dev/UNITY_SETUP.md`; cloud results in the PR/commit message.

## Done means
- [ ] New feature has tests at the right level and they pass where they can run.
- [ ] Regression suites run (dotnet + affected web tests).
- [ ] Gaps listed explicitly.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
