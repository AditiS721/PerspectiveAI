import numpy as np, pytest, time, threading
from fastapi.testclient import TestClient
from api import main
from api.math3 import homogeneous, correct, residual
from api.geometry import Edit, evaluate, model, horizon
from api.detect import merge, decode, preprocess, Options, detect
from PIL import Image, ImageDraw
from generate import scene
from pathlib import Path


@pytest.fixture
def c(tmp_path, monkeypatch):
    import shutil

    shutil.copyfile(main.dbfile, tmp_path / "test.db")
    monkeypatch.setattr(main, "dbfile", str(tmp_path / "test.db"))
    return TestClient(main.app, headers={"X-Studio": "1"})


def test_math():
    a, b, c, d = homogeneous([[0, 0], [1, 0], [0, 1], [1, 1]])
    L = np.cross(a, b)
    assert np.cross(L, np.cross(c, d))[2] == 0
    assert not np.cross(L, L).any()
    assert np.cross(L, np.cross(a, c))[2] != 0
    assert residual(np.array([1, 0]), np.array([0, 0]), np.array([1, 1, 0])) == 45
    assert residual(np.array([1, 0]), np.zeros(2), np.array([0, 0, 1])) == 90
    for anchor in [0, 0.5, 1, 0.2]:
        p = np.array([[1.0, 1.0], [4.0, 5.0]])
        v = np.array([-500.0, -42.0, 1])
        q = np.array(correct(p, v, anchor)).reshape(2, 2)
        assert np.isclose(np.linalg.norm(q[1] - q[0]), 5)
        assert np.allclose(q[0] + anchor * (q[1] - q[0]), p[0] + anchor * (p[1] - p[0]))
        assert residual(q[1] - q[0], q.mean(0), v) < 1e-7


def test_horizon():
    v = np.array([[-500, 200, 1], [1500, 300, 1], [500, 5000, 1]])
    assert horizon(v[:1], [500, 400], 1000) == None
    assert horizon(v, np.array([500, 400]), 1000)["y"] == 250
    assert model(v) == "Three-point"


def test_merge():
    m = merge(
        [
            (np.array(x, float), s)
            for x, s in [
                ([[0, 1], [80, 1]], "a"),
                ([[10, 2], [90, 2]], "b"),
                ([[95, 1], [150, 1]], "b"),
            ]
        ],
        30,
        10,
    )
    assert len(m) == 1 and m[0][1] == {"a", "b"} and m[0][0][1, 0] == 150


def test_decode():
    with pytest.raises(ValueError):
        decode(b"plain text")
    im = Image.new("RGBA", (501, 310))
    assert decode(main.png(im)).getpixel((0, 0)) == (255, 255, 255)
    g, s, _ = preprocess(im, Options(resolution=320))
    assert np.allclose(s * g.shape[::-1], im.size)


@pytest.mark.parametrize(
    "i,variant,kind",
    [(0, 0, "One-point"), (4, 0, "Two-point"), (4, 2, "Unknown"), (1, 3, "Unknown")],
)
def test_synthetic(tmp_path, i, variant, kind):
    scene(i, variant, tmp_path)
    im = decode(next(tmp_path.rglob("*.png")).read_bytes())
    o = Options()
    g, s, w = preprocess(im, o)
    r = evaluate(Edit(lines=detect(g, s, o, w)), im.size)
    assert r["model"] == kind
    if kind == "Unknown":
        assert r["metrics"]["score"] == None
    if i == 0:
        assert min(np.linalg.norm(np.array(v)[:2] - [600, 400]) for v in r["vps"]) < 15


def test_score():
    assert evaluate(Edit(lines=[]), [800, 600])["metrics"]["score"] == None
    edges = [dict(id=str(i), p=[0, i * 50, 100, i * 50]) for i in range(5)]
    e = Edit(
        lines=edges
        + [dict(id="bad", p=[0, 0, 0, 0]), dict(id="extra", p=[0, 0, 100, 15])],
        vps=[[1, 0, 0]],
        graph=True,
    )
    r = evaluate(e, [800, 600])
    assert r["metrics"]["eligible"] == 6 and r["metrics"]["score"] < 100
    assert r["lines"][-1]["status"] == "major" and r["lines"][-1]["graphResidual"] < 8


