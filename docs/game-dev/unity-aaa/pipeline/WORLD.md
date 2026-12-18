# World dressing (roadmap phase 7)

The Blender pipeline props (`Assets/_Project/Art/Pipeline/SM_*`) now stand where the island's web props stand. Only the
drawing changes: every prop keeps the web game's box collider, position and size, so cover, line of sight and the
multiplayer colliders (`apps/special-soldier/src/net/colliders.json`) are the same as the web game.

| Web prop (assets.glb) | Pipeline mesh | How | Where on the island |
|---|---|---|---|
| `P_sandbags` (len × 1.15 × 0.8 m) | `SM_SandbagWall` (2.22 × 0.48 × 0.34 m) | tiled: whole segments along the wall, 2 rows, 2 bags deep; neighbours turned 180° so the wall does not repeat one bag | base, jungle relay, generator outpost, airfield, beach |
| `P_crate` | `SM_SupplyCrate` | one mesh fitted to the box | everywhere `Crate()` is called |
| `P_barrel` | `SM_SteelDrum` | fitted | |
| `P_barrier` (3 × 1.1 × 0.8 m) | `SM_JerseyBarrier` (3 × 0.81 × 0.6 m) | fitted | base gate |
| vegetation `Rock` (≈300, shared layout with the web) | `SM_BasaltRock` LOD1 (640 tris), instanced | same place, yaw and tilt; scaled to the web rock's width (×1.04) and its bottom depth | whole island |

Any web prop without a rule (desks, walls, containers, …) keeps its web mesh. When an FBX is not imported yet the
builder falls back to the web mesh too, so the scene always builds.

## Code

- `Core/World/WorldDressing.cs` (engine-free): the rules above, mesh sizes, stretch limits, the rock transform.
  - Tiled walls choose the segment count with the least stretch as a ratio (a 3.2 m wall: two segments at ×0.72, not one at ×1.44). Limits: every axis ×0.7–1.4.
  - Fitted props may grow evenly (the web's 1.4 m crate is ×1.5), but their largest axis scale over the smallest stays ≤ 1.4.
- `Editor/Pipeline/PipelineDressing.cs`: loads the FBX, instantiates the pieces, removes the colliders the FBX import added (LOD0 MeshCollider, UCX hulls), marks them static (not batching static, like the other props).
- `Editor/Slice/SliceBuilder.cs`: `BuildProps` asks `PipelineDressing.Place` first; `BuildVegetation` plants `SM_BasaltRock` in place of the GLB rock. The log line `[Slice] props: … N pipeline pieces` counts them.
- Control Center ▸ **World** tab: the import state of each mesh, and **Count what the next island build places** (`Core/World/DressingReport.cs`: pieces and props per zone and mesh, plus the rock count). There is also a Build Island Slice Scene button.
- Tests: `Tests/EditMode/WorldDressingTests.cs` (13, dotnet). Mesh sizes are checked against the committed `pipeline-manifest.json`, the pieces fill each web box exactly (volume, bottom, top, centre), no prop on the island breaks the stretch limits, colliders are unchanged, and the rocks keep their place and footprint.

## PC checklist (PC 확인 전)

1. Control Center → import the pipeline FBX, then Special Soldier → Build Island Slice Scene. The log shows `pipeline pieces` > 0.
2. Look at the base gate (jersey barriers), the base and relay sandbag walls (segments line up with the collider box; turn on Gizmos), a crate stack and a drum.
3. Walk into a sandbag wall and shoot over it: the collider is the web box, so the bags should match it within a few cm.
4. Rock field: no floating or sunken rocks on slopes; compare the frame time with the GLB rock (LOD1 instanced).
5. If a material looks wrong (pink / missing), check `BlenderModelPostprocessor` material remap for that FBX.

## Next

- More environment meshes from Blender (concrete wall panels, containers, cliff pieces) and a rule for each.
- LOD switching for instanced rocks (InstancedVegetation draws one LOD).
