"""Moving Blender preview of the 1-minute Episode 1: each 8 s shot = start set (4 s) then end set (4 s),
with a slow camera push-in and drift across both halves. Headless, EEVEE, 540x960 at 12 fps.

Run: Blender -b --factory-startup -noaudio -P blender/anim_previs_ep01v3.py -- flow/blender_v3_anim [shot_index]
"""
import os, sys
sys.argv = [a for a in sys.argv]
OUT = sys.argv[sys.argv.index('--') + 1]
ONLY = int(sys.argv[sys.argv.index('--') + 2]) if len(sys.argv) > sys.argv.index('--') + 2 else None
sys.argv = sys.argv[:sys.argv.index('--') + 1] + [OUT]   # keep build_previs_ep01v3 import happy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import build_previs as B  # noqa: E402

FPS, HALF = 12, 48
_reset = B.reset


def reset(*a, **k):
    _reset(*a, **k)
    sc = bpy.context.scene
    try:
        sc.render.engine = 'BLENDER_EEVEE'
    except TypeError:
        sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_percentage = 50
    sc.render.fps = FPS
    sc.render.image_settings.file_format = 'JPEG'


B.reset = reset


def animated(name, half):
    def render(_n, blend=False):
        sc = bpy.context.scene
        cam = sc.camera
        bpy.context.view_layer.update()
        look = cam.location.copy()
        fwd = cam.matrix_world.to_quaternion() @ __import__('mathutils').Vector((0, 0, -1))
        side = cam.matrix_world.to_quaternion() @ __import__('mathutils').Vector((1, 0, 0))
        dist = 1.2
        a0, a1 = (0.0, 0.5) if half == 0 else (0.5, 1.0)
        sc.frame_start, sc.frame_end = 1, HALF
        for f, a in ((1, a0), (HALF, a1)):
            cam.location = look + fwd * (dist * a) + side * (0.35 * a)
            cam.keyframe_insert('location', frame=f)
        for fc in cam.animation_data.action.fcurves if hasattr(cam.animation_data.action, 'fcurves') else []:
            for k in fc.keyframe_points:
                k.interpolation = 'LINEAR'
        sc.render.filepath = f'{OUT}/{name}/{half}_'
        bpy.ops.render.render(animation=True)
        print('rendered', name, half)
    return render


import build_previs_ep01v3 as V  # noqa: E402

V.reset = reset   # the v3 shots call V.reset directly
RAW = [
    ('c1_bedroom', B.shot1_bedroom), ('c2_inside', B.shot2_home), ('c3_notifs', V.shot3_notifs),
    ('c4_boss_appears', lambda end: B.shot3_boss(False)), ('c5_boss_fight', B.shot3_boss),
    ('c6_deleted', V.shot6_deleted), ('c7_darkmode', B.shot4_dark), ('c8_doors', B.shot5_doors),
]
for i, (name, fn) in enumerate(RAW):
    if ONLY is not None and i != ONLY:
        continue
    for half in (0, 1):
        B.render = animated(name, half)
        fn(bool(half))
print('done')
