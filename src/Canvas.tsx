import {
  Stage,
  Layer,
  Group,
  Line,
  Circle,
  Text,
  Image as Picture,
} from "react-konva";
import { useState, useEffect, useRef } from "react";
import {
  colors,
  zoom,
  type Result,
  type Point,
  type Edit,
  type Edge,
} from "./state";
import type Konva from "konva";
export type View = { s: number; x: number; y: number };
export function Canvas({
  corners,
  addCorner,
  r,
  path,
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
  gridAlpha,
}: {
  corners: Point[];
  addCorner: (p: Point) => void;
  r: Result;
  path: string;
  tool: string;
  select: (ids: string[]) => void;
  ids: string[];
  patch: (e: Partial<Edit>) => void;
  visible: string[];
  opacity: number;
  thickness: number;
  extent: number;
  density: number;
  filtered: number[];
  mode: string;
  split: number;
  view: View;
  move: (v: View) => void;
  stage: React.RefObject<Konva.Stage | null>;
  processed: boolean;
  gridAlpha: number;
}) {
  const wrapper = useRef<HTMLDivElement>(null),
    [[W, H], resize] = useState([1, 1]),
    [im, load] = useState<HTMLImageElement>(),
    [start, mark] = useState<Point>(),
    [cursor, track] = useState<Point>([0, 0]);
  const [w, h] = r.size,
    side = mode === "Side by side",
    width = W / (side ? 2 : 1);
  const fit = Math.min(width / w, H / h) * 0.91,
    s = view.s || fit,
    x = view.s ? view.x : (width - w * s) / 2,
    y = view.s ? view.y : (H - h * s) / 2;
  useEffect(() => {
    let obs = new ResizeObserver(([e]) =>
      resize([e.contentRect.width, e.contentRect.height]),
    );
    obs.observe(wrapper.current!);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    let img = new Image();
    img.onload = () => load(img);
    img.src =
      "/api/projects/" +
      path +
      (processed ? "/processed?rev=" + r.revision : "/image");
  }, [path, processed, processed ? r.revision : ""]);
  useEffect(() => mark(undefined), [tool]);
  const has = (k: string) => visible.includes(k);
  function mouse() {
    let p = stage.current!.getPointerPosition()!;
    return [((p.x % width) - x) / s, (p.y - y) / s];
  }
  function magnify(f: number) {
    const [a, b] = mouse(),
      z = Math.max(fit * 0.1, Math.min(s * f, fit * 100));
    move({ s: z, x: zoom(x, s, z, x + a * s), y: zoom(y, s, z, y + b * s) });
  }
  function update(l: Edge, v: Partial<Edge>) {
    patch({ lines: r.lines.map((e) => (l.id === e.id ? { ...l, ...v } : e)) });
  }
  function click(l?: Edge, shift = false) {
    const p = mouse();
    if (tool === "Corners") return addCorner(p);
    if (tool === "Zoom") return magnify(shift ? 0.8 : 1.3);
    if (tool === "Add VP") return patch({ vps: [...r.vps, [...p, 1]] });
    if (tool === "Horizon")
      return patch({
        horizon: [
          p[1] -
            (p[0] - w / 2) *
              Math.tan(((r.horizon?.angle || 0) * Math.PI) / 180),
          r.horizon?.angle || 0,
        ],
      });
    if (tool === "Line" || tool === "Region") {
      if (!start) return mark(p);
      mark(undefined);
      if (tool === "Region") return patch({ region: [...start, ...p] });
      if (Math.hypot(p[0] - start[0], p[1] - start[1]) > 1)
        patch({
          lines: [
            ...r.lines,
            {
              id: "M" + Date.now().toString(36),
              p: [...start, ...p],
              source: "Manual",
            } as Edge,
          ],
        });
      return;
    }
    if (!l) return select([]);
    if (tool === "Exclude") update(l, { excluded: !l.excluded });
    if (tool === "Anchor") {
      const [a, b, c, d] = l.p;
      update(l, {
        anchor: Math.max(
          0,
          Math.min(
            1,
            ((p[0] - a) * (c - a) + (p[1] - b) * (d - b)) / l.length ** 2,
          ),
        ),
      });
    }
    select(shift ? [...new Set([...ids, l.id])] : [l.id]);
  }
  const art =
    im && has("Artwork") ? (
      <Picture name="art" image={im} width={w} height={h} listening={false} />
    ) : null;
  const hzn = r.horizon,
    dy = hzn ? (w / 2) * Math.tan((hzn.angle * Math.PI) / 180) : 0;
  const only = mode === "Corrections",
    purple = "#9161f8",
    region = r.edit.region;
  return (
    <div
      className="canvas"
      ref={wrapper}
      style={{ cursor: tool === "Pan" ? "grab" : "crosshair" }}
    >
      <Stage
        ref={stage}
        width={W}
        height={H}
        onWheel={(e) => {
          e.evt.preventDefault();
          magnify(e.evt.deltaY < 0 ? 1.14 : 1 / 1.14);
        }}
        onMouseMove={() => track(mouse())}
        onClick={(e) => {
          if (e.target === stage.current) click();
        }}
        onTap={(e) => {
          if (e.target === stage.current) click();
        }}
      >
        <Layer>
          {(side || mode === "Split") && (
            <Group clipWidth={side ? width : (W * split) / 100} clipHeight={H}>
              <Group x={x} y={y} scaleX={s} scaleY={s}>
                {art}
              </Group>
            </Group>
          )}
          <Group
            clipX={side ? width : mode === "Split" ? (W * split) / 100 : 0}
            clipWidth={width}
            clipHeight={H}
          >
            <Group
              name="drawing"
              scaleX={s}
              scaleY={s}
              x={x + (side ? width : 0)}
              y={y}
              draggable={tool === "Pan"}
              onDragEnd={(e) => {
                if (e.target.name() === "drawing")
                  move({
                    x: e.target.x() - (side ? width : 0),
                    y: e.target.y(),
                    s,
                  });
              }}
            >
              {art}
              <Line
                name="hit"
                points={[0, 0, w, 0, w, h, 0, h]}
                closed
                fill="transparent"
                onClick={() => click()}
                onTap={() => click()}
              />
              {mode !== "Original" && (
                <Group opacity={opacity} name="overlays">
                  {!only &&
                    has("Grid") &&
                    r.vps.map(([a, b, z], i) =>
                      filtered.includes(i) ? null : (
                        <Group key={i} opacity={gridAlpha} listening={false}>
                          {Array.from({ length: density }, (_, j) => {
                            let u = a - (w * z) / 2,
                              v = b - (h * z) / 2,
                              L = Math.hypot(u, v) || 1,
                              t =
                                ((j + 0.5) / density - 0.5) * Math.hypot(w, h),
                              cx = w / 2 - (v * t) / L,
                              cy = h / 2 + (u * t) / L;
                            let dx = a - z * cx,
                              dy = b - z * cy,
                              k =
                                (extent * Math.hypot(w, h)) /
                                (Math.hypot(dx, dy) || 1);
                            return (
                              <Line
                                key={j}
                                points={[
                                  cx - k * dx,
                                  cy - k * dy,
                                  cx + k * dx,
                                  cy + k * dy,
                                ]}
                                stroke={purple}
                                strokeWidth={1 / s}
                              />
                            );
                          })}
                        </Group>
                      ),
                    )}
                  {!only && has("Horizon") && hzn && (
                    <Line
                      listening={false}
                      points={[0, hzn.y - dy, w, hzn.y + dy]}
                      stroke={purple}
                      dash={[9 / s, 4 / s]}
                      strokeWidth={2 / s}
                    />
                  )}
                  {r.lines.map((l) => {
                    const [a, b, c, d] = l.p,
                      selected = ids.includes(l.id);
                    return (
                      <Group key={l.id}>
                        {!only && has("Edges") && has(l.status) && (
                          <Line
                            points={l.p}
                            stroke={
                              selected
                                ? "#007aff"
                                : l.excluded
                                  ? "#777"
                                  : colors[l.status]
                            }
                            opacity={l.excluded ? 0.35 : 1}
                            strokeWidth={(thickness + (selected ? 3 : 0)) / s}
                            dash={
                              has("Patterns") && l.status !== "correct"
                                ? [
                                    ({ minor: 12, major: 7, severe: 3 }[
                                      l.status
                                    ] || 2) / s,
                                    3 / s,
                                  ]
                                : []
                            }
                            hitStrokeWidth={12 / s}
                            onClick={(e) => click(l, e.evt.shiftKey)}
                            onTap={() => click(l)}
                          />
                        )}
                        {(only || has("Suggestions")) &&
                          l.suggestion &&
                          l.decision !== "reject" && (
                            <Line
                              listening={false}
                              points={l.suggestion}
                              stroke="#38bdf8"
                              strokeWidth={thickness / s}
                              dash={
                                l.decision === "accept" ? [] : [7 / s, 3 / s]
                              }
                            />
                          )}
                        {!only && has("Labels") && l.vp != null && (
                          <Text
                            listening={false}
                            x={(a + c) / 2}
                            y={(b + d) / 2}
                            text={l.id + " · VP" + (l.vp + 1)}
                            fontSize={12 / s}
                            fill="#5144ec"
                          />
                        )}
                        {!only &&
                          (has("Junctions") || (selected && tool === "Edit")) &&
                          [0, 2].map((j) => (
                            <Circle
                              key={j}
                              x={l.p[j]}
                              y={l.p[j + 1]}
                              radius={(selected ? 6 : 2) / s}
                              fill="#38bdf8"
                              draggable={selected && tool === "Edit"}
                              onDragEnd={(e) => {
                                let p = l.p.slice();
                                p.splice(j, 2, e.target.x(), e.target.y());
                                update(l, { p });
                              }}
                            />
                          ))}
                      </Group>
                    );
                  })}
                  {!only &&
                    has("Vanishing points") &&
                    r.vps.map(([a, b, z], i) => (
                      <Group
                        key={i}
                        x={z ? a : w / 2 + a * w * 0.32}
                        y={z ? b : h / 2 + b * h * 0.32}
                        draggable={tool === "Move VP"}
                        onDragEnd={(e) => {
                          let u = e.target.x(),
                            v = e.target.y();
                          if (!z) {
                            u -= w / 2;
                            v -= h / 2;
                            let l = Math.hypot(u, v) || 1;
                            u /= l;
                            v /= l;
                          }
                          patch({
                            vps: r.vps.map((q, j) => (i === j ? [u, v, z] : q)),
                          });
                        }}
                      >
                        <Circle
                          stroke="white"
                          strokeWidth={2 / s}
                          radius={9 / s}
                          fill={purple}
                        />
                        <Text
                          x={12 / s}
                          text={"VP " + (i + 1) + (z ? "" : " ∞")}
                          fontStyle="bold"
                          fontSize={15 / s}
                          fill="#6d42ff"
                        />
                      </Group>
                    ))}
                  {region && has("Region") && (
                    <Line
                      points={[
                        region[0],
                        region[1],
                        region[2],
                        region[1],
                        region[2],
                        region[3],
                        region[0],
                        region[3],
                      ]}
                      closed
                      stroke="#38bdf8"
                      strokeWidth={2 / s}
                      listening={false}
                    />
                  )}
                </Group>
              )}
              {tool === "Corners" &&
                corners.map(([x, y], i) => (
                  <Circle key={i} x={x} y={y} radius={6 / s} fill="#6366f1" />
                ))}
              {start && (
                <Line
                  listening={false}
                  points={[...start, ...cursor]}
                  stroke="#38bdf8"
                  strokeWidth={2 / s}
                />
              )}
            </Group>
          </Group>
        </Layer>
      </Stage>
      <small className="coords">
        {Math.round(s * 100)}% · {cursor.map(Math.round).join(", ")} px
      </small>
    </div>
  );
}
