import numpy as np


def unit(a):
    n = np.linalg.norm(a, axis=-1, keepdims=True)
    return a / np.maximum(n, 1e-12)


def homogeneous(p):
    return np.c_[p, np.ones(len(p))]


def residual(d, m, v):
    r = v[..., :2] - m * v[..., 2:3]
    return np.where(
        np.linalg.norm(r, axis=-1) < 1e-9,
        90,
        np.degrees(
            np.arctan2(
                abs(d[..., 0] * r[..., 1] - d[..., 1] * r[..., 0]), abs((d * r).sum(-1))
            )
        ),
    )


def correct(p, v, a):
    b = p[0] + a * (p[1] - p[0])
    r = v[:2] - v[2] * b
    if np.linalg.norm(r) < 1e-9:
        return None
    d = p[1] - p[0]
    t = unit(r) * np.linalg.norm(d) * (1 if d @ r >= 0 else -1)
    return np.array([b - a * t, b + (1 - a) * t]).ravel().tolist()
