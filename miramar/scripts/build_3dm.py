#!/usr/bin/env python
"""Genera una copia Rhino 7 (.3dm) del modelo CAD de Miramar con rhino3dm.

No necesita Rhino instalado. Coordenadas UTM 30N absolutas (X=E, Y=N, Z=cota) y
capas equivalentes al DXF. Salidas:
  cad/miramar_entorno.3dm
  viewer/public/cad/miramar_entorno.3dm

Uso:  .venv\\Scripts\\python scripts\\build_3dm.py
"""
from __future__ import annotations

import json
import math
import shutil
import time

import mapbox_earcut as earcut
import numpy as np
import rhino3dm as rh

from geo_utils import CENTER_UTM, DEM, PROCESSED, ROOT

CAD_DIR = ROOT / "cad"
PUBLIC_CAD = ROOT / "viewer" / "public" / "cad"
CAD_DIR.mkdir(exist_ok=True)
PUBLIC_CAD.mkdir(exist_ok=True)
DATA = ROOT / "viewer" / "public" / "data"
MODEL_CX, MODEL_CY = CENTER_UTM

LAYERS = [
    ("TER_TERRENO_MDT", (128, 128, 128, 255)),
    ("TER_CURVAS_1M", (140, 120, 80, 255)),
    ("TER_CURVAS_5M", (120, 80, 40, 255)),
    ("EDF_PALACIO", (160, 74, 54, 255)),
    ("EDF_EDIFICIOS", (200, 190, 170, 255)),
    ("TER_MUROS", (200, 80, 40, 255)),
    ("VIA_CALZADAS", (90, 90, 90, 255)),
    ("VIA_CAMINOS", (190, 160, 110, 255)),
    ("VIA_ESCALERAS", (220, 120, 60, 255)),
    ("VIA_TUNELES", (110, 110, 150, 255)),
    ("HID_AGUA", (70, 140, 180, 255)),
    ("VEG_ARBOLADO", (70, 140, 70, 255)),
    ("TXT_TOPONIMIA", (40, 40, 40, 255)),
    ("LIM_BORDE", (40, 40, 40, 255)),
]


def triangulate_rings(rings):
    clean = []
    for ring in rings:
        arr = np.asarray(ring, dtype=np.float64)
        if len(arr) > 1 and np.allclose(arr[0], arr[-1]):
            arr = arr[:-1]
        if len(arr) >= 3:
            clean.append(arr)
    if not clean:
        return None, None
    verts = np.vstack(clean)
    ends = np.cumsum([len(r) for r in clean]).astype(np.uint32)
    tri = earcut.triangulate_float64(verts, ends).reshape(-1, 3)
    return verts, tri


