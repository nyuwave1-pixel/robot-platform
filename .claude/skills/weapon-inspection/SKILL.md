---
name: weapon-inspection
description: Add or review the weapon inspect action and the weapon inspection/preview tooling in the Unity FPS (inspect animation, camera framing, attachment and skin preview, editor preview of weapon assets).
---

# Weapon inspection

## In game: inspect action
- Key: hold/press `F` (configurable); allowed only in Idle/Walk, not while firing, reloading, ADS or sprinting.
- Any fire/ADS/reload/swap input cancels inspect immediately (blend out ≤ 0.1 s) — inspect must never cost a fight.
- Per weapon: `InspectClip` in the animation profile; fallback to a procedural rotate (yaw 35°, roll 20° over 1.5 s) when missing.
- Viewmodel FOV and depth of field stay unchanged; don't blur the world in multiplayer.
- Inspect is cosmetic: never networked as an action (optionally an emote event later).

## Cosmetics
Skins/charms are cosmetic-only items sold for portal points (PP) per `docs/game-dev/PORTAL_ECONOMY.md`; inspect is where they are shown.
No stat changes from cosmetics (test: definition stats identical with and without skin).

## Editor preview (part of the FPS VFX Studio window, Phase 15)
- Load a `WeaponDefinition`, spawn its viewmodel in a preview scene/render texture, orbit camera, play states (idle, fire, reload, inspect).
- Show sockets (Muzzle, Eject, GripL/R) as gizmos and validate them (missing socket → warning).
- Show the data summary: category, modes, rpm, mag, reload, recoil profile chart (pattern points), spread by state.

## Validation checklist (prefab inspection)
- [ ] Sockets present and named exactly; Muzzle forward = +Z.
- [ ] Scale 1 unit = 1 m; pivot at the grip.
- [ ] LODs on the world model (not on the viewmodel).
- [ ] Materials URP Lit/Simple Lit; no runtime shader keyword toggling.
- [ ] Audio and VFX ids resolve in the registries.

## Done means
- [ ] Cancel rules covered by Core tests (state rules).
- [ ] PC: inspect plays for each category or falls back; screenshots recorded.
- [ ] Editor preview opens without errors on PC (console clean).

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
