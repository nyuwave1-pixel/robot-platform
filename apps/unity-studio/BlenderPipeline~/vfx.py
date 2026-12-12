"""
VFX sources made in Blender by code, for Unity (no outside assets, so no licence question; every builder is deterministic).

Two kinds of output:
  1. Flipbooks: animated effects rendered with Cycles (CPU, headless) into one sprite sheet each.
       Assets/_Project/Art/VFX/Flipbooks/T_FX_<Name>.png   frame 0 top-left, left->right, top->bottom
                                                            (Unity's Texture Sheet Animation order), straight alpha
       Assets/_Project/Art/VFX/vfx-manifest.json            grid, fps, loop, blend, which effect ids use it, sha256
     Explosion (fireball that cools into smoke), Smoke (puff that grows and thins), Fire (seamless loop),
     MuzzleFlash (4 star variants, picked at random per shot), Glow (soft dot for sparks, tracers, embers).
  2. Meshes for mesh particles, built here and passed through pipeline.process_asset (category "vfx", prefix FX_):
     ShockwaveRing (u = angle, v = inner->outer), DebrisRock / DebrisMetal / DebrisWood chunks, ShellCasing,
     MuzzleCone (3 crossed quads along Blender +Z = Unity +Y; VfxRecipePrefabBuilder turns it onto the barrel axis).

Unity side: Assets/Editor/Pipeline/VfxTexturePostprocessor.cs (import settings), VfxRecipePrefabBuilder.cs (Shuriken
prefabs from the Core/Vfx/VfxContent.cs recipes into Resources/Vfx/Particles), Runtime/Vfx/VfxDirector.cs (pooled
playback, VFXManager timing). Tests: test_vfx.py here, VfxContentTests.cs in CoreTests~.
"""
import hashlib
import inspect
import json
import math
import os
import random
import shutil
import tempfile

import bpy
import bmesh
import numpy as np
from mathutils import Vector

import samples

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.normpath(os.path.join(HERE, ".."))
VFX_ROOT = os.path.join(PROJECT, "Assets", "_Project", "Art", "VFX")
FLIPBOOK_DIR = os.path.join(VFX_ROOT, "Flipbooks")
MANIFEST = os.path.join(VFX_ROOT, "vfx-manifest.json")
SCHEMA = "ss-vfx-manifest/1"
MAX_SHEET = 2048  # longest side of a sheet; Core/Vfx/VfxContent.cs FlipbookRules.MaxSheet must match

# name -> grid, frame size, playback, look. "uses" = VfxRegistry ids (Core/Vfx/VfxRules.cs) whose prefab draws it.
FLIPBOOKS = {
    "Explosion": {"cols": 8, "rows": 8, "framePx": 128, "fps": 32, "loop": False, "blend": "alpha", "samples": 24,
                  "uses": ["explosion.grenade", "explosion.barrel", "explosion.vehicle"]},
    "Smoke": {"cols": 8, "rows": 8, "framePx": 128, "fps": 16, "loop": False, "blend": "alpha", "samples": 24,
              "uses": ["smoke.grenade", "smoke.column", "explosion.grenade", "explosion.barrel", "explosion.vehicle",
                       "impact.concrete", "impact.dirt", "impact.sand", "impact.wood", "impact.flesh", "impact.water", "dust.land", "fire.small",
                       "muzzle.rifle", "muzzle.smg", "muzzle.pistol", "muzzle.shotgun", "muzzle.sniper", "muzzle.launcher"]},
    "Fire": {"cols": 8, "rows": 8, "framePx": 128, "fps": 24, "loop": True, "blend": "additive", "samples": 24,
             "uses": ["fire.small", "explosion.vehicle"]},
    "MuzzleFlash": {"cols": 2, "rows": 2, "framePx": 256, "fps": 0, "loop": False, "blend": "additive", "samples": 16,
                    "uses": ["muzzle.rifle", "muzzle.smg", "muzzle.pistol", "muzzle.shotgun", "muzzle.sniper", "muzzle.launcher"]},
    "Glow": {"cols": 1, "rows": 1, "framePx": 128, "fps": 0, "loop": False, "blend": "additive", "samples": 16,
             "uses": ["impact.metal", "impact.glass", "explosion.grenade", "explosion.barrel", "explosion.vehicle",
                      "tracer.rifle", "tracer.smg", "tracer.pistol", "tracer.shotgun", "tracer.sniper",
                      "fire.small", "glass.shatter"]},
}


