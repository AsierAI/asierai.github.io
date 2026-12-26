# Miramar 3D · Entorno del Palacio de Miramar

**Donostia / San Sebastián · Modelo digital del entorno, modelo arquitectónico del palacio y visor 3D interactivo**

![Vista general del visor Miramar 3D](screenshots/01_general.png)

Proyecto de contexto y comunicación arquitectónica: reconstruye en 3D **84,6 ha** alrededor del Palacio de Miramar a partir de LiDAR 2017 de GeoEuskadi / b5m, OpenStreetMap y ortofoto 2025 de b5m. Incluye un **modelo arquitectónico interpretativo del palacio** (36.196 triángulos), **189 huellas de edificios** de contexto, **506 árboles** detectados con LiDAR, la bahía de La Concha, el viario, los jardines y las playas de Ondarreta y La Concha.

> Es un modelo de **contexto, anteproyecto y comunicación**. No es un levantamiento topográfico ni un modelo de ejecución. El palacio es una reconstrucción volumétrica reconocible a partir de la huella OSM y las alturas LiDAR, no una copia constructiva.

---

## 1. Abrir el visor

La forma más rápida, sin instalar nada:

```text
Doble clic en  abrir-mapa.bat
```

Se abre `http://localhost:8018/` en el navegador. El visor y todos los datos son locales (incluidas las fuentes tipográficas); no necesita Internet.

También se puede lanzar a mano:

```powershell
.\.venv\Scripts\python.exe scripts\serve_viewer.py
# o en otro puerto:
.\.venv\Scripts\python.exe scripts\serve_viewer.py 8020 --no-browser
```

Si se ha modificado el código o los datos del visor y no existe `viewer/dist`, hay que recompilar:

```powershell
cd viewer
npm install        # solo la primera vez
npm run build
```

---

## 2. Qué se ha construido

| Producto | Archivo | Contenido |
|---|---|---|
| Visor 3D interactivo | `viewer/dist/` | Three.js 0.188 + Vite 8, autocontenido |
| Escena GLB completa | `cad/miramar_entorno.glb` (4,6 MB) | Terreno 4 m con colores de relieve, mar, palacio, edificios y arbolado (203.420 triángulos) |
| GLB del palacio | `viewer/public/data/palace.glb` (1,3 MB) | 36.196 triángulos, 15 materiales PBR |
| GLB del entorno construido | `cad/miramar_entorno_construido.glb` (1,4 MB) | Palacio + edificios de contexto |
| CAD DXF | `cad/miramar_entorno.dxf` (46,7 MB) | R2013, 15 capas temáticas, UTM 30N; auditoría ezdxf: 0 errores |
| Rhino 3DM | `cad/miramar_entorno.3dm` (3,4 MB) | Rhino 7, mismas capas y mallas que el DXF |
| MDT ASCII | `cad/miramar_mdt_2m.asc` (1,1 MB) | ESRI ASCII Grid, 2 m, ETRS89 UTM 30N |
| Memoria técnica | `docs/memoria_tecnica.md` | Fuentes, método, capas, control de calidad y límites |
| Capturas | `screenshots/` | Vistas del visor en escritorio y móvil |

### El palacio en cifras

- **Huella OSM:** way `184853018`; centro aproximado `581.229, 4.796.243` UTM 30N.
- **Orientación:** eje mayor a **−28,4°** respecto al este; marco local (u, v) alineado con la fachada.
- **Malla:** 72.686 vértices, 36.196 triángulos, 15 materiales PBR.
- **Zócalo:** cota de referencia 24,2 m s.n.m.; zócalo de piedra de 4 m y tres niveles de ladrillo.
- **Torre occidental:** fuste cuadrado de ladrillo, galería octogonal acristalada con entramado de madera, chapitel de pizarra y veleta; cota máxima ~51 m s.n.m. (coherente con el pico LiDAR de 50,8 m).
- **Cubiertas:** teja cerámica a dos aguas, gabletes de entramado claro con vigas oscuras, chimeneas, buhardillas y galería de madera de dos alturas en la fachada norte.
- **Materiales:** ladrillo, piedra, piedra clara, crema, madera, teja, pizarra, vidrio, marcos, terracota y metales oscuros.

### El entorno en cifras

