---
name: fps-character-animation
description: Work on third-person/full-body soldier animation in the Unity FPS: locomotion, crouch/prone/slide/vault/jump/landing, reload/swap on the body, directional hit reactions, death and respawn, and consistency between hit results and animation.
---

# Character (third-person) animation

Today: `Runtime/SoldierAnimator.cs` — Quaternius UAL CC0 mannequin Animator (`Soldier.controller`, built by `Editor/Slice/SoldierAnimBuilder.cs`)
with Speed/Crouch/Dead/Hit/HitHead, retargeted onto the web soldier joints; procedural fallback `Core/SoldierPose.cs` (web parity fixture).

## Separation
- First-person: the local player sees only the viewmodel + camera effects (head bob, landing dip, hit flinch on camera).
- Third-person: remote players, AI, spectators, kill cam use the full body. Local body can be rendered as shadows-only.

## Locomotion
- 2D blend tree (forward/strafe speed) for Walk/Run, Sprint separate; crouch layer; prone and slide as states with entry/exit clips.
- Upper body aim: pitch via a spine aim offset (or Animation Rigging Multi-Aim when installed — PC step) so remote players visibly aim where they shoot.
- Feet: optional foot IK on slopes (PC; cost measured).

## Actions
Reload/Swap/Fire on an upper-body avatar mask layer; triggered by the same events as the viewmodel (local) or network events (remote).

## Hit reactions
- Direction from the damage source relative to the body (front/back/left/right) + part (head/torso/limb) → choose clip; additive so movement continues.
- In multiplayer, reactions play on the authority's `dmg` event (which includes the source position `fx/fz`), so animation never contradicts the hit result.
- Death: clip or ragdoll (pooled); respawn: hide → reset pose → spawn protection visual (2 s, matches `SPAWN_PROTECT_S`).

## Clips
Licensed sources only (UAL CC0 has 43 motions, 9 used). Missing clips (prone, slide, vault): CC0 search first via `free-asset-pipeline`,
else procedural/Blender.

## Testing
- Core: hit direction classification (angle → front/back/left/right), state rules (can't slide while crouched-still, etc.).
- PC: `SoldierAnimTests` PlayMode pattern; screenshots of each reaction direction.

## Done means
- [ ] Rules tested in Core; clip licences recorded.
- [ ] PC PlayMode pass and screenshots, or PC 확인 전.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
