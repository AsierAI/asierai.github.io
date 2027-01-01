# Caminos milenarios · Gipuzkoa

Webapp estática para GitHub Pages con un **modelo 3D del relieve de Gipuzkoa**, mapa 2D, red de caminos históricos, castros de la Edad del Hierro y yacimientos megalíticos de Gipuzkoa.

## Probar en local

Desde la raíz del repositorio:

```powershell
python -m http.server 8030
```

Abre <http://localhost:8030/caminos%20milenarios/>. Hay que servirla por HTTP para que el navegador cargue los GeoJSON y el modelo 3D.
Todo lo que necesita la app (incluidos `intxur/` y `murumendi/`) cuelga de `caminos milenarios/`, así que también funciona sirviendo
esa carpeta directamente.

- **3D Terreno**: relieve de Gipuzkoa con órbita, zoom, altura ajustable, caminos dibujados como cintas continuas, castros con etiquetas y yacimientos.
  En la barra superior derecha hay dos botones: **color del terreno** (cicla 7 paletas: `releve`, `actual`, `topografico`, `tierra`, `sereno`, `maqueta` y `atardecer`, y una octava capa **`Mapa 2D`**; las paletas cambian la textura del relieve, las paredes del corte y recolorean el halo/MDE de los detalles activos, mientras que `Mapa 2D` superpone la cartografía 2D —carreteras, ríos, pueblos y etiquetas— como textura fija regional sobre el relieve, con la atribución a OpenStreetMap en la nota inferior; las paredes del corte y los modelos LiDAR incrustados conservan los colores de la última paleta de terreno) y **Sombras** (mapa de sombras solares que sigue al objetivo de la cámara y se ajusta a la distancia de vista; desactivado al cargar).
  La red de caminos es una cinta **toda negra, sin casco claro** (antes amarilla) en el mapa 2D, en el 3D y en la leyenda. En el resto del mapa la cinta mantiene un ancho grande al hacer zoom (solo se acorta levemente, nunca desaparece); se estrecha hasta escala real únicamente en las inmediaciones de los modelos 3D activos y en la cinta de detalle.
  **Yacimientos y castros**: los marcadores de yacimientos usan colores más saturados y oscuros (sin tonos pastel) con el círculo que los contiene **negro**; los castros son rombos de color más oscuro con **borde negro**; los nombres de los castros van sobre fondo **negro semitransparente** (también en 2D).
  Se construye desde el MDT LiDAR de 25 m con una **orla de 3.200 m de terreno real alrededor de Gipuzkoa** (`source/gipuzkoa_boundary.geojson`
  ampliado; Navarra, Álava, Bizkaia y mar): dentro de la cobertura LiDAR 2017 se usa su MDT y fuera se completa con el **MDT 25 m del IGN**
  (`--dem-fill`, cobertura WCS `Elevacion25830_25`), de modo que el terreno continúa más allá de la provincia y solo es mar el Cantábrico.
  El borde exterior del ámbito no se deforma: las cotas son las reales hasta el corte y el visor cierra el bloque con **paredes verticales** hasta la base (0 m) siguiendo la silueta de la malla, teñidas con el color del terreno en el borde; el mar es una **lámina de agua aparte** (rejilla de 500 m, 20 km de
  margen, `terreno_mar.bin`) a **1 m sobre el nivel del mar**, solo donde el MDT es mar (nada de agua rodeando el relieve). Malla de **50 m**
  (1544 × 1247 nodos, 1.108.771 con máscara sobre 77,15 × 62,3 km, ~2,2 M de triángulos), **textura de color + sombreado a 25 m**
  (`terreno3d.webp`, resolución nativa del MDT) con la paleta **`releve`** (alto contraste, por defecto; las 7 paletas se generan como `terreno3d_<clave>.webp` y se listan en `terreno3d.json`, junto con la capa fija regional `terreno3d_mapa2d.webp`) y **mapa de normales a 50 m**
  (`terreno3d_normales.webp`, `normalScale` 0,9) calculado con los gradientes de 25 m. Las alturas van en binario (Uint16 empaquetado +
  máscara de nodos). El relieve completo pesa ~3,4 MB.
