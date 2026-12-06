"""
Builds the Naada 3D violin in Blender and exports assets/models/violin.glb.

To write the GLB, run tools/blender/export_violin.py in a background Blender
(see that file). To work on the model inside a running Blender (5.x):
    NAADA_REPO = r"d:\\Dev\\Projects\\tuner-app"
    exec(open(NAADA_REPO + r"\\tools\\blender\\build_violin.py").read())
    build()          # model + procedural materials (in scene "Naada Violin")

Units: 1 Blender unit = 1 cm. Axes: x -> treble (E) side, y -> towards the
scroll, z -> out of the top plate. The GLB is exported with export_yup=False,
so the app uses exactly these numbers.

Proportions follow a standard 4/4 violin: body 35.5 cm, bouts 16.8/11/20.6 cm,
ribs 3.1 cm, 32.5 cm vibrating string length, 59 cm overall.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO = globals().get("NAADA_REPO", r"d:\Dev\Projects\tuner-app")
OUT_DIR = os.path.join(REPO, "assets", "models")
SCENE_NAME = "Naada Violin"

# ---------------------------------------------------------------- dimensions
BODY_HALF = 17.75
RIB_HALF = 1.55
PLATE_EDGE = 0.35
TOP_EDGE_Z = RIB_HALF + PLATE_EDGE
TOP_ARCH = 1.55
BACK_ARCH = 1.45
BRIDGE_Y = -1.75

NECK_ROOT = Vector((0.0, 17.75, 3.2))  # fingerboard surface above the body edge
NECK_ANGLE = math.atan(0.1)  # ~5.7 deg neck set
NECK_MATRIX = Matrix.Translation(NECK_ROOT) @ Matrix.Rotation(-NECK_ANGLE, 4, "X")
NUT_Y = 13.0  # in the neck frame (y' along the fingerboard)

TAIL_ANGLE = math.radians(8.4)
TAIL_MATRIX = Matrix.Translation((0.0, -16.4, 2.6)) @ Matrix.Rotation(TAIL_ANGLE, 4, "X")

STRINGS = ("G", "D", "A", "E")
BRIDGE_X = (-1.7, -0.567, 0.567, 1.7)
NUT_X = (-0.825, -0.275, 0.275, 0.825)
TAIL_X = (-1.65, -0.55, 0.55, 1.65)
STRING_R = (0.05, 0.045, 0.04, 0.03)
# Peg position along the pegbox (neck frame) and side of the head (+1 treble).
PEGS = {"A": (14.6, 1), "D": (15.85, -1), "E": (17.1, 1), "G": (18.35, -1)}
PEG_Z = -1.55
PEG_SHAFT_R = 0.3

SCROLL_C = (21.75, -0.85)  # spiral centre (y', z')
SCROLL_R0 = 2.05
SCROLL_B = 0.1128  # logarithmic spiral decay per radian


def nk(x, yl, zl):
    """Neck frame -> world."""
    return NECK_MATRIX @ Vector((x, yl, zl))


def tl(x, yl, zl):
    """Tailpiece frame -> world."""
    return TAIL_MATRIX @ Vector((x, yl, zl))


# ---------------------------------------------------------------- outline
# The waist sits around the bridge line (stop 19.5 cm), the upper corners level
# with the end of the fingerboard and the lower corners beside the lower f-hole eyes.
SEGMENTS = [
    [(0, -17.75), (3.5, -17.45), (6.6, -16.17), (8.9, -14.02), (10.1, -11.53), (10.3, -9.76),
     (9.95, -8.03), (9.05, -6.70), (7.95, -5.85), (7.62, -5.19), (8.02, -4.48)],
    [(8.02, -4.48), (6.95, -4.17), (6.05, -3.37), (5.62, -2.10), (5.56, -0.77), (5.72, 0.64),
     (6.25, 2.07), (7.18, 3.33)],
    [(7.18, 3.33), (6.92, 4.20), (7.25, 5.40), (8.05, 7.23), (8.42, 9.47), (8.3, 11.66),
     (7.5, 13.88), (6.0, 15.67), (4.0, 16.97), (1.9, 17.60), (0, 17.75)],
]


def _catmull(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t

    def f(a, b, c, d):
        return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)

    return (f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]))


def _sample(pts, per):
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0, p1, p2, p3 = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n - 1, i + 2)]
        for k in range(per):
            out.append(_catmull(p0, p1, p2, p3, k / per))
    out.append(pts[-1])
    return out


def _right_half():
    pts = []
    for i, seg in enumerate(SEGMENTS):
        s = _sample(seg, 6)
        pts.extend(s if i == 0 else s[1:])
    pts = [list(p) for p in pts]
    for i in range(1, len(pts)):
        if pts[i][1] <= pts[i - 1][1]:
            pts[i][1] = pts[i - 1][1] + 1e-3
    return [tuple(p) for p in pts]


RIGHT_HALF = _right_half()
OUTLINE = RIGHT_HALF + [(-x, y) for (x, y) in reversed(RIGHT_HALF[1:-1])]  # CCW


def half_width(y):
    pts = RIGHT_HALF
    if y <= pts[0][1] or y >= pts[-1][1]:
        return 0.0
    lo, hi = 0, len(pts) - 1
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if pts[mid][1] <= y:
            lo = mid
        else:
            hi = mid
    (x0, y0), (x1, y1) = pts[lo], pts[hi]
    return x0 + (x1 - x0) * (y - y0) / (y1 - y0)


def long_arch(y):
    t = min(1.0, abs(y) / BODY_HALF)
    return max(0.0, 1 - t ** 2.6) ** 0.75


def _smoothed_half_width():
    """Gaussian-smoothed body width: the arch follows the bouts, not every
    corner kink (otherwise the corners ripple across the plate)."""
    step, sigma = 0.05, 1.6
    ys = [-BODY_HALF + i * step for i in range(int(2 * BODY_HALF / step) + 1)]
    raw = [half_width(y) for y in ys]
    rad = int(3 * sigma / step)
    kern = [math.exp(-0.5 * (k * step / sigma) ** 2) for k in range(-rad, rad + 1)]
    out = []
    n = len(raw)
    for i in range(n):
        acc = wsum = 0.0
        for k, w in enumerate(kern):
            j = i + k - rad
            if 0 <= j < n:
                acc += raw[j] * w
                wsum += w
        out.append(acc / wsum)
    return ys[0], step, out


_HWS_Y0, _HWS_STEP, _HWS = _smoothed_half_width()


def half_width_smooth(y):
    f = (y - _HWS_Y0) / _HWS_STEP
    i = max(0, min(len(_HWS) - 2, int(math.floor(f))))
    t = min(1.0, max(0.0, f - i))
    return _HWS[i] * (1 - t) + _HWS[i + 1] * t


EDGE_CAP = 1.6


def _edge_buckets():
    segs = [(OUTLINE[i], OUTLINE[(i + 1) % len(OUTLINE)]) for i in range(len(OUTLINE))]
    buckets = {}
    for (a, b) in segs:
        lo = int(math.floor(min(a[1], b[1]) - EDGE_CAP))
        hi = int(math.floor(max(a[1], b[1]) + EDGE_CAP))
        for k in range(lo, hi + 1):
            buckets.setdefault(k, []).append((a[0], a[1], b[0], b[1]))
    return buckets


_EDGE_BUCKETS = _edge_buckets()


def edge_distance(x, y):
    """Distance to the body outline, capped at EDGE_CAP (cm)."""
    best = EDGE_CAP * EDGE_CAP
    for ax, ay, bx, by in _EDGE_BUCKETS.get(int(math.floor(y)), ()):
        dx, dy = bx - ax, by - ay
        ll = dx * dx + dy * dy
        t = 0.0 if ll == 0 else max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / ll))
        ex, ey = ax + dx * t - x, ay + dy * t - y
        d2 = ex * ex + ey * ey
        if d2 < best:
            best = d2
    return math.sqrt(best)


def cross_arch(u):
    return 1 - (1 - u) ** 2.3


def _smoothstep(e0, e1, v):
    t = max(0.0, min(1.0, (v - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def plate_z(x, y, side):
    hws = max(half_width_smooth(y), 1e-3)
    u = max(0.0, min(1.0, 1 - abs(x) / hws))
    d = edge_distance(x, y)
    arch = (TOP_ARCH if side == 1 else BACK_ARCH) * long_arch(y) * cross_arch(u)
    rise = _smoothstep(0.0, 1.4, d)  # flat edge zone that blends into the arch
    channel = 0.045 * math.exp(-(((d - 0.55) / 0.28) ** 2))  # the purfling channel
    return side * (TOP_EDGE_Z + arch * rise - channel)


def inset(points, d):
    n = len(points)
    out = []
    for i, p in enumerate(points):
        a, b = points[(i - 1) % n], points[(i + 1) % n]
        tx, ty = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, ty) or 1.0
        out.append((p[0] - ty / ln * d, p[1] + tx / ln * d))
    return out


def bridge_h(x):
    """Height of the bridge top above its feet (G side higher than E)."""
    return 2.66 - 0.01538 * x - 0.0710 * x * x


BRIDGE_FOOT_Z = plate_z(1.65, BRIDGE_Y, 1)

# ---------------------------------------------------------------- helpers


def scene():
    sc = bpy.data.scenes.get(SCENE_NAME)
    if sc is None:
        sc = bpy.data.scenes.new(SCENE_NAME)
    for win in bpy.context.window_manager.windows:
        win.scene = sc
    return sc


def clear_scene(sc):
    for obj in list(sc.collection.all_objects):
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if data is not None and data.users == 0:
            for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.lights, bpy.data.cameras):
                if data.name in coll and coll[data.name] == data:
                    coll.remove(data)
                    break


def link(obj, parent=None):
    bpy.data.scenes[SCENE_NAME].collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def mesh_obj(name, bm, mats, parent=None, matrix=None, smooth=True, sharp_angle=35):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    if matrix is not None:
        obj.matrix_world = matrix
    link(obj, parent)
    if smooth:
        me.shade_smooth()
        if sharp_angle:
            me.set_sharp_from_angle(angle=math.radians(sharp_angle))
    return obj


def depsgraph():
    sc = bpy.data.scenes[SCENE_NAME]
    with bpy.context.temp_override(scene=sc, view_layer=sc.view_layers[0]):
        return bpy.context.evaluated_depsgraph_get()


def bevel_bm(bm, width, segments=3, angle=40):
    """Rounds every manifold edge sharper than `angle` degrees."""
    bm.normal_update()
    edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0.0) > math.radians(angle)]
    if edges:
        bmesh.ops.bevel(bm, geom=edges, offset=width, segments=segments, profile=0.5,
                        affect="EDGES", clamp_overlap=True)


def loft(bm, sections, closed=True, cap_start=False, cap_end=False):
    rings = [[bm.verts.new(p) for p in sec] for sec in sections]
    m = len(sections[0])
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(m if closed else m - 1):
            j = (i + 1) % m
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_start:
        bm.faces.new(list(reversed(rings[0])))
    if cap_end:
        bm.faces.new(rings[-1])
    return rings


def outward(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])


def face_up(bm, sign):
    for f in bm.faces:
        f.normal_update()
        if f.normal.z * sign < 0:
            f.normal_flip()


def curve_to_mesh_obj(name, loops, extrude, bevel_depth, mats, parent=None, bevel_res=2):
    cu = bpy.data.curves.new(name + "_curve", "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = extrude
    cu.bevel_depth = bevel_depth
    cu.bevel_resolution = bevel_res
    for loop in loops:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for p, (x, y) in zip(sp.points, loop):
            p.co = (x, y, 0.0, 1.0)
        sp.use_cyclic_u = True
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(depsgraph()))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    me.name = name
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    link(obj, parent)
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    return obj


def poly_tube(name, points, radius, mats, parent=None, resolution=2):
    cu = bpy.data.curves.new(name + "_curve", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = resolution
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for p, v in zip(sp.points, points):
        p.co = (v[0], v[1], v[2], 1.0)
    tmp = bpy.data.objects.new(name + "_tmp", cu)
    link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(depsgraph()))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    me.name = name
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    link(obj, parent)
    me.shade_smooth()
    return obj


def empty(name, location, parent):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SPHERE"
    e.empty_display_size = 0.15
    e.location = location
    link(e, parent)
    return e


# ---------------------------------------------------------------- materials


def _mat(name):
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, bsdf


def solid_mat(name, color, rough=0.5, metallic=0.0, coat=0.0, coat_rough=0.1):
    m, nt, bsdf = _mat(name)
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Coat Weight"].default_value = coat
    bsdf.inputs["Coat Roughness"].default_value = coat_rough
    m.diffuse_color = (*color, 1.0)
    return m


class Nodes:
    """Tiny helper for building math-heavy node graphs."""

    def __init__(self, nt):
        self.nt = nt

    def _in(self, node, idx, v):
        if isinstance(v, (int, float)):
            node.inputs[idx].default_value = v
        else:
            self.nt.links.new(v, node.inputs[idx])

    def math(self, op, a, b=0.0, c=None):
        n = self.nt.nodes.new("ShaderNodeMath")
        n.operation = op
        self._in(n, 0, a)
        self._in(n, 1, b)
        if c is not None:
            self._in(n, 2, c)
        return n.outputs[0]

    def noise(self, x, y, z, scale, detail=3.0):
        comb = self.nt.nodes.new("ShaderNodeCombineXYZ")
        self._in(comb, 0, x)
        self._in(comb, 1, y)
        self._in(comb, 2, z)
        n = self.nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        self.nt.links.new(comb.outputs[0], n.inputs["Vector"])
        return n.outputs["Fac"]

    def ramp(self, fac, stops):
        r = self.nt.nodes.new("ShaderNodeValToRGB")
        cr = r.color_ramp
        cr.interpolation = "B_SPLINE"
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for el, (pos, col) in zip(cr.elements, stops):
            el.position = pos
            el.color = (*col, 1.0)
        self.nt.links.new(fac, r.inputs["Fac"])
        return r.outputs["Color"]

    def scale_color(self, color, value):
        def sock(sockets, ident):
            return next(s for s in sockets if s.identifier == ident)

        mix = self.nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        sock(mix.inputs, "Factor_Float").default_value = 1.0
        self.nt.links.new(color, sock(mix.inputs, "A_Color"))
        comb = self.nt.nodes.new("ShaderNodeCombineColor")
        for i in range(3):
            self._in(comb, i, value)
        self.nt.links.new(comb.outputs[0], sock(mix.inputs, "B_Color"))
        return sock(mix.outputs, "Result_Color")


def _coords(nt):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    return sep.outputs[0], sep.outputs[1], sep.outputs[2]


# Linear-space colours of varnished woods.
SPRUCE_LIGHT = (0.38, 0.105, 0.019)
SPRUCE_DARK = (0.13, 0.03, 0.006)
FLAME_DARK = (0.13, 0.027, 0.006)
FLAME_MID = (0.26, 0.062, 0.013)
FLAME_LIGHT = (0.46, 0.135, 0.027)


def wood_mat(name, kind):
    m, nt, bsdf = _mat(name)
    N = Nodes(nt)
    x, y, z = _coords(nt)
    ax = N.math("ABSOLUTE", x)
    if kind == "spruce":
        # Annual rings: fine lines whose spacing wanders and widens on the flanks.
        warp = N.noise(N.math("MULTIPLY", x, 0.9), N.math("MULTIPLY", y, 0.05), 0.0, 1.6)
        drift = N.noise(N.math("MULTIPLY", x, 0.22), 0.0, 0.0, 1.0)
        widen = N.math("SUBTRACT", 1.0, N.math("MULTIPLY", ax, 0.022))
        phase = N.math("ADD", N.math("MULTIPLY", N.math("MULTIPLY", x, widen), 2 * math.pi * 6.5),
                       N.math("ADD", N.math("MULTIPLY", warp, 3.2), N.math("MULTIPLY", drift, 12.0)))
        line = N.math("POWER", N.math("MULTIPLY_ADD", N.math("SINE", phase), 0.5, 0.5), 4.0)
        strength = N.math("MULTIPLY_ADD", N.noise(N.math("MULTIPLY", x, 1.4), N.math("MULTIPLY", y, 0.08), 0.0, 1.3), 0.6, 0.25)
        g = N.math("MULTIPLY", line, strength)
        col = N.ramp(g, [(0.0, SPRUCE_LIGHT), (1.0, SPRUCE_DARK)])
    else:
        if kind == "flame_back":
            along = N.math("ADD", y, N.math("MULTIPLY", ax, 0.42))  # book-matched V flames
            warp = N.noise(N.math("MULTIPLY", x, 0.35), N.math("MULTIPLY", y, 0.25), 0.0, 1.2)
            amp_n = N.noise(N.math("MULTIPLY", ax, 0.3), N.math("MULTIPLY", y, 0.12), 0.0, 1.0)
            freq, amp_lo, amp_hi = 2 * math.pi * 0.85, 0.25, 1.1
        elif kind == "flame_ribs":
            ang = N.math("ARCTAN2", y, x)
            along = N.math("ADD", N.math("MULTIPLY", ang, 15.5), N.math("MULTIPLY", z, 0.35))
            warp = N.noise(N.math("MULTIPLY", ang, 4.0), N.math("MULTIPLY", z, 0.3), 0.0, 1.5)
            amp_n = N.noise(N.math("MULTIPLY", ang, 1.5), 0.0, 0.0, 1.0)
            freq, amp_lo, amp_hi = 2 * math.pi * 0.95, 0.15, 0.8
        else:  # neck / scroll
            along = N.math("ADD", y, N.math("MULTIPLY", x, 0.3))
            warp = N.noise(N.math("MULTIPLY", x, 0.6), N.math("MULTIPLY", y, 0.3), z, 1.4)
            amp_n = N.noise(N.math("MULTIPLY", y, 0.2), N.math("MULTIPLY", z, 0.2), 0.0, 1.0)
            freq, amp_lo, amp_hi = 2 * math.pi * 1.1, 0.1, 0.6
        phase = N.math("ADD", N.math("MULTIPLY", along, freq), N.math("MULTIPLY", warp, 5.0))
        # Flame strength varies across the wood like real figure.
        amp = N.math("MULTIPLY_ADD", amp_n, amp_hi - amp_lo, amp_lo)
        f = N.math("MULTIPLY_ADD", N.math("MULTIPLY", N.math("SINE", phase), amp), 0.5, 0.5)
        # Fine, long grain running with the wood.
        grain_phase = N.math("ADD", N.math("MULTIPLY", x, 2 * math.pi * 3.0), N.math("MULTIPLY", warp, 6.0))
        grain = N.math("MULTIPLY", N.math("POWER", N.math("MULTIPLY_ADD", N.math("SINE", grain_phase), 0.5, 0.5), 6.0), 0.1)
        f = N.math("SUBTRACT", f, grain)
        col = N.ramp(f, [(0.0, FLAME_DARK), (0.5, FLAME_MID), (1.0, FLAME_LIGHT)])
    # Patina: lighter worn centre, darker edges, slow blotches.
    rad2 = N.math("ADD", N.math("POWER", N.math("DIVIDE", x, 10.0), 2.0), N.math("POWER", N.math("DIVIDE", y, 18.0), 2.0))
    blotch = N.noise(N.math("MULTIPLY", x, 0.18), N.math("MULTIPLY", y, 0.18), N.math("MULTIPLY", z, 0.18), 2.0)
    patina = N.math("ADD", N.math("SUBTRACT", 1.1, N.math("MULTIPLY", rad2, 0.22)), N.math("MULTIPLY", N.math("SUBTRACT", blotch, 0.5), 0.25))
    if kind in ("flame_ribs", "flame_neck"):
        patina = N.math("ADD", 0.95, N.math("MULTIPLY", N.math("SUBTRACT", blotch, 0.5), 0.25))
    nt.links.new(N.scale_color(col, patina), bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Coat Weight"].default_value = 1.0
    bsdf.inputs["Coat Roughness"].default_value = 0.12
    m.diffuse_color = (*FLAME_MID, 1.0) if kind != "spruce" else (*SPRUCE_LIGHT, 1.0)
    return m


def bridge_mat(name):
    m, nt, bsdf = _mat(name)
    N = Nodes(nt)
    x, y, z = _coords(nt)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 3.2
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(N.math("MULTIPLY", x, 1.0), comb.inputs[0])
    nt.links.new(N.math("MULTIPLY", z, 6.0), comb.inputs[1])
    nt.links.new(comb.outputs[0], vor.inputs["Vector"])
    fleck = N.math("LESS_THAN", vor.outputs["Distance"], 0.16)
    streak = N.noise(N.math("MULTIPLY", x, 0.4), N.math("MULTIPLY", z, 6.0), 0.0, 4.0)
    f = N.math("ADD", N.math("MULTIPLY", fleck, 0.55), N.math("MULTIPLY", streak, 0.35))
    col = N.ramp(f, [(0.05, (0.74, 0.52, 0.27)), (0.6, (0.42, 0.24, 0.09))])
    nt.links.new(col, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.68
    m.diffuse_color = (0.74, 0.52, 0.27, 1.0)
    return m


def make_materials():
    return {
        "top": wood_mat("Naada_Top", "spruce"),
        "back": wood_mat("Naada_Back", "flame_back"),
        "ribs": wood_mat("Naada_Ribs", "flame_ribs"),
        "neck": wood_mat("Naada_Neck", "flame_neck"),
        "bridge": bridge_mat("Naada_Bridge"),
        "ebony": solid_mat("Naada_Ebony", (0.0085, 0.0068, 0.006), rough=0.3, coat=0.35, coat_rough=0.2),
        "inlay": solid_mat("Naada_Inlay", (0.006, 0.0045, 0.004), rough=0.55),
        "bone": solid_mat("Naada_Bone", (0.78, 0.72, 0.6), rough=0.4),
        "nickel": solid_mat("Naada_Nickel", (0.78, 0.76, 0.72), rough=0.24, metallic=1.0),
        "gut": solid_mat("Naada_Gut", (0.09, 0.05, 0.025), rough=0.55),
        "str_G": solid_mat("Naada_String_G", (0.70, 0.67, 0.62), rough=0.32, metallic=1.0),
        "str_D": solid_mat("Naada_String_D", (0.66, 0.66, 0.66), rough=0.3, metallic=1.0),
        "str_A": solid_mat("Naada_String_A", (0.74, 0.72, 0.68), rough=0.28, metallic=1.0),
        "str_E": solid_mat("Naada_String_E", (0.86, 0.85, 0.82), rough=0.2, metallic=1.0),
    }


# ---------------------------------------------------------------- body


def build_plate(name, side, mat, parent):
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.verify()
    rows = RIGHT_HALF[1:-1]
    n_cols = 38
    ts = [math.sin(0.5 * math.pi * (-1 + 2 * j / (n_cols - 1))) for j in range(n_cols)]
    grid = [[bm.verts.new((hw * t, y, plate_z(hw * t, y, side))) for t in ts] for (hw, y) in rows]
    p0 = bm.verts.new((0, RIGHT_HALF[0][1], side * TOP_EDGE_Z))
    p1 = bm.verts.new((0, RIGHT_HALF[-1][1], side * TOP_EDGE_Z))
    for a, b in zip(grid[:-1], grid[1:]):
        for j in range(n_cols - 1):
            bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    for j in range(n_cols - 1):
        bm.faces.new((p0, grid[0][j + 1], grid[0][j]))
        bm.faces.new((p1, grid[-1][j], grid[-1][j + 1]))
    rim = [p0] + [r[-1] for r in grid] + [p1] + [r[0] for r in reversed(grid)]
    low = [bm.verts.new((v.co.x, v.co.y, side * RIB_HALF)) for v in rim]
    n = len(rim)
    for i in range(n):
        k = (i + 1) % n
        bm.faces.new((rim[i], rim[k], low[k], low[i]))
    bm.faces.new(list(reversed(low)))
    outward(bm)
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = (lp.vert.co.x / 22.0 + 0.5, (lp.vert.co.y + 18.0) / 36.0)
    bevel_bm(bm, 0.1, segments=3, angle=50)
    return mesh_obj(name, bm, [mat], parent, sharp_angle=60)


def fhole_geometry(bm):
    # Upper and lower eye centres 6.65 cm apart (about 7.4 cm overall), nicks on the bridge line.
    P = [Vector((2.3, 2.0)), Vector((3.5, 1.1)), Vector((3.7, -3.65)), Vector((5.0, -4.65))]

    def bez(t):
        u = 1 - t
        return P[0] * u ** 3 + P[1] * 3 * u * u * t + P[2] * 3 * u * t * t + P[3] * t ** 3

    def dbez(t):
        u = 1 - t
        return (P[1] - P[0]) * 3 * u * u + (P[2] - P[1]) * 6 * u * t + (P[3] - P[2]) * 3 * t * t

    def width(t):
        return 0.1 + 0.19 * math.sin(math.pi * t) ** 0.8

    def v(x, y, lift=0.0):
        return bm.verts.new((x, y, plate_z(x, y, 1) + 0.015 + lift))

    steps = 40
    tn = min((abs(bez(i / 200).y - BRIDGE_Y), i / 200) for i in range(201))[1]
    for s in (1, -1):
        left, right = [], []
        for i in range(steps + 1):
            t = i / steps
            c, d = bez(t), dbez(t).normalized()
            nrm = Vector((-d.y, d.x))
            w = width(t)
            a, b = c + nrm * w, c - nrm * w
            left.append(v(a.x * s, a.y))
            right.append(v(b.x * s, b.y))
        for i in range(steps):
            bm.faces.new((left[i], left[i + 1], right[i + 1], right[i]))
        for centre, rad in ((P[0], 0.33), (P[3], 0.45)):
            ring = [v((centre.x + rad * math.cos(2 * math.pi * k / 20)) * s, centre.y + rad * math.sin(2 * math.pi * k / 20), 0.001) for k in range(20)]
            cv = v(centre.x * s, centre.y, 0.001)
            for k in range(20):
                bm.faces.new((cv, ring[k], ring[(k + 1) % 20]))
        c, d = bez(tn), dbez(tn).normalized()
        nrm = Vector((-d.y, d.x))
        w = width(tn)
        for sg in (1, -1):
            b1 = c + d * 0.1 + nrm * sg * w * 0.5
            b2 = c - d * 0.1 + nrm * sg * w * 0.5
            tip = c + nrm * sg * (w + 0.2)
            bm.faces.new((v(b1.x * s, b1.y, 0.0005), v(tip.x * s, tip.y, 0.0005), v(b2.x * s, b2.y, 0.0005)))


def build_inlay(name, side, mat, parent, fholes):
    bm = bmesh.new()
    outer, inner = inset(OUTLINE, 0.38), inset(OUTLINE, 0.5)
    off = side * 0.012
    vo = [bm.verts.new((x, y, plate_z(x, y, side) + off)) for x, y in outer]
    vi = [bm.verts.new((x, y, plate_z(x, y, side) + off)) for x, y in inner]
    n = len(vo)
    for i in range(n):
        k = (i + 1) % n
        bm.faces.new((vo[i], vo[k], vi[k], vi[i]))
    if fholes:
        fhole_geometry(bm)
    face_up(bm, side)
    return mesh_obj(name, bm, [mat], parent, smooth=False)


def build_ribs(mat, parent):
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.verify()
    outer, inner = inset(OUTLINE, 0.28), inset(OUTLINE, 0.4)
    n = len(outer)
    acc = [0.0]
    for i in range(1, n + 1):
        a, b = outer[i - 1], outer[i % n]
        acc.append(acc[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    perim = acc[-1]
    rings, uofv = [], {}
    for i in range(n + 1):
        o, q = outer[i % n], inner[i % n]
        ring = [bm.verts.new((o[0], o[1], -RIB_HALF)), bm.verts.new((o[0], o[1], RIB_HALF)),
                bm.verts.new((q[0], q[1], RIB_HALF)), bm.verts.new((q[0], q[1], -RIB_HALF))]
        for vv in ring:
            uofv[vv] = acc[i] / perim
        rings.append(ring)
    for i in range(n):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            k2 = (k + 1) % 4
            bm.faces.new((a[k], b[k], b[k2], a[k2]))
    outward(bm)
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = (uofv[lp.vert], (lp.vert.co.z + RIB_HALF) / (2 * RIB_HALF))
    return mesh_obj("Ribs", bm, [mat], parent, sharp_angle=50)


# ---------------------------------------------------------------- neck, pegbox, scroll


def fb_width(yl):
    return 2.4 + 1.85 * (NUT_Y - yl) / 27.0


def fb_thick(yl):
    return 0.55 + 0.25 * (NUT_Y - yl) / 27.0


SCROLL_START = -0.9  # begins inside the pegbox so the joint is hidden
SCROLL_END = 2.3 * math.pi


def scroll_width(phi):
    peak = 0.45 * math.pi
    if phi < peak:
        t = (phi - SCROLL_START) / (peak - SCROLL_START)
        t = t * t * (3 - 2 * t)
        return 2.15 + (3.95 - 2.15) * t
    t = (phi - peak) / (SCROLL_END - peak)
    return 3.95 - (3.95 - 1.3) * t ** 0.7


def scroll_section(phi):
    r_out = SCROLL_R0 * math.exp(-SCROLL_B * phi)
    r_in = SCROLL_R0 * math.exp(-SCROLL_B * (phi + 2 * math.pi))
    w = scroll_width(phi)
    rc = min(0.16, 0.3 * (r_out - r_in), 0.2 * w)
    flute = 0.17 * min(1.0, (r_out - r_in) / 0.6)
    # Spine with a fluted channel either side, on the back of the outer turn.
    groove = 0.13 * max(0.0, min(1.0, (1.55 * math.pi - phi) / (0.5 * math.pi)))
    pts = []
    hw = w / 2
    for i in range(11):  # outer surface, left -> right
        x = -hw + rc + (w - 2 * rc) * i / 10
        g = groove * math.exp(-(((abs(x) - 0.52 * hw) / (0.2 * hw)) ** 2))
        pts.append((x, r_out + 0.05 * (1 - (x / hw) ** 2) - g))
    for k in range(1, 4):  # corner
        a = math.pi / 2 - (math.pi / 2) * k / 4
        pts.append((hw - rc + rc * math.cos(a), r_out - rc + rc * math.sin(a)))
    for i in range(6):  # right side with flute
        s = i / 5
        rho = (r_out - rc) + (r_in + rc - (r_out - rc)) * s
        pts.append((hw - flute * math.sin(math.pi * s), rho))
    for k in range(1, 4):
        a = -(math.pi / 2) * k / 4
        pts.append((hw - rc + rc * math.cos(a), r_in + rc + rc * math.sin(a)))
    for i in range(5):  # inner surface, right -> left
        x = hw - rc - (w - 2 * rc) * i / 4
        pts.append((x, r_in))
    for k in range(1, 4):
        a = -math.pi / 2 - (math.pi / 2) * k / 4
        pts.append((-hw + rc + rc * math.cos(a), r_in + rc + rc * math.sin(a)))
    for i in range(6):  # left side
        s = i / 5
        rho = (r_in + rc) + ((r_out - rc) - (r_in + rc)) * s
        pts.append((-hw + flute * math.sin(math.pi * s), rho))
    for k in range(1, 4):
        a = math.pi - (math.pi / 2) * k / 4
        pts.append((-hw + rc + rc * math.cos(a), r_out - rc + rc * math.sin(a)))
    ey, ez = math.sin(phi), -math.cos(phi)
    cy, cz = SCROLL_C
    return [nk(x, cy + rho * ey, cz + rho * ez) for (x, rho) in pts]


def build_neck(mat, parent):
    bm = bmesh.new()
    # Neck shaft + heel: D-shaped sections under the fingerboard.
    sections = []
    k_steps, m_pts = 60, 21
    for i in range(k_steps + 1):
        yl = -0.6 + (NUT_Y + 0.3 + 0.6) * i / k_steps
        w = fb_width(yl) - 0.16
        top = -fb_thick(yl)
        d = 1.38 + 0.08 * (1 - yl / NUT_Y) + 3.05 * math.exp(-((max(yl, 0.0) / 1.35) ** 2))
        sections.append([nk(0.5 * w * math.cos(th), yl, top - d * math.sin(th))
                         for th in (math.pi * j / (m_pts - 1) for j in range(m_pts))])
    loft(bm, sections, closed=True, cap_start=True, cap_end=True)
    # Scroll: swept spiral band.
    phis = []
    phi = SCROLL_START
    while phi < SCROLL_END:
        phis.append(phi)
        phi += 0.045
    phis.append(SCROLL_END)
    loft(bm, [scroll_section(p) for p in phis], closed=True, cap_start=True, cap_end=True)
    # Eye of the scroll.
    eye = []
    for i in range(13):
        x = -0.62 + 1.24 * i / 12
        rho = 0.86 * max(0.05, 1 - (x / 0.66) ** 4) ** 0.25
        eye.append([nk(x, SCROLL_C[0] + rho * math.cos(a), SCROLL_C[1] + rho * math.sin(a))
                    for a in (2 * math.pi * j / 24 for j in range(24))])
    loft(bm, eye, closed=True, cap_start=True, cap_end=True)
    outward(bm)
    neck = mesh_obj("Neck_Scroll", bm, [mat], parent)

    # Pegbox: U-shaped walls, built separately so its edges can be bevelled.
    bm = bmesh.new()
    top, bot, t = -0.32, -2.9, 0.42
    secs = []
    for yl, w in ((NUT_Y + 0.25, 2.4), (17.0, 2.3), (20.95, 2.2)):
        h = w / 2
        poly = [(-h, top), (-h, bot), (h, bot), (h, top), (h - t, top), (h - t, bot + t), (-h + t, bot + t), (-h + t, top)]
        secs.append([nk(x, yl, z) for x, z in poly])
    loft(bm, secs, closed=True, cap_start=True, cap_end=True)
    for y0, y1 in ((NUT_Y + 0.25, NUT_Y + 0.85), (20.5, 20.95)):
        w = 2.4 - (y0 - NUT_Y) * 0.025
        mtx = NECK_MATRIX @ Matrix.Translation((0, (y0 + y1) / 2, (top + bot + t) / 2)) @ Matrix.Diagonal((w - 2 * t + 0.02, y1 - y0, top - bot - t, 1))
        bmesh.ops.create_cube(bm, size=1.0, matrix=mtx)
    outward(bm)
    bevel_bm(bm, 0.07, segments=3, angle=40)
    pegbox = mesh_obj("Pegbox", bm, [mat], parent)

    # Join into one object (one baked texture).
    bm = bmesh.new()
    bm.from_mesh(neck.data)
    bm.from_mesh(pegbox.data)
    me = neck.data
    bm.to_mesh(me)
    bm.free()
    old = pegbox.data
    bpy.data.objects.remove(pegbox, do_unlink=True)
    bpy.data.meshes.remove(old)
    neck.name = "Neck"
    me.name = "Neck"
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(35))
    return neck


def build_fingerboard(mat, parent):
    bm = bmesh.new()
    sections = []
    k_steps, m = 40, 14
    for i in range(k_steps + 1):
        yl = -14.0 + (NUT_Y + 14.0) * i / k_steps
        w, t = fb_width(yl), fb_thick(yl)
        sec = [nk(-w / 2, yl, -t), nk(w / 2, yl, -t)]
        for j in range(m + 1):
            x = w / 2 - w * j / m
            sec.append(nk(x, yl, 0.12 * (1 - (2 * x / w) ** 2)))
        sections.append(sec)
    loft(bm, sections, closed=True, cap_start=True, cap_end=True)
    outward(bm)
    bevel_bm(bm, 0.04, segments=2, angle=40)
    fb = mesh_obj("Fingerboard", bm, [mat], parent, sharp_angle=50)

    bm = bmesh.new()
    mtx = NECK_MATRIX @ Matrix.Translation((0, NUT_Y + 0.125, -0.2)) @ Matrix.Diagonal((2.42, 0.25, 0.76, 1))
    bmesh.ops.create_cube(bm, size=1.0, matrix=mtx)
    bevel_bm(bm, 0.04, segments=2)
    mesh_obj("Nut", bm, [mat], parent, sharp_angle=50)
    return fb


def build_peg(name, side, ebony, bone, parent, y_peg):
    bm = bmesh.new()
    rot = Matrix.Rotation(math.pi / 2, 4, "Y")  # z -> x

    def cone(r1, r2, depth, xc, segs=24):
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2,
                              depth=depth, matrix=Matrix.Translation((xc, 0, 0)) @ rot)

    cone(0.24, 0.33, 2.75, 0.075)  # shaft: tip at -x, thick end at the head
    cone(0.42, 0.42, 0.2, 1.38, 28)  # collar
    cone(0.34, 0.3, 0.32, 1.63)  # head neck
    bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1.0,
                              matrix=Matrix.Translation((2.08, 0, 0)) @ Matrix.Diagonal((0.22, 0.82, 0.68, 1)))
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0,
                              matrix=Matrix.Translation((-1.45, 0, 0)) @ Matrix.Diagonal((0.14, 0.24, 0.24, 1)))
    n_ebony = len(bm.faces)
    for sx in (1, -1):
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.12,
                                  matrix=Matrix.Translation((2.08 + sx * 0.2, 0, 0)))
    bm.faces.ensure_lookup_table()
    for i, f in enumerate(bm.faces):
        f.material_index = 0 if i < n_ebony else 1
    if side < 0:
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((-1, 1, 1, 1)), verts=bm.verts[:])
    outward(bm)
    matrix = NECK_MATRIX @ Matrix.Translation((0, y_peg, PEG_Z))
    return mesh_obj(name, bm, [ebony, bone], parent, matrix=matrix)


def build_bridge(mat, parent):
    outer = []
    outer += [(-2.1, 0.0), (-1.2, 0.0)]
    outer += [(-1.2 * math.cos(t), 0.62 * math.sin(t)) for t in (math.pi * (1 - k / 14) for k in range(1, 14))]
    outer += [(1.2, 0.0), (2.1, 0.0)]
    right = [(2.02, 0.25), (1.86, 0.55), (1.64, 0.95), (1.6, 1.2), (1.72, 1.45), (1.97, 1.7), (2.0, 1.92)]
    outer += right
    outer += [(x, bridge_h(x)) for x in (1.95 - 3.9 * k / 24 for k in range(25))]
    outer += [(-x, y) for (x, y) in reversed(right)]
    holes = []
    heart = []
    for k in range(40):
        t = 2 * math.pi * k / 40
        hx = 16 * math.sin(t) ** 3
        hy = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        heart.append((hx * 0.021, 1.38 + hy * 0.021))
    holes.append(list(reversed(heart)))
    for sx in (1, -1):
        slot = []
        for k in range(20):
            t = 2 * math.pi * k / 20
            ex, ey = 0.24 * math.cos(t), 0.07 * math.sin(t)
            a = math.radians(-28 * sx)
            slot.append((sx * 1.28 + ex * math.cos(a) - ey * math.sin(a), 1.6 + ex * math.sin(a) + ey * math.cos(a)))
        holes.append(slot)
    obj = curve_to_mesh_obj("Bridge", [outer] + holes, extrude=0.16, bevel_depth=0.025, mats=[mat], parent=parent)
    me = obj.data
    for v in me.vertices:
        x, h, e = v.co.x, v.co.y, v.co.z
        e *= 1.0 - 0.55 * max(0.0, h) / 2.66  # thinner towards the top
        world = Vector((x, BRIDGE_Y - e, BRIDGE_FOOT_Z + h))
        if h < 0.6:  # fit the feet to the arching
            world.z += (plate_z(x, BRIDGE_Y, 1) - BRIDGE_FOOT_Z) * (1 - max(0.0, h) / 0.6)
        v.co = world
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.verify()
    for f in bm.faces:
        for lp in f.loops:
            lp[uvl].uv = (lp.vert.co.x / 4.4 + 0.5, (lp.vert.co.z - BRIDGE_FOOT_Z) / 2.9)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return obj


def build_tailpiece(mats, parent):
    ebony, nickel, gut = mats["ebony"], mats["nickel"], mats["gut"]
    outline = []
    outline += [(0.85 * math.cos(t), 0.85 * math.sin(t)) for t in (math.pi + math.pi * k / 16 for k in range(17))]
    outline += [(0.85 + 1.1 * (yl / 9.45), yl) for yl in (9.45 * k / 10 for k in range(1, 11))]
    outline += [(x, 9.45 + 1.05 * (1 - (x / 1.95) ** 2)) for x in (1.95 - 3.9 * k / 20 for k in range(1, 20))]
    outline += [(-(0.85 + 1.1 * (yl / 9.45)), yl) for yl in (9.45 * (1 - k / 10) for k in range(0, 10))]
    tp = curve_to_mesh_obj("Tailpiece", [outline], extrude=0.22, bevel_depth=0.07, mats=[ebony], parent=parent, bevel_res=3)
    tp.data.transform(TAIL_MATRIX)

    # Fine tuners: base + lever (static) and the screw you turn (own pivot).
    for i, s in enumerate(STRINGS):
        x = TAIL_X[i]
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0, matrix=TAIL_MATRIX @ Matrix.Translation((x, 9.0, 0.28)) @ Matrix.Diagonal((0.5, 1.5, 0.12, 1)))
        lever = TAIL_MATRIX @ Matrix.Translation((x, 9.25, 0.44)) @ Matrix.Rotation(math.radians(-10), 4, "X") @ Matrix.Diagonal((0.28, 1.1, 0.1, 1))
        bmesh.ops.create_cube(bm, size=1.0, matrix=lever)
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.09, radius2=0.09, depth=0.34,
                              matrix=TAIL_MATRIX @ Matrix.Translation((x, 9.75, 0.52)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
        outward(bm)
        bevel_bm(bm, 0.025, segments=2)
        mesh_obj("FineTuner_" + s, bm, [nickel], parent, sharp_angle=50)

        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.11, radius2=0.11, depth=0.7,
                              matrix=Matrix.Translation((0, 0, 0.35)))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.31, radius2=0.29, depth=0.26,
                              matrix=Matrix.Translation((0, 0, 0.72)))
        outward(bm)
        bevel_bm(bm, 0.03, segments=2)
        mesh_obj("FineScrew_" + s, bm, [nickel], parent, matrix=TAIL_MATRIX @ Matrix.Translation((x, 8.55, 0.25)), sharp_angle=50)

    # Saddle, end button and tail gut.
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, -17.5, 2.02)) @ Matrix.Diagonal((3.2, 0.45, 0.44, 1)))
    bevel_bm(bm, 0.06, segments=2)
    mesh_obj("Saddle", bm, [ebony], parent, sharp_angle=50)
    bm = bmesh.new()
    rot = Matrix.Rotation(math.pi / 2, 4, "X")
    bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.42, radius2=0.42, depth=0.5,
                          matrix=Matrix.Translation((0, -18.0, 0.0)) @ rot)
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0,
                              matrix=Matrix.Translation((0, -18.25, 0.0)) @ Matrix.Diagonal((0.42, 0.2, 0.42, 1)))
    outward(bm)
    mesh_obj("EndButton", bm, [ebony], parent)
    for sx in (-0.2, 0.2):
        pts = [tl(sx, 0.4, -0.18), tl(sx, -0.3, -0.25), (sx, -17.55, 2.3), (sx, -17.85, 1.7), (sx, -18.15, 0.55)]
        poly_tube("TailGut_%s" % ("L" if sx < 0 else "R"), pts, 0.09, [gut], parent)
    return tp


def build_chinrest(ebony, parent):
    pts = []
    for k in range(48):
        t = 2 * math.pi * k / 48
        x, y = 3.9 * math.cos(t), 2.35 * math.sin(t)
        y -= 0.8 * math.exp(-(((t - math.pi / 2) / 0.55) ** 2))  # kidney indent
        pts.append((x, y))
    cr = curve_to_mesh_obj("Chinrest", [pts], extrude=0.3, bevel_depth=0.34, mats=[ebony], parent=parent, bevel_res=4)
    cx, cy = -4.4, -14.3
    zc = plate_z(cx, cy, 1) + 1.15
    cr.data.transform(Matrix.Translation((cx, cy, zc)) @ Matrix.Rotation(math.radians(-28), 4, "Z"))
    # Dish the cup slightly.
    for v in cr.data.vertices:
        if v.co.z > zc + 0.2:
            dx, dy = v.co.x - cx, v.co.y - cy
            v.co.z -= 0.28 * max(0.0, 1 - (dx * dx / 12.0 + dy * dy / 4.0))
    cr.data.update()
    bm = bmesh.new()
    for lx, ly in ((-2.4, -1.2), (1.6, -1.6)):
        a = math.radians(-28)
        wx, wy = cx + lx * math.cos(a) - ly * math.sin(a), cy + lx * math.sin(a) + ly * math.cos(a)
        z0 = plate_z(wx, wy, 1)
        bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.32, radius2=0.26, depth=zc - z0,
                              matrix=Matrix.Translation((wx, wy, (zc + z0) / 2)))
    outward(bm)
    mesh_obj("ChinrestLegs", bm, [ebony], parent)
    return cr


def string_path(i):
    s = STRINGS[i]
    r = STRING_R[i]
    hook = tl(TAIL_X[i], 9.75, 0.6 + r)
    bridge = Vector((BRIDGE_X[i], BRIDGE_Y, BRIDGE_FOOT_Z + bridge_h(BRIDGE_X[i]) + r))
    nut = nk(NUT_X[i], NUT_Y + 0.13, 0.15 + r)
    y_peg, side = PEGS[s]
    xw = 0.55 * side
    rr = PEG_SHAFT_R + r
    coil = []
    turns = 2.5
    for k in range(int(turns * 16) + 1):
        a = 2 * math.pi * k / 16
        coil.append(nk(xw - side * 0.11 * a / (2 * math.pi), y_peg + rr * math.sin(a), PEG_Z + rr * math.cos(a)))
    return hook, bridge, nut, coil


def build_strings(mats, parent):
    for i, s in enumerate(STRINGS):
        hook, bridge, nut, coil = string_path(i)
        poly_tube("String_" + s, [hook, bridge, nut] + coil, STRING_R[i], [mats["str_" + s]], parent)
        empty("Anchor_Bridge_" + s, bridge, parent)
        empty("Anchor_Nut_" + s, nut, parent)
        empty("Anchor_Hook_" + s, hook, parent)
        y_peg, side = PEGS[s]
        empty("Anchor_PegHead_" + s, nk(side * 2.08, y_peg, PEG_Z), parent)


# ---------------------------------------------------------------- build


def build():
    sc = scene()
    clear_scene(sc)
    mats = make_materials()
    root = bpy.data.objects.new("Violin", None)
    root.empty_display_type = "PLAIN_AXES"
    link(root)

    build_plate("Top", 1, mats["top"], root)
    build_plate("Back", -1, mats["back"], root)
    build_inlay("Top_Inlay", 1, mats["inlay"], root, fholes=True)
    build_inlay("Back_Inlay", -1, mats["inlay"], root, fholes=False)
    build_ribs(mats["ribs"], root)
    build_neck(mats["neck"], root)
    build_fingerboard(mats["ebony"], root)
    for s, (y_peg, side) in PEGS.items():
        build_peg("Peg_" + s, side, mats["ebony"], mats["bone"], root, y_peg)
    build_bridge(mats["bridge"], root)
    build_tailpiece(mats, root)
    build_chinrest(mats["ebony"], root)
    build_strings(mats, root)
    preview_setup(sc)
    return {o.name: len(o.data.vertices) for o in sc.objects if o.type == "MESH"}


def preview_setup(sc):
    """Studio lighting + camera for checking the model inside Blender."""
    world = bpy.data.worlds.get("Naada_World") or bpy.data.worlds.new("Naada_World")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs[0].default_value = (0.012, 0.009, 0.007, 1.0)
    bg.inputs[1].default_value = 1.0
    sc.world = world
    for name, rot, energy, color in (
        ("Key", (math.radians(40), math.radians(-25), math.radians(-30)), 4.0, (1.0, 0.93, 0.84)),
        ("Fill", (math.radians(60), math.radians(35), math.radians(60)), 1.2, (0.78, 0.84, 1.0)),
        ("Rim", (math.radians(-60), 0, math.radians(160)), 3.0, (1.0, 0.85, 0.65)),
    ):
        ld = bpy.data.lights.new("Naada_" + name, "SUN")
        ld.energy = energy
        ld.color = color
        ld.angle = math.radians(8)
        lo = bpy.data.objects.new("Naada_" + name, ld)
        lo.rotation_euler = rot
        link(lo)
    cam_data = bpy.data.cameras.new("Naada_Camera")
    cam_data.lens = 70
    cam_data.clip_end = 2000
    cam = bpy.data.objects.new("Naada_Camera", cam_data)
    cam.location = (38, -42, 46)
    link(cam)
    target = Vector((0, 8, 0))
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.resolution_x = 900
    sc.render.resolution_y = 1400


# ---------------------------------------------------------------- bake + export

BAKES = {  # object -> (image name, width, height)
    "Top": ("violin_top", 1024, 1024),
    "Back": ("violin_back", 1024, 1024),
    "Ribs": ("violin_ribs", 2048, 128),
    "Neck": ("violin_neck", 1024, 1024),
    "Bridge": ("violin_bridge", 512, 512),
}


def _smart_uv(sc, obj):
    vl = sc.view_layers[0]
    with bpy.context.temp_override(scene=sc, view_layer=vl, active_object=obj, object=obj,
                                   selected_objects=[obj], selected_editable_objects=[obj]):
        vl.objects.active = obj
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
        bpy.ops.object.mode_set(mode="OBJECT")


def _set_engine(sc, engine):
    try:
        sc.render.engine = engine
    except TypeError as e:
        raise RuntimeError("Render engine %s unavailable: %s" % (engine, e))


def bake_and_export(path=None):
    bake_textures()
    use_baked_materials()
    return export_glb(path)


def bake_textures():
    """Bake each procedural wood material's colour into an image (Cycles)."""
    sc = scene()
    vl = sc.view_layers[0]
    tex_dir = OUT_DIR  # shipped next to the GLB; the app applies them by material name
    os.makedirs(tex_dir, exist_ok=True)
    neck = sc.objects["Neck"]
    if not neck.data.uv_layers:
        _smart_uv(sc, neck)
    prev_engine = sc.render.engine
    _set_engine(sc, "CYCLES")
    sc.cycles.samples = 8
    sc.cycles.use_denoising = False
    try:
        sc.cycles.device = "GPU"
    except TypeError:
        pass
    baked = {}
    for name, (img_name, w, h) in BAKES.items():
        obj = sc.objects[name]
        mat = obj.material_slots[0].material
        img = bpy.data.images.get(img_name)
        if img is not None:
            bpy.data.images.remove(img)
        img = bpy.data.images.new(img_name, w, h, alpha=False)
        nt = mat.node_tree
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.nodes.active = tex
        for o in vl.objects:
            o.select_set(False)
        obj.select_set(True)
        vl.objects.active = obj
        with bpy.context.temp_override(scene=sc, view_layer=vl, active_object=obj, object=obj,
                                       selected_objects=[obj], selected_editable_objects=[obj]):
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, margin=8, use_clear=True)
        img.filepath_raw = os.path.join(tex_dir, img_name + ".jpg")
        img.file_format = "JPEG"
        img.save(quality=88)
        nt.nodes.remove(tex)
        baked[name] = img
    _set_engine(sc, prev_engine)
    return baked


