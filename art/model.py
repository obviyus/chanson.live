"""The whole set. Everything carries a group name, so that each part can be rendered alone, in the same light."""
from kit import *
W, H = 12.0, 14.6
BAY = (0, 1.35, 10.9, 7.0, .45); TAPE = (0, 1.35); HUBS = 2.125; HUB_Y = TAPE[1] - .45
KEYS = {"play": -4.06, "stop": -1.42}; KEY_Y = -3.42; KEY = (2.52, 1.78)
RAIL = (3.02, -3.62, 4.5); SLOT = (-1.42, -5.72, 7.96, 1.56); BUTTON = (4.12, -5.72, 2.56, 1.56)
LAMPS = [1.18 + i * .29 for i in range(7)]; LAMP_Y = 6.25; COUNTER = (4.5, 6.25, 1.96, .86)
JACKS = [-.2 + i * 1.02 for i in range(6)]; JACK_Z = 1.62
SHELLS = {"coal": "#2c2f37", "cream": "#ddd6c4", "brown": "#4d382b", "slate": "#46546a"}
PLUGS = {"you": "#f0591d", "ink": "#1c2947", "wine": "#8e2c45", "ivory": "#efe8d6", "teal": "#1c7f7b", "brown": "#5a4334"}

def build(shell="coal", pressed=(), lit=False, orange_down=False):
    blue = mat("blue", "#2a5cab", .38, .3, .55, ("grain", 160, .12)); navy = mat("navy", "#152a52", .45, .5)
    steel = mat("steel", "#cfd2d5", .30, 1, 0, ("brushed", 55, .10), .3); chrome = mat("chrome", "#e8eaec", .12, 1)
    dark = mat("dark", "#15171c", .5, 0, 0, ("grain", 220, .15)); black = mat("black", "#08090c", .18, 0, .6); satin = mat("satin", "#a4a8ad", .38, 1, 0, ("grain", 90, .1))
    keymat = mat("keymat", "#dfdfdc", .42, 0, .15, ("grain", 260, .06)); ink = mat("ink", "#1a2238", .5); hot = mat("hot", "#f25c05", .42, 0, .15); candy = mat("candy", "#f04e08", .34, 0, .3)
    cream = mat("cream", "#f6f0e0", .7, 0, 0, ("grain", 300, .10)); print_ = mat("print", "#dfe7f5", .5); rubber = mat("rubber", "#1d1f25", .7)
    split = 5.12; well = (-2.74, KEY_Y, 5.36, 1.98, .24)
    # --- body
    plate(0, 0, W - .1, H - .1, 0.1, .5, .7, navy, .1, group="body")
    plate(0, (split - H / 2) / 2 - .03, W, H / 2 + split - .06, .28, 2.2, .75, blue, .16, corners=(.08, .08, .85, .85), group="body", holes=[
        BAY, well, (RAIL[0], RAIL[1], RAIL[2], .36, .18), (*SLOT, .3), (*BUTTON, .78)])
    plate(0, (split + H / 2) / 2 + .02, W, H / 2 - split - .04, .28, 2.2, .75, steel, .13, corners=(.85, .85, .06, .06), group="body", holes=[
        (sum(LAMPS) / 7, LAMP_Y, 2.2, .42, .2), (*COUNTER, .14)])
    plate(0, split, W - .3, .3, .3, 1.95, .02, dark, .01, group="body")
    # --- tape bay: floor, spindles, head, pinch roller
    plate(BAY[0], BAY[1], BAY[2] + .4, BAY[3] + .4, .3, .62, .4, dark, .02, group="body")
    plate(BAY[0], BAY[1] + .5, 9.4, 4.6, .55, .72, .5, mat("tub", "#20232a", .42, .3), .05, group="body")
    for sx in (-1, 1):
        rod((sx * HUBS, HUB_Y, .6), (sx * HUBS, HUB_Y, .86), .62, chrome, "body", bev=.05); rod((sx * HUBS, HUB_Y, .8), (sx * HUBS, HUB_Y, 1.5), .26, keymat, "body", bev=.06)
        for k in range(3): 
            a = radians(120 * k + 20); box(sx * HUBS + .3 * cos(a), HUB_Y + .3 * sin(a), .2, .12, .8, 1.42, .04, keymat, .02, "body").rotation_euler[2] = a
        rod((sx * 3.7, -1.55, .6), (sx * 3.7, -1.55, 1.25), .13, chrome, "body", bev=.03)
    box(0, -1.62, 1.5, .8, .6, 1.32, .1, chrome, .06, "body"); box(0, -1.45, .9, .5, .6, 1.4, .06, dark, .04, "body")
    rod((1.75, -1.6, .6), (1.75, -1.6, 1.2), .42, rubber, "body", bev=.05); rod((1.75, -1.6, 1.15), (1.75, -1.6, 1.32), .12, chrome, "body", bev=.03)
    # --- cap: logo, lamps, counter
    text("chanson", -5.34, 6.3, 2.215, 1.22, mat("logo", "#1b2f5e", .22, .75, .6), .035, align="LEFT", bev=.018, group="body")
    text("STEREO", -5.24, 5.57, 2.206, .25, ink, .004, align="LEFT", group="body", space=1.25, bev=.006)
    mid = sum(LAMPS) / 7; plate(mid, LAMP_Y, 2.4, .6, 1.5, 1.98, .1, black, .01, group="body"); plate(COUNTER[0], COUNTER[1], 2.2, 1.1, 1.2, 1.6, .1, black, .01, group="body")
    plate(COUNTER[0], COUNTER[1], COUNTER[2] + .2, COUNTER[3] + .2, 2.1, 2.27, .2, chrome, .05, holes=[(*COUNTER, .12)], group="body")
    plate(mid, LAMP_Y, 2.32, .54, 2.1, 2.25, .26, chrome, .04, holes=[(mid, LAMP_Y, 2.14, .36, .18)], group="body")
    for i, x in enumerate(LAMPS):
        col = "#ff2a12" if i < 5 else "#ff7a10"
        m = mat(f"lamp{i}", col, .2, 0, .8, emit=(hexc(col), 5.) if lit else None) if lit else mat(f"lamp{i}", "#5d0f08" if i < 5 else "#6b2c05", .15, 0, 1)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.115, location=(x, LAMP_Y, 2.0), segments=32, ring_count=16); o = bpy.context.object; o.scale.z = .8; o.data.materials.append(m); o["group"] = "body"
        for p in o.data.polygons: p.use_smooth = True
    # --- keys
    plate(well[0], well[1], well[2] + .3, well[3] + .3, .3, 1.2, .2, dark, .02, group="body")
    for name, x in KEYS.items():
        down = .52 if name in pressed else 0; z = 2.86 - down; key(x, KEY_Y, *KEY, 1.3, z, keymat, "key-" + name)
        if name == "play": icon = prism([(-.2, -.25), (.26, 0), (-.2, .25)], 0, .02); im = hot
        else: icon = prism([(-.2, -.2), (.2, -.2), (.2, .2), (-.2, .2)], 0, .02); im = ink
        link(icon, im, "key-" + name); icon.location = (x, KEY_Y + .27, z - .066)
        text(name.capitalize(), x, KEY_Y - .4, z - .046, .36, ink, .006, group="key-" + name, bev=.004)
    # --- volume
    plate(RAIL[0], RAIL[1], RAIL[2] + .3, .7, .5, 1.5, .1, black, .02, group="body")
    text("Volume", RAIL[0] - RAIL[2] / 2, RAIL[1] + .88, 2.206, .32, print_, .004, align="LEFT", group="body")
    for i in range(11): plate(RAIL[0] - 1.82 + i * .364, RAIL[1] + .42, .035, .1 + .016 * i, 2.19, 2.204, .01, print_, .001, group="body")
    thumb = "thumb"; knob = mat("knob", "#d5d4cf", .4, .15, .3); box(RAIL[0], RAIL[1], .92, .98, 2.08, 2.62, .13, knob, .07, thumb)
    for i in range(7): box(RAIL[0] - .3 + i * .1, RAIL[1], .05, .8, 2.5, 2.7, .02, knob, .018, thumb)
    box(RAIL[0], RAIL[1], .045, .8, 2.5, 2.72, .01, hot, .008, thumb)
    # --- hotline
    plate(SLOT[0], SLOT[1], SLOT[2] + .3, SLOT[3] + .3, .5, 1.86, .3, cream, .02, group="body")
    text("Hotline", -5.12, -6.9, 2.206, .32, print_, .004, align="LEFT", group="body")
    plate(*BUTTON, 2.12, 2.24, .8, satin, .05, holes=[(BUTTON[0], BUTTON[1], BUTTON[2] - .14, BUTTON[3] - .14, .71)], group="body")
    z = 2.36 if orange_down else 2.78; dome(BUTTON[0], BUTTON[1], BUTTON[2] - .2, BUTTON[3] - .2, 1.6, z, candy, "orange")
    for sx in (-1, 1): screw(sx * 5.5, -6.88, 2.17, satin, black)
    for x in JACKS: jack(x, H / 2, 0, 1, chrome, black, "body")
    # --- lid
    plate(BAY[0], BAY[1], 11.36, 7.46, 2.2, 2.46, .62, steel, .09, holes=[(BAY[0], BAY[1], 10.42, 6.52, .34)], group="lid")
    plate(BAY[0], BAY[1], 10.6, 6.7, 2.26, 2.36, .36, mat("glass", "#ffffff", .03, 0, 0, trans=1, ior=1.3), .02, group="glass")
    cassette(shell, paper_mat("label", "#fdf7e8")); reels()

