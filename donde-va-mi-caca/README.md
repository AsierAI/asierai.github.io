# ¿Dónde va mi caca? · Mapa real del saneamiento de Donostialdea

Mapa web interactivo e independiente que responde a una pregunta muy concreta: **pinchas en tu casa y te enseña el recorrido real de tus aguas** por las alcantarillas, los colectores de Aguas del Añarbe, la EDAR de Loiola y el emisario de Mompás hasta el mar.

> Proyecto estático (HTML + CSS + JS, sin build ni dependencias locales). Leaflet y las teselas se cargan por CDN, así que necesita conexión a internet.

---

## Cómo abrirlo

```bash
# desde la raíz del repositorio
python -m http.server 8000 -d donde-va-mi-caca
# abrir http://localhost:8000
```

También funciona abriendo `index.html` directamente en el navegador (los datos de la red van incrustados en `js/caca-data.js`; las teselas y la geocodificación inversa usan internet).

### Qué se puede hacer

- **Pinchar en cualquier casa / calle de Donostialdea** → se calcula la ruta por la red real hasta la EDAR, se dibuja resaltada, una 💩 viaja por ella y el panel cuenta el viaje paso a paso (con nombres de colector, distancias y tiempo estimado).
- **Chips de municipio** para probar desde el centro de Donostia, Errenteria, Hernani, Lasarte-Oria, Usurbil, Oiartzun, Lezo, Pasaia, Urnieta, Astigarraga y **Gurutze** (que tiene su propia EDAR y no va a Loiola).
- **📈 Perfil longitudinal («Ver perfil en altura»)**: una sección del recorrido con la altura de cada punto (cotas de fondo del tubo y terreno), los tramos de gravedad e impulsión (bombeo), **la cámara de rotura al final de cada impulsión**, el emisario hasta los difusores a −45 m, y los puntos por los que pasa: **EBAR/bombeos, cámaras de rotura, tanques de tormenta, aliviaderos, puntos de vertido y la EDAR**. Se puede pasar el ratón para leer distancia, cota del tubo, terreno y tipo de tramo; los puntos se pueden seleccionar en la lista de debajo.
- **Leyenda y capas**: colectores principales (coloreados por sistema: Urumea, Herrera, Santa Catalina), red municipal, instalaciones (EDAR, bombeos, tanques de tormenta) y **modo lluvia** con los aliviaderos. Las **cámaras de rotura** (28 puntos del SIG donde acaba una impulsión y la presión pasa a gravedad) no se pintan de forma permanente: **solo aparecen en el mapa las que atraviesa el recorrido activo** (al final de cada impulsión o junto al trazado), y desaparecen al quitar el recorrido.
- **Enlace compartible**: cada viaje actualiza la URL (`#casa=lat,lon`); al abrirla se reproduce.
- Diseño responsive (panel lateral en escritorio, hoja inferior en móvil).

---

## De dónde salen los datos (todo real)

| Capa | Fuente | Uso |
|------|--------|-----|
| Red de alta de saneamiento (colectores, impulsiones, bombeos, tanques, aliviaderos, depuradoras, pozos, emisario) | **SIG público de Aguas del Añarbe** (AGASA / Añarbeko Urak) vía GeoServer WFS `https://geoserver.geostreet.eu/geoserver/anarbe/wfs` (visor `anarbe.geostreet.eu`) | Columna vertebral del recorrido; instalaciones; trazado real del túnel costero (gid 10707) y del emisario submarino + difusores (gid 1493 y 3963–3969). |
| Red municipal de Donostia (fecales y unitarias) | Servicio REST de geoportales de Donostia (`donostia.eus/geozerbitzuak`, capas `donostia_sa_tramo_fecal` / `donostia_sa_tramo_unitario` de AGASA) | Calles de Donostia. |
| Redes municipales de Errenteria, Oiartzun, Hernani, Urnieta, Usurbil, Lezo y Pasaia | Mismas capas WFS de AGASA | Calles de esos municipios. |
| Cauce del Urumea y línea de costa | OpenStreetMap vía Overpass API | Tramo terrestre del emisario (EDAR → río → costa → túnel). |
| **Cotas de fondo (invert)** | `cota_inicial`/`cota_final` de la red de alta (con respaldo en `cota_fondo` de los pozos), `cotaco`/`cotfin` de la red municipal de Donostia, y `cota_fondo`/`cota_rotura` de EBAR, tanques y aliviaderos (SIG de AGASA) | Línea del tubo en el perfil longitudinal |
| **Cámaras de rotura** | Capa de pozos (`anarbe_sa_pozo`): registros con `tipo_registro` u `observaciones` que contienen «rotura» (28; p. ej. «POZO ROTURA DE CARGA», «ARQUETA ROTURA CARGA»); se enlazan con la EBAR cuyo `punto_rotura` coincide con su `clave_campo` | Puntos ⤵️ en el mapa y al final de cada tramo de impulsión en el perfil |
| **Altitudes del terreno** | **OpenTopoData** (EU-DEM 25 m; en el mar se completa con SRTM 30 m) → malla `data/raw/dem_grid.json` (113×61, ~200 m) incrustada en `js/caca-data.js` | Línea de terreno del perfil y estimación de cotas donde no hay dato |
| Mapa base | Esri *World Light Gray Canvas* (base + referencias) | Fondo del mapa. |
| Geocodificación inversa | Nominatim (OpenStreetMap) | Texto «Tu casa en Gros / calle…» al pinchar. |

