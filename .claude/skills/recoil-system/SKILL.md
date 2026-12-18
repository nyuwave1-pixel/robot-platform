---
name: recoil-system
description: Implement or tune weapon recoil in the Unity FPS: per-weapon RecoilProfile, recoil pattern, camera kick vs weapon (viewmodel) kick, recovery, ADS/crouch modifiers, and server-safe separation.
---

# Recoil system

## Two channels
| Channel | Moves | Affects bullets | Lives in |
|---|---|---|---|
| Camera recoil | view pitch/yaw (aim point) | **yes** — next shots go where the camera points | `RecoilModel` (Core) → `PlayerMotor` pitch/yaw |
| Weapon kick | viewmodel position/rotation only | no | `RecoilModel` output → viewmodel spring (Runtime) |
Today only camera recoil exists (`PlayerMotor.AddRecoil` + `_recoilDebt` recovery at 8×/s, horizontal random ±RecoilH/2).

## RecoilProfile fields (guidance)
- `Vertical`, `Horizontal` (degrees per shot, from web `recoilV`/`recoilH`), `Pattern` (optional list of (x, y) per shot index — learnable sprays),
  `PatternScale`, `RandomJitter` (degrees), `FirstShotMultiplier` (e.g. 1.2–1.6 for DMR/sniper feel), `MaxClimb` (cap of accumulated pitch),
  `RecoveryRate` (per second, today 8), `RecoveryDelay` (s after last shot before recovery, 0.05–0.15), `AdsMultiplier` (today 0.55),
  `CrouchMultiplier` (0.8–0.9), weapon kick: `KickBack` (m), `KickUp` (deg), `KickReturn` (spring stiffness), `KickDamping`.

## RecoilModel (Core, deterministic)
- Input: profile, shot index in the current spray, aiming, crouched, a seeded random (no `System.Random` dependency for tests that compare
  sequences across platforms — inject the source).
- Output per shot: `(camPitch, camYaw)` and `(kickBack, kickUp, kickRoll)`.
- `Recover(dt)` returns how much camera pitch to give back; never recovers more than was added (no aim drifting below the start point).
- Spray index resets after `RecoveryDelay + 1/rpm*2` without firing.

## Patterns
- Make patterns learnable: first 5–10 shots mostly vertical, then a weapon-specific drift; jitter small (≤ 25% of pattern step).
- Shotguns/snipers: single strong kick, no pattern. LMG: heavy first shots, then settles (pattern magnitude decreasing).
- Unique per weapon, authored as data — do not copy published patterns from commercial games.

## Multiplayer
Recoil is client-side feel. The server validates shot direction plausibility (angle change per shot limit) but does not simulate recoil.
Never trust a client-sent "no recoil" — the server only sees hit claims, and its checks (line of sight, rate, history) stay the same.

## Tests (Core)
- Sum of camera pitch over a full magazine ≤ `MaxClimb`.
- ADS < hip, crouch < stand for the same shot index.
- Recovery returns to start ±0.01° after enough time and never overshoots.
- Same seed → same sequence.

## Done means
- [ ] Profile values for every built-in weapon (defaults reproduce today's behaviour: V = recoilV, H = ±recoilH/2, ADS 0.55, recovery 8/s).
- [ ] Tests above green in dotnet.
- [ ] PC: spray pattern screenshots per category, and confirmation that the viewmodel kick doesn't move the crosshair.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
