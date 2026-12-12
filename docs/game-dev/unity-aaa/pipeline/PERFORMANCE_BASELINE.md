# PERFORMANCE BASELINE

**No frame-time numbers yet.** This session had no Unity Editor, so nothing was profiled. Numbers below are either
measured offline (asset side) or copied from earlier PC records, marked as such.

## Measured here (2026-12-06)

| What | Value | How |
|---|---|---|
| Blender pipeline, 5 sample props | 5–6 s for the full batch (≈1–1.5 s per asset incl. FBX export), 11 s with Cycles previews | `run.py --samples` on 4 vCPU |
| Incremental re-run, nothing changed | 0 assets rebuilt | `run.py` log: `built 0, unchanged 5` |
| Prop triangles LOD0 | 28 – 1 280 | manifest |
| Pipeline FBX total | 0.8 MB | `du` |
| Core tests | 425 in ~1 s | `dotnet test` |

## From earlier PC sessions (not re-measured)

| What | Value | Source |
|---|---|---|
| WebGL build | 23.0 MB | `docs/game-dev/HANDOFF.md` (2026-12-04) |
| PlayMode tests | 40/42 (2 skipped) | same |

## How the baseline will be taken (PC, before any optimisation)

1. Windows build from Control Center ▸ Build (or `run-batch.ps1`), Development Build + Autoconnect Profiler.
2. Scenes: IslandSlice, Mission03 (storm), Mission05; 60 s fixed camera path each.
3. Record: CPU main / render thread ms (FrameTimingManager), GPU ms, SetPass calls, draw calls, triangles, GC alloc per frame,
   memory (Profiler ▸ Memory), load time.
4. Control Center ▸ Performance ▸ "Measure open scene" for static counts (renderers, triangles at full LOD, LOD groups, lights with
   realtime shadows, heavy meshes without LOD).
5. Write the table here with date, PC name, GPU and the build hash. Optimisations are only accepted with before/after numbers.
6. Run each scene once per graphics tier (LOW / MEDIUM / HIGH / ULTRA, pause menu ▸ GRAPHICS), with DYNAMIC RES **off** so the
   render scale stays fixed. Then run once more on AUTO with DYNAMIC RES on, and note the render scale it settles at. Tiers: `RENDERING.md`.
