#!/usr/bin/env python
"""Genera la escena GLB completa: terreno, mar, palacio, edificios y arbolado.

Salidas:
  cad/miramar_entorno.glb
  viewer/public/cad/miramar_entorno.glb

Uso:  .venv\\Scripts\\python scripts\\build_full_glb.py
"""
from __future__ import annotations

import json
import math
import time
import zlib
from pathlib import Path

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

from geo_utils import CENTER_UTM, DEM, PROCESSED, ROOT

CAD_DIR = ROOT / "cad"
PUBLIC_CAD = ROOT / "viewer" / "public" / "cad"
DATA = ROOT / "viewer" / "public" / "data"
for d in (CAD_DIR, PUBLIC_CAD, DATA):
    d.mkdir(parents=True, exist_ok=True)

CX, CY = CENTER_UTM


def hex_lin(h):
    h = h.lstrip("#")
    rgb = np.array([int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)])
    # sRGB -> lineal
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def to_rgba8(colors_lin, alpha=255):
    c = np.clip(colors_lin, 0, 1)
    out = np.zeros((len(c), 4), dtype=np.uint8)
    out[:, :3] = (c * 255.0 + 0.5).astype(np.uint8)
    out[:, 3] = alpha
    return out


def build_terrain_mesh(dem, landcover, step=2):
    """Malla 4 m (step=2 sobre 2 m) con colores de relieve analogos al visor."""
    idx_i = np.arange(0, dem.ncols, step)
    idx_j = np.arange(0, dem.nrows, step)
    xs = dem.xmin + idx_i * dem.cell
    ys = dem.ymin + idx_j * dem.cell
    X, Y = np.meshgrid(xs, ys)
    Z = dem.at(X, Y)
    nr, nc = Z.shape
    verts = np.column_stack([(X - CX).ravel(), Z.ravel(), -(Y - CY).ravel()]).astype(np.float64)
    # colores
    col_urban = hex_lin("#aeb59f"); col_park = hex_lin("#82a66b"); col_wood = hex_lin("#406c4d")
    col_scrub = hex_lin("#96997b"); col_beach = hex_lin("#e3d1a8"); col_sport = hex_lin("#8b9d6c")
    col_cem = hex_lin("#779171"); col_hl = hex_lin("#d6c7a3"); col_rock = hex_lin("#918a7a")
    by_class = {1: col_urban, 2: col_park, 3: col_wood, 4: col_scrub, 5: col_beach, 6: col_sport, 7: col_cem}
    # gradientes para pendiente
    gy, gx = np.gradient(Z, 4.0)
    slope = np.hypot(gx, gy) * 100.0
    lc2 = landcover.reshape(dem.nrows, dem.ncols)
    cols = np.zeros((nr * nc, 3), dtype=np.float64)
    for j in range(nr):
        for i in range(nc):
            k = j * nc + i
            j2 = min(dem.nrows - 1, idx_j[j]); i2 = min(dem.ncols - 1, idx_i[i])
            lc = int(lc2[j2, i2])
            h = float(Z[j, i]); s = float(slope[j, i])
            base = by_class.get(lc, col_urban)
            t = min(1.0, max(0.0, (h - 0.8) / 76.8))
            lift = (0.015 + 0.07 * t) if lc == 3 else (0.02 + 0.16 * t)
            c = base * (1 - lift) + col_hl * lift
            if s > 26 and lc not in (3, 2, 5):
                kk = min(0.46, (s - 26) / 42)
                c = c * (1 - kk) + col_rock * kk
            hsh = (math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1.0
            c = c * (0.94 + 0.12 * hsh)
            cols[k] = c
    faces = []
    for j in range(nr - 1):
        for i in range(nc - 1):
            a = j * nc + i; b = a + 1; c = a + nc; d = c + 1
            faces.append((a, b, c)); faces.append((b, d, c))
    faces = np.asarray(faces, dtype=np.int64)
    rgba = to_rgba8(cols, 255)
    mesh = trimesh.Trimesh(vertices=verts, faces=faces, vertex_colors=rgba, process=False, validate=False)
    return mesh


def build_sea_mesh(sea):
    verts = np.array([[v[0], sea["level"], v[1]] for v in sea["vertices"]], dtype=np.float64)
    faces = np.asarray(sea["triangles"], dtype=np.int64)
    mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False, validate=False)
    try:
        mat = PBRMaterial(name="mar", baseColorFactor=[0.09, 0.28, 0.34, 0.88], metallicFactor=0.0, roughnessFactor=0.28, doubleSided=True, alphaMode="BLEND")
    except Exception:
        mat = PBRMaterial(name="mar", baseColorFactor=[0.09, 0.28, 0.34, 0.88], metallicFactor=0.0, roughnessFactor=0.28, doubleSided=True)
    mesh.visual = trimesh.visual.TextureVisuals(material=mat)
    return mesh


def _push_tri(verts, faces, colors, a, b, c, col):
    base = len(verts)
    verts.extend([a, b, c])
    faces.append((base, base + 1, base + 2))
    colors.extend([col, col, col])