def jack(x, y, dx, dy, chrome, black, group):
    """A socket on the edge of the body, facing (dx, dy)."""
    # The camera sees the bottom wall from the front: there it sits in the middle, on a round washer.
    z, nut = (1.22, (-.1, .07, .46, mat("washer", "#8b8f94", .3, 1), {"bev": .03, "n": 64})) if dy < 0 else (JACK_Z, (-.1, .1, .45, chrome, {"bev": .04, "n": 6}))
    for a, b, r, m, more in (nut, (0, .42, .33, chrome, {"bev": .05}), (.2, .43, .19, mat("hole", "#030304", 1) if dy < 0 else black, {})):
        rod((x + dx * a, y + dy * a, z), (x + dx * b, y + dy * b, z), r, m, group, **more)

# One more on each side, for when the radio gets crowded: top, left, right, bottom.
MORE = {"top": (-1.22, H / 2, 0, 1), "left": (-W / 2, .5, -1, 0), "right": (W / 2, .5, 1, 0), "bottom": (.51, -H / 2, 0, -1)}
def more_jacks():
    build(); light(False); chrome, black = bpy.data.materials["chrome"], bpy.data.materials["black"]
    for at in MORE.values(): jack(*at, chrome, black, "jack")
    hide("tape", "window", "pack", "hub", "thumb", "glass", "lid"); show("jack", "body")
    for o in bpy.context.scene.objects:
        if o.get("group") == "body": o.is_holdout = True
        # The player's colours reflected in the chrome look like holes through it.
        if o.type == "MESH" and o.get("group") != "jack": o.visible_glossy = False

