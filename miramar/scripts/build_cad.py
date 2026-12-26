#!/usr/bin/env python
"""Genera el CAD tecnico (DXF R2013) y el MDT 2 m en ASCII (ESRI ASC) de Miramar.

Entradas: data/processed/{dem.npz, vectors.json, contours.json, palace_mesh.npz,
          palace.json, vegetation.json, labels*}, viewer/public/data/{labels.json, sea.json}
Salidas:  cad/miramar_entorno.dxf
          cad/miramar_mdt_2m.asc
          viewer/public/cad/*  (copias descargables)

Uso:  .venv\\Scripts\\python scripts\\build_cad.py
"""
from __future__ import annotations

import json
import math
import shutil
import time

import ezdxf
import mapbox_earcut as earcut
import numpy as np
from ezdxf import units

from geo_utils import CENTER_UTM, DEM, PROCESSED, ROOT

CAD_DIR = ROOT / "cad"
CAD_DIR.mkdir(exist_ok=True)
PUBLIC_CAD = ROOT / "viewer" / "public" / "cad"
PUBLIC_CAD.mkdir(parents=True, exist_ok=True)
DATA = ROOT / "viewer" / "public" / "data"
MODEL_CX, MODEL_CY = CENTER_UTM

LAYER_DEFS = [
    ("TER_TERRENO_MDT", 8, 13, "Modelo digital del terreno LiDAR (malla 4 m)"),
    ("TER_CURVAS_1M", 32, 13, "Curvas de nivel menores, intervalo 1 m"),
    ("TER_CURVAS_5M", 30, 25, "Curvas de nivel maestras, intervalo 5 m"),
    ("EDF_PALACIO", 1, 40, "Palacio de Miramar: modelo arquitectonico interpretativo"),
    ("EDF_EDIFICIOS", 7, 13, "Edificios de contexto extruidos con cota LiDAR"),
    ("TER_MUROS", 24, 20, "Muros, escarpes y taludes"),
    ("VIA_CALZADAS", 8, 30, "Ejes de calzada"),
    ("VIA_CAMINOS", 9, 13, "Caminos, sendas y plazas"),
    ("VIA_ESCALERAS", 30, 18, "Escaleras"),
    ("VIA_TUNELES", 6, 13, "Trazado de tuneles (bajo el terreno)"),
    ("HID_AGUA", 5, 13, "Mar, estanques y linea de costa"),
    ("VEG_ARBOLADO", 82, 13, "Arbolado detectado con LiDAR (circulos de copa)"),
    ("TXT_TOPONIMIA", 7, 13, "Toponimia y hitos"),
    ("TXT_COTAS", 7, 13, "Etiquetas de cota"),
    ("LIM_BORDE", 7, 18, "Limite del modelo"),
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


def add_contours(msp, contours):
    n = 0
    for line in contours["minor"]:
        pts = [(p[0], p[1]) for p in line["pts"]]
        if len(pts) >= 2:
            msp.add_lwpolyline(pts, dxfattribs={"layer": "TER_CURVAS_1M", "elevation": float(line["elev"])})
            n += 1
    for line in contours["major"]:
        pts = [(p[0], p[1]) for p in line["pts"]]
        if len(pts) >= 2:
            el = float(line["elev"])
            msp.add_lwpolyline(pts, dxfattribs={"layer": "TER_CURVAS_5M", "elevation": el})
            acc = 0.0
            next_label = 110.0
            for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
                seg = math.hypot(x1 - x0, y1 - y0)
                if acc + seg >= next_label:
                    t = (next_label - acc) / max(seg, 1e-9)
                    lx, ly = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
                    msp.add_text(f"{el:.0f}", dxfattribs={"layer": "TXT_COTAS", "height": 2.0, "insert": (lx, ly, el + 0.4)})
                    next_label += 170.0
                acc += seg
            n += 1
    return n


def add_terrain(msp, dem, cell=4.0):
    X, Y, Z = dem.grid(cell)
    nrows, ncols = Z.shape
    count = 0
    for j in range(nrows - 1):
        for i in range(ncols - 1):
            a = (float(X[j, i]), float(Y[j, i]), float(Z[j, i]))
            b = (float(X[j, i + 1]), float(Y[j, i + 1]), float(Z[j, i + 1]))
            c = (float(X[j + 1, i]), float(Y[j + 1, i]), float(Z[j + 1, i]))
            d = (float(X[j + 1, i + 1]), float(Y[j + 1, i + 1]), float(Z[j + 1, i + 1]))
            msp.add_3dface([a, b, c], dxfattribs={"layer": "TER_TERRENO_MDT"})
            msp.add_3dface([b, d, c], dxfattribs={"layer": "TER_TERRENO_MDT"})
            count += 2
    return count, ncols, nrows


def add_buildings(msp, buildings):
    n_faces = 0
    for b in buildings:
        rings = [b["outer"]] + b.get("holes", [])
        base_rel = b["base_z"]
        top_rel = b["top_z"]
        try:
            verts, tri = triangulate_rings(rings)
        except Exception:
            continue
        if verts is None or tri is None:
            continue
        for ia, ib, ic in tri:
            a = (float(verts[ia, 0]), float(verts[ia, 1]), top_rel)
            bb = (float(verts[ib, 0]), float(verts[ib, 1]), top_rel)
            cc = (float(verts[ic, 0]), float(verts[ic, 1]), top_rel)
            msp.add_3dface([a, bb, cc], dxfattribs={"layer": "EDF_EDIFICIOS"})
            n_faces += 1
        for ring in rings:
            arr = np.asarray(ring, dtype=float)
            for i in range(len(arr)):
                x0, y0 = arr[i]
                x1, y1 = arr[(i + 1) % len(arr)]
                quad = [(float(x0), float(y0), base_rel), (float(x1), float(y1), base_rel),
                        (float(x1), float(y1), top_rel), (float(x0), float(y0), top_rel)]
                msp.add_3dface(quad, dxfattribs={"layer": "EDF_EDIFICIOS"})
                n_faces += 1
    return n_faces


def add_palace(msp):
    d = np.load(PROCESSED / "palace_mesh.npz")
    n_faces = 0
    for key in d.files:
        if not key.startswith("v_"):
            continue
        mat = key[2:]
        V = d[key].astype(np.float64)
        F = d[f"f_{mat}"]
        # visor (x este, y cota, z = -norte) -> UTM (E, N, Z)
        E = V[:, 0] + MODEL_CX
        N = MODEL_CY - V[:, 2]
        Z = V[:, 1]
        for a, b, c in F:
            msp.add_3dface([(float(E[a]), float(N[a]), float(Z[a])),
                            (float(E[b]), float(N[b]), float(Z[b])),
                            (float(E[c]), float(N[c]), float(Z[c]))], dxfattribs={"layer": "EDF_PALACIO"})
            n_faces += 1
    return n_faces


def add_walls(msp, walls):
    n = 0
    for w in walls:
        pts = w["pts"]
        h = float(w["height"])
        for p0, p1 in zip(pts[:-1], pts[1:]):
            quad = [(p0[0], p0[1], p0[2]), (p1[0], p1[1], p1[2]),
                    (p1[0], p1[1], p1[2] + h), (p0[0], p0[1], p0[2] + h)]
            msp.add_3dface(quad, dxfattribs={"layer": "TER_MUROS"})
            n += 1
    return n


def add_roads(msp, roads, steps, tunnels):
    n = 0
    for r in roads:
        layer = "VIA_CALZADAS" if r["kind"] == "road" else "VIA_CAMINOS"
        pts = [(p[0], p[1], p[2]) for p in r["pts"]]
        if len(pts) >= 2:
            msp.add_polyline3d(pts, dxfattribs={"layer": layer})
            n += 1
    for s in steps:
        pts = [(p[0], p[1], p[2]) for p in s["pts"]]
        if len(pts) >= 2:
            msp.add_polyline3d(pts, dxfattribs={"layer": "VIA_ESCALERAS"})
            n += 1
    for t in tunnels:
        pts = [(p[0], p[1], p[2]) for p in t["pts"]]
        if len(pts) >= 2:
            msp.add_polyline3d(pts, dxfattribs={"layer": "VIA_TUNELES"})
            n += 1
    return n


def add_water(msp, vectors, sea):
    n = 0
    for s in vectors["sea"]:
        pts = [(p[0], p[1], sea["level"]) for p in s["outer"]]
        if len(pts) >= 3:
            msp.add_3dface([pts[0]] + pts[1:3], dxfattribs={"layer": "HID_AGUA"}) if len(pts) <= 3 else None
            # contorno y triangulacion en abanico (poligono pequeno)
            msp.add_lwpolyline([(p[0], p[1]) for p in s["outer"]], close=True, dxfattribs={"layer": "HID_AGUA", "elevation": sea["level"]})
            for i in range(1, len(pts) - 1):
                msp.add_3dface([pts[0], pts[i], pts[i + 1]], dxfattribs={"layer": "HID_AGUA"})
            n += 1
    for p in vectors.get("ponds", []):
        msp.add_lwpolyline([(q[0], q[1]) for q in p["outer"]], close=True, dxfattribs={"layer": "HID_AGUA"})
        n += 1
    for c in vectors.get("coastline", []):
        if len(c["pts"]) >= 2:
            msp.add_polyline3d([(p[0], p[1], sea["level"] + 0.02) for p in c["pts"]], dxfattribs={"layer": "HID_AGUA"})
            n += 1
    return n


def add_trees(msp, veg):
    for t in veg["trees"]:
        E = t["x"] + MODEL_CX
        N = MODEL_CY - t["z"]
        msp.add_circle((E, N), float(t["r"]), dxfattribs={"layer": "VEG_ARBOLADO", "elevation": float(t["y"])})


def add_labels(msp, labels):
    for label in labels:
        E = label["x"] + MODEL_CX
        N = MODEL_CY - label["z"]
        h = 2.6 if label.get("important") else 1.9
        msp.add_text(label["name"], dxfattribs={"layer": "TXT_TOPONIMIA", "height": h, "insert": (E, N, float(label["y"]) + 2.0)})


def write_asc(dem, path):
    rows = np.flipud(dem.z)  # ESRI ASCII: primera fila = norte
    half = dem.cell / 2.0
    header = (f"ncols {dem.ncols}\n"
              f"nrows {dem.nrows}\n"
              f"xllcorner {dem.xmin - half:.2f}\n"
              f"yllcorner {dem.ymin - half:.2f}\n"
              f"cellsize {dem.cell:.2f}\n"
              f"NODATA_value -9999\n")
    with open(path, "w", encoding="ascii", newline="\n") as f:
        f.write(header)
        np.savetxt(f, rows, fmt="%.2f")
    return path.stat().st_size


def main():
    t0 = time.time()
    dem = DEM()
    vectors = json.loads((PROCESSED / "vectors.json").read_text(encoding="utf-8"))
    contours = json.loads((PROCESSED / "contours.json").read_text(encoding="utf-8"))
    veg = json.loads((PROCESSED / "vegetation.json").read_text(encoding="utf-8"))
    labels = json.loads((DATA / "labels.json").read_text(encoding="utf-8"))
    sea = json.loads((DATA / "sea.json").read_text(encoding="utf-8"))

    doc = ezdxf.new("R2013", setup=True)
    doc.units = units.M
    doc.header["$INSUNITS"] = 6
    doc.header["$MEASUREMENT"] = 1
    doc.header["$LUNITS"] = 2
    doc.header["$LUPREC"] = 2
    doc.header["$PROJECTNAME"] = "Miramar 3D - Entorno del Palacio de Miramar (Donostia)"
    doc.header["$EXTMIN"] = (dem.xmin, dem.ymin, float(dem.z.min()) - 2)
    doc.header["$EXTMAX"] = (dem.xmax, dem.ymax, float(dem.z.max()) + 55)

    for name, color, lw, desc in LAYER_DEFS:
        if name not in doc.layers:
            layer = doc.layers.add(name, color=color, lineweight=lw)
        else:
            layer = doc.layers.get(name)
            layer.color = color
        layer.description = desc
    msp = doc.modelspace()

    print("Generando TIN 4 m...")
    n_faces, nc, nr = add_terrain(msp, dem, 4.0)
    print(f"  TIN: {nc}x{nr} nodos, {n_faces:,} caras 3DFACE")
    n_cont = add_contours(msp, contours)
    print(f"  curvas: {n_cont} polilineas")
    n_pal = add_palace(msp)
    print(f"  palacio: {n_pal:,} caras 3DFACE")
    n_edi = add_buildings(msp, vectors["buildings"])
    print(f"  edificios contexto: {len(vectors['buildings'])} volumenes, {n_edi:,} caras")
    n_mur = add_walls(msp, vectors["walls"])
    print(f"  muros: {n_mur:,} caras")
    n_via = add_roads(msp, vectors["roads"], vectors["steps"], vectors["tunnels"])
    print(f"  viario: {n_via} ejes")
    n_hid = add_water(msp, vectors, sea)
    print(f"  agua: {n_hid} elementos")
    add_trees(msp, veg)
    print(f"  arbolado: {len(veg['trees'])} circulos")
    add_labels(msp, labels)
    print(f"  toponimia: {len(labels)} etiquetas")

    # borde del modelo
    x0, y0, x1, y1 = dem.xmin, dem.ymin, dem.xmax, dem.ymax
    msp.add_polyline3d([(x0, y0, float(dem.at(x0, y0))), (x1, y0, float(dem.at(x1, y0))),
                        (x1, y1, float(dem.at(x1, y1))), (x0, y1, float(dem.at(x0, y1))), (x0, y0, float(dem.at(x0, y0)))],
                       dxfattribs={"layer": "LIM_BORDE"}, close=True)
    # norte
    nx, ny = x0 + 36, y1 - 70
    msp.add_line((nx, ny, 0), (nx, ny + 42, 0), dxfattribs={"layer": "LIM_BORDE"})
    msp.add_line((nx, ny + 42, 0), (nx - 7, ny + 26, 0), dxfattribs={"layer": "LIM_BORDE"})
    msp.add_line((nx, ny + 42, 0), (nx + 7, ny + 26, 0), dxfattribs={"layer": "LIM_BORDE"})
    msp.add_text("N", dxfattribs={"layer": "TXT_COTAS", "height": 7.0, "insert": (nx - 3.0, ny + 45, 0)})

    # etiquetas de coordenadas de esquina
    for i, (xx, yy) in enumerate(((x0, y0), (x1, y0), (x1, y1), (x0, y1))):
        msp.add_text(f"E {xx:.0f}  N {yy:.0f}", dxfattribs={"layer": "TXT_COTAS", "height": 3.0, "insert": (xx + 4, yy + 4, float(dem.at(xx, yy)) + 3)})

    try:
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        doc.set_modelspace_vport(height=1150, center=(cx, cy))
    except Exception:
        pass

    auditor = doc.audit()
    print(f"  auditoria DXF: {len(auditor.errors)} errores, {len(auditor.fixes)} correcciones")
    if auditor.errors:
        for e in auditor.errors[:10]:
            print("   ", e)

    dxf_path = CAD_DIR / "miramar_entorno.dxf"
    doc.saveas(dxf_path, encoding="utf-8")
    print(f"DXF: {dxf_path} ({dxf_path.stat().st_size / 1024 / 1024:.1f} MB) en {time.time() - t0:.1f}s")

    asc_path = CAD_DIR / "miramar_mdt_2m.asc"
    asc_size = write_asc(dem, asc_path)
    print(f"MDT ASC 2 m: {asc_path} ({asc_size / 1024 / 1024:.2f} MB)")

    for p in (dxf_path, asc_path):
        shutil.copyfile(p, PUBLIC_CAD / p.name)
    print("Copias en viewer/public/cad listas.")


if __name__ == "__main__":
    main()
