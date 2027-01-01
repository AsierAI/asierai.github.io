"""Prepara las capas web y el modelo de terreno de Caminos milenarios.

Desde la raíz del repositorio:
  python "caminos-milenarios/scripts/build_data.py" \
      --dem "C:/Users/usuario/Downloads/mdt_lidar_2017_25m_etrs89/mdt_lidar_2017_25m_etrs89.tif"

Necesita rasterio, numpy, scipy, matplotlib, pyproj, shapely y Pillow.

Relieve regional (3D y 2D):
  - Se parte del polígono de Gipuzkoa (`source/gipuzkoa_boundary.geojson`, OSM relación 349015) y se
    amplía en una orla de 3.200 m de terreno real (Navarra, Álava, Bizkaia y mar), usando el MDT LiDAR
    y, fuera de su cobertura, el MDT 25 m del IGN (`--dem-fill`). Las cotas no se deforman en el borde:
    el visor corta el relieve en paredes verticales donde termina la máscara.
  - Malla 3D de 50 m (`terreno3d_alturas.bin` Uint16 empaquetado + `terreno3d_mascara.bin`),
    textura de color + sombreado a 25 m (`terreno3d.webp` para la paleta activa y
    `terreno3d_<clave>.webp` para cada paleta de `PALETTES`), mapa de normales a 50 m
    (`terreno3d_normales.webp`) y lámina de mar solo donde el MDT es mar (`terreno_mar.bin`).
  - Relieve 2D (`terreno.webp`, 50 m, RGBA) recortado a Gipuzkoa para la capa de Leaflet.
"""

from __future__ import annotations

import argparse
import html
import io
import json
import math
import re
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

import matplotlib.image as mpimg
import matplotlib.pyplot as plt
import numpy as np
import rasterio
from matplotlib.colors import LightSource, LinearSegmentedColormap, to_hex
from PIL import Image
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.features import rasterize
from rasterio.transform import Affine
from rasterio.warp import Resampling as WarpResampling
from rasterio.warp import reproject
from rasterio.windows import Window
from scipy.ndimage import binary_dilation, gaussian_filter
from shapely.geometry import Polygon, shape
from shapely.ops import transform as shapely_transform


APP_DIR = Path(__file__).resolve().parents[1]
SOURCE_DIR = APP_DIR / "source"
DATA_DIR = APP_DIR / "data"
ROUTE_KML = SOURCE_DIR / "caminos-milenarios.kml"
FULL_KML = SOURCE_DIR / "caminos-milenarios-completo.kml"
SITE_KML = SOURCE_DIR / "megalitos-aranzadi.kml"
CASTROS_JSON = SOURCE_DIR / "castros-gipuzkoa.json"
BOUNDARY_GEOJSON = SOURCE_DIR / "gipuzkoa_boundary.geojson"

# Parámetros del relieve regional
TERRAIN = {
    "mesh_cell_m": 50.0,        # malla 3D (m)
    "texture_cell_m": 25.0,     # textura de color y sombreado (m): resolución nativa del MDT
    "height_scale_m": 0.1,      # metros por unidad Uint16 en terreno3d_alturas.bin
    "extent_m": 3200.0,         # orla de terreno real alrededor de Gipuzkoa (Navarra, Álava, Bizkaia, mar)
    "sea_cell_m": 500.0,        # rejilla de la lámina de mar (solo donde el MDT es NoData = mar)
    "sea_pad_m": 20000.0,       # margen de mar alrededor del ámbito modelado (m)
    "normal_scale": 0.9,        # intensidad del mapa de normales en three.js
    "texture_quality": 82,      # WebP
    "normal_quality": 90,       # WebP
    "relief2d_quality": 85,     # WebP
}