Datos de contexto usados en los textos (fuente: `agasa.eus`):

- 10 municipios mancomunados; **tres colectores principales**: Santa Catalina, Urumea y Herrera.
- **EDAR de Loiola**: en servicio desde 2005, hasta 4.500 l/s, 430.000 habitantes equivalentes, ~40 hm³ tratados al año; pretratamiento + tratamiento biológico + decantación; el 100 % de los lodos se seca térmicamente y se usa como fertilizante, y el biogás se aprovecha para electricidad.
- **Emisario de Mompás**: el agua depurada se vierte a ~1.200 m de la costa y 43–46 m de profundidad mediante 8 difusores (tramo terrestre + túnel + tramo submarino de ~1,15 km + ~175 m de difusores).
- **EDAR de Gurutze** (Oiartzun), en servicio desde 2011: pequeña depuradora propia de esa zona; su red no conecta con Loiola.

---

## Cómo se construye la red enrutable

Todo el proceso está en `tools/` y es reproducible:

```bash
python tools/download_data.py     # descarga WFS + OSM a data/raw/  (~30 MB)
python tools/download_dem.py      # malla de altitudes del terreno (OpenTopoData) -> data/raw/dem_grid.json
python tools/build_network.py     # genera js/caca-data.js  (~6,3 MB)
python tools/test_route.py        # comprueba rutas de ejemplo
```

`tools/build_network.py`:

1. **Normaliza** las geometrías (MultiLineString → aristas) y descarta de la red de alta lo que no es saneamiento en tiempo seco (pluviales, alivios, desagües, fuera de servicio, `EDAR_EMISARIO`, etc.).
2. **Agrupa extremos en nodos**: por códigos de pozo (`elemento_inicio`/`elemento_fin` de AGASA, `nodini`/`nodfin` de Donostia, solo si están a ≤ 8 m) y por proximidad espacial (1,2 m en red municipal, 1,5 m en alta, 3 m entre capas).
3. **Cose huecos**: donde el dato publicado no es topológicamente continuo, añade *puentes* virtuales entre componentes (≤ 60 m dentro de la red de alta; la red municipal se engancha a la arista de alta más cercana ≤ 60 m y, si no, a la red ya conectada ≤ 120 m).
4. **Enruta** con un Dijkstra multi-fuente desde la llegada de colectores a la EDAR de Loiola (y desde la EDAR de Gurutze para su componente). El resultado es un árbol de punteros padre: desde cualquier arista se sigue el camino hacia la depuradora sin cálculos en el navegador.
5. **Exporta** nodos, aristas (geometría, longitud, tipo, sistema, colector, dirección hacia la EDAR, **cotas `zi`/`zf`** y **tipo de conducto `tc`**: 0 gravedad / 1 impulsión), instalaciones (con sus cotas), emisario, malla DEM y metadatos a `js/caca-data.js`.

El **perfil longitudinal** se calcula en el cliente (`buildProfile()` en `js/app.js`): recorre las aristas de la ruta, coloca las cotas reales en sus extremos, interpola los huecos entre puntos conocidos (en discontinuo) o los estima a partir del terreno si no hay ninguno; dibuja el terreno con la malla DEM, el mar y el emisario (hinca −4 → −33,5 m y difusores a −43/−45 m según el proyecto), y busca las instalaciones cercanas al trazado (EBAR ligadas a cada tramo de impulsión, tanques, aliviaderos, vertidos, EDAR).

El cliente (`js/app.js`) hace el resto: índice espacial para encontrar la arista más cercana al clic, reconstrucción de la polilínea (tramo parcial + punteros padre), dibujo de la red en un `<canvas>` propio (para mover decenas de miles de aristas con fluidez), ruta resaltada en SVG, animación de la 💩 (que pasa a 💧 al salir de la EDAR) y panel explicativo.

### Limitaciones (honestas)

