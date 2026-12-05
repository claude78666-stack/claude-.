"""Blender preview for STUCK IN MY PHONE Episode 1.

Builds Milo and Buffer from the same measurements as src/phone/kit.tsx, then renders a character
sheet and one key frame per shot, and saves the scene as a .blend file.

Run:  pip install bpy   &&   python3 blender/build_previs.py flow/blender

Coordinates below are written in the kit's convention (y up, characters face +x) and converted
to Blender's (z up) by P().
"""
import math
import sys

import bpy
import bmesh  # noqa: E402  (must come after bpy)
from mathutils import Matrix, Vector

OUT = sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].endswith('.py') else '.'

SKIN, HOODIE, HOODIE_D, JEANS, HAIR, INK = '#ffcfa6', '#f47b20', '#d6621a', '#34406b', '#3b2416', '#15131c'


def P(v):
    return Vector((v[0], -v[2], v[1]))


def S(s):
    if isinstance(s, (int, float)):
        return Vector((s, s, s))
    return Vector((s[0], s[2], s[1]))


def lin(c):
    c = c.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(c[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


MATS = {}


def mat(color, rough=0.6, emit=0.0, metal=0.0, sss=0.0):
    key = (color, rough, emit, metal, sss)
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(color)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = lin(color)
        b.inputs['Emission Strength'].default_value = emit
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.08, 0.04, 0.03)
    MATS[key] = m
    return m


def grp(parent=None, pos=(0, 0, 0), rz=0.0, ry=0.0, scale=1.0):
    e = bpy.data.objects.new('g', None)
    bpy.context.collection.objects.link(e)
    e.parent = parent
    e.location = P(pos)
    e.rotation_euler = (0, -rz, ry)
    e.scale = S(scale)
    return e


def _finish(o, parent, color, pos, scale, rz, rx, **m):
    o.parent = parent
    o.location = P(pos)
    o.scale = S(scale)
    o.rotation_euler = (rx, -rz, 0)
    o.data.materials.append(mat(color, **m))
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def ball(r, parent, color, pos=(0, 0, 0), scale=1.0, rz=0.0, rx=0.0, **m):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=48, ring_count=24)
    return _finish(bpy.context.object, parent, color, pos, scale, rz, rx, **m)


def capsule(r, length, parent, color, pos=(0, 0, 0), scale=1.0, rz=0.0, **m):
    me = bpy.data.meshes.new('capsule')
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=r)
    for v in bm.verts:
        v.co.z += length / 2 if v.co.z > 0 else -length / 2
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('capsule', me)
    bpy.context.collection.objects.link(o)
    return _finish(o, parent, color, pos, scale, rz, 0, **m)


def cyl(parent, color, pos, scale, rz=0.0, **m):
    bpy.ops.mesh.primitive_cylinder_add(radius=1, depth=1, vertices=48)
    return _finish(bpy.context.object, parent, color, pos, scale, rz, 0, **m)


def box(parent, color, pos, scale, rz=0.0, rx=0.0, bevel=0.0, **m):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = _finish(bpy.context.object, parent, color, pos, scale, rz, rx, **m)
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 6
    return o


def hair_cap(parent, pos, rz):
    me = bpy.data.meshes.new('hair')
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=0.445)
    cut = 0.445 * math.cos(math.pi * 0.45)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('hair', me)
    bpy.context.collection.objects.link(o)
    return _finish(o, parent, HAIR, pos, 1, rz, 0, rough=0.85)


