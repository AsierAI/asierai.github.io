# Plan — modelo 3D del castro de Intxur (Albiztur / Tolosa)

Mismo método que `../murumendi/`: un paso por vez; el visor único es `index.html` (capas acumulativas).

## Hecho

- [x] **Investigación**: `MORFOLOGIA.md` (loma NE–SO de ~500 m, dos cumbres, defensas en el S y E >1.500 m:
  fosos E/O de hasta 4 m, murallas de 2,5–3 m con relleno interno, terrazas S, portillo SE, casas talladas en roca).
- [x] **Terreno LiDAR** (geoEuskadi 2017, carpeta `089/`): 16 hojas de 500 m (`5685|5690|5695|5700` × `47730|47735|47740|47745`)
  en `data/laz/` (~210 MB). Recorte **1200×1200 m** centrado en UTM 30N (569535.2, 4774049.6); `z_base` 430 m.
  `tools/laz2dtm.py` → `data/intxur_dtm_1m.bin` + `intxur_dtm.json` + `hillshade.png`:
  1.440.000 celdas (49,4 % con suelo), cotas **449,3–744,3 m**; cumbre en UTM (569316.7, 4773928.1) = mundo (−218.5, +121.5).
  Ampliado desde 900×900 (v2): +150 m por lado → ~212 m más en cada extremo de la loma (NE–SO).
- [x] **Puntos LiDAR** (`tools/laz2pts.py`, `--stride 4` = 25 % de puntos para mantener ~23 MB):
  `data/laz_recorte.bin` (23,3 MB) + `.json`: suelo 616.739 · hierba/matorral 428.042 · árboles 1.498.356.
  Posición xz en unidades de 2 cm (u16) y cota en cm. En el recorte: 10,21 M pts (clases 2–5 + 6 edificio 37.809 + 7 ruido 2.196).
- [x] **Ortofoto PNOA** (IGN WMS, EPSG:25830, 4000×4000 px = 0,3 m/px) → `data/ortofoto.jpg`.
- [x] **Visor** `index.html` (copia adaptada del de Murumendi): MDE 1 m · Ortofoto sobre MDE · Murallas (trazadas) ·
  LiDAR suelo / hierba-matorral / árboles con casillas RGB.
  Cámara centrada en la cumbre de Intxur; sin capas de puerta/cabañas/etiquetas.
- [x] **Trazado definitivo pintado a mano por el usuario** sobre el MDE 3D en `editor.html` (plano de Bertan con centro
  (−37.3, 49) m, ancho 780 m, giro 0°; 16 trazos de muros + 3 de fosos) y convertido con `tools/edicion_a_murallas.py`
  (`--internos 0,1,2`, `--escala 0.985`, `--snap 2.5`) y **reajustado con libertad a las marcas del terreno** con
  `tools/refit_murallas.py` (DP sobre DoG ±6–7 m, suavizado + RDP; fosos medidos en perfiles del DTM; puertas proyectadas):
  **`data/murallas.json` = 16 muros (3.074 m, 166 pts) + 2 fosos (624 m, 27 pts) + 3 puertas** = 196 pts (splines limpios).
  - **Aro interno M01–M03** (1.202 m, 58 pts): reencajado en el **centro de la banda de relieve** (centroide ponderado de DoG, ±7 m, 4 iter.).
  - **Murallas exteriores M04–M16** (1.872 m, 108 pts): las antiguas empalizadas pasan a muros de piedra y madera; reajuste a cresta.
  - **Foso SO**: lado N completo (arranca en (−377, 62)); acortado por el otro extremo: la base S termina en (−240, 279), 303 m (antes 379 m). Foso NE 321 m.
  Ver `MORFOLOGIA.md` § *Trazado*.
- [x] **Trazado definitivo con splines del usuario** (29-dic): 11 splines de muro en `editor.html` (fosos sin tocar) →
  `tools/splines_a_murallas.py`: **11 muros (2.848 m, 145 pts) + 2 fosos (624 m, 27 pts) + 3 puertas** = 175 pts.
  **M05** = aro interno continuo (1.231 m); M01–M04 abanico SO; M06–M09 NE; M10 Sur (447 m); M11 Este (317 m).
  Ver `MORFOLOGIA.md` § *Trazado*.
- [x] **Puertas editables en el editor**: herramienta «Puerta» (clic en un muro = nueva puerta pegada al muro; arrastrar = mover;
  Ctrl+clic o Supr = borrar; campo ancho; se exportan en `puertas` y `splines_a_murallas.py` las sustituye/proyecta).
  Puertas actuales: P1 en M05, P2 en M02, P3 en M06.