def key(x, y, w, h, z0, z1, m, group):
    """A key with a hollow for the finger."""
    import bmesh
    o = box(x, y, w, h, z0, z1, .2, m, .1, group, 6); b = bpy.data.meshes.new("dish"); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=160, v_segments=100, radius=1); bm.to_mesh(b); bm.free()
    d = bpy.data.objects.new("dish", b); d.location = (x, y, z1 + 6.93); d.scale = (13, 7, 7)
    return cut(o, [d])

def dome(x, y, w, h, z0, z1, m, group, crown=.62, n=28):
    """A pill whose top swells towards the middle, like a boiled sweet."""
    rings = [(0, z0)] + [(d, z1 - crown + crown * (1 - (1 - d / (h / 2)) ** 2.6) ** .5) for d in [(h / 2 - .01) * (k / n) ** 1.6 for k in range(n + 1)]]
    loops = [outline(w - 2 * d, h - 2 * d, h / 2 - d, 24) for d, _ in rings]; c = len(loops[0])
    v = [(px, py, z) for loop, (_, z) in zip(loops, rings) for px, py in loop]
    f = [(k * c + i, k * c + (i + 1) % c, (k + 1) * c + (i + 1) % c, (k + 1) * c + i) for k in range(len(rings) - 1) for i in range(c)] + [tuple(range((len(rings) - 1) * c, len(rings) * c))]
    me = bpy.data.meshes.new("dome"); me.from_pydata(v, [], f); me.update(); o = link(bpy.data.objects.new("dome", me), m, group); o.location = (x, y, 0)
    for q in me.polygons: q.use_smooth = True
    return o

