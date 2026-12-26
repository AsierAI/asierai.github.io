#!/usr/bin/env python
"""Detecta arbolado a partir de la altura de vegetacion LiDAR (nDSM).

Entradas: data/processed/dem.npz (canopy_h, heights), data/processed/vectors.json,
          data/raw/osm_miramar.json
Salida:   data/processed/vegetation.json

Metodo: maximos locales de la altura de copa LiDAR (clases 3-5) en una ventana
de 10 m, excluyendo edificios, con separacion minima de 5 m. La altura se limita
a 27 m para evitar valores atipicos y se asigna un tipo generico (frondosa /
conifera) y un tono de verde estable por posicion.

Uso:  .venv\\Scripts\\python scripts\\build_vegetation.py
"""
from __future__ import annotations

import json
import math
import time
import zlib

import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter
from shapely.geometry import Point, Polygon
from shapely.prepared import prep

from geo_utils import BBOX_UTM, CENTER_UTM, DEM, PALACE_UTM, PROCESSED, load_osm, lonlat_to_utm

MIN_HEIGHT = 2.8
MAX_VISUAL_HEIGHT = 27.0
MIN_SPACING = 5.0
PALETTE = ["#3f6b3f", "#4b7b48", "#547f4c", "#5d8c54", "#4a7447", "#38633e", "#67935a", "#456f43"]


def main():
    t0 = time.time()
    dem = DEM()
    data = np.load(PROCESSED / "dem.npz")
    canopy = np.nan_to_num(data["canopy_h"].astype(np.float64), nan=0.0)
    vec = json.loads((PROCESSED / "vectors.json").read_text(encoding="utf-8"))
    polys = [Polygon(b["outer"], b["holes"]) for b in vec["buildings"]]
    osm = load_osm()
    pal = next((e for e in osm["elements"] if e.get("id") == 184853018), None)
    if pal is not None:
        pp = np.array([lonlat_to_utm(p["lon"], p["lat"]) for p in pal["geometry"]])
        polys.append(Polygon(pp))
    preps = [prep(p.buffer(0.8)) for p in polys]

    cs = gaussian_filter(canopy, 0.8)
    loc = (cs == maximum_filter(cs, size=5)) & (cs > MIN_HEIGHT)
    yy, xx = np.where(loc)
    cand = []
    for j, i in zip(yy.tolist(), xx.tolist()):
        x = dem.xmin + i * dem.cell
        y = dem.ymin + j * dem.cell
        if any(pr.contains(Point(x, y)) for pr in preps):
            continue
        h = float(cs[j, i])
        cand.append((h, x, y))
    cand.sort(reverse=True)
    kept = []
    for h, x, y in cand:
        if all((x - k[1]) ** 2 + (y - k[2]) ** 2 > MIN_SPACING ** 2 for k in kept):
            kept.append((h, x, y))

    trees = []
    for h0, x, y in kept:
        if not (BBOX_UTM[0] + 1 < x < BBOX_UTM[2] - 1 and BBOX_UTM[1] + 1 < y < BBOX_UTM[3] - 1):
            continue
        base = float(dem.at(x, y))
        h = float(np.clip(h0, 3.0, MAX_VISUAL_HEIGHT))
        seed = zlib.crc32(f"{x:.1f},{y:.1f}".encode())
        kind = "conifer" if (h0 >= 13.0 and seed % 100 < 18) else "broadleaf"
        r = float(np.clip(0.24 * h + 0.7, 1.3, 5.2))
        if kind == "conifer":
            r *= 0.70
        trees.append({
            "x": round(x - CENTER_UTM[0], 2),
            "z": round(-(y - CENTER_UTM[1]), 2),
            "y": round(base, 2),
            "h": round(h, 2),
            "h_raw": round(float(h0), 2),
            "r": round(r, 2),
            "type": kind,
            "shade": int(seed % len(PALETTE)),
        })
    trees.sort(key=lambda t: (t["z"], t["x"]))
    out = {
        "count": len(trees),
        "min_height": min(t["h"] for t in trees) if trees else 0,
        "max_height": max(t["h"] for t in trees) if trees else 0,
        "max_height_raw": max(t["h_raw"] for t in trees) if trees else 0,
        "palette": PALETTE,
        "method": "maximos locales de copa LiDAR (clases 3-5) en ventana de 10 m, separacion minima 5 m, exclusion de edificios",
        "trees": trees,
    }
    (PROCESSED / "vegetation.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    n_con = sum(1 for t in trees if t["type"] == "conifer")
    print(f"Arbolado: {len(trees)} arboles ({n_con} coniferas), altura visual {out['min_height']:.1f}-{out['max_height']:.1f} m "
          f"(max LiDAR {out['max_height_raw']:.1f} m) | {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
