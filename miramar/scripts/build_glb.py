#!/usr/bin/env python
"""Genera los GLB del visor: palacio detallado y edificios de contexto.

Salidas:
  viewer/public/data/palace.glb
  viewer/public/data/buildings.glb
  viewer/public/cad/miramar_entorno.glb  (copia descargable del entorno construido)
  cad/miramar_entorno.glb

Uso:  .venv\\Scripts\\python scripts\\build_glb.py
"""
from __future__ import annotations

import json
import math
import shutil
import time
import zlib
from pathlib import Path

import mapbox_earcut as earcut
import numpy as np
import trimesh
from shapely.geometry import Polygon
from trimesh.visual.material import PBRMaterial

from geo_utils import BBOX_UTM, CENTER_UTM, DEM, PROCESSED, ROOT

OUT_DATA = ROOT / "viewer" / "public" / "data"
OUT_CAD_PUBLIC = ROOT / "viewer" / "public" / "cad"
CAD_DIR = ROOT / "cad"
for d in (OUT_DATA, OUT_CAD_PUBLIC, CAD_DIR):
    d.mkdir(parents=True, exist_ok=True)

MODEL_CX, MODEL_CY = CENTER_UTM

WALL_COLORS = ["#d8c3a5", "#cfb290", "#e3d5bf", "#c9b6a0", "#d9b999", "#bea88f", "#e6d8c2", "#c4ad93", "#d3c2a8"]
ROOF_COLORS = ["#a46348", "#8e5a46", "#986f58", "#7e6559", "#a87c62", "#75645d", "#9b5b43"]
SPECIAL_WALL = {"church": "#cbbfa8", "public": "#d6c7ab", "hotel": "#d9c7af", "school": "#d8c7aa"}


def hex_to_rgba(h, alpha=1.0):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (r, g, b, alpha)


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


class Buckets:
    def __init__(self):
        self.v = {}
        self.f = {}

    def add_quad(self, mat, a, b, c, d):
        bkt_v = self.v.setdefault(mat, [])
        bkt_f = self.f.setdefault(mat, [])
        base = len(bkt_v)
        bkt_v.extend((tuple(a), tuple(b), tuple(c), tuple(d)))
        bkt_f.append((base, base + 1, base + 2))
        bkt_f.append((base, base + 2, base + 3))

    def add_tri(self, mat, a, b, c):
        bkt_v = self.v.setdefault(mat, [])
        bkt_f = self.f.setdefault(mat, [])
        base = len(bkt_v)
        bkt_v.extend((tuple(a), tuple(b), tuple(c)))
        bkt_f.append((base, base + 1, base + 2))


def export_glb(vertices_by_mat, faces_by_mat, materials, out_path, node_prefix="mesh"):
    scene = trimesh.Scene()
    for name, verts in vertices_by_mat.items():
        faces = faces_by_mat.get(name)
        if faces is None or len(verts) == 0 or len(faces) == 0:
            continue
        mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int32),
                               process=False, validate=False)
        mspec = materials[name]
        mat = PBRMaterial(
            name=name,
            baseColorFactor=hex_to_rgba(mspec["color"]),
            metallicFactor=float(mspec.get("metallic", 0.0)),
            roughnessFactor=float(mspec.get("roughness", 0.9)),
            doubleSided=True,
        )
        mesh.visual = trimesh.visual.TextureVisuals(material=mat)
        scene.add_geometry(mesh, node_name=f"{node_prefix}_{name}", geom_name=f"{node_prefix}_{name}")
    data = scene.export(file_type="glb")
    Path(out_path).write_bytes(data)
    return len(data)


def build_palace_glb():
    meta = json.loads((PROCESSED / "palace.json").read_text(encoding="utf-8"))
    d = np.load(PROCESSED / "palace_mesh.npz")
    mats = {k: {"color": v["color"], "roughness": v["roughness"], "metallic": v["metallic"]} for k, v in meta["materials"].items()}
    verts, faces = {}, {}
    for name in mats:
        vk, fk = f"v_{name}", f"f_{name}"
        if vk in d:
            verts[name] = d[vk]
            faces[name] = d[fk]
    size = export_glb(verts, faces, mats, OUT_DATA / "palace.glb", "palace")
    print(f"palace.glb: {size / 1024:.0f} kB")
    return size


