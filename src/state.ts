import { create } from "zustand";
export type Point = number[];
export type Edge = {
  graphResidual?: number;
  id: string;
  p: Point;
  status: string;
  quality: number;
  source: string;
  error: number | null;
  assignment: number;
  excluded: boolean;
  family: number | null;
  vp: number | null;
  suggestion: Point | null;
  decision: string;
  anchor: number | null;
  length: number;
  orientation: number;
};
export type Edit = {
  locked: boolean;
  graph: boolean;
  lines: Edge[];
  vps: Point[] | null;
  horizon: Point | null;
  mode: string;
  anchor: number;
  tolerance: number;
  region: Point | null;
};
export type Result = {
  revision: string;
  size: Point;
  lines: Edge[];
  edit: Edit;
  model: string;
  vps: Point[];
  support: number[];
  metrics: Record<string, number> & { score: number | null };
  horizon: {
    angle: number;
    y: number;
    confidence: string;
    families: number[];
  } | null;
  notes: string[];
  warnings: string[];
  reference: string;
  backend: string;
  options: typeof defaults;
};
export type Project = {
  id: string;
  name: string;
  modified: number;
  status: string;
  current: string;
  model: string;
  history: string[];
  latest: string;
};
export const defaults = {
  resolution: 1400,
  minimum: 42,
  threshold: 40,
  votes: 32,
  gap: 10,
  denoise: true,
  adaptive: false,
  hybrid: false,
  mode: "Automatic",
};
export const modes = [
  "Automatic",
  "One-point",
  "Two-point",
  "Three-point",
  "Parallel",
  "Multiple",
  "Custom",
  "Curved",
];
export const colors: Record<string, string> = {
  correct: "#22C55E",
  minor: "#EAB308",
  major: "#F97316",
  severe: "#EF4444",
  unclassified: "#9CA3AF",
};
export const layers = [
  "Artwork",
  "Edges",
  ...Object.keys(colors),
  "Suggestions",
  "Vanishing points",
  "Horizon",
  "Grid",
  "Junctions",
  "Labels",
  "Region",
  "Patterns",
];
export const useApp = create(() => ({
  page: "Home",
  error: "",
  busy: "",
  items: [] as Project[],
  limit: 20,
  project: null as Project | null,
  data: null as Result | null,
  dark: true,
}));
export const set = useApp.setState;
export async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch("/api/projects" + path, {
    method,
    headers: { "X-Studio": "1", "Content-Type": "application/json" },
    body: body instanceof Blob ? body : JSON.stringify(body),
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.detail || "Server unavailable",
    );
  return r.json();
}
export async function run(fn: () => Promise<void>, busy = "Loading") {
  if (useApp.getState().busy) return;
  set({ busy, error: "" });
  try {
    await fn();
  } catch (e) {
    set({ error: String(e) });
  } finally {
    set({ busy: "" });
  }
}
export async function refresh() {
  set(await api(""));
}
export function go(page: string) {
  set({ page, error: "" });
  window.scrollTo(0, 0);
}
export async function open(id: string) {
  const project = await api("/" + id);
  set({
    project,
    data: project.current ? await api("/" + id + "/result") : null,
  });
  go(project.current ? "Studio" : "Upload");
}
export function zoom(x: number, s: number, next: number, p: number) {
  return p - ((p - x) * next) / s;
}
export function toggle(list: string[], key: string) {
  return list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
}
