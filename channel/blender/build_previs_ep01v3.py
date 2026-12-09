"""Blender preview for the 1-minute Episode 1 (episodes/EP01_REMAKE_SCRIPT.md): 8 shots, start + end frame each.

Reuses Milo, Buffer and the sets from build_previs.py and adds the two new shots
(notification stampede, Recently Deleted).

Run headless (no window, no sound):
  /Applications/Blender.app/Contents/MacOS/Blender -b -P blender/build_previs_ep01v3.py -- flow/blender_v3
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_previs as B  # noqa: E402
import bpy  # noqa: E402

OUT = sys.argv[-1]
B.OUT = OUT
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)

_reset = B.reset


def reset(*a, **k):
    _reset(*a, **k)
    sc = bpy.context.scene
    sc.render.resolution_percentage = 50   # preview: 540x960
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True


B.reset = reset


def rename(fn, name):
    def run(end=False):
        orig = B.render
        B.render = lambda _n, blend=False: orig(f"{name}_{'end' if end else 'start'}", blend)
        try:
            fn(end)
        finally:
            B.render = orig
    return run


def shot3_notifs(end=False):
    reset('#5a2fe0', 1.0)
    B.tiles()
    # the wave of red notification bubbles behind them
    for i in range(26):
        x = -6.5 + (i % 7) * 0.55 + (2.0 if end else 0.0)
        y = 0.9 + (i // 7) * 1.05 + (i * 0.37 % 1) * 0.4
        z = -2.6 + (i * 0.71 % 1) * 5.2
        B.box(None, '#ff2d3f', (x, y, z), (0.9, 0.9, 0.9), bevel=0.32, rough=0.3, rz=(i % 4) * 0.25, emit=0.15)
        if i % 3 == 0:
            B.text(('47', '99+', '1')[i % 3 // 1 % 3], '#ffffff', (x + 0.47, y, z), 0.32, right=(0, 0, -1), emit=2.0)
    B.milo((0.6 if end else 0.0, 0, 0.2), rot_y=0.0, swing=1.0, fear=1, arm_up=0.2, lean=-0.25)
    B.buffer((1.4 if end else 0.9, 2.2, 0.9), 0.85, scared=1, face=0.3)
    B.light('AREA', (4, 8, 7), 1500, '#fff1dc', 7)
    B.light('AREA', (-8, 4, 3), 900, '#ff4a5a', 6)
    B.camera((5.5, 2.4, 8.0), (-1.2, 1.6, 0), 42)
    B.render('shot3_notifs_' + ('end' if end else 'start'))


def shot6_deleted(end=False):
    reset('#120c0a', 1.0)
    B.floor('#3a2f28', rough=0.95)
    cols = ['#d9cbb0', '#9fb4c7', '#c79f9f', '#b5c79f', '#e0d6c2']
    for i in range(70):   # piles of old photos
        x = -3 + (i * 0.37 % 1) * 7
        z = -3 + (i * 0.61 % 1) * 6
        y = 0.05 + (i % 5) * 0.06
        B.box(None, cols[i % 5], (x, y, z), (0.7, 0.04, 0.5), rz=0.0, rx=(i % 7) * 0.05, rough=0.8)
    B.box(None, '#2a211c', (2.6, 2.4, -2.2), (0.15, 1.1, 3.6), bevel=0.05)   # sign board
    B.text('RECENTLY DELETED', '#ff5a4a', (2.5, 2.4, -2.2), 0.42, right=(0, 0, 1), emit=3.0)
    if not end:   # he has just fallen in
        B.milo((0, 0.0, 0), rot_y=0.4, sit=True, fear=1, arm_up=0.5, head_tilt=0.3)
        B.buffer((-0.9, 1.6, 0.7), 0.85, face=0.3)
    else:         # he finds the embarrassing photo
        B.milo((0.3, 0, 0), rot_y=-0.3, fear=1, arm_fwd=1.0, talk=0.8)
        B.box(None, '#9fb4c7', (1.0, 1.35, 0), (0.05, 0.7, 0.9), emit=0.3)
        B.buffer((-0.8, 1.9, 0.8), 0.85, talk=0.6, face=0.3)
    B.light('AREA', (0, 7, 0), 700, '#ffd7a8', 3, look=(0, 0, 0))
    B.light('AREA', (-5, 3, 5), 150, '#8aa0c8', 6)
    B.camera((-6.0, 3.0, 6.5), (0.4, 1.0, 0), 40)
    B.render('shot6_deleted_' + ('end' if end else 'start'))


SHOTS = [
    rename(B.shot1_bedroom, 'c1_bedroom'),
    rename(B.shot2_home, 'c2_inside'),
    rename(shot3_notifs, 'c3_notifs'),
    rename(lambda end: B.shot3_boss(False), 'c4_boss_appears'),
    rename(lambda end: B.shot3_boss(end), 'c5_boss_fight'),
    rename(shot6_deleted, 'c6_deleted'),
    rename(B.shot4_dark, 'c7_darkmode'),
    rename(B.shot5_doors, 'c8_doors'),
]

if __name__ == '__main__':
    for s in SHOTS:
        s(False)
        s(True)
    print('done')
