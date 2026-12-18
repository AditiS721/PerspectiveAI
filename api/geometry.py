import numpy as np
from scipy.optimize import least_squares
from .math3 import unit, homogeneous, residual, correct
from pydantic import BaseModel, Field, ConfigDict
from typing import Annotated

Coord = Annotated[float, Field(ge=-1e9, le=1e9, allow_inf_nan=False)]


class Edge(BaseModel):
    id: str = Field(max_length=64)
    p: tuple[Coord, Coord, Coord, Coord]
    source: str = Field("Manual", max_length=40)
    quality: float = Field(1, ge=0, le=1)
    excluded: bool = False
    family: int | None = Field(None, ge=-1, le=11)
    anchor: float | None = Field(None, ge=0, le=1)
    decision: str = Field("", pattern="^(accept|reject|)$")


class Edit(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    lines: list[Edge] = Field(max_length=1000)
    vps: list[tuple[Coord, Coord, Coord]] | None = Field(None, max_length=12)
    horizon: tuple[Coord, Coord] | None = None
    tolerance: float = Field(3, ge=0.1, le=20)
    anchor: float = Field(0.5, ge=0, le=1)
    mode: str = Field("Automatic", max_length=40)
    locked: bool = False
    graph: bool = False
    region: tuple[Coord, Coord, Coord, Coord] | None = None


def fit(p, w, mode, seeds):
    m = p.mean(1)
    d = unit(p[:, 1] - p[:, 0])
    L = unit(np.cross(homogeneous(p[:, 0]), homogeneous(p[:, 1])))
    rng = np.random.default_rng(42)
    out = []
    active = np.ones(len(p), bool)
    for _ in range(7 if mode == "Multiple" else 3):
        idx = np.where(active)[0]
        n = len(idx)
        if n < 3 or not w[idx].sum():
            break
        weights = w[idx]
        # Pilot pairs set a 99% sampling budget for the current consensus.
        probs = weights / weights.sum()
        pilot = rng.choice(idx, (32, 2), p=probs)
        trial = unit(np.cross(L[pilot[:, 0]], L[pilot[:, 1]]))
        fraction = np.max((residual(d[idx], m[idx], trial[:, None, :]) < 3) @ probs)
        budget = int(
            np.clip(
                np.ceil(np.log(0.01) / np.log1p(-np.clip(fraction, 0.02, 0.99) ** 2)),
                96,
                700,
            )
        )
        samples = np.vstack([pilot, rng.choice(idx, (budget - 32, 2), p=probs)])
        candidates = np.vstack(
            [np.c_[d[idx], np.zeros(n)], np.cross(L[samples[:, 0]], L[samples[:, 1]])]
        )
        candidates = unit(candidates[np.linalg.norm(candidates, axis=1) > 1e-7])
        if seeds:
            candidates = np.vstack([candidates, unit(np.asarray(seeds))])
        if mode == "Parallel":
            candidates = candidates[:n]
        candidates[abs(candidates[:, 2]) < 1e-4, 2] = 0
        e = residual(d[idx], m[idx], candidates[:, None, :])
        scores = np.maximum(0, 1 - (e / 3) ** 2) @ weights
        scores -= np.where(candidates[:, 2] != 0, 0.25, 0)
        mask = (e < 3)[:, :, None]
        spread = np.maximum(
            0,
            np.max(np.where(mask, m[idx], -np.inf), axis=1)
            - np.min(np.where(mask, m[idx], np.inf), axis=1),
        )
        order = np.argsort(-(scores + 0.2 * np.linalg.norm(spread, axis=1)))
        for j in order:
            mask = idx[e[j] < 3]
            if len(mask) < max(3, int(0.045 * len(p))) or scores[j] < 0.36:
                continue
            if np.linalg.norm(np.ptp(m[mask], axis=0)) < 0.11:
                continue
            v = candidates[j]
            if v[2] == 0:
                v = np.r_[
                    unit(
                        (
                            d[mask] * np.sign(d[mask] @ v[:2])[:, None] * w[mask, None]
                        ).sum(0)
                    ),
                    0,
                ]
            else:
                if np.max(abs(d[mask] @ [-d[mask[0], 1], d[mask[0], 0]])) < 0.055:
                    continue
                v = np.r_[
                    least_squares(
                        lambda x: residual(d[mask], m[mask], np.r_[x, 1])
                        * np.sqrt(w[mask]),
                        v[:2] / v[2],
                        loss="soft_l1",
                        max_nfev=40,
                    ).x,
                    1.0,
                ]
            active[residual(d, m, v) < 3.5] = False
            out.append(v)
            break
        else:
            break
    return out


def model(v):
    if not len(v):
        return "Unknown"
    if len(v) > 3:
        return "Multiple"
    return ["Parallel", "One-point", "Two-point", "Three-point"][
        sum(x[2] != 0 for x in v)
    ]


def horizon(v, c, size):
    # Assume two most horizontal central rays belong to the ground plane.
    ids = sorted(range(len(v)), key=lambda i: abs(unit(v[i][:2] - v[i][2] * c)[1]))
    if len(ids) < 2 or abs(unit(v[ids[1]][:2] - v[ids[1]][2] * c)[1]) > 0.85:
        return None
    a, b = ids[:2]
    x, y, z = np.cross(v[a], v[b])
    if abs(y) < 1e-8:
        return None
    return dict(
        y=float(-(z + x * c[0]) / y),
        angle=float(np.degrees(np.arctan(-x / y))),
        families=[a + 1, b + 1],
        confidence="Conditional on shared horizontal plane",
    )


def evaluate(edit: Edit, size, seeds=None):
    s = max(size)
    c = np.array(size) / 2
    warn = []
    lines = [l.model_dump() for l in edit.lines]
    if len(set(l.id for l in edit.lines)) != len(lines):
        raise ValueError("Duplicate edge ID")
    P = np.array([l.p for l in edit.lines], float).reshape(-1, 2, 2)
    length = np.linalg.norm(P[:, 1] - P[:, 0], axis=1)
    m = P.mean(1)
    d = unit(P[:, 1] - P[:, 0])
    eligible = np.array([not l.excluded for l in edit.lines], bool) & (length > 1e-6)
    if edit.region:
        r = np.array(edit.region).reshape(2, 2)
        eligible &= ((m >= r.min(0)) & (m <= r.max(0))).all(1)
    w = np.clip(length / (0.15 * s), 0.25, 1) * np.array(
        [l.quality for l in edit.lines]
    )
    # Repeated ruling without varied edge lengths can dominate otherwise empty sheets.
    repetitive = False
    if edit.vps == None and eligible.sum() >= 12:
        independent = eligible & np.array([l.source != "Hough" for l in edit.lines])
        check = independent if independent.sum() >= 12 else eligible
        lengths = length[check]
        directions = d[check]
        centers = m[check]
        groups = np.zeros(len(lengths), bool)
        for direction in directions[
            np.linspace(0, len(directions) - 1, min(len(directions), 64), dtype=int)
        ]:
            group = abs(directions @ direction) > 0.9995
            if group.sum() < 7:
                continue
            offsets = np.sort(centers[group] @ [-direction[1], direction[0]])
            gaps = np.diff(offsets)
            gaps = gaps[gaps > s * 0.004]
            if (
                len(gaps) >= 5
                and np.std(lengths[group]) < 0.13 * np.mean(lengths[group])
                and np.median(abs(gaps - np.median(gaps))) < 0.13 * np.median(gaps)
            ):
                groups |= group
        repetitive = groups.mean() > 0.78
        if repetitive:
            warn.append(
                "Regular ruling or hatching dominates. Select a region or set reference directions manually."
            )
    if edit.mode == "Parallel" and edit.vps == None:
        warn.append(
            "Parallel directions constrained by preference. Isometric scale is unverified."
        )
    if edit.vps is None:
        V = [
            np.r_[x[:2] * s + c * x[2], 1] if x[2] else x
            for x in fit(
                (P[eligible] - c) / s,
                w[eligible],
                edit.mode,
                [
                    [(x - c[0] * z) / s, (y - c[1] * z) / s, z]
                    for x, y, z in (seeds or [])
                ],
            )
        ]
    else:
        if any(
            z not in (0, 1) or (z == 0 and np.hypot(x, y) < 1e-8)
            for x, y, z in edit.vps
        ):
            raise ValueError("Invalid reference direction")
        V = [np.array(v) for v in edit.vps]
    kind = model(V)
    if edit.mode not in ("Automatic", "Custom", kind):
        warn.append(
            f"Geometry suggests {kind}, conflicting with {edit.mode} preference."
        )
    if edit.mode == "Curved":
        V = []
        kind = "Unknown"
        warn.append("Curved perspective is unsupported.")
    H = horizon(V, c, s)
    if edit.horizon:
        H = dict(
            y=edit.horizon[0], angle=edit.horizon[1], families=[], confidence="Manual"
        )
    errors = np.array([residual(d, m, v) for v in V]).T
    support = [0] * len(V)
    E = []
    W = []
    for i, l in enumerate(lines):
        l.update(
            length=length[i],
            orientation=float(np.degrees(np.arctan2(*d[i, ::-1])) % 180),
            status="unclassified",
            error=None,
            vp=None,
            assignment=0,
            suggestion=None,
        )
        if not eligible[i] or not V:
            continue
        order = np.argsort(errors[i])
        j = l["family"] if l["family"] != None else int(order[0])
        if j < 0 or j >= len(V):
            continue
        e = float(errors[i, j])
        margin = errors[i, order[1]] - e if len(order) > 1 else 90
        if e >= 90 or (l["family"] == None and (e > 22 or margin < 1.25)):
            continue
        t = edit.tolerance
        status = ["correct", "minor", "major", "severe"][
            sum(e > x for x in [t, 2 * t, 4 * t])
        ]
        a = l["anchor"] if l["anchor"] != None else edit.anchor
        l.update(
            vp=j,
            error=e,
            status=status,
            assignment=(
                float(min(1, margin / 6) * (1 - e / 25)) if l["family"] == None else 1
            ),
            suggestion=correct(P[i], V[j], a) if e > t else None,
        )
        E.append(e)
        W.append(w[i])
        support[j] += int(e <= 3)
    n = int(eligible.sum())
    k = len(E)
    coverage = k / max(n, 1)
    good = (
        not repetitive
        and k >= 3
        and sum(support) >= 3
        and (
            edit.vps != None
            or (
                sum(support) >= 0.35 * n
                and sum(w[eligible]) >= 2
                and (len(V) > 1 or kind == "One-point")
            )
        )
    )
    if not good:
        warn.append(
            "Insufficient independent straight edges. Check for curves, hatching or sparse geometry."
        )
        if edit.vps == None:
            kind = "Unknown"
            V = []
            support = []
            H = None
            E = []
            W = []
            k = 0
            coverage = 0
            for l in lines:
                l.update(
                    status="unclassified",
                    error=None,
                    vp=None,
                    suggestion=None,
                    assignment=0,
                )
    if kind == "Multiple":
        warn.append(
            "Several direction groups detected. Object membership and shared horizons are uncertain."
        )
    if len(V) == 1 and kind == "One-point":
        warn.append("Single convergence family. Check for decorative radial patterns.")
    if not H:
        warn.append("Horizon undetermined. Two horizontal families are needed.")
    elif not edit.horizon:
        warn.append(
            "Horizon assumes the two shallowest directions share a world plane."
        )
    if edit.graph and V:
        from .graph import adjust

        adjust(lines, V, s)
        warn.append(
            "Junction fit may move endpoints and change lengths. Inspect remaining errors."
        )
    return dict(
        lines=lines,
        vps=[x.tolist() for x in V],
        support=support,
        horizon=H,
        model=kind,
        reference="Manual" if edit.vps != None else "Inferred",
        warnings=warn,
        metrics=dict(
            total=len(lines),
            eligible=n,
            evaluated=k,
            excluded=sum(l.excluded for l in edit.lines),
            unclassified=n - k,
            coverage=coverage,
            mean=float(np.mean(E)) if k else None,
            median=float(np.median(E)) if k else None,
            weighted=float(np.average(E, weights=W)) if sum(W) else None,
            score=(
                round(
                    100 * np.average(np.exp(-np.square(np.array(E) / 9)), weights=W), 1
                )
                if good and sum(W)
                else None
            ),
            reliability=(
                "Strong support"
                if good and sum(support) >= max(12, n * 0.7)
                else "Limited support" if good else "Insufficient"
            ),
        ),
    )
