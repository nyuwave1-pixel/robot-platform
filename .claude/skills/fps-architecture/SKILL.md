---
name: fps-architecture
description: Plan or review the structure of the Unity FPS (apps/unity-studio): where a new system's code goes (Core/Runtime/Editor), how weapon, animation, VFX, audio and network layers talk through events, and how a feature is staged between cloud-verifiable and PC-only work.
---

# FPS architecture

## Layers
| Layer | Folder / asmdef | Contains | Verified by |
|---|---|---|---|
| Rules | `Assets/Scripts/Core` / `SpecialSoldier.Core` | weapon state, ballistics, recoil/spread models, health, AI brain, mode rules | dotnet EditMode tests |
| Data | `Core/Weapons` (plain C#) + `Runtime/Weapons/WeaponDefinition.cs` (ScriptableObject) | stats and profiles, Unity refs | Core tests + PC asset check |
| Presentation | `Assets/Scripts/Runtime` / `SpecialSoldier.Runtime` | input, motor, viewmodel, VFX, audio, HUD | PlayMode on PC |
| Tools | `Assets/Editor` (`SpecialSoldier.Slice.Editor`, `StudioBootstrap`) | scene builders, batch steps, inspectors | PC batch run |
| Network authority | `apps/special-soldier/src/net/authority.js` + `server/mp-server.mjs` | hits, damage, score, props | `node --test`, `node tests/mp.mjs` |

Dependencies point one way: Runtime → Core, Editor → Runtime/Core. Core never references Runtime or UnityEngine.

## Event flow for one shot
1. Input (`WeaponController.Update`) → `WeaponState.Tick(dt, trigger)` returns shots this frame (Core).
2. For each shot: `SpreadModel` gives the cone, `RecoilModel` gives camera kick + weapon kick (Core).
3. Runtime raycasts, then raises a local `WeaponFired`/`ShotHit` event.
4. Subscribers: VFX manager (muzzle, tracer, impact by surface), audio (layers by distance), HUD (hit marker), network (claim to the authority).
5. Authority answers with `dmg`/`kill` events; HUD and health change only from those in multiplayer.

Keep subscribers independent: removing audio must not break VFX. Prefer C# events or a small static event hub in Runtime over `FindObjectOfType`.

## Staging a feature
1. Write the rule in Core with tests (cloud).
2. Add data fields (profiles / ScriptableObject) with defaults that reproduce today's behaviour (no gameplay change by accident).
3. Wire Runtime behind the data; keep old code paths until the PC run confirms.
4. Ask the PC session for: compile, PlayMode, screenshot, frame time.
5. Update `PHASE1_ANALYSIS.md` §8 roadmap status.

## Naming
- Namespaces: `SpecialSoldier.Core`, `SpecialSoldier.Core.Weapons`, `SpecialSoldier` (Runtime), `SpecialSoldier.EditorTools`.
- Generated files end in `.g.cs` and say which tool generated them; never edit by hand.

## Done means
- [ ] Code placed in the right layer; Core still compiles under `CoreTests~` (C# 9, warnings as errors).
- [ ] Event contract written down (who raises, who listens).
- [ ] dotnet tests pass (paste the result line).
- [ ] PC checks requested or recorded; nothing Editor-side reported as verified without a log.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