| Parámetro | Valor |
|---|---|
| Ámbito | 920 × 920 m = **84,64 ha** (UTM 30N: X 580.760–581.680, Y 4.795.900–4.796.820) |
| Centro WGS84 | 43,315693° N, 1,998398° O |
| CRS | EPSG:25830 · ETRS89 / UTM 30N |
| Datum vertical | EGM08-REDNAP (alturas ortométricas del LiDAR 2017) |
| Cotas | −1,65 a 77,52 m s.n.m. · desnivel 79,17 m |
| Pendientes sobre el MDT | media 9,7 % · mediana 1,2 % · p90 28,7 % (incluye mar y playas llanas) |
| LiDAR | 9 teselas de 500 m · 15.197.290 puntos · **6.626.476** dentro del ámbito · 143.138 descartados por ruido/outliers |
| MDT | 461 × 461 nodos a 2 m · cobertura directa 81,6 % · 39.155 celdas rellenas |
| Bahía y playas | 39,3 ha de lámina de agua modelada; playas de Ondarreta y La Concha |
| Edificios de contexto | 189 huellas OSM (188 volúmenes válidos) · 175 alturas por LiDAR nDSM · 68 cubiertas a dos aguas |
| Arbolado | 506 árboles (32 coníferas) por máximos locales de copa LiDAR a 10 m |
| Viario | 89 calles · 146 caminos y sendas · 23 escaleras · 17 muros/taludes · 14 túneles |
| Curvas de nivel | 310 polilíneas (254 menores de 1 m + 56 maestras de 5 m) |
| Toponimia | 25 etiquetas principales |
| Ortofoto | 2048 × 2048 px, ortofoto 2025 de b5m (0,45 m/px) |

---

## 3. El visor

### Modos de vista

1. **Relieve** — lectura temática del territorio: cubiertas del suelo (parque, bosque, playa, urbano) con iluminación cálida y curvas de nivel.
2. **Ortofoto** — ortofoto 2025 proyectada sobre el MDT 2 m; el resto de capas 3D se mantiene.
3. **Pendientes** — mapa de pendientes del terreno con leyenda de 0 a 40+ %.
4. **Técnico** — lectura de maqueta clara, con el terreno en tonos hueso y el palacio y el arbolado en color.

### Capas

- Palacio de Miramar
- Edificios de contexto
- Arbolado LiDAR
- Viario, paseos y muros
- Mar y línea de costa
- Curvas de nivel 1 / 5 m
- Nube de puntos LiDAR (39.458 puntos de trabajo)
- Toponimia y etiquetas

### Encuadres y controles

- Vistas: **General, Palacio, Parque, Jardines, Bahía y Planta**.
- Arrastrar: orbitar · rueda: acercar/alejar · botón derecho: desplazar.
- Botones `+`, `−`, reset, órbita automática.
- Atajos: `1`–`4` cambian de modo; `R` vuelve a la vista general; `Esc` cierra la ficha.
- Al pasar el puntero sobre el terreno: coordenadas UTM, cota y pendiente local.
- Ficha del modelo: fuentes, cifras, límites y descarga directa.

### Capturas

| Vista general (Relieve) | Vista del palacio |
|---|---|
| ![General](screenshots/01_general.png) | ![Palacio](screenshots/02_palacio.png) |

| Ortofoto 2025 | Pendientes |
|---|---|
| ![Ortofoto](screenshots/03_ortofoto.png) | ![Pendientes](screenshots/04_pendientes.png) |

| Técnico | Planta |
|---|---|
| ![Técnico](screenshots/05_tecnico.png) | ![Planta](screenshots/06_planta.png) |

| Bahía de La Concha | Jardines |
|---|---|
| ![Bahía](screenshots/07_bahia.png) | ![Jardines](screenshots/08_jardines.png) |

| Móvil (390 × 844) | Ficha del modelo |
|---|---|
| ![Móvil](screenshots/10_movil.png) | ![Ficha](screenshots/09_ficha.png) |

Hoja de contactos: [`screenshots/00_contacto.jpg`](screenshots/00_contacto.jpg).

---

## 4. Estructura del proyecto

