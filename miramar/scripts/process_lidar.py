#!/usr/bin/env python
"""Procesa las teselas LiDAR 2017 de Miramar (GeoEuskadi / b5m).

Entradas:  data/raw/lidar_tiles/*.laz
Salidas:   data/processed/dem.npz            -> MDT 2 m + techo de edificios + techo de vegetacion
           data/processed/lidar_sample.npz   -> muestra clasificada para el visor
           data/processed/lidar_stats.json   -> estadisticas y metadatos

Uso:  .venv\\Scripts\\python scripts\\process_lidar.py
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import laspy
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter

from geo_utils import BBOX_UTM, PROCESSED, RAW

DEFAULT_DIR = RAW / "lidar_tiles"
CELL = 2.0
Z_MIN_VALID, Z_MAX_VALID = -5.0, 250.0
NOISE_CLASSES = (7, 18)
HARMONIC_ITERS = 260
SMOOTH_SIGMA = 0.7
VEG_CLASSES = (3, 4, 5)
BLD_CLASS = 6
GROUND_CLASS = 2


def resolve_inputs(argv):
    files = [Path(a) for a in argv] if argv else sorted(DEFAULT_DIR.glob("*.laz"))
    files = [f for f in files if f.exists()]
    if not files:
        raise SystemExit("No hay ficheros LAZ. Ejecuta scripts/download_lidar.py.")
    return files


def main():
    laz_files = resolve_inputs(sys.argv[1:])
    t0 = time.time()
    xmin, ymin, xmax, ymax = BBOX_UTM
    ncols = int(round((xmax - xmin) / CELL)) + 1
    nrows = int(round((ymax - ymin) / CELL)) + 1
    ncells = nrows * ncols
    margin = 30.0
    cell_sum = np.zeros(ncells, dtype=np.float64)
    cell_count = np.zeros(ncells, dtype=np.int32)
    bld_max = np.full(ncells, -np.inf, dtype=np.float64)
    veg_max = np.full(ncells, -np.inf, dtype=np.float64)

    # Muestreo para la nube de puntos del visor (1 punto por celda de 5 m y categoria).
    sample_cell = 5.0
    sample = {}  # (cat, ix, iy) -> (x, y, z, clase, intensidad)
    category_index = {0: "ground", 1: "building", 2: "veg", 3: "other"}

    total_bbox = total_all = removed_outliers = 0
    class_counts: dict[str, int] = {}
    zmin, zmax = 1e9, -1e9
    tile_stats = []
    crs_names = set()
    intensity_seen = False

    for laz_path in laz_files:
        with laspy.open(laz_path) as reader:
            header = reader.header
            n_file = header.point_count
            tile_bbox = 0
            print(f"LAZ: {laz_path.name} | {n_file:,} puntos | z {header.mins[2]:.1f}..{header.maxs[2]:.1f}", flush=True)
            if crs_names == set():
                try:
                    crs = header.parse_crs()
                    if crs:
                        crs_names.add(crs.name)
                except Exception:
                    pass
            total_all += n_file
            for chunk in reader.chunk_iterator(2_000_000):
                x = np.asarray(chunk.x, dtype=np.float64)
                y = np.asarray(chunk.y, dtype=np.float64)
                z = np.asarray(chunk.z, dtype=np.float64)
                cls = np.asarray(chunk.classification, dtype=np.uint8)
                valid = (z > Z_MIN_VALID) & (z < Z_MAX_VALID) & ~np.isin(cls, NOISE_CLASSES)
                removed_outliers += int((~valid).sum())
                x, y, z, cls = x[valid], y[valid], z[valid], cls[valid]
                mask = (x >= xmin - margin) & (x <= xmax + margin) & (y >= ymin - margin) & (y <= ymax + margin)
                if not mask.any():
                    continue
                x, y, z, cls = x[mask], y[mask], z[mask], cls[mask]
                total_bbox += len(x)
                tile_bbox += len(x)
                if len(z):
                    zmin = min(zmin, float(z.min()))
                    zmax = max(zmax, float(z.max()))
                vals, counts = np.unique(cls, return_counts=True)
                for cval, nval in zip(vals.tolist(), counts.tolist()):
                    class_counts[str(int(cval))] = class_counts.get(str(int(cval)), 0) + int(nval)

                inb = (x >= xmin) & (x <= xmax) & (y >= ymin) & (y <= ymax)
                if not inb.any():
                    continue
                xs, ys, zs, cs = x[inb], y[inb], z[inb], cls[inb]

                # --- MDT: media de puntos de suelo (clase 2) por celda de 2 m ---
                gnd = cs == GROUND_CLASS
                if gnd.any():
                    ci = np.rint((xs[gnd] - xmin) / CELL).astype(np.int64)
                    cj = np.rint((ys[gnd] - ymin) / CELL).astype(np.int64)
                    ok = (ci >= 0) & (ci < ncols) & (cj >= 0) & (cj < nrows)
                    flat = cj[ok] * ncols + ci[ok]
                    cell_sum += np.bincount(flat, weights=zs[gnd][ok], minlength=ncells)
                    cell_count += np.bincount(flat, minlength=ncells).astype(np.int32)

                # --- Techo de edificios (clase 6): maximo por celda ---
                bld = cs == BLD_CLASS
                if bld.any():
                    ci = np.rint((xs[bld] - xmin) / CELL).astype(np.int64)
                    cj = np.rint((ys[bld] - ymin) / CELL).astype(np.int64)
                    ok = (ci >= 0) & (ci < ncols) & (cj >= 0) & (cj < nrows)
                    flat = cj[ok] * ncols + ci[ok]
                    np.maximum.at(bld_max, flat, zs[bld][ok])

                # --- Techo de vegetacion (clases 3-5): maximo por celda ---
                veg = np.isin(cs, VEG_CLASSES)
                if veg.any():
                    ci = np.rint((xs[veg] - xmin) / CELL).astype(np.int64)
                    cj = np.rint((ys[veg] - ymin) / CELL).astype(np.int64)
                    ok = (ci >= 0) & (ci < ncols) & (cj >= 0) & (cj < nrows)
                    flat = cj[ok] * ncols + ci[ok]
                    np.maximum.at(veg_max, flat, zs[veg][ok])

                # --- Muestra para el visor ---
                cat = np.where(cs == GROUND_CLASS, 0,
                               np.where(cs == BLD_CLASS, 1,
                                        np.where(np.isin(cs, VEG_CLASSES), 2, 3))).astype(np.int64)
                sx = np.floor((xs - xmin) / sample_cell).astype(np.int64)
                sy = np.floor((ys - ymin) / sample_cell).astype(np.int64)
                keys = (cat << 36) | (np.clip(sx, 0, 2**18 - 1) << 18) | np.clip(sy, 0, 2**18 - 1)
                _, idx = np.unique(keys, return_index=True)
                for i in idx.tolist():
                    k = (int(cat[i]), int(sx[i]), int(sy[i]))
                    if k not in sample:
                        sample[k] = (float(xs[i]), float(ys[i]), float(zs[i]), int(cs[i]))
            tile_stats.append({"file": laz_path.name, "points": int(n_file), "points_in_bbox": int(tile_bbox)})
            print(f"  -> {tile_bbox:,} puntos utiles en el bbox", flush=True)

    print(f"Puntos en bbox: {total_bbox:,} de {total_all:,} | descartados ruido/outliers: {removed_outliers:,} | {time.time() - t0:.1f}s")
    print("Clases (validas):", class_counts)

    # --- Construir MDT 2 m ---
    valid = cell_count > 0
    heights = np.full(ncells, np.nan, dtype=np.float64)
    heights[valid] = cell_sum[valid] / cell_count[valid]
    heights = heights.reshape(nrows, ncols)
    valid2d = valid.reshape(nrows, ncols)
    nodata = int((~valid2d).sum())
    coverage_pct = 100.0 * float(valid.sum()) / ncells
    if nodata:
        _, (ir, jr) = distance_transform_edt(~valid2d, return_indices=True)
        filled = heights[ir, jr].copy()
        missing = ~valid2d
        for _ in range(HARMONIC_ITERS):
            p = np.pad(filled, 1, mode="edge")
            avg = (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * 0.25
            filled[missing] = avg[missing]
    else:
        filled = heights.copy()
    heights_out = gaussian_filter(filled, sigma=SMOOTH_SIGMA).astype(np.float32)

    # --- Estadisticas ---
    dzdy, dzdx = np.gradient(heights_out.astype(np.float64), CELL)
    slope = np.hypot(dzdx, dzdy) * 100.0
    slope_valid = slope[valid2d]
    finite = np.isfinite(heights)
    stats = {
        "dem_cell_m": CELL,
        "ncols": ncols,
        "nrows": nrows,
        "xmin": xmin,
        "ymin": ymin,
        "xmax": xmin + (ncols - 1) * CELL,
        "ymax": ymin + (nrows - 1) * CELL,
        "width_m": (ncols - 1) * CELL,
        "height_m": (nrows - 1) * CELL,
        "min_z_raw": float(np.nanmin(heights)),
        "max_z_raw": float(np.nanmax(heights)),
        "min_z": float(heights_out.min()),
        "max_z": float(heights_out.max()),
        "relief_m": float(heights_out.max() - heights_out.min()),
        "mean_slope_pct": float(slope_valid.mean()),
        "median_slope_pct": float(np.median(slope_valid)),
        "p90_slope_pct": float(np.percentile(slope_valid, 90)),
        "max_slope_pct": float(slope_valid.max()),
        "area_ha": float((ncols - 1) * CELL * (nrows - 1) * CELL / 10_000.0),
        "empty_cells_filled": nodata,
        "dem_valid_coverage_pct": round(coverage_pct, 2),
        "dem_fill_method": f"vecino mas cercano + relajacion armonica ({HARMONIC_ITERS} iter) + gauss sigma={SMOOTH_SIGMA} celdas",
        "lidar_points_in_bbox": total_bbox,
        "lidar_points_tile": total_all,
        "lidar_outliers_removed": removed_outliers,
        "lidar_class_counts": {str(k): int(v) for k, v in sorted(class_counts.items(), key=lambda kv: int(kv[0]))},
        "lidar_tiles": [t["file"] for t in tile_stats],
        "lidar_tile_stats": tile_stats,
        "lidar_source": "GeoEuskadi / b5m - LiDAR 2017 (ETRS89 UTM30, EGM08-REDNAP)",
        "lidar_acquisition_year": 2017,
        "crs": "EPSG:25830 (ETRS89 / UTM zone 30N)",
        "crs_declared_laz": sorted(crs_names),
        "vertical_datum": "EGM08-REDNAP (alturas ortometricas)",
        "zmin_points": float(zmin),
        "zmax_points": float(zmax),
    }
    bld_top = np.where(np.isfinite(bld_max), bld_max, np.nan).reshape(nrows, ncols).astype(np.float32)
    veg_top = np.where(np.isfinite(veg_max), veg_max, np.nan).reshape(nrows, ncols).astype(np.float32)
    # Altura de vegetacion sobre el terreno (solo celdas con vegetacion).
    canopy_h = (veg_top - heights_out).astype(np.float32)

    np.savez_compressed(
        PROCESSED / "dem.npz",
        heights=heights_out,
        bld_top=bld_top,
        veg_top=veg_top,
        canopy_h=canopy_h,
        valid=valid2d.astype(np.uint8),
        xmin=np.float64(xmin),
        ymin=np.float64(ymin),
        cell=np.float64(CELL),
    )

    # --- Muestra LiDAR para el visor ---
    rng = np.random.default_rng(42)
    by_cat = {0: [], 1: [], 2: [], 3: []}
    for (cat, ix, iy), val in sample.items():
        by_cat[cat].append(val)
    targets = {0: 16000, 1: 14000, 2: 14000, 3: 3000}
    pts = []
    for cat, vals in by_cat.items():
        vals = np.asarray(vals, dtype=np.float64).reshape(-1, 4)
        n = len(vals)
        if n > targets[cat]:
            idx = rng.choice(n, targets[cat], replace=False)
            vals = vals[idx]
        pts.extend(vals.tolist())
        print(f"  muestra {category_index[cat]:8s}: {len(vals):6,d} de {n:,} celdas de 5 m")
    pts_arr = np.asarray(pts, dtype=np.float64).reshape(-1, 4)
    stats["lidar_working_points"] = int(len(pts_arr))
    stats["lidar_sample_cells"] = {category_index[k]: len(v) for k, v in by_cat.items()}
    np.savez_compressed(PROCESSED / "lidar_sample.npz", points=pts_arr)
    (PROCESSED / "lidar_stats.json").write_text(json.dumps(stats, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"MDT {heights_out.shape} -> z {stats['min_z']:.1f}..{stats['max_z']:.1f} m | cobertura {coverage_pct:.1f}% ({nodata} celdas rellenas)")
    print(f"Pendiente media {stats['mean_slope_pct']:.1f}% | mediana {stats['median_slope_pct']:.1f}% | p90 {stats['p90_slope_pct']:.1f}% | relieve {stats['relief_m']:.1f} m")
    print(f"Muestra LiDAR: {len(pts_arr):,} puntos -> lidar_sample.npz | tiempo total {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
