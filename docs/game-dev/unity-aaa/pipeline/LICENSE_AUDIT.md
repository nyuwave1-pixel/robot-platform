# LICENSE AUDIT (phase 2 research, 2026-12-06)

Each repository was shallow-cloned at the commit recorded in `apps/unity-studio/ASSET_SOURCE_REGISTRY.json` and its LICENSE
file read in full. Star counts are **not** recorded: the GitHub API was not reachable from this session (only git and raw files).

| Repository | Last commit | Licence (as read) | Decision | Commercial use |
|---|---|---|---|---|
| Unity-Technologies/VisualEffectGraph-Samples | 2024-11-19 | Unity Companion License (+ Kenney CC0 kits) | reference only | only inside Unity projects |
| keijiro/VfxGraphAssets | 2025-12-04 | Unlicense (public domain) | **approved** (after VFX Graph is installed) | yes |
| Unity-Technologies/SpaceshipDemo | 2025-10-24 | Unity Companion License + Third Party Notices | reference only (HDRP) | only inside Unity projects |
| MarsalekDesmotes/OPENSOURCE-UNITY | 2020-05-29 | Unlicense (the list) | reference only (index; stale) | per linked project |
| mrven/Blender-Asset-Creation-Toolset | 2026-07-29 | GPL-3.0 | tool only (no code copied) | outputs yes; code would be GPL |
| gchibeni/OptiFlow | 2026-09-06 | GPL-3.0 | tool only | outputs yes; code would be GPL |
| soyturkardaburak/3d-asset-automation-toolkit | 2026-08-20 | MIT | reference only (design compared, nothing copied) | yes |
| maximilianfeix/plinkfx | 2026-11-15 | MIT (code), CC0 (sounds) | **approved** (not imported yet) | yes |
| TMHSDigital/Free-Game-Dev-Assets | 2026-12-05 | CC0 (catalogue data) | reference only (index of 464 sources) | per linked source |
| OmniTender-Systems/game-audio-assets | 2026-07-13 | MIT (scripts), CC0 (vendored Kenney packs) | **approved**: Kenney Impact Sounds footsteps imported | yes |

## Policy (enforced by `Core/Pipeline/LicenseRegistry.cs` + `PipelineRulesTests.RegistryFollowsThePolicy`)

- Ship: CC0-1.0, Unlicense, MIT, BSD-2/3, Apache-2.0, Zlib, CC-BY-4.0 (credit).
- Unity Companion License: at most "conditional" (Unity builds only); never plain "approved".
- GPL/AGPL: tool-only or reference-only; never in the build or copied into the repo.
- Non-commercial (CC-BY-NC*), no licence, unknown: never.
- Every entry records the exact 40-char commit that was read.

## Imported this round

| Files | Source | Licence | Check |
|---|---|---|---|
| 20 × `footstep_{concrete,grass,snow,wood}_00N.ogg` + `License-Kenney.txt` | Kenney Impact Sounds 1.0 via OmniTender-Systems/game-audio-assets @ `378269191f42` | CC0 1.0 | SHA-256 per file in `Tools~/fetch-kenney-footsteps.mjs` |

The carpet set (5 files) was **not** imported: `footstep_carpet_001 == _002` and `_003 == _004` byte for byte.
Ledger rows: `apps/unity-studio/ASSET_LICENSES.md`; notices: `apps/unity-studio/THIRD_PARTY_NOTICES.md`.
