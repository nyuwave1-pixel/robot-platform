---
name: fps-audio
description: Design or implement FPS audio in the Unity project: per-weapon fire layers (near, far, tail), indoor/outdoor, distance filtering, reflections, shells, reloads, explosions, hits, footsteps, ambience, spatial audio and sync with VFX.
---

# FPS audio

Today: `Runtime/SliceFx.cs` (16 AudioSources, linear rolloff 4–140 m, no doppler), synthesized sounds `Core/SfxSynth.cs`
(per-class gunshot profiles, reload, click, hit, kill, hurt, whiz, explosion body), recordings in `Resources/Audio` (CC0/Freesound per ledger),
stealth/combat music crossfade. FMOD is not used; stay on Unity Audio unless the user approves FMOD.

## Weapon fire layers
| Layer | When | Notes |
|---|---|---|
| Mechanical/close | shooter is local or < 15 m | trigger/bolt click, punchy transient |
| Body | always | per-class profile (`SfxSynth.ShotProfiles`) or recording |
| Distant | > 60 m | low-passed, delayed by distance / 343 m/s, quieter |
| Tail | outdoor vs indoor | outdoor: long slapback/echo; indoor: short dense reverb |
Crossfade layers by distance; local player's shot is 2D-ish (spatial blend 0.2–0.4), remote shots fully 3D.

## Environment
- Indoor/outdoor: trigger volumes or a raycast-up test at the listener and source; choose tail and reverb zone (`AudioReverbZone` or mixer snapshot).
- Occlusion: one raycast source → listener at 10 Hz for loud sources; occluded → low-pass + −6 dB.
- Reflections: approximate with tails/reverb, not ray tracing.

## Voice management
Priorities: local weapon > nearby shots/explosions > footsteps (enemies) > shells > ambience. Cap 32 voices (raise pool from 16 when needed),
steal the quietest/farthest. Footsteps of enemies must stay audible (competitive fairness).

## Sync with VFX
Fire, explosion and impact sounds are triggered from the same event as their VFX in the same frame (same call site), distance delay only for far sounds.
Reload sounds from animation events (MagOut/MagIn), not timers.

## Assets
Recordings only through the licence gate; prefer CC0. Synth recipes are code (no licence issue) and are unit-tested (`SfxSynthTests`).

## Done means
- [ ] Layer selection and distance-delay rules tested in Core.
- [ ] PC: listening notes for near/far/indoor/outdoor per weapon class; voice count under load (Profiler Audio) recorded.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
