"""
Headless build + bake + export of assets/models/violin.glb:

    "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b --factory-startup ^
        --python tools/blender/export_violin.py

The model is built in the startup scene: Blender 5.2's glTF exporter crashes
when the exported objects live in a scene other than the context scene.
"""
import os
import sys

import bpy

NAADA_REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
bpy.context.scene.name = "Naada Violin"  # SCENE_NAME in build_violin.py
exec(open(os.path.join(NAADA_REPO, "tools", "blender", "build_violin.py"), encoding="utf-8").read())

counts = build()
print("meshes: %d, vertices: %d" % (len(counts), sum(counts.values())))
path, size = bake_and_export()
print("wrote %s (%.0f KB)" % (path, size / 1024))
sys.stdout.flush()