def _add_icosa(verts, faces, colors, center, radius, col, scale_y=1.0):
    t = (1.0 + math.sqrt(5.0)) / 2.0
    ico = np.array([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
                    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]], dtype=np.float64)
    ico /= np.linalg.norm(ico[0])
    ico_f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6),
             (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    c = np.asarray(center, dtype=np.float64)
    pts = ico * radius
    pts[:, 1] *= scale_y
    pts += c
    base = len(verts)
    verts.extend(pts.tolist())
    for a, b, d in ico_f:
        faces.append((base + a, base + b, base + d))
        colors.extend([col, col, col])


def _add_cone(verts, faces, colors, cx, base_y, cz, radius, height, sides, col):
    ring = []
    for k in range(sides):
        ang = 2 * math.pi * k / sides
        ring.append((cx + radius * math.cos(ang), base_y, cz + radius * math.sin(ang)))
    apex = (cx, base_y + height, cz)
    center = (cx, base_y, cz)
    for k in range(sides):
        a = ring[k]; b = ring[(k + 1) % sides]
        _push_tri(verts, faces, colors, a, b, apex, col)
        _push_tri(verts, faces, colors, b, a, center, col)


def _add_trunk(verts, faces, colors, cx, base_y, cz, radius, height, col, sides=6):
    for k in range(sides):
        a0 = 2 * math.pi * k / sides; a1 = 2 * math.pi * (k + 1) / sides
        p0 = (cx + radius * math.cos(a0), base_y, cz + radius * math.sin(a0))
        p1 = (cx + radius * math.cos(a1), base_y, cz + radius * math.sin(a1))
        q0 = (p0[0], base_y + height, p0[2]); q1 = (p1[0], base_y + height, p1[2])
        base = len(verts)
        verts.extend([p0, p1, q1, q0])
        faces.append((base, base + 1, base + 2)); faces.append((base, base + 2, base + 3))
        colors.extend([col, col, col, col])


def build_trees_mesh(veg):
    verts, faces, colors = [], [], []
    palette = [hex_lin(c) for c in veg["palette"]]
    trunk_col = hex_lin("#59412e")
    for t in veg["trees"]:
        x, y, z = t["x"], t["y"], t["z"]
        h, r = t["h"], t["r"]
        shade = palette[int(t.get("shade", 0)) % len(palette)]
        if t["type"] == "conifer":
            tr = (0.16 + 0.014 * h) * 0.85
            _add_trunk(verts, faces, colors, x, y, z, tr, h * 0.46, trunk_col)
            for rf, hf, basef in ((0.92, 0.50, 0.22), (0.66, 0.44, 0.46), (0.42, 0.36, 0.68)):
                _add_cone(verts, faces, colors, x, y + h * basef, z, r * rf, h * hf, 8, shade * 0.9)
        else:
            tr = 0.16 + 0.014 * h
            _add_trunk(verts, faces, colors, x, y, z, tr, h * 0.56, trunk_col)
            cy = y + h * 0.66
            _add_icosa(verts, faces, colors, (x, cy, z), r * 0.65, shade, 0.95)
            _add_icosa(verts, faces, colors, (x - r * 0.36, y + h * 0.55, z + r * 0.10), r * 0.48, shade * 0.92, 0.95)
            _add_icosa(verts, faces, colors, (x + r * 0.36, y + h * 0.58, z - r * 0.12), r * 0.50, shade * 1.05, 0.95)
            _add_icosa(verts, faces, colors, (x + r * 0.04, y + h * 0.86, z + r * 0.05), r * 0.40, shade * 1.08, 0.95)
    mesh = trimesh.Trimesh(vertices=np.asarray(verts), faces=np.asarray(faces), vertex_colors=to_rgba8(np.asarray(colors), 255), process=False, validate=False)
    return mesh


def main():
    t0 = time.time()
    dem = DEM()
    terrain_json = json.loads((DATA / "terrain.json").read_text(encoding="utf-8"))
    sea = json.loads((DATA / "sea.json").read_text(encoding="utf-8"))
    veg = json.loads((DATA / "vegetation.json").read_text(encoding="utf-8"))
    lc = np.frombuffer(terrain_json["landcover"].encode("ascii"), dtype=np.uint8) - 48

    scene = trimesh.Scene()
    print("Malla de terreno 4 m...")
    tmesh = build_terrain_mesh(dem, lc, step=2)
    scene.add_geometry(tmesh, node_name="terreno", geom_name="terreno")
    print("  ", len(tmesh.vertices), "vertices,", len(tmesh.faces), "triangulos")

    print("Arbolado...")
    tree_mesh = build_trees_mesh(veg)
    scene.add_geometry(tree_mesh, node_name="arbolado", geom_name="arbolado")
    print("  ", len(tree_mesh.vertices), "vertices,", len(tree_mesh.faces), "triangulos")

    print("Mar...")
    scene.add_geometry(build_sea_mesh(sea), node_name="mar", geom_name="mar")

    # incorporar palacio y edificios ya generados
    for fn in ("palace.glb", "buildings.glb"):
        p = DATA / fn
        if not p.exists():
            print("  falta", p, "- ejecuta antes build_glb.py")
            continue
        s = trimesh.load(str(p), force="scene")
        for name, geom in s.geometry.items():
            scene.add_geometry(geom, node_name=name, geom_name=name)
        print("  ", fn, "->", len(s.geometry), "geometrias")

    data = scene.export(file_type="glb")
    out = CAD_DIR / "miramar_entorno.glb"
    out.write_bytes(data)
    (PUBLIC_CAD / "miramar_entorno.glb").write_bytes(data)
    print(f"GLB completo: {out} ({len(data) / 1024 / 1024:.1f} MB) en {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
