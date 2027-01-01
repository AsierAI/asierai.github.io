#!/usr/bin/env python
"""laz2dtm.py — LiDAR 2017 (geoEuskadi) -> MDE 1 m del entorno de Murumendi.

Uso:
    python tools/laz2dtm.py --laz-dir <carpeta con los .laz> --out-dir data

- Centro: cumbre del castro (ETRS89 / UTM 30N  564929.2 E, 4771303.4 N).
- Recorte: 600 x 600 m alrededor de la cumbre, rejilla de 1 m.
- Solo puntos clasificados como suelo (classification == 2).
- Salida:
    data/murumendi_dtm_1m.bin   uint16 little-endian, cm sobre Z_BASE, filas N->S, cols O->E
    data/murumendi_dtm.json     metadatos
    data/hillshade.png          sombreado rápido para validar la morfología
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

CX, CY = 564929.2, 4771303.4   # cumbre (UTM 30N)
HALF = 300.0                   # semiancho del recorte (m)
CELL = 1.0                     # resolución (m)
Z_BASE = 560.0                 # cm sobre esta cota base para el uint16
SMOOTH_SIGMA = 1.0             # suavizado gaussiano (celdas) solo para MDE/hillshade


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--laz-dir', required=True)
    ap.add_argument('--out-dir', required=True)
    ap.add_argument('--no-smooth', action='store_true')
    a = ap.parse_args()

    os.makedirs(a.out_dir, exist_ok=True)
    xmin, xmax = CX - HALF, CX + HALF
    ymin, ymax = CY - HALF, CY + HALF
    n = int(round(2 * HALF / CELL))

    xs, ys, zs, cls = [], [], [], []
    for f in sorted(glob.glob(os.path.join(a.laz_dir, '*.laz'))):
        las = laspy.read(f)
        x = np.asarray(las.x); y = np.asarray(las.y); z = np.asarray(las.z)
        c = np.asarray(las.classification)
        m = (x >= xmin) & (x < xmax) & (y >= ymin) & (y < ymax)
        xs.append(x[m]); ys.append(y[m]); zs.append(z[m]); cls.append(c[m])
        print(f'{os.path.basename(f)}: {len(x):,} pts -> {m.sum():,} en el recorte')
    x = np.concatenate(xs); y = np.concatenate(ys); z = np.concatenate(zs); c = np.concatenate(cls)

    print(f'total en recorte: {len(x):,} pts ({len(x)/(4*HALF*HALF):.2f} pts/m2)')
    u, k = np.unique(c, return_counts=True)
    print('clasificación ASPRS:', {int(uu): int(kk) for uu, kk in zip(u, k)})

    g = (c == 2)
    print(f'suelo (class 2): {g.sum():,} pts ({g.sum()/(4*HALF*HALF):.2f} pts/m2)')
    xg, yg, zg = x[g], y[g], z[g]

    # --- rejilla 1 m: media de los puntos de suelo por celda ---
    col = np.clip(((xg - xmin) / CELL).astype(int), 0, n - 1)
    row = np.clip(((ymax - yg) / CELL).astype(int), 0, n - 1)   # fila 0 = norte
    flat = row * n + col
    s = np.bincount(flat, weights=zg, minlength=n * n)
    cnt = np.bincount(flat, minlength=n * n)
    dtm = np.full(n * n, np.nan)
    ok = cnt > 0
    dtm[ok] = s[ok] / cnt[ok]
    print(f'celdas con suelo: {ok.sum():,}/{n*n:,} ({100*ok.mean():.1f}%)')

    # huecos -> interpolación lineal (Delaunay) sobre las celdas con suelo;
    # los que quedan fuera del casco convexo (bordes) -> vecino más cercano
    grid = dtm.reshape(n, n)
    known = ok.reshape(n, n)
    missing = ~known
    if missing.any():
        cc, rr = np.meshgrid(np.arange(n, dtype=float), np.arange(n, dtype=float))
        fill = griddata(
            np.column_stack([cc[known], rr[known]]), grid[known],
            np.column_stack([cc[missing], rr[missing]]), method='linear',
        )
        grid[missing] = fill
        left = np.isnan(grid)
        if left.any():
            idx = distance_transform_edt(left, return_distances=False, return_indices=True)
            grid = grid[tuple(idx)]
    raw_min, raw_max = float(zg.min()), float(zg.max())
    if not a.no_smooth:
        grid = gaussian_filter(grid, SMOOTH_SIGMA, mode='nearest')

    # --- salida binaria (uint16, cm sobre Z_BASE) ---
    q = np.round((grid - Z_BASE) * 100.0)
    assert q.min() >= 0 and q.max() <= 65535, (q.min(), q.max())
    out_bin = os.path.join(a.out_dir, 'murumendi_dtm_1m.bin')
    q.astype('<u2').tofile(out_bin)
    meta = {
        'name': 'Murumendi - MDE LiDAR 2017 (geoEuskadi)',
        'crs': 'ETRS89 / UTM 30N (EPSG:25830)',
        'center_utm': [CX, CY],
        'xmin': xmin, 'xmax': xmax, 'ymin': ymin, 'ymax': ymax,
        'cell': CELL, 'cols': n, 'rows': n,
        'row_order': 'north_to_south', 'col_order': 'west_to_east',
        'z_base': Z_BASE, 'z_scale': 0.01, 'dtype': 'uint16_le',
        'z_min': round(float(grid.min()), 2), 'z_max': round(float(grid.max()), 2),
        'z_ground_raw_min': round(raw_min, 2), 'z_ground_raw_max': round(raw_max, 2),
        'smoothing_sigma_cells': 0 if a.no_smooth else SMOOTH_SIGMA,
        'source': 'LiDAR 2017 ETRS89 geoEuskadi, hojas 088/5645-47710, 5650-47710, 5645-47715, 5650-47715; class 2',
    }
    with open(os.path.join(a.out_dir, 'murumendi_dtm.json'), 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=2)

    # --- sombreado rápido (NO -> azimut 315) para validar ---
    gy, gx = np.gradient(grid, CELL)
    # gy: derivada respecto a filas (hacia el sur); gx: respecto a columnas (hacia el este)
    dzdx, dzdy = gx, -gy                      # dz/d(este), dz/d(norte)
    slope = np.arctan(np.hypot(dzdx, dzdy))
    aspect = np.arctan2(dzdx, dzdy)           # 0 = ladera mirando al norte
    az = np.deg2rad(315.0); zen = np.deg2rad(45.0)
    shade = (np.cos(zen) * np.cos(slope) + np.sin(zen) * np.sin(slope) * np.cos(az - aspect))
    shade = np.clip(shade, 0, 1)
    # tinte hipsométrico suave
    t = np.clip((grid - grid.min()) / (grid.max() - grid.min()), 0, 1)
    rgb = np.zeros((n, n, 3))
    rgb[..., 0] = 0.35 + 0.45 * t
    rgb[..., 1] = 0.42 + 0.42 * t
    rgb[..., 2] = 0.30 + 0.35 * t
    img = np.clip(rgb * (0.25 + 0.95 * shade[..., None]), 0, 1)
    Image.fromarray((img * 255).astype(np.uint8)).save(os.path.join(a.out_dir, 'hillshade.png'))

    # --- comprobaciones ---
    sc = int(round((CY - ymin) / CELL))   # fila de la cumbre
    cc = int(round((CX - xmin) / CELL))   # columna de la cumbre
    print(f'Z mín/máx suelo bruto: {raw_min:.2f} / {raw_max:.2f} m')
    print(f'Z mín/máx MDE: {grid.min():.2f} / {grid.max():.2f} m')
    print(f'celda de la cumbre ({sc},{cc}) a {grid[sc, cc]:.2f} m; máximo MDE en {np.unravel_index(grid.argmax(), grid.shape)} a {grid.max():.2f} m')
    print('escrito:', out_bin, os.path.getsize(out_bin), 'bytes')


if __name__ == '__main__':
    main()
