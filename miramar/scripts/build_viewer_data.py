#!/usr/bin/env python
"""Genera todos los datos del visor web (Three.js) de Miramar 3D.

Entradas: data/processed/{dem.npz, vectors.json, contours.json, vegetation.json,
          lidar_sample.npz, lidar_stats.json, palace.json} y data/raw/ortho_miramar.jpg
Salidas:  viewer/public/data/{meta.json, terrain.json, layers.json, sea.json,
          labels.json, contours.json, vegetation.json, lidar.json, ortho.jpg,
          palace.json, palace.glb, buildings.glb, ...}

Uso:  .venv\\Scripts\\python scripts\\build_viewer_data.py
"""
from __future__ import annotations

import json
import math
import shutil
import time
from pathlib import Path

import numpy as np
from scipy.spatial import Delaunay
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from geo_utils import BBOX_UTM, CENTER_UTM, DEM, PALACE_UTM, PROCESSED, RAW, ROOT, utm_to_lonlat

OUT = ROOT / "viewer" / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)
SEA_LEVEL = 1.30
ORTHO_PAD = 12.0

LC_CODE = {"beach": 5, "wood": 3, "forest": 3, "scrub": 4, "rock": 4, "grass": 2, "meadow": 2,
           "park": 2, "garden": 2, "pitch": 6, "playground": 6, "cemetery": 7}