- [x] **Tipos en el visor** (solo morfología): `muro` = piedra y madera (Bertan 20, figs. 75 y 77: paramentos de losas, relleno
  y palizada de tablones; **3,5 m base / 2,6 m coronación / 3,0 m de altura sobre el terreno** + palizada de 1,45 m);
  `empalizada` (ya sin uso, se conserva por compatibilidad); `foso` = banda azul llana de 5 m; `puerta` = hueco de su ancho
  (3 m por defecto) + jambas y dintel de madera.

## Siguiente

- [x] **Puertas definitivas colocadas por el usuario** (`Downloads/edicion_trazado (2).json`: 0 splines, 3 puertas) →
  `splines_a_murallas.py`: líneas intactas (13) y puertas = **P1** (−236.9, 209.1) en M05, **P2** (133.7, −13.9) en M05,
  **P3** (47.1, 164.2) en M10, todas de 3 m (proyectadas a 0,0 m de su muro). Visor comprobado: «11 muros + 2 fosos + 3 puertas
  (175 pts)», sin errores. Edición guardada en `data/edicion_trazado.json`; copia de los splines en `edicion_trazado (1).json`.
- [ ] Etiquetas (cumbres, portillo, viviendas) cuando haya elementos que rotular.

## Registro

- Base LiDAR + ortofoto + visor: hecho y probado en navegador (MDE 900×900, ortofoto, puntos montados en ~2 s).
- v2: recorte ampliado a **1200×1200 m** (16 hojas LAZ, `z_base` 430, ortofoto 4000 px, puntos `--stride 4` en 23,3 MB,
  cámara alejada 1,33×). Probado: MDE 1200×1200, ortofoto y puntos en ~1,3 s, sin errores.
- v3: capa `Murallas (trazadas)` poblada (6 muros + 1 foso, 81 pts; `tipo` en cada entrada). Visor: `buildFosoRibbon`
  y material azul para fosos. Probado en navegador.
- v4: red completa: el plano de Bertan (fig. 56, reproducción `plano_intxur_2x.png`) se segmenta por color (naranja/azul),
  se adelgaza a esqueleto, se trocea en ramas y se pasa a mundo con una afin ajustada por chamfer contra los trazados LiDAR
  (error medio ≈ 5 px). Resultado: 36 tramos de muro (1.520 m) + foso SO (370 m) + foso NE (283 m). Visor: muros de piedra y
  madera (textura de losas + relleno + palizada; ~4.900 tablones). Probado en navegador: `#info` = «36 muros + 2 fosos (1132 pts)»,
  sin errores, extremos cerrados.
- v5: **editor de trazados** (`editor.html`, `tools/editor_server.py`, `tools/edicion_a_murallas.py`; `data/plano_bertan.png`,
  `data/relieve.png`). Primero en 2D con imagen de fondo; **rehecho en 3D** (petición del usuario: el fondo debe ser el propio
  terreno 3D): malla del MDE 1 m con luces del visor (u ortofoto), plano de Bertan y pintado proyectados en vertical sobre el
  relieve, pincel por rayo sobre `heightAt`, cámara orbital (derecho = girar, central = desplazar, rueda = zoom; botones
  Vista 3D / Cenital / Encajar). Probado en navegador: pintar muros y fosos, guardar `data/edicion_*`, convertir los trazos
  a `murallas.json` con suavizado y arrimo suave al DoG (máx. 2,5 m). Ficheros de prueba borrados.
- v6: el usuario encaja el plano (giro 0, ancho 780) y pinta su edición (`Downloads/edicion_trazado.json` → `data/edicion_*`).
  `edicion_a_murallas.py` reescrito: fosos = eje de la máscara pintada (esqueleto → camino más largo; el trazo iba y volvía),
  muros = trazos (los índices `--internos` son el aro interno de piedra y madera; el resto, empalizadas exteriores), escala 0.985,
  suavizado, arrimo ≤2,5 m al DoG y puertas (portillo SO + accesos laterales SO/NE). Visor: `buildEmpalizada` (solo estacas),
  `buildGateFrame` (jambas + dintel) y huecos de puertas en `buildWall`/`buildEmpalizada`. Probado en navegador:
  `#info` = «3 muros + 13 empalizadas + 2 fosos + 3 puertas (1290 pts)», sin errores; foso y empalizadas corregidos.
