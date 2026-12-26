# Miramar 3D — Memoria técnica

**Proyecto:** Miramar 3D · Entorno del Palacio de Miramar  
**Ubicación:** Donostia / San Sebastián (Gipuzkoa)  
**Ámbito:** 920 × 920 m centrados en el Palacio de Miramar  
**Fecha:** 26 de diciembre de 2026  
**Software:** Python 3.14, Three.js 0.188, Vite 8, ezdxf, rhino3dm, trimesh, laspy, scipy, shapely, pyproj  
**Versión:** 1.0

---

## 1. Objeto y alcance

El proyecto reconstruye en 3D el entorno del Palacio de Miramar con tres capas de información:

1. **Territorio:** MDT de 2 m obtenido de LiDAR clasificado 2017 (GeoEuskadi / b5m), con el mar, las playas de Ondarreta y La Concha, los jardines y la ladera.
2. **Entorno construido:** edificios de contexto extruidos con alturas derivadas de LiDAR, viario, caminos, escaleras, muros, túneles y toponimia de OpenStreetMap.
3. **Palacio de Miramar:** modelo arquitectónico interpretativo propio, reconocible por su planta, su torre occidental con galería octogonal, sus cubiertas de teja, gabletes de entramado y galería de madera.

El resultado se entrega en cinco formatos utilizables: **visor web interactivo**, **GLB completo**, **GLB del palacio**, **DXF** y **3DM**, además del **MDT ASCII**.

No es un levantamiento topográfico ni un modelo de ejecución. El apartado 9 detalla los límites de uso.

---

## 2. Ámbito y sistema de referencia

| Parámetro | Valor |
|---|---|
| BBox UTM 30N | X 580.760 – 581.680 · Y 4.795.900 – 4.796.820 |
| Dimensiones | 920 × 920 m = 84,64 ha |
| Centro UTM | 581.220, 4.796.360 |
| Centro WGS84 | 43,315693° N, 1,998398° O |
| CRS | EPSG:25830 · ETRS89 / UTM huso 30N |
| CRS declarado en LAZ | EPSG:32630 (WGS84 / UTM 30N) |
| Datum vertical | EGM08-REDNAP (alturas ortométricas) |
| Cotas del MDT | −1,65 a 77,52 m s.n.m. (desnivel 79,17 m) |
| Lámina de agua del visor | 1,30 m (cubre el relleno LiDAR de la bahía, ~1,0–1,1 m) |
| Ortofoto | 2048 × 2048 px; bbox 580.748–581.692 / 4.795.888–4.796.832; ~0,45 m/px |

El eje mayor del palacio se ha fijado en **−28,4°** respecto al este. El marco local `(u, v)` se apoya en el centroide de la huella OSM (`581.228,96 / 4.796.242,91`) y permite construir el palacio en coordenadas cómodas y transformarlo después a UTM y a coordenadas del visor.

---

## 3. Fuentes de datos y licencias

### 3.1 LiDAR 2017 · GeoEuskadi / b5m

- **URL:** `https://geo.euskadi.eus/lidar/DatosDescarga/LIDAR/LIDAR_2017_ETRS89/064/`
- **Teselas:** 9 archivos LAZ de 500 × 500 m: `5805-47955` a `5815-47965` (128,1 MB).
- **Puntos:** 15.197.290 en las teselas; **6.626.476** dentro del ámbito (con margen de 30 m para el procesado).
- **Clases válidas en el bbox:** 1 (76.085), 2 suelo (2.982.397), 3 vegetación baja (792.721), 4 vegetación media (239.075), 5 vegetación alta (1.938.390), 6 edificación (597.808).
- **Descartados:** 143.138 puntos por ruido (clases 7 y 18) o cota fuera de rango.
- **Uso:** MDT de suelo, techos de edificación (clase 6), techos de vegetación (clases 3–5), muestra LiDAR del visor.

### 3.2 OpenStreetMap

