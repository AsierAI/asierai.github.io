#!/usr/bin/env python
"""Ejecuta el pipeline completo de Miramar 3D con el interprete actual.

Requisitos previos (solo la primera vez):
  - scripts/download_lidar.py, fetch_osm.py y fetch_ortho.py ya ejecutados
  - dependencias de requirements.txt instaladas
  - en viewer/: npm install
  - tras el pipeline: cd viewer && npm run build  (o usar scripts/build_all.ps1)

Uso:  .venv\\Scripts\\python scripts\\build_all.py [--skip-cad]
"""
from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "scripts"

STEPS = [
    ("process_lidar.py", "Procesando LiDAR y MDT 2 m"),
    ("build_vectors.py", "Vectores OSM, mar y coberturas"),
    ("build_vegetation.py", "Arbolado LiDAR"),
    ("build_contours.py", "Curvas de nivel"),
    ("build_palace.py", "Modelo arquitectonico del palacio"),
    ("build_glb.py", "GLB de palacio y edificios"),
    ("build_viewer_data.py", "Datos del visor web"),
    ("build_full_glb.py", "GLB completo del entorno"),
    ("build_cad.py", "DXF + MDT ASCII"),
    ("build_3dm.py", "Copia Rhino 3DM"),
]


def main():
    skip_cad = "--skip-cad" in sys.argv
    t_all = time.time()
    for i, (script, label) in enumerate(STEPS, 1):
        if skip_cad and script in ("build_cad.py", "build_3dm.py"):
            continue
        print(f"\n[{i}/{len(STEPS)}] {label} ({script})", flush=True)
        t0 = time.time()
        res = subprocess.run([sys.executable, str(SCRIPTS / script)], cwd=str(ROOT))
        if res.returncode != 0:
            raise SystemExit(f"Fallo en {script} (codigo {res.returncode})")
        print(f"    OK en {time.time() - t0:.1f}s", flush=True)
    print(f"\nPipeline Python completado en {time.time() - t_all:.1f}s")
    print("Recuerda recompilar el visor:  cd viewer && npm run build")


if __name__ == "__main__":
    main()
