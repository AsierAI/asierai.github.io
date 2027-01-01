# intxur — modelo 3D del castro

Modelo 3D interactivo (Three.js) del **castro de Intxur** (Albiztur / Tolosa, Gipuzkoa) sobre el **terreno real** (LiDAR 2017). Solo **morfología**. Mismo método y visor que `../murumendi/`.

- `index.html` — visor por capas acumulativas: `MDE 1 m` · `Ortofoto sobre MDE` · `Murallas (trazadas)` (16 muros de piedra y madera: aro interno M01–M03 + exteriores M04–M16 + 2 fosos en azul + 3 puertas) ·
  `LiDAR · suelo` · `LiDAR · hierba / matorral` · `LiDAR · árboles` (cada capa de puntos con su casilla RGB).
- `MORFOLOGIA.md` — notas de investigación (fuentes, qué es firme y qué no).
- `PLAN.md` — plan y estado.
- `data/` — `intxur_dtm_1m.bin` + `intxur_dtm.json` (MDE **1200×1200 m**, 1 m, cotas 449,3–744,3 m),
  `intxur_halo.bin` + `intxur_halo.json` (**halo 2,5 m** de todo el ámbito de las 16 hojas LAZ: 2×2 km, 800×800 celdas, cotas 290,0–743,6 m; corona intermedia entre el MDE de 1 m y el relieve regional en Caminos milenarios), `hillshade.png`,
  `ortofoto.jpg` (PNOA 0,3 m/px, 4000×4000), `laz/` (16 hojas LAZ originales, ~210 MB; solo fuente, el visor no las carga),
  `laz_recorte.bin` + `.json` (23,3 MB; 1 de cada 4 puntos: suelo 616.739, hierba/matorral 428.042, árboles 1.498.356),
  `murallas.json` (trazado redibujado con 11 splines de muro + 2 fosos conservados: 11 muros 2.848 m — M05 aro interno continuo
  1.231 m, M01–M04 abanico SO, M06–M09 NE, M10 Sur 447 m, M11 Este 317 m — + 2 fosos 624 m + 3 puertas = 175 pts;
  `tipo: "muro" | "foso" | "puerta"`, puntos en x=este, z=sur respecto al centro).
  `muro` = muralla de piedra y madera (dos paramentos de losas, relleno y palizada de tablones; Bertan 20 figs. 75/77; 3,5 m de
  base, 2,6 m de coronación, 3,0 m de altura sobre el terreno + palizada de 1,45 m); `puerta` = hueco de 3 m (ancho configurable)
  con jambas y dintel de madera (P1 y P2 en M05, P3 en M10; colocadas por el usuario en `editor.html`).
  `plano_bertan.png` (plano de Bertan), `relieve.png` (DoG), `edicion_trazado.json` (última edición del editor: splines + puertas +
  plano; temporal, el visor no la carga).
- `tools/laz2dtm.py`, `tools/laz2pts.py` — LAZ → MDE 1 m y LAZ → binario de puntos
  (por defecto `--cx 569535.2 --cy 4774049.6 --half 600 --zbase 430`, y `--stride 4` en los puntos).
- `../scripts/laz2halo.py` — todas las hojas LAZ (`data/laz/*.laz`) → `data/intxur_halo.bin/.json` (halo 2,5 m del ámbito completo;
  `--laz-dir data/laz --out data/intxur_halo --cell 2.5`).
- `../detalle_castros.js` — módulo compartido con `../murumendi/` (y con la escena regional de Caminos milenarios): construye el modelo
  por capas (halo 2,5 m, MDE 1 m, ortofoto, murallas/fosos/puertas de piedra y madera, nubes LAZ y etiquetas) con Three.js 0.180.

## Abrir

Este visor vive dentro de `caminos-milenarios/intxur/`: en **Caminos milenarios** se abre desde la ficha de Intxur
(«Abrir modelo 3D detallado»). En cuanto el modelo (MDE 1 m + halo 2,5 m + murallas) está listo se activa y funde en la propia vista
regional (aunque estemos lejos) y después la cámara hace una espiral de zoom de más de 360° alrededor del castro; la capa de caminos
sigue activa todo el tiempo. El modelo se incrusta **directamente en la escena 3D regional**, en su posición y escala reales; las capas
se controlan desde la barra superior integrada y al abrir quedan encendidas `MDE 1 m`, `Murallas`, `LiDAR suelo` (RGB), `LiDAR hierba`
(RGB) y `LiDAR árboles` (RGB→verdes). El iframe con `index.html?embed=1` queda solo como respaldo si no hay WebGL. Como visor
independiente (MDE 1 m aislado, sin halo; por defecto solo `MDE 1 m` + `Murallas`) también se puede abrir solo:

```bash
cd "repos/asierai.github.io/caminos-milenarios/intxur"
python -m http.server 8080
# http://localhost:8080/
```

## Editor de trazados 3D con splines (`editor.html`)

Para redibujar murallas y fosos con **splines (puntos de control + curva Catmull-Rom pegada al terreno 3D)** sobre la malla del
MDE 1 m (o la ortofoto PNOA), viendo como referencia el plano de Bertan (`data/plano_bertan.png`) y **las murallas actuales**
(`data/murallas.json`, líneas finas amarillas = muros, cian = fosos):

```bash
cd "repos/asierai.github.io/caminos-milenarios/intxur"
python tools/editor_server.py        # abre http://127.0.0.1:8770/editor.html
```

- **Spline muro** (naranja) / **Spline foso** (azul): cada clic izquierdo sobre el terreno añade un punto de control al spline
  activo (la curva se ve al momento, pegada al relieve). **Enter** o «Terminar» cierra el spline activo; **Retroceso** quita su
  último punto; **Supr** lo borra; **Ctrl+Z** deshace. Para editar uno ya hecho: termina el activo y haz clic sobre su curva;
  arrastra un punto de control para moverlo; **Ctrl+clic** en un punto lo elimina. «Vaciar todo» borra todos los splines.
- **Puerta**: elige «Puerta» y haz clic sobre un muro: la puerta se coloca en el punto más cercano del muro (anillo magenta en el
  terreno; las puertas actuales se cargan al abrir). Arrastra una puerta para moverla (se pega al muro), cambia su **ancho** en el
  campo, **Ctrl+clic** o **Supr** para borrarla. «Generar resultado» las incluye en `puertas` (y si solo has tocado puertas, con
  «0 splines», se actualizan sin tocar las líneas).
- **Plano** y **actuales**: casillas para mostrar/ocultar y opacidad. El plano se coloca con los campos x·z·ancho·giro, con
  **Mover plano** arrastrándolo sobre el terreno, o con el teclado (flechas = mover 1 m, Shift = 5 m; Q/E = girar ±0,5°;
  +/− o F/V = escala ±2 %). Colocación actual: centro (−37.3, 49) m, ancho 780 m, giro 0°.
- Cámara: botón derecho + arrastrar = girar; botón central + arrastrar = desplazar; rueda = zoom; botones **Vista 3D**
  (oblicua desde el S), **Cenital** (desde arriba) y **Encajar**. Fondo: MDE o ortofoto PNOA.
- **Generar resultado** guarda `data/edicion_trazado.json` con los splines (`capa`, `controles`, `puntos` muestreados cada 1,5 m),
  las `puertas` (`x`, `z`, `ancho`) y la colocación del plano. Si la página no se sirve con `editor_server.py`, se descarga
  `edicion_trazado.json` a Descargas: cópialo en `data/`.
- Después, en la carpeta `intxur/`: `python tools/splines_a_murallas.py` lee los splines y las puertas, los suaviza y los pasa a
  `data/murallas.json`. **Se pueden corregir solo algunas líneas**: una línea actual se sustituye cuando al menos la mitad de
  sus puntos quedan a ≤ 14 m del spline nuevo (o viceversa); las demás se conservan. Si la edición trae `puertas`, sustituyen a
  las anteriores; si no, se conservan. Todas se proyectan sobre el muro más cercano (≤ 12 m) (`--cobertura`, `--dist`, `--salida`).
  Recarga `index.html` para verlo en 3D.
- Flujo anterior (pincel + `edicion_a_murallas.py` + `refit_murallas.py`): sigue disponible en los mismos archivos/opciones; los
  archivos `data/edicion_*` son temporales (no los carga el visor).

## Datos clave

- Centro del recorte: UTM 30N **569535.2 E, 4774049.6 N** (ETRS89) ≈ 43.11599, −2.14529.
- Recorte **1200×1200 m** (antes 900×900): se amplía 150 m por lado, es decir ~212 m más en cada extremo de la loma (NE–SO).
- Cumbre: **744,25 m** en UTM (569316.7, 4773928.1) → mundo (−218.5, +121.5) respecto al centro; cota relativa a `z_base` = 430 m.
- LiDAR 2017 geoEuskadi, carpeta `089/`, 16 hojas de 500 m: `5685|5690|5695|5700` × `47730|47735|47740|47745`.
- Ortofoto: IGN WMS `pnoa-ma`, `OI.OrthoimageCoverage`, `CRS=EPSG:25830`,
  `BBOX=568935.2,4773449.6,570135.2,4774649.6`, `WIDTH=4000&HEIGHT=4000`.