# ---------------------------------------------------------------- render setup

def _scene(px, samples_):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = samples_
    s.cycles.seed = 7
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 2
    s.cycles.volume_bounces = 1
    s.cycles.volume_step_rate = 2.0
    s.render.resolution_x = s.render.resolution_y = px
    s.render.resolution_percentage = 100
    s.render.film_transparent = True
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.color_depth = "8"
    s.view_settings.view_transform = "Standard"   # AgX would bleach fire colours; Unity shows the texture as authored
    s.view_settings.look = "None"
    s.world = bpy.data.worlds.new("FxWorld")
    s.world.color = (0.18, 0.19, 0.21)
    cam = bpy.data.objects.new("FxCam", bpy.data.cameras.new("FxCam"))
    s.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.0
    cam.location = (0, -6, 0)
    cam.rotation_euler = (math.radians(90), 0, 0)
    s.camera = cam
    sun = bpy.data.objects.new("FxSun", bpy.data.lights.new("FxSun", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(35), math.radians(-30), 0)   # from the upper left, like the game's sun
    s.collection.objects.link(sun)
    return s


class _G:
    """Tiny node-graph helper: math on sockets, so shaders read like formulas."""

    def __init__(self, mat):
        if mat.node_tree is None:      # 5.x materials always have a tree; use_nodes goes away in 6.0
            mat.use_nodes = True
        self.nt = mat.node_tree
        self.nt.nodes.clear()

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=0.0, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]

    def value(self, v, name):
        """Per-frame input read from the object's custom property 'fx_<name>' (an Object attribute), so changing it per
        frame does not recompile the shader (a Value node would: ~6 s a frame)."""
        n = self.node("ShaderNodeAttribute", attribute_type="OBJECT", attribute_name="fx_" + name)
        return n.outputs["Fac"]

    def noise4(self, vec, w, scale, detail, rough=0.55):
        n = self.node("ShaderNodeTexNoise", noise_dimensions="4D")
        self.link(vec, n.inputs["Vector"])
        if isinstance(w, (int, float)):
            n.inputs["W"].default_value = w
        else:
            self.link(w, n.inputs["W"])
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        return n.outputs["Fac"]

    def ramp(self, fac, stops):
        n = self.node("ShaderNodeValToRGB")
        cr = n.color_ramp
        while len(cr.elements) > len(stops):
            cr.elements.remove(cr.elements[-1])
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for e, (pos, rgba) in zip(cr.elements, stops):
            e.position = pos
            e.color = rgba
        self.link(fac, n.inputs["Fac"])
        return n.outputs["Color"]

    def coords(self):
        n = self.node("ShaderNodeTexCoord")
        return n.outputs["Object"]

    def length(self, vec):
        n = self.node("ShaderNodeVectorMath", operation="LENGTH")
        self.link(vec, n.inputs[0])
        return n.outputs["Value"]

    def vadd(self, vec, offset):
        n = self.node("ShaderNodeVectorMath", operation="ADD")
        self.link(vec, n.inputs[0])
        if isinstance(offset, (tuple, list)):
            n.inputs[1].default_value = offset
        else:
            self.link(offset, n.inputs[1])
        return n.outputs["Vector"]

    def vscale(self, vec, s):
        n = self.node("ShaderNodeVectorMath", operation="SCALE")
        self.link(vec, n.inputs[0])
        n.inputs["Scale"].default_value = s
        return n.outputs["Vector"]

    def combine(self, x, y, z):
        n = self.node("ShaderNodeCombineXYZ")
        for i, v in enumerate((x, y, z)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs["Vector"]

    def separate(self, vec):
        n = self.node("ShaderNodeSeparateXYZ")
        self.link(vec, n.inputs[0])
        return n.outputs

    def smooth(self, lo, hi, x):
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP", clamp=True)
        self.link(x, n.inputs["Value"])
        n.inputs["From Min"].default_value = lo
        n.inputs["From Max"].default_value = hi
        return n.outputs["Result"]

    def volume_out(self, density, color, emission_strength=None, emission_color=None, anisotropy=0.0):
        v = self.node("ShaderNodeVolumePrincipled")
        self.link(density, v.inputs["Density"])
        if isinstance(color, (tuple, list)):
            v.inputs["Color"].default_value = color
        else:
            self.link(color, v.inputs["Color"])
        v.inputs["Anisotropy"].default_value = anisotropy
        if emission_strength is not None:
            self.link(emission_strength, v.inputs["Emission Strength"])
            self.link(emission_color, v.inputs["Emission Color"])
        out = self.node("ShaderNodeOutputMaterial")
        self.link(v.outputs[0], out.inputs["Volume"])

    def surface_out(self, shader):
        out = self.node("ShaderNodeOutputMaterial")
        self.link(shader, out.inputs["Surface"])


def _domain(name, size=2.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=size)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    mat = bpy.data.materials.new("M_" + name)
    me.materials.append(mat)
    return o, mat


# ---------------------------------------------------------------- flipbook shaders (t = 0..1 drives each frame)

def _explosion():
    """Fireball: grows fast, white-hot core cooling to orange, then soot; the shell turns to dark smoke that thins out."""
    _, mat = _domain("Explosion")
    g = _G(mat)
    t = g.value(0.0, "t")
    p = g.coords()
    # billowing surface: 4D noise (W = time) pushes the radius in and out
    n = g.noise4(g.vscale(p, 1.0), g.math("MULTIPLY", t, 1.6), scale=1.7, detail=6.0, rough=0.62)
    grow = g.math("SUBTRACT", 1.0, g.math("POWER", g.math("SUBTRACT", 1.0, t), 2.2))           # 1-(1-t)^2.2
    radius = g.math("ADD", 0.25, g.math("MULTIPLY", grow, 0.55))
    d = g.math("SUBTRACT", g.length(p), g.math("MULTIPLY", g.math("SUBTRACT", n, 0.5), 1.25))
    body = g.smooth(0.0, 0.12, g.math("SUBTRACT", radius, d))                                    # 0 outside .. 1 inside
    fade = g.math("SUBTRACT", 1.0, g.smooth(0.72, 1.0, t))
    density = g.math("MULTIPLY", body, g.math("MULTIPLY", fade, g.math("ADD", 6.0, g.math("MULTIPLY", t, 14.0))))
    # heat: high in the core and early; noise breaks it into licks of flame
    core = g.math("SUBTRACT", 1.0, g.math("DIVIDE", g.length(p), radius), clamp=True)
    heat = g.math("MULTIPLY", g.math("ADD", core, g.math("MULTIPLY", n, 0.65)),
                  g.math("POWER", g.math("SUBTRACT", 1.0, t), 1.6), clamp=True)
    col = g.ramp(heat, [(0.0, (0, 0, 0, 1)), (0.18, (0.35, 0.05, 0.0, 1)), (0.45, (1.0, 0.32, 0.02, 1)),
                        (0.72, (1.0, 0.72, 0.18, 1)), (1.0, (1.0, 0.97, 0.85, 1))])
    strength = g.math("MULTIPLY", g.math("POWER", heat, 1.4), 26.0)
    soot = g.ramp(t, [(0.0, (0.22, 0.2, 0.18, 1)), (1.0, (0.38, 0.37, 0.36, 1))])
    g.volume_out(density, soot, strength, col, anisotropy=0.2)


def _smoke():
    """Smoke puff: light grey (Unity tints it: dust, sand, soot), grows and rises a little, thins out to nothing."""
    _, mat = _domain("Smoke")
    g = _G(mat)
    t = g.value(0.0, "t")
    p = g.vadd(g.coords(), g.combine(0.0, 0.0, g.math("MULTIPLY", t, -0.18)))
    n = g.noise4(p, g.math("MULTIPLY", t, 0.9), scale=2.0, detail=5.0, rough=0.62)
    radius = g.math("ADD", 0.3, g.math("MULTIPLY", g.math("POWER", t, 0.55), 0.55))
    d = g.math("SUBTRACT", g.length(p), g.math("MULTIPLY", g.math("SUBTRACT", n, 0.5), 0.9))
    body = g.smooth(0.0, 0.25, g.math("SUBTRACT", radius, d))
    fade = g.math("POWER", g.math("SUBTRACT", 1.0, t), 1.3)
    density = g.math("MULTIPLY", body, g.math("MULTIPLY", fade, 7.0))
    g.volume_out(density, (0.86, 0.86, 0.86, 1.0), anisotropy=0.3)


def _fire():
    """Flame tongue rising from the bottom of the frame. Seamless loop: two noise samples one period apart are
    cross-faded by t, so frame N wraps to frame 0 without a jump."""
    _, mat = _domain("Fire")
    g = _G(mat)
    t = g.value(0.0, "t")
    p = g.coords()
    x, y, z = g.separate(p)[0], g.separate(p)[1], g.separate(p)[2]
    up = g.math("ADD", z, 1.0)                                    # 0 at the bottom of the frame .. 2 at the top
    scroll = g.vadd(p, g.combine(0.0, 0.0, g.math("MULTIPLY", t, -1.2)))
    scroll2 = g.vadd(p, g.combine(0.0, 0.0, g.math("MULTIPLY", g.math("SUBTRACT", t, 1.0), -1.2)))
    na = g.noise4(scroll, g.math("MULTIPLY", t, 1.0), scale=2.6, detail=4.0, rough=0.55)
    nb = g.noise4(scroll2, g.math("MULTIPLY", g.math("SUBTRACT", t, 1.0), 1.0), scale=2.6, detail=4.0, rough=0.55)
    n = g.math("ADD", g.math("MULTIPLY", na, g.math("SUBTRACT", 1.0, t)), g.math("MULTIPLY", nb, t))
    width = g.math("MULTIPLY", g.math("SUBTRACT", 1.0, g.math("DIVIDE", up, 1.9), clamp=True), 0.62)
    r = g.length(g.combine(x, y, 0.0))
    shape = g.math("SUBTRACT", g.math("ADD", width, g.math("MULTIPLY", g.math("SUBTRACT", n, 0.5), 0.9)), r)
    base = g.smooth(0.0, 0.35, up)                                # soft rounded base instead of a cut at the frame edge
    body = g.math("MULTIPLY", g.smooth(0.0, 0.12, shape), base)
    density = g.math("MULTIPLY", body, 2.5)
    heat = g.math("MULTIPLY", g.math("ADD", g.math("SUBTRACT", 1.0, g.math("DIVIDE", up, 1.7)), g.math("MULTIPLY", n, 0.5)),
                  1.0, clamp=True)
    col = g.ramp(heat, [(0.0, (0.25, 0.02, 0.0, 1)), (0.35, (0.9, 0.22, 0.02, 1)), (0.7, (1.0, 0.62, 0.12, 1)),
                        (1.0, (1.0, 0.82, 0.4, 1))])
    strength = g.math("MULTIPLY", g.math("POWER", heat, 1.6), 0.9)
    g.volume_out(density, (0.05, 0.03, 0.02, 1.0), strength, col)


def _emissive_mask(g, mask, color_fac, stops, strength=6.0):
    """Surface: emission where mask is 1, see-through where 0 (alpha = mask in the PNG)."""
    col = g.ramp(color_fac, stops)
    em = g.node("ShaderNodeEmission")
    g.link(col, em.inputs["Color"])
    em.inputs["Strength"].default_value = strength
    tr = g.node("ShaderNodeBsdfTransparent")
    mix = g.node("ShaderNodeMixShader")
    g.link(mask, mix.inputs["Fac"])
    g.link(tr.outputs[0], mix.inputs[1])
    g.link(em.outputs[0], mix.inputs[2])
    g.surface_out(mix.outputs[0])


def _flat_quad(name, size=2.0):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=size / 2)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    o.rotation_euler = (math.radians(90), 0, 0)   # face the camera (camera looks along +Y)
    bpy.context.scene.collection.objects.link(o)
    mat = bpy.data.materials.new("M_" + name)
    me.materials.append(mat)
    return o, mat