def milo(pos=(0, 0, 0), rot_y=0.0, swing=0.0, arm_fwd=0.0, arm_up=0.0, fear=0.0, sleepy=0.0, talk=0.0,
         happy=0.0, sit=False, phone=False, scale=1.0, head_tilt=0.1, lean=0.0):
    root = grp(None, pos, ry=rot_y, scale=scale)
    g = grp(root, rz=lean)
    free = 1 - min(1, max(0, arm_fwd + arm_up))
    opened = (1 + fear * 0.45) * (1 - sleepy * 0.55)
    # hoodie
    capsule(0.21, 0.48, g, HOODIE, (0, 1.0, 0), (1, 1, 1.08), rough=0.8)
    ball(1, g, HOODIE, (-0.16, 1.5, 0), (0.24, 0.2, 0.3), rough=0.8)
    ball(1, g, HOODIE_D, (0.17, 0.86, 0), (0.07, 0.12, 0.17), rough=0.8)
    cyl(g, HOODIE_D, (0, 0.74, 0), (0.215, 0.07, 0.23), rough=0.8)
    for s in (-1, 1):
        cyl(g, '#fff6e8', (0.2, 1.3, s * 0.06), (0.012, 0.2, 0.012), rz=0.12)
        leg = grp(g, (0, 0.72, s * 0.13), rz=1.45 if sit else swing * s)
        capsule(0.078, 0.42, leg, JEANS, (0, -0.3, 0), (1.15, 1, 1.15), rough=0.75)
        ball(1, leg, '#e23d4b', (0.07, -0.6, 0), (0.19, 0.1, 0.12), rough=0.45)
        ball(1, leg, '#fffaf2', (0.07, -0.66, 0), (0.2, 0.05, 0.125))
        arm = grp(g, (0, 1.3, s * 0.28), rz=arm_fwd + arm_up * 2.7 - swing * s * 1.1 * free)
        capsule(0.078, 0.42, arm, HOODIE, (0, -0.26, 0), (1.12, 1, 1.12), rough=0.8)
        cyl(arm, HOODIE_D, (0, -0.47, 0), (0.09, 0.06, 0.09), rough=0.8)
        ball(0.1, arm, SKIN, (0, -0.56, 0), 0.88, sss=0.3)
        ball(0.1, arm, SKIN, (0.06, -0.54, 0), 0.4, sss=0.3)
    if phone:
        ph = grp(g, (0.6, 1.42, 0))
        box(ph, '#22253a', (0, 0, 0), (0.04, 0.56, 0.3), bevel=0.012, rough=0.3, metal=0.4)
        box(ph, '#d9f2ff', (-0.022, 0, 0), (0.005, 0.5, 0.25), emit=3.0)
    # head
    h = grp(g, (0.05, 1.86, 0), rz=head_tilt)
    ball(0.42, h, SKIN, rough=0.55, sss=0.35)
    for s in (-1, 1):
        ball(0.1, h, SKIN, (-0.02, -0.02, s * 0.41), (0.7, 0.9, 0.5), sss=0.35)
    hair_cap(h, (-0.03, 0.03, 0), 0.3)
    for x, y, z, sc in ((0.2, 0.36, 0, 1.5), (0.08, 0.45, 0.12, 1.3), (0.05, 0.46, -0.13, 1.4), (-0.12, 0.44, 0, 1.6),
                        (0.27, 0.27, 0.16, 1.0), (0.27, 0.28, -0.14, 1.1)):
        ball(0.1, h, HAIR, (x, y, z), (sc * 1.2, sc * 0.9, sc * 1.1), rough=0.85)
    ball(0.1, h, '#f5b890', (0.42, -0.07, 0), (0.5, 0.42, 0.5), sss=0.3)
    for s in (-1, 1):
        e = grp(h, (0.355, 0.03, s * 0.155))
        ball(0.1, e, '#ffffff', scale=(0.5, 1.05 * opened, 1.05 + fear * 0.3), rough=0.15)
        ball(0.1, e, '#5a3a22', (0.03, -sleepy * 0.02, 0), (0.35, min(0.6, 0.62 * opened), 0.6 - fear * 0.18), rough=0.2)
        ball(0.04, e, INK, (0.052, -sleepy * 0.02, 0), (0.6, min(0.8, opened) * (1 - fear * 0.3), 0.8 - fear * 0.25), rough=0.1)
        if opened > 0.5:
            ball(0.04, e, '#ffffff', (0.07, 0.03, 0.02), 0.32, emit=2.0)
        if sleepy:
            ball(0.1, e, '#d8a4b8', (0, -0.11, 0), (0.3, 0.14, 0.95), rough=0.8)
        box(h, HAIR, (0.385, 0.2 + fear * 0.05 - sleepy * 0.035, s * 0.155), (0.03, 0.035, 0.16),
            rx=s * (fear * 0.45 - sleepy * 0.25 - happy * 0.1), rough=0.85)
        ball(0.1, h, '#ff9d8f', (0.3, -0.12, s * 0.25), (0.2, 0.5, 0.7), rough=0.9)
    ball(0.1, h, '#3a0f18', (0.375, -0.21, 0), (0.4, 0.18 + max(fear * 0.75, talk * 0.95), 0.62 + fear * 0.45 + happy * 0.4))
    if talk > 0.4 or fear > 0.6:
        ball(0.1, h, '#ff6f7d', (0.385, -0.25 - fear * 0.03, 0), (0.3, 0.2, 0.4))
    return root


