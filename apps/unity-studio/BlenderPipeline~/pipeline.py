"""
Blender -> Unity asset pipeline (Blender 5.3, bpy). Unity ignores this folder (name ends in "~").

One source asset (.blend / .fbx / .glb / .obj, or a procedural sample from samples.py) becomes:
  <out>/<Name>/<Name>.fbx   LOD0..LODn meshes named <Name>_LOD<i> (Unity builds the LODGroup from that naming)
                            + UCX_<Name>_<i> convex collision (Editor/Pipeline/BlenderModelPostprocessor makes MeshColliders)
  <out>/pipeline-manifest.json   tris per LOD, bounds, materials, warnings, sha256 of source and export
Budgets come from budgets.json (the same table as Core/Pipeline/AssetRules.cs).

Functions (each one does one real thing, tested by test_pipeline.py):
  load_budgets, reset_scene, import_source, mesh_objects, join_meshes, validate_mesh, cleanup_mesh,
  apply_transforms, origin_to_bottom_center, normalize_scale, asset_name, rename_asset, ensure_uvs,
  name_materials, triangle_count, generate_lods, generate_collision, limit_textures, export_fbx,
  export_glb, render_preview, sha256_file, process_asset, write_manifest
"""
import hashlib
import json
import math
import os
import re

import bpy
import bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SCHEMA = "ss-asset-manifest/1"


# ---------------------------------------------------------------- setup

def load_budgets(path=None):
    with open(path or os.path.join(HERE, "budgets.json"), encoding="utf-8") as f:
        return json.load(f)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def import_source(path):
    """Imports a file into the empty scene and returns the new objects."""
    before = set(bpy.data.objects)
    ext = os.path.splitext(path)[1].lower()
    if ext == ".blend":
        with bpy.data.libraries.load(path, link=False) as (src, dst):
            dst.objects = list(src.objects)
        for o in dst.objects:
            if o is not None:
                bpy.context.scene.collection.objects.link(o)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    else:
        raise ValueError(f"unsupported source format: {ext}")
    return [o for o in bpy.data.objects if o not in before]


def mesh_objects():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def _select_only(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def join_meshes(objs):
    """Joins all mesh parts into one object (a prop is one mesh per LOD). Parents/empties are dropped."""
    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        raise ValueError("source has no mesh")
    for o in meshes:  # keep world placement when unparenting
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    for o in [o for o in objs if o.type != "MESH"]:
        bpy.data.objects.remove(o, do_unlink=True)
    if len(meshes) > 1:
        _select_only(meshes)
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active if len(meshes) > 1 else meshes[0]


# ---------------------------------------------------------------- checks / cleanup

def validate_mesh(obj):
    """Returns a dict of problems; nothing is changed."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    ngons = sum(1 for f in bm.faces if len(f.verts) > 4)
    loose_verts = sum(1 for v in bm.verts if not v.link_edges)
    degenerate = sum(1 for f in bm.faces if f.calc_area() < 1e-10)
    non_manifold = sum(1 for e in bm.edges if not e.is_manifold and not e.is_boundary)
    bm.free()
    s = obj.scale
    return {
        "ngons": ngons,
        "looseVerts": loose_verts,
        "degenerateFaces": degenerate,
        "nonManifoldEdges": non_manifold,
        "unappliedScale": any(abs(c - 1.0) > 1e-4 for c in s),
        "unappliedRotation": any(abs(c) > 1e-4 for c in obj.rotation_euler),
        "negativeScale": s.x * s.y * s.z < 0,
        "hasUV": len(obj.data.uv_layers) > 0,
        "materials": len([m for m in obj.data.materials if m]),
    }


def cleanup_mesh(obj, merge_distance=1e-4):
    """Merge doubles, remove degenerate faces and loose verts, recalc outward normals."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    before = len(bm.verts)
    # merge inside each connected shell only: separate parts that touch (crate boards, kit pieces) must stay separate,
    # or the joined edges become non-manifold and normals flip
    for island in _islands(bm):
        bmesh.ops.remove_doubles(bm, verts=[v for v in island if v.is_valid], dist=merge_distance)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=merge_distance)
    loose = [v for v in bm.verts if not v.link_edges]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    ngons = [f for f in bm.faces if len(f.verts) > 4]
    if ngons:  # Unity would triangulate anyway; doing it here keeps tangents exportable and LOD counts exact
        bmesh.ops.triangulate(bm, faces=ngons, quad_method="BEAUTY", ngon_method="BEAUTY")
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    removed = before - len(bm.verts)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return removed


