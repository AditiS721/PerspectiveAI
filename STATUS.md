# Implementation status

## Working locally

- React, TypeScript, Vite, Tailwind, semantic controls, Lucide, Zustand, Konva and Recharts UI. Landing comparison generated from measured demo JSON. Searchable SQLite projects, preview, sample drawings, manual edits, history, comparison, two themes, collapsible panels and browser exports.
- Real CPU upload-to-analysis path using Pillow, OpenCV, NumPy and SciPy. Projective fitting, conditional horizons, independent edge evaluation, assignment, transparent score, abstention, correction guides, analysis polling, cached CPU results, immutable image bytes and version conflict handling.
- Seeded scene generation, API contracts and local Docker deployment. The ZIP includes source, samples, tests and docs. It excludes runtime databases, virtual environments, weights, dependencies and build outputs.

## Experimental

- HAWP FSL and NeurVPS adapters follow upstream interfaces. Only absence and graceful fallback were tested. Real checkpoints, GPU inference, extension compatibility and neural accuracy are unverified.
- Multiple direction families can describe rotated objects. Automatic grouping into distinct objects and identification of shared world planes remain ambiguous. No calibrated camera or equal-world grid. Scores measure consistency and can be high for the wrong model.
- Four-corner flattening assumes a planar rectangular drawing and preserves input aspect ratio. It does not correct curved paper. There is no automatic page-boundary detector. Joint correction assumes close endpoints represent physical junctions. Disconnected anchors, overlap and overdraw can break that assumption.
- Repeated-pattern and straight-edge abstention are heuristic. Explicit Curved mode disables straight-line analysis. Mixed organic and architectural scenes, hatching, fisheye distortion, sloped roofs, text and lighting artifacts may still be misinterpreted. Users may exclude strokes manually. The detector caps proposals and can miss or double count wide strokes. Automatic fit uses greedy consensus with complexity penalties, not exhaustive global optimization. Heuristic support does not quantify stability over repeated sampling.
- Directional labels and stroke styles may crowd the canvas. Small screens support drawers, but editing is optimized for desktop. No formal accessibility audit or full touch, cross-browser or assistive technology validation. Some tools still require canvas input. Exported vector widths depend on the current zoom. Project JSON is an archival snapshot with no import UI. Restoring an older revision applies its geometry to the current detection context. UI theme, viewport and visibility settings are session-local.
- CPU processing and geometry edits reuse evidence, but large jobs, editing hundreds of lines and PDF generation can take time. Previews are stored per revision, so history can grow quickly. In-process deadlines and cancellation are cooperative.

## Outside this local release

PostgreSQL, distributed queues, managed user accounts, server-side PDF/raster rendering, automatic retention schedules and multi-user production hardening are unavailable. Keep this installation private. Do not rely on it as a public SaaS deployment. See README for configuration and retention.

## Verification record

- 18 Pytest cases passed, including reference geometry, homogeneous intersections, merging, pixel transforms, inference, graph fit, missing models, abstention, project ownership, reanalysis, manual revisions, timeout, cancellation, stale jobs and invalid inputs. One Starlette test-client dependency deprecation warning.
- Two Vitest cases passed for pointer transformation and immutable layer toggling.
- Two Chromium Playwright workflows passed. They cover desktop file upload, issue selection, numeric VP override, undo/redo, persistence, seven downloads, original bytes, PNG dimensions, SVG viewBox, PDF header, JSON reference values, invalid image feedback and compact drawers. No pixel-perfect raster comparison or comprehensive keyboard/loading state suite.
- TypeScript and production Vite build passed. Vite reported a large chunk warning. The optional studio loads on demand. Compose configuration validated. Performance figures in README are measurements for the supplied examples only.
- A non-root Docker smoke test returned HTTP 200 for the built UI, confirmed service health and analyzed the bundled cube as one-point perspective.
