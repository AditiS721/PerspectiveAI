import type Konva from "konva";
import type { Result } from "./state";
export const formats = [
  "Analysis PNG",
  "Transparent PNG",
  "SVG",
  "JSON",
  "Original",
  "PDF",
  "Project",
];
export async function download(
  type: string,
  r: Result,
  id: string,
  stage: Konva.Stage,
) {
  const [width, height] = r.size,
    src = "/api/projects/" + id + "/image";
  const a = document.createElement("a");
  function save(blob: Blob, ext: string) {
    a.href = URL.createObjectURL(blob);
    a.download = "PerspectiveAI." + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  const response = await fetch(src);
  if (!response.ok) throw Error("Original unavailable");
  const b = await response.blob();
  if (type === "Original") return save(b, b.type.split("/")[1]);
  if (type === "JSON") return save(new Blob([JSON.stringify(r)]), "json");
  const img = new Image();
  img.src = URL.createObjectURL(b);
  await img.decode();
  if (type === "Project") {
    const data = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(b);
    });
    URL.revokeObjectURL(img.src);
    return save(new Blob([JSON.stringify({ image: data, result: r })]), "json");
  }
  const group = stage.findOne(".drawing")!.clone() as Konva.Group;
  group.position({ x: 0, y: 0 });
  group.scale({ x: 1, y: 1 });
  if (type === "Transparent PNG") group.findOne(".art")?.destroy();
  if (type === "SVG") {
    let xml =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      width +
      " " +
      height +
      '">';
    for (const n of group.find("Shape")) {
      const p = n.getAbsoluteTransform().point({ x: 0, y: 0 });
      const attrs =
        ' opacity="' +
          n.getAbsoluteOpacity() +
          '" stroke="' +
          (n.getAttr("stroke") || "none") +
          '" stroke-width="' +
          n.getAttr("strokeWidth") ||
        0 + '" fill="' + (n.getAttr("fill") || "none") + '"';
      if (n.className === "Line" && n.name() !== "hit" && n.getAttr("stroke"))
        xml +=
          '<polyline points="' +
          n.getAttr("points").join(" ") +
          '" stroke-dasharray="' +
          (n.getAttr("dash")?.join(" ") || "none") +
          '" ' +
          attrs +
          "/>";
      if (n.className === "Circle")
        xml +=
          '<circle cx="' +
          p.x +
          '" cy="' +
          p.y +
          '" r="' +
          n.getAttr("radius") +
          '" ' +
          attrs +
          "/>";
      if (n.className === "Text")
        xml +=
          '<text x="' +
          p.x +
          '" y="' +
          p.y +
          '" font-size="' +
          n.getAttr("fontSize") +
          '" ' +
          attrs +
          ">" +
          String(n.getAttr("text"))
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;") +
          "</text>";
    }
    group.destroy();
    URL.revokeObjectURL(img.src);
    return save(new Blob([xml + "</svg>"], { type: "image/svg+xml" }), "svg");
  }
  const canvas = group.toCanvas({ x: 0, y: 0, width, height });
  group.destroy();
  if (type === "PDF") {
    const { jsPDF } = await import("jspdf"),
      pdf = new jsPDF();
    pdf.setFontSize(20);
    pdf.text("PerspectiveAI   /   " + r.model, 15, 20);
    const k = Math.min(180 / width, 94 / height);
    pdf.addImage(img, "JPEG", 15, 27, width * k, height * k);
    pdf.setFontSize(10);
    let y = 132;
    for (const line of [
      r.reference + " geometry   |   " + r.backend,
      ...Object.entries(r.metrics).map(
        ([key, v]) => key + "   " + (typeof v === "number" ? v.toFixed(2) : v),
      ),
      ...r.vps.map(
        (v, i) =>
          "VP " +
          (i + 1) +
          "  " +
          v.map((x) => x.toFixed(3)).join(", ") +
          "  (x,y,w)  support " +
          r.support[i],
      ),
      "Horizon   " +
        (r.horizon
          ? r.horizon.angle.toFixed(2) +
            " degrees, center height " +
            r.horizon.y.toFixed(1)
          : "unknown"),
      ...r.notes,
      ...r.warnings,
      "Self-consistency cannot establish intent. Check family assignments before rotating edges.",
      ...r.lines
        .filter((l) => l.suggestion)
        .map(
          (l) =>
            "Edge " +
            l.id +
            "   " +
            l.error?.toFixed(2) +
            " degrees toward VP " +
            (1 + l.vp!) +
            " around fraction " +
            (l.anchor ?? r.edit.anchor) +
            "  " +
            l.decision,
        ),
    ]) {
      if (y > 274) {
        pdf.addPage();
        y = 20;
      }
      pdf.text(line, 15, y, { maxWidth: 180 });
      y += 7;
    }
    pdf.save("PerspectiveAI.pdf");
  } else
    save(
      await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) =>
          b ? resolve(b) : reject(Error("Cannot render PNG")),
        ),
      ),
      "png",
    );
  URL.revokeObjectURL(img.src);
}
