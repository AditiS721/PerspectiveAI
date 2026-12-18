import cv2 as cv, numpy as np, os, io
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, ConfigDict
from .math3 import unit

cv.setNumThreads(1)


class Options(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    resolution: int = Field(1400, ge=320, le=2400)
    minimum: int = Field(42, ge=10, le=600)
    threshold: int = Field(40, ge=1, le=240)
    votes: int = Field(32, ge=5, le=300)
    gap: int = Field(10, ge=0, le=80)
    denoise: bool = True
    adaptive: bool = False
    hybrid: bool = False
    mode: str = Field("Automatic", max_length=40)


def decode(raw):
    try:
        im = Image.open(io.BytesIO(raw), formats=["PNG", "JPEG", "WEBP"])
        if (
            im.width * im.height > int(os.getenv("PIXELS", "16000000"))
            or max(im.size) > 16000
            or min(im.size) < 16
            or getattr(im, "is_animated", False)
        ):
            raise ValueError
        im = ImageOps.exif_transpose(im).convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.getchannel("A"))
        return bg
    except Exception:
        raise ValueError("Use a valid still PNG, JPEG or WebP within the pixel limit.")


def preprocess(im, opt):
    w, h = im.size
    s = min(1, opt.resolution / max(w, h))
    g = cv.resize(
        np.array(im.convert("L")),
        (max(1, round(w * s)), max(1, round(h * s))),
        interpolation=cv.INTER_AREA,
    )
    if min(g.shape) < 10:
        raise ValueError("Image too narrow for analysis")
    warn = []
    if min(w, h) < 300:
        warn.append("Low resolution may reduce line precision.")
    if np.ptp(g) < 12:
        warn.append("Little visible contrast. Try a clearer scan.")
    else:
        g = cv.createCLAHE(1.3, (8, 8)).apply(g)
    if opt.denoise:
        g = cv.GaussianBlur(g, (5, 5), 1.2)
    if opt.adaptive:
        g = cv.adaptiveThreshold(
            g, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, 19, 6
        )
    return g, np.array([w / g.shape[1], h / g.shape[0]]), warn


def merge(candidates, minimum, gap):
    lines = []
    for p, source in sorted(
        candidates, key=lambda t: -np.linalg.norm(t[0][1] - t[0][0])
    ):
        if np.linalg.norm(p[1] - p[0]) < minimum:
            continue
        if lines:
            a = np.array([l[0] for l in lines])
            d = unit(a[:, 1] - a[:, 0])
            q = p - a[:, :1]
            x = (q * d[:, None]).sum(2)
            ok = (
                (
                    abs(q[:, :, 0] * d[:, 1, None] - q[:, :, 1] * d[:, 0, None]).max(1)
                    < 5
                )
                & (x.max(1) >= -gap)
                & (x.min(1) <= np.linalg.norm(a[:, 1] - a[:, 0], axis=1) + gap)
                & (abs(d @ unit(p[1] - p[0])) > 0.9986)
            )
            if ok.any():
                j = ok.argmax()
                lines[j][1].add(source)
                lines[j][0] = (
                    a[j, 0]
                    + np.array(
                        [
                            min(0, x[j].min()),
                            max(np.linalg.norm(a[j, 1] - a[j, 0]), x[j].max()),
                        ]
                    )[:, None]
                    * d[j]
                )
                continue
        lines.append([p, {source}])
        if len(lines) >= 450:
            break
    return lines


def detect(g, scale, opt, warn):
    edge = cv.Canny(g, opt.threshold, opt.threshold * 2)
    groups = {
        "LSD": cv.createLineSegmentDetector().detect(g)[0],
        "Hough": cv.HoughLinesP(
            edge,
            1,
            np.pi / 360,
            opt.votes,
            minLineLength=opt.minimum,
            maxLineGap=opt.gap,
        ),
    }
    if opt.hybrid:
        try:
            from .neural import hawp

            groups["HAWP"] = hawp(g)
        except Exception:
            warn.append("HAWP unavailable or incompatible. Using CPU detectors.")
    candidates = [
        (p, k)
        for k, v in groups.items()
        if v is not None
        for p in v.astype(float).reshape(-1, 2, 2)[:4000]
    ]
    # Hough can connect unrelated crossings in hatching. Require nearby edge evidence along the proposed stroke.
    if candidates:
        distance = cv.distanceTransform(255 - edge, cv.DIST_L2, 3)
        sample = np.linspace(0, 1, 41)[None, :, None]
        paths = np.array([p for p, _ in candidates])
        coords = np.rint(paths[:, :1] * (1 - sample) + paths[:, 1:] * sample).astype(
            int
        )
        x, y = coords.transpose(2, 0, 1)
        backed = (
            distance[y.clip(0, g.shape[0] - 1), x.clip(0, g.shape[1] - 1)] < 1.6
        ).mean(1)
        candidates = [
            item
            for item, fraction in zip(candidates, backed)
            if item[1] != "Hough" or fraction >= 0.70
        ]
    lines = merge(candidates, opt.minimum, opt.gap)
    if len(lines) == 450:
        warn.append("Dense artwork. Only strongest 450 merged edges retained.")
    return [
        dict(
            id=str(i + 1),
            p=((p + 0.5) * scale - 0.5).ravel().tolist(),
            source="+".join(sorted(src)),
            quality=0.9 if len(src) > 1 else 0.7,
            excluded=False,
        )
        for i, (p, src) in enumerate(lines)
    ]