def _muzzle_flash():
    """Front view of a muzzle flash: hot white core, 4-7 star petals with ragged edges. 'v' = variant seed (0..3)."""
    _, mat = _flat_quad("Muzzle")
    g = _G(mat)
    v = g.value(0.0, "t")                                          # variant: t = 0, 1/3, 2/3, 1
    p = g.coords()
    x, y = g.separate(p)[0], g.separate(p)[1]
    r = g.length(g.combine(x, y, 0.0))
    ang = g.math("ARCTAN2", y, x)
    petals = g.math("ADD", 5.0, g.math("MULTIPLY", v, 2.0))          # 5..7 petals
    star = g.math("POWER", g.math("ABSOLUTE", g.math("COSINE", g.math("MULTIPLY", ang, g.math("MULTIPLY", petals, 0.5)))), 6.0)
    rag = g.noise4(g.vscale(p, 1.0), g.math("MULTIPLY", v, 7.0), scale=5.0, detail=3.0)
    reach = g.math("ADD", 0.22, g.math("MULTIPLY", star, g.math("ADD", 0.5, g.math("MULTIPLY", rag, 0.35))))
    mask = g.math("ADD", g.smooth(0.0, 0.25, g.math("SUBTRACT", reach, r)),
                  g.smooth(0.0, 0.18, g.math("SUBTRACT", 0.2, r)), clamp=True)
    heat = g.math("SUBTRACT", 1.0, g.math("DIVIDE", r, reach), clamp=True)
    _emissive_mask(g, mask, heat, [(0.0, (1.0, 0.35, 0.05, 1)), (0.45, (1.0, 0.72, 0.25, 1)), (1.0, (1.0, 0.98, 0.9, 1))], 1.4)