def buffer(pos, scale=1.0, spin=0.0, talk=0.0, scared=0.0, face=0.0):
    """face = rotation about the up axis; 0 faces +z like the kit, pi/2 faces +x."""
    root = grp(None, pos, ry=face, scale=scale)
    ring = grp(root, rz=-spin)
    for i in range(8):
        a, k = i / 8 * math.tau, i / 7
        c = '#ffffff' if k > 0.6 else '#a8ecff' if k > 0.3 else '#45c8ff'
        ball(0.1, ring, c, (math.cos(a) * 0.43, math.sin(a) * 0.43, 0), 0.45 + k * 0.8, emit=2.5 + k * 3)
    ball(1, root, '#f2fdff', scale=0.25, rough=0.3, emit=0.5)
    for s in (-1, 1):
        ball(0.1, root, INK, (s * 0.09, 0.04, 0.22), (0.42, 0.3 + scared * 0.45, 0.2))
        ball(0.1, root, '#ff9fb0', (s * 0.15, -0.04, 0.2), (0.35, 0.22, 0.1))
    ball(0.1, root, '#3a0f18', (0, -0.09, 0.225), (0.5, 0.09 + max(talk, scared * 0.6) * 0.55, 0.2))
    lamp = bpy.data.lights.new('buf', 'POINT')
    lamp.energy, lamp.color = 60 * scale, lin('#7fe9ff')[:3]
    o = bpy.data.objects.new('buf', lamp)
    bpy.context.collection.objects.link(o)
    o.parent = root
    return root


