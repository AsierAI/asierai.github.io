#!/usr/bin/env python
"""Convierte OSM + MDT + LiDAR en vectores listos para el visor, CAD y GLB.

Entradas: data/raw/osm_miramar.json, data/processed/dem.npz
Salidas:  data/processed/vectors.json
          data/processed/landcover.npz  (raster de coberturas para el terreno)

Uso:  .venv\\Scripts\\python scripts\\build_vectors.py
"""
from __future__ import annotations

import json
import math
import time
from pathlib import Path

import numpy as np
from shapely import contains_xy
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

from geo_utils import (
    BBOX_UTM, DEM, PALACE_UTM, PROCESSED, densify, load_osm,
    lonlat_to_utm, parse_number, simplify_line,
)

MODEL_BOX = box(BBOX_UTM[0] + 0.5, BBOX_UTM[1] + 0.5, BBOX_UTM[2] - 0.5, BBOX_UTM[3] - 0.5)
PALACE_OSM_ID = 184853018

ROAD_WIDTH = {
    "motorway": 9.0, "motorway_link": 6.0, "trunk": 9.0, "trunk_link": 6.0,
    "primary": 9.5, "primary_link": 6.5, "secondary": 8.0, "secondary_link": 6.0,
    "tertiary": 7.0, "tertiary_link": 5.5, "residential": 5.6, "unclassified": 5.2,
    "service": 3.6, "living_street": 4.8, "pedestrian": 4.2, "busway": 4.2,
    "track": 3.0, "road": 5.5,
}
PATH_WIDTH = {
    "footway": 1.9, "path": 1.7, "cycleway": 2.1, "bridleway": 1.8,
    "corridor": 2.0, "via_ferrata": 1.0,
}
BUILDING_DEFAULT_HEIGHT = {
    "apartments": 15.0, "residential": 11.0, "house": 7.5, "detached": 7.5,
    "semidetached_house": 8.0, "terrace": 8.5, "villa": 9.0, "allotment_house": 4.0,
    "commercial": 9.5, "retail": 7.5, "industrial": 9.0, "warehouse": 8.0,
    "garage": 3.2, "garages": 3.2, "roof": 2.8, "carport": 2.8, "parking": 9.0,
    "church": 16.0, "chapel": 9.0, "school": 11.0, "college": 11.0, "university": 12.0,
    "hospital": 16.0, "hotel": 16.0, "sports_centre": 11.0, "sports_hall": 11.0,
    "pavilion": 5.0, "hut": 3.2, "shed": 3.0, "service": 4.0, "kiosk": 3.0,
    "public": 10.0, "civic": 10.0, "office": 12.0, "transportation": 8.0, "yes": 9.0,
}
ROOF_GABLE_TYPES = {"house", "detached", "semidetached_house", "terrace", "villa", "allotment_house", "hut", "shed", "garage", "garages", "kiosk", "pavilion"}


def geom_to_utm(geom):
    lon = np.array([p["lon"] for p in geom], dtype=float)
    lat = np.array([p["lat"] for p in geom], dtype=float)
    x, y = lonlat_to_utm(lon, lat)
    return np.column_stack([x, y])


def polygons_from_lines(lines):
    if not lines:
        return None
    merged = unary_union([LineString(l) for l in lines if len(l) >= 2])
    polys = list(polygonize(merged))
    if not polys:
        return None
    return unary_union(polys)


def clip_lines(g, clip_box=MODEL_BOX):
    try:
        geom = LineString(g).intersection(clip_box)
    except Exception:
        return []
    if geom.is_empty:
        return []
    if geom.geom_type == "LineString":
        parts = [geom]
    elif geom.geom_type in ("MultiLineString", "GeometryCollection"):
        parts = [p for p in geom.geoms if p.geom_type == "LineString"]
    else:
        parts = []
    return [np.asarray(p.coords) for p in parts if len(p.coords) >= 2]


def clip_polygon(poly):
    if poly is None or poly.is_empty:
        return None
    try:
        poly = poly.intersection(MODEL_BOX)
    except Exception:
        return None
    if poly.is_empty:
        return None
    if not poly.is_valid:
        poly = poly.buffer(0)
    if poly.geom_type == "Polygon":
        return poly
    if poly.geom_type == "MultiPolygon":
        return max(poly.geoms, key=lambda g: g.area)
    return None


