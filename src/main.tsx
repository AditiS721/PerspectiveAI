import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
  Sun,
  Moon,
  ArrowUpRight,
  UploadCloud,
  ArrowRight,
  Images,
  Folder,
  Plus,
  Copy,
  Trash2,
  Pencil,
  ChevronsLeftRight,
  ScanLine,
  Grid2X2,
  Compass,
  LockKeyhole,
  X,
  Play,
} from "lucide-react";
import {
  api,
  defaults,
  go,
  modes,
  open,
  refresh,
  run,
  set,
  useApp,
  colors,
  type Result,
} from "./state";
import { lazy, Suspense } from "react";
const Studio = lazy(() =>
  import("./Studio").then((m) => ({ default: m.Studio })),
);
import "./style.css";
export function Brand() {
  return (
    <button className="brand" onClick={() => go("Home")}>
      <svg
        width="36"
        height="38"
        viewBox="0 0 36 38"
        stroke="#9290ff"
        fill="none"
        strokeWidth="2"
        strokeLinejoin="round"
      >
        <path d="M18 2 34 11V28L18 36 2 28V11ZM2 11 18 20 34 11M18 20V36M10 32V15L26 6M26 32V15L10 6" />
      </svg>
      Perspective<span>AI</span>
    </button>
  );
}
export function Theme() {
  let dark = useApp((s) => s.dark);
  return (
    <button title="Switch theme" onClick={() => set({ dark: !dark })}>
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
const samples = ["Corner.jpg", "Cube.png", "Corridor.png"];
let file: File | null = null;
function upload(f: File | null = null) {
  file = f;
  set({ project: null, data: null });
  go("Upload");
}
async function sample(s: string) {
  await run(async () => {
    let b = await (await fetch("/" + s)).blob();
    upload(new File([b], s));
  });
}
function Samples() {
  return (
    <section id="samples">
      <h2>Sample drawings</h2>
      <div className="cards">
        {samples.map((s, i) => (
          <button key={s} onClick={() => sample(s)}>
            <img alt="" src={"/" + s} />
            <strong>
              {["Corner café", "Wireframe cube", "Sketched corridor"][i]}
              <ArrowUpRight />
            </strong>
          </button>
        ))}
      </div>
    </section>
  );
}
function Header() {
  return (
    <header>
      <div className="wrap row">
        <Brand />
        <nav>
          <a href="#guide" onClick={() => go("Home")}>
            How it works
          </a>
          <a href="#samples" onClick={() => go("Home")}>
            Examples
          </a>
          <button onClick={() => go("Projects")}>Projects</button>
        </nav>
        <div className="row">
          <Theme />
          <button className="outline" onClick={() => upload()}>
            Open studio <ArrowUpRight />
          </button>
        </div>
      </div>
    </header>
  );
}
function Demo() {
  const [split, change] = useState(47),
    [r, load] = useState<Result>();
  useEffect(() => {
    fetch("/demo.json")
      .then((r) => r.json())
      .then(load);
  }, []);
  return (
    <div className="frame">
      <div className="demo">
        <img
          src="/Corner.jpg"
          alt="Architectural ink drawing of a corner café"
        />
        <svg
          viewBox="0 0 2400 1160"
          style={{ clipPath: "inset(0 0 0 " + split + "%)" }}
        >
          <rect width="2400" height="1160" fill="#4447ad" opacity=".09" />
          {r?.vps.slice(0, 2).map(([x, y], i) => (
            <g key={i} stroke={i ? "#6a41ed" : "#2574ff"} strokeWidth="4">
              {[55, 151, 202, 361, 412, 585, 765, 922, 1028, 1100].map((t) => (
                <line
                  key={t}
                  x1={x}
                  y1={y}
                  x2={x + 2 * (1150 - x)}
                  y2={y + 2 * (t - y)}
                />
              ))}
            </g>
          ))}
          {r?.lines
            .filter((l) => l.length > 220)
            .slice(0, 52)
            .map(({ p, id, status }) => (
              <g key={id} stroke={colors[status]} strokeWidth={5}>
                <path d={"M" + p.join(" ")} />
                <circle cx={p[0]} cy={p[1]} r={5} fill="white" />
              </g>
            ))}
          {r?.horizon && (
            <path
              stroke="#8b5cf6"
              strokeWidth="6"
              strokeDasharray="18 10"
              d={
                "M0 " +
                (r.horizon.y -
                  1200 * Math.tan((r.horizon.angle * Math.PI) / 180)) +
                " L2400 " +
                (r.horizon.y +
                  1200 * Math.tan((r.horizon.angle * Math.PI) / 180))
              }
            />
          )}
        </svg>
        <b>Original</b>
        <b>
          <ScanLine /> Analysis
        </b>
        <div className="divider" style={{ left: split + "%" }}>
          <ChevronsLeftRight />
        </div>
        <input
          aria-label="Compare original with analysis"
          type="range"
          value={split}
          onChange={(e) => change(+e.target.value)}
        />
      </div>
      <footer>
        Corner café <span>Demo drawing</span>
        <i />
        {r?.model} perspective
      </footer>
    </div>
  );
}
function Home() {
  const [release, show] = useState(false);
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((r) => show(r.release))
      .catch(() => {});
  }, []);
  return (
    <>
      <div className="hero">
        <h1>
          See perspective <em>clearly.</em>
        </h1>
        <p>
          Find vanishing points, spot misaligned edges, and get precise
          <br className="desktop" /> correction guides for your drawings.
        </p>
        <div className="actions">
          <button className="primary" onClick={() => upload()}>
            <UploadCloud />
            Analyze a drawing
          </button>
          <button className="outline" onClick={() => sample(samples[0])}>
            <Play />
            Try a sample
          </button>
        </div>
      </div>
      <Demo />
      <section id="guide">
        <h2>How it works</h2>
        <div className="cards">
          {[
            [
              ScanLine,
              "Trace structural edges",
              "Upload a sketch or illustration. Inspect the lines detected in your drawing.",
            ],
            [
              Compass,
              "Check convergence",
              "Explore one-, two- and three-point perspective, parallel projection or multiple systems.",
            ],
            [
              Grid2X2,
              "Learn from each angle",
              "Compare deviations with suggested rotations. Export guides to practice on a separate layer.",
            ],
          ].map(([Icon, title, desc]: any) => (
            <article key={title}>
              <Icon />
              <h3>{title}</h3>
              {desc}
            </article>
          ))}
        </div>
      </section>
      <Samples />
      <section>
        <h3>
          <LockKeyhole /> Your artwork stays on this server
        </h3>
        Drawings are saved until deleted from Projects. No third-party analysis
        or training. Keep your browser cookie to retain access.
        {release && (
          <div>
            <a download href="/api/source">
              Download PerspectiveAI source (.zip)
            </a>
          </div>
        )}
      </section>
    </>
  );
}
function Projects() {
  const { items } = useApp(),
    [query, q] = useState(""),
    [sort, s] = useState(false);
  useEffect(() => {
    refresh().catch((e) => set({ error: String(e) }));
  }, []);
  return (
    <>
      <section>
        <div className="row">
          <h2>Projects</h2>
          <button className="primary" onClick={() => upload()}>
            <Plus />
            New analysis
          </button>
        </div>
        <div className="row">
          <input
            placeholder="Search projects"
            value={query}
            onChange={(e) => q(e.target.value)}
          />
          <select aria-label="Sort" onChange={(e) => s(!!+e.target.value)}>
            <option value="0">Recent first</option>
            <option value="1">Name</option>
          </select>
        </div>
      </section>
      <div className="cards">
        {!items.length && "No saved projects yet."}
        {items
          .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
          .sort((a, b) => (sort ? a.name.localeCompare(b.name) : 0))
          .map((p) => (
            <article key={p.id}>
              <button onClick={() => run(() => open(p.id))}>
                <img
                  alt=""
                  src={"/api/projects/" + p.id + "/image?thumb=true"}
                />
                <strong>{p.name}</strong>
              </button>
              {p.model} · {p.status}
              <small>{new Date(p.modified * 1000).toLocaleString()}</small>
              <div className="row">
                {["Rename", "Duplicate", "Delete"].map((t, i) => {
                  let Icon = [Pencil, Copy, Trash2][i];
                  return (
                    <button
                      key={t}
                      title={t}
                      onClick={() =>
                        run(async () => {
                          const name = i ? "" : prompt("Project name", p.name);
                          if (
                            (!i && !name) ||
                            (i === 2 &&
                              !confirm(
                                "Permanently delete " +
                                  p.name +
                                  " and its history?",
                              ))
                          )
                            return;
                          await api(
                            "/" + p.id + (i === 1 ? "/copy" : ""),
                            ["PATCH", "POST", "DELETE"][i],
                            i ? undefined : { name },
                          );
                          await refresh();
                        })
                      }
                    >
                      <Icon />
                    </button>
                  );
                })}
              </div>
            </article>
          ))}
      </div>
      <Samples />
    </>
  );
}
let cancel: (() => void) | undefined;
function Upload() {
  const { limit, project, data } = useApp(),
    [f, choose] = useState(project ? null : file),
    [opt, o] = useState(
      data?.options || {
        ...defaults,
        minimum: f?.name === "Corner.jpg" ? 62 : 42,
      },
    ),
    [src, url] = useState("");
  useEffect(() => {
    if (!f) {
      url(project ? "/api/projects/" + project.id + "/image" : "");
      return;
    }
    const u = URL.createObjectURL(f);
    url(u);
    return () => URL.revokeObjectURL(u);
  }, [f, project]);
  function pick(b?: File) {
    if (!b) return;
    if (b.size > limit * 1048576)
      return set({ error: "Image exceeds " + limit + " MB" });
    set({ error: "", project: null });
    choose(b);
  }
  function start() {
    if (
      data &&
      project &&
      !confirm("Run a new analysis? Previous edits remain in revision history.")
    )
      return;
    run(async () => {
      let id = project?.id;
      if (f) {
        id = (await api("?name=" + encodeURIComponent(f.name), "POST", f)).id;
        set({ project: await api("/" + id) });
        choose(null);
      }
      const path = "/" + id;
      const { job } = await api(path + "/analyze", "POST", opt);
      cancel = () => api(path + "/jobs/" + job, "DELETE");
      try {
        for (;;) {
          let p = await api(path);
          if (!p.latest) {
            if (p.status !== "Saved") throw Error(p.status);
            await open(id!);
            break;
          }
          if (p.latest !== job) throw Error("A newer job started");
          set({ busy: p.status });
          await new Promise((r) => setTimeout(r, 300));
        }
      } finally {
        cancel = undefined;
      }
    }, "Uploading");
  }
  return (
    <>
      <section className="upload">
        <h2>{project ? "Analysis settings" : "Analyze a drawing"}</h2>
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            pick(e.dataTransfer.files[0]);
          }}
        >
          {src ? (
            <img
              alt="Drawing preview"
              src={src}
              onError={() =>
                set({ error: "Unable to preview. Choose a valid drawing." })
              }
            />
          ) : (
            <UploadCloud />
          )}
          {f?.name ||
            project?.name ||
            "Drop your drawing here or click to browse"}
          <small>PNG, JPEG, WebP · Up to {limit} MB</small>
          <input
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => pick(e.target.files?.[0])}
          />
        </label>
        <label>
          Perspective preference
          <select
            value={opt.mode}
            onChange={(e) => o({ ...opt, mode: e.target.value })}
          >
            {modes.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Detector
          <select
            value={+opt.hybrid}
            onChange={(e) => o({ ...opt, hybrid: !!+e.target.value })}
          >
            <option value="0">Traditional · CPU</option>
            <option value="1">Hybrid · Try HAWP</option>
          </select>
        </label>
        <details>
          <summary>Advanced preprocessing</summary>
          {Object.entries(opt)
            .slice(0, 7)
            .map(([k, v]) => (
              <label key={k}>
                {k}{" "}
                <input
                  type={typeof v === "boolean" ? "checkbox" : "number"}
                  checked={!!v}
                  value={String(v)}
                  onChange={(e) =>
                    o({
                      ...opt,
                      [k]:
                        typeof v === "boolean"
                          ? e.target.checked
                          : +e.target.value,
                    })
                  }
                />
              </label>
            ))}
        </details>
        <div className="row">
          <button onClick={() => go(data ? "Studio" : "Projects")}>Back</button>
          <button disabled={!src} className="primary" onClick={start}>
            Analyze drawing <ArrowRight />
          </button>
        </div>
      </section>
      <Samples />
    </>
  );
}
function App() {
  const { page, busy, error, dark } = useApp();
  useEffect(() => {
    refresh().catch(() => set({ error: "Cannot reach analysis server" }));
  }, []);
  return (
    <div className={dark ? "app" : "app light"}>
      {page === "Studio" ? (
        <Suspense fallback={<div role="status">Loading studio…</div>}>
          <Studio />
        </Suspense>
      ) : (
        <>
          <Header />
          <main className="wrap">
            {page === "Home" ? (
              <Home />
            ) : page === "Projects" ? (
              <Projects />
            ) : (
              <Upload />
            )}
          </main>
        </>
      )}
      {busy && (
        <div className="loading" role="status">
          {busy}…{cancel && <button onClick={cancel}>Cancel</button>}
        </div>
      )}
      {error && (
        <div role="alert">
          {error}
          <button title="Dismiss" onClick={() => set({ error: "" })}>
            <X />
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
