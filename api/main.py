from fastapi import FastAPI

app = FastAPI()


@app.get("/api/health")
def health():
    return {"status": "ok", "release": os.path.isfile("PerspectiveAI.zip")}


import sqlite3, json, time, os, hashlib, secrets, threading, collections, io
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
from fastapi import Request, HTTPException, Depends
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from .detect import Options, decode, preprocess, detect
from .geometry import Edit, evaluate
from . import schema
from PIL import Image
from pydantic import BaseModel, Field

limit = int(os.getenv("MB", "20"))
dbfile = os.getenv("DATABASE", "studio.sqlite")
pool = ThreadPoolExecutor(2)
gate = threading.BoundedSemaphore(10)

requests = collections.defaultdict(collections.deque)


def uid():
    return secrets.token_hex(16)


@contextmanager
def db():
    d = sqlite3.connect(dbfile, timeout=15)
    d.row_factory = sqlite3.Row
    try:
        with d:
            yield d
    finally:
        d.close()


with db() as d:
    d.executescript(
        """CREATE TABLE IF NOT EXISTS projects(id PRIMARY KEY,owner,name,modified,status,current,latest,raw,thumb);
 CREATE TABLE IF NOT EXISTS revisions(id PRIMARY KEY,project,body,preview);
 CREATE INDEX IF NOT EXISTS by_project ON revisions(project);"""
    )
    d.execute(
        "UPDATE projects SET status='Interrupted',latest=null WHERE status IN ('Queued','Preparing','Detecting','Estimating')"
    )


@app.exception_handler(RequestValidationError)
async def invalid(r, e):
    return JSONResponse({"detail": "Check parameter ranges and coordinates."}, 422)


@app.exception_handler(ValueError)
async def bad(r, e):
    return JSONResponse({"detail": str(e)[:140]}, 422)


@app.middleware("http")
async def access(r: Request, call_next):
    key = r.cookies.get("studio") or uid() + uid()
    r.state.owner = hashlib.sha256(key.encode()).hexdigest()
    if r.method not in ("GET", "HEAD"):
        if int(r.headers.get("content-length", "0")) > max(limit, 2) * 1048576:
            return JSONResponse({"detail": "Request too large"}, 413)
        if r.headers.get("x-studio") != "1":
            return JSONResponse({"detail": "Missing studio header"}, 403)
        q = requests[r.client.host]
        now = time.time()
        while q and q[0] < now - 60:
            q.popleft()
        if len(q) >= 120:
            return JSONResponse({"detail": "Too many changes. Retry shortly."}, 429)
        q.append(now)
    try:
        res = await call_next(r)
    except Exception:
        return JSONResponse({"detail": "Processing failed. Try a smaller image."}, 500)
    if "studio" not in r.cookies:
        res.set_cookie(
            "studio",
            key,
            httponly=True,
            samesite="strict",
            secure=os.getenv("SECURE") == "1",
            max_age=31536000,
        )
    res.headers["Cache-Control"] = "private, no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    return res


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=100)


def project(id: str, r: Request):
    with db() as d:
        p = d.execute(
            "SELECT id,name,status,modified,current,latest FROM projects WHERE id=? and owner=?",
            (id, r.state.owner),
        ).fetchone()
        if not p:
            raise HTTPException(404, "Project unavailable")
        return dict(p)


@app.get(
    "/api/projects", response_model=schema.Dashboard, response_model_exclude_unset=True
)
def projects(r: Request):
    with db() as d:
        return dict(
            limit=limit,
            items=[
                dict(row)
                for row in d.execute(
                    "SELECT p.id,name,modified,status,current,json_extract(body,'$.model') AS model FROM projects p LEFT JOIN revisions ON current=revisions.id WHERE owner=? ORDER BY modified DESC",
                    (r.state.owner,),
                )
            ],
        )


def png(im):
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


def create(raw, name, owner):
    im = decode(raw)
    im.thumbnail((420, 260))
    id = uid()
    with db() as d:
        d.execute(
            "INSERT INTO projects VALUES(?,?,?,?,'Ready',null,null,?,?)",
            (id, owner, name, time.time(), raw, png(im)),
        )
    return dict(id=id)