- **Captura:** Overpass API, 26-12-2026, 1.490 elementos (995 ways, 482 nodos, 13 relaciones), 27,9 MB de JSON.
- **Consulta:** edificios (ways y relaciones), `building:part`, viario, barreras, naturales, costas, leisure, landuse, man_made, amenity, turismo, historic, lugares de culto, árboles y POIs.
- **Uso:** huellas de edificios y del palacio, alturas OSM de respaldo, viario, caminos, escaleras, muros, playas, parques, jardines, mar (relación `7303354`, bahía de La Concha), línea de costa, toponimia.
- **Licencia:** © colaboradores de OpenStreetMap · ODbL 1.0.

### 3.3 Ortofoto 2025 · b5m

- **Servicio:** WMS `https://b5m.gipuzkoa.eus/ogc/wms/gipuzkoa_ort_wms`, capa `orto2025` (se intentó primero la capa de agosto de 2025, que devolvió XML; se usó `orto2025` como alternativa válida).
- **Uso:** textura del terreno en el modo Ortofoto del visor. No se usa en CAD ni en el GLB.
- **Atribución:** Ortofoto 2025 · b5m (Diputación Foral de Gipuzkoa) / Gobierno Vasco.

### 3.4 Fuentes tipográficas

DM Mono, Instrument Serif y Manrope, bajo SIL Open Font License 1.1. Se han descargado en `viewer/public/fonts/` (8 archivos woff2, 167 kB) y se sirven en local mediante `viewer/src/fonts.css`. El visor no realiza peticiones a Internet.

### 3.5 Imágenes de referencia

Para interpretar la arquitectura del palacio se consultaron fotografías públicas de Wikimedia Commons y la web del propio palacio. **No se ha incorporado ninguna imagen al proyecto**: solo se usaron como referencia visual para la reconstrucción volumétrica. Los derechos de esas imágenes pertenecen a sus autores.

---

## 4. Pipeline de datos

### 4.1 Descarga y procesado LiDAR (`process_lidar.py`)

1. Lectura por bloques de 2.000.000 de puntos con `laspy` (sin cargar las 15,2 M de puntos en memoria de golpe).
2. Filtrado: `−5 < z < 250 m`, exclusión de clases 7 y 18; recorte al bbox con margen de 30 m.
3. **MDT:** media de puntos de suelo (clase 2) por celda de 2 m; 461 × 461 nodos.
4. Celdas sin suelo (39.155; 18,4 %): inicialización por vecino más cercano (`distance_transform_edt`) y **260 iteraciones de relajación armónica** (media de los cuatro vecinos). Suavizado gaussiano final σ = 0,7 celdas.
5. **Techo de edificios:** máximo de puntos clase 6 por celda de 2 m (`bld_top`).
6. **Techo de vegetación:** máximo de puntos de clases 3–5 por celda (`veg_top`) y altura de copa `canopy_h = veg_top − MDT`.
7. **Muestra de trabajo:** 1 punto por celda de 5 m y categoría (suelo, edificación, vegetación, otros), con topes por categoría: 16.000 / 14.000 / 14.000 / 3.000. Resultado: 39.458 puntos.

Resultados:

| Indicador | Valor |
|---|---|
| Cobertura directa de suelo | 81,6 % |
| Celdas rellenas | 39.155 |
| Pendiente media / mediana / p90 | 9,68 % / 1,19 % / 28,66 % |
| Cota mínima / máxima | −1,65 / 77,52 m s.n.m. |
| Desnivel | 79,17 m |

*La pendiente media incluye el mar y las playas llanas; en la ladera urbana los valores son muy superiores.*

### 4.2 Vectores y capas (`build_vectors.py`)

