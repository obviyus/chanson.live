"""Small modelling kit. Units are centimetres; the desk is z = 0 and the camera looks down with a slight tilt."""
import bpy, math, os
from math import radians, sin, cos, pi
HERE = os.path.dirname(os.path.abspath(__file__)); FONTS = HERE
TILT = radians(17)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = "CYCLES"
    p = bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type = "METAL"; p.get_devices()
    for d in p.devices: d.use = d.type == "METAL"
    c = s.cycles; c.device = "GPU"; c.samples = 96; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"; c.max_bounces = 10; c.transparent_max_bounces = 12
    s.render.film_transparent = True; c.film_transparent_glass = True
    s.view_settings.view_transform = "Standard"; s.view_settings.look = "None"
    s.render.image_settings.file_format = "PNG"; s.render.image_settings.color_mode = "RGBA"; s.render.image_settings.color_depth = "16"
    return s

# ---------- materials ----------
def mat(name, color, rough=.4, metal=0., coat=0., bump=None, aniso=0., trans=0., ior=1.45, emit=None, spec=.5, sheen=0., alpha=1.):
    """bump = (kind, scale, strength): grain | brushed | leather"""
    m = bpy.data.materials.new(name); m.use_nodes = True; n = m.node_tree.nodes; l = m.node_tree.links; b = n["Principled BSDF"]
    if isinstance(color, str): color = hexc(color)
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat; b.inputs["Coat Roughness"].default_value = .12; b.inputs["Anisotropic"].default_value = aniso
    b.inputs["Transmission Weight"].default_value = trans; b.inputs["IOR"].default_value = ior; b.inputs["Specular IOR Level"].default_value = spec
    b.inputs["Sheen Weight"].default_value = sheen; b.inputs["Alpha"].default_value = alpha
    if emit: b.inputs["Emission Color"].default_value = (*emit[0], 1); b.inputs["Emission Strength"].default_value = emit[1]
    if bump:
        kind, scale, strength = bump
        co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); nz = n.new("ShaderNodeTexNoise"); bp = n.new("ShaderNodeBump")
        nz.inputs["Scale"].default_value = scale; nz.inputs["Detail"].default_value = 6
        if kind == "brushed": mp.inputs["Scale"].default_value = (.012, 1, 1)
        l.new(co.outputs["Object"], mp.inputs["Vector"]); l.new(mp.outputs["Vector"], nz.inputs["Vector"]); l.new(nz.outputs["Fac"], bp.inputs["Height"])
        bp.inputs["Strength"].default_value = strength; bp.inputs["Distance"].default_value = .01; l.new(bp.outputs["Normal"], b.inputs["Normal"])
        if kind == "brushed":
            r = n.new("ShaderNodeMapRange"); r.inputs["To Min"].default_value = rough * .75; r.inputs["To Max"].default_value = rough * 1.35
            l.new(nz.outputs["Fac"], r.inputs["Value"]); l.new(r.outputs["Result"], b.inputs["Roughness"])
    return m

def hexc(h):
    h = h.lstrip("#"); f = lambda v: v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return tuple(f(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))

# ---------- shapes ----------
def link(o, m=None, group=None):
    if o.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(o)
    if m: o.data.materials.clear(); o.data.materials.append(m)
    if group: o["group"] = group
    return o

def outline(w, h, r, n=14):
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4); pts = []
    for cx, cy, a in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        pts += [(cx + r * cos(radians(a + 90 * i / n)), cy + r * sin(radians(a + 90 * i / n))) for i in range(n + 1)]
    return pts