```text
miramar/
├─ abrir-mapa.bat                  servidor local + navegador (http://localhost:8018)
├─ README.md
├─ requirements.txt                dependencias Python del pipeline
├─ .venv/                          entorno Python 3.14 del proyecto
├─ cad/
│  ├─ miramar_entorno.dxf          46,7 MB · DXF R2013 · 15 capas · auditoría 0 errores
│  ├─ miramar_entorno.3dm          3,4 MB · Rhino 7
│  ├─ miramar_entorno.glb          escena completa (terreno + mar + palacio + edificios + árboles)
│  ├─ miramar_entorno_construido.glb
│  └─ miramar_mdt_2m.asc           MDT 2 m ESRI ASCII Grid
├─ data/
│  ├─ raw/
│  │  ├─ lidar_tiles/              9 teselas LAZ (128 MB) · LiDAR 2017 GeoEuskadi
│  │  ├─ osm_miramar.json          snapshot Overpass (1.490 elementos)
│  │  ├─ ortho_miramar.jpg         ortofoto 2025 (2048 px)
│  │  └─ ortho_miramar.txt         metadatos y atribución de la ortofoto
│  └─ processed/
│     ├─ dem.npz                   MDT 2 m + techos de edificio + techo de vegetación
│     ├─ lidar_stats.json          estadísticas LiDAR
│     ├─ lidar_sample.npz          muestra clasificada (39.458 puntos)
│     ├─ vectors.json              edificios, viario, mar, muros, coberturas, POIs
│     ├─ vegetation.json           506 árboles
│     ├─ contours.json             curvas 1 m / 5 m
│     ├─ palace_mesh.npz           malla del palacio por materiales
│     └─ palace.json               metadatos y estadísticas del palacio
├─ docs/
│  └─ memoria_tecnica.md           memoria completa (método, capas, QA, límites)
├─ screenshots/                    capturas del visor
├─ scripts/
│  ├─ geo_utils.py                 bbox, CRS, clase DEM, utilidades
│  ├─ download_lidar.py            descarga de teselas LAZ de GeoEuskadi
│  ├─ fetch_osm.py                 consulta Overpass
│  ├─ fetch_ortho.py               WMS b5m / PNOA
│  ├─ process_lidar.py             MDT 2 m, techos, muestra LiDAR
│  ├─ build_vectors.py             OSM + MDT → vectores, mar, coberturas, POIs
│  ├─ build_vegetation.py          detección de arbolado
│  ├─ build_contours.py            curvas de nivel
│  ├─ build_palace.py              modelo arquitectónico del palacio
│  ├─ meshkit.py                   kit de mallas y materiales del palacio
│  ├─ build_glb.py                 palace.glb + buildings.glb + entorno construido
│  ├─ build_viewer_data.py         terrain.json, sea.json, layers.json, meta.json…
│  ├─ build_full_glb.py            miramar_entorno.glb completo
│  ├─ build_cad.py                 DXF + ASC
│  ├─ build_3dm.py                 copia Rhino
│  ├─ build_all.py                 pipeline Python completo
│  ├─ build_all.ps1                pipeline + compilación del visor
│  └─ serve_viewer.py              servidor local del visor
└─ viewer/
   ├─ index.html
   ├─ package.json
   ├─ public/
   │  ├─ data/                     terrain, sea, layers, labels, lidar, palace.glb…
   │  ├─ cad/                      copias descargables DXF/3DM/GLB/ASC
   │  └─ fonts/                    fuentes woff2 autoalojadas
   ├─ src/{main.js,style.css,fonts.css}
   └─ dist/                        visor compilado
```

---

## 5. Reproducir el modelo

### 5.1 Requisitos

- Python 3.14 (probado con 3.14.4). El proyecto ya incluye `.venv` con las dependencias de `requirements.txt`.
- Node.js 20+ y npm para recompilar el visor.

Si se empieza de cero:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 5.2 Pipeline completo

```powershell
# 1) Descargas (solo si no hay datos raw; se cachean)
.\.venv\Scripts\python.exe scripts\download_lidar.py
.\.venv\Scripts\python.exe scripts\fetch_osm.py --force
.\.venv\Scripts\python.exe scripts\fetch_ortho.py

# 2) Todo el procesado + CAD + GLB (unos 2 min)
.\.venv\Scripts\python.exe scripts\build_all.py

# 3) Compilar el visor
cd viewer
npm install
npm run build
cd ..
```

