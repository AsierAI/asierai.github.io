#!/usr/bin/env python
"""Genera curvas de nivel (1 m menores y 5 m maestras) a partir del MDT LiDAR.

Entrada: data/processed/dem.npz
Salida:  data/processed/contours.json
"""
from __future__ import annotations

import json
import time

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy.ndimage import gaussian_filter
from shapely.geometry import LineString

from geo_utils import DEM, PROCESSED


def extract(dem, level):
    xs = dem.xmin + np.arange(dem.ncols) * dem.cell
    ys = dem.ymin + np.arange(dem.nrows) * dem.cell
    fig = plt.figure(figsize=(1, 1))
    ax = fig.add_axes([0, 0, 1, 1])
    cs = ax.contour(xs, ys, dem.z, levels=[level])
    segs = []
    for seg in cs.allsegs[0]:
        if len(seg) < 2:
            continue
        line = LineString(seg).simplify(0.35, preserve_topology=False)
        pts = [[round(float(x), 2), round(float(y), 2)] for x, y in line.coords]
        if len(pts) >= 2:
            segs.append(pts)
    plt.close(fig)
    return segs


def main():
    t0 = time.time()
    dem = DEM()
    dem.z = gaussian_filter(dem.z, sigma=0.75)
    minor, major = [], []
    zmin = int(np.floor(dem.z.min()))
    zmax = int(np.ceil(dem.z.max()))
    for level in range(max(2, zmin), zmax + 1):
        segs = extract(dem, float(level))
        if not segs:
            continue
        item = {"elev": level, "pts": [p for s in segs for p in s]} if False else None
        for seg in segs:
            rec = {"elev": level, "pts": seg}
            if level % 5 == 0:
                major.append(rec)
            else:
                minor.append(rec)
    out = {"minor": minor, "major": major, "levels_minor": "cada 1 m", "levels_major": "cada 5 m"}
    path = PROCESSED / "contours.json"
    path.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    nv = sum(len(l["pts"]) for l in minor + major)
    print(f"Curvas: {len(minor)} menores + {len(major)} maestras ({nv:,} vertices) -> {path.name} ({path.stat().st_size/1024:.0f} kB) | {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
