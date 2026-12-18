# Third-party notices — SPECIAL SOLDIER Unity Studio

Everything outside this repository's own code and art that ships in a Unity build, or that was studied for it.
The machine-readable list with licence policy is `ASSET_SOURCE_REGISTRY.json` (checked by `PipelineRulesTests`);
per-file ledger: `ASSET_LICENSES.md`. Assets shared with the web game: `apps/special-soldier/docs/ASSET_LICENSES.md`.

## Shipped in the build

| Registry id | What | Author | Licence | Notice |
|---|---|---|---|---|
| `kenney-impact-sounds` | 20 footstep recordings (`Assets/Resources/Audio/Footsteps/`) | Kenney (www.kenney.nl) | CC0 1.0 | Not required. Credited: "Footstep sounds by Kenney (kenney.nl), CC0." |
| — | Quaternius Universal Animation Library (see `ASSET_LICENSES.md`) | Quaternius | CC0 1.0 | Not required. Credited: "Animations by Quaternius, CC0." |
| — | Poly Haven HDRI skies (see `ASSET_LICENSES.md`) | Poly Haven | CC0 1.0 | Not required. |

## Studied, nothing copied

| Registry id | Licence | Why only studied |
|---|---|---|
| `unity-vfxgraph-samples` | Unity Companion License | VFX Graph technique reference; HDRP-centred; copying would need its third-party notice review |
| `unity-spaceship-demo` | Unity Companion License | HDRP project; we use URP |
| `asset-automation-toolkit` | MIT | Compared pipeline design; `BlenderPipeline~` was written from scratch |
| `opensource-unity-list`, `free-game-dev-assets` | Unlicense / CC0 | Indexes: each linked project has its own licence |

## Tools artists may install (never copied into the repo)

| Registry id | Licence |
|---|---|
| `blender-act` (Blender Asset Creation Toolset) | GPL-3.0 |
| `optiflow` | GPL-3.0 |

## Approved, not imported yet

| Registry id | Licence | Planned use |
|---|---|---|
| `keijiro-vfxgraphassets` | Unlicense | VFX Graph subgraphs once `com.unity.visualeffectgraph` is installed (PC) |
| `plinkfx` | MIT (code) / CC0 (sounds) | UI sounds |
