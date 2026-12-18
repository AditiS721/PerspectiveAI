import { useRef, useState } from "react";
import type Konva from "konva";
import {
  MousePointer2,
  Move,
  ZoomIn,
  Scan,
  Slash,
  Pencil,
  Ban,
  PlusCircle,
  MoveDiagonal,
  Minus,
  BoxSelect,
  Anchor,
  Undo,
  Redo,
  Settings2,
  Download,
  PanelLeft,
  PanelRight,
  LocateFixed,
  Trash2,
} from "lucide-react";
import { BarChart, Bar, XAxis, Tooltip, Cell } from "recharts";
import { Brand, Theme } from "./main";
import { Canvas } from "./Canvas";
import { download, formats } from "./export";
import {
  api,
  colors,
  go,
  layers,
  run,
  set,
  toggle,
  useApp,
  type Point,
  type Edit,
  type Edge,
  modes,
} from "./state";
const tools = [
  "Select",
  "Pan",
  "Zoom",
  "Fit",
  "Line",
  "Edit",
  "Exclude",
  "Add VP",
  "Move VP",
  "Horizon",
  "Region",
  "Anchor",
];
const icons = [
  MousePointer2,
  Move,
  ZoomIn,
  Scan,
  Slash,
  Pencil,
  Ban,
  PlusCircle,
  MoveDiagonal,
  Minus,
  BoxSelect,
  Anchor,
];
function Num({
  value,
  title,
  change,
}: {
  value: number;
  title: string;
  change: (v: number) => void;
}) {
  return (
    <input
      aria-label={title}
      title={title}
      type="number"
      step="any"
      key={value}
      defaultValue={+value.toFixed(4)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        let x = e.target.valueAsNumber;
        if (isFinite(x) && x !== +value.toFixed(4)) change(x);
        else e.target.value = String(value);
      }}
    />
  );
}
export function Studio() {
  const { project, data } = useApp(),
    p = project!,
    r = data!,
    m = r.metrics,
    e = r.edit,
    path = "/" + p.id;
  const [corners, C] = useState<Point[]>([]);
  const [left, L] = useState(innerWidth > 960),
    [right, R] = useState(innerWidth > 960),
    [tool, T] = useState("Select"),
    [mode, M] = useState("Analysis"),
    [split, S] = useState(50),
    [processed, P] = useState(false),
    [ids, select] = useState<string[]>([]),
    [visible, V] = useState(
      layers.filter(
        (k) => !["Grid", "Labels", "Junctions", "Patterns"].includes(k),
      ),
    ),
    [filtered, F] = useState<number[]>([]),
    [opacity, O] = useState(0.9),
    [thickness, B] = useState(2),
    [density, D] = useState(14),
    [extent, E] = useState(1),
    [alpha, A] = useState(0.6),
    locked = e.locked;
  const stage = useRef<Konva.Stage>(null),
    fit = { s: 0, x: 0, y: 0 },
    [view, move] = useState(fit),
    [past, back] = useState<Edit[]>([]),
    [future, forward] = useState<Edit[]>([]);
  const l = r.lines.find((l) => l.id === ids[0]),
    h = r.horizon;
  function patch(ch: Partial<Edit>, dir = 0) {
    run(async () => {
      const data = await api(path + "/evaluate?rev=" + r.revision, "POST", {
        ...e,
        ...ch,
      });
      back(dir < 0 ? past.slice(0, -1) : [...past.slice(-39), e]);
      forward(dir < 0 ? [...future, e] : dir > 0 ? future.slice(0, -1) : []);
      set({
        data,
        project: {
          ...p,
          history: [...p.history, data.revision],
          current: data.revision,
        },
      });
    }, "Saving");
  }
  function update(change: Partial<Edge>) {
    patch({
      lines: r.lines.map((a) => (ids.includes(a.id) ? { ...a, ...change } : a)),
    });
  }
  function locate(a: Point) {
    const st = stage.current!,
      s = Math.min(st.width() / r.size[0], st.height() / r.size[1]) * 2;
    move({
      s,
      x:
        st.width() / (mode === "Side by side" ? 4 : 2) -
        s * (a.length === 4 ? (a[0] + a[2]) / 2 : a[0]),
      y: st.height() / 2 - s * (a.length === 4 ? (a[1] + a[3]) / 2 : a[1]),
    });
  }
  function vp(i: number, v?: Point) {
    let q = r.vps.slice();
    if (v) q[i] = v;
    else q.splice(i, 1);
    patch({
      vps: q,
      lines: v
        ? r.lines
        : r.lines.map((l) => ({
            ...l,
            family:
              l.family == null
                ? null
                : l.family === i
                  ? null
                  : l.family > i
                    ? l.family - 1
                    : l.family,
          })),
    });
  }
  const dist = Object.keys(colors).map((status, i) => ({
    name: ["OK", "Min", "Maj", "Sev", "?"][i],
    count: r.lines.filter((l) => l.status === status && !l.excluded).length,
    color: colors[status],
  }));
  const undo = () => past.length && patch(past.at(-1)!, -1),
    redo = () => future.length && patch(future.at(-1)!, 1);
  return (
    <div
      className="studio"
      tabIndex={0}
      onKeyDown={(ev) => {
        if (ev.target instanceof HTMLInputElement) return;
        if ((ev.metaKey || ev.ctrlKey) && ev.key === "z") {
          ev.preventDefault();
          ev.shiftKey ? redo() : undo();
        }
        if (ev.key === "Escape") {
          T("Select");
          select([]);
        }
        if (ev.key === "f") move(fit);
      }}
    >
      <header className="row">
        <Brand />
        <button onClick={() => go("Projects")}>Projects</button>
        <strong>{p.name}</strong>
        <small>Saved</small>
        <button title="Undo" disabled={!past.length} onClick={undo}>
          <Undo />
        </button>
        <button title="Redo" disabled={!future.length} onClick={redo}>
          <Redo />
        </button>
        <button onClick={() => go("Upload")} title="Settings and reanalysis">
          <Settings2 /> Reanalyze
        </button>
        <select
          aria-label="Comparison"
          value={mode}
          onChange={(ev) => M(ev.target.value)}
        >
          {["Analysis", "Original", "Corrections", "Split", "Side by side"].map(
            (n) => (
              <option key={n}>{n}</option>
            ),
          )}
        </select>
        {mode === "Split" && (
          <input
            aria-label="Split"
            type="range"
            value={split}
            onChange={(e) => S(+e.target.value)}
          />
        )}
        <Theme />
        <label className="export primary">
          <Download />
          Export
          <select
            aria-label="Export"
            value=""
            onChange={(ev) => {
              const type = ev.target.value;
              run(() => download(type, r, p.id, stage.current!), "Exporting");
            }}
          >
            <option disabled value="">
              Export visible layers
            </option>
            {formats.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      </header>
      <div className="work">
        {left && (
          <aside>
            <h3>
              Tools{" "}
              <button title="Close tools" onClick={() => L(false)}>
                <PanelLeft />
              </button>
            </h3>
            <div className="tools">
              {tools.map((t, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={t}
                    disabled={locked && [7, 8, 9].includes(i)}
                    className={tool === t ? "active" : ""}
                    onClick={() => {
                      if (i === 3) move(fit);
                      else T(t);
                      if (innerWidth <= 960) L(false);
                    }}
                  >
                    <Icon />
                    {t}
                  </button>
                );
              })}
            </div>
            {e.region && (
              <button onClick={() => patch({ region: null })}>
                Clear region
              </button>
            )}
            <details>
              <summary>Flatten paper</summary>
              <small>
                Choose four corners clockwise from top left. Warps a copy to the
                image aspect ratio. Curved paper and lens distortion may remain.
              </small>
              <button
                onClick={() => {
                  C([]);
                  T("Corners");
                }}
              >
                Pick corners ({corners.length}/4)
              </button>
              <button
                disabled={corners.length !== 4}
                onClick={() =>
                  run(async () => {
                    const d = await api(
                      path + "/rectify",
                      "POST",
                      corners.flat(),
                    );
                    set({ project: await api("/" + d.id), data: null });
                    go("Upload");
                  })
                }
              >
                Create flat copy
              </button>
            </details>
            <h3>Layers</h3>
            {layers.map((k) => (
              <label key={k}>
                <span style={{ color: colors[k] }}>{k}</span>
                <input
                  type="checkbox"
                  checked={visible.includes(k)}
                  onChange={() => V(toggle(visible, k))}
                />
              </label>
            ))}
            <label>
              Processed preview
              <input
                type="checkbox"
                checked={processed}
                onChange={() => P(!processed)}
              />
            </label>
            {[
              ["Opacity", opacity, O, 1, 0.05],
              ["Thickness", thickness, B, 6, 0.5],
              ["Grid density", density, D, 60, 1],
              ["Grid extent", extent, E, 3, 0.1],
              ["Grid opacity", alpha, A, 1, 0.05],
            ].map(([k, v, fn, max, step]: any) => (
              <label key={k}>
                {k}
                <input
                  type="range"
                  min={step}
                  max={max}
                  step={step}
                  value={v}
                  onChange={(e) => fn(+e.target.value)}
                />
              </label>
            ))}
            <small>
              Directional guides only. Spacing is in image coordinates.
            </small>
            {r.vps.map((_, i) => (
              <label key={i}>
                Grid family {i + 1}
                <input
                  type="checkbox"
                  checked={!filtered.includes(i)}
                  onChange={() =>
                    F(
                      filtered.includes(i)
                        ? filtered.filter((j) => i !== j)
                        : [...filtered, i],
                    )
                  }
                />
              </label>
            ))}
          </aside>
        )}
        <Canvas
          corners={corners}
          addCorner={(p) => C([...corners.slice(-3), p])}
          {...{
            r,
            path: p.id,
            tool,
            select,
            ids,
            patch,
            visible,
            opacity,
            thickness,
            extent,
            density,
            filtered,
            mode,
            split,
            view,
            move,
            stage,
            processed,
            gridAlpha: alpha,
          }}
        />
        {right && (
          <aside className="inspect">
            <h3>
              Analysis{" "}
              <button title="Close inspector" onClick={() => R(false)}>
                <PanelRight />
              </button>
            </h3>
            <h2>{r.model}</h2>
            <small>
              {r.reference} geometry · {m.reliability}
            </small>
            <div className="score">
              {m.score ?? "—"} <small>/ 100 consistency</small>
            </div>
            <label>
              Evaluated coverage <code>{Math.round(m.coverage * 100)}%</code>
            </label>
            <label>
              Mean error <code>{m.mean?.toFixed(2) ?? "—"}°</code>
            </label>
            {l && (
              <article>
                <h3>
                  Edge {l.id} · {l.status}
                </h3>
                <small>
                  {l.source} · reliability {l.quality} · {l.length.toFixed(1)}{" "}
                  px
                </small>
                {l.vp != null && (
                  <p>
                    {l.error?.toFixed(2)}° from VP {l.vp + 1} · assignment{" "}
                    {l.assignment.toFixed(2)}.{" "}
                    {l.graphResidual != null
                      ? "Joint fit residual " + l.graphResidual.toFixed(2) + "°"
                      : l.suggestion
                        ? "Above " +
                          e.tolerance +
                          "°. Rotate toward the cyan guide around fraction " +
                          (l.anchor ?? e.anchor).toFixed(2) +
                          "."
                        : ""}
                  </p>
                )}
                <label>
                  Family
                  <select
                    value={l.family ?? -2}
                    onChange={(ev) =>
                      update({
                        family:
                          +ev.target.value === -2 ? null : +ev.target.value,
                      })
                    }
                  >
                    <option value="-2">Auto</option>
                    <option value="-1">Unrelated</option>
                    {r.vps.map((_, i) => (
                      <option value={i} key={i}>
                        VP {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Anchor
                  <Num
                    title="Edge fraction"
                    value={l.anchor ?? e.anchor}
                    change={(anchor) => update({ anchor })}
                  />
                </label>
                {ids.length === 1 &&
                  [0, 2].map((i) => (
                    <div className="row" key={i}>
                      {i ? "End" : "Start"}
                      {[i, i + 1].map((j) => (
                        <Num
                          key={j}
                          title={"Coordinate " + j}
                          value={l.p[j]}
                          change={(v) =>
                            update({ p: l.p.map((x, k) => (k === j ? v : x)) })
                          }
                        />
                      ))}
                    </div>
                  ))}
                {l.suggestion && (
                  <>
                    <small>
                      Guide {l.suggestion.map((x) => x.toFixed(1)).join(", ")}
                    </small>
                    <div className="row">
                      {["accept", "reject", ""].map((d) => (
                        <button
                          key={d}
                          className={l.decision === d ? "active" : ""}
                          onClick={() => update({ decision: d })}
                        >
                          {d || "reset"}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="row">
                  <button onClick={() => update({ excluded: !l.excluded })}>
                    {l.excluded ? "Restore" : "Exclude"} ({ids.length})
                  </button>
                  <button
                    title="Delete edges"
                    onClick={() => {
                      if (confirm("Remove selected edges?"))
                        patch({
                          lines: r.lines.filter((a) => !ids.includes(a.id)),
                        });
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              </article>
            )}
            <h3>Reference geometry</h3>
            <label>
              Preference
              <select
                value={e.mode}
                disabled={locked}
                onChange={(ev) => patch({ mode: ev.target.value })}
              >
                {modes.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Lock reference
              <input
                type="checkbox"
                checked={locked}
                onChange={() => {
                  T("Select");
                  patch(
                    locked
                      ? { locked: false }
                      : {
                          locked: true,
                          vps: r.vps,
                          horizon: h ? [h.y, h.angle] : null,
                        },
                  );
                }}
              />
            </label>
            <fieldset disabled={locked}>
              {r.vps.map(([x, y, z], i) => (
                <div key={i}>
                  <small>
                    VP {i + 1} · {z ? "finite" : "∞ direction"} · {r.support[i]}{" "}
                    inliers
                  </small>
                  <div className="row">
                    <Num
                      title={"VP " + (i + 1) + " x"}
                      value={x}
                      change={(a) => vp(i, [a, y, z])}
                    />
                    <Num
                      title={"VP " + (i + 1) + " y"}
                      value={y}
                      change={(a) => vp(i, [x, a, z])}
                    />
                    {!!z && (
                      <button title="Locate VP" onClick={() => locate([x, y])}>
                        <LocateFixed />
                      </button>
                    )}
                    <button title="Remove VP" onClick={() => vp(i)}>
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
              <div className="row">
                <button
                  onClick={() =>
                    vp(r.vps.length, [r.size[0] / 2, r.size[1] / 2, 1])
                  }
                >
                  + VP
                </button>
                <button onClick={() => vp(r.vps.length, [1, 0, 0])}>
                  + Direction ∞
                </button>
              </div>
              <small>
                Horizon · {h ? h.confidence : "unknown"}{" "}
                {h?.families.join(", ")}
              </small>
              <div className="row">
                Y
                <Num
                  title="Horizon height"
                  value={h?.y ?? r.size[1] / 2}
                  change={(v) => patch({ horizon: [v, h?.angle ?? 0] })}
                />
                °
                <Num
                  title="Horizon angle"
                  value={h?.angle ?? 0}
                  change={(v) => patch({ horizon: [h?.y ?? r.size[1] / 2, v] })}
                />
              </div>
            </fieldset>
            <label>
              Precision
              <select
                value={e.tolerance}
                onChange={(ev) => patch({ tolerance: +ev.target.value })}
              >
                {[1, 3, 5].map((v, i) => (
                  <option key={v} value={v}>
                    {["Strict", "Standard", "Relaxed"][i]}
                  </option>
                ))}
                {![1, 3, 5].includes(e.tolerance) && (
                  <option value={e.tolerance}>Custom</option>
                )}
              </select>
            </label>
            <label>
              Tolerance °
              <Num
                title="Tolerance"
                value={e.tolerance}
                change={(tolerance) => patch({ tolerance })}
              />
            </label>
            <label>
              Joint wireframe fit
              <input
                type="checkbox"
                checked={e.graph}
                onChange={() => patch({ graph: !e.graph })}
              />
            </label>
            <label>
              Default anchor
              <select
                value={e.anchor}
                onChange={(ev) => patch({ anchor: +ev.target.value })}
              >
                <option value="0">Start</option>
                <option value="0.5">Midpoint</option>
                <option value="1">End</option>
              </select>
            </label>
            <h3>Angular errors</h3>
            <BarChart width={260} height={102} data={dist}>
              <XAxis dataKey="name" />
              <Tooltip />
              <Bar dataKey="count">
                {dist.map((d) => (
                  <Cell key={d.name} fill={d.color} />
                ))}
              </Bar>
            </BarChart>
            <details>
              <summary>Measurements</summary>
              {Object.entries(m).map(([k, v]) => (
                <label key={k}>
                  {k}
                  <code>
                    {typeof v === "number" ? +v.toFixed(3) : (v ?? "—")}
                  </code>
                </label>
              ))}
            </details>
            {[...r.notes, ...r.warnings].map((w) => (
              <small key={w}>{w}</small>
            ))}
            <h3>Issues</h3>
            <div className="issues">
              {r.lines
                .filter((a) => a.suggestion)
                .sort((a, b) => b.error! - a.error!)
                .map((a) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      select([a.id]);
                      locate(a.p);
                      document.querySelector(".inspect")!.scrollTop = 0;
                    }}
                  >
                    Edge {a.id} · {a.status} <code>{a.error!.toFixed(2)}°</code>
                  </button>
                ))}
            </div>
            <label>
              Restore revision
              <select
                value=""
                onChange={(ev) => {
                  let rev = ev.target.value;
                  if (confirm("Restore this geometry as a new revision?"))
                    api(path + "/result?rev=" + rev)
                      .then((d) => {
                        patch(d.edit);
                      })
                      .catch((err) => set({ error: String(err) }));
                }}
              >
                <option value="">History</option>
                {p.history.map((v, i) => (
                  <option key={v} value={v}>
                    Revision {i + 1}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => {
                if (confirm("Restore the automatic result for this analysis?"))
                  run(async () => {
                    for (const id of p.history) {
                      const d = await api(path + "/result?rev=" + id);
                      if (d.analysis === (r as any).analysis) {
                        setTimeout(() => patch(d.edit), 0);
                        return;
                      }
                    }
                  });
              }}
            >
              Reset to automatic
            </button>
          </aside>
        )}
      </div>
      <footer>
        <button
          title="Toggle tools"
          onClick={() => {
            L(!left);
            if (innerWidth <= 960) R(false);
          }}
        >
          <PanelLeft />
        </button>
        {tool} ·{" "}
        {["Line", "Region"].includes(tool)
          ? "Click two points"
          : tool === "Edit"
            ? "Select and drag endpoints"
            : "F to fit"}
        <i />
        {r.size.join(" × ")} · {r.backend}
        <button
          title="Toggle inspector"
          onClick={() => {
            R(!right);
            if (innerWidth <= 960) L(false);
          }}
        >
          <PanelRight />
        </button>
      </footer>
    </div>
  );
}