def write_json(name, obj, compact=False):
    path = OUT / name
    if compact:
        path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        path.write_text(json.dumps(obj, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"  {name:18s} {path.stat().st_size / 1024:8.0f} kB")
    return path


def build_landcover(dem, xmin, ymin, xmax, ymax, vectors):
    ncols, nrows, cell = dem.ncols, dem.nrows, dem.cell
    X, Y = np.meshgrid(xmin + np.arange(ncols) * cell, ymin + np.arange(nrows) * cell)
    lc = np.ones(nrows * ncols, dtype=np.uint8)  # 1 = urbano / fondo
    polys = sorted(vectors["landcover_polys"], key=lambda p: p["priority"])
    for p in polys:
        code = LC_CODE.get(p["kind"])
        if code is None:
            continue
        try:
            poly = Polygon(p["outer"], p.get("holes", []))
            if not poly.is_valid:
                poly = poly.buffer(0)
            if poly.is_empty:
                continue
            mask = contains_xy(poly, X.ravel(), Y.ravel())
            lc[mask] = code
        except Exception:
            continue
    return lc.reshape(nrows, ncols)


def build_sea(vectors, cx, cy, dem):
    sea_polys = []
    for s in vectors.get("sea", []):
        try:
            poly = Polygon(s["outer"], s.get("holes", []))
            if not poly.is_valid:
                poly = poly.buffer(0)
            if poly.geom_type == "MultiPolygon":
                sea_polys.extend(list(poly.geoms))
            elif not poly.is_empty:
                sea_polys.append(poly)
        except Exception:
            continue
    if not sea_polys:
        print("  Aviso: no hay poligono de mar")
        return {"level": SEA_LEVEL, "vertices": [], "shore": [], "triangles": []}
    sea = unary_union(sea_polys)
    boundary = sea.boundary
    # puntos de contorno densificados
    pts = []
    for ring in [sea.exterior] + list(sea.interiors):
        line = LineString(ring.coords)
        L = line.length
        n = max(8, int(L / 4.0))
        for i in range(n):
            p = line.interpolate(i * L / n)
            pts.append((p.x, p.y))
    # malla interior de 8 m
    xmin, ymin, xmax, ymax = sea.bounds
    x = math.floor(xmin / 8) * 8
    while x < xmax:
        y = math.floor(ymin / 8) * 8
        while y < ymax:
            p = Point(x, y)
            if sea.contains(p) and boundary.distance(p) > 3.0:
                pts.append((x, y))
            y += 8
        x += 8
    pts = np.asarray(pts, dtype=np.float64)
    if len(pts) < 4:
        return {"level": SEA_LEVEL, "vertices": [], "shore": [], "triangles": []}
    tri = Delaunay(pts)
    # linea de costa OSM para el gradiente de profundidad
    coast_lines = []
    for c in vectors.get("coastline", []):
        if len(c["pts"]) >= 2:
            coast_lines.append(LineString(c["pts"]))
    coast = unary_union(coast_lines) if coast_lines else boundary
    coast = coast.buffer(0.5)
    simp = tri.simplices
    cent = pts[simp].mean(axis=1)
    inside = contains_xy(sea, cent[:, 0], cent[:, 1])
    keep = simp[inside]
    used = np.unique(keep)
    remap = -np.ones(len(pts), dtype=np.int64)
    remap[used] = np.arange(len(used))
    verts = pts[used]
    # distancia a la costa (0 en la orilla, 1 mar adentro)
    dist = np.array([coast.distance(Point(p[0], p[1])) for p in verts], dtype=np.float64)
    shore = np.clip(dist / 55.0, 0.0, 1.0)
    shore = np.sqrt(shore)
    vx = np.round(verts[:, 0] - cx, 2)
    vz = np.round(-(verts[:, 1] - cy), 2)
    triangles = remap[keep].astype(int)
    # asegurar orientacion (alzado visto desde arriba): normal hacia +y
    for i in range(len(triangles)):
        a, b, c = triangles[i]
        ax, az = vx[a], vz[a]; bx, bz = vx[b], vz[b]; cx_, cz_ = vx[c], vz[c]
        # en visor x=east, z=-north; normal y = cross(edge1, edge2) con y up; usar (z2-z1)*(x3-x1)-...
        cross = (bz - az) * (cx_ - ax) - (bx - ax) * (cz_ - az)
        if cross < 0:
            triangles[i] = [a, c, b]
    print(f"  Mar: {len(verts)} vertices, {len(triangles)} triangulos, malla Delaunay")
    return {
        "level": SEA_LEVEL,
        "vertices": [[float(vx[i]), float(vz[i])] for i in range(len(vx))],
        "shore": [round(float(s), 3) for s in shore],
        "triangles": triangles.tolist(),
        "bbox_utm": [float(verts[:, 0].min()), float(verts[:, 1].min()), float(verts[:, 0].max()), float(verts[:, 1].max())],
    }


def make_labels(vectors, palace_meta, cx, cy):
    labels = []
    # --- hitos principales: coordenadas directas en UTM ---
    # coordenadas del palacio en su marco local (u, v) -> UTM
    ang = math.radians(-28.4)
    ux, uy = math.cos(ang), math.sin(ang)
    vx, vy = -uy, ux
    cE, cN = 581228.957, 4796242.909

    def pal_xy(u, v):
        return cE + u * ux + v * vx, cN + u * uy + v * vy

    pal_E, pal_N = pal_xy(0.0, 2.0)
    tow_E, tow_N = pal_xy(-42.35, 14.0)
    fixed = [
        ("Palacio de Miramar", "palace", pal_E, pal_N, 43.6, 1),
        ("Torre del Palacio", "tower", tow_E, tow_N, 52.0, 0),
        ("Parque de Miramar", "park", 581132.0, 4796262.0, 29.0, 1),
        ("Playa de Ondarreta", "beach", 580940.0, 4796478.0, 4.2, 1),
        ("Playa de La Concha", "beach", 581505.0, 4796345.0, 4.2, 1),
        ("Bahía de La Concha", "sea", 581300.0, 4796740.0, 2.4, 1),
        ("Real Club de Tenis", "club", 580845.0, 4796590.0, 10.0, 1),
        ("Parroquia de San Sebastián Mártir", "church", 581067.0, 4796192.0, 21.0, 0),
        ("Antiguo", "district", 580980.0, 4796040.0, 14.0, 0),
        ("Miraconcha", "district", 581470.0, 4796350.0, 14.0, 0),
        ("Paseo de Ondarreta", "park", 580865.0, 4796435.0, 10.0, 0),
        ("Loretopea", "cliff", 581267.0, 4796374.0, 8.0, 0),
    ]
    seen = set()
    for name, typ, E, N, y, important in fixed:
        labels.append({"name": name, "type": typ, "x": round(E - cx, 1), "z": round(-(N - cy), 1), "y": round(y, 1), "important": bool(important)})
        seen.add(name)
    # --- POIs de OSM relevantes (evitar bares, bancos, farmacias, etc.) ---
    keep_kinds = {"leisure=park", "leisure=playground", "tourism=artwork", "tourism=information", "tourism=hotel",
                  "historic=monument", "historic=memorial", "amenity=place_of_worship", "natural=beach", "natural=cliff",
                  "man_made=tunnel", "amenity=university"}
    for p in vectors.get("pois", []):
        if p["name"] in seen or p["kind"] not in keep_kinds:
            continue
        typ = p["kind"].split("=", 1)[-1]
        labels.append({"name": p["name"], "type": typ, "x": round(p["x"] - cx, 1), "z": round(-(p["y"] - cy), 1), "y": round(p["z"] + 3.0, 1), "important": False})
        seen.add(p["name"])
    return labels


def main():
    t0 = time.time()
    dem = DEM()
    vectors = json.loads((PROCESSED / "vectors.json").read_text(encoding="utf-8"))
    veg = json.loads((PROCESSED / "vegetation.json").read_text(encoding="utf-8"))
    palace_meta = json.loads((PROCESSED / "palace.json").read_text(encoding="utf-8"))
    lstats = json.loads((PROCESSED / "lidar_stats.json").read_text(encoding="utf-8"))
    contours = json.loads((PROCESSED / "contours.json").read_text(encoding="utf-8"))
    cx, cy = CENTER_UTM
    xmin, ymin, xmax, ymax = dem.xmin, dem.ymin, dem.xmax, dem.ymax
    print("Generando datos del visor...")

    # ---------- terreno + coberturas ----------
    lc = build_landcover(dem, xmin, ymin, xmax, ymax, vectors)
    # comprimir landcover como texto: un caracter por nodo (0-9)
    lc_str = "".join(chr(48 + int(v)) for v in lc.ravel())
    terrain = {
        "ncols": dem.ncols,
        "nrows": dem.nrows,
        "cell": dem.cell,
        "xmin": xmin,
        "ymin": ymin,
        "heights": [round(float(v), 2) for v in dem.z.ravel()],
        "landcover": lc_str,
        "ortho_bbox": [xmin - ORTHO_PAD, ymin - ORTHO_PAD, xmax + ORTHO_PAD, ymax + ORTHO_PAD],
    }
    write_json("terrain.json", terrain, compact=True)

    # ---------- contornos, vegetacion, palacio, orto, glb ----------
    shutil.copyfile(PROCESSED / "contours.json", OUT / "contours.json")
    shutil.copyfile(PROCESSED / "vegetation.json", OUT / "vegetation.json")
    shutil.copyfile(PROCESSED / "palace.json", OUT / "palace.json")
    ortho_src = RAW / "ortho_miramar.jpg"
    if ortho_src.exists():
        shutil.copyfile(ortho_src, OUT / "ortho.jpg")
    print(f"  {'ortho.jpg':18s} {(OUT / 'ortho.jpg').stat().st_size / 1024 if (OUT / 'ortho.jpg').exists() else 0:8.0f} kB")

    # ---------- mar ----------
    sea = build_sea(vectors, cx, cy, dem)
    write_json("sea.json", sea, compact=True)

    # ---------- capas vectoriales ----------
    layers = {
        "roads": vectors["roads"],
        "steps": vectors["steps"],
        "walls": vectors["walls"],
        "tunnels": vectors["tunnels"],
        "ponds": vectors["ponds"],
        "coastline": vectors["coastline"],
        "sea_ring": vectors["sea"],
    }
    write_json("layers.json", layers, compact=True)

    # ---------- etiquetas ----------
    labels = make_labels(vectors, palace_meta, cx, cy)
    write_json("labels.json", labels)

    # ---------- nube LiDAR de trabajo ----------
    pts = np.load(PROCESSED / "lidar_sample.npz")["points"]
    lidar = {
        "points": [[round(float(p[0] - cx), 1), round(float(p[2]), 1), round(float(-(p[1] - cy)), 1), int(p[3])] for p in pts],
        "classes": {"2": "suelo", "3": "vegetacion baja", "4": "vegetacion media", "5": "vegetacion alta", "6": "edificacion", "1": "otros"},
    }
    write_json("lidar.json", lidar, compact=True)

    # ---------- vistas de camara (coordenadas del visor: x este, y cota, z = -norte) ----------
    # posiciones en UTM -> visor
    def W(E, N, z):
        return [round(E - cx, 1), round(z, 1), round(-(N - cy), 1)]

    views = {
        "overview": {"camera": W(581590, 4795720, 300), "target": W(581205, 4796345, 32)},
        "palace": {"camera": W(581280, 4796388, 78), "target": W(581215, 4796246, 37)},
        "palace_park": {"camera": W(581380, 4795860, 125), "target": W(581240, 4796245, 42)},
        "gardens": {"camera": W(581405, 4796450, 47), "target": W(581245, 4796325, 29)},
        "bay": {"camera": W(580900, 4796810, 92), "target": W(581255, 4796230, 35)},
        "top": {"camera": W(581220, 4796360, 1080), "target": W(581220, 4796359.9, 20)},
    }

    # ---------- meta ----------
    lon, lat = utm_to_lonlat(cx, cy)
    z = dem.z
    stats = {
        "min_z": round(float(z.min()), 2),
        "max_z": round(float(z.max()), 2),
        "min_land_z": round(float(lstats["min_z_raw"]), 2),
        "relief": round(float(z.max() - z.min()), 2),
        "area_ha": round(float(lstats["area_ha"]), 1),
        "mean_slope": round(float(lstats["mean_slope_pct"]), 2),
        "median_slope": round(float(lstats["median_slope_pct"]), 2),
        "p90_slope": round(float(lstats["p90_slope_pct"]), 2),
        "max_slope": round(float(lstats["max_slope_pct"]), 2),
        "lidar_points_total": int(lstats["lidar_points_in_bbox"]),
        "lidar_points_tiles": int(lstats["lidar_points_tile"]),
        "lidar_points_used": int(lstats["lidar_working_points"]),
        "lidar_dem_coverage": round(float(lstats["dem_valid_coverage_pct"]), 1),
        "n_buildings": len(vectors["buildings"]),
        "n_palace_triangles": int(palace_meta["stats"]["triangles"]),
        "n_palace_vertices": int(palace_meta["stats"]["vertices"]),
        "n_trees": int(veg["count"]),
        "n_roads": sum(1 for r in vectors["roads"] if r["kind"] == "road"),
        "n_paths": sum(1 for r in vectors["roads"] if r["kind"] == "path"),
        "n_steps": len(vectors["steps"]),
        "n_walls": len(vectors["walls"]),
        "n_tunnels": len(vectors["tunnels"]),
        "n_labels": len(labels),
        "sea_area_ha": round(sum(Polygon(s["outer"], s.get("holes", [])).area for s in vectors["sea"]) / 1e4, 1),
    }
    meta = {
        "title": "Miramar 3D",
        "subtitle": "Entorno del Palacio de Miramar · Donostia / San Sebastián",
        "created": time.strftime("%Y-%m-%d"),
        "center_utm": [round(cx, 2), round(cy, 2)],
        "z_ref": 0.0,
        "sea_level": SEA_LEVEL,
        "crs": "EPSG:25830 · ETRS89 / UTM 30N",
        "vertical_datum": "EGM08-REDNAP (LiDAR 2017)",
        "extent_utm": {"xmin": xmin, "ymin": ymin, "xmax": xmax, "ymax": ymax, "width": xmax - xmin, "height": ymax - ymin},
        "center_wgs84": [round(lon, 6), round(lat, 6)],
        "ortho_bbox": [xmin - ORTHO_PAD, ymin - ORTHO_PAD, xmax + ORTHO_PAD, ymax + ORTHO_PAD],
        "stats": stats,
        "views": views,
        "palace": {
            "name": palace_meta["name"],
            "angle_deg": palace_meta["frame"]["angle_deg"],
            "ground_z": palace_meta["frame"]["ground_z"],
            "landmarks_viewer": palace_meta.get("landmarks_viewer", {}),
        },
        "sources": [
            {"name": "LiDAR 2017 · GeoEuskadi / b5m (Gobierno Vasco)", "use": "MDT 2 m, alturas de cubiertas y arbolado"},
            {"name": "OpenStreetMap (ODbL)", "use": "Edificios, palacio, viario, caminos, costas, parques y toponimia"},
            {"name": "Ortofoto 2025 · b5m / Diputación Foral de Gipuzkoa", "use": "Textura del terreno en modo Ortofoto"},
            {"name": "Elaboración propia", "use": "Modelo arquitectónico del palacio, modelo digital, CAD y visor"},
        ],
        "files": {
            "cad_dxf": "/cad/miramar_entorno.dxf",
            "cad_3dm": "/cad/miramar_entorno.3dm",
            "dem_asc": "/cad/miramar_mdt_2m.asc",
            "glb": "/cad/miramar_entorno.glb",
            "glb_construido": "/cad/miramar_entorno_construido.glb",
            "palace_glb": "/data/palace.glb",
            "ortho": "/data/ortho.jpg",
        },
    }
    write_json("meta.json", meta)
    print(f"Listo en {time.time() - t0:.1f}s | estadisticas: {json.dumps(stats, ensure_ascii=False)}")


if __name__ == "__main__":
    main()
