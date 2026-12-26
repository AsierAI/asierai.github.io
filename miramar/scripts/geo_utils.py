"""Utilidades geograficas compartidas por el pipeline Miramar 3D.

Modelo digital del entorno del Palacio de Miramar (Donostia / San Sebastian).
Sistema de referencia: ETRS89 / UTM huso 30N (EPSG:25830), alturas ortometricas
EGM08-REDNAP (las del LiDAR 2017 de GeoEuskadi / b5m).
"""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
PROCESSED.mkdir(parents=True, exist_ok=True)

# Ambito cuadrado de 920 x 920 m centrado en el Palacio de Miramar (84,64 ha).
# Incluye el palacio y su parque, el extremo oeste de Ondarreta, el Real Club
# de Tenis, el barrio del Antiguo, Paseo de Miraconcha y la bahia de La Concha.
BBOX_UTM = (580760.0, 4795900.0, 581680.0, 4796820.0)  # xmin, ymin, xmax, ymax
BBOX_SIZE = (920.0, 920.0)
# BBox WGS84 (oeste, sur, este, norte) con ~120 m de margen para Overpass.
WGS84_BBOX = (-2.0059, 43.3106, -1.9918, 43.3206)

# Centro del ambito (mismo que usa el visor).
CENTER_UTM = ((BBOX_UTM[0] + BBOX_UTM[2]) / 2, (BBOX_UTM[1] + BBOX_UTM[3]) / 2)
# Palacio de Miramar (way OSM 184853018, centroide).
PALACE_UTM = (581276.0, 4796233.0)

_to_utm = Transformer.from_crs(4326, 25830, always_xy=True)
_to_wgs = Transformer.from_crs(25830, 4326, always_xy=True)


def lonlat_to_utm(lon, lat):
    return _to_utm.transform(lon, lat)


def utm_to_lonlat(x, y):
    return _to_wgs.transform(x, y)


def load_osm():
    path = RAW / "osm_miramar.json"
    return json.loads(path.read_text(encoding="utf-8"))


class DEM:
    """Modelo digital del terreno regular, filas sur -> norte."""

    def __init__(self, path: Path | None = None):
        path = path or PROCESSED / "dem.npz"
        data = np.load(path)
        self.z = data["heights"].astype(np.float64)
        self.xmin = float(data["xmin"])
        self.ymin = float(data["ymin"])
        self.cell = float(data["cell"])
        self.nrows, self.ncols = self.z.shape
        self.bld_top = data["bld_top"].astype(np.float64) if "bld_top" in data.files else None
        # Cota de vegetacion (percentil 95 de clases 3,4,5,9) por celda de 2 m.
        self.veg_top = data["veg_top"].astype(np.float64) if "veg_top" in data.files else None

    @property
    def xmax(self):
        return self.xmin + (self.ncols - 1) * self.cell

    @property
    def ymax(self):
        return self.ymin + (self.nrows - 1) * self.cell

    def at(self, x, y):
        """Cota bilineal en un punto UTM (o en arrays). Fuera del MDT devuelve borde."""
        x = np.asarray(x, dtype=np.float64)
        y = np.asarray(y, dtype=np.float64)
        fx = np.clip((x - self.xmin) / self.cell, 0, self.ncols - 1.000001)
        fy = np.clip((y - self.ymin) / self.cell, 0, self.nrows - 1.000001)
        i0 = np.floor(fx).astype(np.int64)
        j0 = np.floor(fy).astype(np.int64)
        tx = fx - i0
        ty = fy - j0
        z = self.z
        a = z[j0, i0] * (1 - tx) + z[j0, i0 + 1] * tx
        b = z[j0 + 1, i0] * (1 - tx) + z[j0 + 1, i0 + 1] * tx
        out = a * (1 - ty) + b * ty
        return out

    def slope_pct(self, x, y, h=1.5):
        zx = (self.at(x + h, y) - self.at(x - h, y)) / (2 * h)
        zy = (self.at(x, y + h) - self.at(x, y - h)) / (2 * h)
        return np.hypot(zx, zy) * 100.0

    def grid(self, cell):
        ncols = int(math.floor((self.xmax - self.xmin) / cell + 1e-6)) + 1
        nrows = int(math.floor((self.ymax - self.ymin) / cell + 1e-6)) + 1
        xs = self.xmin + np.arange(ncols) * cell
        ys = self.ymin + np.arange(nrows) * cell
        X, Y = np.meshgrid(xs, ys)
        return X, Y, self.at(X, Y)


def densify(points, step=6.0):
    if len(points) < 2:
        return list(points)
    out = [points[0]]
    for (x0, y0), (x1, y1) in zip(points[:-1], points[1:]):
        d = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(math.ceil(d / step)))
        for k in range(1, n + 1):
            t = k / n
            out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
    return out


def simplify_line(points, tol=0.25):
    from shapely.geometry import LineString
    line = LineString(points).simplify(tol, preserve_topology=False)
    return list(line.coords)


def parse_number(value):
    if value is None:
        return None
    s = str(value).strip().lower().replace(",", ".")
    num = ""
    for ch in s:
        if ch.isdigit() or ch == ".":
            num += ch
        elif num:
            break
    try:
        v = float(num)
    except ValueError:
        return None
    if "ft" in s or "feet" in s or "'" in s:
        v *= 0.3048
    return v