def _islands(bm):
    seen, out = set(), []
    for v in bm.verts:
        if v in seen:
            continue
        stack, isl = [v], []
        seen.add(v)
        while stack:
            x = stack.pop()
            isl.append(x)
            for e in x.link_edges:
                o = e.other_vert(x)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
        out.append(isl)
    return out


def apply_transforms(obj):
    _select_only([obj])
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def origin_to_bottom_center(obj):
    """Pivot at the centre of the bottom face of the bounding box; object placed at the world origin."""
    me = obj.data
    if not me.vertices:
        return
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    pivot = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)))
    for v in me.vertices:
        v.co -= pivot
    me.update()
    obj.location = (0, 0, 0)


def normalize_scale(obj, target_height=None):
    """Optional: scale to a real-world height in metres (Blender Z up = Unity Y up)."""
    if not target_height:
        return 1.0
    zs = [v.co.z for v in obj.data.vertices]
    h = max(zs) - min(zs)
    if h <= 0:
        return 1.0
    k = target_height / h
    for v in obj.data.vertices:
        v.co *= k
    obj.data.update()
    return k


_PASCAL = re.compile(r"[^0-9A-Za-z]+")


def asset_name(raw, category, budgets):
    """'old wooden crate.fbx' + prop -> 'SM_OldWoodenCrate'. Keeps an existing correct prefix."""
    prefix = budgets["categories"][category]["prefix"]
    base = os.path.splitext(os.path.basename(raw))[0]
    for p in ("SM_", "SK_", "FX_"):
        if base.startswith(p):
            base = base[len(p):]
    parts = [w for w in _PASCAL.split(base) if w]
    return prefix + "".join(w[:1].upper() + w[1:] for w in parts)


def rename_asset(obj, name):
    obj.name = name
    obj.data.name = name


def ensure_uvs(obj):
    """UV0 for textures (smart project if missing) and UV1 'Lightmap' without overlaps for baked GI."""
    me = obj.data
    made = []
    _select_only([obj])
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
        _smart_project(obj, 0)
        made.append("UV0")
    if len(me.uv_layers) < 2:
        me.uv_layers.new(name="Lightmap")
        _smart_project(obj, 1, margin=0.02)
        made.append("UV1")
    me.uv_layers.active_index = 0
    return made


def _smart_project(obj, index, margin=0.0):
    obj.data.uv_layers.active_index = index
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def name_materials(obj, asset):
    """Materials become M_<AssetWithoutPrefix>[_<i>]; a mesh without material gets one (Unity remaps by name)."""
    base = asset.split("_", 1)[1] if "_" in asset else asset
    if not obj.data.materials:
        obj.data.materials.append(bpy.data.materials.new("M_" + base))
    names = []
    for i, slot in enumerate(obj.material_slots):
        if slot.material is None:
            slot.material = bpy.data.materials.new("M_" + base)
        if slot.material.users > 1 and slot.material.name.startswith("M_"):
            names.append(slot.material.name)
            continue
        slot.material.name = "M_" + base + ("" if i == 0 else f"_{i}")
        names.append(slot.material.name)
    return names