- **2D Mapa**: Leaflet con OpenStreetMap, relieve sombreado recortado a Gipuzkoa (`terreno.webp`, 50 m, RGBA), red de caminos unida en una sola geometría de **línea continua** y capas separadas de castros y yacimientos.
- **Modelos 3D detallados de castros**: al seleccionar **Intxur** o **Murumendi** (en la ficha lateral o en su ficha emergente) aparece
  «Abrir modelo 3D detallado →». Al pulsarlo no hay corte: mientras se construyen los modelos detallados (incluido el LiDAR en segundo plano) la cámara espera **inmóvil** en la vista regional
  (la capa de caminos sigue activa; solo se ocultan castros, etiquetas e hitos); **no empieza a moverse hasta que los dos modelos 3D están cargados por completo**. En cuanto están listos **se activa el detalle en
  la propia vista de partida, aunque estemos lejos**: se hunde el relieve regional bajo la huella del halo y el detalle se funde completo.
  **Al activar un castro se activan los dos modelos a la vez** (Intxur y Murumendi, a 5,4 km): ambos quedan incrustados y visibles entre sí,
  y los botones de capas/RGB actúan sobre los dos. Después la cámara hace una **espiral de zoom** lenta y suave (~18 s, con un único smootherstep para ángulo, radio y altura): la mirada apunta siempre al
  objetivo final (la cumbre del castro, con un breve reencuadre inicial desde la vista regional), la **trayectoria** es una espiral hacia
  dentro con dos vueltas extra (2–2,5 vueltas), radio y altura descienden de forma continua y al final la cámara queda **muy cerca del suelo y del castro destino** (~0,6 km de Intxur y ~0,4 km de Murumendi, ≈7° de elevación), situada en el lado opuesto al segundo castro y **mirando en su dirección**, de modo que el castro visitado queda en primer plano y el otro asoma al fondo; la cámara no gira sobre sí misma. El modelo se
  incrusta **en la misma escena WebGL** (un solo renderer, escena y cámara) a escala y en su posición UTM real: MDE LiDAR de 1 m del
  castro + **halo de 2,5 m** de todo el ámbito de las hojas LAZ (2 × 2 km en ambos: 16 hojas LAZ por castro) fundido con el relieve
  regional (malla de 50 m hecha a partir del MDT de 25 m). El halo es **opaco hasta su borde (sin aureola difuminada)**: el empalme con
  el relieve regional es geométrico (la malla del halo vuelve a la cota regional en su anillo exterior, 50 m antes del borde) y el relieve
  regional se hunde bajo la huella del detalle para que su malla no asome. Los colores del detalle muestrean la textura de la paleta activa
  (copia suavizada a ~300 m/píxel para heredar la paleta sin el sombreado fino) para que la unión sea continua. La **capa de caminos no se
  desactiva** al pasar al detalle: la cinta regional sigue sobre el relieve (se hunde con él bajo el halo; lejos de los modelos 3D mantiene
  un ancho grande y solo se estrecha en las inmediaciones de los castros activos y al acercarse la cámara) y el modelo
  detallado añade su tramo a escala real: cinta **toda negra** (sin casco claro), drapeada sobre el MDE/halo a ~2,5–3 m por encima
  del suelo (por encima del matorral), con ancho que se reduce al acercarse la cámara y fundido solo en los últimos 45 m del borde del halo.
  Al abrir el detalle la barra superior queda con estas capas
  encendidas: `MDE 1 m`, `Murallas`, `LiDAR suelo` (RGB), `LiDAR hierba` (RGB) y `LiDAR árboles` (RGB→verdes); `Ortofoto`, `Etiquetas`
  (Murumendi) y las casillas RGB de color de clase se pueden activar/apagar aparte. En modo detalle la órbita usa límites cercanos
  (radio mínimo 60 m en Intxur, 40 m en Murumendi). Se cierra con «← Volver a Caminos milenarios» o `Esc`: el detalle se funde y la
  cámara regional retrocede hasta la vista anterior restaurando límites y exageración. Si no hay WebGL, se usa como respaldo el visor
  local en iframe (`index.html?embed=1`). Los visores independientes `intxur/index.html` y `murumendi/index.html` siguen funcionando
  sueltos (comparten el módulo `detalle_castros.js` y Three.js 0.180 de `vendor/`), con las capas iniciales de siempre (`MDE 1 m` y
  `Murallas`); Intxur incluye además `intxur/editor.html`.

## Capas de datos

