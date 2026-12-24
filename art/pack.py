"""Turns the renders in out/ into the small images the page uses. Needs cwebp."""
import subprocess, os
import numpy as np
from PIL import Image, ImageFilter
W = "../app/web"
L = lambda n: Image.open(f"out/{n}.png").convert("RGBA")
def save(name, im, q=78, aq=80):
    im.save("out/_.png"); subprocess.run(["cwebp", "-quiet", "-m", "6", "-q", str(q), "-alpha_q", str(aq), "-sharp_yuv", "out/_.png", "-o", f"{W}/{name}.webp"], check=True)
    print(f"{name:12} {im.size} {os.path.getsize(f'{W}/{name}.webp') / 1024:.1f} KB")
def settle(im, rim=70, part=50):
    """The desk's own faint shade is not part of the shadow: take it off, and let the rest fade before the edge."""
    a = np.array(im).astype(float); A = a[..., 3]; h, w = A.shape
    flat = (a[..., :3].max(-1) < 60) & (A < 250) | (A < 250); base = np.percentile(np.concatenate([A[0], A[-1], A[:, 0], A[:, -1]]), part); print("desk shade", base)
    y, x = np.mgrid[:h, :w]; d = np.minimum.reduce([x, y, w - 1 - x, h - 1 - y]) / rim; s = np.clip(d, 0, 1); s = s * s * (3 - 2 * s)
    a[..., 3] = np.where(flat, np.clip((A - base) / (255 - base), 0, 1) * 255 * s, A); return Image.fromarray(a.astype("uint8"))
save("body", settle(L("body")))
# only what moves or lights up, in the same frame
down = L("down"); mask = Image.new("L", down.size, 0)
PRESSED = {"play": (172, 1008, 428, 1212), "stop": (428, 1008, 690, 1212), "orange": (956, 1236, 1222, 1404), "lamps": (784, 206, 994, 252)}
for box in PRESSED.values(): mask.paste(255, box)
empty = Image.new("RGBA", down.size, (0, 0, 0, 0)); empty.paste(down, (0, 0), mask); save("down", empty.crop((172, 206, 1222, 1404)))
for c in ("coal", "cream", "brown", "slate"): save("tape-" + c, L("tape-" + c).crop((204, 394, 1180, 1012)))
save("lid", L("lid").crop((140, 322, 1242, 1022)))
# the glass is only its reflections: light added to whatever lies behind it
g = np.array(L("glass").crop((140, 322, 1242, 1022))).astype(float)
out = np.full_like(g, 255); out[..., 3] = np.clip(g[..., :3].mean(-1) * g[..., 3] / 255 * 1.05, 0, 150)
print("glass", out[..., 3].max(), out[..., 3].mean()); save("glass", Image.fromarray(out.astype("uint8")).filter(ImageFilter.GaussianBlur(2)).resize((551, 350), Image.LANCZOS), 1, 30)
save("thumb", L("thumb").crop((932, 1074, 1032, 1196)))
save("reel", L("pack").resize((400, 400), Image.LANCZOS), 70); save("hub", L("hub").resize((180, 180), Image.LANCZOS), 80)
p = [L("plug-" + c) for c in ("you", "ink", "wine", "ivory", "teal", "brown")]; w, h = p[0].size; s = Image.new("RGBA", (w * 6, h))
for i, im in enumerate(p): s.paste(im, (i * w, 0))
save("plugs", s, 82); print("plug", w, h, p[0].getbbox())
# one jack from each side, its mouth in the middle of a 110 pixel square: top, left, right, bottom
j = L("jacks"); s = Image.new("RGBA", (440, 110))
for i, (x, y) in enumerate(((574, 102), (75, 770), (1307, 770), (740, 1530))):
    cell = j.crop((x - 55, y - 55, x + 55, y + 55))
    if i == 3:  # it sits on a wall that faces us, and darkens it all around
        dark = Image.new("L", cell.size); dark.paste(cell.getchannel("A").crop((0, 0, 110, 43)), (2, 5)); dark = dark.filter(ImageFilter.GaussianBlur(4)).point(lambda v: v * .62)
        dark.paste(0, (0, 45, 110, 110)); under = Image.new("RGBA", cell.size, "#0c1838"); under.putalpha(dark); under.alpha_composite(cell); cell = under
    s.paste(cell, (i * 110, 0))
save("jacks", s, 80)
for n in ("phones", "phonesright"):
    ph = settle(L(n), rim=170, part=80); save({"phones": "phones", "phonesright": "phones-right"}[n], ph.resize((ph.width // 2, ph.height // 2), Image.LANCZOS), 62)
c = L("case"); print("case", c.size, c.getbbox()); c = c.resize((820, 158), Image.LANCZOS); save("case", c, 45, 60)

# fibres and worn ink: light specks on a tile that repeats without a seam
rng = np.random.default_rng(7); T = 128; f = np.fft.fftfreq(T); fx, fy = np.meshgrid(f, f)
def cloud(size, stretch=1):
    n = np.fft.ifft2(np.fft.fft2(rng.normal(size=(T, T))) * np.exp(-((fx * stretch) ** 2 + fy ** 2) * size ** 2 * 20)).real; return n / n.std()
g = np.full((T, T, 4), 255.); g[..., 3] = np.clip(24 + 13 * (cloud(.28) + cloud(.42, 1.8) * .55), 0, 255); save("grain", Image.fromarray(g.astype("uint8")), 1, 45)

b = settle(L("body")).resize((40, 48), Image.LANCZOS); b.save("out/_.png"); subprocess.run(["cwebp", "-quiet", "-q", "30", "-alpha_q", "20", "out/_.png", "-o", "out/blur.webp"], check=True); print("blur", os.path.getsize("out/blur.webp"))
