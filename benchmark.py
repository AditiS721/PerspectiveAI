"""End-to-end CPU measurement without queue, UI, or storage."""

from pathlib import Path
from time import perf_counter
from statistics import median
from api.detect import Options, preprocess, detect, decode
from api.geometry import Edit, evaluate

for path in sorted(Path("public").glob("*")):
    if path.suffix not in (".jpg", ".png"):
        continue
    raw = path.read_bytes()
    opt = Options(minimum=62 if path.name == "Corner.jpg" else 42)
    t = []
    for _ in range(6):
        start = perf_counter()
        im = decode(raw)
        g, s, warn = preprocess(im, opt)
        edges = detect(g, s, opt, warn)
        result = evaluate(Edit(lines=edges), im.size)
        t.append(perf_counter() - start)
    print(path, im.size, len(edges), result["model"], round(median(t[1:]) * 1000), "ms")