def building_height(tags):
    h = parse_number(tags.get("height"))
    if h is not None and 2.0 <= h <= 150:
        return h, "height"
    levels = parse_number(tags.get("building:levels"))
    if levels is not None and 1 <= levels <= 45:
        return levels * 3.05 + 0.8, "building:levels"
    btype = tags.get("building", "yes")
    if tags.get("building:part"):
        btype = tags.get("building:part")
    if btype in BUILDING_DEFAULT_HEIGHT:
        return BUILDING_DEFAULT_HEIGHT[btype], f"tipo:{btype}"
    return 9.0, "estimada"


def sample_ground(dem, poly):
    """Cota representativa (mediana), minima y maxima del terreno bajo una huella."""
    try:
        dense = poly.segmentize(2.5)
    except Exception:
        dense = poly
    coords = np.asarray(dense.exterior.coords)
    pts_x = list(coords[:, 0])
    pts_y = list(coords[:, 1])
    try:
        for ring in dense.interiors:
            rc = np.asarray(ring.coords)
            pts_x += rc[:, 0].tolist()
            pts_y += rc[:, 1].tolist()
    except Exception:
        pass
    # Malla ligera de puntos interiores para que la mediana sea representativa.
    minx, miny, maxx, maxy = poly.bounds
    for fx in (0.25, 0.5, 0.75):
        for fy in (0.25, 0.5, 0.75):
            x = minx + (maxx - minx) * fx
            y = miny + (maxy - miny) * fy
            if poly.contains(Point(x, y)):
                pts_x.append(x)
                pts_y.append(y)
    pts_x.append(poly.centroid.x)
    pts_y.append(poly.centroid.y)
    z = dem.at(np.array(pts_x), np.array(pts_y))
    return float(np.median(z)), float(np.min(z)), float(np.max(z))


def sample_lidar_roof(dem, poly, ground, zmin, attr="bld_top", buffer_m=0.9, pct=85):
    arr = getattr(dem, attr, None)
    if arr is None:
        return None, 0
    minx, miny, maxx, maxy = poly.bounds
    i0 = max(0, int(math.floor((minx - buffer_m - dem.xmin) / dem.cell)))
    i1 = min(dem.ncols - 1, int(math.ceil((maxx + buffer_m - dem.xmin) / dem.cell)))
    j0 = max(0, int(math.floor((miny - buffer_m - dem.ymin) / dem.cell)))
    j1 = min(dem.nrows - 1, int(math.ceil((maxy + buffer_m - dem.ymin) / dem.cell)))
    if i1 < i0 or j1 < j0:
        return None, 0
    xs = dem.xmin + np.arange(i0, i1 + 1) * dem.cell
    ys = dem.ymin + np.arange(j0, j1 + 1) * dem.cell
    X, Y = np.meshgrid(xs, ys)
    try:
        inside = contains_xy(poly.buffer(buffer_m), X.ravel(), Y.ravel()).reshape(X.shape)
    except Exception:
        inside = np.array([[poly.buffer(buffer_m).contains(Point(float(x), float(y))) for x in xs] for y in ys])
    vals = arr[j0:j1 + 1, i0:i1 + 1][inside]
    vals = vals[np.isfinite(vals)]
    vals = vals[(vals > zmin + 1.0) & (vals < zmin + 160.0)]
    if vals.size == 0:
        return None, 0
    return float(np.percentile(vals, pct)), int(vals.size)


def ring_coords(poly):
    outer = [[round(float(x), 2), round(float(y), 2)] for x, y in poly.exterior.coords[:-1]]
    holes = []
    for ring in poly.interiors:
        hr = [[round(float(x), 2), round(float(y), 2)] for x, y in ring.coords[:-1]]
        if len(hr) >= 3:
            holes.append(hr)
    return outer, holes