# Paletas de altura para el relieve 3D (tinta hipsométrica; el sombreado y las normales van aparte).
# `--palette <clave>` elige una; la hoja de contacto está en `source/paletas_alturas.png`.
PALETTES = {
    "releve": [
        (0.00, "#1d4a43"), (0.12, "#245f4e"), (0.28, "#3c7a45"), (0.44, "#6f9346"),
        (0.58, "#a3933f"), (0.70, "#b8763c"), (0.82, "#99562f"), (0.92, "#b98a6e"), (1.00, "#e8ddcd"),
    ],
    "actual": [
        (0.00, "#3d6a60"), (0.12, "#5d8065"), (0.30, "#7f946b"), (0.50, "#a2a57a"),
        (0.68, "#b9ad86"), (0.86, "#cbbfa8"), (1.00, "#e4dfd2"),
    ],
    "topografico": [
        (0.00, "#2f6f5e"), (0.10, "#4a8a5c"), (0.24, "#7aa860"), (0.40, "#aec16c"),
        (0.54, "#d9c97c"), (0.66, "#d3a660"), (0.78, "#b07f55"), (0.88, "#96705c"), (1.00, "#ece3d9"),
    ],
    "tierra": [
        (0.00, "#3b5f53"), (0.15, "#6b7f56"), (0.35, "#96955f"), (0.55, "#b8a36b"),
        (0.75, "#c9a97c"), (0.90, "#d9c19b"), (1.00, "#f0e4cf"),
    ],
    "sereno": [
        (0.00, "#2c5866"), (0.12, "#3f7a78"), (0.30, "#6a9c85"), (0.50, "#9bb595"),
        (0.68, "#c0c5a4"), (0.86, "#d9d6c2"), (1.00, "#f0ece2"),
    ],
    "maqueta": [
        (0.00, "#4a6a68"), (0.15, "#6c8078"), (0.35, "#8f9a84"), (0.55, "#b0ad92"),
        (0.75, "#c9bea8"), (0.90, "#d9d0bf"), (1.00, "#f1ece3"),
    ],
    "atardecer": [
        (0.00, "#334f52"), (0.15, "#5a6e5a"), (0.35, "#8b8a5e"), (0.55, "#b89a62"),
        (0.72, "#cc8a5a"), (0.88, "#d9ad8a"), (1.00, "#f5e6d3"),
    ],
}

# Capa fija regional «Mapa 2D» (teselas OSM reproyectadas a la textura del relieve).
# La genera scripts/build_map2d.py y se añade a la lista de paletas del visor.
MAP_PALETTE = {
    "key": "mapa2d",
    "label": "Mapa 2D",
    "url": "./data/terreno3d_mapa2d.webp",
    "swatch": ["#f2efe9", "#aad3df", "#e892a2"],
    "kind": "map",
}


def local_name(element: ET.Element) -> str:
    return element.tag.rsplit("}", 1)[-1]


def normalized(value: str | None) -> str:
    text = unicodedata.normalize("NFD", value or "")
    return "".join(char for char in text if unicodedata.category(char) != "Mn").casefold().strip()


def plain_description(value: str | None) -> str:
    if not value:
        return ""
    value = re.sub(r"(?i)<br\s*/?>", " · ", value)
    value = re.sub(r"<[^>]*>", " ", value)
    return re.sub(r"\s+", " ", html.unescape(value)).strip(" ·")


def parse_coordinate_list(text: str | None) -> list[list[float]]:
    result = []
    for item in (text or "").strip().split():
        values = item.split(",")
        if len(values) < 2:
            continue
        try:
            result.append([float(values[0]), float(values[1])])
        except ValueError:
            continue
    return result


def geometry_parts(placemark: ET.Element) -> list[dict]:
    parts = []
    for element in placemark.iter():
        tag = local_name(element)
        if tag in ("Point", "LineString", "LinearRing"):
            coord_node = next((node for node in element.iter() if local_name(node) == "coordinates"), None)
            coordinates = parse_coordinate_list(coord_node.text if coord_node is not None else None)
            if tag == "Point" and coordinates:
                parts.append({"type": "Point", "coordinates": coordinates[0]})
            elif tag == "LinearRing" and len(coordinates) >= 3:
                parts.append({"type": "LineString", "coordinates": [*coordinates, coordinates[0]]})
            elif len(coordinates) >= 2:
                parts.append({"type": "LineString", "coordinates": coordinates})
        elif tag == "Track":
            coordinates = []
            for node in element.iter():
                if local_name(node) == "coord" and node.text:
                    try:
                        values = [float(value) for value in node.text.split()]
                        if len(values) >= 2:
                            coordinates.append(values[:2])
                    except ValueError:
                        continue
            if len(coordinates) >= 2:
                parts.append({"type": "LineString", "coordinates": coordinates})
    return parts


def category_for(folder: str, description: str, name: str) -> tuple[str, str]:
    haystack = normalized(f"{folder} {description} {name}")
    choices = [
        ("castillo", "Castillo medieval", ("castillo",)),
        ("cromlech", "Cromlech", ("cromlech", "cromlech")),
        ("dolmen", "Dolmen", ("dolmen",)),
        ("tumulo", "Túmulo", ("tumulo", "tumul")),
        ("monolito", "Monolito", ("monolito", "menhir")),
        ("cista", "Cista", ("cista",)),
    ]
    for identifier, label, words in choices:
        if any(word in haystack for word in words):
            return identifier, label
    return "otro", "Yacimiento"


