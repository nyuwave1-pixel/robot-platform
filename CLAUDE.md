# robot-platform

## 3D assets (all games)

- One library for every game: `asset-library/registry.json` (IDs `BP-<CAT>-000001`), CLI `node tools/asset3d/cli.mjs help`,
  browser page `node tools/asset3d/serve.mjs` → http://127.0.0.1:5320/asset-library/. Start at `docs/3d/ASSET_PIPELINE.md`.
- New 3D need, in this order (`docs/3d/NEW_GAME_CHECKLIST.md`): 1 search the library → 2 reuse (`link`) → 3 free sources (`find`/`get`)
  → 4 licence check (`decide`; NC, ND-when-modified and GPL are excluded, no proof = quarantine) → 5 propose Tripo generation with a cost
  estimate (paid API account only; the key lives only in server env, never in clients or git) → 6 Blender `process --profile` (problems must be 0)
  → 7 engine (GLB web / FBX Unity) → 8 animations and VFX → 9 in-game screenshot + measured performance → 10 a named person runs
  `approve --by`, then `catalog`, `credits --write`, `validate`.
- Never approve an asset on the user's behalf. Do not move existing game asset files; the registry points at them and checks their hash.
- One profile file `tools/asset3d/profiles.json` (Blender, CLI and Unity read it); one catalog `asset-library/catalog.json` (games and the Unity
  `BITPARK >` menu use only `"shippable": true`). Tripo: `cli.mjs tripo estimate` / `tripo text --plan paid|free [--dry-run]`.
- Tests: `node --test tools/asset3d/test/*.test.mjs`, `python3 tools/asset3d/blender/test_process.py`, `node tools/asset3d/cli.mjs validate`.
- On main the game folders (apps/special-soldier, apps/game-lab, apps/unity-studio) are not merged yet: validate reports their 16 assets
  as warnings, not errors.
