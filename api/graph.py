import numpy as np
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import lsqr
from .math3 import unit, residual


def adjust(lines, vps, s):
    edges = [l for l in lines if l["vp"] != None and l["decision"] != "reject"]
    if not edges:
        return
    p = np.array([l["p"] for l in edges]).reshape(-1, 2)
    nodes = []
    match = {}
    for i, near in enumerate(cKDTree(p).query_ball_point(p, s * 0.004)):
        if i in match:
            continue
        group = [j for j in near if j not in match]
        for j in group:
            match[j] = len(nodes)
        nodes.append(p[group].mean(0))
    q = np.array(nodes)
    for _ in range(3):
        rows = []
        cols = []
        values = []
        b = []

        def eq(coefs, target):
            for j, c in coefs:
                rows.append(len(b))
                cols.append(j)
                values.append(c)
            b.append(target)

        for i, x in enumerate(p):
            for k in range(2):
                eq([(match[i] * 2 + k, 1)], x[k])
        for i, l in enumerate(edges):
            a, d = match[2 * i], match[2 * i + 1]
            v = vps[l["vp"]]
            u = unit(v[:2] - v[2] * (q[a] + q[d]) / 2)
            for vec, target, weight in [
                (np.array([-u[1], u[0]]), 0, 4),
                (u, np.sign((p[2 * i + 1] - p[2 * i]) @ u) * l["length"], 0.7),
            ]:
                eq(
                    [
                        (2 * j + k, sign * weight * vec[k])
                        for j, sign in [(a, -1), (d, 1)]
                        for k in range(2)
                    ],
                    target * weight,
                )
        q = lsqr(coo_matrix((values, (rows, cols))), b, iter_lim=100)[0].reshape(-1, 2)
    for i, l in enumerate(edges):
        a, d = q[[match[2 * i], match[2 * i + 1]]]
        l["graphResidual"] = (
            float(residual(unit(d - a), (d + a) / 2, vps[l["vp"]]))
            if np.linalg.norm(d - a) > 1e-6
            else 90
        )
        l["suggestion"] = np.r_[a, d].tolist()
