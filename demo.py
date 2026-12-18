from api.detect import *
from api.geometry import *
import json

o = Options(minimum=62)
im = decode(open("public/Corner.jpg", "rb").read())
g, s, w = preprocess(im, o)
r = evaluate(Edit(lines=detect(g, s, o, w)), im.size)
print(r["model"], r["vps"], r["metrics"], r["horizon"])
json.dump(r, open("public/demo.json", "w"))