def triangle_count(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


# ---------------------------------------------------------------- LOD / collision / textures

def generate_lods(obj, ratios, count, min_tris):
    """LOD0 = obj renamed <Name>_LOD0; LODi = copy with a collapse decimate. Returns [(object, tris)]."""
    name = obj.name
    lods = []
    tris0 = triangle_count(obj)
    for i in range(count):
        if i == 0:
            lod = obj
        else:
            target = max(min_tris, int(tris0 * ratios[i]))
            if target >= lods[-1][1]:  # already tiny: an extra LOD would be the same mesh
                break
            lod = obj.copy()
            lod.data = obj.data.copy()
            bpy.context.scene.collection.objects.link(lod)
            mod = lod.modifiers.new("Decimate", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = max(0.01, target / tris0)
            mod.use_collapse_triangulate = True
            _select_only([lod])
            bpy.ops.object.modifier_apply(modifier=mod.name)
            if triangle_count(lod) > lods[-1][1] * 0.85:  # decimate could not reduce it enough: not a real LOD
                bpy.data.objects.remove(lod, do_unlink=True)
                break
        lod.name = f"{name}_LOD{i}"
        lod.data.name = lod.name
        lods.append((lod, triangle_count(lod)))
    return lods


def generate_collision(src, name, kind):
    """kind 'convex' -> UCX_<name>_00 convex hull; 'mesh' -> Unity uses the LOD0 mesh; 'none' -> nothing."""
    if kind != "convex":
        return None
    bm = bmesh.new()
    bm.from_mesh(src.data)
    res = bmesh.ops.convex_hull(bm, input=bm.verts)
    interior = [g for g in res.get("geom_interior", []) if isinstance(g, bmesh.types.BMVert)]
    if interior:
        bmesh.ops.delete(bm, geom=interior, context="VERTS")
    unused = [g for g in res.get("geom_unused", []) if isinstance(g, bmesh.types.BMVert)]
    if unused:
        bmesh.ops.delete(bm, geom=unused, context="VERTS")
    me = bpy.data.meshes.new(f"UCX_{name}_00")
    bm.to_mesh(me)
    bm.free()
    col = bpy.data.objects.new(me.name, me)
    bpy.context.scene.collection.objects.link(col)
    col.matrix_world = src.matrix_world.copy()
    return col


def limit_textures(max_size):
    """Downscales every image above the category budget. Returns [(name, old, new)]."""
    changed = []
    for img in bpy.data.images:
        w, h = img.size
        if max(w, h) > max_size:
            k = max_size / max(w, h)
            img.scale(max(1, int(w * k)), max(1, int(h * k)))
            changed.append((img.name, [w, h], list(img.size)))
    return changed


# ---------------------------------------------------------------- export

def export_fbx(objs, path):
    """Unity axes (-Z forward, Y up), units baked so the import scale is 1 and rotation 0."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    _select_only(objs)
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={"MESH"},
        apply_unit_scale=True, apply_scale_options="FBX_SCALE_ALL",
        axis_forward="-Z", axis_up="Y", bake_space_transform=True,
        mesh_smooth_type="FACE", use_mesh_modifiers=True, use_tspace=True,
        add_leaf_bones=False, bake_anim=False, path_mode="COPY", embed_textures=False,
    )
    return path


def export_glb(objs, path):
    """Same LOD0 for the web game / previews (glTF is Y up by itself)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    _select_only(objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_animations=False, export_image_format="WEBP")
    return path


def render_preview(objs, path, size=384):
    """3/4 view PNG with Cycles on the CPU (works headless, no GPU). For the dashboard and review, not shipped."""
    scene = bpy.context.scene
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    mid, radius = (lo + hi) / 2, max((hi - lo).length / 2, 0.1)
    cam = bpy.data.objects.new("PreviewCam", bpy.data.cameras.new("PreviewCam"))
    scene.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = radius * 2.3
    d = Vector((1.0, -1.25, 0.8)).normalized()
    cam.location = mid + d * radius * 4
    cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
    sun = bpy.data.objects.new("PreviewSun", bpy.data.lights.new("PreviewSun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(30))
    scene.collection.objects.link(sun)
    if scene.world is None:
        scene.world = bpy.data.worlds.new("PreviewWorld")
    scene.world.color = (0.32, 0.36, 0.42)
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    hidden = [o for o in scene.objects if o.type == "MESH" and o not in objs]
    for o in hidden:
        o.hide_render = True
    scene.render.filepath = path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)
    return path


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------- one asset

def process_asset(spec, out_dir, budgets, build=None):
    """spec: {source | build fn via `build`, category, name?, height?, glb?}. Returns the manifest entry."""
    cat = spec["category"]
    rules = budgets["categories"][cat]
    reset_scene()
    if build is not None:
        objs = build()
        src_hash = spec.get("sourceHash", "procedural")
        src_label = spec.get("source", "procedural")
    else:
        objs = import_source(spec["source"])
        src_hash = sha256_file(spec["source"])
        src_label = spec["source"]
    obj = join_meshes(objs)
    before = validate_mesh(obj)
    name = asset_name(spec.get("name") or spec.get("source", "Asset"), cat, budgets)
    rename_asset(obj, name)
    apply_transforms(obj)
    removed = cleanup_mesh(obj)
    origin_to_bottom_center(obj)
    k = normalize_scale(obj, spec.get("height"))
    made_uv = ensure_uvs(obj)
    mats = name_materials(obj, name)
    shrunk = limit_textures(rules["maxTexture"])
    after = validate_mesh(obj)

    lods = generate_lods(obj, budgets["lodRatios"], rules["lods"], budgets["lodMinTris"])
    col = generate_collision(lods[0][0], name, rules["collision"])

    warnings = []
    if before["unappliedScale"] or before["unappliedRotation"]:
        warnings.append("source had unapplied transforms (applied)")
    if removed:
        warnings.append(f"cleanup removed {removed} vertices")
    if after["ngons"]:
        warnings.append(f"{after['ngons']} n-gons (Unity triangulates them)")
    if after["nonManifoldEdges"]:
        warnings.append(f"{after['nonManifoldEdges']} non-manifold edges")
    if lods[0][1] > rules["maxTrisLod0"]:
        warnings.append(f"LOD0 {lods[0][1]} tris over budget {rules['maxTrisLod0']}")
    for n, a, b in shrunk:
        warnings.append(f"texture {n} {a[0]}x{a[1]} -> {b[0]}x{b[1]}")
    if made_uv:
        warnings.append("generated UVs: " + "+".join(made_uv))

    dims = lods[0][0].dimensions
    folder = os.path.join(out_dir, name)
    fbx = export_fbx([l for l, _ in lods] + ([col] if col else []), os.path.join(folder, name + ".fbx"))
    entry = {
        "name": name,
        "category": cat,
        "source": src_label.replace("\\", "/"),
        "sourceSha256": src_hash,
        "fbx": f"{name}/{name}.fbx",
        "fbxSha256": sha256_file(fbx),
        "lods": [{"level": i, "tris": t} for i, (_, t) in enumerate(lods)],
        "lodScreenHeights": budgets["lodScreenHeights"][: len(lods)],
        "collision": rules["collision"] if (col or rules["collision"] == "mesh") else "none",
        "materials": mats,
        "size": [round(dims.x, 4), round(dims.z, 4), round(dims.y, 4)],  # Unity x, y(up), z
        "scale": round(k, 6),
        "pivot": "bottom-center",
        "lightmapUV": len(lods[0][0].data.uv_layers) > 1,
        "warnings": warnings,
    }
    if spec.get("preview"):
        render_preview([lods[0][0]], spec["preview"])
    if spec.get("glb"):
        glb = export_glb([lods[0][0]], os.path.join(folder, name + ".glb"))
        entry["glb"] = f"{name}/{name}.glb"
        entry["glbSha256"] = sha256_file(glb)
    return entry


def write_manifest(entries, out_dir, extra=None):
    """Sorted by name so a rebuild of unchanged assets gives the same file (Unity reimports by hash)."""
    data = {
        "schema": SCHEMA,
        "generator": "apps/unity-studio/BlenderPipeline~/pipeline.py",
        "blender": bpy.app.version_string,
        "assets": sorted(entries, key=lambda e: e["name"]),
    }
    if extra:
        data.update(extra)
    path = os.path.join(out_dir, "pipeline-manifest.json")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    return path
