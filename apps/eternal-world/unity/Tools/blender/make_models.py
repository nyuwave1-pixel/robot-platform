"""
ETERNAL WORLD 캐릭터 · 몬스터 모델 생성기 (Blender 5.x, 화면 없이 실행).

외부 에셋 없이 기본 도형으로 귀여운 저폴리 모델을 만들고 FBX 로 내보낸다. 라이선스 문제 없음.
색은 Unity 데이터(ew_data.json)를 그대로 써서 웹 버전과 맞춘다.

실행 (PowerShell 예):
  & "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" -b --factory-startup --python make_models.py -- `
      --data ..\\..\\EternalWorld\\Assets\\Resources\\ew_data.json `
      --out  ..\\..\\EternalWorld\\Assets\\Resources\\Models `
      --preview ..\\..\\Builds\\model-previews

만드는 것:
  hero_<직업>.fbx   (워리어 · 메이지 · 레인저 · 어쌔신)
  mon_<몬스터>.fbx  (데이터의 모든 몬스터)
  prop_<이름>.fbx   (../sculta/*.glb — Sculta 로 만든 지형 장식을 FBX 로 옮긴다. 재질 이름 leaf · stone 은 Unity 가 지역 색으로 바꾼다)
모든 모델은 발바닥이 원점(0,0,0), 앞이 -Y(Blender) → Unity 에서 +Z 가 앞이 되도록 내보낸다. 키 약 1.6m.
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector


# ───────── 공통 ─────────

def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--data", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--preview", default="")
    p.add_argument("--only", default="", help="쉼표로 구분한 모델 이름만 (예: hero_mage,mon_slime)")
    return p.parse_args(argv)


def hex_rgb(h, f=1.0):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    # sRGB → linear (Blender 색은 linear)
    lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (min(1, lin(r) * f), min(1, lin(g) * f), min(1, lin(b) * f), 1.0)


_mats = {}


def mat(name, rgba, rough=0.6, metal=0.0, emit=0.0):
    key = (name, tuple(round(x, 4) for x in rgba), rough, metal, emit)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True  # Blender 5 부터는 항상 노드 사용 (속성이 없을 수 있음)
    except (AttributeError, TypeError):
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit > 0:
        bsdf.inputs["Emission Color"].default_value = rgba
        bsdf.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = rgba  # 미리보기(워크벤치) 색
    _mats[key] = m
    return m


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def smooth(obj, level=1):
    mod = obj.modifiers.new("sub", "SUBSURF")
    mod.levels = level
    mod.render_levels = level
    for poly in obj.data.polygons:
        poly.use_smooth = True


def part(kind, name, loc, scale=(1, 1, 1), rot=(0, 0, 0), material=None, sub=0, **kw):
    if kind == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=kw.get("seg", 20), ring_count=kw.get("rings", 12), radius=1, location=loc, rotation=rot)
    elif kind == "cube":
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    elif kind == "cyl":
        bpy.ops.mesh.primitive_cylinder_add(vertices=kw.get("seg", 16), radius=1, depth=1, location=loc, rotation=rot)
    elif kind == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=kw.get("seg", 16), radius1=1, radius2=kw.get("r2", 0), depth=1, location=loc, rotation=rot)
    elif kind == "torus":
        bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=kw.get("minor", 0.15), location=loc, rotation=rot)
    else:
        raise ValueError(kind)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    if material is not None:
        o.data.materials.append(material)
    if sub:
        smooth(o, sub)
    else:
        for poly in o.data.polygons:
            poly.use_smooth = kind in ("sphere", "cyl", "torus", "cone")
    return o


def finish(name, objs, out_dir):
    """모든 부품을 한 메시로 합치고 원점을 발바닥에 둔 뒤 FBX 로 내보낸다."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    obj.data.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    path = os.path.join(out_dir, name + ".fbx")
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={"MESH"}, apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z", axis_up="Y", mesh_smooth_type="FACE",
        bake_space_transform=True,
    )
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    dims = obj.dimensions
    return obj, path, tris, (round(dims.x, 2), round(dims.y, 2), round(dims.z, 2))


