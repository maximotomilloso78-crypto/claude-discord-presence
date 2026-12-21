"""Draws an original 1024x1024 icon: orange rounded square, terminal prompt and a sparkle."""
import sys
from PIL import Image, ImageDraw

out = sys.argv[1]
S = 2048  # draw at 2x, then downscale for smooth edges
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

# vertical gradient background
grad = Image.new("RGBA", (S, S))
gd = ImageDraw.Draw(grad)
top, bot = (240, 128, 74), (196, 78, 40)
for y in range(S):
    t = y / (S - 1)
    gd.line([(0, y), (S, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
img.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(img)
W = (255, 255, 255, 255)
w = int(S * 0.085)  # stroke width

# ">" chevron
x0, cy, h = S * 0.22, S * 0.56, S * 0.36
d.line([(x0, cy - h / 2), (x0 + h * 0.5, cy), (x0, cy + h / 2)], fill=W, width=w, joint="curve")
for p in [(x0, cy - h / 2), (x0 + h * 0.5, cy), (x0, cy + h / 2)]:
    d.ellipse([p[0] - w / 2, p[1] - w / 2, p[0] + w / 2, p[1] + w / 2], fill=W)

# "_" cursor
d.rounded_rectangle([S * 0.47, cy + h / 2 - w, S * 0.78, cy + h / 2], radius=w // 2, fill=W)

# 4-point sparkle, top right
cx, cyy, r, k = S * 0.72, S * 0.27, S * 0.13, S * 0.028
d.polygon([(cx, cyy - r), (cx + k, cyy - k), (cx + r, cyy), (cx + k, cyy + k),
           (cx, cyy + r), (cx - k, cyy + k), (cx - r, cyy), (cx - k, cyy - k)], fill=W)

img.resize((1024, 1024), Image.LANCZOS).save(out)
print("saved", out)