- **Red de caminos**: 34 tramos unidos en una única geometría (`MultiLineString`), 158,2 km. Proviene de `source/caminos-milenarios.kml` (versión reducida de 34 trazados).
- **Castros de Gipuzkoa**: 11 fichas. Cuatro proceden de los puntos del KML completo —Intxur, Belaku, Akutu y Murumendi— y siete se añadieron tras contrastar fuentes: Buruntza, Basagain, Munoaundi, Moru, Murugain, Santiagomendi y Larte / Erroizpe.
- **Puntos descartados como castros**: `olaiko` y `arkutxa` son dos dólmenes de Andatza, no castros. Ya estaban en la capa de yacimientos de Aranzadi, donde siguen apareciendo.
- **Yacimientos Aranzadi**: 293 puntos del KML `megalitos-aranzadi.kml` (túmulos, dólmenes, cromlechs, monolitos, cistas y castillos medievales).

El KML completo original se conserva en `source/caminos-milenarios-completo.kml` para no perder los puntos de castros y dólmenes al usar la versión reducida de trazados.

## Reconstruir los datos web

El repositorio guarda los KML de origen, el JSON curado de castros, el límite de Gipuzkoa y el relieve ya preparado; no incluye el GeoTIFF completo. Para regenerar los GeoJSON, las texturas y el modelo 3D, instala `rasterio`, `numpy`, `scipy`, `matplotlib`, `pyproj`, `shapely` y `Pillow`, y ejecuta desde la raíz:

```powershell
python "caminos milenarios/scripts/build_data.py" --dem "C:/ruta/al/mdt_lidar_2017_25m_etrs89.tif" --dem-fill "C:/ruta/al/ign_mdt25.tif"
```

`--dem-fill` es el **MDT 25 m del IGN** para la orla fuera del vuelo LiDAR 2017 (Navarra, Álava, Bizkaia); se obtiene una sola vez del WCS del IGN y no se guarda en el repositorio:

```text
https://servicios.idee.es/wcs-inspire/mdt?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=Elevacion25830_25&FORMAT=image/tiff
  &SUBSET=x(529100,606350)&SUBSET=y(4746150,4808550)
  &SUBSETTINGCRS=http://www.opengis.net/def/crs/EPSG/0/25830&OUTPUTCRS=http://www.opengis.net/def/crs/EPSG/0/25830
```

(sin `--dem-fill` la orla fuera del LiDAR queda como agua). El script amplía el polígono de Gipuzkoa (`source/gipuzkoa_boundary.geojson`) 3.200 m, rellena los huecos fuera del LiDAR con el MDT del IGN, mantiene las cotas reales hasta el borde (sin bisel; las paredes verticales del corte se generan en `terrain3d.js` a partir de la máscara), muestrea la malla de 50 m y la textura de 25 m (centrada en los nodos), calcula el mapa de normales, la lámina de mar (celdas de 500 m al norte de la tierra más septentrional de cada columna: solo el Cantábrico) y el relieve 2D (recortado a Gipuzkoa), y escribe en `data/`: `caminos.geojson`, `castros.geojson`, `yacimientos.geojson`, `terreno.json`, `terreno.webp` (relieve 2D, ~142 KB), `terreno3d.json` (metadatos + capas + lámina de mar, ~54 KB), `terreno3d.webp` (color + sombreado 25 m, ~190 KB), `terreno3d_normales.webp` (~350 KB), `terreno3d_alturas.bin` (Uint16 empaquetado, ~2,17 MB), `terreno3d_mascara.bin` (1 bit por nodo, ~235 KB) y `terreno_mar.bin` (bitset de mar, ~4 KB). El centro del ámbito (`boundsUtm`) es el origen de coordenadas del mundo regional: si cambia, hay que actualizar `REGION_UTM` en `detalle_castros.js` (el script imprime el centro; con la orla actual sigue en 567725, 4777350). El nivel del mar del visor 3D es 1 m (`seaMesh.position.y = 0.001`).

**Paleta de altura**: `--palette` elige la tinta hipsométrica por defecto del relieve 3D (`releve`, alto contraste, por defecto; también `actual`, `topografico`, `tierra`, `sereno`, `maqueta` o `atardecer`; hoja de contacto en `source/paletas_alturas.jpg`). El script genera una textura `terreno3d_<clave>.webp` por paleta y las lista en `terreno3d.json` (`palettes`), que es lo que usa el botón de color del visor. El relieve 2D de Leaflet y el mar usan siempre sus propios colores. `build_data.py` también añade a `palettes` la entrada fija `mapa2d` (capa «Mapa 2D»).