- **Edificios:** 7 relaciones multipolígono + ways; recorte al borde del ámbito; simplificación 0,10 m; exclusión de áreas < 14 m².
- **Alturas:** 175 de 189 huellas usan LiDAR nDSM (percentil 85 de `bld_top` en el interior de la huella, con buffer de 0,9 m, menos cota de suelo). El resto: `height` (0), `building:levels` (0), tipo `yes` (11), `allotment_house` (1), `apartments` (1), `residential` (1). La altura mínima/máxima resultante es 2,9 / 32,5 m; la mediana 14,6 m.
- **Cubiertas:** 68 huellas pequeñas se marcan como `gable`; en el GLB se construye una cubierta a dos aguas sobre el rectángulo orientado mínimo si el cociente área/rectángulo ≥ 0,48. El resto son cubiertas planas.
- **Palacio:** se excluye la huella `way-184853018` del conjunto genérico y se modela aparte.
- **Viario:** 89 calles, 146 caminos/sendas, 23 escaleras, 17 muros/taludes y 14 túneles (estos últimos no se dibujan en superficie). Anchuras por tipología; densificación 2,5 m para ribbons y CAD.
- **Mar:** polígono de la bahía (relación OSM `7303354`, clip al ámbito), 27 vértices; 39,3 ha.
- **Coberturas:** 105 polígonos (44 jardines, 8 praderas, 6 bosques, 4 playas, 4 zonas de juego, 3 parques, 1 matorral, 1 pista) que se rasterizan a una malla de 461 × 461 para los colores del modo Relieve.
- **POIs:** 50 elementos con nombre; 25 etiquetas finales tras selección y deduplicación.

### 4.3 Arbolado (`build_vegetation.py`)

- Máximos locales de `canopy_h` suavizado (σ = 0,8 celdas) en ventana de 10 m (5 × 5 celdas).
- Umbral mínimo 2,8 m; exclusión de puntos interiores a edificios y al palacio (buffer 0,8 m).
- Separación mínima de 5,0 m; altura visual limitada a 27 m; radio de copa `r = clip(0,24·h + 0,7; 1,3; 5,2)`.
- Tipo genérico: 18 % coníferas entre árboles de altura bruta ≥ 13 m; el resto frondosas. Ocho tonos de verde asignados de forma determinista por posición.
- Resultado: **506 árboles** (32 coníferas; altura visual 3,0–27,0 m; máximo LiDAR bruto 39,1 m).

### 4.4 Curvas de nivel (`build_contours.py`)

- Sobre el MDT suavizado (σ = 0,75 celdas).
- 254 curvas menores de 1 m (niveles no múltiplos de 5) y 56 maestras de 5 m; 13.965 vértices simplificados a 0,35 m.

### 4.5 Modelo del palacio (`build_palace.py` + `meshkit.py`)

Se construye en un marco local `Frame(origin, U, V)` que transforma `(u, v, w)` a coordenadas del visor `(x este, y cota, z = −norte)`. El modelo se acumula en 15 buckets de material y se triangula con primitivas propias.

**Composición:**

- **Eje y planta:** huella OSM `184853018`, centroide `581.228,96 / 4.796.242,91`, giro −28,4°. Cota de suelo 24,2 m s.n.m.
- **Cuerpos:** ala oeste baja; cuerpo principal oeste con torre; enlace central; cuerpo principal este; enlace bajo este; ala sur; ala este de 40 m en dirección norte-sur; y hasta 9 gabletes cruzados en fachadas norte y sur.
- **Zócalo y muros:** zócalo de piedra hasta 4,0 m; ladrillo hasta la cornisa; bandas de piedra clara a la altura del zócalo y del alero; cimentación de 2,6–3,0 m para absorber la pendiente del terreno.
- **Cubiertas:** teja cerámica a dos aguas con alero de 0,58 m, hastiales de ladrillo o entramado, vigas de madera, lima y tabla de alero. Los gabletes de entramado llevan zapata, postes, tornapuntas, tirante y ventana central con marco de madera.
- **Huecos:** ventanas de 1,05 × 1,85 m con marco claro, vidrio oscuro, parteluces y alféizar; niveles a 2,35, 6,55 y 10,35 m según la altura del alero; ventanas más pequeñas en gabletes y torre.
- **Torre occidental:** fuste cuadrado de 8,5 m de lado, zócalo de piedra, ladrillo oscuro, bandas y esquinas de sillar; ventanales a 6,6, 10,6 y 14,4 m; balcón corrido octogonal; galería octogonal de 4,95 m de radio con ventanales oscuros y carpintería de madera; alero y chapitel octogonal de pizarra; veleta. Cota máxima 51,2 m s.n.m. (LiDAR: 50,8 m).
- **Galería de madera (veranda):** adosada a la fachada norte del cuerpo oeste, 10,2 m de longitud, 2,45 m de fondo, dos alturas; forjado, pies derechos, barandillas con balaustres, cobertizo de pizarra y viga de alero.
- **Terraza y escalinata:** plataforma de piedra al norte, murete oeste, balaustradas y cuatro peldaños.
- **Portada este:** arco de medio punto de 3,7 m de luz en piedra, dovelas, jambas, clave, remate y puerta de hierro; un muro bajo la une al ala este.

