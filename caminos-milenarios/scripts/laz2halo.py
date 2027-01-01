#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""laz2halo.py - MDE intermedio ("halo") a partir de TODOS los tiles LAZ disponibles.

Genera un MDE de resolucion gruesa (2-3 m) para todo el ambito cubierto por los LAZ
de un castro. Se usa como corona de detalle intermedio entre el MDE de 1 m del castro
y el relieve regional de 25 m en Caminos milenarios.

Uso:
    python scripts/laz2halo.py --laz-dir intxur/data/laz --out intxur/data/intxur_halo --cell 2.5
    python scripts/laz2halo.py --laz-dir murumendi/data/laz --out murumendi/data/murumendi_halo --cell 2.5

Salida:
    <out>.bin   uint16 LE (cm o 2 cm sobre z_base), filas N->S, cols O->E
    <out>.json  metadatos (xmin/xmax/ymin/ymax UTM, cell, cols, rows, z_base, z_scale...)
"""
import argparse
import glob
import json
import os

import laspy
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--laz-dir', required=True)
    ap.add_argument('--out', required=True, help='ruta sin extension: <out>.bin / <out>.json')
    ap.add_argument('--cell', type=float, default=2.5)
    ap.add_argument('--sigma', type=float, default=0.9, help='suavizado gaussiano en celdas')
    ap.add_argument('--class', dest='ground_class', type=int, default=2)
    a = ap.parse_args()

    files = sorted(glob.glob(os.path.join(a.laz_dir, '*.laz')))
    if not files:
        raise SystemExit('no hay .laz en ' + a.laz_dir)

    # 1) ambito: envolvente de todos los tiles (cabeceras)
    xmin = ymin = float('inf')
    xmax = ymax = float('-inf')
    for f in files:
        with laspy.open(f) as fh:
            h = fh.header
            xmin = min(xmin, h.mins[0]); xmax = max(xmax, h.maxs[0])
            ymin = min(ymin, h.mins[1]); ymax = max(ymax, h.maxs[1])
    cell = a.cell
    cols = int(round((xmax - xmin) / cell))
    rows = int(round((ymax - ymin) / cell))
    print('ambito UTM: x %.1f..%.1f  y %.1f..%.1f  ->  %d x %d celdas de %.2f m' % (xmin, xmax, ymin, ymax, cols, rows, cell))

    # 2) acumular puntos de suelo por celda, tile a tile (poco uso de memoria)
    total = np.zeros(rows * cols, dtype=np.float64)
    count = np.zeros(rows * cols, dtype=np.int32)
    n_in = 0
    for f in files:
        las = laspy.read(f)
        x = np.asarray(las.x); y = np.asarray(las.y); z = np.asarray(las.z)
        c = np.asarray(las.classification)
        m = (c == a.ground_class) & (x >= xmin) & (x < xmax) & (y >= ymin) & (y < ymax)
        xg, yg, zg = x[m], y[m], z[m]
        col = np.clip(((xg - xmin) / cell).astype(np.int32), 0, cols - 1)
        row = np.clip(((ymax - yg) / cell).astype(np.int32), 0, rows - 1)
        flat = row * cols + col
        total += np.bincount(flat, weights=zg, minlength=rows * cols)
        count += np.bincount(flat, minlength=rows * cols).astype(np.int32)
        n_in += int(m.sum())
        print('%s: suelo %d pts' % (os.path.basename(f), int(m.sum())))

    known = count > 0
    print('suelo total: %d pts (%.2f pts/m2) | celdas con suelo: %d/%d (%.1f%%)' % (
        n_in, n_in / ((xmax - xmin) * (ymax - ymin)), int(known.sum()), rows * cols, 100.0 * known.mean()))

    grid = np.full(rows * cols, np.nan, dtype=np.float64)
    grid[known] = total[known] / count[known]
    grid = grid.reshape(rows, cols)
    if not known.all():
        idx = distance_transform_edt(~known.reshape(rows, cols), return_distances=False, return_indices=True)
        grid = grid[tuple(idx)]
    if a.sigma > 0:
        grid = gaussian_filter(grid, a.sigma, mode='nearest')

    zmin = float(grid.min()); zmax = float(grid.max())
    z_base = float(np.floor((zmin - 5.0) / 10.0) * 10.0)
    z_scale = 0.01
    while (zmax - z_base) / z_scale > 65535:
        z_scale *= 2
    q = np.round((grid - z_base) / z_scale)
    assert q.min() >= 0 and q.max() <= 65535, (q.min(), q.max())
    out_bin = a.out + '.bin'
    out_json = a.out + '.json'
    q.astype('<u2').tofile(out_bin)
    meta = {
        'crs': 'ETRS89 / UTM 30N (EPSG:25830)',
        'xmin': xmin, 'xmax': xmax, 'ymin': ymin, 'ymax': ymax,
        'cell': cell, 'cols': cols, 'rows': rows,
        'row_order': 'north_to_south', 'col_order': 'west_to_east',
        'z_base': z_base, 'z_scale': z_scale, 'dtype': 'uint16_le',
        'z_min': round(zmin, 2), 'z_max': round(zmax, 2),
        'smoothing_sigma_cells': a.sigma,
        'source': 'LiDAR 2017 ETRS89 geoEuskadi, class %d (todos los tiles de data/laz)' % a.ground_class,
    }
    with open(out_json, 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=2, ensure_ascii=False)
    print('Z %.2f..%.2f m | z_base %.1f z_scale %.2f | escrito %s (%d bytes) y %s' % (
        zmin, zmax, z_base, z_scale, out_bin, os.path.getsize(out_bin), out_json))


if __name__ == '__main__':
    main()