def use_baked_materials():
    """Swap the procedural materials for simple textured ones (what glTF can carry)."""
    sc = scene()
    for name, (img_name, _w, _h) in BAKES.items():
        img = bpy.data.images[img_name]
        obj = sc.objects[name]
        src = obj.material_slots[0].material
        if src.name.endswith("_Baked"):
            continue
        src_bsdf = next(n for n in src.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        m, nt, bsdf = _mat(src.name + "_Baked")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        for key in ("Roughness", "Coat Weight", "Coat Roughness"):
            bsdf.inputs[key].default_value = src_bsdf.inputs[key].default_value
        obj.material_slots[0].material = m


def export_glb(path=None):
    sc = scene()
    vl = sc.view_layers[0]
    os.makedirs(OUT_DIR, exist_ok=True)
    out = path or os.path.join(OUT_DIR, "violin.glb")
    for o in vl.objects:
        o.select_set(False)
    root = sc.objects["Violin"]
    for o in [root] + list(root.children_recursive):
        o.select_set(True)
    with bpy.context.temp_override(scene=sc, view_layer=vl):
        bpy.ops.export_scene.gltf(
            filepath=out, export_format="GLB", use_selection=True, export_yup=False, export_apply=True,
            # Textures stay separate JPEG files: React Native has no Image/Blob path
            # for images embedded in a GLB, while loading a bundled asset is reliable.
            export_image_format="NONE", export_cameras=False, export_lights=False,
            export_extras=False, export_texcoords=True, export_normals=True, export_materials="EXPORT",
        )
    return out, os.path.getsize(out)
