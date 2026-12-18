import numpy as np, json, itertools, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter


def scene(i, variant, root):
    rng = np.random.default_rng(i * 10 + variant)
    theta = [0, 0.55, 0.85][i % 3]

    def rot(t):
        c, s = np.cos(t), np.sin(t)
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])

    K = np.array([[800, 0, 600], [0, 800, 400], [0, 0, 1]])
    M = K @ rot(theta)
    o = Path(root) / ("test" if i % 4 == 0 else "train")
    o.mkdir(exist_ok=True, parents=True)
    im = Image.new("RGB", (1200, 800), "white")
    draw = ImageDraw.Draw(im)
    data = dict(
        camera=M.tolist(),
        translation=[0, 0, 10],
        horizon=[0, 1, -400],
        objects=[],
        seed=i * 10 + variant,
    )

    def box(name, c, size, t=0):
        R = rot(t)
        V = M @ R
        obj = dict(
            name=name, id=len(data["objects"]), vps=V.T.tolist(), edges=[], junctions={}
        )
        data["objects"].append(obj)
        for k in itertools.product([-1, 1], repeat=3):
            q = M @ (c + R @ (np.array(k) * size / 2)) + K @ [0, 0, 10]
            obj["junctions"][str(k)] = (q[:2] / q[2]).tolist()
        for k in itertools.product([-1, 1], repeat=3):
            for j in range(3):
                if k[j] > 0:
                    continue
                l = list(k)
                l[j] = 1
                a, b = np.array([obj["junctions"][str(x)] for x in [k, tuple(l)]])
                error = rng.normal(0, 6) if variant == 1 and rng.random() < 0.35 else 0
                missing = bool(
                    variant == 2
                    and rng.random() < 0.85
                    or variant == 1
                    and rng.random() < 0.1
                )
                end = a + rot(error * np.pi / 180)[::2, ::2] @ (b - a)
                obj["edges"].append(
                    dict(
                        points=[a.tolist(), b.tolist()],
                        family=j,
                        error=-error,
                        missing=missing,
                    )
                )
                if not missing:
                    draw.line(
                        [tuple(a), tuple(end)],
                        "black",
                        int(rng.integers(2, 6)) if variant else 3,
                    )
                    if variant == 1:
                        draw.line(
                            tuple(np.r_[a, end] + rng.normal(size=4) * 2), "gray", 1
                        )

    if variant == 3:
        draw.ellipse((250, 90, 950, 710), outline="black", width=4)
    elif i % 5 == 0:
        box("cube", [0, 0, 0], [4] * 3)
    elif i % 5 == 1:
        box("building", [0, 0, 0], [4, 6, 3])
        box("annex", [-3, 1, 0], [2, 3, 2], 0.4)
    elif i % 5 == 2:
        box("table", [0, 0, 0], [6, 0.4, 3])
        for x, z in itertools.product([-2, 2], [-1, 1]):
            box("leg", [x, 1, z], [0.3, 2, 0.3])
    else:
        box(
            "room" if i % 5 == 3 else "corridor",
            [0, 0, 0],
            [6, 5, 5 if i % 5 == 3 else 9],
        )
    if variant == 1:
        im = Image.fromarray(
            np.clip(
                np.array(im.filter(ImageFilter.GaussianBlur(1)))
                + rng.normal(0, 5, (800, 1200, 1)),
                0,
                255,
            ).astype("uint8")
        )
    path = o / f"{i}-{variant}"
    im.save(path.with_suffix(".png"))
    path.with_suffix(".json").write_text(json.dumps(data))


if __name__ == "__main__":
    for i in range(int(sys.argv[1])):
        for v in range(4):
            scene(i, v, sys.argv[2])