**Materiales (15 usados de 17 definidos):** `brick`, `brick_dark`, `stone`, `stone_dark`, `stone_light`, `cream`, `timber`, `timber_light`, `roof_tile`, `roof_dark`, `roof_slate`, `glass`, `frame`, `door`, `terracotta`, `metal_dark`, `verdigris`. La malla final usa 15; `door` y `verdigris` quedan definidos como reserva.

**Resultado:** 72.686 vértices, 36.196 triángulos, 15 materiales; bounds del visor `[-44,8, 21,2, 68,9]` a `[78,5, 51,2, 177,6]`.

### 4.6 Datos del visor (`build_viewer_data.py`)

- `terrain.json`: 461 × 461 cotas (2 decimales), coberturas como texto (un carácter por nodo), bbox de ortofoto.
- `sea.json`: triangulación Delaunay de la bahía con puntos de contorno cada 4 m y malla interior de 8 m; 6.732 vértices y 12.793 triángulos; atributo `shore` = distancia normalizada a la costa (0 en la orilla, 1 mar adentro) para el gradiente de color.
- `layers.json`: viario, escaleras, muros, túneles, estanques, línea de costa y anillo del mar.
- `labels.json`: 25 etiquetas; `lidar.json`: 39.458 puntos clasificados; `ortho.jpg`: ortofoto 2025; `palace.glb`, `buildings.glb`.
- `meta.json`: estadísticas, vistas de cámara, fuentes y rutas de descarga.

### 4.7 GLB (`build_glb.py` + `build_full_glb.py`)

- **`palace.glb`:** mallas del palacio por material, PBR, `doubleSided`.
- **`buildings.glb`:** 188 volúmenes; muros + cubierta plana o a dos aguas; paletas de muros y cubiertas; PBR.
- **`miramar_entorno_construido.glb`:** unión de los dos anteriores.
- **`miramar_entorno.glb` (completo, 4,6 MB):**
  - terreno 4 m con colores de relieve por vértice: 53.361 vértices, 105.800 triángulos;
  - arbolado simplificado (troncos, icosaedros y conos): 39.504 vértices, 45.528 triángulos;
  - mar con material PBR translúcido;
  - palacio (15 geometrías) y edificios (20 geometrías);
  - total: 203.420 triángulos, 38 geometrías, bounds `[-467,5, -1,6, -460,0]` a `[469,0, 91,7, 469,7]` en coordenadas del visor.

### 4.8 CAD (`build_cad.py` + `build_3dm.py`)

**DXF R2013 (`miramar_entorno.dxf`, 46,7 MB), 15 capas:**

