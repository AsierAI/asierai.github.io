#!/usr/bin/env python
"""laz2dtm.py — LiDAR 2017 (geoEuskadi) -> MDE 1 m del entorno del castro de Intxur.

Uso:
    python tools/laz2dtm.py --laz-dir data/laz --out-dir data --cx 569535.2 --cy 4774049.6 --half 600 --zbase 430

- Centro: 569535.2 E, 4774049.6 N (ETRS89 / UTM 30N), cumbre del castro de Intxur (Albiztur / Tolosa).
- Recorte: 900 x 900 m alrededor del centro, rejilla de 1 m.
- Solo puntos clasificados como suelo (classification == 2); huecos por interpolacion lineal (Delaunay),
  bordes por vecino mas cercano; suavizado gaussiano sigma 1.0.
- Salida: <out-dir>/intxur_dtm_1m.bin (uint16 LE, cm sobre zbase, filas N->S, cols O->E),
          intxur_dtm.json, hillshade.png
"""
import argparse
import glob
import json
import os

import laspy
import numpy as np
from PIL import Image
from scipy.interpolate import griddata
from scipy.ndimage import distance_transform_edt, gaussian_filter

SMOOTH_SIGMA = 1.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--laz-dir', required=True)
    ap.add_argument('--out-dir', required=True)
    ap.add_argument('--cx', type=float, required=True)
    ap.add_argument('--cy', type=float, required=True)
    ap.add_argument('--half', type=float, default=600.0)
    ap.add_argument('--zbase', type=float, default=430.0)
    ap.add_argument('--name', default='intxur')
    ap.add_argument('--no-smooth', action='store_true')
    a = ap.parse_args()

    os.makedirs(a.out_dir, exist_ok=True)
    CX, CY, HALF, Z_BASE, CELL = a.cx, a.cy, a.half, a.zbase, 1.0
    xmin, xmax, ymin, ymax = CX - HALF, CX + HALF, CY - HALF, CY + HALF
    n = int(round(2 * HALF / CELL))

    xs, ys, zs, cls = [], [], [], []
    for f in sorted(glob.glob(os.path.join(a.laz_dir, '*.laz'))):
        las = laspy.read(f)
        x = np.asarray(las.x); y = np.asarray(las.y); z = np.asarray(las.z); c = np.asarray(las.classification)
        m = (x >= xmin) & (x < xmax) & (y >= ymin) & (y < ymax)
        xs.append(x[m]); ys.append(y[m]); zs.append(z[m]); cls.append(c[m])
        print(f'{os.path.basename(f)}: {len(x):,} pts -> {int(m.sum()):,} en el recorte')
    x = np.concatenate(xs); y = np.concatenate(ys); z = np.concatenate(zs); c = np.concatenate(cls)
    u, k = np.unique(c, return_counts=True)
    print(f'total en recorte: {len(x):,} pts ({len(x) / (4 * HALF * HALF):.2f} pts/m2)')
    print('clasificacion ASPRS:', {int(uu): int(kk) for uu, kk in zip(u, k)})

    g = (c == 2)
    print(f'suelo (class 2): {int(g.sum()):,} pts ({g.sum() / (4 * HALF * HALF):.2f} pts/m2)')
    xg, yg, zg = x[g], y[g], z[g]

    col = np.clip(((xg - xmin) / CELL).astype(int), 0, n - 1)
    row = np.clip(((ymax - yg) / CELL).astype(int), 0, n - 1)
    flat = row * n + col
    s = np.bincount(flat, weights=zg, minlength=n * n)
    cnt = np.bincount(flat, minlength=n * n)
    dtm = np.full(n * n, np.nan)
    ok = cnt > 0
    dtm[ok] = s[ok] / cnt[ok]
    print(f'celdas con suelo: {int(ok.sum()):,}/{n * n:,} ({100 * ok.mean():.1f}%)')

    grid = dtm.reshape(n, n)
    known = ok.reshape(n, n)
    missing = ~known
    if missing.any():
        cc, rr = np.meshgrid(np.arange(n, dtype=float), np.arange(n, dtype=float))
        fill = griddata(np.column_stack([cc[known], rr[known]]), grid[known],
                        np.column_stack([cc[missing], rr[missing]]), method='linear')
        grid[missing] = fill
        left = np.isnan(grid)
        if left.any():
            idx = distance_transform_edt(left, return_distances=False, return_indices=True)
            grid = grid[tuple(idx)]
    raw_min, raw_max = float(zg.min()), float(zg.max())
    if not a.no_smooth:
        grid = gaussian_filter(grid, SMOOTH_SIGMA, mode='nearest')

    q = np.round((grid - Z_BASE) * 100.0)
    assert q.min() >= 0 and q.max() <= 65535, (q.min(), q.max())
    out_bin = os.path.join(a.out_dir, f'{a.name}_dtm_1m.bin')
    q.astype('<u2').tofile(out_bin)
    meta = {
        'name': f'{a.name} - MDE LiDAR 2017 (geoEuskadi)',
        'crs': 'ETRS89 / UTM 30N (EPSG:25830)',
        'center_utm': [CX, CY],
        'xmin': xmin, 'xmax': xmax, 'ymin': ymin, 'ymax': ymax,
        'cell': CELL, 'cols': n, 'rows': n,
        'row_order': 'north_to_south', 'col_order': 'west_to_east',
        'z_base': Z_BASE, 'z_scale': 0.01, 'dtype': 'uint16_le',
        'z_min': round(float(grid.min()), 2), 'z_max': round(float(grid.max()), 2),
        'z_ground_raw_min': round(raw_min, 2), 'z_ground_raw_max': round(raw_max, 2),
        'smoothing_sigma_cells': 0 if a.no_smooth else SMOOTH_SIGMA,
        'source': 'LiDAR 2017 ETRS89 geoEuskadi, class 2',
    }
    with open(os.path.join(a.out_dir, f'{a.name}_dtm.json'), 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=2)

    gy, gx = np.gradient(grid, CELL)
    dzdx, dzdy = gx, -gy
    slope = np.arctan(np.hypot(dzdx, dzdy))
    aspect = np.arctan2(dzdx, dzdy)
    az = np.deg2rad(315.0); zen = np.deg2rad(45.0)
    shade = np.clip(np.cos(zen) * np.cos(slope) + np.sin(zen) * np.sin(slope) * np.cos(az - aspect), 0, 1)
    t = np.clip((grid - grid.min()) / (grid.max() - grid.min()), 0, 1)
    rgb = np.stack([0.35 + 0.45 * t, 0.42 + 0.42 * t, 0.30 + 0.35 * t], -1)
    img = np.clip(rgb * (0.25 + 0.95 * shade[..., None]), 0, 1)
    Image.fromarray((img * 255).astype(np.uint8)).save(os.path.join(a.out_dir, 'hillshade.png'))

    rr, cc = np.unravel_index(grid.argmax(), grid.shape)
    print(f'Z min/max suelo bruto: {raw_min:.2f} / {raw_max:.2f} m | MDE: {grid.min():.2f} / {grid.max():.2f} m')
    print(f'maximo MDE en fila {rr}, col {cc} -> UTM ({xmin + cc + 0.5:.1f}, {ymax - rr - 0.5:.1f}) a {grid.max():.2f} m')
    print('escrito:', out_bin, os.path.getsize(out_bin), 'bytes')


if __name__ == '__main__':
    main()
