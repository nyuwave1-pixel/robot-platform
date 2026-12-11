# ASSET INVENTORY — apps/unity-studio (2026-12-06)

Counted from the files (`find Assets -type f ! -name '*.meta'`). Licences: `apps/unity-studio/ASSET_LICENSES.md`, registry `ASSET_SOURCE_REGISTRY.json`.

| Type | Count | Where / what |
|---|---|---|
| C# | 147 | Core 48, Runtime 34 (+1 new), Editor 7 (+4 new), tests 41 EditMode + 17 PlayMode, Survival |
| Scenes | 8 | `Assets/Scenes`: IslandSlice, Mission01–05, SoldierImportTest (not in build); Survival scene |
| Materials | 24 | `Assets/Settings/Materials` (Concrete, Crate, Sand, Sea, Paint_* …), Survival materials |
| FBX | 6 | Quaternius UAL (23.8 MB, CC0, animations only); **5 pipeline props (new, 0.8 MB)** |
| GLB | 1 | `Assets/Survival/Models/survival.glb` (the soldier/props GLB is copied in at import time, not committed) |
| HDRI | 5 | Poly Haven 1K skies (CC0) in `Resources/Sky` |
| Audio | 29 | 9 MP3 (gun, explosion, music, 4 gravel steps) + **20 OGG footsteps (new, Kenney CC0)** |
| Terrain layers | 4 | island terrain |
| UI | 2 USS + 1 TSS + 1 TTF | UI Toolkit HUD / menu |

## New pipeline props (Blender → Unity)

Made by `BlenderPipeline~/samples.py` (procedural, no outside assets), processed by `pipeline.py`. Previews: `BlenderPipeline~/previews/*.png` (Cycles CPU).

| Asset | Category | Tris LOD0/1/2/3 | Collision | Size x·y·z (m) |
|---|---|---|---|---|
| SM_SupplyCrate | prop | 180 / 90 / 64 | convex hull (UCX) | 0.91 · 0.92 · 0.94 |
| SM_SteelDrum | prop | 276 / 138 / 68 | convex hull (UCX) | 0.60 · 0.88 · 0.60 |
| SM_BasaltRock | environment | 1280 / 640 / 320 / 128 | mesh (LOD0) | 2.32 · 1.10 · 1.83 (scaled to 1.1 m high) |
| SM_SandbagWall | environment | 1188 / 594 / 296 / 116 | mesh (LOD0) | 2.22 · 0.48 · 0.34 |
| SM_JerseyBarrier | environment | 28 | mesh (LOD0) | 3.00 · 0.81 · 0.60 |

Exact numbers are in `Assets/_Project/Art/Pipeline/pipeline-manifest.json` (checked by `PipelineRulesTests.CommittedManifestPassesEveryRule`).
These props are **not placed in any scene yet** (Control Center ▸ Asset Pipeline ▸ Place, on the PC).

## Blender VFX sources (2026-12-11)

Made by `BlenderPipeline~/vfx.py` (procedural Cycles volumes and meshes, no outside assets) with `python run.py --vfx`.
Sheets: frame 0 top-left, row-major, straight alpha. Checked by `VfxContentTests` (manifest rules, every recipe's sheet and mesh exists, `uses` lists match the recipes both ways).
Prefabs come from `Tools ▸ Special Soldier ▸ VFX ▸ Build Blender VFX Prefabs` on the PC (not built yet, PC 확인 전).

| Flipbook | Sheet | Frames · fps | Blend | PNG |
|---|---|---|---|---|
| T_FX_Explosion | 1024² (8×8 of 128) | 64 · 32 | alpha | 1.7 MB |
| T_FX_Smoke | 1024² (8×8 of 128) | 64 · 16 | alpha | 1.4 MB |
| T_FX_Fire | 1024² (8×8 of 128) | 64 · 24, seamless loop | additive | 1.6 MB |
| T_FX_MuzzleFlash | 512² (2×2 of 256) | 4 random variants | additive | 0.2 MB |
| T_FX_Glow | 128² | 1 | additive | 20 KB |

| FX mesh | Tris | Size x·y·z (m) | Use |
|---|---|---|---|
| FX_ShockwaveRing | 96 | 2.00 · 0.02 · 2.00 | ground ring, scaled by explosion radius |
| FX_DebrisRock | 20 | 0.10 · 0.08 · 0.11 | concrete/dirt debris |
| FX_DebrisMetal | 16 | 0.16 · 0.03 · 0.11 | metal shards |
| FX_DebrisWood | 12 | 0.18 · 0.01 · 0.02 | splinters |
| FX_ShellCasing | 36 | 0.009 · 0.045 · 0.010 | ejected casing |
| FX_MuzzleCone | 6 | 0.18 · 0.35 · 0.16 | 3 crossed quads along the barrel |

Exact numbers: `Assets/_Project/Art/VFX/vfx-manifest.json` and `Assets/_Project/Art/Pipeline/pipeline-manifest.json`.
