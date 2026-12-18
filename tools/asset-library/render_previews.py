"""Render a review PNG for each asset in a job file (headless Blender / bpy, CPU Cycles).

    python render_previews.py <job.json>
    job.json: [{"id": "BP-FX-000001", "src": "/abs/file.fbx", "out": "/abs/BP-FX-000001.png"}, ...]

Each file is imported into an empty scene and framed with the Blender pipeline's own render_preview (same camera,
light and size as the processed assets), so every preview in the library looks alike. Prints one JSON line per asset:
{"id", "ok", "meshes", "error"}. Nothing in the source files is changed.
"""
import json
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "apps", "unity-studio", "BlenderPipeline~"))
import pipeline  # noqa: E402  (render_preview)


def import_file(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        raise ValueError(f"unsupported format {ext}")


def main(job_path):
    with open(job_path, encoding="utf-8") as f:
        job = json.load(f)
    for item in job:
        try:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            import_file(item["src"])
            bpy.context.view_layer.update()
            meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
            if not meshes:
                raise ValueError("no mesh in file")
            pipeline.render_preview(meshes, item["out"])
            print(json.dumps({"id": item["id"], "ok": os.path.exists(item["out"]), "meshes": len(meshes)}), flush=True)
        except Exception as e:  # one bad file must not stop the rest
            print(json.dumps({"id": item["id"], "ok": False, "error": str(e)}), flush=True)


if __name__ == "__main__":
    main(sys.argv[-1])