| Capa | Contenido |
|---|---|
| `TER_TERRENO_MDT` | Malla regular de 4 m: 231 × 231 nodos, 105.800 caras 3DFACE |
| `TER_CURVAS_1M` | 254 curvas menores de 1 m |
| `TER_CURVAS_5M` | 56 curvas maestras de 5 m |
| `EDF_PALACIO` | 36.196 caras 3DFACE del palacio |
| `EDF_EDIFICIOS` | 1.741 caras de los edificios de contexto |
| `TER_MUROS` | 918 caras de muros y taludes |
| `VIA_CALZADAS` | 89 ejes de calzada |
| `VIA_CAMINOS` | 146 caminos y sendas |
| `VIA_ESCALERAS` | 23 escaleras |
| `VIA_TUNELES` | 14 trazados de túnel |
| `HID_AGUA` | Mar, estanques y línea de costa |
| `VEG_ARBOLADO` | 506 círculos de copa |
| `TXT_TOPONIMIA` | 25 etiquetas |
| `TXT_COTAS` | Etiquetas de cota y coordenadas de esquina |
| `LIM_BORDE` | Límite del modelo y norte |

La auditoría de `ezdxf` devuelve **0 errores y 0 correcciones**. El MDT ASCII se escribe con la primera fila al norte y `xllcorner/yllcorner` desplazados media celda.

**3DM Rhino 7 (`miramar_entorno.3dm`, 3,4 MB):** mismas capas y contenidos principales; terreno 231 × 231 (52.900 caras), palacio en 15 mallas por material, 188 edificios, muros, ejes, curvas, agua y 506 círculos de arbolado.

---

## 5. Visor web

### 5.1 Arquitectura

- **Three.js 0.188**, `OrbitControls`, `GLTFLoader`, `BufferGeometryUtils`, `WebGLRenderer` con `ACESFilmicToneMapping`, sombras `PCFShadowMap` (4096²) y `SRGBColorSpace`.
- **Terreno:** `BufferGeometry` indexada de 212.521 vértices con tres atributos de color (relieve, pendientes, técnico), UV para la ortofoto y normales calculadas. Un faldón lateral de 2,4 m de profundidad permite leer el modelo como maqueta.
- **Mar:** `ShaderMaterial` con oleaje en vértice, normales procedurales, fresnel, brillo solar y espuma en la orilla; el atributo `shore` controla el gradiente de profundidad. Una lámina de agua lejana a cota −6 m prolonga la bahía hasta el horizonte sin z-fighting.
- **Ortofoto:** textura 2048 px con anisotropía máxima; UV calculadas a partir del bbox UTM.
- **Edificios y palacio:** GLB con materiales PBR, sombras activadas y `DoubleSide`.
- **Arbolado:** `InstancedMesh` separado para frondosas y coníferas, con copa (icosaedros fusionados) y tronco (cilindro); color por instancia; 506 árboles.
- **Viario:** geometría procedural de ribbons con ensanche de junta, materiales por tipo (calzada, camino, escalera, muro) y `polygonOffset` para evitar z-fighting con el terreno.
- **Curvas:** `LineSegments` con dos materiales (menores/mayores) y opacidad adaptada al modo.
- **Nube LiDAR:** `Points` con color por clase.
- **Etiquetas:** HTML superpuesto proyectado con `Vector3.project`; los hitos principales se muestran siempre y los secundarios solo a menos de 105 m.
- **Rendimiento:** sombras estáticas (`shadowMap.autoUpdate = false`; se marcan como `needsUpdate` al cambiar capas); `pixelRatio` limitado a 2; el bucle de render solo actualiza agua, controles, brújula y etiquetas.

### 5.2 Modos de vista

- **Relieve:** color base por cobertura (urbano, parque, bosque, matorral, playa, deporte, cementerio), lift hipsométrico, mezcla con roca en pendientes > 26 % y ruido determinista de ±6 %.
- **Ortofoto:** material con textura; se elimina el atributo de color para no mezclar.
- **Pendientes:** rampa de 0 a 40+ % y leyenda flotante.
- **Técnico:** paleta hueso con mezcla de coberturas; agua más clara.

### 5.3 Interacción y accesibilidad

