#!/usr/bin/env python
"""Descarga las teselas LiDAR 2017 de GeoEuskadi (b5m) que cubren Miramar.

Fuente: https://geo.euskadi.eus/lidar/DatosDescarga/LIDAR/LIDAR_2017_ETRS89/064/
Teselas de 500 x 500 m, ETRS89 UTM 30N, alturas ortometricas EGM08-REDNAP,
clasificadas y con RGB. El ambito de 920 x 920 m se cubre con 9 teselas.

Uso:  .venv\\Scripts\\python scripts\\download_lidar.py
"""
from __future__ import annotations

import math
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "raw" / "lidar_tiles"
OUT.mkdir(parents=True, exist_ok=True)
BASE = "https://geo.euskadi.eus/lidar/DatosDescarga/LIDAR/LIDAR_2017_ETRS89/064/"
BBOX_UTM = (580760.0, 4795900.0, 581680.0, 4796820.0)


def tile_names(bbox=BBOX_UTM):
    xmin, ymin, xmax, ymax = bbox
    names = []
    for x0 in range(int(math.floor(xmin / 500.0) * 500), int(math.floor(xmax / 500.0) * 500) + 1, 500):
        for y0 in range(int(math.floor(ymin / 500.0) * 500), int(math.floor(ymax / 500.0) * 500) + 1, 500):
            names.append(f"{x0 // 100:04d}-{y0 // 100:05d}.laz")
    return names


TILES = tile_names()


def fetch(name: str) -> tuple[str, str]:
    dst = OUT / name
    try:
        r = requests.head(BASE + name, timeout=40, allow_redirects=True)
        r.raise_for_status()
        size = int(r.headers.get("Content-Length", 0))
        if dst.exists() and dst.stat().st_size == size and size > 0:
            return name, f"ya existe ({size / 1e6:.1f} MB)"
        t0 = time.time()
        with requests.get(BASE + name, timeout=240, stream=True) as resp:
            resp.raise_for_status()
            tmp = dst.with_suffix(".part")
            with open(tmp, "wb") as f:
                for chunk in resp.iter_content(1024 * 1024):
                    f.write(chunk)
            tmp.replace(dst)
        return name, f"{dst.stat().st_size / 1e6:.1f} MB en {time.time() - t0:.1f}s"
    except Exception as exc:  # pragma: no cover
        return name, f"ERROR: {exc}"


def main() -> int:
    errors = 0
    t0 = time.time()
    print(f"Teselas LiDAR: {', '.join(TILES)}")
    with ThreadPoolExecutor(max_workers=5) as ex:
        for name, msg in ex.map(fetch, TILES):
            print(f"{name:22s} {msg}", flush=True)
            if msg.startswith("ERROR"):
                errors += 1
    total = sum(p.stat().st_size for p in OUT.glob("*.laz"))
    print(f"Total: {len(list(OUT.glob('*.laz')))}/{len(TILES)} teselas, {total / 1e6:.1f} MB, {time.time() - t0:.1f}s")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
