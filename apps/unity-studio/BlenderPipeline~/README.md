# BlenderPipeline~ — Blender 5.3 → Unity

Unity ignores this folder (name ends in `~`). Turns a source model into a Unity-ready FBX with LODs, collision and a manifest.

```bash
# whole sample set, incremental (only changed recipes rebuild), with preview renders
python apps/unity-studio/BlenderPipeline~/run.py --samples --previews apps/unity-studio/BlenderPipeline~/previews
# one outside model
python apps/unity-studio/BlenderPipeline~/run.py --source path/to/old_crate.fbx --category prop
# with the Blender app instead of the bpy module
"$BLENDER_EXE" --background --factory-startup --python apps/unity-studio/BlenderPipeline~/run.py -- --samples
# rigged characters (SK_Operator: armature + skinned LODs + 7 locomotion clips)
python apps/unity-studio/BlenderPipeline~/run.py --characters --previews apps/unity-studio/BlenderPipeline~/previews
# VFX sources: FX_ meshes + flipbook sprite sheets (Cycles CPU, ~10 min per 64-frame volume sheet)
python apps/unity-studio/BlenderPipeline~/run.py --vfx
# tests (20 + 10)
python apps/unity-studio/BlenderPipeline~/test_pipeline.py
python apps/unity-studio/BlenderPipeline~/test_vfx.py
```

`python` = Python 3.13 with `pip install bpy==5.3.0`, or use the Blender binary. In Unity: **Tools ▸ Special Soldier ▸ Control Center ▸ Asset Pipeline**.

| File | Does |
|---|---|
| `pipeline.py` | import → join → validate → apply transforms → per-shell cleanup (merge, degenerate, loose, n-gons → tris, normals) → pivot bottom-centre → optional height → PascalCase name with prefix → UV0 + lightmap UV1 → material names → texture budget → LODs (collapse decimate, stops when it cannot reduce) → collision (`UCX_` convex hull or mesh) → FBX (Unity axes, scale 1) / GLB → manifest |
| `samples.py` | 5 procedural island props (crate, steel drum, basalt rock, sandbag wall, jersey barrier) |
| `characters.py` | procedural operator: Humanoid-named armature (21 bones), body mesh, skin weights, in-place loop clips with stride from ground speed |
| `rig_pipeline.py` | characters: find armature, normalise bone names (Mixamo/Rigify/Biped/CC prefixes, .L/_r), Humanoid map + missing bones, limit influences, LODs keep the Armature modifier, FBX with armature and one take per action (`<Armature>\|<Clip>`), manifest `rig` + `clips` |
| `budgets.json` | triangles, textures, LOD count, collision per category — mirrored by `Core/Pipeline/AssetRules.cs` (parity test) |
| `vfx.py` | VFX sources: 5 flipbooks rendered from procedural volume/emission shaders (Explosion 8×8, Smoke 8×8, Fire 8×8 seamless loop, MuzzleFlash 2×2 variants, Glow) and 6 `FX_` meshes for mesh particles (ShockwaveRing, DebrisRock/Metal/Wood, ShellCasing, MuzzleCone) |
| `run.py` | CLI, incremental by recipe hash, logs to `logs/` |
| `test_pipeline.py` | re-imports the FBX and checks LOD names, UCX, scale 1, pivot, size, budgets, incremental skip |
| `test_vfx.py` | FX_ meshes through the pipeline, sheet layout (frame 0 top-left), tiny test renders (glow dot, muzzle variants, explosion grows then fades) |
| `previews/` | 3/4-view PNGs (Cycles CPU) for review |

Output: `Assets/_Project/Art/Pipeline/<Name>/<Name>.fbx` + `pipeline-manifest.json`.
Unity side: `Assets/Editor/Pipeline/BlenderModelPostprocessor.cs` (import settings, LODGroup heights, colliders, hash record;
characters: Humanoid/Generic avatar, clips named after the actions with loop flags from the manifest) and
`CharacterAnimatorBuilder.cs` (Control Center ▸ Build Animator: controller with Stand/Crouch/Prone blend trees + prefab with
`CharacterLocomotion`). Character rules: `Core/Pipeline/CharacterRules.cs` (bone list and limits mirror `budgets.json` "rig").

VFX output: `Assets/_Project/Art/VFX/Flipbooks/T_FX_<Name>.png` (frame 0 top-left, row-major, straight alpha) +
`Assets/_Project/Art/VFX/vfx-manifest.json` (`ss-vfx-manifest/1`: grid, fps, loop, blend, the effect ids that use it, sha256).
Unity side: `VfxTexturePostprocessor.cs` (import settings), `VfxRecipePrefabBuilder.cs` (**Tools ▸ Special Soldier ▸ VFX ▸
Build Blender VFX Prefabs**: Shuriken prefabs from `Core/Vfx/VfxContent.cs` recipes into `Resources/Vfx/Particles/<id>`,
which `Runtime/Vfx/VfxDirector.cs` plays). Everything is generated here, so there is no third-party licence.