@app.post(
    "/api/projects",
    status_code=201,
    response_model=schema.Created,
    response_model_exclude_unset=True,
)
async def upload(r: Request, name: str = "Untitled"):
    from starlette.concurrency import run_in_threadpool

    raw = bytearray()
    async for part in r.stream():
        if len(raw) + len(part) > limit * 1048576:
            raise HTTPException(413, "Image exceeds upload limit")
        raw.extend(part)
    return await run_in_threadpool(create, bytes(raw), name[:100], r.state.owner)


base = "/api/projects/{id}"


@app.get(base, response_model=schema.Status, response_model_exclude_unset=True)
def status(p=Depends(project)):
    with db() as d:
        p["history"] = [
            x[0]
            for x in d.execute(
                "SELECT id FROM revisions WHERE project=? ORDER BY rowid", (p["id"],)
            )
        ]
    return p


@app.patch(base)
def rename(n: Name, p=Depends(project)):
    with db() as d:
        d.execute(
            "UPDATE projects SET name=?,modified=? WHERE id=?",
            (n.name, time.time(), p["id"]),
        )
    return n


@app.post(base + "/copy")
def copy(r: Request, p=Depends(project)):
    id = uid()
    rev = uid() if p["current"] else None
    with db() as d:
        d.execute(
            'INSERT INTO projects SELECT ?,owner,name||" copy",?,?,?,null,raw,thumb FROM projects WHERE id=?',
            (id, time.time(), "Saved" if rev else "Ready", rev, p["id"]),
        )
        if rev:
            d.execute(
                "INSERT INTO revisions SELECT ?,?,body,preview FROM revisions WHERE id=?",
                (rev, id, p["current"]),
            )
    return dict(id=id)


@app.delete(base)
def delete(p=Depends(project)):
    with db() as d:
        d.execute("DELETE FROM projects WHERE id=?", (p["id"],))
        d.execute("DELETE FROM revisions WHERE project=?", (p["id"],))
    return dict(deleted=True)


def asset(id, thumb=False):
    with db() as d:
        return d.execute(
            "SELECT " + ("thumb" if thumb else "raw") + " FROM projects WHERE id=?",
            (id,),
        ).fetchone()[0]


@app.get(base + "/image")
def image(thumb: bool = False, p=Depends(project)):
    b = asset(p["id"], thumb)
    return Response(
        b,
        media_type="image/"
        + (
            "png"
            if b.startswith(b"\x89PNG")
            else "jpeg" if b.startswith(b"\xff") else "webp"
        ),
    )


def save(id, job, res, preview, parent=None):
    rev = uid()
    with db() as d:
        if not d.execute(
            "UPDATE projects SET current=?,status='Saved',modified=?,latest=null WHERE id=? AND latest IS ? AND (? IS NULL OR current=?)",
            (rev, time.time(), id, job, parent, parent),
        ).rowcount:
            raise HTTPException(409, "Revision changed. Reload project.")
        d.execute(
            "INSERT INTO revisions VALUES(?,?,?,?)",
            (rev, id, json.dumps(res, allow_nan=False), preview),
        )
    return dict(**res, revision=rev)


