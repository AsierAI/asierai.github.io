# -*- coding: utf-8 -*-
"""
Descarga los datos brutos usados por el mapa:
  - WFS público de Aguas del Añarbe (GeoServer de GeoStreet: geoserver.geostreet.eu/geoserver/anarbe/wfs)
  - Río Urumea y costa (OpenStreetMap via Overpass API) para dibujar el emisario terrestre
Guarda todo en data/raw/ .
Uso:  python tools/download_data.py
"""
import json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw")
WFS_DIR = os.path.join(RAW, "wfs")
os.makedirs(WFS_DIR, exist_ok=True)
UA = {"User-Agent": "donde-va-mi-caca/1.0 (mapa didactico local)"}

WFS = ("https://geoserver.geostreet.eu/geoserver/anarbe/wfs?service=WFS&version=1.1.0"
       "&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeName=anarbe:")

# clave local -> capa WFS
LAYERS = {
    # Red de alta (AGASA)
    "alta": "anarbe_sa_red_de_alta",
    "pozos_alta": "anarbe_sa_pozo",
    "bombeos": "anarbe_sa_bombeo",
    "depuradoras": "anarbe_sa_depuradora",
    "tanques": "anarbe_sa_tanque_tormentas",
    "aliviaderos": "anarbe_sa_aliviadero",
    "vertidos": "anarbe_sa_punto_vertido",
    # Redes municipales
    "donostia_fecal": "donostia_sa_tramo_fecal",
    "donostia_unitario": "donostia_sa_tramo_unitario",
    "errenteria_fecales": "errenteria_sa_tramo_fecales",
    "errenteria_unitario": "errenteria_sa_tramo_unitario",
    "oiartzun_fecales": "oiartzun_sa_tuberias_fecales",
    "oiartzun_unitario": "oiartzun_sa_tuberias_unitario",
    "hernani_fecal": "hernani_sa_tuberia_fecal",
    "hernani_unitaria": "hernani_sa_tuberia_unitaria",
    "urnieta_fecales": "urnieta_sa_fecales",
    "usurbil_fecales": "usurbil_sa_tuberias_fecales",
    "usurbil_unitarias": "usurbil_sa_tuberias_unitarias",
    "lezo_fecales": "lezo_sa_red_fecales",
    "lezo_unitarias": "lezo_sa_unitarias",
    "lezo_colector": "lezo_sa_colector",
    "pasaia_unitaria": "pasaia_sa_unitaria",
    "pasaia_conduccion_fecal": "pasaia_sa_conduccion_fecal",
    "pasaia_colector": "pasaia_sa_colector",
}
# capas auxiliares que no entran en el cálculo pero sí se descargaron para inspección
EXTRA = {"valvulas": "anarbe_sa_valvula", "desagues": "anarbe_sa_desague",
         "retencion": "anarbe_sa_elementos_retencion", "caudalimetros": "anarbe_sa_caudalimetro"}


def fetch(url, timeout=180):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def main():
    for key, layer in list(LAYERS.items()) + list(EXTRA.items()):
        dest = os.path.join(WFS_DIR, key + ".geojson")
        if os.path.exists(dest) and os.path.getsize(dest) > 500:
            print("ya existe", key)
            continue
        try:
            data = fetch(WFS + urllib.parse.quote(layer))
            n = len(json.loads(data)["features"])
            with open(dest, "wb") as f: f.write(data)
            print(f"ok {key:24s} {n:6d} features  ({len(data)/1e6:.2f} MB)")
        except Exception as e:
            print("ERROR", key, e)
        time.sleep(0.15)

    osm_dest = os.path.join(RAW, "osm_urumea_coast.json")
    if not os.path.exists(osm_dest):
        q = """[out:json][timeout:60];
(
  way["waterway"="river"]["name"~"Urumea",i](43.24,-2.05,43.34,-1.93);
  way["natural"="coastline"](43.310,-1.990,43.340,-1.945);
);
out geom;"""
        body = urllib.parse.urlencode({"data": q}).encode()
        req = urllib.request.Request("https://overpass-api.de/api/interpreter", data=body, headers=UA)
        data = urllib.request.urlopen(req, timeout=120).read()
        with open(osm_dest, "wb") as f: f.write(data)
        print("ok OSM Urumea+costa", len(data), "bytes")
    else:
        print("ya existe osm_urumea_coast.json")
    print("Listo. Ahora:  python tools/build_network.py")


if __name__ == "__main__":
    main()