- **Vistas:** General, Palacio, Parque, Jardines, Bahía y Planta; transiciones de cámara de 1,25 s con `easeInOutCubic`.
- **Desplazamiento óptico:** `camera.setViewOffset(-panelW/2, 0)` en escritorio para centrar la escena en el área libre a la derecha del panel; en móvil se anula.
- **Panel responsive:** en ≤ 860 px se convierte en panel lateral deslizante con botón hamburguesa; la barra de estadísticas se reduce a dos indicadores; la leyenda y el readout se recolocan.
- **Raycasting:** lectura de coordenadas UTM, cota y pendiente interpolada de la malla de pendientes; eventos `pointermove` limitados con `requestAnimationFrame`.
- **Controles:** teclas `1`–`4`, `R`, `Esc`; foco visible en botones; textos alternativos en iconos; `prefers-reduced-motion`.
- **Ficha del modelo:** modal con fuentes, cifras, límites y descarga.

### 5.4 Pruebas realizadas

| Prueba | Resultado |
|---|---|
| Carga inicial y consola del navegador | 0 errores; aviso `PCFSoftShadowMap` corregido usando `PCFShadowMap` |
| Cambio de los 4 modos | Correcto; leyenda visible solo en Pendientes |
| Capas (8) | Las 8 conmutan; contador `n / 8`; la nube LiDAR se construye al cargar |
| Vistas (6) | Encuadres correctos; sin etiquetas no deseadas en vista Palacio |
| Órbita con arrastre real | Cambia cámara y deselecciona el chip de vista |
| Rueda de zoom | Reduce la distancia de 760 a 534 m en la prueba |
| Lectura del terreno | `E 581.229 · N 4.796.304 · cota 20,6 m · pendiente 15,2 %` |
| Modal | Abre y cierra; texto y descarga coherentes |
| Móvil 390 × 844 | Panel oculto, botón hamburguesa y panel deslizante operativos; padding corregido |
| Descargas | DXF, 3DM, GLB, ASC y GLB completo presentes en `viewer/dist/cad/` |
| DXF | Auditoría `ezdxf`: 0 errores, 0 correcciones |
| GLB completo | Carga en `trimesh`: 38 geometrías, 203.420 triángulos |

---

## 6. Estructura de archivos

La estructura completa se detalla en el README. Los archivos principales son:

- `cad/miramar_entorno.dxf` — 49.020.456 bytes.
- `cad/miramar_entorno.3dm` — 3.538.867 bytes.
- `cad/miramar_entorno.glb` — 4.826.476 bytes.
- `cad/miramar_entorno_construido.glb` — 1.446.772 bytes.
- `cad/miramar_mdt_2m.asc` — 1.124.683 bytes.
- `viewer/dist/` — visor compilado con datos, CAD, GLB, ortofoto y fuentes.
- `data/raw/lidar_tiles/*.laz` — 9 teselas, 128,1 MB.
- `data/processed/dem.npz` — 461 × 461 nodos, 1,49 MB.

---

## 7. Reproducibilidad

El pipeline se ejecuta con:

```powershell
.\.venv\Scripts\python.exe scripts\build_all.py
cd viewer; npm run build
```

o con `scripts\build_all.ps1` (incluye compilación del visor). Tiempo medido en esta máquina: **121 s** de pipeline Python + ~1,3 s de compilación Vite. Las descargas solo son necesarias la primera vez; los scripts `download_lidar.py`, `fetch_osm.py` y `fetch_ortho.py` cachean los resultados.

Dependencias fijadas en `requirements.txt` (mismas versiones que el entorno `.venv` del proyecto): numpy 2.5.5, scipy 1.18.1, laspy 2.7.0, lazrs 0.9.0, ezdxf 1.4.5, rhino3dm 9.2.0, trimesh 5.2.6, shapely 2.2.0, pyproj 3.8.0, mapbox_earcut 2.1.0, matplotlib 3.11.2, pillow 13.0.0, requests 2.34.2.

---