def run(id, job, opt, started):
    def stage(name, finish=False):
        with db() as d:
            return d.execute(
                "UPDATE projects SET status=?,latest=? WHERE id=? AND latest=?",
                (name, None if finish else job, id, job),
            ).rowcount and (
                finish or time.monotonic() - started < float(os.getenv("TIMEOUT", "60"))
            )

    try:
        if not stage("Preparing"):
            return
        im = decode(asset(id))
        with db() as d:
            cached = d.execute(
                "SELECT body,preview FROM revisions WHERE project=? AND json_extract(body,'$.automatic')=1 AND json_extract(body,'$.options')=? ORDER BY rowid LIMIT 1",
                (id, json.dumps(opt.model_dump(), separators=(",", ":"))),
            ).fetchone()
        if cached and not opt.hybrid:
            original = json.loads(cached[0])
            original["analysis"] = job
            if stage("Estimating"):
                save(id, job, original, cached[1])
            return
        g, scale, warn = preprocess(im, opt)
        if not stage("Detecting"):
            return
        lines = detect(g, scale, opt, warn)
        if not stage("Estimating"):
            return
        edit = Edit(lines=lines, mode=opt.mode)
        seeds = []
        if opt.hybrid:
            try:
                from .neural import neurvps

                seeds = neurvps(g, im.size)
            except Exception:
                warn.append(
                    "NeurVPS unavailable or incompatible. Using line hypotheses."
                )
        res = evaluate(edit, im.size, seeds)
        if not stage("Estimating"):
            return
        save(
            id,
            job,
            dict(
                **res,
                automatic=True,
                seeds=seeds,
                options=opt.model_dump(),
                edit=edit.model_dump(),
                size=im.size,
                scale=scale.tolist(),
                notes=warn,
                backend="LSD + Hough"
                + (
                    " + HAWP"
                    if opt.hybrid and not any("HAWP" in x for x in warn)
                    else ""
                )
                + (" + NeurVPS" if seeds else ""),
                analysis=job
            ),
            png(Image.fromarray(g)),
        )
    except MemoryError:
        stage("Out of memory", True)
    except Exception:
        stage("Analysis failed", True)
    finally:
        stage("Timed out", True)
        gate.release()


@app.post(
    base + "/analyze",
    status_code=202,
    response_model=schema.Job,
    response_model_exclude_unset=True,
)
def analyze(opt: Options, p=Depends(project)):
    if not gate.acquire(False):
        raise HTTPException(429, "Analysis queue full")
    job = uid()
    with db() as d:
        d.execute(
            "UPDATE projects SET latest=?,status='Queued' WHERE id=?", (job, p["id"])
        )
    pool.submit(run, p["id"], job, opt, time.monotonic())
    return dict(job=job)


@app.delete(base + "/jobs/{job}")
def cancel(job: str, p=Depends(project)):
    with db() as d:
        return dict(
            cancelled=bool(
                d.execute(
                    "UPDATE projects SET latest=null,status='Cancelled' WHERE latest=? AND id=?",
                    (job, p["id"]),
                ).rowcount
            )
        )


def snapshot(p, rev):
    with db() as d:
        row = d.execute(
            "SELECT body,preview FROM revisions WHERE project=? AND id=?",
            (p["id"], rev or p["current"]),
        ).fetchone()
        if not row:
            raise HTTPException(404, "No saved analysis")
        return json.loads(row[0]), row[1]


@app.get(
    base + "/result", response_model=schema.Analysis, response_model_exclude_unset=True
)
def result(rev: str = "", p=Depends(project)):
    return dict(**snapshot(p, rev)[0], revision=rev or p["current"])


@app.get(base + "/processed")
def processed(rev: str = "", p=Depends(project)):
    return Response(snapshot(p, rev)[1], media_type="image/png")


@app.post(
    base + "/evaluate",
    response_model=schema.Analysis,
    response_model_exclude_unset=True,
)
def change(edit: Edit, rev: str, p=Depends(project), persist: bool = True):
    body, preview = snapshot(p, rev)
    body["automatic"] = False
    body.update(evaluate(edit, body["size"], body.get("seeds")), edit=edit.model_dump())
    return save(p["id"], None, body, preview, rev) if persist else body


@app.get(base + "/export")
def export(p=Depends(project)):
    return JSONResponse(
        dict(project=p["name"], **result("", p)),
        headers={"Content-Disposition": "attachment; filename=analysis.json"},
    )


@app.post(base + "/rectify")
def paper(points: list[float], r: Request, p=Depends(project)):
    from .paper import rectify

    if len(points) != 8:
        raise ValueError("Four corners required")
    im, matrix = rectify(decode(asset(p["id"])), points)
    return dict(**create(png(im), p["name"] + " (flat)", r.state.owner), matrix=matrix)


@app.get("/api/source")
def source():
    from fastapi.responses import FileResponse

    if not os.path.isfile("PerspectiveAI.zip"):
        raise HTTPException(404, "No packaged release installed")
    return FileResponse("PerspectiveAI.zip", filename="PerspectiveAI.zip")


if os.path.isdir("dist"):
    app.mount("/", StaticFiles(directory="dist", html=True))