def read_kml(path: Path, kind: str) -> list[dict]:
    if not path.exists():
        raise FileNotFoundError(f"No se encuentra el KML: {path}")
    root = ET.parse(path).getroot()
    features = []
    prefix = "route" if kind == "route" else "site"

    def visit(parent: ET.Element, folder_names: list[str]) -> None:
        for child in list(parent):
            tag = local_name(child)
            if tag == "Folder":
                folder_node = next((node for node in list(child) if local_name(node) == "name"), None)
                next_names = folder_names + ([folder_node.text.strip()] if folder_node is not None and folder_node.text else [])
                visit(child, next_names)
            elif tag == "Placemark":
                name_node = next((node for node in list(child) if local_name(node) == "name"), None)
                desc_node = next((node for node in list(child) if local_name(node) == "description"), None)
                name = name_node.text.strip() if name_node is not None and name_node.text else ""
                if kind == "route" and "ruta sin" in normalized(name):
                    name = "Tramo sin nombre"
                description = plain_description(desc_node.text if desc_node is not None else "")
                folder = " / ".join(folder_names)
                category, category_label = category_for(folder, description, name)
                for part_index, geometry in enumerate(geometry_parts(child), start=1):
                    properties = {
                        "uid": f"{prefix}-{len(features) + 1:04d}",
                        "kind": kind,
                        "name": name,
                        "description": description,
                        "folder": folder,
                        "category": category if kind == "site" else "route",
                        "categoryLabel": category_label if kind == "site" else "Camino o trazado",
                        "part": part_index,
                    }
                    features.append({"type": "Feature", "properties": properties, "geometry": geometry})
            elif tag in ("Document", "kml"):
                visit(child, folder_names)

    visit(root, [])
    return features


def feature_coordinates(features: list[dict]):
    for feature in features:
        geometry = feature["geometry"]
        pending = [geometry.get("coordinates", [])]
        while pending:
            coordinate = pending.pop()
            if isinstance(coordinate, list) and coordinate and isinstance(coordinate[0], (int, float)):
                if len(coordinate) >= 2:
                    yield float(coordinate[0]), float(coordinate[1])
            elif isinstance(coordinate, list):
                pending.extend(coordinate)


