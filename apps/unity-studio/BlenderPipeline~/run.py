"""
Run the Blender -> Unity pipeline.

  blender --background --factory-startup --python run.py -- [options]      (Blender 5.3, BLENDER_EXE)
  python run.py [options]                                                   (Python 3.13 with `pip install bpy==5.3.0`)

Options
  --samples                 build the procedural sample props (samples.py)
  --characters              build the procedural rigged characters (characters.py -> rig_pipeline.py)
  --source FILE --category C [--name N] [--height M]   one outside file
  --jobs jobs.json          a list of {source, category, name?, height?, glb?} (paths relative to the json)
  --out DIR                 default: apps/unity-studio/Assets/_Project/Art/Pipeline
  --force                   rebuild even when the recipe hash is unchanged
  --glb                     also write a GLB of LOD0 next to each FBX
  --vfx                     VFX sources (vfx.py): FX_ meshes through the same pipeline, flipbook sprite sheets
                            (Cycles CPU) into Assets/_Project/Art/VFX/Flipbooks + vfx-manifest.json

Incremental: an asset is rebuilt only when its recipe hash (source sha256 + pipeline.py + samples.py + budgets.json + spec)
changes or its FBX is missing / was edited (sha256 differs). The FBX writer stamps a creation time, so the export hash alone
cannot tell "unchanged"; the recipe hash can. Logs go to BlenderPipeline~/logs/.
"""
import argparse
import datetime
import hashlib
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import pipeline      # noqa: E402
import samples       # noqa: E402
import vfx           # noqa: E402
import characters    # noqa: E402
import rig_pipeline  # noqa: E402

DEFAULT_OUT = os.path.normpath(os.path.join(HERE, "..", "Assets", "_Project", "Art", "Pipeline"))


def _args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--samples", action="store_true")
    p.add_argument("--characters", action="store_true", help="build the procedural rigged characters (characters.py)")
    p.add_argument("--source")
    p.add_argument("--category", default="prop")
    p.add_argument("--name")
    p.add_argument("--height", type=float)
    p.add_argument("--jobs")
    p.add_argument("--out", default=DEFAULT_OUT)
    p.add_argument("--force", action="store_true")
    p.add_argument("--glb", action="store_true")
    p.add_argument("--previews", help="folder for 3/4 view PNGs (Cycles CPU)")
    p.add_argument("--vfx", action="store_true")
    return p.parse_args(argv)


def _file_hash(path):
    return pipeline.sha256_file(path) if os.path.exists(path) else "missing"


def recipe_hash(spec, source_hash):
    h = hashlib.sha256()
    files = ["pipeline.py", "samples.py", "budgets.json"]
    if spec.get("category") == "vfx":
        files.append("vfx.py")                            # only FX_ meshes, so editing it never rebuilds the props
    if spec.get("category") == "character":
        files += ["rig_pipeline.py", "characters.py"]
    for f in files:
        h.update(_file_hash(os.path.join(HERE, f)).encode())
    clean = {k: v for k, v in spec.items() if k not in ("build",)}
    h.update(json.dumps(clean, sort_keys=True).encode())
    h.update(source_hash.encode())
    return h.hexdigest()


def collect(a):
    specs = []
    if a.samples:
        for name, (build, cat, height) in samples.SAMPLES.items():
            specs.append({"name": name, "category": cat, "height": height, "source": f"samples.py:{name}",
                          "build": build, "glb": a.glb})
    if a.vfx:
        for name, (build, cat, height) in vfx.VFX_MESHES.items():
            specs.append({"name": name, "category": cat, "height": height, "source": f"vfx.py:{name}",
                          "build": build, "glb": a.glb})
    if a.characters:
        for name, (build, cat, height) in characters.CHARACTERS.items():
            specs.append({"name": name, "category": cat, "height": height, "source": f"characters.py:{name}",
                          "build": build})
    if a.source:
        specs.append({"source": os.path.abspath(a.source), "category": a.category, "name": a.name, "height": a.height, "glb": a.glb})
    if a.jobs:
        base = os.path.dirname(os.path.abspath(a.jobs))
        with open(a.jobs, encoding="utf-8") as f:
            for j in json.load(f):
                j = dict(j)
                j["source"] = os.path.normpath(os.path.join(base, j["source"]))
                j.setdefault("glb", a.glb)
                specs.append(j)
    return specs


