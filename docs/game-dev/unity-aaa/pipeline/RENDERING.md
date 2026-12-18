# Graphics quality and dynamic resolution (roadmap phase 9)

The Unity edition now has four graphics tiers and a dynamic-resolution governor. A player picks the tier in the pause
menu (GRAPHICS row) or leaves it on AUTO. The choice is saved with the other settings (`graphics`, `dynRes` in the
settings JSON).

**Nothing here has been measured yet.** The tier values are starting points chosen from the URP defaults and the
island's size. They change once the PC baseline (`PERFORMANCE_BASELINE.md`) has frame times for each tier.

## Tiers

| Tier | Render scale (dynamic range) | Shadows | LOD bias / max LOD | Vegetation draw / shadows | Anisotropic | MSAA | VFX tier |
|---|---|---|---|---|---|---|---|
| LOW | 0.75 (0.5–0.85) | 40 m, 1 cascade | 0.6 / LOD1 and lower | 180 m / off | off | off | Low |
| MEDIUM | 0.9 (0.6–1.0) | 70 m, 2 cascades | 1.0 / all | 260 m / off | on | off | Medium |
| HIGH | 1.0 (0.7–1.0) | 110 m, 2 cascades | 1.5 / all | 420 m / on | on | 2× | High |
| ULTRA | 1.0 (0.8–1.0) | 150 m, 4 cascades | 2.0 / all | 420 m / on | on | 4× | Ultra |

AUTO chooses from the device:
- A phone or tablet gets LOW.
- 8 GB of video memory and 8 cores get ULTRA.
- 4 GB and 4 cores get HIGH.
- 2 GB gets MEDIUM.
- Anything less gets LOW.
- A WebGL build never goes above MEDIUM.

## Dynamic resolution

The governor keeps the frame near 60 fps (16.7 ms) by changing URP's render scale only. The HUD and the pause menu are
UI Toolkit, so they stay sharp.

- It smooths the frame time (each frame moves the average 10 % of the way).
- If the average stays above 19.2 ms (target × 1.15) for 1 s, the scale drops 5 %.
- If it stays below 12.5 ms (target × 0.75) for 3 s, the scale rises 5 %.
- Anything in between resets both timers. A frame that hovers near the target therefore never pumps the scale up and
  down.
- The scale stays inside the tier's range (table above).
- Frames over 250 ms (loading, alt-tab) are ignored.
- The first second after a scene load or a tier change only warms the average up.
- Switching it off (DYNAMIC RES OFF) puts the tier's own scale back.

## Code

- `Core/Rendering/GraphicsQuality.cs` (engine-free): the tiers, AUTO, and `ResolutionGovernor`. It has 11 dotnet tests in
  `Tests/EditMode/GraphicsQualityTests.cs`:
  - tier order;
  - id round trip;
  - AUTO cases;
  - the governor on steady, slow and fast frames, hitches and warm-up, reset and off, and borderline frames;
  - settings save and load.
- `Runtime/Rendering/GraphicsDirector.cs`: starts itself after the first scene loads and follows `SettingsStore.Changed`.
  - It sets URP's `renderScale`, `shadowDistance`, `shadowCascadeCount` and `msaaSampleCount` through reflection, so it
    still compiles without URP.
  - It also sets `QualitySettings` LOD bias, max LOD level and anisotropic filtering, and calls `VfxDirector.SetQuality`.
  - It puts the original values back when play mode ends, so the editor never saves a changed URP asset.
- `Runtime/InstancedVegetation.cs`: draws no further than the tier's vegetation distance, and casts shadows only when
  the tier allows it.
- Control Center ▸ **Rendering** tab (Editor): the same tier lines (`GraphicsPreset.Describe`), AUTO for this PC, tier buttons, and the live render scale and frame time in Play mode.
- `Runtime/PauseMenu.cs`: the GRAPHICS row has AUTO / LOW / MEDIUM / HIGH / ULTRA and DYNAMIC RES. The note under it
  shows the running tier and the current render scale.

## Checks run here (2026-12-11)

- dotnet tests: 503 passed, 0 failed, 1 skipped.
- `GraphicsDirector.cs`, `InstancedVegetation.cs` and the new PauseMenu lines compile against the real Unity 6
  managed DLLs, with small stubs for `SettingsStore`. This catches type errors: it found that `GraphicsTier` clashes
  with `UnityEngine.Rendering.GraphicsTier`, now fixed with an alias. A deliberate error was caught too.
- The rest of `PauseMenu.cs` needs the Input System package and was not compiled here.

## PC checklist (PC 확인 전)

1. Play the slice and open the pause menu. The GRAPHICS note shows the tier AUTO picked, and pressing each tier changes
   the shadows and vegetation distance at once.
2. Frame Debugger / Stats at each tier on the base and the jungle: record frame time, draw calls and SetPass calls in
   `PERFORMANCE_BASELINE.md`.
3. Turn on DYNAMIC RES and load the GPU (look across the island from the airfield). The render-scale value in the note
   should step down within a few seconds and come back up after the load ends.
4. Stop play mode and confirm the URP asset is unchanged: `git status` shows nothing under `Settings/`.
5. Tune the tier values from the measurements. Then update this table and the tests.