def render_preview(obj, path):
    """워크벤치로 빠르게 미리보기 PNG (모델 검수용)"""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_shadows = True
    scene.render.resolution_x = 360
    scene.render.resolution_y = 420
    scene.render.film_transparent = True
    h = max(obj.dimensions.z, 0.5)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = h * 1.45
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector((h * 2.2, -h * 3.0, h * 1.6))
    direction = Vector((0, 0, h * 0.5)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


# ───────── 캐릭터 ─────────

SKIN = (1.0, 0.75, 0.6, 1.0)
HAIR = {"warrior": "#6b3b1d", "mage": "#3a2c6e", "ranger": "#2f5d2a", "assassin": "#1b1b24"}


def build_hero(cls):
    cid = cls["id"]
    body_c = hex_rgb(cls["color"])
    m_body = mat(f"{cid}_body", body_c, 0.55)
    m_dark = mat(f"{cid}_cloak", hex_rgb(cls["color"], 0.45), 0.8)
    m_trim = mat(f"{cid}_trim", hex_rgb("#f2d27a"), 0.35, 0.6)
    m_skin = mat("skin", hex_rgb("#f2cfa9"), 0.7)
    m_hair = mat(f"{cid}_hair", hex_rgb(HAIR[cid]), 0.7)
    m_leg = mat("legs", hex_rgb("#2b2b3a"), 0.8)
    m_eye = mat("eye", hex_rgb("#151515"), 0.3)
    m_steel = mat("steel", hex_rgb("#d9dde6"), 0.25, 0.9)
    m_wood = mat("wood", hex_rgb("#7a5230"), 0.7)
    objs = []
    P = lambda *a, **k: objs.append(part(*a, **k)) or objs[-1]

    # 다리 · 몸 · 망토
    P("cyl", "legL", (-0.12, 0, 0.22), (0.085, 0.085, 0.44), material=m_leg)
    P("cyl", "legR", (0.12, 0, 0.22), (0.085, 0.085, 0.44), material=m_leg)
    P("sphere", "bootL", (-0.12, -0.04, 0.04), (0.11, 0.15, 0.07), material=m_leg)
    P("sphere", "bootR", (0.12, -0.04, 0.04), (0.11, 0.15, 0.07), material=m_leg)
    P("cube", "torso", (0, 0, 0.7), (0.46, 0.3, 0.46), material=m_body, sub=2)
    P("torus", "belt", (0, 0, 0.53), (0.27, 0.19, 0.6), material=m_trim, minor=0.12)
    P("cone", "cloak", (0, 0.13, 0.62), (0.3, 0.12, 0.62), rot=(math.radians(8), 0, 0), material=m_dark, seg=12)
    # 팔
    P("sphere", "armL", (-0.3, 0, 0.72), (0.08, 0.08, 0.2), material=m_body)
    P("sphere", "armR", (0.3, 0, 0.72), (0.08, 0.08, 0.2), material=m_body)
    P("sphere", "handL", (-0.31, -0.02, 0.52), (0.065, 0.065, 0.065), material=m_skin)
    P("sphere", "handR", (0.31, -0.02, 0.52), (0.065, 0.065, 0.065), material=m_skin)
    # 머리 (치비 비율: 큰 머리)
    P("sphere", "head", (0, 0, 1.18), (0.27, 0.25, 0.26), material=m_skin, seg=24, rings=16)
    P("sphere", "eyeL", (-0.09, -0.235, 1.18), (0.03, 0.015, 0.04), material=m_eye)
    P("sphere", "eyeR", (0.09, -0.235, 1.18), (0.03, 0.015, 0.04), material=m_eye)

    if cid == "mage":
        P("cone", "hat", (0, 0, 1.55), (0.3, 0.3, 0.55), rot=(math.radians(-10), 0, 0), material=m_hair, seg=20)
        P("torus", "hatBrim", (0, 0, 1.33), (0.36, 0.36, 0.5), material=m_hair, minor=0.18)
        P("cyl", "staff", (0.38, -0.05, 0.75), (0.025, 0.025, 1.3), material=m_wood)
        P("sphere", "orb", (0.38, -0.05, 1.43), (0.09, 0.09, 0.09), material=mat("orb", hex_rgb("#9fd8ff"), 0.1, 0, 3.0))
    else:
        P("sphere", "hair", (0, 0.03, 1.27), (0.29, 0.27, 0.2), material=m_hair)
    if cid == "warrior":
        P("cube", "blade", (0.4, -0.05, 0.95), (0.06, 0.02, 0.75), material=m_steel)
        P("cube", "guard", (0.4, -0.05, 0.57), (0.22, 0.05, 0.04), material=m_trim)
        P("cyl", "grip", (0.4, -0.05, 0.47), (0.03, 0.03, 0.16), material=m_wood)
        P("cyl", "shield", (-0.36, -0.08, 0.68), (0.22, 0.22, 0.05), rot=(math.radians(90), 0, math.radians(15)), material=m_trim)
        P("sphere", "pauldronL", (-0.27, 0, 0.88), (0.12, 0.12, 0.08), material=m_steel)
        P("sphere", "pauldronR", (0.27, 0, 0.88), (0.12, 0.12, 0.08), material=m_steel)
    if cid == "ranger":
        P("torus", "bow", (0.38, -0.05, 0.8), (0.32, 0.32, 0.6), rot=(0, math.radians(90), 0), material=m_wood, minor=0.06)
        P("cyl", "quiver", (-0.1, 0.2, 0.82), (0.08, 0.08, 0.42), rot=(math.radians(15), math.radians(-20), 0), material=m_wood)
        P("cone", "hood", (0, 0.06, 1.4), (0.26, 0.24, 0.3), material=m_dark, seg=14)
    if cid == "assassin":
        P("cube", "mask", (0, -0.2, 1.12), (0.42, 0.12, 0.09), material=m_hair, sub=1)
        P("cone", "daggerR", (0.38, -0.12, 0.6), (0.04, 0.02, 0.3), rot=(math.radians(-70), 0, 0), material=m_steel, seg=4)
        P("cone", "daggerL", (-0.38, -0.12, 0.6), (0.04, 0.02, 0.3), rot=(math.radians(-70), 0, 0), material=m_steel, seg=4)
        P("torus", "scarf", (0, 0, 0.98), (0.24, 0.22, 0.5), material=m_dark, minor=0.2)
    return objs


# ───────── 몬스터 ─────────

def build_monster(m):
    c = hex_rgb(m["color"])
    m_main = mat(f"{m['id']}_main", c, 0.5)
    m_shade = mat(f"{m['id']}_shade", hex_rgb(m["color"], 0.6), 0.6)
    m_white = mat("white", (1, 1, 1, 1), 0.3)
    m_eye = mat("eye", hex_rgb("#151515"), 0.3)
    m_horn = mat("horn", hex_rgb("#f5f0e0"), 0.4)
    big = 1.0 + min(m["level"], 45) / 60.0
    if m.get("boss"):
        big *= 1.4
    objs = []
    P = lambda *a, **k: objs.append(part(*a, **k)) or objs[-1]
    r = 0.42 * big
    P("sphere", "belly", (0, 0, r * 0.95), (r * 1.08, r * 0.95, r * 0.85), material=m_shade, seg=24, rings=16)
    P("sphere", "body", (0, -0.02, r * 1.05), (r, r * 0.9, r * 0.82), material=m_main, seg=24, rings=16)
    for s in (-1, 1):
        P("sphere", f"eyeW{s}", (s * r * 0.33, -r * 0.82, r * 1.15), (r * 0.17, r * 0.07, r * 0.19), material=m_white)
        P("sphere", f"eye{s}", (s * r * 0.31, -r * 0.88, r * 1.12), (r * 0.08, r * 0.04, r * 0.1), material=m_eye)
        P("sphere", f"foot{s}", (s * r * 0.45, -r * 0.2, r * 0.12), (r * 0.25, r * 0.3, r * 0.14), material=m_shade)
        if m["level"] >= 10:
            P("cone", f"horn{s}", (s * r * 0.45, -r * 0.1, r * 1.75), (r * 0.12, r * 0.12, r * 0.45), rot=(0, math.radians(s * 18), 0), material=m_horn, seg=10)
    if m["level"] >= 30:
        # 고레벨 몬스터: 등 가시
        for k in range(3):
            P("cone", f"spike{k}", ((k - 1) * r * 0.35, r * 0.6, r * 1.45), (r * 0.1, r * 0.1, r * 0.35), rot=(math.radians(-35), 0, 0), material=m_horn, seg=8)
    return objs


def import_glb(path):
    """Sculta GLB 를 가져와 메시만 돌려준다 (glTF 의 Y-up 은 가져오기에서 Blender Z-up 으로 바뀐다)"""
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def main():
    a = parse_args()
    with open(a.data, encoding="utf-8") as f:
        data = json.load(f)
    os.makedirs(a.out, exist_ok=True)
    if a.preview:
        os.makedirs(a.preview, exist_ok=True)
    only = set(x for x in a.only.split(",") if x)
    jobs = [("hero_" + c["id"], lambda c=c: build_hero(c)) for c in data["classes"]]
    jobs += [("mon_" + m["id"], lambda m=m: build_monster(m)) for m in data["monsters"]]
    sculta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "sculta")
    for fn in sorted(os.listdir(sculta)) if os.path.isdir(sculta) else []:
        if fn.endswith(".glb"):
            jobs.append((fn[:-4], lambda p=os.path.join(sculta, fn): import_glb(p)))
    report = []
    for name, build in jobs:
        if only and name not in only:
            continue
        reset_scene()
        objs = build()
        obj, path, tris, dims = finish(name, objs, a.out)
        if a.preview:
            render_preview(obj, os.path.join(a.preview, name + ".png"))
        report.append({"name": name, "file": os.path.basename(path), "tris": tris, "size_m": dims})
        print(f"[EW] {name}: {tris} tris, size {dims}", flush=True)
    with open(os.path.join(a.out, "models_report.json"), "w", encoding="utf-8") as f:
        json.dump({"blender": bpy.app.version_string, "models": report}, f, ensure_ascii=False, indent=2)
    print(f"[EW] done: {len(report)} models (Blender {bpy.app.version_string})", flush=True)


if __name__ == "__main__":
    main()