O en un solo paso, si `npm.cmd` está en el PATH:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build_all.ps1
```

Orden detallado del pipeline:

```text
download_lidar.py       →  9 teselas LAZ (128 MB)
fetch_osm.py            →  data/raw/osm_miramar.json
fetch_ortho.py          →  data/raw/ortho_miramar.jpg
process_lidar.py        →  dem.npz, lidar_sample.npz, lidar_stats.json
build_vectors.py        →  vectors.json
build_vegetation.py     →  vegetation.json
build_contours.py       →  contours.json
build_palace.py         →  palace_mesh.npz, palace.json
build_glb.py            →  palace.glb, buildings.glb, miramar_entorno_construido.glb
build_viewer_data.py    →  viewer/public/data/{terrain,sea,layers,labels,lidar,meta}.json
build_full_glb.py       →  cad/miramar_entorno.glb
build_cad.py            →  cad/miramar_entorno.dxf, miramar_mdt_2m.asc
build_3dm.py            →  cad/miramar_entorno.3dm
cd viewer && npm run build → viewer/dist
```

---

## 6. Fuentes y licencias

| Fuente | Uso | Licencia / atribución |
|---|---|---|
| **LiDAR 2017 · GeoEuskadi / b5m** (Gobierno Vasco / Diputación Foral de Gipuzkoa) | MDT 2 m, alturas de cubiertas, arbolado, nube de puntos | Datos abiertos; atribución GeoEuskadi / b5m |
| **OpenStreetMap** (Overpass, snapshot 26-12-2026) | Huellas de edificios, palacio, viario, caminos, costas, parques y toponimia | © colaboradores de OpenStreetMap · ODbL 1.0 |
| **Ortofoto 2025 · b5m** (Diputación Foral de Gipuzkoa / Gobierno Vasco) | Textura del terreno en modo Ortofoto | Atribución b5m / Gobierno Vasco |
| **Elaboración propia** | Modelo arquitectónico del palacio, MDT, GLB, CAD, visor y textos | Proyecto Miramar 3D |

Las fuentes tipográficas (DM Mono, Instrument Serif, Manrope) se distribuyen bajo SIL Open Font License 1.1 y se incluyen autoalojadas en `viewer/public/fonts/`.

---

## 7. Precisión, límites y advertencias

- **Modelo de contexto:** válido para análisis de emplazamiento, volumetría, ocupación, orientación, pendientes, comunicación y maquetas de contexto. No es apto para ejecución, drenaje, rasantes, movimiento de tierras ni levantamiento.
- **MDT:** el 18,4 % de las celdas (39.155) no tienen punto de suelo LiDAR directo (mar, edificios, vegetación densa) y se rellenan con vecino más cercano + 260 iteraciones de relajación armónica + gaussiano σ = 0,7 celdas. Bajo el mar el relleno queda en torno a 1,0–1,1 m; la lámina de agua del visor se fija en **1,30 m** para cubrirlo.
- **Palacio:** reconstrucción volumétrica interpretativa, no un levantamiento. La planta se inspira en la huella OSM (way 184853018) y las alturas en el LiDAR (torre al oeste, pico 50,8 m). Los bloques, gabletes, torre, galería y huecos se han compuesto con proporciones verosímiles; no reproducen huecos, materiales ni detalles constructivos reales.
- **Edificios de contexto:** 175 de 189 huellas toman la altura del LiDAR (percentil 85 de clase 6 menos cota de suelo); el resto usa `height`, `building:levels` o tipología. Las cubiertas a dos aguas son simplificaciones sobre el rectángulo orientado mínimo. Una huella degenerada de 3 vértices no genera volumen (188 válidos).
- **Arbolado:** proxies genéricos asignados a máximos locales de copa LiDAR (clases 3–5) en ventana de 10 m, con separación mínima de 5 m. La altura visual se limita a 27 m; el máximo LiDAR bruto es 39,1 m. No identifica especies ni sustituye un inventario arbóreo.
- **Ortofoto:** 0,45 m/px sobre un ámbito de 920 m; se proyecta con UV calculadas desde UTM.
- **Datum:** el LAZ declara EPSG:32630 (WGS84 / UTM 30N) y se trabaja en EPSG:25830 (ETRS89 / UTM 30N), diferencia subdecimétrica. Alturas ortométricas EGM08-REDNAP.
- **Mar:** la malla de agua es una triangulación Delaunay de 6.732 vértices y 12.793 triángulos; el shader es estilizado (no es una simulación hidrodinámica).
- **No incluido:** IFC/BIM, DWG, nube de puntos completa, inventario de especies, levantamiento del palacio ni documentación de ejecución.

---

## 8. Créditos

**Miramar 3D** — Proyecto de arquitectura y visualización. Datos abiertos de GeoEuskadi / b5m, OpenStreetMap y b5m. Elaboración propia, diciembre de 2026.

Para una explicación detallada del método, capas y controles de calidad, consultar [`docs/memoria_tecnica.md`](docs/memoria_tecnica.md).