def screw(x, y, z, m, dark):
    rod((x, y, z - .05), (x, y, z + .035), .2, m, "body", bev=.03)
    for a in (35, 125): box(x, y, .25, .05, z, z + .04, .01, dark, 0, "body").rotation_euler[2] = radians(a)

def cassette(color, paper):
    x, y = TAPE; g = "tape"; m = mat("shell", SHELLS[color], .38, 0, .25, ("grain", 120, .12)); z0, z1 = .8, 1.66; win = (x, HUB_Y, 6.9, 1.66, .3)
    plate(x, y, 10.04, 6.38, z0, z1, .32, m, .07, holes=[win], group=g)
    b = link(prism([(-3.55, -3.12), (3.55, -3.12), (3.2, -1.72), (-3.2, -1.72)], z0, z1 + .3), m, g); b.location = (x, y, 0); bevel(b, .07, 5); smooth(b)
    text("C-60", x, y - 2.36, z1 + .3, .52, m, .02, group=g, bev=.014)
    for sx in (-1, 1):  # the ribs a thumb holds on to
        for i in range(6): box(x + sx * (3.86 + i * .13), y - 2.2, .06, .62, z1 - .02, z1 + .05, .03, m, .02, g)
    plate(x, y + .72, 9.2, 4.55, z1 - .02, z1 + .035, .16, paper, .012, holes=[(win[0], win[1], win[2] + .12, win[3] + .12, .34)], group=g)
    plate(win[0], win[1], win[2] + .1, win[3] + .1, z1 - .16, z1 - .08, .3, mat("window", "#ffffff", .04, 0, 0, trans=1, ior=1.3), .01, group="window")
    sm = mat("tapescrew", "#8a8d92", .3, 1); dk = mat("slot", "#0b0c0f", .6)
    for sx, sy in ((-4.72, 2.9), (4.72, 2.9), (-4.72, -2.9), (4.72, -2.9)): 
        rod((x + sx, y + sy, z1 - .02), (x + sx, y + sy, z1 + .02), .13, sm, g, bev=.015)
        box(x + sx, y + sy, .17, .04, z1, z1 + .024, .01, dk, 0, g).rotation_euler[2] = .6 * sx; box(x + sx, y + sy, .04, .17, z1, z1 + .024, .01, dk, 0, g).rotation_euler[2] = .6 * sx
    for sx, r in ((-2.55, .2), (2.55, .2), (-1.3, .13), (1.3, .13)): rod((x + sx, y - 2.62, z1 + .26), (x + sx, y - 2.62, z1 + .304), r, dk, g); ring(x + sx, y - 2.62, z1 + .3, r + .03, m, g)