def _glow():
    """Soft round dot: gaussian falloff, white (Unity colours it per effect)."""
    _, mat = _flat_quad("Glow")
    g = _G(mat)
    g.value(0.0, "t")
    p = g.coords()
    x, y = g.separate(p)[0], g.separate(p)[1]
    r = g.length(g.combine(x, y, 0.0))
    mask = g.math("EXPONENT", g.math("MULTIPLY", g.math("POWER", r, 2.0), -9.0))
    core = g.math("SUBTRACT", 1.0, g.math("DIVIDE", r, 0.35), clamp=True)
    _emissive_mask(g, mask, core, [(0.0, (1, 1, 1, 1)), (1.0, (1, 1, 1, 1))], 1.0)


SHADERS = {"Explosion": _explosion, "Smoke": _smoke, "Fire": _fire, "MuzzleFlash": _muzzle_flash, "Glow": _glow}


# ---------------------------------------------------------------- flipbook rendering

def frame_count(spec):
    return spec["cols"] * spec["rows"]


def frame_times(spec):
    """t per frame. One-shots end on t = 1 (the effect is gone); loops stop one step short so the last frame flows into
    frame 0; a single frame is t = 0."""
    n = frame_count(spec)
    if n == 1:
        return [0.0]
    return [i / n for i in range(n)] if spec["loop"] else [i / (n - 1) for i in range(n)]