def main():
    t0 = time.time()
    dem = DEM()
    osm = load_osm()
    elements = osm["elements"]

    # ------------------------------------------------------------------ edificios
    rel_buildings = [e for e in elements if e["type"] == "relation" and (
        "building" in e.get("tags", {}) or "building:part" in e.get("tags", {}))]
    member_way_ids = set()
    for rel in rel_buildings:
        for m in rel.get("members", []):
            if m.get("type") == "way":
                member_way_ids.add(m.get("ref"))

    buildings = []
    seen = set()

    def add_building_polygon(poly, tags, osm_id, kind):
        poly = clip_polygon(poly)
        if poly is None:
            return
        if poly.geom_type == "MultiPolygon":
            parts = sorted(poly.geoms, key=lambda g: g.area, reverse=True)
        else:
            parts = [poly]
        for idx, part in enumerate(parts):
            if part.area < 14:
                continue
            if part.geom_type != "Polygon":
                continue
            poly_s = part.simplify(0.10, preserve_topology=True)
            if poly_s.is_empty or poly_s.area < 14:
                poly_s = part
            h, src = building_height(tags)
            osm_h = h
            ground, zmin, zmax = sample_ground(dem, poly_s)
            roof_top, n_roof = sample_lidar_roof(dem, poly_s, ground, zmin)
            h_lidar = (roof_top - ground) if roof_top is not None else None
            if h_lidar is not None and 2.2 <= h_lidar <= 120.0:
                h, src = h_lidar, "LiDAR nDSM"
            base = zmin - 1.2
            top = roof_top if src == "LiDAR nDSM" else ground + h
            if top < base + 2.0:
                top = base + 2.0
            outer, holes = ring_coords(poly_s)
            name = tags.get("name") or tags.get("addr:street")
            btype = tags.get("building", tags.get("building:part", "yes"))
            # Tipo de cubierta: a dos aguas en piezas pequenas, plana en bloques.
            use_gable = bool(
                (btype in ROOF_GABLE_TYPES or (btype == "yes" and poly_s.area <= 420))
                and poly_s.area <= 520 and 2.5 <= h <= 14.0
                and "roof:shape" not in tags
            )
            roof_type = "gable" if use_gable else "flat"
            roof_rise = 0.0
            if roof_type == "gable":
                roof_rise = round(min(2.8, max(1.1, 0.27 * h)), 2)
            b = {
                "id": f"{kind}-{osm_id}" + (f"-{idx}" if idx else ""),
                "osm_id": osm_id,
                "name": name,
                "building": btype,
                "height": round(float(h), 2),
                "height_source": src,
                "osm_height": round(float(osm_h), 2),
                "roof_samples": n_roof,
                "roof_type": roof_type,
                "roof_rise": roof_rise,
                "ground_z": round(ground, 2),
                "base_z": round(base, 2),
                "top_z": round(float(top), 2),
                "area_m2": round(part.area, 1),
                "outer": outer,
                "holes": holes,
            }
            key = (round(ground, 1), round(part.centroid.x, 1), round(part.centroid.y, 1), round(part.area, 0))
            if key in seen:
                continue
            seen.add(key)
            buildings.append(b)

    for rel in rel_buildings:
        outer_lines, inner_lines = [], []
        for m in rel.get("members", []):
            if m.get("type") != "way" or not m.get("geometry"):
                continue
            g = geom_to_utm(m["geometry"])
            if len(g) < 2:
                continue
            (outer_lines if m.get("role") != "inner" else inner_lines).append(g)
        outer = polygons_from_lines(outer_lines)
        if outer is None:
            continue
        inner = polygons_from_lines(inner_lines)
        if inner is not None:
            outer = outer.difference(inner)
        add_building_polygon(outer, rel.get("tags", {}), rel["id"], "rel")

    for e in elements:
        if e["type"] != "way":
            continue
        tags = e.get("tags", {})
        if "building" not in tags and "building:part" not in tags:
            continue
        if e["id"] in member_way_ids:
            continue
        geom = e.get("geometry") or []
        if len(geom) < 4:
            continue
        g = geom_to_utm(geom)
        if not np.allclose(g[0], g[-1]):
            continue
        add_building_polygon(Polygon(g), tags, e["id"], "way")

    # El palacio se modela aparte con detalle arquitectonico.
    n_palace = len([b for b in buildings if b["osm_id"] == PALACE_OSM_ID])
    buildings = [b for b in buildings if b["osm_id"] != PALACE_OSM_ID]
    print(f"Edificios: {len(buildings)} (palacio excluido: {n_palace}; relaciones {len(rel_buildings)})")

    # ------------------------------------------------------------------ viario / pasos
    roads, steps, walls = [], [], []
    tunnels = []
    for e in elements:
        if e["type"] != "way":
            continue
        tags = e.get("tags", {})
        geom = e.get("geometry") or []
        if len(geom) < 2:
            continue
        g = geom_to_utm(geom)
        clipped = clip_lines(g)
        if not clipped:
            continue

        def line_pts(part, step, tol):
            xy = densify(part.tolist(), step)
            xy = simplify_line(xy, tol)
            xy = densify(xy, step)
            z = dem.at(np.array([p[0] for p in xy]), np.array([p[1] for p in xy]))
            return [[round(float(x), 2), round(float(y), 2), round(float(zz), 2)] for (x, y), zz in zip(xy, z)]

        if "highway" in tags and tags.get("area") != "yes":
            hw = tags["highway"]
            name = tags.get("name")
            layer = parse_number(tags.get("layer")) or 0.0
            is_tunnel = tags.get("tunnel") in ("yes", "culvert") or layer < 0
            if is_tunnel:
                for part in clipped:
                    tunnels.append({"id": e["id"], "name": name, "highway": hw,
                                    "pts": line_pts(part, 6.0, 0.3)})
            elif hw in ROAD_WIDTH:
                for part in clipped:
                    roads.append({"id": e["id"], "name": name, "kind": "road", "highway": hw,
                                  "width": ROAD_WIDTH[hw], "pts": line_pts(part, 2.5, 0.12)})
            elif hw in PATH_WIDTH:
                for part in clipped:
                    roads.append({"id": e["id"], "name": name, "kind": "path", "highway": hw,
                                  "width": PATH_WIDTH[hw], "pts": line_pts(part, 2.5, 0.18)})
            elif hw == "steps":
                for part in clipped:
                    steps.append({"id": e["id"], "name": name, "width": 2.2, "pts": line_pts(part, 2.2, 0.12)})

        barrier = tags.get("barrier")
        is_wall = barrier in ("wall", "retaining_wall", "city_wall", "ditch")
        is_cliff = tags.get("natural") == "cliff" or tags.get("man_made") == "embankment"
        if (is_wall or is_cliff) and tags.get("wall") != "no":
            h = parse_number(tags.get("height"))
            if h is None or not (0.5 <= h <= 25):
                h = 1.5 if tags.get("man_made") == "embankment" else 2.4
            for part in clipped:
                walls.append({"id": e["id"], "name": tags.get("name"), "height": round(float(h), 2),
                              "kind": barrier or tags.get("natural") or tags.get("man_made"),
                              "pts": line_pts(part, 2.5, 0.15)})

    n_roads = sum(1 for r in roads if r["kind"] == "road")
    n_paths = sum(1 for r in roads if r["kind"] == "path")
    print(f"Viario: {n_roads} calles, {n_paths} caminos/sendas, {len(steps)} escaleras, {len(walls)} muros/taludes, {len(tunnels)} tuneles")

    # ------------------------------------------------------------------ mar, estanques y costas
    sea_rings = []
    coastline = []
    for e in elements:
        tags = e.get("tags", {})
        if e["type"] == "way" and tags.get("natural") == "coastline" and e["id"] != 4545646:
            g = geom_to_utm(e.get("geometry") or [])
            for part in clip_lines(g):
                coastline.append({"id": e["id"], "pts": [[round(float(x), 2), round(float(y), 2)] for x, y in part]})

    bay_rel = next((e for e in elements if e["type"] == "relation" and e["id"] == 7303354), None)
    if bay_rel:
        outer_lines, inner_lines = [], []
        for m in bay_rel.get("members", []):
            if m.get("type") != "way" or not m.get("geometry"):
                continue
            g = geom_to_utm(m["geometry"])
            if len(g) < 2:
                continue
            (outer_lines if m.get("role") != "inner" else inner_lines).append(g)
        outer = polygons_from_lines(outer_lines)
        inner = polygons_from_lines(inner_lines)
        if outer is not None:
            if inner is not None:
                outer = outer.difference(inner)
            sea = clip_polygon(outer)
            if sea is not None:
                ring, holes = ring_coords(sea)
                sea_rings.append({"outer": ring, "holes": holes, "name": "Bahia de La Concha"})
    print(f"Mar: {len(sea_rings)} poligono(s)" + (f", {len(sea_rings[0]['outer'])} vertices" if sea_rings else ""))

    # ------------------------------------------------------------------ coberturas del terreno
    LC_PRIORITY = {
        "beach": 6, "wood": 5, "forest": 5, "scrub": 4, "grass": 4, "meadow": 4,
        "park": 3, "garden": 3, "pitch": 2, "playground": 2, "bare_rock": 4,
    }
    landcover_polys = []
    ponds = []
    for e in elements:
        if e["type"] != "way":
            continue
        tags = e.get("tags", {})
        geom = e.get("geometry") or []
        if len(geom) < 4:
            continue
        g = geom_to_utm(geom)
        if not np.allclose(g[0], g[-1]):
            continue
        kind = None
        if tags.get("natural") == "beach" or tags.get("natural") == "sand":
            kind = "beach"
        elif tags.get("natural") == "wood" or tags.get("landuse") == "forest":
            kind = "wood"
        elif tags.get("natural") == "scrub":
            kind = "scrub"
        elif tags.get("natural") == "bare_rock":
            kind = "rock"
        elif tags.get("landuse") in ("grass", "meadow"):
            kind = tags.get("landuse")
        elif tags.get("leisure") in ("park", "garden"):
            kind = tags.get("leisure")
        elif tags.get("leisure") in ("pitch", "playground"):
            kind = tags.get("leisure")
        elif tags.get("landuse") == "cemetery":
            kind = "cemetery"
        if tags.get("natural") == "water" or tags.get("water"):
            poly = clip_polygon(Polygon(g))
            if poly is not None and poly.area >= 20:
                outer, holes = ring_coords(poly)
                ponds.append({"id": e["id"], "kind": tags.get("water", "water"), "outer": outer, "holes": holes})
            continue
        if kind is None:
            continue
        poly = clip_polygon(Polygon(g).simplify(0.45, preserve_topology=True))
        if poly is None or poly.area < 30:
            continue
        outer, holes = ring_coords(poly)
        if len(outer) >= 3:
            landcover_polys.append({"id": e["id"], "kind": kind, "priority": LC_PRIORITY.get(kind, 1), "outer": outer, "holes": holes})

    # ------------------------------------------------------------------ POIs y toponimia
    def coords_xy(e):
        if e.get("type") == "node":
            return lonlat_to_utm(e["lon"], e["lat"])
        g = e.get("geometry") or []
        if g:
            pts = geom_to_utm(g)
            return float(pts[:, 0].mean()), float(pts[:, 1].mean())
        if e.get("center"):
            return lonlat_to_utm(e["center"]["lon"], e["center"]["lat"])
        return None

    POI_KEYS = ("tourism", "historic", "amenity", "leisure", "natural", "man_made", "place_of_worship")
    pois = []
    for e in elements:
        tags = e.get("tags", {})
        name = tags.get("name")
        if not name:
            continue
        kind = next((f"{k}={tags[k]}" for k in POI_KEYS if k in tags), None)
        if kind is None:
            continue
        if tags.get("tourism") in ("hotel", "guest_house", "apartment", "hostel") and e["type"] != "node":
            continue
        xy = coords_xy(e)
        if xy is None:
            continue
        x, y = xy
        if not (BBOX_UTM[0] <= x <= BBOX_UTM[2] and BBOX_UTM[1] <= y <= BBOX_UTM[3]):
            continue
        z = float(dem.at(x, y))
        pois.append({"name": name, "kind": kind, "x": round(x, 1), "y": round(y, 1), "z": round(z, 1),
                     "t": tags.get("tourism") or tags.get("historic") or tags.get("amenity") or tags.get("leisure") or ""})
    # deduplicar por nombre + posicion redondeada
    seen_p = set()
    uniq = []
    for p in pois:
        k = (p["name"], round(p["x"] / 8), round(p["y"] / 8))
        if k in seen_p:
            continue
        seen_p.add(k)
        uniq.append(p)
    pois = sorted(uniq, key=lambda p: (p["kind"], p["name"]))
    print(f"POIs con nombre: {len(pois)}")

    out = {
        "buildings": buildings,
        "roads": roads,
        "steps": steps,
        "walls": walls,
        "tunnels": tunnels,
        "coastline": coastline,
        "sea": sea_rings,
        "ponds": ponds,
        "landcover_polys": landcover_polys,
        "pois": pois,
    }
    path = PROCESSED / "vectors.json"
    path.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    print(f"-> {path} ({path.stat().st_size / 1024:.0f} kB) | {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
