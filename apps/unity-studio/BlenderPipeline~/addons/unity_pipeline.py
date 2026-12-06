# Blender add-on: "Unity Pipeline" panel (3D View > Sidebar > Unity). Install: Edit > Preferences > Add-ons > Install
# from disk > this file. Buttons:
#   Check      - runs the pipeline's checks on the selected meshes / armature without changing anything
#                (naming, applied transforms, UVs, tangents, zero-area faces, non-manifold edges, bone names/roots)
#   Export     - saves the .blend, then runs scripts/pipeline.py process (bake, LODs, collider, FBX/GLB, sidecar) in a
#                background Blender and scripts/sync_unity.py, and shows the report. Unity picks the files up on focus.
bl_info = {
    'name': 'Unity Pipeline (SPECIAL SOLDIER studio)',
    'author': 'robot-platform game studio',
    'version': (1, 0, 0),
    'blender': (5, 0, 0),
    'location': 'View3D > Sidebar > Unity',
    'category': 'Import-Export',
}

import json
import os
import subprocess
import sys

import bpy

PIPE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(PIPE, 'scripts')


def _pipeline():
    if SCRIPTS not in sys.path:
        sys.path.insert(0, SCRIPTS)
    import pipeline  # noqa: E402  (same checks as the batch pipeline)
    return pipeline


class UNITYPIPE_OT_check(bpy.types.Operator):
    bl_idname = 'unitypipe.check'
    bl_label = 'Check selection'
    bl_description = 'Run the Unity export checks on the selected objects (read-only)'

    def execute(self, context):
        P = _pipeline()
        props = context.scene.unity_pipe
        rep = P.Report()
        name = props.asset_name
        cat = props.category
        if not name.startswith(P.PREFIX.get(cat, '')) or not name.split('_', 1)[-1][:1].isupper():
            rep.add(name, 'error', 'naming', f'asset name should be {P.PREFIX.get(cat, "")}PascalCase')
        objs = context.selected_objects or list(context.scene.objects)
        for o in objs:
            if o.type == 'MESH':
                P.check_mesh(o, rep, name)
            elif o.type == 'ARMATURE':
                P.check_rig(o, rep, name)
        props.last_report = json.dumps(rep.items)
        n_err = len(rep.errors)
        self.report({'ERROR' if n_err else 'INFO'}, f'{n_err} errors, {len(rep.items) - n_err} notes (see panel)')
        return {'FINISHED'}


class UNITYPIPE_OT_export(bpy.types.Operator):
    bl_idname = 'unitypipe.export'
    bl_label = 'Export to Unity'
    bl_description = 'Save, run the full pipeline on this .blend in a background Blender, then copy changed assets into Unity'

    def execute(self, context):
        props = context.scene.unity_pipe
        if not bpy.data.filepath:
            self.report({'ERROR'}, 'Save the .blend first'); return {'CANCELLED'}
        bpy.ops.wm.save_mainfile()
        blender = bpy.app.binary_path
        cmd = [blender, '-b', '--factory-startup', '-P', os.path.join(SCRIPTS, 'pipeline.py'), '--',
               'process', '--blend', bpy.data.filepath, '--name', props.asset_name, '--category', props.category]
        r = subprocess.run(cmd, capture_output=True, text=True)
        s = subprocess.run([sys.executable, os.path.join(SCRIPTS, 'sync_unity.py')], capture_output=True, text=True)
        rep_path = os.path.join(PIPE, 'exports', 'report.json')
        items = json.load(open(rep_path))['items'] if os.path.exists(rep_path) else []
        props.last_report = json.dumps([i for i in items if i['asset'] == props.asset_name])
        ok = r.returncode == 0 and s.returncode == 0
        self.report({'INFO' if ok else 'ERROR'}, (s.stdout.strip().splitlines() or ['sync: no output'])[-1] if ok else
                    f'pipeline exit {r.returncode}, sync exit {s.returncode}: {(r.stderr or s.stdout)[-300:]}')
        return {'FINISHED' if ok else 'CANCELLED'}


class UnityPipeProps(bpy.types.PropertyGroup):
    asset_name: bpy.props.StringProperty(name='Asset', default='SM_NewProp')
    category: bpy.props.EnumProperty(name='Category', items=[
        ('props', 'Prop (SM_)', ''), ('environments', 'Environment (ENV_)', ''),
        ('weapons', 'Weapon (WP_)', ''), ('characters', 'Character (SK_)', '')])
    last_report: bpy.props.StringProperty(default='[]')


class UNITYPIPE_PT_panel(bpy.types.Panel):
    bl_label = 'Unity Pipeline'
    bl_space_type = 'VIEW_3D'
    bl_region_type = 'UI'
    bl_category = 'Unity'

    def draw(self, context):
        p = context.scene.unity_pipe
        col = self.layout.column()
        col.prop(p, 'asset_name'); col.prop(p, 'category')
        col.operator('unitypipe.check', icon='CHECKMARK')
        col.operator('unitypipe.export', icon='EXPORT')
        for item in json.loads(p.last_report or '[]')[:12]:
            col.label(text=f"{item['level']}: {item['check']}: {item['message']}"[:90],
                      icon={'error': 'ERROR', 'warning': 'INFO'}.get(item['level'], 'DOT'))


CLASSES = (UnityPipeProps, UNITYPIPE_OT_check, UNITYPIPE_OT_export, UNITYPIPE_PT_panel)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.unity_pipe = bpy.props.PointerProperty(type=UnityPipeProps)


def unregister():
    del bpy.types.Scene.unity_pipe
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)