def light(kind, pos, energy, color='#ffffff', size=3.0, look=(0, 1, 0)):
    d = bpy.data.lights.new(kind, kind)
    d.energy, d.color = energy, lin(color)[:3]
    if kind == 'AREA':
        d.size = size
    o = bpy.data.objects.new(kind, d)
    bpy.context.collection.objects.link(o)
    o.location = P(pos)
    o.rotation_euler = (P(look) - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o


def camera(pos, look, fov=30, ortho=None):
    d = bpy.data.cameras.new('cam')
    if ortho:
        d.type, d.ortho_scale = 'ORTHO', ortho
    else:
        d.sensor_fit, d.angle = 'VERTICAL', math.radians(fov)
    o = bpy.data.objects.new('cam', d)
    bpy.context.collection.objects.link(o)
    o.location = P(pos)
    o.rotation_euler = (P(look) - o.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o


def reset(world='#101018', strength=1.0, w=1080, h=1920):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    sc.view_settings.view_transform = 'Standard'
    import addon_utils
    addon_utils.enable('cycles', default_set=True)
    sc.render.engine = 'CYCLES'   # CPU path tracing: works on a machine with no graphics card
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    wd = bpy.data.worlds.new('w')
    wd.use_nodes = True
    bg = wd.node_tree.nodes['Background']
    bg.inputs[0].default_value = lin(world)
    bg.inputs[1].default_value = strength
    sc.world = wd


def render(name, blend=False):
    bpy.context.scene.render.filepath = f'{OUT}/{name}.jpg'
    bpy.ops.render.render(write_still=True)
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{name}.blend')
    print('rendered', name)


def text(body, color, pos, size, right=(0, 0, 1), up=(0, 1, 0), depth=0.04, **m):
    """Extruded label. `right` and `up` say how it sits in the kit's coordinates."""
    bpy.ops.object.text_add()
    o = bpy.context.object
    o.data.body, o.data.align_x, o.data.align_y = body, 'CENTER', 'CENTER'
    o.data.size, o.data.extrude = size, depth
    r, u = P(right).normalized(), P(up).normalized()
    n = r.cross(u)
    mw = Matrix(((r.x, u.x, n.x, 0), (r.y, u.y, n.y, 0), (r.z, u.z, n.z, 0), (0, 0, 0, 1)))
    mw.translation = P(pos)
    o.matrix_world = mw
    o.data.materials.append(mat(color, **m))
    return o


def floor(color, y=0.0, size=60, **m):
    return box(None, color, (0, y - 0.05, 0), (size, 0.1, size), **m)


def studio():
    light('AREA', (5, 6, 6), 900, '#fff4e6', 5)
    light('AREA', (-4, 3, 6), 300, '#cfe0ff', 6)
    light('AREA', (-5, 5, -6), 500, '#ffd9f5', 4)


# ---------------------------------------------------------------- character sheet
def sheet():
    reset('#c9ccd4', 1.0, 1920, 720)
    studio()
    # camera looks down -z (kit), so +x is screen right; rot_y turns Milo toward the camera
    for i, r in enumerate((-math.pi / 2, -math.pi / 4, 0, math.pi / 2)):
        milo((-5.4 + i * 1.75, 0, 0), rot_y=r, head_tilt=0.03)
    for i, kw in enumerate((dict(), dict(sleepy=1), dict(fear=1, arm_up=0.8), dict(happy=1, talk=0.5))):
        milo((2.0 + i * 1.45, 0, 0), rot_y=-math.pi / 2 + 0.25, head_tilt=0.03, **kw)
    buffer((2.6, 2.95, 0), 0.9)
    buffer((5.6, 2.95, 0), 0.9, scared=1)
    camera((0.5, 1.75, 30), (0.5, 1.75, 0), ortho=14.6)
    render('character_sheet', blend=True)


# ---------------------------------------------------------------- shots
# Every shot renders a START and an END key frame, matching the beats in flow/SHOT_BIBLE.md.
def shot1_bedroom(end=False):
    reset('#060814', 1.0)
    floor('#1a1d33', rough=0.9)
    box(None, '#2b3157', (-0.2, 0.3, 0), (3.2, 0.6, 2.2), bevel=0.12, rough=0.9)      # mattress
    box(None, '#4a63c9', (0.5, 0.66, 0), (1.9, 0.14, 2.24), bevel=0.06, rough=0.95)   # duvet
    box(None, '#e9ecff', (-1.45, 0.72, 0), (0.5, 0.2, 1.3), bevel=0.09, rough=0.95)   # pillow
    box(None, '#1c2040', (-1.9, 0.9, 0), (0.16, 1.8, 2.4), bevel=0.05)                # headboard
    box(None, '#141732', (-2.1, 2.5, 0), (0.1, 5, 9), rough=0.95)                     # wall
    box(None, '#f2c94c', (-2.02, 2.9, -1.9), (0.04, 0.9, 0.7), emit=0.4)              # poster
    box(None, '#0c0e1f', (-2.02, 3.0, 1.9), (0.05, 0.5, 1.2), bevel=0.04)             # wall clock
    text('3:07', '#ff4d5e', (-1.97, 3.0, 1.9), 0.36, right=(0, 0, -1), emit=5.0)
    box(None, '#2a2e52', (-1.6, 0.45, 1.7), (0.8, 0.9, 0.8), bevel=0.05)              # bedside table
    cyl(None, '#ffd98a', (-1.6, 1.15, 1.7), (0.22, 0.4, 0.22), emit=0.25)             # lamp (off)
    if not end:
        milo((-0.75, 0.08, 0), sit=True, sleepy=1, arm_fwd=1.25, phone=True, head_tilt=-0.12)
        light('AREA', (0.75, 2.0, 0.0), 45, '#a8dcff', 0.5, look=(-0.6, 2.4, 0))
    else:   # the phone flares and drags him in
        milo((-0.55, 0.08, 0), sit=True, fear=1, arm_fwd=1.45, phone=True, head_tilt=0.05, lean=-0.3)
        light('AREA', (0.9, 2.0, 0.0), 900, '#c9f1ff', 0.6, look=(-0.6, 2.2, 0))
        for i in range(7):   # streaks being sucked into the screen
            a = i / 7 * math.tau
            box(None, '#c9f1ff', (0.55, 1.6 + math.sin(a) * 0.75, math.cos(a) * 0.75), (0.5, 0.03, 0.03), emit=12.0)
    light('AREA', (3, 5, 5), 60, '#5b6cff', 6)
    light('AREA', (-1, 4, -5), 90, '#ff9ad5', 4)
    camera((5.6, 2.6, 7.2), (-0.2, 1.3, 0), 27)
    render('shot1_bedroom_' + ('end' if end else 'start'))


def tiles():
    cols = ['#ff5468', '#3ea8ff', '#57d977', '#ffc93f', '#ff8a1f', '#2ed6b0', '#a06bff']
    n = 0
    for ix in range(-6, 12):
        for iz in range(-6, 3):
            n += 1
            box(None, cols[(ix * 3 + iz * 5 + n) % 7], (ix * 1.5, -0.2, iz * 1.5), (1.3, 0.4, 1.3), bevel=0.14, rough=0.35)


def shot2_home(end=False):
    reset('#6a3df0', 1.0)
    tiles()
    steps = ((2.2, 0.7), (3.7, 1.4), (5.2, 2.1))
    for i, (x, hgt) in enumerate(steps):   # app-icon staircase
        box(None, ['#ffc93f', '#3ea8ff', '#ff5468'][i], (x, hgt / 2, -0.4), (1.3, hgt, 1.3), bevel=0.14, rough=0.3)
    for i in range(9):   # floating icons in the distance
        box(None, ['#57d977', '#ff8a1f', '#2ed6b0', '#a06bff'][i % 4], (-3 + i * 1.9, 3.2 + (i * 37 % 10) * 0.25, -6 - (i % 3)),
            (0.9, 0.9, 0.9), bevel=0.14, rz=(i % 5) * 0.2, rough=0.3)
    if not end:   # he has just landed and looks around
        milo((0, 0, 0.3), rot_y=0.25, swing=0.2, fear=0.9, arm_up=0.3, lean=0.05)
    else:         # hopping up the icons, Buffer leading the way
        milo((2.2, 0.7, -0.3), rot_y=0.25, swing=0.6, fear=0.3, lean=-0.14)
        buffer((3.9, 3.3, 0.5), 1.0, talk=0.6, face=0.3)
    light('AREA', (4, 8, 7), 1500, '#fff1dc', 7)
    light('AREA', (-6, 5, 5), 500, '#b8c8ff', 7)
    light('AREA', (-3, 5, -7), 800, '#ff9df0', 5)
    camera((-5.2, 3.4, 8.6), (1.9, 1.5, 0), 40)
    render('shot2_home_' + ('end' if end else 'start'))


def shot3_boss(end=False):
    reset('#3a0a18', 1.0)
    floor('#5a1626', rough=0.5)
    boss = grp(None, (3.4, 0.6 if end else 0, 0), rz=-0.45 if end else 0)
    box(boss, '#e23d4b', (0, 2.3, 0), (2.6, 3.6, 2.6), bevel=0.3, rough=0.35)
    for s in (-1, 1):
        ball(1, boss, '#ffffff', (-1.32, 3.0, s * 0.6), (0.1, 0.42, 0.42), rough=0.15)
        if end:   # knocked out: X eyes
            for r in (-0.8, 0.8):
                box(boss, INK, (-1.42, 3.0, s * 0.6), (0.06, 0.1, 0.6), rx=r)
        else:
            ball(1, boss, INK, (-1.4, 2.95, s * 0.6), (0.06, 0.2, 0.2))
            box(boss, INK, (-1.36, 3.6, s * 0.6), (0.1, 0.14, 0.75), rx=s * 0.5)
        ball(1, boss, '#b82735', (-1.4, 1.2, s * 2.1), 0.75, rough=0.4)      # fists
    box(boss, '#3a0f18', (-1.33, 1.95, 0), (0.1, 0.5, 1.5), bevel=0.04)       # mouth
    for i in range(5):
        box(boss, '#ffffff', (-1.36, 2.12, -0.6 + i * 0.3), (0.1, 0.16, 0.22))
    if not end:
        text('STORAGE FULL', '#ffffff', (2.05, 4.75, 0), 0.5, emit=2.0)
        milo((-1.6, 0, 0), fear=1, arm_up=0.75, lean=-0.1)
        buffer((-2.6, 1.9, 0.7), 0.9, scared=1, face=0.3)
    else:
        milo((-1.6, 0, 0), happy=1, talk=0.7, arm_up=1.0)
        buffer((-2.6, 2.3, 0.7), 0.9, talk=0.6, face=0.3)
        cols = ['#ffc93f', '#3ea8ff', '#57d977', '#ffffff', '#a06bff']
        for i in range(60):   # confetti
            box(None, cols[i % 5], (-3 + (i * 0.37 % 1) * 8, 0.6 + (i * 0.61 % 1) * 5, -2 + (i * 0.83 % 1) * 4),
                (0.16, 0.16, 0.03), rz=i * 0.7, rx=i * 0.4, emit=0.6)
    light('AREA', (0, 8, 7), 1600, '#ffe2d0', 7)
    light('AREA', (-6, 4, 4), 500, '#b8c8ff', 6)
    light('AREA', (6, 6, -6), 1200, '#ff3b5c', 5)
    camera((-8.2, 2.8, 7.6), (0.9, 2.2, 0), 44)
    render('shot3_boss_' + ('end' if end else 'start'))


def shot4_dark(end=False):
    reset('#050506', 1.0)
    floor('#1c1c20', rough=0.6)
    milo((0, 0, 0), rot_y=-0.5, fear=1 if end else 0.5, arm_up=0.6 if end else 0.0, head_tilt=0.35)
    buffer((-1.2, 1.5, 0.6), 0.85, scared=1 if end else 0.4, face=0.3)
    finger = grp(None, (1.5, 6.0 if end else 8.4, -0.6), rz=-0.3)
    capsule(1.0, 5.0, finger, SKIN, (0, 0, 0), 1, rough=0.5, sss=0.4)
    box(finger, '#ffe4d2', (-0.75, -2.5, 0), (0.5, 1.1, 1.2), bevel=0.3, rough=0.25)   # nail
    light('AREA', (1.5, 9, 2), 2500, '#ffffff', 2.5, look=(0, 1, 0))
    light('AREA', (-5, 3, 5), 120, '#8aa0c8', 6)
    camera((-1.6, 1.0, 10.5), (0.2, 2.9, 0), 38)
    render('shot4_dark_' + ('end' if end else 'start'))


def shot5_doors(end=False):
    reset('#2a0f7a', 1.0)
    floor('#3b1aa8', rough=0.35)
    for i, c in enumerate(('#ff5468', '#3ec5ff', '#9be36b')):
        z = (i - 1) * 2.6
        box(None, '#1b0d4f', (4.0, 1.9, z), (0.3, 3.9, 2.1), bevel=0.08)
        box(None, c, (3.86, 1.8, z), (0.14, 3.4, 1.7), bevel=0.06, rough=0.3, emit=0.6)
        ball(1, None, '#fff3b0', (3.72, 1.7, z + 0.6), 0.1, metal=1.0, rough=0.2)
        box(None, c, (3.84, 4.3, z), (0.16, 0.8, 0.8), bevel=0.14, emit=0.8)             # sign plate
        text('ABC'[i], '#ffffff', (3.72, 4.3, z), 0.6, depth=0.05, emit=3.0)
    if not end:   # walks up and stops in front of the doors
        milo((0.4, 0, 0), rot_y=0.0, head_tilt=0.12, arm_fwd=0.2)
        buffer((1.2, 2.35, 0.75), 0.9, face=-math.pi / 2)
    else:         # turns to the viewer: your choice
        milo((0.4, 0, 0), rot_y=math.pi, head_tilt=0.05, talk=0.7, happy=0.4, arm_up=0.22)
        buffer((0.2, 2.45, 0.9), 0.9, talk=0.5, face=-math.pi / 2)
    light('AREA', (-3, 7, 4), 1300, '#fff1dc', 6, look=(3, 1.5, 0))
    light('AREA', (0, 6, -6), 600, '#ff9df0', 5, look=(3, 1.5, 0))
    light('AREA', (-8, 3, 0), 500, '#ffffff', 5, look=(0, 1.5, 0))
    camera((-10.5, 3.4, 1.2), (4, 2.3, 0), 50)
    render('shot5_doors_' + ('end' if end else 'start'))


if __name__ == '__main__':
    sheet()
    for shot in (shot1_bedroom, shot2_home, shot3_boss, shot4_dark, shot5_doors):
        shot(False)
        shot(True)