def sheet_size(spec):
    return spec["cols"] * spec["framePx"], spec["rows"] * spec["framePx"]


def frame_origin(i, spec):
    """Top-left pixel of frame i in the sheet (row 0 at the top), like Unity's Texture Sheet Animation."""
    return (i % spec["cols"]) * spec["framePx"], (i // spec["cols"]) * spec["framePx"]


def render_flipbook(name, spec, out_path, frame_px=None, frames=None):
    """Renders every frame and packs the sheet. frame_px/frames override for quick tests. Returns per-frame alpha
    coverage (fraction of pixels with alpha > 0.02), useful to check that one-shots grow and fade out."""
    px = frame_px or spec["framePx"]
    scene = _scene(px, spec["samples"])
    SHADERS[name]()
    fx_objects = [o for o in scene.objects if o.type == "MESH"]
    scene.render.use_persistent_data = True     # keep the scene compiled between frames
    times = frame_times(spec)
    if frames:
        times = times[:frames]
    cols, rows = spec["cols"], spec["rows"]
    sheet = np.zeros((rows * px, cols * px, 4), dtype=np.float32)   # row 0 = top of the image
    tmp = tempfile.mkdtemp(prefix="ss-vfx-")
    coverage = []
    for i, t in enumerate(times):
        for o in fx_objects:
            o["fx_t"] = float(t)
            o.update_tag()
        scene.render.filepath = os.path.join(tmp, f"f{i:03d}.png")
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath)
        a = np.empty(px * px * 4, dtype=np.float32)
        img.pixels.foreach_get(a)                                   # stored bytes / 255, bottom row first
        a = a.reshape(px, px, 4)[::-1]
        bpy.data.images.remove(img)
        x0, y0 = (i % cols) * px, (i // cols) * px
        sheet[y0:y0 + px, x0:x0 + px] = a
        coverage.append(float((a[..., 3] > 0.02).mean()))
    shutil.rmtree(tmp, ignore_errors=True)
    w, h = cols * px, rows * px
    out = bpy.data.images.new("T_FX_" + name, w, h, alpha=True)
    out.pixels.foreach_set(sheet[::-1].reshape(-1))
    out.filepath_raw = out_path
    out.file_format = "PNG"
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out.save()
    bpy.data.images.remove(out)
    return coverage


# ---------------------------------------------------------------- VFX meshes (go through pipeline.process_asset)

def _link(name, bm, mat):
    return samples._obj(name, bm, mat)


def shockwave_ring():
    """Ring on the ground plane, 1 m outer radius (Unity scales it up over the shockwave's life). The inner edge sits 2 cm
    up: a slight lip that catches light, and a non-zero height for the pipeline's scale check."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    seg, r0, r1 = 48, 0.72, 1.0
    inner = [bm.verts.new((r0 * math.cos(2 * math.pi * i / seg), r0 * math.sin(2 * math.pi * i / seg), 0.02)) for i in range(seg)]
    outer = [bm.verts.new((r1 * math.cos(2 * math.pi * i / seg), r1 * math.sin(2 * math.pi * i / seg), 0)) for i in range(seg)]
    for i in range(seg):
        j = (i + 1) % seg
        f = bm.faces.new((inner[i], outer[i], outer[j], inner[j]))
        u0, u1 = i / seg, (i + 1) / seg
        for loop, (u, v) in zip(f.loops, ((u0, 0), (u0, 1), (u1, 1), (u1, 0))):
            loop[uv].uv = (u, v)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    return [_link("ShockwaveRing", bm, samples._mat("M_FxShockwave", (1.0, 0.85, 0.6), 1.0))]


def _chunk(seed, size, squash, jag):
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=size)
    for v in bm.verts:
        k = 1.0 + rnd.uniform(-jag, jag)
        v.co = Vector((v.co.x * k, v.co.y * k * squash[0], v.co.z * k * squash[1]))
    return bm


def debris_rock():
    """Angular rock/concrete chunk, about 12 cm."""
    bm = _chunk(11, 0.06, (0.85, 0.7), 0.35)
    return [_link("DebrisRock", bm, samples._mat("M_FxDebrisRock", (0.42, 0.4, 0.37), 0.95))]


def debris_metal():
    """Bent steel shard, about 16 cm: a thin plate with one fold."""
    bm = bmesh.new()
    pts = [(-0.08, 0.0), (-0.02, 0.05), (0.07, 0.03), (0.08, -0.04), (0.0, -0.06)]
    top = [bm.verts.new((x, y, 0.004 + (0.02 if x > 0.02 else 0.0))) for x, y in pts]
    bot = [bm.verts.new((x, y, -0.004 + (0.02 if x > 0.02 else 0.0))) for x, y in pts]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.triangulate(bm, faces=bm.faces)
    return [_link("DebrisMetal", bm, samples._mat("M_FxDebrisMetal", (0.32, 0.33, 0.35), 0.45, 0.9))]


def debris_wood():
    """Splinter, about 18 cm: a long thin box with a pointed end."""
    bm = bmesh.new()
    samples._box(bm, (0.16, 0.022, 0.012), (0, 0, 0))
    for v in bm.verts:
        if v.co.x > 0.07:
            v.co.y *= 0.2
            v.co.x += 0.02
    return [_link("DebrisWood", bm, samples._mat("M_FxDebrisWood", (0.55, 0.4, 0.24), 0.85))]


def shell_casing():
    """5.56 mm brass case: 45 mm long, 9.5 mm across, closed base, open mouth."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.0048, radius2=0.0042, depth=0.045)
    return [_link("ShellCasing", bm, samples._mat("M_FxBrass", (0.78, 0.6, 0.26), 0.3, 1.0))]


def muzzle_cone():
    """Side view of a flash: 3 quads crossed at 60 degrees, 0.35 m long along +Z (the pivot sits at the muzzle).
    Each quad shows the MuzzleFlash flipbook with UV v running from the muzzle (0) to the tip (1)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    length, half = 0.35, 0.09
    for k in range(3):
        a = math.pi * k / 3
        dx, dy = math.cos(a) * half, math.sin(a) * half
        vs = [bm.verts.new((-dx, -dy, 0)), bm.verts.new((dx, dy, 0)), bm.verts.new((dx, dy, length)), bm.verts.new((-dx, -dy, length))]
        f = bm.faces.new(vs)
        for loop, c in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[uv].uv = c
    bmesh.ops.triangulate(bm, faces=bm.faces)
    return [_link("MuzzleCone", bm, samples._mat("M_FxMuzzle", (1.0, 0.8, 0.45), 1.0))]


# name -> (builder, category, height). Same shape as samples.SAMPLES so run.py treats both alike.
VFX_MESHES = {
    "ShockwaveRing": (shockwave_ring, "vfx", None),
    "DebrisRock": (debris_rock, "vfx", None),
    "DebrisMetal": (debris_metal, "vfx", None),
    "DebrisWood": (debris_wood, "vfx", None),
    "ShellCasing": (shell_casing, "vfx", None),
    "MuzzleCone": (muzzle_cone, "vfx", None),
}


# ---------------------------------------------------------------- manifest

def recipe_hash(name, spec):
    """What decides the pixels of one sheet: its shader builder, the shared render code and its spec. Docstrings and the
    other effects' shaders do not count, so editing one effect re-renders only that sheet. "uses" (which effects read the
    sheet) does not change pixels either, so it is left out."""
    h = hashlib.sha256()
    for fn in (SHADERS[name], _scene, _G, _domain, _flat_quad, _emissive_mask, frame_times, render_flipbook):
        h.update(inspect.getsource(fn).encode())
    pixels = {k: v for k, v in spec.items() if k != "uses"}
    h.update(json.dumps({"name": name, **pixels}, sort_keys=True).encode())
    return h.hexdigest()


def manifest_entry(name, spec, png_path, sha):
    w, h = sheet_size(spec)
    return {
        "name": name,
        "texture": "Flipbooks/" + os.path.basename(png_path),
        "cols": spec["cols"], "rows": spec["rows"], "frames": frame_count(spec), "framePx": spec["framePx"],
        "width": w, "height": h,
        "fps": spec["fps"], "loop": spec["loop"], "blend": spec["blend"],
        "uses": sorted(spec["uses"]),
        "sha256": sha,
    }


def load_manifest(path=MANIFEST):
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return {e["name"]: e for e in json.load(f).get("flipbooks", [])}


def write_manifest(entries, path=MANIFEST):
    data = {
        "schema": SCHEMA,
        "generator": "apps/unity-studio/BlenderPipeline~/vfx.py",
        "blender": bpy.app.version_string,
        "meshes": sorted("FX_" + n for n in VFX_MESHES),
        "flipbooks": sorted(entries, key=lambda e: e["name"]),
    }
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
    return path