- La **acometida privada** no es pública: el tramo casa → tubería es una línea recta estimada (se indica en el panel; el enganche a la red más cercana puede ser de pocos metros o de cientos en zonas sin red municipal publicada).
- **Las conexiones estimadas** (puentes) se marcan en discontinuo naranja; existen porque el SIG público no es topológicamente perfecto (pequeños saltos, códigos genéricos).
- **Las direcciones de flujo no vienen en los datos**: el recorrido es el camino más corto (ponderado) hacia la EDAR sobre la red undirected, no una simulación hidráulica. En anillos puede no coincidir con el flujo real.
- **Cobertura municipal desigual**: Lasarte-Oria, Astigarraga y Pasai Donibane no tienen red de calle publicada en estas capas (solo red de alta), por lo que allí el enganche es al colector más cercano. La red de Lezo y Oiartzun publicada no siempre cubre el casco urbano. Se incluyen solo redes de municipios con datos utilizables.
- Se excluyen pluviales y aliviaderos del recorrido (los aliviaderos se muestran aparte con el modo lluvia).
- El **tiempo de viaje** es una estimación didáctica (0,8 m/s red municipal, 1,2 m/s colectores), no una medida.
- En el **perfil longitudinal**, las cotas son las del SIG donde existen (aprox. 61 % de las aristas de alta, 69 % añadiendo pozos; en Donostia ~85 % de la red municipal); el resto se interpola o se estima con el terreno y se marca en discontinuo. El tramo terrestre del emisario es esquemático (no hay cotas públicas de todo su recorrido); la profundidad del tramo submarino y de los difusores sigue los datos del proyecto (hinca de −4 a −33,5 m; difusores −43/−46 m). La búsqueda de instalaciones cercanas es por proximidad al trazado (≤ 40 m tanques, ≤ 24 m aliviaderos, ≤ 38 m EBAR), por lo que puede incluir alguna instalación vecina que no pertenezca al colector.
- **Cámaras de rotura**: el campo `punto_rotura` de una EBAR no siempre coincide con la cámara que el propio SIG etiqueta como «rotura» al final de la impulsión (p. ej. EBAR Zubieta cita `ULPS200.1`, un pozo junto a la estación, mientras que la «ARQUETA DE ROTURA» donde el trazado pasa a gravedad es `ULPS200.3`, a 68,04 m). En el perfil se marca la cámara situada al final del tramo de impulsión (la indicada por `punto_rotura` si está entre las 28, o si no la más cercana al final del tramo, ≤ 90 m).
- **EBAR Herrera**: en tiempo seco la cuenca Herrera va por gravedad por el colector `HERRERA_EDAR` (galería de ~2,95 km + tubos hasta la EDAR, ≈ 2.775 m de túnel + 706 m de hinca según AGASA/URA); la EBAR (8 bombas, 1,76 MW) se reserva para aliviar excesos de lluvia al mar por las antiguas impulsiones, que no se incluyen en la red enrutable (van como `ALIVIO`). Las cotas del túnel Herrera-EDAR solo están publicadas en un tramo, así que su pendiente en el perfil es interpolada.
- La geocodificación inversa y las teselas dependen de servicios externos (Nominatim / Esri).

---

## Estructura

```
donde-va-mi-caca/
├── index.html               # estructura y textos base
├── css/style.css            # estilos (paleta papel/tinta, responsive)
├── js/
│   ├── caca-data.js         # GENERADO: red enrutable + instalaciones + emisario
│   └── app.js               # índice espacial, enrutado, canvas, animación, UI
├── data/raw/                # datos brutos WFS + OSM (para regenerar)
└── tools/
    ├── download_data.py     # descarga de datos WFS + OSM
    ├── download_dem.py      # descarga de la malla de altitudes (OpenTopoData)
    ├── build_network.py     # construcción de la red y exportación (incluye cotas y DEM)
    └── test_route.py        # comprobación de rutas de ejemplo
```

## Créditos

- Datos de saneamiento: **Aguas del Añarbe – Añarbeko Urak, S.A.** (SIG público) y redes municipales publicadas a través de sus servicios WFS.
- Cartografía base: **Esri** (World Light Gray Canvas), **OpenStreetMap** contributors.
- Río y costa: **OpenStreetMap** (Overpass API).
- Altitudes del terreno: **OpenTopoData** (EU-DEM 25 m y SRTM 30 m).
- Geocodificación inversa: **Nominatim**.
- Mapa: **Leaflet 1.9.4**.

Proyecto educativo e independiente; no está afiliado a Aguas del Añarbe ni a los ayuntamientos. Para dudas reales sobre tu acometida o la red, consulta con tu ayuntamiento o con Aguas del Añarbe.
