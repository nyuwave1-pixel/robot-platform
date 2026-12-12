---
name: server-authoritative-combat
description: Implement or review server-authoritative combat for the FPS: hit claims with lag compensation, damage and ammo/grenade validation, fire-rate and distance limits, prop/explosion authority, events vs visuals, and rejection handling.
---

# Server-authoritative combat

The authority (`apps/special-soldier/src/net/authority.js`; host browser or `server/mp-server.mjs`) is the only code that changes health,
deaths, scores, grenades, broken props. Clients send claims; the authority answers with events.

## Existing checks (keep and extend)
- Hit: phase live, shooter alive, target alive, other team, not spawn-protected (2 s), damage cap (300/hit), DPS cap (1600/s),
  shooter drift (claimed position vs last reported ≤ 9 m), range ≤ 950 m, impact point inside the target's body column at one of its positions
  within the last 0.6 s (lag compensation), eye→impact not under terrain, not through static boxes (`colliders.json`, cells 16 m, boxes shrunk 0.15 m).
- Grenades: registered on throw (2 per life), boom must reference a known id, within 12 s real time and 55 m of the throw; blast damage
  computed by the authority (radius 7.5, 170 dmg, cover ×0.25, self ×0.6, no friendly fire).
- Props: index must be a known destructible; first claim wins, repeats ignored silently; ≤ 12 claims/s; ≤ 320 m from the claimant; explosive props
  deal authority blast damage credited to the claimant.

## Missing checks to add (when building Unity MP / new weapons)
- **Fire rate & ammo**: count accepted hits per weapon vs `rpm` and magazine/reload timing (needs the weapon id in claims + server weapon table —
  the same generated data the Unity table uses).
- **Movement plausibility**: speed between state reports ≤ sprint speed × 1.3 + fall speed; teleports rejected and corrected.
- **Shot direction**: angle between eye→impact and the reported view direction ≤ spread cone + tolerance.
- **Replay/duplicates**: per-claim sequence numbers per player; drop old/duplicate sequence numbers.

## Rules of thumb
- A rejected claim emits `reject` with a reason to that player only; count rejections (`rejected`), never kick on one rejection.
- Authority code stays pure (no DOM/three.js/Unity) so it is unit-testable and runnable on the server.
- Visual effects are never authoritative and never sent; events carry minimal data (ids, positions rounded to 0.01 m).

## Tests
Unit (`apps/special-soldier/tests/mp-authority.test.mjs`): one test per check, with a forged claim that must be rejected and a legal one accepted.
Integration: `node tests/mp.mjs` forged hit beside the target, through a wall, grenade, props.

## Done means
- [ ] Every new claim type has: validation list, rejection reasons, duplicate rule, tests (unit + integration).
- [ ] `npm test` and `node tests/mp.mjs` result lines pasted.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
