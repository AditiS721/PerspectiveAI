"""Original pen and ink architectural study."""

from PIL import Image, ImageDraw
import numpy as np, random, math, json

random.seed(20)
R = random.uniform
im = Image.new("RGB", (2400, 1160), "#faf8f2")
D = ImageDraw.Draw(im)


def line(a, b, w=1, col=48, extra=2):
    a = np.array(a)
    b = np.array(b)
    v = b - a
    u = v / max(1, np.linalg.norm(v))
    c = int(col)
    D.line(
        [
            tuple((a - u * R(0, extra) + R(-0.45, 0.45)) * 2),
            tuple((b + u * R(0, extra) + R(-0.45, 0.45)) * 2),
        ],
        (c, c + 3, c + 6),
        max(1, int(2 * w)),
    )


def poly(P, c):
    D.polygon([(x * 2, y * 2) for x, y in P], (c, c, c - 3))


def face(x, y, v, h, width, floors, n, right=False):
    def p(t, z):
        return (x + (v - x) * t, 390 + (z - 390) * (1 - t))

    def ln(a, b, c, d, w=1, k=48, e=2):
        line(p(a, b), p(c, d), w, k, e)

    def rect(a, b, c, d, k=247, w=1):
        P = [p(a, b), p(c, b), p(c, d), p(a, d)]
        poly(P, k)
        for A, B in zip(P, P[1:] + P[:1]):
            line(A, B, w)

    rect(0, y, width, h, 220 if right else 246)
    if right:
        for a in np.arange(0, width, 0.004):
            ln(a, y, a, h, 0.4, R(140, 215))
    step = (h - y) / floors
    for j in range(floors):
        z = y + step * j
        for i in range(n):
            a = (i + 0.19) * width / n
            b = (i + 0.81) * width / n
            if j == floors - 1:
                a -= width / n * 0.11
                b += width / n * 0.11
            top = z + step * 0.19
            base = z + step * 0.87
            rect(a - 0.005, top - 4, b + 0.005, base + 4, 240)
            rect(a, top, b, base, 65, 1.6)
            for u in np.arange(a, b, 0.003):
                ln(u, top + 2, u, base - 2, 0.7, R(35, 152))
            ln(a, top + 13, b, top + 13, 2, 231)
            ln((a + b) / 2, top, (a + b) / 2, base, 2, 240)
            ln(a, top, a, base, 2)
            rect(a - 0.008, base, b + 0.008, base + 5)
            if j < floors - 1:
                ln(a - 0.009, top - 7, b + 0.009, top - 7, 1.5)
                for u in np.linspace(a - 0.006, b + 0.006, 11):
                    ln(u, base - 17, u, base, 1.3, 28)
                ln(a - 0.008, base - 17, b + 0.008, base - 17, 2)
                ln(a - 0.008, base - 13, b + 0.008, base - 13)
            else:
                for k in range(10):
                    t = a + (b - a) * k / 10
                    u = t + (b - a) / 10
                    rect(t, top - 3, u, top + 17, 64 if k % 2 else 246, 0.6)
        for delta in [0, 3, 7]:
            ln(0, z + delta, width, z + delta, 1 if delta else 2, 38, 6)
    for z in [h, h + 5, y - 7, y - 10, y - 15]:
        ln(0, z, width, z, 2, 34, 8)
    for a in [0, 0.004, width]:
        ln(a, y - 14, a, h, 1.5, 40, 10)
    for _ in range(120):
        a = R(0, width - 0.02)
        b = R(y, h)
        ln(a, b, a + 0.01, b, 0.4, 115)
    for z in [h + 10, h + 18, h + 20, h + 62]:
        ln(0, z, width * 1.55, z, 1.3, 60, 20)
    for z in [y, y + step, y + step * 2, h]:
        ln(-0.32, z, 1, z, 0.55, 146)


for side in [-1, 1]:
    for i in range(8):
        x = 600 + side * (575 - i * 44)
        face(x, R(180, 320), 600 + side * 730, 430 + i * 5, 0.48, 3, 3, side == 1)
face(575, 101, 1270, 514, 0.60, 4, 6, True)
face(575, 101, -140, 514, 0.48, 4, 4)
for v, t in [(-140, 0.48), (1270, 0.6)]:
    for y in [67, 72, 77, 82, 84]:
        line((575, y), (575 + (v - 575) * t, 390 + (y - 390) * (1 - t)), 1.6, 38, 10)
for x, y in [(487, 103), (717, 136), (790, 171)]:
    poly([(x, y), (x, y - 58), (x + 22, y - 58), (x + 22, y)], 235)
    for a in [x, x + 4, x + 21]:
        line((a, y), (a, y - 58), 1.4)
    for b in [y - 58, y - 53]:
        line((x - 3, b), (x + 25, b), 2)
for x in [575, 232, 993]:
    line((x, 15), (x, 573), 0.55, 128)


def tree(x, y, h):
    for j in range(22):
        end = (x + R(-0.32, 0.32) * h, y - R(0.48, 1) * h)
        line((x + R(-4, 4), y), (x, y - h * 0.35), 1)
        line((x, y - h * 0.35), end, 1)
        for k in range(90):
            a, b = np.random.default_rng(j * 100 + k).normal(end, h * 0.077)
            line((a, b), (a + R(-8, 8), b + R(-6, 6)), R(0.5, 1.6), R(28, 164))


for x, y, h in [(56, 462, 200), (164, 453, 128), (1080, 458, 165), (1170, 483, 254)]:
    tree(x, y, h)
for _ in range(350):
    x = R(0, 1200)
    y = R(495, 580)
    line((x, y), (x + R(3, 65), y + R(-1, 1)), 0.5, R(90, 223))
for x in [268, 390, 849, 1018]:
    y = 465 + R(-9, 9)
    D.ellipse((x * 2, y * 2 - 116, x * 2 + 13, y * 2 - 101), fill="#292c32")
    for _ in range(6):
        line((x + R(-4, 8), y - 27), (x + R(-3, 7), y - 51), 2)
    for a in [-4, 11]:
        line((x + 4, y - 29), (x + a, y), 3)
ar = np.array(im, dtype=float) + np.random.default_rng(2).normal(0, 4, (1160, 2400, 1))
Image.fromarray(ar.clip(0, 255).astype("uint8")).save("public/Corner.jpg", quality=91)
im.resize((720, 348)).save("../preview.png")
