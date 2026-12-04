---
name: weapon-system
description: Add or change a gun in the Unity FPS: WeaponDefinition ScriptableObject, weapon category, fire modes, magazine and reload, damage/range/recoil/spread/ADS profiles, attachments — without rewriting core systems.
---

# Weapon system (data-driven)

## Types (namespace `SpecialSoldier.Core.Weapons`, folder `Assets/Scripts/Core/Weapons/`)
- `WeaponCategory` — AssaultRifle, SubmachineGun, SniperRifle, Shotgun, LightMachineGun, Pistol, DesignatedMarksmanRifle (+ others the web table has).
- `WeaponDefinitionData` — id, name, category, fire modes, magazine, reserve, reload (and shell-by-shell flag), fire rate, plus profiles:
  `DamageProfile` (damage per projectile, pellets, body multipliers, falloff start/end, min multiplier), `RecoilProfile` (camera kick, pattern, recovery,
  weapon kick), `SpreadProfile` (hip, ADS, bloom, movement/jump/crouch modifiers), `AdsProfile` (time, zoom/FOV, scope).
- `WeaponDefinitions` — built-in set made from `WeaponTable` (generated from the web game), so the Unity numbers match the web game.
- `RecoilModel`, `SpreadModel` — pure maths driven by the profiles.

Runtime: `Assets/Scripts/Runtime/Weapons/WeaponDefinition.cs` (`SpecialSoldier` namespace) — a ScriptableObject that holds a
`WeaponDefinitionData` plus Unity references: model prefab (viewmodel / world model), animator controller, audio clips, VFX ids (muzzle, shell,
tracer), attachment slots.

## Balance source of truth
`apps/special-soldier/src/config/weapons.js` → `node apps/unity-studio/Tools~/gen-core-data.mjs` → `Core/WeaponTable.g.cs` + `BalanceFixture.g.cs`.
Changing damage/rpm/mag for an existing web weapon: change the web file and regenerate; never edit `.g.cs`. Unity-only weapons may live only in
ScriptableObjects, but must pass the same validation.

## Adding a weapon (no new code)
1. Create the asset: Project window → Create → the menu entry declared by `WeaponDefinition`'s `[CreateAssetMenu]` (PC), or copy an existing one.
2. Fill id (lowercase, unique), category, modes, mag, reload, rpm and the four profiles. Start from the category defaults.
3. Assign viewmodel prefab, animator controller, audio set, VFX ids. Missing refs must fall back gracefully (log once, no exception).
4. Add it to a loadout (`WeaponController.loadout` or the loadout data) and run the validation test.

## Validation rules (enforce in Core, test them)
- `Rpm > 0`, `Mag >= 1`, `Reload > 0`, `Pellets >= 1`, `RangeStart <= RangeEnd`, `0 < MinMul <= 1`, at least one fire mode.
- ADS zoom ≥ 1; scope weapons have zoom > 2 (guidance).
- Category limits (guidance, flag outliers): pistols mag ≤ 20; shotguns pellets > 1; snipers rpm ≤ 90.

## Category starting points (guidance only — real numbers come from the web table)
| Category | Modes | Feel |
|---|---|---|
| AR | auto/semi(/burst) | balanced, 600–900 rpm, moderate vertical recoil |
| SMG | auto | high rpm, low damage, short range, fast ADS |
| DMR | semi | high damage, slower ADS, strong single kick |
| Sniper | semi/bolt | one-shot head, long ADS, scope, slow cycle |
| Shotgun | semi (pump) | pellets, shell reload, short range |
| LMG | auto | large mag, long reload, heavy start recoil that settles |
| Pistol | semi | fast swap, low recoil |

## Done means
- [ ] Definition passes validation tests (`dotnet test "apps/unity-studio/CoreTests~"`).
- [ ] `BalanceParityTests` still green (web parity).
- [ ] On PC: asset created, weapon fires/reloads/switches in the slice, PlayMode result recorded.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