def save_geojson(path: Path, features: list[dict]) -> None:
    payload = {"type": "FeatureCollection", "features": features}
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def haversine_km(a: list[float], b: list[float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    dlon = lon2 - lon1
    dlat = lat2 - lat1
    value = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 6371.0088 * 2 * math.asin(min(1.0, math.sqrt(value)))


def line_length_km(coordinates: list[list[float]]) -> float:
    return sum(haversine_km(a, b) for a, b in zip(coordinates, coordinates[1:]))


def build_castros(route_points: list[dict], sites: list[dict]) -> tuple[list[dict], list[dict]]:
    spec = json.loads(CASTROS_JSON.read_text(encoding="utf-8"))
    kml_by_name = {normalized(point["properties"]["name"]): point for point in route_points}
    site_names = {normalized(site["properties"]["name"]) for site in sites}
    matched: set[str] = set()
    castro_features: list[dict] = []

    for item in spec["items"]:
        kml_name = item.get("kmlName")
        if kml_name:
            key = normalized(kml_name)
            point = kml_by_name.get(key)
            if point is None:
                raise ValueError(f"El KML de caminos no contiene el punto '{kml_name}' citado en {CASTROS_JSON.name}.")
            coordinates = point["geometry"]["coordinates"][:2]
            origin = "KML de caminos"
            matched.add(key)
        else:
            coordinates = item.get("coordinates")
            if not coordinates:
                raise ValueError(f"Falta la coordenada del castro añadido '{item['name']}'.")
            origin = "Añadido · contraste bibliográfico"
            if kml_name:
                matched.add(normalized(kml_name))

        properties = {
            "uid": f"castro-{item['id']}",
            "kind": "castro",
            "name": item["name"],
            "alias": item.get("alias"),
            "category": "castro",
            "categoryLabel": "Castro de la Edad del Hierro",
            "municipality": item.get("municipality"),
            "altitudeM": item.get("altitudeM"),
            "areaHa": item.get("areaHa"),
            "period": item.get("period"),
            "description": item.get("summary"),
            "origin": origin,
            "fromKml": origin == "KML de caminos",
            "coordinateNote": item.get("coordinateNote"),
            "sources": item.get("sources", []),
            "folder": "Castros de Gipuzkoa",
            "part": 1,
        }
        castro_features.append({
            "type": "Feature",
            "properties": properties,
            "geometry": {"type": "Point", "coordinates": [float(coordinates[0]), float(coordinates[1])]},
        })

    excluded = []
    for entry in spec.get("excludedFromKml", []):
        key = normalized(entry["kmlName"])
        point = kml_by_name.get(key)
        if point is None:
            raise ValueError(f"El punto excluido '{entry['kmlName']}' no aparece en el KML de caminos.")
        matched.add(key)
        excluded.append({
            "name": entry["kmlName"],
            "reason": entry["reason"],
            "aranzadiName": entry.get("aranzadiName"),
            "inAranzadi": normalized(entry.get("aranzadiName")) in site_names,
            "coordinates": point["geometry"]["coordinates"][:2],
        })

    unmatched = sorted(point["properties"]["name"] for key, point in kml_by_name.items() if key not in matched)
    if unmatched:
        raise ValueError("Puntos del KML sin clasificar en castros-gipuzkoa.json: " + ", ".join(unmatched))

    return castro_features, excluded


def load_gipuzkoa_polygon(crs) -> Polygon:
    """Polígono de Gipuzkoa (lon/lat en el GeoJSON) proyectado al CRS del MDT."""
    if not BOUNDARY_GEOJSON.exists():
        raise FileNotFoundError(f"No se encuentra el límite de Gipuzkoa: {BOUNDARY_GEOJSON}")
    payload = json.loads(BOUNDARY_GEOJSON.read_text(encoding="utf-8"))
    geometry = shape(payload["features"][0]["geometry"])
    to_utm = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
    polygon = shapely_transform(lambda x, y, z=None: to_utm.transform(x, y), geometry)
    if not polygon.is_valid:
        polygon = polygon.buffer(0)
    return polygon


def palette_entry(key: str) -> dict:
    """Metadatos de una paleta para el selector del visor (incluye 3 colores de muestra)."""
    cmap = LinearSegmentedColormap.from_list(key, PALETTES[key])
    return {
        "key": key,
        "label": key.capitalize(),
        "url": f"./data/terreno3d_{key}.webp",
        "swatch": [to_hex(cmap(stop)) for stop in (0.08, 0.55, 0.92)],
    }


def create_terrain(dem_path: Path, route_lines: list[dict], sites: list[dict], castros: list[dict],
                   palette: str = "releve", dem_fill_path: Path | None = None) -> dict:
    if not dem_path.exists():
        raise FileNotFoundError(f"No se encuentra el MDT: {dem_path}")
    cs = TERRAIN["mesh_cell_m"]          # malla 3D (m)
    ts = TERRAIN["texture_cell_m"]       # textura (m)
    sample_features = [*route_lines, *sites, *castros]
    positions = list(feature_coordinates(sample_features))
    if not positions:
        raise ValueError("Las capas no contienen coordenadas válidas.")

    with rasterio.open(dem_path) as dataset:
        crs = dataset.crs
        crs_name = str(crs)
        to_dem = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
        polygon = load_gipuzkoa_polygon(crs)
        # Ámbito modelado: Gipuzkoa + orla de terreno real de los alrededores (Navarra, Álava, Bizkaia y mar).
        footprint = polygon.buffer(TERRAIN["extent_m"], resolution=24)
        bx0, by0, bx1, by1 = footprint.bounds
        min_x = math.floor(bx0 / cs) * cs
        max_x = math.ceil(bx1 / cs) * cs
        min_y = math.floor(by0 / cs) * cs
        max_y = math.ceil(by1 / cs) * cs
        width_m = max_x - min_x
        depth_m = max_y - min_y
        cols = int(round(width_m / cs)) + 1
        rows = int(round(depth_m / cs)) + 1
        # Rejilla de textura: téxeles de 25 m centrados en los nodos de la malla de 50 m.
        tex_cols = int(round(width_m / ts)) + 1
        tex_rows = int(round(depth_m / ts)) + 1
        tex_transform = Affine(ts, 0.0, min_x - ts / 2.0, 0.0, -ts, max_y + ts / 2.0)
        raw25 = np.full((tex_rows, tex_cols), np.nan, dtype=np.float32)
        reproject(
            source=rasterio.band(dataset, 1),
            destination=raw25,
            src_transform=dataset.transform,
            src_crs=crs,
            src_nodata=dataset.nodata,
            dst_transform=tex_transform,
            dst_crs=crs,
            dst_nodata=np.nan,
            resampling=WarpResampling.bilinear,
        )
        # Relleno del MDT fuera de la cobertura LiDAR 2017 (orla en Navarra, Álava y Bizkaia):
        # MDT 25 m del IGN (WCS Elevacion25830_25). Solo se usa donde el MDT LiDAR es NoData y el
        # IGN tiene tierra (> 0,5 m; su mar es 0 o negativo). Donde no hay ninguno de los dos, es mar.
        if dem_fill_path is not None and dem_fill_path.exists():
            fill25 = np.full((tex_rows, tex_cols), np.nan, dtype=np.float32)
            with rasterio.open(dem_fill_path) as fill_ds:
                reproject(
                    source=rasterio.band(fill_ds, 1),
                    destination=fill25,
                    src_transform=fill_ds.transform,
                    src_crs=fill_ds.crs,
                    dst_transform=tex_transform,
                    dst_crs=crs,
                    dst_nodata=np.nan,
                    resampling=WarpResampling.bilinear,
                )
            fill_land = np.isfinite(fill25) & (fill25 > 0.5)
            raw25 = np.where(np.isfinite(raw25), raw25, np.where(fill_land, fill25, np.nan)).astype(np.float32)
        # Lámina de mar: solo donde el MDT es NoData (el mar real, al norte). Rejilla gruesa de 500 m
        # con 20 km de margen alrededor del ámbito (recortada a la cobertura del propio MDT).
        sea_cell = TERRAIN["sea_cell_m"]
        sb = dataset.bounds
        sxmin = max(sb.left, math.floor((min_x - TERRAIN["sea_pad_m"]) / sea_cell) * sea_cell)
        sxmax = min(sb.right, math.ceil((max_x + TERRAIN["sea_pad_m"]) / sea_cell) * sea_cell)
        symin = max(sb.bottom, math.floor((min_y - TERRAIN["sea_pad_m"]) / sea_cell) * sea_cell)
        symax = min(sb.top, math.ceil((max_y + TERRAIN["sea_pad_m"]) / sea_cell) * sea_cell)
        sea_cols = int((sxmax - sxmin) // sea_cell)
        sea_rows = int((symax - symin) // sea_cell)
        sxmax = sxmin + sea_cols * sea_cell     # rejilla exacta dentro de la cobertura del MDT
        symax = symin + sea_rows * sea_cell
        sea_transform = Affine(sea_cell, 0.0, sxmin, 0.0, -sea_cell, symax)
        probe = np.full((sea_rows, sea_cols), np.nan, dtype=np.float32)
        reproject(
            source=rasterio.band(dataset, 1),
            destination=probe,
            src_transform=dataset.transform,
            src_crs=crs,
            src_nodata=dataset.nodata,
            dst_transform=sea_transform,
            dst_crs=crs,
            dst_nodata=np.nan,
            resampling=WarpResampling.average,
        )
    valid25 = np.isfinite(raw25)
    land25 = np.where(valid25, np.maximum(raw25, 0.0), 0.0).astype(np.float32)
    mask25 = rasterize(
        [(footprint, 1)], out_shape=(tex_rows, tex_cols), transform=tex_transform,
        fill=0, all_touched=False, dtype="uint8",
    ).astype(bool)
    # Mar: por cada columna, lo que queda al norte de la tierra más septentrional (MDT > 2 m) y es
    # agua (celda sin datos del MDT o cota <= 1 m). Así el mar es solo el Cantábrico: los NoData
    # terrestres del sur y del este (fuera del vuelo LiDAR) no se confunden con agua. Las columnas
    # del borde este sin tierra toman la fila de costa de la columna anterior. Se dilata 1 celda
    # para que la lámina de agua solape bajo la costa sin dejar huecos.
    coarse_land = np.isfinite(probe) & (probe > 2.0)
    has_land = coarse_land.any(axis=0)
    row_land = np.where(has_land, coarse_land.argmax(axis=0), sea_rows)
    coast_row = row_land[has_land][-1] if has_land.any() else sea_rows
    row_land = np.where(has_land, row_land, coast_row)
    water = (~np.isfinite(probe)) | (probe <= 1.0)
    sea = water & (np.arange(sea_rows)[:, None] < row_land[None, :]) & has_land.any()
    sea_mask = binary_dilation(sea, iterations=1)
    np.packbits(sea_mask.ravel(), bitorder="little").tofile(DATA_DIR / "terreno_mar.bin")
    # Sin bisel ni deformación en el borde: la cota es la real del MDT hasta donde llega la máscara.
    # El corte vertical del bloque (paredes del mapa) se construye en el visor 3D.
    relief25 = (land25 * mask25).astype(np.float32)
    grid25 = relief25

    # ---------- malla 3D de 50 m: nodos con máscara + alturas Uint16 empaquetadas ----------
    node_mask = mask25[::2, ::2]
    grid50 = grid25[::2, ::2]
    heights_u16 = np.clip(np.rint(grid50 / TERRAIN["height_scale_m"]), 0, 65535).astype("<u2")
    heights_u16[node_mask].tofile(DATA_DIR / "terreno3d_alturas.bin")
    np.packbits(node_mask.ravel(), bitorder="little").tofile(DATA_DIR / "terreno3d_mascara.bin")

    # ---------- textura de color + sombreado a 25 m para cada paleta ----------
    min_x_km, max_x_km = min_x, max_x
    min_y_km, max_y_km = min_y, max_y
    width_km = width_m / 1000.0
    depth_km = depth_m / 1000.0
    center_x = (min_x + max_x) / 2.0
    center_y = (min_y + max_y) / 2.0
    water_rgb = np.array([43, 96, 118], dtype=np.float32) / 255.0  # mismo tono que el mar (0x2b6076)
    water_mask = (~valid25) | (land25 <= 1.0) | (~mask25)   # mar (NoData, cota <= 1 m) y fuera del ámbito
    light = LightSource(azdeg=315, altdeg=42)
    relief_norm = plt.Normalize(vmin=0.0, vmax=max(float(relief25.max()), 1.0))

    def render_palette_rgb8(key: str) -> np.ndarray:
        relief_cmap = LinearSegmentedColormap.from_list(key, PALETTES[key])
        rgb = light.shade(
            relief25,
            cmap=relief_cmap,
            norm=relief_norm,
            vert_exag=0.18,
            dx=ts,
            dy=ts,
            blend_mode="soft",
        )[..., :3]
        rgb[water_mask] = water_rgb
        return (np.clip(rgb, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)

    for key in PALETTES:
        rgb8 = render_palette_rgb8(key)
        image = Image.fromarray(rgb8, "RGB")
        if key == palette:
            # La paleta activa se guarda además como terreno3d.webp (imageUrl del visor).
            buffer = io.BytesIO()
            image.save(buffer, "WEBP", quality=TERRAIN["texture_quality"], method=6)
            payload = buffer.getvalue()
            (DATA_DIR / f"terreno3d_{key}.webp").write_bytes(payload)
            (DATA_DIR / "terreno3d.webp").write_bytes(payload)
        else:
            image.save(
                DATA_DIR / f"terreno3d_{key}.webp", "WEBP", quality=TERRAIN["texture_quality"], method=6
            )

    # ---------- mapa de normales a 50 m con los gradientes de 25 m (terreno3d_normales.webp) ----------
    rr = (np.arange(rows) * 2)[:, None]
    cc = (np.arange(cols) * 2)[None, :]

    def at25(r, c):
        return grid25[np.clip(r, 0, tex_rows - 1), np.clip(c, 0, tex_cols - 1)]

    # espacio tangente: +u = este (x), +v = norte (-z), normal = arriba
    dh_du = (at25(rr, cc + 1) - at25(rr, cc - 1)) / (2.0 * ts)
    dh_dv = (at25(rr - 1, cc) - at25(rr + 1, cc)) / (2.0 * ts)
    nx, ny, nz = -dh_du, -dh_dv, np.ones_like(dh_du)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / norm, ny / norm, nz / norm
    normal8 = np.empty((rows, cols, 3), dtype=np.uint8)
    normal8[..., 0] = np.clip((nx * 0.5 + 0.5) * 255.0 + 0.5, 0, 255)
    normal8[..., 1] = np.clip((ny * 0.5 + 0.5) * 255.0 + 0.5, 0, 255)
    normal8[..., 2] = np.clip((nz * 0.5 + 0.5) * 255.0 + 0.5, 0, 255)
    normal8[~node_mask] = (128, 128, 255)
    Image.fromarray(normal8, "RGB").save(
        DATA_DIR / "terreno3d_normales.webp", "WEBP", quality=TERRAIN["normal_quality"], method=6
    )

    # ---------- relieve 2D para Leaflet (terreno.webp, 50 m, RGBA recortado a Gipuzkoa) ----------
    cmap2d = plt.get_cmap("terrain")
    norm2 = plt.Normalize(vmin=0.0, vmax=max(float(land25.max()), 1.0))
    rgba = cmap2d(norm2(land25))
    mask2d = rasterize(
        [(polygon, 1)], out_shape=(tex_rows, tex_cols), transform=tex_transform,
        fill=0, all_touched=False, dtype="uint8",
    ).astype(np.float32)
    mask2d = gaussian_filter(mask2d, sigma=0.8)
    rgba[..., 3] = np.clip(mask2d, 0.0, 1.0) * 0.84
    rgba8 = (rgba * 255.0 + 0.5).astype(np.uint8)
    Image.fromarray(rgba8, "RGBA").resize((cols, rows), Image.LANCZOS).save(
        DATA_DIR / "terreno.webp", "WEBP", quality=TERRAIN["relief2d_quality"], method=6
    )

    to_wgs = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
    corners = [to_wgs.transform(x, y) for x, y in (
        (min_x, min_y), (min_x, max_y), (max_x, min_y), (max_x, max_y)
    )]
    west = min(point[0] for point in corners)
    east = max(point[0] for point in corners)
    south = min(point[1] for point in corners)
    north = max(point[1] for point in corners)

    terrain_meta = {
        "imageUrl": "./data/terreno.webp",
        "imageBounds": [[south, west], [north, east]],
        "crs": crs_name,
        "resolutionMeters": [cs, cs],
        "sourceResolutionMeters": [ts, ts],
        "sourceDimensions": [tex_cols, tex_rows],
        "imageDimensions": [cols, rows],
        "clip": f"Gipuzkoa (OpenStreetMap relación 349015, ODbL) + orla de {TERRAIN['extent_m']:.0f} m; el relieve 2D solo pinta Gipuzkoa",
        "source": "MDT LiDAR 2017 · GeoEuskadi / b5m",
    }
    (DATA_DIR / "terreno.json").write_text(json.dumps(terrain_meta, ensure_ascii=False, indent=2), encoding="utf-8")

    def to_world(lon: float, lat: float) -> tuple[float, float]:
        x, y = to_dem.transform(lon, lat)
        return round((x - center_x) / 1000.0, 3), round((center_y - y) / 1000.0, 3)

    routes_out = []
    for feature in route_lines:
        coords = [to_world(lon, lat) for lon, lat in feature["geometry"]["coordinates"]]
        routes_out.append(coords)

    sites_out = []
    for feature in sites:
        lon, lat = feature["geometry"]["coordinates"][:2]
        x, z = to_world(lon, lat)
        props = feature["properties"]
        sites_out.append({
            "uid": props["uid"],
            "x": x,
            "z": z,
            "category": props.get("category", "otro"),
        })

    castros_out = []
    for feature in castros:
        lon, lat = feature["geometry"]["coordinates"][:2]
        x, z = to_world(lon, lat)
        props = feature["properties"]
        castros_out.append({
            "uid": props["uid"],
            "x": x,
            "z": z,
            "name": props["name"],
        })

    terrain3d = {
        "cols": cols,
        "rows": rows,
        "widthKm": round(width_km, 3),
        "depthKm": round(depth_km, 3),
        "cellM": cs,
        "heightScale": TERRAIN["height_scale_m"],
        "boundsUtm": [round(min_x, 2), round(min_y, 2), round(max_x, 2), round(max_y, 2)],
        "crs": crs_name,
        "minElevation": 0,
        "maxElevation": int(round(float(grid50.max()))),
        "texCols": tex_cols,
        "texRows": tex_rows,
        "imageUrl": "./data/terreno3d.webp",
        "normalUrl": "./data/terreno3d_normales.webp",
        "normalScale": TERRAIN["normal_scale"],
        "palette": palette,
        "palettes": [palette_entry(key) for key in PALETTES] + [MAP_PALETTE],
        "heightsUrl": "./data/terreno3d_alturas.bin",
        "maskUrl": "./data/terreno3d_mascara.bin",
        "sea": {
            "url": "./data/terreno_mar.bin",
            "boundsUtm": [round(sxmin, 2), round(symin, 2), round(sxmax, 2), round(symax, 2)],
            "cellM": sea_cell,
            "cols": sea_cols,
            "rows": sea_rows,
        },
        "routes": routes_out,
        "sites": sites_out,
        "castros": castros_out,
    }
    (DATA_DIR / "terreno3d.json").write_text(
        json.dumps(terrain3d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    return {
        "cols": cols,
        "rows": rows,
        "width_km": width_km,
        "depth_km": depth_km,
        "nodes": cols * rows,
        "nodes_inside": int(node_mask.sum()),
        "min_elevation": 0,
        "max_elevation": int(round(float(grid50.max()))),
        "tex_cols": tex_cols,
        "tex_rows": tex_rows,
        "sea_cells": int(sea_mask.sum()),
        "center": (center_x, center_y),
    }



def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dem", required=True, type=Path, help="Ruta al GeoTIFF MDT LiDAR de 25 m")
    parser.add_argument("--palette", choices=sorted(PALETTES), default="releve",
                        help="Paleta de altura del relieve 3D (se genera una textura por paleta; ver source/paletas_alturas.jpg); por defecto releve (alto contraste)")
    parser.add_argument("--dem-fill", type=Path, default=None,
                        help="MDT 25 m de relleno para la orla fuera del vuelo LiDAR 2017 (IGN WCS Elevacion25830_25); opcional")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # La capa de caminos usa la versión reducida (34 trazados). Los puntos de
    # castros/dólmenes se leen de la versión completa, conservada como archivo de origen.
    raw_routes = read_kml(ROUTE_KML, "route")
    route_lines = [feature for feature in raw_routes if feature["geometry"]["type"] == "LineString"]
    raw_full = read_kml(FULL_KML, "route")
    route_points = [feature for feature in raw_full if feature["geometry"]["type"] == "Point"]
    sites = read_kml(SITE_KML, "site")

    # Capa de caminos: todos los tramos unidos en una única geometría continua.
    total_length = sum(line_length_km(feature["geometry"]["coordinates"]) for feature in route_lines)
    merged = {
        "type": "Feature",
        "properties": {
            "uid": "route-network",
            "kind": "route",
            "name": "Caminos milenarios",
            "description": f"Red única formada por los {len(route_lines)} tramos del KML. Se muestran unidos y con línea continua.",
            "category": "route",
            "categoryLabel": "Red de caminos",
            "segmentCount": len(route_lines),
            "lengthKm": round(total_length, 1),
            "folder": "",
            "part": 1,
        },
        "geometry": {
            "type": "MultiLineString",
            "coordinates": [feature["geometry"]["coordinates"] for feature in route_lines],
        },
    }
    save_geojson(DATA_DIR / "caminos.geojson", [merged])

    # Capa de castros: los 4 castros del KML + los recintos documentados que faltaban.
    castros, excluded = build_castros(route_points, sites)
    excluded_by_site = {normalized(entry["aranzadiName"]) for entry in excluded if entry.get("aranzadiName")}
    for site in sites:
        if normalized(site["properties"]["name"]) in excluded_by_site:
            site["properties"]["alsoInRouteKml"] = True
    save_geojson(DATA_DIR / "yacimientos.geojson", sites)
    save_geojson(DATA_DIR / "castros.geojson", castros)

    stats = create_terrain(args.dem, route_lines, sites, castros, palette=args.palette, dem_fill_path=args.dem_fill)

    print(f"Red de caminos: {len(route_lines)} tramos unidos · {total_length:.1f} km")
    print(f"Castros: {len(castros)} · {sum(1 for item in castros if item['properties']['fromKml'])} procedentes del KML")
    print(f"Yacimientos Aranzadi: {len(sites)}")
    for entry in excluded:
        state = "ya presente en Aranzadi" if entry["inAranzadi"] else "NO encontrado en Aranzadi"
        print(f"Punto del KML fuera de la capa de castros: {entry['name']} · {entry['reason']} ({state})")
    print(
        f"Modelo 3D: {stats['cols']} × {stats['rows']} nodos ({stats['nodes_inside']} con máscara de {stats['nodes']}) · "
        f"malla {TERRAIN['mesh_cell_m']:.0f} m · textura {stats['tex_cols']} × {stats['tex_rows']} ({TERRAIN['texture_cell_m']:.0f} m) · "
        f"{stats['width_km']:.2f} × {stats['depth_km']:.2f} km · "
        f"{stats['min_elevation']}–{stats['max_elevation']} m · centro UTM ({stats['center'][0]:.0f}, {stats['center'][1]:.0f}) · "
        f"orla {TERRAIN['extent_m']:.0f} m · mar {stats['sea_cells']} celdas · paleta {args.palette}"
        + (f" · relleno {args.dem_fill.name}" if args.dem_fill else "")
    )


if __name__ == "__main__":
    main()