def ring(x, y, z, r, m, group):
    bpy.ops.mesh.primitive_torus_add(location=(x, y, z), major_radius=r, minor_radius=.025, major_segments=48, minor_segments=10); o = bpy.context.object; o.data.materials.append(m); o["group"] = group
    for p in o.data.polygons: p.use_smooth = True

def paper_mat(name, color):
    """Card with fibres in it: colour that wanders a little, and a faint tooth."""
    m = mat(name, color, .75, 0, 0, ("grain", 70, .35)); n, l = m.node_tree.nodes, m.node_tree.links
    co = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, 5, 1); nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 9; nz.inputs["Detail"].default_value = 12; nz.inputs["Roughness"].default_value = .8
    mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"; c = hexc(color); mix.inputs[6].default_value = (*[v * .84 for v in c], 1); mix.inputs[7].default_value = (*[min(1, v * 1.08) for v in c], 1)
    l.new(co.outputs["Object"], mp.inputs["Vector"]); l.new(mp.outputs["Vector"], nz.inputs["Vector"]); l.new(nz.outputs["Fac"], mix.inputs["Factor"]); l.new(mix.outputs[2], n["Principled BSDF"].inputs["Base Color"]); return m

def reels():
    z = 1.05; wound = mat("wound", "#4a2c1c", .32, .35, .2, aniso=.0)
    n, l = wound.node_tree.nodes, wound.node_tree.links  # rings, and the bow-tie shine of wound tape
    co = n.new("ShaderNodeTexCoord"); wv = n.new("ShaderNodeTexWave"); wv.wave_type = "RINGS"; wv.rings_direction = "Z"; wv.inputs["Scale"].default_value = 9; wv.inputs["Distortion"].default_value = .6; wv.inputs["Detail"].default_value = 3
    bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = .5; bp.inputs["Distance"].default_value = .02; l.new(co.outputs["Object"], wv.inputs["Vector"]); l.new(wv.outputs["Fac"], bp.inputs["Height"]); l.new(bp.outputs["Normal"], n["Principled BSDF"].inputs["Normal"])
    tan = n.new("ShaderNodeTangent"); tan.direction_type = "RADIAL"; tan.axis = "Z"; b = n["Principled BSDF"]; b.inputs["Anisotropic"].default_value = .85; l.new(tan.outputs["Tangent"], b.inputs["Tangent"])
    rod((-HUBS, HUB_Y, z - .2), (-HUBS, HUB_Y, z), 2.5, wound, "pack", bev=.02, n=128)
    w = mat("hub", "#f3efe4", .4, 0, .2); dk = mat("hubhole", "#0a0b0e", .7); x = HUBS
    plate(x, HUB_Y, 2.1, 2.1, z - .1, z + .12, 1.05, w, .05, holes=[(x, HUB_Y, 1.06, 1.06, .53)], group="hub"); rod((x, HUB_Y, z - .12), (x, HUB_Y, z - .08), .6, dk, "hub"); rod((x, HUB_Y, z - .1), (x, HUB_Y, 1.5), .26, bpy.data.materials["keymat"], "hub", bev=.06)
    for k in range(6):
        a = radians(60 * k); box(x + .42 * cos(a), HUB_Y + .42 * sin(a), .3, .16, z - .08, z + .1, .03, w, .025, "hub").rotation_euler[2] = a

def plug(color, x=0, y=0):
    """Lies flat, tip down the page. Its origin is the end of the collar, where it meets the jack."""
    m = mat("plug", PLUGS[color], .42, 0, .3, ("grain", 200, .06)); g = "plug"; z = .42; chrome = mat("chrome2", "#eceef0", .1, 1); gold = mat("gold2", "#dfae48", .18, 1); blk = mat("blk", "#101114", .4)
    rod((x, y - 1.35, z), (x, y, z), .135, gold, g, bev=.03); rod((x, y - 1.55, z), (x, y - 1.33, z), .06, gold, g, r2=.135); rod((x, y - .52, z), (x, y - .45, z), .138, blk, g); rod((x, y - .95, z), (x, y - .88, z), .138, blk, g)
    rod((x, y - .04, z), (x, y + .26, z), .3, chrome, g, bev=.04); rod((x, y + .24, z), (x, y + 1.55, z), .36, m, g, r2=.33, bev=.06)
    for i in range(5): rod((x, y + .5 + i * .16, z), (x, y + .56 + i * .16, z), .385, m, g, bev=.02)
    for i in range(6): rod((x, y + 1.56 + i * .15, z), (x, y + 1.66 + i * .15, z), .235 - i * .014, m, g, bev=.025)
    rod((x, y + 1.5, z), (x, y + 2.5, z), .15, m, g, r2=.115)

