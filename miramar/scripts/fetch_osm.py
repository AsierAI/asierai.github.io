#!/usr/bin/env python
"""Descarga la cartografia de OpenStreetMap del entorno del Palacio de Miramar.

Incluye edificios (ways y relaciones), viario, caminos, escaleras, muros,
costas, playas, zonas verdes, equipamientos, arboles y POIs del ambito.

Uso:  .venv\\Scripts\\python scripts\\fetch_osm.py
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "raw" / "osm_miramar.json"
OUT.parent.mkdir(parents=True, exist_ok=True)

# BBox WGS84 (sur, oeste, norte, este), con margen de ~120 m sobre el modelo.
BBOX = (43.3106, -2.0059, 43.3206, -1.9918)

QUERY = f"""
[out:json][timeout:300];
(
  way["building"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["building"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["building:part"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["building:part"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["highway"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["highway"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["barrier"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["natural"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["natural"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["leisure"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["leisure"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["landuse"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["landuse"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["man_made"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["amenity"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["amenity"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["tourism"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["historic"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  way["place_of_worship"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  relation["place_of_worship"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["natural"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["tourism"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["historic"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["man_made"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["amenity"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["highway"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["barrier"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["leisure"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["railway"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
  node["artwork_type"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);
out body geom;
"""

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]
HEADERS = {"User-Agent": "Miramar3D/1.0 (modelo 3d de contexto, datos abiertos)"}


def main():
    if "--force" not in sys.argv and OUT.exists() and OUT.stat().st_size > 100_000:
        try:
            data = json.loads(OUT.read_text(encoding="utf-8"))
            print(f"Ya existe {OUT.name} ({len(data.get('elements', []))} elementos). Usa --force para actualizar.")
            return
        except Exception:
            pass
    last_error = None
    for url in ENDPOINTS:
        try:
            print(f"Consultando {url} ...")
            t0 = time.time()
            r = requests.post(url, data={"data": QUERY}, timeout=330, headers=HEADERS)
            r.raise_for_status()
            data = r.json()
            if "elements" not in data:
                raise RuntimeError(f"Respuesta inesperada: {str(data)[:200]}")
            data["_meta"] = {
                "source": url,
                "bbox_wgs84": BBOX,
                "query": QUERY.strip(),
                "fetched": time.strftime("%Y-%m-%dT%H:%M:%S"),
            }
            OUT.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            print(f"OK: {len(data['elements'])} elementos en {time.time() - t0:.1f}s -> {OUT} ({OUT.stat().st_size / 1024:.0f} kB)")
            return
        except Exception as exc:
            print("  fallo:", exc)
            last_error = exc
    raise SystemExit(f"No se pudo descargar OSM: {last_error}")


if __name__ == "__main__":
    main()