def new(c):
    return (
        "/api/projects/"
        + c.post("/api/projects", content=Path("public/Cube.png").read_bytes()).json()[
            "id"
        ]
    )


def wait(c, u):
    for _ in range(150):
        if not c.get(u).json()["latest"]:
            return c.get(u + "/result").json()
        time.sleep(0.03)
    pytest.fail("timeout")


def test_api(c):
    assert c.post("/api/projects", content=b"bad").status_code == 422
    u = new(c)
    assert TestClient(main.app).get(u).status_code == 404
    assert c.post(u + "/analyze", json={"hybrid": True}).status_code == 202
    r = wait(c, u)
    assert r["backend"] == "LSD + Hough" and len(r["notes"]) >= 2
    edit = r["edit"].copy()
    edit["vps"] = [[1, 0, 0]]
    url = u + "/evaluate?rev=" + r["revision"]
    changed = c.post(url, json=edit).json()
    assert changed["reference"] == "Manual"
    assert c.post(url, json=edit).status_code == 409
    assert c.get(u + "/export").json()["revision"] == changed["revision"]
    assert c.get(u + "/result?rev=" + r["revision"]).json() == r
    c.post(u + "/analyze", json={})
    assert wait(c, u)["analysis"] != r["analysis"]
    flat = c.post(u + "/rectify", json=[0, 0, 1199, 0, 1199, 799, 0, 799]).json()
    assert np.allclose(flat["matrix"], np.eye(3))
    assert c.delete(u).is_success and c.get(u).status_code == 404


def test_cancel(c, monkeypatch):
    u = new(c)
    event = threading.Event()
    old = main.detect
    monkeypatch.setattr(main, "detect", lambda *args: event.wait(2) and old(*args))
    j = c.post(u + "/analyze", json={}).json()["job"]
    assert c.delete(u + "/jobs/" + j).json()["cancelled"]
    event.set()
    assert c.get(u).json()["status"] == "Cancelled"


@pytest.mark.parametrize("kind", ["grid", "hatch", "blank", "face"])
def test_abstain(kind):
    im = Image.new("RGB", (800, 800), "white")
    d = ImageDraw.Draw(im)
    if kind == "grid":
        for i in range(10, 790, 40):
            d.line((i, 0, i, 800), "black", 2)
            d.line((0, i, 800, i), "black", 2)
    if kind == "hatch":
        for i in range(10, 600, 12):
            d.line((i, 100, i + 100, 250), "black", 2)
    if kind == "face":
        for rect in [
            (100, 50, 700, 780),
            (200, 280, 300, 350),
            (500, 280, 600, 350),
            (300, 510, 500, 600),
        ]:
            d.ellipse(rect, outline="black", width=3)
    o = Options()
    g, s, w = preprocess(im, o)
    r = evaluate(Edit(lines=detect(g, s, o, w)), im.size)
    assert r["metrics"]["score"] == None


def test_timeout(c, monkeypatch):
    monkeypatch.setenv("TIMEOUT", "0")
    u = new(c)
    c.post(u + "/analyze", json={})
    for _ in range(60):
        p = c.get(u).json()
        if not p["latest"]:
            break
        time.sleep(0.02)
    assert p["status"] == "Timed out" and not p["current"]


def test_stale(c, monkeypatch):
    u = new(c)
    event = threading.Event()
    started = threading.Event()
    old = main.detect

    def block(g, s, opt, w):
        if opt.minimum == 42:
            started.set()
            event.wait(4)
        return old(g, s, opt, w)

    monkeypatch.setattr(main, "detect", block)
    c.post(u + "/analyze", json={})
    assert started.wait(3)
    second = c.post(u + "/analyze", json={"minimum": 43}).json()["job"]
    event.set()
    assert wait(c, u)["analysis"] == second
    assert len(c.get(u).json()["history"]) == 1


def test_bad_inputs(c):
    u = new(c)
    assert c.post(u + "/rectify", json=[0] * 8).status_code == 422
    assert c.post(u + "/analyze", json={"resolution": 50000}).status_code == 422
    assert (
        c.post(
            u + "/evaluate?rev=a", json={"lines": [], "vps": [[1e21, 0, 1]]}
        ).status_code
        == 422
    )
