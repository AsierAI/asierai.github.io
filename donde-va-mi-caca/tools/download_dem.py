# -*- coding: utf-8 -*-
"""
Descarga una malla de altitudes del terreno (DEM) para Donostialdea usando la API pública
OpenTopoData (EU-DEM 25 m; los puntos sin dato, como el mar, se completan con SRTM 30 m)
y la guarda en data/raw/dem_grid.json.
Se usa solo para dibujar la línea de terreno del perfil longitudinal.
Uso:  python tools/download_dem.py
"""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "raw", "dem_grid.json")
LON0, LON1, DLON = -2.09, -1.81, 0.0025
LAT0, LAT1, DLAT = 43.235, 43.355, 0.002
NX = int(round((LON1 - LON0) / DLON)) + 1
NY = int(round((LAT1 - LAT0) / DLAT)) + 1
UA = {"User-Agent": "donde-va-mi-caca/1.0 (mapa didactico local)"}

def fetch(dataset, chunk):
    q = "|".join(f"{lat:.5f},{lon:.5f}" for lon, lat in chunk)
    url = f"https://api.opentopodata.org/v1/{dataset}?locations=" + urllib.parse.quote(q, safe="|,-")
    req = urllib.request.Request(url, headers=UA)
    for attempt in range(4):
        try:
            data = json.loads(urllib.request.urlopen(req, timeout=60).read())
            return [r.get("elevation") for r in data["results"]]
        except Exception as e:
            print("reintento", dataset, e); time.sleep(3 + attempt * 3)
    raise SystemExit("Fallo descargando " + dataset)

def main():
    pts = [(LON0 + i * DLON, LAT0 + j * DLAT) for j in range(NY) for i in range(NX)]
    vals = [None] * len(pts)
    B = 100
    for k in range(0, len(pts), B):
        vals[k:k + B] = fetch("eudem25m", pts[k:k + B])
        print(f"eudem {min(k + B, len(pts)):5d}/{len(pts)}", end="\r", flush=True)
        time.sleep(1.1)
    missing = [i for i, v in enumerate(vals) if v is None]
    print("\nsin dato en eudem25m:", len(missing), "(se completan con srtm30m / 0)")
    for k in range(0, len(missing), B):
        idxs = missing[k:k + B]
        got = fetch("srtm30m", [pts[i] for i in idxs])
        for i, v in zip(idxs, got): vals[i] = 0.0 if v is None else v
        time.sleep(1.1)
    out = {"lon0": LON0, "lat0": LAT0, "dlon": DLON, "dlat": DLAT, "nx": NX, "ny": NY,
           "values": [round(float(v), 1) for v in vals]}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, separators=(",", ":"))
    print("OK", OUT, os.path.getsize(OUT), "bytes", f"{NX}x{NY}", "min/max:",
          min(out["values"]), max(out["values"]))

if __name__ == "__main__":
    main()
