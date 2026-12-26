#!/usr/bin/env python
"""Descarga la ortofoto 2025 del entorno del Palacio de Miramar (WMS b5m / PNOA).

Fuente preferente: ortofoto urbana 1:2.000 de Donostia (agosto 2025) del servicio WMS
de b5m (Diputacion Foral de Gipuzkoa / Gobierno Vasco). Respaldo: PNOA (IGN/CNIG).

Salida: data/raw/ortho_miramar.jpg (2048 x 2048 px, bbox UTM 580760..581680 / 4795900..4796820)

Uso:  .venv\\Scripts\\python scripts\\fetch_ortho.py [--force]
"""
from __future__ import annotations

import io
import sys
import time
from pathlib import Path

import requests
from PIL import Image

from geo_utils import BBOX_UTM, RAW

OUT = RAW / "ortho_miramar.jpg"
OUT.parent.mkdir(parents=True, exist_ok=True)
WIDTH, HEIGHT = 2048, 2048
# Pequeno margen para que la textura cubra exactamente el borde del MDT.
PAD = 12.0
BBOX = (BBOX_UTM[0] - PAD, BBOX_UTM[1] - PAD, BBOX_UTM[2] + PAD, BBOX_UTM[3] + PAD)

ATTEMPTS = [
    ("https://b5m.gipuzkoa.eus/ogc/wms/gipuzkoa_ort_wms", "orto2025_donostia_abuztua_agosto",
     "Ortofoto urbana 2025 - b5m (Diputacion Foral de Gipuzkoa) / Gobierno Vasco"),
    ("https://b5m.gipuzkoa.eus/ogc/wms/gipuzkoa_ort_wms", "orto2025",
     "Ortofoto 2025 - b5m (Diputacion Foral de Gipuzkoa) / Gobierno Vasco"),
    ("https://b5m.gipuzkoa.eus/ogc/wms/gipuzkoa_ort_wms", "orto2024",
     "Ortofoto 2024 - b5m (Diputacion Foral de Gipuzkoa) / Gobierno Vasco"),
    ("https://www.ign.es/wms-inspire/pnoa-ma", "OI.OrthoimageCoverage",
     "Ortoimagen PNOA - IGN / CNIG (CC BY 4.0)"),
]


def main() -> int:
    if OUT.exists() and "--force" not in sys.argv:
        try:
            im = Image.open(OUT)
            print(f"Ya existe {OUT} ({OUT.stat().st_size / 1024:.0f} kB, {im.size[0]}x{im.size[1]}). Usa --force para actualizarla.")
            return 0
        except Exception:
            pass
    s = requests.Session()
    s.headers.update({"User-Agent": "Mozilla/5.0", "Accept": "image/jpeg,image/png,*/*"})
    last = ""
    for url, layer, attribution in ATTEMPTS:
        t0 = time.time()
        params = {
            "SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetMap", "LAYERS": layer,
            "STYLES": "", "CRS": "EPSG:25830", "BBOX": ",".join(f"{v:.2f}" for v in BBOX),
            "WIDTH": str(WIDTH), "HEIGHT": str(HEIGHT), "FORMAT": "image/jpeg", "QUALITY": "92",
        }
        try:
            r = s.get(url, params=params, timeout=180)
            ct = r.headers.get("content-type", "")
            if r.status_code != 200 or "image" not in ct:
                last = f"{layer}: HTTP {r.status_code} {ct}"
                print("  fallo:", last)
                continue
            im = Image.open(io.BytesIO(r.content))
            if im.size != (WIDTH, HEIGHT):
                last = f"{layer}: tamano inesperado {im.size}"
                print("  fallo:", last)
                continue
            im.convert("RGB").save(OUT, "JPEG", quality=90, optimize=True)
            print(f"Ortofoto {layer} -> {OUT} ({OUT.stat().st_size / 1024:.0f} kB, {im.size[0]}x{im.size[1]}, {time.time() - t0:.1f}s)")
            print(f"Atribucion: {attribution}")
            (RAW / "ortho_miramar.txt").write_text(
                f"layer={layer}\nurl={url}\nattribution={attribution}\n"
                f"bbox_utm={BBOX}\nbbox_model={BBOX_UTM}\nwidth={WIDTH}\nheight={HEIGHT}\n",
                encoding="utf-8",
            )
            return 0
        except Exception as exc:  # pragma: no cover
            last = f"{layer}: {exc}"
            print("  fallo:", last)
    print("No se pudo descargar la ortofoto:", last)
    return 1


if __name__ == "__main__":
    sys.exit(main())