def headphones(cable=-1):
    """Steel band and orange foam, folded flat. About 11 cm across."""
    g = "phones"; steel = mat("band", "#d4d7da", .24, 1, 0, ("brushed", 40, .06)); blk = mat("holder", "#17181c", .42, 0, .3); chrome = mat("chrome3", "#eceef0", .1, 1)
    foam = mat("foam", "#f2611c", .95, sheen=.15); n, l = foam.node_tree.nodes, foam.node_tree.links; co = n.new("ShaderNodeTexCoord"); v = n.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = 26; nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 60
    bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 1; bp.inputs["Distance"].default_value = .035; bp2 = n.new("ShaderNodeBump"); bp2.inputs["Strength"].default_value = .8; bp2.inputs["Distance"].default_value = .02
    l.new(co.outputs["Object"], v.inputs["Vector"]); l.new(co.outputs["Object"], nz.inputs["Vector"]); l.new(v.outputs["Distance"], bp.inputs["Height"]); l.new(nz.outputs["Fac"], bp2.inputs["Height"]); l.new(bp.outputs["Normal"], bp2.inputs["Normal"]); l.new(bp2.outputs["Normal"], n["Principled BSDF"].inputs["Normal"])
    rmp = n.new("ShaderNodeMapRange"); mix = n.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.inputs[6].default_value = (*hexc("#ea6408"), 1); mix.inputs[7].default_value = (*hexc("#ff9430"), 1); rmp.inputs["From Max"].default_value = .55; l.new(v.outputs["Distance"], rmp.inputs["Value"]); l.new(rmp.outputs["Result"], mix.inputs["Factor"]); l.new(mix.outputs[2], n["Principled BSDF"].inputs["Base Color"])
    R = 4.75; ys = 1.12
    c = bpy.data.curves.new("band", "CURVE"); c.dimensions = "3D"; c.extrude = .29; c.bevel_depth = .06; c.bevel_resolution = 4; sp = c.splines.new("POLY"); N = 96; sp.points.add(N)
    for i, p in enumerate(sp.points): a = radians(-12 + 204 * i / N); p.co = (R * cos(a), R * ys * sin(a), .75, 1); p.tilt = radians(62)
    sp.use_smooth = True; o = bpy.data.objects.new("band", c); bpy.context.scene.collection.objects.link(o); c.materials.append(steel); o["group"] = g; c.twist_mode = "Z_UP"
    for sx in (-1, 1):
        x, y = sx * 4.5, -1.75; rod((sx * 4.66, -.1, .8), (sx * 4.62, -1.9, .8), .2, blk, g, bev=.08); box(sx * 4.66, -.05, .62, .95, .4, 1.2, .16, blk, .1, g)
        rod((x, y - .5, .25), (x, y - .5, .8), 1.62, blk, g, bev=.14, n=96); rod((x, y - .5, .75), (x, y - .5, .95), 1.45, chrome, g, bev=.05, n=96)
        o = pad(x, y - .5, .72, foam, g)
        t = bpy.data.textures.new("lump", "CLOUDS"); t.noise_scale = .35; d = o.modifiers.new("lump", "DISPLACE"); d.texture = t; d.strength = .012
    rod((cable * 4.5, -3.75, .5), (cable * 4.5, -4.35, .5), .19, blk, g, r2=.12, bev=.03)

