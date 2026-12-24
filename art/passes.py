"""Renders every part on its own. python passes.py [names...]"""
import sys, json; sys.path.insert(0, "."); import kit; from model import *
OUT = os.path.join(HERE, "out"); os.makedirs(OUT, exist_ok=True); PPC = 96; FRAME = (0.6, -.35, 15.6, 18.6); want = sys.argv[1:]
def job(name, frame, make, samples=160):
    if want and name.split("-")[0] not in want and name not in want: return
    reset(); make(); cx, cy, w, h = frame; camera(cx, cy, w, h, PPC); shoot(f"{OUT}/{name}.png", samples)
def deck(cam, away=(), **kw):
    def make(): build(**kw); light("desk" in cam); hide(*away); show(*cam)
    return make
parts = ("body", "key-play", "key-stop", "orange", "desk"); loose = ("tape", "window", "pack", "hub", "glass", "thumb")
job("body", FRAME, deck(parts, loose))
job("down", FRAME, deck(parts, loose, pressed=("play", "stop"), orange_down=True, lit=True))
job("thumb", FRAME, deck(("thumb",), loose[:-1]))
for c in SHELLS: job("tape-" + c, FRAME, deck(("tape", "window"), ("pack", "hub", "glass"), shell=c))
def lid(): build(); light(False); hide("tape", "window", "pack", "hub", "thumb", "glass"); show("lid")
def glass(): build(); reflection(); hide("body", "key-play", "key-stop", "orange", "lid", "tape", "window", "pack", "hub", "thumb")
job("lid", FRAME, lid); job("glass", FRAME, glass)
job("jacks", FRAME, more_jacks)
for i, c in enumerate(PLUGS): job("plug-" + c, (0, .6, 1.6, 4.6), lambda: (plug(c), light(False)))
job("phones", (0.5, -.7, 14.4, 13), lambda: (headphones(), light()))
job("phonesright", (0.5, -.7, 14.4, 13), lambda: (headphones(1), light()))
job("case", (0, 0, 11.4, 2.2), lambda: (case(), light(False), hide("card")))
tilt = kit.TILT; kit.TILT = 0
def flat(which):
    def make():
        build(); hide(*[g for g in ("body", "key-play", "key-stop", "orange", "desk", "thumb", "lid", "glass", "tape", "window", "pack", "hub") if g != which])
        s = bpy.context.scene; area((0, 0, 30), 34, 5200); w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (1, .97, .92, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .35
        if which == "pack": area((-9, 9, 9), 5, 900)
    return make
job("pack", (-HUBS, HUB_Y, 5.2, 5.2), flat("pack")); job("hub", (HUBS, HUB_Y, 2.4, 2.4), flat("hub"))