def prism(pts, z0, z1, name="prism"):
    n = len(pts); v = [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts]
    f = [tuple(reversed(range(n))), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.update(); return bpy.data.objects.new(name, me)

def bevel(o, w, seg=5, angle=40):
    b = o.modifiers.new("bevel", "BEVEL"); b.width = w; b.segments = seg; b.limit_method = "ANGLE"; b.angle_limit = radians(angle); b.harden_normals = False; b.use_clamp_overlap = True
    return o

def smooth(o):
    for p in o.data.polygons: p.use_smooth = True
    m = o.modifiers.new("wn", "WEIGHTED_NORMAL"); m.keep_sharp = True; m.weight = 80; return o

def box(x, y, w, h, z0, z1, r, m, bev=.05, group=None, seg=5):
    o = link(prism(outline(w, h, r), z0, z1), m, group); o.location = (x, y, 0); 
    if bev: bevel(o, bev, seg)
    return smooth(o)

def cyl(x, y, r, z0, z1, m, bev=.02, group=None, n=64):
    return box(x, y, 2 * r, 2 * r, z0, z1, r, m, bev, group) if n == 64 else None

def plate(x, y, w, h, z0, z1, r, m, bev=.05, holes=(), group=None, corners=None):
    """A slab with softly rounded edges. holes = [(x, y, w, h, r)] in the same coordinates as the slab."""
    c = bpy.data.curves.new("plate", "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"
    b = max(bev, 1e-4); c.extrude = max((z1 - z0) / 2 - b, 1e-4); c.bevel_depth = b; c.bevel_resolution = 5; c.offset = -b
    def spline(pts):
        sp = c.splines.new("POLY"); sp.points.add(len(pts) - 1); sp.use_cyclic_u = True
        for p, (a, d) in zip(sp.points, pts): p.co = (a, d, 0, 1)
    spline(outline4(w, h, corners or (r,) * 4))
    for hx, hy, hw, hh, hr in holes: spline([(a + hx - x, d + hy - y) for a, d in outline(hw, hh, hr)])
    o = bpy.data.objects.new("plate", c); o.location = (x, y, (z0 + z1) / 2); bpy.context.scene.collection.objects.link(o); c.materials.append(m)
    # Real polygons, so that flat faces stay flat and only the edges are smooth.
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); q = bpy.data.objects.new("plate", me); q.location = o.location
    bpy.data.objects.remove(o); bpy.context.scene.collection.objects.link(q); me.materials.clear(); me.materials.append(m)
    for p in me.polygons: p.use_smooth = abs(p.normal.z) < .999
    if group: q["group"] = group
    return q

def outline4(w, h, rs, n=14):
    """Corner radii: top right, top left, bottom left, bottom right."""
    pts = []
    for (sx, sy, a), r in zip(((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)), rs):
        r = min(max(r, .001), w / 2 - 1e-4, h / 2 - 1e-4)
        pts += [(sx * (w / 2 - r) + r * cos(radians(a + 90 * i / n)), sy * (h / 2 - r) + r * sin(radians(a + 90 * i / n))) for i in range(n + 1)]
    return pts

def cut(o, tools):
    """Subtracts shapes, before any bevel, so the cut edges are softened as well."""
    for t in tools:
        link(t); t.hide_render = True; t.hide_viewport = True
        b = o.modifiers.new("cut", "BOOLEAN"); b.operation = "DIFFERENCE"; b.object = t; b.solver = "EXACT"
        order = [m.name for m in o.modifiers]; first = next((i for i, m in enumerate(o.modifiers) if m.type in ("BEVEL",)), None)
        if first is not None: o.modifiers.move(len(o.modifiers) - 1, first)
    return o

def hole(x, y, w, h, r, z0, z1=9):
    o = prism(outline(w, h, r), z0, z1, "hole"); o.location = (x, y, 0); return o

def rod(p0, p1, r, m, group=None, r2=None, bev=0, n=48):
    """A cylinder or cone between two points."""
    from mathutils import Vector
    a, b = Vector(p0), Vector(p1); d = b - a; bpy.ops.mesh.primitive_cone_add(vertices=n, radius1=r, radius2=r if r2 is None else r2, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object; o.rotation_mode = "QUATERNION"; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    o.data.materials.append(m)
    if bev: bevel(o, bev, 4, 50)
    for p in o.data.polygons: p.use_smooth = True
    w = o.modifiers.new("wn", "WEIGHTED_NORMAL"); w.keep_sharp = True
    if group: o["group"] = group
    return o

def text(s, x, y, z, size, m, depth=.02, font="michroma.ttf", group=None, align="CENTER", bev=.0, space=1):
    c = bpy.data.curves.new("text", "FONT"); c.body = s; c.font = bpy.data.fonts.load(os.path.join(FONTS, font), check_existing=True) if font else c.font
    c.size = size; c.extrude = depth; c.bevel_depth = bev; c.bevel_resolution = 3; c.align_x = align; c.align_y = "CENTER"; c.space_character = space; c.resolution_u = 12
    o = bpy.data.objects.new("text", c); o.location = (x, y, z); bpy.context.scene.collection.objects.link(o); c.materials.append(m)
    if group: o["group"] = group
    return o

# ---------- light and camera ----------
def area(loc, size, power, color=(1, 1, 1), target=(0, 0, 0), size_y=None):
    from mathutils import Vector
    l = bpy.data.lights.new("area", "AREA"); l.energy = power; l.color = color; l.shape = "RECTANGLE"; l.size = size; l.size_y = size_y or size
    o = bpy.data.objects.new("area", l); o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); bpy.context.scene.collection.objects.link(o); return o

def camera(cx, cy, w, h, ppc):
    """Looks at desk point (cx, cy) and covers w by h centimetres on screen."""
    s = bpy.context.scene; c = bpy.data.cameras.new("cam"); c.type = "ORTHO"; c.ortho_scale = max(w, h); o = bpy.data.objects.new("cam", c)
    o.location = (cx, cy - 60 * sin(TILT), 60 * cos(TILT)); o.rotation_euler = (TILT, 0, 0); s.collection.objects.link(o); s.camera = o
    s.render.resolution_x = round(w * ppc); s.render.resolution_y = round(h * ppc); s.render.resolution_percentage = 100

def screen(x, y, z=0.):
    """Where a point lands on screen, in centimetres, y up."""
    return x, y * cos(TILT) + z * sin(TILT)
