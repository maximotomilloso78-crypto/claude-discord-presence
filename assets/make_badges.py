"""Draws the small status badges (assets/badges/st_<kind>.png, 512x512) with Pillow.

    python assets/make_badges.py
"""
import math
from pathlib import Path
from PIL import Image, ImageDraw

S = 1024  # draw at 2x, downscale to 512
OUT = Path(__file__).parent / "badges"
W = (255, 255, 255, 255)

COLORS = {
    "think": (139, 92, 246),
    "edit": (59, 130, 246),
    "read": (20, 184, 166),
    "run": (34, 197, 94),
    "search": (245, 158, 11),
    "web": (6, 182, 212),
    "agent": (236, 72, 153),
    "tool": (100, 116, 139),
    "idle": (75, 85, 99),
    "wait": (239, 68, 68),
}


def line(d, pts, w):
    d.line(pts, fill=W, width=w, joint="curve")
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=W)


def sparkle(d, cx, cy, r, k):
    d.polygon([(cx, cy - r), (cx + k, cy - k), (cx + r, cy), (cx + k, cy + k),
               (cx, cy + r), (cx - k, cy + k), (cx - r, cy), (cx - k, cy - k)], fill=W)


def think(d):
    sparkle(d, 470, 560, 260, 60)
    sparkle(d, 730, 320, 120, 28)


def edit(d):  # pencil, rotated 45 degrees
    cx, cy, L, T = 512, 512, 520, 130
    a = math.radians(-45)
    ux, uy = math.cos(a), math.sin(a)
    px, py = -uy, ux
    def p(u, v):
        return (cx + ux * u + px * v, cy + uy * u + py * v)
    d.polygon([p(-L / 2 + 120, -T / 2), p(L / 2, -T / 2), p(L / 2, T / 2), p(-L / 2 + 120, T / 2)], fill=W)
    d.polygon([p(-L / 2 + 100, -T / 2), p(-L / 2 + 100, T / 2), p(-L / 2 - 30, 0)], fill=W)


def read(d):  # page with lines
    d.rounded_rectangle([330, 250, 694, 774], radius=40, outline=W, width=56)
    for y in (400, 512, 624):
        line(d, [(420, y), (604, y)], 44)


def run(d):  # terminal prompt
    line(d, [(310, 360), (460, 512), (310, 664)], 76)
    d.rounded_rectangle([520, 626, 730, 700], radius=37, fill=W)


def search(d):  # magnifier
    d.ellipse([280, 280, 620, 620], outline=W, width=70)
    line(d, [(600, 600), (740, 740)], 90)


def web(d):  # globe
    d.ellipse([272, 272, 752, 752], outline=W, width=50)
    d.ellipse([412, 272, 612, 752], outline=W, width=44)
    line(d, [(290, 512), (734, 512)], 44)


def agent(d):  # three linked nodes
    pts = [(512, 300), (330, 690), (694, 690)]
    for a, b in [(0, 1), (0, 2), (1, 2)]:
        d.line([pts[a], pts[b]], fill=W, width=44)
    for x, y in pts:
        d.ellipse([x - 95, y - 95, x + 95, y + 95], fill=W)


def tool(d):  # lightning bolt
    d.polygon([(560, 230), (330, 560), (490, 560), (450, 800), (700, 450), (540, 450), (600, 230)], fill=W)


def idle(d, bg):  # crescent moon
    d.ellipse([290, 270, 750, 730], fill=W)
    d.ellipse([400, 200, 820, 620], fill=bg)


def wait(d):  # exclamation mark
    d.rounded_rectangle([462, 250, 562, 610], radius=50, fill=W)
    d.ellipse([452, 670, 572, 790], fill=W)


def badge(kind, rgb):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    bg = rgb + (255,)
    d.ellipse([0, 0, S - 1, S - 1], fill=bg)
    if kind == "idle":
        idle(d, bg)
    else:
        globals()[kind](d)
    return img.resize((512, 512), Image.LANCZOS)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for kind, rgb in COLORS.items():
        badge(kind, rgb).save(OUT / f"st_{kind}.png")
    print("saved", len(COLORS), "badges to", OUT)