def build_flipbooks(force, log):
    """Renders each flipbook whose recipe (vfx.py + its spec) changed or whose PNG is missing/edited."""
    old = vfx.load_manifest()
    entries, built, failed = [], 0, 0
    for name, spec in vfx.FLIPBOOKS.items():
        png = os.path.join(vfx.FLIPBOOK_DIR, f"T_FX_{name}.png")
        rh = vfx.recipe_hash(name, spec)
        prev = old.get(name)
        if (not force and prev and prev.get("recipeSha256") == rh and os.path.exists(png)
                and _file_hash(png) == prev.get("sha256")):
            e = vfx.manifest_entry(name, spec, png, prev["sha256"])   # refresh metadata such as "uses"
            e["recipeSha256"] = rh
            e["coverage"] = prev.get("coverage", [])
            entries.append(e)
            log.append(f"SKIP  T_FX_{name} (recipe unchanged)")
            continue
        t0 = time.time()
        try:
            cov = vfx.render_flipbook(name, spec, png)
            e = vfx.manifest_entry(name, spec, png, _file_hash(png))
            e["recipeSha256"] = rh
            e["coverage"] = [round(c, 3) for c in cov]
            entries.append(e)
            built += 1
            log.append(f"BUILD T_FX_{name}: {e['width']}x{e['height']}, {e['frames']} frames, {time.time() - t0:.0f}s")
        except Exception as ex:
            failed += 1
            log.append(f"FAIL  T_FX_{name}: {type(ex).__name__}: {ex}")
            if prev:
                entries.append(prev)
    path = vfx.write_manifest(entries)
    log.append(f"flipbooks: built {built}, failed {failed} -> {path}")
    return failed


def main():
    a = _args()
    budgets = pipeline.load_budgets()
    os.makedirs(a.out, exist_ok=True)
    old_path = os.path.join(a.out, "pipeline-manifest.json")
    old = {}
    if os.path.exists(old_path):
        with open(old_path, encoding="utf-8") as f:
            old = {e["name"]: e for e in json.load(f).get("assets", [])}
    specs = collect(a)
    if not specs:
        print("nothing to do: pass --samples, --vfx, --characters, --source or --jobs")
        return 2
    entries, log = [], []
    built = skipped = failed = 0
    for spec in specs:
        t0 = time.time()
        build = spec.pop("build", None)
        src_hash = "procedural" if build else _file_hash(spec["source"])
        rh = recipe_hash(spec, src_hash)
        name = pipeline.asset_name(spec.get("name") or spec["source"], spec["category"], budgets)
        prev = old.get(name)
        fbx_now = os.path.join(a.out, prev["fbx"]) if prev else None
        if (not a.force and prev and prev.get("recipeSha256") == rh and fbx_now and os.path.exists(fbx_now)
                and _file_hash(fbx_now) == prev.get("fbxSha256")):
            entries.append(prev)
            skipped += 1
            log.append(f"SKIP  {name} (recipe unchanged)")
            continue
        try:
            spec["sourceHash"] = src_hash
            if a.previews:
                spec["preview"] = os.path.join(os.path.abspath(a.previews), name + ".png")
            proc = rig_pipeline.process_character if spec["category"] == "character" else pipeline.process_asset
            e = proc(spec, a.out, budgets, build=build)
            e.pop("sourceHash", None)
            e["recipeSha256"] = rh
            entries.append(e)
            built += 1
            lods = "/".join(str(l["tris"]) for l in e["lods"])
            extra = f", {e['rig']['bones']} bones, clips {'/'.join(c['name'] for c in e['clips'])}" if "rig" in e else ""
            log.append(f"BUILD {name}: tris {lods}, collision {e['collision']}{extra}, {time.time() - t0:.1f}s"
                       + ("".join(f"\n      ! {w}" for w in e["warnings"])))
        except Exception as ex:  # one broken source must not stop the batch
            failed += 1
            log.append(f"FAIL  {name}: {type(ex).__name__}: {ex}")
            if prev:
                entries.append(prev)
    # keep entries of assets that were not part of this run (other job files)
    seen = {e["name"] for e in entries}
    entries += [e for n, e in old.items() if n not in seen]
    path = pipeline.write_manifest(entries, a.out)
    if a.vfx:   # after the meshes: rendering resets the Blender scene
        failed += build_flipbooks(a.force, log)
    summary = f"built {built}, unchanged {skipped}, failed {failed} -> {path}"
    log.append(summary)
    os.makedirs(os.path.join(HERE, "logs"), exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    with open(os.path.join(HERE, "logs", f"run-{stamp}.log"), "w", encoding="utf-8") as f:
        f.write("\n".join(log) + "\n")
    print("\n".join(log))
    return 1 if failed else 0


if __name__ == "__main__":
    code = main()
    if code:
        sys.exit(code)