- v7: el usuario pide no seguir tanto sus líneas: redibujar con libertad sobre las marcas del terreno, más limpias (splines con
  pocos puntos). `tools/refit_murallas.py`: DP normal a ±6 m (muros) / ±7 m (empalizadas) sobre DoG 8/1,5 m (3 iteraciones,
  λ 0,012/0,008, μ 0,08/0,06), suavizado σ 10 m + RDP ε 0,9 m (tramos ≤ 35–45 m); extremos de muros unidos; fosos = fondo de
  zanja de perfiles del DTM (NO: x −377…−390…−356…base S; NE: x 293–296); puertas proyectadas a la línea (P1 M01, P2 E01, P3 E05).
  Resultado: 205 pts (muros 63, empalizadas 108, fosos 31, puertas 3); muros 1.220 m, empalizadas 1.872 m, fosos 700 m.
  Comprobado en overlay DoG/hillshade/orto y en navegador: `#info` = «… (205 pts)», `#err` vacío.
- v8: a petición del usuario: muro más grande (**3,5 m base, 2,6 m coronación, 3,0 m de altura** sobre el terreno; palizada 1,45 m);
  todas las empalizadas pasan a muros (E01–E13 → M04–M16, tipo `muro`); aro interno M01–M03 reencajado al centro de la banda de
  relieve (`center_refit` en `refit_murallas.py`); foso SO acortado por el N (arranca en (−389, 138), 302 m). Puertas proyectadas.
  Resultado: **16 muros + 2 fosos + 3 puertas = 195 pts**. Probado en navegador: `#info` = «16 muros + 2 fosos + 3 puertas (195 pts)»,
  sin errores; muro de 3 m con palizada visible y portillo P1 abierto.
- v9: corrección del usuario: el foso SO era ese pero el corte iba en el OTRO extremo. Foso SO restaurado por el N (vuelve a
  arrancar en (−377, 62)) y acortado por la base S: termina en (−240, 279), 303 m; foso NE 321 m (total 624 m). Aro interno
  recalculado en una sola pasada desde la guía v7 (M01 183 m/8 pts, M02 364 m/16 pts, M03 655 m/34 pts; 1.202 m, 58 pts) y
  `--solo-fosos` corregido para no tocar el aro interno. Total: **196 pts**. Probado en navegador: `#info` = «16 muros + 2 fosos +
  3 puertas (196 pts)», sin errores.

- v10: **editor de splines** (a petición del usuario: volver al editor, dibujar splines viendo los actuales como referencia).
  `editor.html` reescrito: herramientas Spline muro / Spline foso (clic = punto de control, curva Catmull-Rom pegada al terreno,
  Enter termina, Retroceso quita punto, Supr borra, Ctrl+clic borra punto, arrastrar mueve punto, clic en curva selecciona,
  Ctrl+Z deshace), plano de Bertan y murallas actuales de `data/murallas.json` como referencia (casillas y opacidad), cámara y
  Generar resultado (data/edicion_trazado.json con `splines`). Nuevo `tools/splines_a_murallas.py` (fusiona: sustituye solo las
  líneas cubiertas >= 50 % a <= 14 m; conserva el resto y proyecta las puertas). Probado en navegador: referencia visible, 2
  splines creados por clics sintéticos, Enter, guardado y conversión a JSON de prueba; archivos de prueba restaurados/borrados.
- v11: el usuario envía `Downloads/edicion_trazado (1).json`: 11 splines de muro (2.793 m; los fosos no los tocó).
  `splines_a_murallas.py` actualizado (simplifica con RDP 0,5 m, renumera M01.. por zona, lee `puertas` del editor) →
  `data/murallas.json` = **11 muros (2.848 m, 145 pts) + 2 fosos (624 m, 27 pts) + 3 puertas = 175 pts**; M05 = aro interno
  continuo (1.231 m); P1 proyectado a M05 (−236.9, 209.1), P2 a M02, P3 a M06. Editor: herramienta **Puerta** (clic en muro =
  nueva puerta pegada al muro; arrastrar = mover; Ctrl+clic / Supr = borrar; campo ancho; se cargan las puertas actuales y se
  exportan en `puertas`; si solo se tocan puertas se actualizan sin tocar las líneas). Probado en navegador (alta, arrastre,
  borrado Ctrl+clic, guardado y conversión con 4 puertas de prueba) y visor: `#info` = «11 muros + 2 fosos + 3 puertas (175 pts)»,
  sin errores; archivos de prueba restaurados (edición del usuario en `data/edicion_trazado.json`).