**Capa «Mapa 2D» sobre el relieve**: `terreno3d_mapa2d.webp` (4096 × 3308 px, ~2 MB) es un mosaico de teselas estándar de OpenStreetMap a zoom 13 (525 teselas, ~13 m/píxel) reproyectado de Web Mercator a la malla UTM de la textura del relieve y registrado por nodos igual que las paletas, de modo que calles, ríos, pueblos y topónimos caen en su sitio sobre la superficie 3D. Se genera una sola vez (no hay descargas ni peticiones a OSM al abrir la web; el visor 3D funciona sin conexión con el archivo local) con:

```powershell
python "caminos milenarios/scripts/build_map2d.py" --zoom 13 --width 4096 --quality 80
```

El script cachea las teselas en la carpeta temporal (`%TEMP%/caminos_osm_z13`) para no volver a descargarlas, necesita `numpy`, `Pillow` y `pyproj`, y añade/actualiza la entrada `mapa2d` en `terreno3d.json`. Es una textura fija regional: en vista general se lee como el mapa 2D, pero al acercar mucho la cámara se pixela y los rótulos se ven proyectados sobre la perspectiva del relieve; no se aplica a los modelos LiDAR detallados. Atribución obligatoria: teselas © colaboradores de OpenStreetMap (ODbL); el visor la muestra en la nota inferior («Mapa © OpenStreetMap contributors · MDT LiDAR 25 m») cuando la capa está activa.

El **halo de 2,5 m** de cada castro se genera a partir de todas las hojas LAZ de su carpeta (`intxur/data/laz`, `murumendi/data/laz`; requiere `laspy`, `numpy` y `scipy`):

```powershell
python "caminos milenarios/scripts/laz2halo.py" --laz-dir "caminos milenarios/intxur/data/laz" --out "caminos milenarios/intxur/data/intxur_halo" --cell 2.5
python "caminos milenarios/scripts/laz2halo.py" --laz-dir "caminos milenarios/murumendi/data/laz" --out "caminos milenarios/murumendi/data/murumendi_halo" --cell 2.5
```

El mismo script escribe `<nombre>_halo.bin` (uint16, filas N→S) y `<nombre>_halo.json` (ámbito UTM, `cell`, `cols`, `rows`, `z_base`, `z_scale`).

## Fuentes y créditos

- Caminos: KML `Caminos milenarios` (versión de 34 trazados) y versión completa para los puntos de castros.
- Inventario de megalitos y castillos: KML de Aranzadi facilitado para el proyecto.
- Castros añadidos: contraste de Aranzadi (Munibe), Bertan 20 de la Diputación Foral de Gipuzkoa, OpenStreetMap, Basozaina y prensa local; las fuentes concretas figuran en cada ficha de `data/castros.geojson` y en `source/castros-gipuzkoa.json`.
- Relieve: MDT LiDAR 2017, GeoEuskadi / b5m, 25 m, ETRS89 / UTM 30N. Halo de 2,5 m, MDE de 1 m y nubes de puntos de los castros: hojas LAZ 2017 de geoEuskadi (clase suelo para el terreno).
- Relleno de la orla fuera del vuelo LiDAR 2017: MDT 25 m del IGN (WCS `Elevacion25830_25`, ETRS89 / UTM 30N), usado solo donde el MDT LiDAR no tiene datos.
- Límite de Gipuzkoa (`source/gipuzkoa_boundary.geojson`): relación 349015 de OpenStreetMap (admin_level=6, Gipuzkoa), simplificada a ~10 m; © colaboradores de OpenStreetMap, licencia ODbL 1.0.
- Mapa base 2D: © colaboradores de OpenStreetMap. El mapa base y las fuentes tipográficas requieren conexión a Internet; el visor 3D y las capas principales funcionan con los archivos locales.
- Capa 3D «Mapa 2D» (`terreno3d_mapa2d.webp`): teselas estándar de © colaboradores de OpenStreetMap (ODbL 1.0, tile.openstreetmap.org) descargadas una vez con `scripts/build_map2d.py` y reproyectadas a ETRS89 / UTM 30N; el visor no contacta con OSM en tiempo de ejecución.
- Three.js 0.180 y OrbitControls se incluyen en `vendor/` bajo licencia MIT.

Las localizaciones se muestran según los archivos de origen y las fuentes citadas, con carácter informativo; conviene contrastarlas antes de planificar una visita.
