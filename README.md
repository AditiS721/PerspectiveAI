# PerspectiveAI

A CPU-first drawing studio for exploring convergence, measuring angular error and exporting vector suggestions. Inferred perspective describes the evidence in a drawing. Only the artist can establish intent.

![Landing page with live split demo](docs/home.png)
![Studio with the generated Corner café study](docs/studio.png)

## Quick start with Docker Desktop

Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/). Download the repository ZIP via **Code → Download ZIP**, extract it and open a terminal in the folder containing compose.yaml. On Windows use PowerShell. On macOS or Linux use Terminal.

```sh
docker compose up -d --build
```

Open [PerspectiveAI](http://127.0.0.1:8100) once the server starts. The first build requires internet. Use **Try a sample** to test it. To stop, run `docker compose stop`. Run `docker compose start` to return. Use `docker compose logs studio` to troubleshoot. Local projects are separate from the Cloud preview.

## Start locally

Use Python 3.12 and Node 24 with npm. Tested on Linux x86-64, Python 3.12.14, Node 24.22.3 and Chromium. Run from the extracted directory. Direct Python dependencies are pinned in requirements.txt. npm ci uses the bundled lockfile.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm ci
npm run build
uvicorn api.main:app --host 127.0.0.1 --port 8100
```

Open http://127.0.0.1:8100. For development, run the API with --reload and use npm run dev in another terminal. Open http://localhost:5173 for the Vite proxy. Use a consistent hostname for your project cookie. The server serves dist when it exists on startup. No Torch, neural weights or GPU are required.

### Docker

```sh
docker compose up --build
docker compose down
```

Compose binds the same local port and persists SQLite in the drawings volume. Removing that volume destroys all saved projects. On a managed proxy with a private CA use a verified CA bundle, for example `docker build --secret id=ca,src=/etc/ssl/certs/ca-certificates.crt -t perspective-local .` and `docker run --rm -p 127.0.0.1:8100:8100 -v perspective-data:/data perspective-local`. The build secret is ephemeral. Use Docker BuildKit. A copy-on-write storage driver saves space over Docker VFS.

## Try the workflow

1. Choose **Try a sample** or drop a file in **Analyze a drawing**. A still PNG, JPEG or WebP may be up to 20 MiB and 16 million pixels by default. Resolution and minimum length are processed pixels. Lower the minimum for short edges. Raising the Canny threshold or Hough vote count may suppress texture.
2. Inspect the warnings, eligible coverage, family support and errors. Toggle processed preview to inspect contrast, denoising and thresholding. Flatten photographed paper by choosing four corners clockwise from top left. The server creates a separate project mapped to the input aspect ratio. Flat paper and a suitable aspect ratio are assumptions. Curved paper and lens distortion need separate calibration.
3. Use the wheel for pointer zoom, Pan to drag the drawing and F to fit while the workspace has focus. Shift-click adds edges to the selection. Edit enables endpoint dragging. Line and Region use two clicks. Only midpoints inside the region count. Click an issue to center the view. Exclude text, hatching and decorative strokes before interpreting the model.
4. Locate off-image VPs in the inspector. Use Move VP or numeric fields to change them. Infinity handles specify directions. Manual coordinates fix the references across evaluations. Lock prevents changes through the reference tools. Restore the automatic snapshot to resume inference. Horizon edits change the displayed reference independently of the edge directions.
5. Choose a precision preset or custom tolerance. Select the default rotation anchor or place an individual anchor along the edge. Accept makes a guide solid and Reject hides it. Joint fit is experimental and supersedes simple rotation. It can move shared endpoints and alter lengths. Review each remaining constraint. No tool paints on the original.
6. Edits autosave. Ctrl/Cmd-Z, Shift-Ctrl/Cmd-Z and toolbar buttons navigate this session. Restore a revision to copy its geometry into a new evaluation using the current project settings. Escape clears selection. Use the bottom panel toggles on compact screens.
7. Export uses visible layers of the active analysis view at the full drawing extent. Zoom and pan do not crop the result. Use Analysis for the complete layer set. Split and side-by-side are for viewing. Original returns uploaded bytes. PNG and SVG use oriented image coordinates. Transparent PNG and SVG omit artwork. JSON records measurements and edits. Project JSON includes the current snapshot and base64 artwork. PDF summarizes measurements and recommendations. Save large raster exports on a desktop browser.

## Architecture

```text
React + Zustand ── same-origin REST ── FastAPI ─── SQLite
     │                                     │       original bytes, thumbnail,
     │                                  job pool   revision JSON, processed PNG
     │                                     │
     │                            Pillow → OpenCV → merged edges
     │                                                │
     │                       optional local models ────┤
     │                                                ▼
     ├── manual edits ───────────────────────→ fitting / evaluation
     │                                                │
     └── Konva layers ←──────── measurements + corrections
            │
        SVG / PNG / JSON / PDF
```

- api/detect.py handles ingestion, quality warnings, preprocessing and segment evidence. api/paper.py produces a new planar image. api/neural.py isolates optional upstream APIs.
- api/math3.py, geometry.py and graph.py implement projection, fitting, classification and correction. api/schema.py defines response contracts. api/main.py coordinates the HTTP service, snapshots and jobs.
- src/main.tsx covers the landing page, upload and projects. state.ts contains typed contracts and Zustand actions. Studio.tsx manages edits, Canvas.tsx renders synchronized views, and export.ts handles browser downloads. The interface uses Tailwind, native semantic controls, Inter, JetBrains Mono, Lucide and Recharts.

## Measurement details

The canonical image is the EXIF-oriented original. The processed pixel center (x,y) maps to ((x+0.5)sx−0.5,(y+0.5)sy−0.5) using the reported scale ratios. Equivalently the affine matrix has diagonal sx, sy, 1 and translation (s−1)/2. Fitting subtracts the image center and divides by the longest side. The canvas maps points by a uniform scale plus translation. Rectification returns its own 3×3 homography.

LSD and probabilistic Hough on Canny edges propose strokes. Hough proposals need nearby edge support. Length sorting, perpendicular distance, overlap, gap and orientation tests merge duplicates. The evidence weight is clipped length divided by 15% of the long side, bounded to [0.25,1], multiplied by heuristic reliability (0.7 single source, 0.9 multiple, 1 manual). Sources never count as separate votes on a merged edge. Up to 4,000 proposals per detector and 450 retained segments bound work.

Homogeneous endpoint cross products form lines. Pairwise line cross products produce finite or infinite hypotheses. Seed 42, a pilot consensus and weighted sampling bound pair work to 96–700 trials per family. Strong angular consensus, spatial spread and a penalty on finite candidates guide greedy selection. Direction averaging or soft-L1 least squares refines each fit. Weak cores, near-degenerate intersections, ambiguous assignments, dominant periodic ruling and insufficient coverage can lead to abstention. The finite family count selects the one-, two- or three-point label. Parallel mode constrains directions to infinity. Multiple mode permits up to seven groups. Other named preferences request a consistency check and warn about conflicts. Custom geometry is specified through the inspector.

For unit segment direction d and homogeneous reference (x,y,z), use r=(x,y)−z·midpoint. Error is atan2(abs(cross(d,r)),abs(dot(d,r))) in degrees. A zero reference vector is undefined. Automatic assignment needs an error at most 22° and a 1.25° margin over the next direction. The assignment indicator combines margin and error. Manual assignments use 1 to mark explicit choice. Neither value is calibrated. With tolerance t, bands end at t, 2t, 4t and 90°. The default t is 3°. Simple correction rotates about a fractional anchor, choosing the closest endpoint orientation and retaining length. Experimental joint correction clusters endpoints within 0.4% of image scale and alternates sparse least squares with updated reference directions. Displacement, transverse and longitudinal residual weights are 1, 4 and 0.7.

Consistency = 100 × sum(w × exp(−(error/9°)²)) / sum(w) over evaluated edges. The 9° scale is an explicit smooth penalty design choice. Tolerance changes classification independently of this scale. Coverage is evaluated divided by eligible. Fewer than three inliers suppress the score. Inferred models also need at least 35% inliers and total eligible weight ≥2. A single parallel family is insufficient. Strong support requires at least 12 inliers and 70% of eligible edges. Reliability is a support heuristic. An inferred horizon uses the cross product of two sufficiently shallow central ray families, conditional on a shared horizontal plane. No metric grid, orthogonality or unique camera calibration is inferred.

## REST and storage

See /docs and /openapi.json on the running server. GET /api/health checks availability. First GET /api/projects to acquire the browser cookie. Preserve it and send X-Studio: 1 on every mutation. Payloads are JSON except raw image uploads. In this table P means /api/projects/{id}.

| Method and path | Purpose |
|---|---|
| GET /api/projects | List owned projects and byte limit in MiB |
| POST /api/projects?name=Study | Send image bytes, receive project ID |
| GET, PATCH, DELETE P | Poll status and revision IDs, rename with name, or delete |
| POST P/copy | Duplicate the current snapshot and original |
| GET P/image?thumb=true | Thumbnail, omit query for original |
| POST P/analyze | Options object, {} for defaults. Returns job ID with HTTP 202 |
| DELETE P/jobs/{job} | Cancel matching active job |
| GET P/result or P/processed | Current JSON or preview. Optional rev selects a snapshot |
| POST P/evaluate?rev=ID | Send the edited result.edit object. Recompute geometry, statistics and suggestions. persist=false previews without saving |
| POST P/rectify | Flat array of eight corner coordinates |
| GET P/export | Current project analysis JSON |

Conflict 409 means the head changed or analysis is active. Reload before editing. Other failures include 404 for unavailable projects, 413 for oversized bodies, 422 for bad inputs and 429 for throttling. Check detail. Two worker threads service at most ten queued/running jobs. Poll actual stages. Cancellation and timeout invalidate writes at stage boundaries. Native work already executing can finish. Restart marks active jobs interrupted. Repeating equal CPU settings can reuse an automatic snapshot. Geometry edits reuse line evidence.

## Configuration, privacy and operation

See .env.example. Export variables in the shell for native runs. Compose reads its listed settings from .env. DATABASE defaults to studio.sqlite. MB, PIXELS and TIMEOUT control upload limits and the cooperative deadline. SECURE=1 requires HTTPS cookies. Use one API process. Keep the database and backup copies private. No permissive CORS middleware is installed. Content is decoded locally, with generated IDs and no client-controlled filesystem paths. No artwork is sent for training or to a third-party model service. Browser sessions are isolated by a random HttpOnly SameSite cookie whose hash identifies the owner. Cookie loss prevents recovery through the UI. Delete from Projects to remove active records including revisions. There is no scheduled purge or secure erasure guarantee. Backups may retain deleted data.

Intended for trusted local use. Before public deployment add authenticated accounts, CSRF and origin review, TLS, proxy request/body limits, distributed quotas, durable jobs, migrations, storage limits, backups and monitoring. The write throttle is per client IP and process. Do not share the data volume with an untrusted process. Inspect dependency advisories before deployment.

## Optional inference

Hybrid attempts [HAWP FSL](https://github.com/cherubicXN/hawp) and [NeurVPS](https://github.com/zhou13/neurvps). Neither repository nor weights are bundled. Follow the chosen upstream commit's installation and model licensing instructions. Use an isolated environment with a patched PyTorch version supporting weights_only=True, compatible torchvision, and upstream compiled extensions. Make hawp.fsl and neurvps importable. Set HAWP_CONFIG and HAWP_WEIGHTS to matching trusted FSL config and model checkpoint files. NEURVPS_CONFIG and NEURVPS_WEIGHTS target the upstream stacked-hourglass config and model_state_dict checkpoint. Verify publisher and checksums independently. Never load an upload as a checkpoint. For optional CUDA install compatible drivers and Torch then set GPU=1. Otherwise the adapters request CPU. Some upstream operations require CUDA. Missing or incompatible components leave the CPU baseline active with warnings.

The adapters follow upstream predict.py and eval.py interfaces. HAWP filters line scores above 0.6. NeurVPS contributes coarse hemisphere candidates, subject to the same geometric tests. They are experimental and unverified with real weights. No model or third-party dataset redistribution rights are implied. The included examples come from illustration.py and generate.py, with no imported training corpus. Review upstream software, dataset and separate weight licenses for the intended use.

## Reproduction

```sh
python generate.py 20 work/scenes
python illustration.py
python demo.py
DATABASE=work-test.sqlite python -m pytest -q
npm test
npx playwright install chromium
# With both development servers running
npx playwright test
python benchmark.py
```

Set CHROMIUM to an existing browser path to skip browser installation. Scene IDs determine train/test membership before augmentation. Variants 0–3 are clean, perturbed, sparse and unsupported. JSON includes projection matrix, translation, horizon, IDs, junctions, edge families, errors, omissions and homogeneous directions. Geometry includes cubes, buildings, rotated annexes, tables, rooms and corridors. Ground truth describes ideal geometry plus recorded perturbations. Jitter, texture and overdraw are raster effects. Synthetic examples do not establish real drawing performance.

Benchmark on the provided AMD EPYC 9V74 virtual CPU, one OpenCV thread, no GPU. Median of five runs after one warm-up, bytes in memory through evaluation. The 1200×800 cube took 68 ms, the 1200×800 perturbed corridor 103 ms, and the 2400×1160 café 590 ms. The café used minimum length 62, others 42. Network, queue, browser, disk and export time are excluded. Re-measure on target hardware.

### Troubleshooting

- Empty projects after a hostname change usually indicate a different cookie. Use the original browser and hostname.
- If the frontend cannot reach the API, check /api/health and port 8100. Restart after building dist.
- If an analysis is sparse, lower minimum length or try higher resolution. Inspect the processed image first. Crop or isolate a region if decorative marks dominate.
- For dense drawings hide labels, edges or junctions before exporting. For memory pressure reduce upload dimensions or use SVG.
- If Docker fails certificate checks use the CA mount above. Never disable verification.

See STATUS.md for limitations and verification.