## 8. Decisiones de diseño y hallazgos

1. **El palacio no se extruye: se compone.** Una extrusión de la huella OSM habría producido un bloque plano sin torre, gabletes ni cubiertas. Se descompuso el complejo en cuerpos alineados con la huella y se añadieron los elementos singulares.
2. **La torre se coloca donde manda el LiDAR.** El percentil 85 de la clase 6 dentro de la huella alcanza 50,8 m en torno a `u = −42, v = 14`, no en el extremo este. El modelo sitúa allí el fuste y la galería octogonal.
3. **Se separa el zócalo del ladrillo.** El LiDAR muestra una base de piedra de unos 4 m; el modelo la refleja con dos materiales y bandas de imposta.
4. **Los gabletes se resuelven como cuerpos completos.** Cada gablete norte/sur es un volumen con cubierta a dos aguas perpendicular a la principal, lo que da la silueta escalonada de la fachada.
5. **Ortofoto y modelo no compiten.** El modo Ortofoto usa la textura real y el modo Relieve una paleta temática; el usuario puede alternar sin recargar.
6. **El mar se separa en tres piezas:** malla de la bahía (shader), lámina lejana a −6 m (fondo) y línea de costa (espuma). La cota 1,30 m evita que el relleno LiDAR (~1,0–1,1 m) emerja en forma de islas.
7. **Coberturas ligeras por vértice en el GLB completo:** el terreno se reduce a 4 m y el arbolado a 45.528 triángulos para que el GLB completo quede en 4,6 MB sin perder lectura.
8. **Top view sin artefactos:** se detectó z-fighting entre la lámina de agua local y la lejana; se resolvió bajando la lámina lejana a −6 m. También se corrigió el orden de vértices del terreno para que las normales mirasen hacia arriba.

---

## 9. Limitaciones y advertencias de uso

- **No es un levantamiento.** El palacio es una interpretación volumétrica; no debe usarse para rehabilitación, mediciones de detalle, mediciones de superficies construidas ni documentación patrimonial.
- **Huella y alturas del palacio:** la planta OSM es aproximada; las alturas LiDAR son de cubierta (clase 6) y pueden incluir chimeneas, antenas o elementos singulares. La torre se ha ajustado al pico de 50,8 m.
- **Edificios de contexto:** las cubiertas son masas simplificadas; no hay huecos, balcones, patios interiores detallados ni bajantes. Una huella degenerada no genera volumen.
- **MDT:** las celdas sin suelo (18,4 %) están interpoladas; bajo edificios y bosque denso la cota no es una medida directa. La cobertura del suelo y las pendientes son orientativas.
- **LiDAR y arbolado:** la clasificación de vegetación puede incluir arbustos o masas arbóreas; los proxies no representan especies, podas ni riesgo.
- **Mar:** la cota de agua es una decisión de visualización (1,30 m) para un LiDAR cuyo relleno de bahía está en torno a 1,0–1,1 m; no es una cota mareal.
- **Ortofoto:** procede de un WMS público; la resolución efectiva es ~0,45 m/px y su fecha es 2025.
- **Datum:** diferencia subdecimétrica entre EPSG:32630 (declarado en los LAZ) y EPSG:25830 (modelo).
- **No incluido:** IFC/BIM, DWG, nube de puntos completa, inventario arbóreo, cartografía de detalle del interior del palacio.

---

## 10. Posibles ampliaciones

- Levantamiento fotogramétrico o escáner láser terrestre del palacio para sustituir la interpretación volumétrica.
- Inventario arbóreo y modelo de especies a partir de ortofoto y LiDAR de mayor densidad.
- Modelo interior o maqueta 3D imprimible a partir del GLB.
- Integración de la ortofoto como textura PBR del GLB completo.
- Exportación a IFC/BIM y vídeos de recorrido.

---

*Memoria redactada el 26 de diciembre de 2026 para el proyecto Miramar 3D. Los datos de origen mantienen sus licencias y atribuciones.*