def pad(x, y, z, m, group):
    """A foam cushion: a fat ring that sinks a little in the middle."""
    prof = [(0, .52), (.35, .54), (.72, .70), (1.02, .92), (1.32, .92), (1.58, .72), (1.75, .38), (1.75, .1), (1.62, -.08), (0, -.08)]
    from mathutils.geometry import interpolate_bezier
    import bmesh
    pts = []; P = [prof[0]] + prof + [prof[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1:i + 3]
        for k in range(8):
            t = k / 8; pts.append(tuple(.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in (0, 1)))
    N = 192; v = [(max(r, .002) * cos(2 * pi * i / N), max(r, .002) * sin(2 * pi * i / N), h) for r, h in pts for i in range(N)]
    f = [(k * N + i, k * N + (i + 1) % N, (k + 1) * N + (i + 1) % N, (k + 1) * N + i) for k in range(len(pts) - 1) for i in range(N)]
    me = bpy.data.meshes.new("pad"); me.from_pydata(v, [], f); me.update(); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new("pad", me), m, group); o.location = (x, y, z)
    for p in me.polygons: p.use_smooth = True
    return o

def case(x=0, y=0):
    """A closed cassette case seen from its spine: clear plastic around a paper card."""
    g = "case"; w, h = 10.9, 1.42; clear = mat("clear", "#ffffff", .06, 0, 0, trans=1, ior=1.42)
    plate(x, y, w, h, .1, .95, .09, clear, .05, group=g); plate(x - w / 2 + .2, y, .12, h - .2, .9, .99, .04, clear, .02, group=g); plate(x + w / 2 - .2, y, .12, h - .2, .9, .99, .04, clear, .02, group=g)
    plate(x, y, w - .22, h - .2, .3, .6, .05, mat("card", "#f7f1e1", .75, 0, 0, ("grain", 300, .08)), .01, group="card")

def light(desk=True):
    s = bpy.context.scene
    area((-10, 13, 17), 12, 1900, (1, .97, .92)); area((14, 6, 11), 4, 520, (.86, .93, 1), size_y=14); area((1, -20, 7), 18, 900, (.80, .89, 1), size_y=4); area((0, 2, 26), 20, 700, (1, .98, .95), size_y=3)
    w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; n = w.node_tree.nodes; bg = n["Background"]; bg.inputs[0].default_value = (1, .95, .89, 1); bg.inputs[1].default_value = .45
    if desk:
        bpy.ops.mesh.primitive_plane_add(size=300); d = bpy.context.object; d.data.materials.append(mat("desk", "#f3b23a", .85)); d.is_shadow_catcher = True; d.visible_glossy = d.visible_diffuse = False; d["group"] = "desk"

def show(*groups):
    """Only these groups reach the camera. The rest still blocks and reflects light."""
    for o in bpy.context.scene.objects:
        if o.type in ("MESH", "CURVE", "FONT") and "group" in o: o.visible_camera = o["group"] in groups

def hide(*groups):
    for o in bpy.context.scene.objects:
        if "group" in o and o["group"] in groups: o.hide_render = True

def shoot(path, samples=None):
    s = bpy.context.scene
    if samples: s.cycles.samples = samples
    s.render.filepath = path; bpy.ops.render.render(write_still=True)

def reflection():
    """A window and its glazing bar, seen only as a reflection in the lid."""
    e = mat("window light", "#000000", 1, emit=((1, 1, 1), 6)); z = 20; up = 2 * z * math.tan(TILT)
    for x0, x1, k in ((-9, -4.3, 1), (-3.7, -2.4, 1), (3.6, 5.2, .5)):
        o = link(prism([(x0 - 2.4, -14), (x1 - 2.4, -14), (x1 + 6.4, 8), (x0 + 6.4, 8)], 0, .01), e); o.location = (0, BAY[1] + up, z); o.visible_camera = o.visible_diffuse = o.visible_shadow = o.visible_transmission = False