def build_buildings_glb():
    vectors = json.loads((PROCESSED / "vectors.json").read_text(encoding="utf-8"))
    buckets = Buckets()
    ok = 0
    for b in vectors["buildings"]:
        try:
            rings = [b["outer"]] + b.get("holes", [])
            verts, tri = triangulate_rings(rings)
            if verts is None or tri is None or len(tri) == 0:
                continue
            seed = zlib.crc32(b["id"].encode("utf-8"))
            btype = b.get("building", "yes")
            wall_color = SPECIAL_WALL.get(btype, WALL_COLORS[seed % len(WALL_COLORS)])
            roof_color = ROOF_COLORS[(seed // 7) % len(ROOF_COLORS)]
            wall_key = "wall_" + wall_color.lstrip("#")
            roof_key = "roof_" + roof_color.lstrip("#")
            base_rel = b["base_z"]
            top_rel = b["top_z"]
            roof_rise = float(b.get("roof_rise", 0.0))
            wall_top = top_rel
            gable_ok = False
            gable_geom = None

            def W(e, n, z):
                return (float(e - MODEL_CX), float(z), float(-(n - MODEL_CY)))

            if b.get("roof_type") == "gable" and roof_rise > 0.5:
                poly = Polygon(b["outer"], b.get("holes", []))
                mrr = poly.minimum_rotated_rectangle
                if mrr.geom_type == "Polygon" and poly.area / max(1e-6, mrr.area) >= 0.48:
                    corners = np.asarray(mrr.exterior.coords)[:4]
                    e0 = corners[1] - corners[0]
                    e1 = corners[2] - corners[1]
                    long_v = corners[1] - corners[0] if np.linalg.norm(e0) >= np.linalg.norm(e1) else corners[2] - corners[1]
                    L = float(np.linalg.norm(long_v))
                    if L > 1e-6:
                        ux, uy = long_v / L
                        vx, vy = -uy, ux
                        P = np.asarray(b["outer"], dtype=np.float64)
                        pu = P @ np.array([ux, uy])
                        pv = P @ np.array([vx, vy])
                        u0, u1 = float(pu.min()) - 0.45, float(pu.max()) + 0.45
                        v0, v1 = float(pv.min()) - 0.45, float(pv.max()) + 0.45
                        vm = (v0 + v1) / 2.0
                        gable_geom = (uc := (u0, u1, v0, v1, vm), (ux, uy, vx, vy))
                        gable_ok = True
                        wall_top = top_rel - roof_rise

            # --- cubierta plana (o respaldo si la gable no es viable) ---
            if not gable_ok:
                bv = buckets.v.setdefault(roof_key, [])
                bf = buckets.f.setdefault(roof_key, [])
                base = len(bv)
                for e, n in verts:
                    bv.append(W(e, n, top_rel))
                for ia, ib, ic in tri:
                    a, bb, c = (bv[base + int(ia)]), (bv[base + int(ib)]), (bv[base + int(ic)])
                    ux_, uy_, uz_ = bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]
                    vx_, vy_, vz_ = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                    ny = uz_ * vx_ - ux_ * vz_
                    if ny < 0:
                        bf.append((base + int(ia), base + int(ic), base + int(ib)))
                    else:
                        bf.append((base + int(ia), base + int(ib), base + int(ic)))
            else:
                # --- cubierta a dos aguas sobre el rectangulo orientado minimo ---
                (u0, u1, v0, v1, vm), (ux, uy, vx, vy) = gable_geom

                def EN(u, v):
                    return (u * ux + v * vx, u * uy + v * vy)

                eave_z = wall_top - 0.25
                ridge_z = top_rel
                pts = {}
                for key, (u, v, z) in {
                    "a": (u0, v0, eave_z), "b": (u1, v0, eave_z),
                    "c": (u1, v1, eave_z), "d": (u0, v1, eave_z),
                    "r0": (u0, vm, ridge_z), "r1": (u1, vm, ridge_z),
                }.items():
                    e, n = EN(u, v)
                    pts[key] = W(e, n, z)
                # faldones
                buckets.add_quad(roof_key, pts["d"], pts["r0"], pts["r1"], pts["c"])
                buckets.add_quad(roof_key, pts["a"], pts["b"], pts["r1"], pts["r0"])
                # hastiales triangulares
                for us in (u0, u1):
                    e, n = EN(us, vm)
                    apex = W(e, n, ridge_z)
                    e0_, n0_ = EN(us, v0)
                    e1_, n1_ = EN(us, v1)
                    p0 = W(e0_, n0_, wall_top)
                    p1 = W(e1_, n1_, wall_top)
                    buckets.add_tri(wall_key, p0, p1, apex)
                    buckets.add_tri(wall_key, p1, p0, apex)
            # --- muros ---
            for ring_idx, ring in enumerate(rings):
                arr = np.asarray(ring, dtype=np.float64)
                if len(arr) > 1 and np.allclose(arr[0], arr[-1]):
                    arr = arr[:-1]
                if len(arr) < 3:
                    continue
                cent = arr.mean(axis=0)
                is_hole = ring_idx > 0
                for i in range(len(arr)):
                    e0, n0 = arr[i]
                    e1, n1 = arr[(i + 1) % len(arr)]
                    p0 = W(e0, n0, base_rel)
                    p1 = W(e1, n1, base_rel)
                    p2 = W(e1, n1, wall_top)
                    p3 = W(e0, n0, wall_top)
                    # comprobar normal hacia el exterior en planta (en E,N)
                    de, dn = e1 - e0, n1 - n0
                    # normal E,N hacia la derecha del segmento (interior si anillo CCW); para muro queremos hacia fuera
                    # candidata (dn, -de); comprobar signo respecto al centroide
                    nx, ny = dn, -de
                    mx, my = (e0 + e1) / 2 - cent[0], (n0 + n1) / 2 - cent[1]
                    outward = nx * mx + ny * my > 0
                    if is_hole:
                        outward = not outward
                    if outward:
                        buckets.add_quad(wall_key, p0, p1, p2, p3)
                    else:
                        buckets.add_quad(wall_key, p1, p0, p3, p2)
            ok += 1
        except Exception as exc:
            print("  edificio omitido:", b.get("id"), repr(exc))

    # colores y materiales
    mats = {}
    for k, v in buckets.v.items():
        if k.startswith("wall_"):
            mats[k] = {"color": "#" + k[5:], "roughness": 0.9, "metallic": 0.0}
        elif k.startswith("roof_"):
            mats[k] = {"color": "#" + k[5:], "roughness": 0.86, "metallic": 0.0}
    verts = {k: np.asarray(v, dtype=np.float32) for k, v in buckets.v.items()}
    faces = {k: np.asarray(v, dtype=np.int32) for k, v in buckets.f.items()}
    size = export_glb(verts, faces, mats, OUT_DATA / "buildings.glb", "bld")
    ntri = sum(len(f) for f in faces.values())
    print(f"buildings.glb: {ok} edificios, {ntri:,} triangulos, {size / 1024:.0f} kB")
    return ok, size


def main():
    t0 = time.time()
    build_palace_glb()
    build_buildings_glb()
    # copia descargable (de momento, palacio + edificios juntos en un GLB de entorno construido)
    # Se genera un unico GLB combinando ambos para descarga.
    import trimesh as tm
    scene = tm.Scene()
    for fn, prefix in (("palace.glb", "palace"), ("buildings.glb", "bld")):
        p = OUT_DATA / fn
        if p.exists():
            s = tm.load(str(p), force="scene")
            for name, geom in s.geometry.items():
                scene.add_geometry(geom, node_name=f"{prefix}_{name}", geom_name=f"{prefix}_{name}")
    data = scene.export(file_type="glb")
    (CAD_DIR / "miramar_entorno_construido.glb").write_bytes(data)
    (OUT_CAD_PUBLIC / "miramar_entorno_construido.glb").write_bytes(data)
    print(f"miramar_entorno_construido.glb: {len(data)/1024:.0f} kB | {time.time()-t0:.1f}s")


if __name__ == "__main__":
    main()
