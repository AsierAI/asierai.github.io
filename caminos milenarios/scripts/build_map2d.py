#!/usr/bin/env python3
"""Genera la textura «Mapa 2D» del relieve 3D a partir de teselas de OpenStreetMap.

Descarga (con caché local) las teselas OSM estándar que cubren el ámbito del
relieve regional, las une en un mosaico Web Mercator y lo reproyecta a la malla
UTM (EPSG:25830) de la textura del terreno, con la misma georreferenciación y
registro por nodos que `terreno3d_<paleta>.webp`. El resultado es
`data/terreno3d_mapa2d.webp` (capa fija regional, se ve como el mapa 2D sobre
la superficie del relieve).

Uso:
  python scripts/build_map2d.py [--zoom 13] [--width 4096] [--quality 80]

Requiere numpy, Pillow y pyproj. Es un script auxiliar de datos: no forma parte
del render en tiempo de ejecución y no descarga nada al abrir la web.

Atribución: teselas © OpenStreetMap contributors (ODbL). Uso moderado de
tile.openstreetmap.org; la caché evita volver a descargar lo ya bajado.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
JSON_PATH = DATA_DIR / "terreno3d.json"
OUT_PATH = DATA_DIR / "terreno3d_mapa2d.webp"
TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
USER_AGENT = "CaminosMilenarios/1.0 (capa Mapa 2D del visor 3D; build local)"
MAP_PALETTE = {
    "key": "mapa2d",
    "label": "Mapa 2D",
    "url": "./data/terreno3d_mapa2d.webp",
    "swatch": ["#f2efe9", "#aad3df", "#e892a2"],
    "kind": "map",
}


def mercator_tile(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 2 ** z
    x = (lon + 180.0) / 360.0 * n
    r = math.radians(lat)
    y = (1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n
    return x, y


def fetch_tile(z: int, x: int, y: int, cache_dir: Path, retries: int = 5) -> Path:
    path = cache_dir / f"{z}_{x}_{y}.png"
    if path.exists() and path.stat().st_size > 0:
        return path
    url = TILE_URL.format(z=z, x=x, y=y)
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=30) as resp:
                payload = resp.read()
            if not payload:
                raise RuntimeError("respuesta vacía")
            path.write_bytes(payload)
            return path
        except Exception as exc:  # noqa: BLE001
            last = exc
            wait = 2.0 * (attempt + 1) + (1.5 if "429" in str(exc) else 0.0)
            time.sleep(wait)
    raise RuntimeError(f"No se pudo descargar la tesela {z}/{x}/{y}: {last}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zoom", type=int, default=13, help="zoom OSM de las teselas (13 = regional nítido)")
    parser.add_argument("--width", type=int, default=4096, help="ancho de la textura resultante")
    parser.add_argument("--quality", type=int, default=80, help="calidad WebP")
    parser.add_argument("--workers", type=int, default=4, help="descargas simultáneas de teselas")
    parser.add_argument("--cache", type=Path, default=None, help="carpeta de caché de teselas")
    args = parser.parse_args()

    meta = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    min_x, min_y, max_x, max_y = meta["boundsUtm"]
    width_m = max_x - min_x
    depth_m = max_y - min_y
    tex_cols = int(meta["texCols"])
    tex_rows = int(meta["texRows"])
    # La textura de paletas tiene un téxel extra de margen: (width / (texCols-1)) es el paso real.
    step_x = width_m / (tex_cols - 1)
    step_y = depth_m / (tex_rows - 1)
    ext_w = width_m + step_x
    ext_d = depth_m + step_y
    cx = (min_x + max_x) / 2.0
    cy = (min_y + max_y) / 2.0
    left = cx - ext_w / 2.0
    right = cx + ext_w / 2.0
    bottom = cy - ext_d / 2.0
    top = cy + ext_d / 2.0
    W = args.width
    H = int(round(W * ext_d / ext_w))

    to_wgs = Transformer.from_crs("EPSG:25830", "EPSG:4326", always_xy=True)
    lons, lats = to_wgs.transform(
        np.array([left, right, left, right]), np.array([bottom, bottom, top, top])
    )
    z = args.zoom
    tx0f, ty0f = mercator_tile(float(lons.min()), float(lats.max()), z)
    tx1f, ty1f = mercator_tile(float(lons.max()), float(lats.min()), z)
    tx0, tx1 = int(math.floor(tx0f)) - 1, int(math.floor(tx1f)) + 1
    ty0, ty1 = int(math.floor(ty0f)) - 1, int(math.floor(ty1f)) + 1
    nx = tx1 - tx0 + 1
    ny = ty1 - ty0 + 1
    print(f"Ámbito UTM: {width_m:.0f} x {depth_m:.0f} m -> textura {W} x {H} px")
    print(f"Teselas OSM z{z}: x {tx0}..{tx1} ({nx}), y {ty0}..{ty1} ({ny}) = {nx * ny}")

    cache_dir = args.cache or (Path(tempfile.gettempdir()) / f"caminos_osm_z{z}")
    cache_dir.mkdir(parents=True, exist_ok=True)
    coords = [(x, y) for y in range(ty0, ty1 + 1) for x in range(tx0, tx1 + 1)]
    done = 0
    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        paths = list(pool.map(lambda c: fetch_tile(z, c[0], c[1], cache_dir), coords))
        done = len(paths)
        print(f"Teselas listas: {done}/{len(coords)}")

    mosaic_w, mosaic_h = nx * 256, ny * 256
    mosaic = np.zeros((mosaic_h, mosaic_w, 3), dtype=np.uint8)
    for (x, y), path in zip(coords, paths):
        tile = np.asarray(Image.open(path).convert("RGB"), dtype=np.uint8)
        ox = (x - tx0) * 256
        oy = (y - ty0) * 256
        mosaic[oy:oy + 256, ox:ox + 256] = tile

    # Reprogramación inversa: cada píxel de salida (centro) -> UTM -> lon/lat -> píxel Web Mercator.
    out = np.empty((H, W, 3), dtype=np.uint8)
    cols = np.arange(W, dtype=np.float64) + 0.5
    xs = left + (cols / W) * ext_w
    chunk = 64
    for r0 in range(0, H, chunk):
        r1 = min(H, r0 + chunk)
        rows = np.arange(r0, r1, dtype=np.float64) + 0.5
        ys = top - (rows / H) * ext_d
        xx, yy = np.meshgrid(xs, ys)
        lon, lat = to_wgs.transform(xx, yy)
        rlat = np.radians(lat)
        n = 2 ** z
        gx = (lon + 180.0) / 360.0 * n * 256.0
        gy = (1.0 - np.log(np.tan(rlat) + 1.0 / np.cos(rlat)) / math.pi) / 2.0 * n * 256.0
        mx = gx - tx0 * 256.0 - 0.5
        my = gy - ty0 * 256.0 - 0.5
        x0 = np.floor(mx).astype(np.int32)
        y0 = np.floor(my).astype(np.int32)
        fx = (mx - x0)[..., None]
        fy = (my - y0)[..., None]
        x0 = np.clip(x0, 0, mosaic_w - 2)
        y0 = np.clip(y0, 0, mosaic_h - 2)
        x1 = x0 + 1
        y1 = y0 + 1
        c00 = mosaic[y0, x0].astype(np.float32)
        c10 = mosaic[y0, x1].astype(np.float32)
        c01 = mosaic[y1, x0].astype(np.float32)
        c11 = mosaic[y1, x1].astype(np.float32)
        top_row = c00 * (1.0 - fx) + c10 * fx
        bot_row = c01 * (1.0 - fx) + c11 * fx
        out[r0:r1] = np.clip(top_row * (1.0 - fy) + bot_row * fy + 0.5, 0, 255).astype(np.uint8)
        if (r0 // chunk) % 8 == 0:
            print(f"  reproyectando… {r1}/{H} filas")

    image = Image.fromarray(out, "RGB")
    buf = io.BytesIO()
    image.save(buf, "WEBP", quality=args.quality, method=6)
    payload = buf.getvalue()
    OUT_PATH.write_bytes(payload)
    print(f"Escrito {OUT_PATH.relative_to(ROOT)}: {len(payload) / 1048576:.2f} MB ({W} x {H})")

    # Añadir la paleta/capa al JSON si no estaba (sin tocar las demás).
    if not isinstance(meta.get("palettes"), list):
        meta["palettes"] = []
    existing = next((p for p in meta["palettes"] if p.get("key") == MAP_PALETTE["key"]), None)
    if existing is None:
        meta["palettes"].append(MAP_PALETTE)
    else:
        existing.update(MAP_PALETTE)
    # La capa Mapa 2D ya está generada; no debe desaparecer al regenerar el resto con build_data.py
    JSON_PATH.write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("Metadato actualizado:", MAP_PALETTE["key"], "en", JSON_PATH.relative_to(ROOT))


if __name__ == "__main__":
    main()