def main():
    t0 = time.time()
    dem = DEM()
    vectors = json.loads((PROCESSED / "vectors.json").read_text(encoding="utf-8"))
    contours = json.loads((PROCESSED / "contours.json").read_text(encoding="utf-8"))
    veg = json.loads((PROCESSED / "vegetation.json").read_text(encoding="utf-8"))
    sea = json.loads((DATA / "sea.json").read_text(encoding="utf-8"))

    model = rh.File3dm()
    model.Settings.ModelUnitSystem = rh.UnitSystem.Meters
    model.Settings.ModelAbsoluteTolerance = 0.01
    model.Settings.ModelAngleToleranceRadians = math.radians(0.1)
    model.ApplicationName = "Miramar 3D - Entorno del Palacio de Miramar (LiDAR GeoEuskadi 2017 + OSM)"
    model.ApplicationDetails = "Copia .3dm generada con rhino3dm a partir del pipeline Python"

    layer_idx = {}
    for name, color in LAYERS:
        layer = rh.Layer()
        layer.Name = name
        layer.Color = color
        model.Layers.Add(layer)
        layer_idx[name] = len(model.Layers) - 1

    def attrs(layer, name=""):
        a = rh.ObjectAttributes()
        a.LayerIndex = layer_idx[layer]
        if name:
            a.Name = name
        return a

    def add_mesh(mesh, layer, name):
        if mesh is None or len(mesh.Vertices) == 0:
            return
        try:
            mesh.Normals.ComputeNormals()
        except Exception:
            pass
        model.Objects.AddMesh(mesh, attrs(layer, name))

    def add_polyline(points, layer, name=""):
        pts = [rh.Point3d(float(x), float(y), float(z)) for x, y, z in points]
        if len(pts) < 2:
            return
        try:
            model.Objects.AddCurve(rh.PolylineCurve(pts), attrs(layer, name))
        except Exception as exc:
            print("  polilinea omitida:", name, exc)

    # ---------- terreno (malla 4 m) ----------
    X, Y, Z = dem.grid(4.0)
    nr, nc = Z.shape
    tm = rh.Mesh()
    for j in range(nr):
        for i in range(nc):
            tm.Vertices.Add(float(X[j, i]), float(Y[j, i]), float(Z[j, i]))
    for j in range(nr - 1):
        for i in range(nc - 1):
            a = j * nc + i
            tm.Faces.AddFace(a, a + 1, a + nc + 1, a + nc)
    add_mesh(tm, "TER_TERRENO_MDT", "MDT_4m")
    print(f"Terreno: {nc}x{nr} nodos, {tm.Faces.Count:,} caras")

    # ---------- curvas ----------
    for line in contours["minor"]:
        add_polyline([(p[0], p[1], line["elev"]) for p in line["pts"]], "TER_CURVAS_1M", f"c_{line['elev']:.0f}")
    for line in contours["major"]:
        add_polyline([(p[0], p[1], line["elev"]) for p in line["pts"]], "TER_CURVAS_5M", f"c_{line['elev']:.0f}")
    print(f"Curvas: {len(contours['minor'])} menores + {len(contours['major'])} maestras")

    # ---------- palacio ----------
    d = np.load(PROCESSED / "palace_mesh.npz")
    n_pal = 0
    for key in d.files:
        if not key.startswith("v_"):
            continue
        mat = key[2:]
        V = d[key].astype(np.float64)
        F = d[f"f_{mat}"]
        pm = rh.Mesh()
        for x, y, z in V:
            pm.Vertices.Add(float(x + MODEL_CX), float(MODEL_CY - z), float(y))
        for a, b, c in F:
            pm.Faces.AddFace(int(a), int(b), int(c))
        add_mesh(pm, "EDF_PALACIO", f"palacio_{mat}")
        n_pal += len(F)
    print(f"Palacio: {n_pal:,} caras en {len([k for k in d.files if k.startswith('v_')])} materiales")

    # ---------- edificios de contexto ----------
    bm = rh.Mesh()
    n_b = 0
    for b in vectors["buildings"]:
        rings = [b["outer"]] + b.get("holes", [])
        try:
            verts, tri = triangulate_rings(rings)
            if verts is None or tri is None:
                continue
        except Exception:
            continue
        base_v = len(bm.Vertices)
        for x, y in verts:
            bm.Vertices.Add(float(x), float(y), float(b["top_z"]))
        for ia, ib, ic in tri:
            bm.Faces.AddFace(base_v + int(ia), base_v + int(ib), base_v + int(ic))
        for ring in rings:
            arr = np.asarray(ring, dtype=float)
            for k in range(len(arr)):
                x0, y0 = arr[k]
                x1, y1 = arr[(k + 1) % len(arr)]
                v0 = len(bm.Vertices)
                bm.Vertices.Add(float(x0), float(y0), float(b["base_z"]))
                bm.Vertices.Add(float(x1), float(y1), float(b["base_z"]))
                bm.Vertices.Add(float(x1), float(y1), float(b["top_z"]))
                bm.Vertices.Add(float(x0), float(y0), float(b["top_z"]))
                bm.Faces.AddFace(v0, v0 + 1, v0 + 2, v0 + 3)
        n_b += 1
    add_mesh(bm, "EDF_EDIFICIOS", "edificios_contexto")
    print(f"Edificios: {n_b}, {bm.Faces.Count:,} caras")

    # ---------- muros ----------
    wm = rh.Mesh()
    for w in vectors["walls"]:
        h = float(w["height"])
        pts = w["pts"]
        for p0, p1 in zip(pts[:-1], pts[1:]):
            v = len(wm.Vertices)
            wm.Vertices.Add(p0[0], p0[1], p0[2])
            wm.Vertices.Add(p1[0], p1[1], p1[2])
            wm.Vertices.Add(p1[0], p1[1], p1[2] + h)
            wm.Vertices.Add(p0[0], p0[1], p0[2] + h)
            wm.Faces.AddFace(v, v + 1, v + 2, v + 3)
    add_mesh(wm, "TER_MUROS", "muros")
    print(f"Muros: {len(vectors['walls'])}, {wm.Faces.Count:,} caras")

    # ---------- viario ----------
    for r in vectors["roads"]:
        layer = "VIA_CALZADAS" if r["kind"] == "road" else "VIA_CAMINOS"
        add_polyline([(p[0], p[1], p[2]) for p in r["pts"]], layer, r.get("name") or "")
    for s in vectors["steps"]:
        add_polyline([(p[0], p[1], p[2]) for p in s["pts"]], "VIA_ESCALERAS", s.get("name") or "")
    for t in vectors["tunnels"]:
        add_polyline([(p[0], p[1], p[2]) for p in t["pts"]], "VIA_TUNELES", t.get("name") or "")
    print(f"Viario: {len(vectors['roads'])} ejes, {len(vectors['steps'])} escaleras, {len(vectors['tunnels'])} tuneles")

    # ---------- agua ----------
    for s in vectors["sea"]:
        add_polyline([(p[0], p[1], sea["level"]) for p in s["outer"]], "HID_AGUA", "mar")
    for p in vectors.get("ponds", []):
        add_polyline([(q[0], q[1], float(dem.at(q[0], q[1])) + 0.2) for q in p["outer"]], "HID_AGUA", "estanque")
    for c in vectors.get("coastline", []):
        add_polyline([(p[0], p[1], sea["level"] + 0.02) for p in c["pts"]], "HID_AGUA", "costa")

    # ---------- arbolado ----------
    for t in veg["trees"]:
        E = t["x"] + MODEL_CX
        N = MODEL_CY - t["z"]
        circle = rh.Circle(rh.Point3d(float(E), float(N), float(t["y"])), float(t["r"]))
        try:
            model.Objects.AddCurve(circle.ToNurbsCurve(), attrs("VEG_ARBOLADO", "copa"))
        except Exception:
            pass

    # ---------- borde ----------
    x0, y0, x1, y1 = dem.xmin, dem.ymin, dem.xmax, dem.ymax
    add_polyline([(x0, y0, float(dem.at(x0, y0))), (x1, y0, float(dem.at(x1, y0))),
                  (x1, y1, float(dem.at(x1, y1))), (x0, y1, float(dem.at(x0, y1))),
                  (x0, y0, float(dem.at(x0, y0)))], "LIM_BORDE", "limite")

    out = CAD_DIR / "miramar_entorno.3dm"
    ok = model.Write(str(out), 7)
    if not ok:
        raise SystemExit("No se pudo escribir el 3DM")
    shutil.copyfile(out, PUBLIC_CAD / "miramar_entorno.3dm")
    print(f"3DM: {out} ({out.stat().st_size / 1024 / 1024:.1f} MB) en {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
