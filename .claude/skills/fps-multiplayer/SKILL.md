---
name: fps-multiplayer
description: Design or implement multiplayer for the Unity FPS: choose and use the transport, reuse the existing server-authoritative web Authority and mp-server protocol, client prediction/reconciliation, lag compensation, event de-duplication, and competitive match flow.
---

# FPS multiplayer

## What exists
- Web game: `apps/special-soldier/src/net/authority.js` (pure JS rules) runs in a browser host (Supabase Realtime) or in
  `server/mp-server.mjs` (WebSocket, 50 ms tick, one snapshot per tick, up to 15v15). Modes: duel, TDM. Claims: `hit`, `nade`, `boom`, `prop`.
  Events: `start`, `spawn`, `dmg`, `kill`, `boom`, `prop`, `end`, `roster`, `reject`, `left`, `full`. Lag compensation via 0.6 s position history,
  terrain + box line of sight (`src/net/colliders.json`).
- Unity: none.

## Recommended path (confirm with the user)
Unity client speaks the same JSON protocol to `mp-server.mjs` (`System.Net.WebSockets.ClientWebSocket` on desktop; WebGL needs a jslib socket bridge).
Benefits: one authority, one anti-cheat surface, cross-play with the web game. Alternative: Netcode for GameObjects + Unity dedicated server
(rewrite rules in C#; only if the user wants a Unity-only stack).

## Client model
- Local player: fully predicted movement; send state ~20 Hz (`st` messages: position, yaw, pitch, stance, weapon, alive, shots).
- Remote players: interpolate 100–150 ms behind (buffer like `mp.js` `ingest`/`updateRemotes`), extrapolate ≤ 25%.
- Shooting: local raycast against remote hitboxes for feedback; send a hit claim with shooter position, eye, impact point; the authority
  re-checks (history window, body column, line of sight, damage/rate caps) and emits `dmg`/`kill`.
- Health, ammo-in-match, score and kills change only from authority events.

## Reconciliation and duplicates
- Each claim carries an id (grenades) or is idempotent (props: first claim wins, repeats ignored). Keep that pattern for new events.
- On a `reject`, roll back optimistic UI only (e.g. remove the faint hit tick); never re-send automatically.
- Server corrections of position (anti-teleport) snap with a short blend (≤ 0.1 s).

## Match flow
Lobby (teams, mode, leader starts) → `start` (clients reset world, props restored) → spawns → live → `end` (board) → reset to lobby.
New modes (FFA, S&D, Domination, CTF, Elimination, Training, Custom) are authority rules first (`fps-qa` tests), UI second.

## Testing
- `cd apps/special-soldier && npm test` (authority unit tests), `node tests/mp.mjs` (two headless browsers over the dedicated server),
  `MP=supabase node tests/mp.mjs` (needs internet), `node tests/mp-load.mjs`.
- Unity client: PC PlayMode with a local `mp-server.mjs`; simulate latency (delay queue in the transport) 50/100/200 ms.

## Done means
- [ ] Protocol table updated (new messages, fields, who sends).
- [ ] Authority tests for each new rule; mp browser test green.
- [ ] Unity client evidence from PC, or PC 확인 전.

## Shared ground rules
- Project: `apps/unity-studio` (Unity 6000.6.9f1, URP 17.6, Input System only). Facts: `docs/game-dev/unity-aaa/PHASE1_ANALYSIS.md`.
- Rules and maths → `Assets/Scripts/Core` (asmdef `SpecialSoldier.Core`, `noEngineReferences: true`, C# 9, no `UnityEngine`).
  Tested without Unity: `dotnet test "apps/unity-studio/CoreTests~"`. MonoBehaviours → `Assets/Scripts/Runtime` (`SpecialSoldier.Runtime`).
  Editor tools → `Assets/Editor`. Tests → `Assets/Tests/EditMode` (also compiled by CoreTests~) and `Assets/Tests/PlayMode` (PC only).
- Claim files in `docs/game-dev/STUDIO_HUB.md` "작업 중" first. Assets only through the `free-asset-pipeline` skill.
- Anything that needs the Unity Editor (Runtime compile, PlayMode, builds, profiling, package installs) is **PC 확인 전** until the PC
  session runs `apps/unity-studio/run-batch.ps1` and records results in `docs/game-dev/UNITY_SETUP.md`.
