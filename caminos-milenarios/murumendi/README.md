# murumendi — modelo 3D del castro

Modelo 3D interactivo (Three.js) del **castro de Murumendi** (Beasain / Itsasondo, Gipuzkoa) sobre el **terreno real** (LiDAR 2017). Solo **morfología**.

- `index.html` — **visor por capas acumulativas** (se encienden/apagan y se suman):
  `MDE 1 m` · `Ortofoto sobre MDE` · `Murallas (trazadas)` · `Etiquetas` · `LiDAR · suelo` ·
  `LiDAR · hierba / matorral` · `LiDAR · árboles` (cada capa de puntos con su casilla RGB).
  Por defecto solo se ven `MDE 1 m` + `Murallas (trazadas)`.
- `PLAN.md` — plan por pasos y estado.
- `MORFOLOGIA.md` — notas de investigación: qué dicen las fuentes, qué es firme y qué es hipótesis.
- `data/` — `murumendi_dtm_1m.bin` + `.json` (MDE), `murumendi_halo.bin` + `murumendi_halo.json` (**halo 2,5 m** de todo el ámbito de las **16 hojas LAZ**: 2×2 km, 800×800 celdas, UTM 564000–566000 / 4770500–4772500, cotas 290,8–866,7 m; corona intermedia entre el MDE de 1 m y el relieve regional en Caminos milenarios; antes solo cubría 1×1 km con las 4 hojas centrales), `hillshade.png`, `laz/` (16 hojas LAZ de geoEuskadi: las 4 originales 5645/5650-47710/47715 + 12 periféricas 5640/5645/5650/5655 × 47705/47710/47715/47720 que completan la vuelta),
  `ortofoto.jpg` (PNOA 0,25 m/px, 2400×2400, recorte 600×600 m), `murallas.json` (trazado de los dos muros sobre el MDE).
  Ortofoto: IGN WMS `https://www.ign.es/wms-inspire/pnoa-ma` · `LAYERS=OI.OrthoimageCoverage` · `CRS=EPSG:25830` ·
  `BBOX=564629.2,4771003.4,565229.2,4771603.4` · `WIDTH=2400&HEIGHT=2400` · `FORMAT=image/jpeg`.
  `laz_recorte.bin` + `.json` (19,7 MB: puntos del recorte en 3 bloques — suelo, hierba/matorral, árboles — con posición
  en cm, RGB original y clase; lo que carga el visor para las capas LiDAR, sin descomprimir LAZ en el navegador).
- `tools/laz2dtm.py` — LAZ → MDE 1 m (requiere `laspy`, `lazrs`, `numpy`, `scipy`, `Pillow`).
- `tools/laz2pts.py` — hojas LAZ de `data/laz/` → `data/laz_recorte.bin/.json` (recorte 600×600 m del MDE; requiere `laspy`,
  `numpy`). Se ejecuta a mano cuando cambian los LAZ; el visor ya no usa laz-perf.
- `../scripts/laz2halo.py` — las 16 hojas LAZ (`data/laz/*.laz`) → `data/murumendi_halo.bin/.json` (halo 2,5 m de 2×2 km;
  `--laz-dir data/laz --out data/murumendi_halo --cell 2.5`).
- `../detalle_castros.js` — módulo compartido con `../intxur/` (y con la escena regional de Caminos milenarios): construye el modelo
  por capas (halo 2,5 m, MDE 1 m, ortofoto, murallas de piedra y madera, etiquetas y nubes LAZ) con Three.js 0.180.

## LAZ origen (LiDAR 2017 geoEuskadi) — qué trae

- LAS 1.2, formato 3 (X,Y,Z + intensidad + nº de retorno + clasificación + GPS time + RGB), escala 0,01 m, ETRS89/UTM 30N.
- 16 hojas en `data/laz/` (191 MB): las **4 hojas centrales** (5645/5650 × 47710/47715) con 6.339.580 puntos que alimentan el MDE de 1 m
  y el recorte LiDAR, más **12 hojas periféricas** (misma carpeta `088/` de geoEuskadi) añadidas para que el halo de 2,5 m dé la vuelta
  completa de 2×2 km como en Intxur (antes solo había 1×1 km hacia un lado). 3 pasadas de vuelo (`point_source_id` 117, 118, 119);
  hasta 5 retornos; intensidad 0–220; RGB real en todos los puntos.
- Clases ASPRS presentes (todas las hojas): **2** suelo 929.887 · **3** veg. baja 4.110 · **4** veg. media 857.880 · **5** veg. alta 4.546.323 · **7** ruido 1.379 · **27** 1 punto anómalo (Z = 1.010 m, no estándar).
- En el recorte 600×600 m: 2 → 443.048 · 3 → 2.493 · 4 → 343.174 · 5 → 1.358.689 · 7 → 346.
- Altura sobre el MDE por clase (hoja 5645-47710): clase 2 mediana 0,0 m · clase 3 0,8 m (p90 1,3) · clase 4 0,2 m (p90 1,0; p99 2,8) · clase 5 14,9 m (p10 5,0; p90 23,6).
- Uso en el visor: 2 → `LiDAR · suelo`; 3+4 → `LiDAR · hierba / matorral`; 5 → `LiDAR · árboles`; 7 y 27 no se muestran (ruido).
- **Casilla RGB por capa** (`index.html`): desmarcada = color de capa (tierra / verdes por clase / verde oscuro). Marcada:
  - `suelo` y `hierba / matorral` → RGB original del LAZ tal cual (16 bit → 8 bit). Ojo: viene con el canal R dominante, tonos rojizos/rosados tipo infrarrojo; es el dato, no un fallo.
  - `árboles` (`RGB→verdes`) → se toma el **tono** original (luminancia 0,299R+0,587G+0,114B, estirada entre p1 y p99) y se pinta con un **gradiente de verdes oscuros** (de casi negro a verde medio-claro solo en las copas más luminosas). Conserva el detalle de copas del RGB rojizo sin pintar en rojo.
  Cada capa cambia de color por separado.

## Abrir

Este visor vive dentro de `caminos-milenarios/murumendi/`: en **Caminos milenarios** se abre desde la ficha de Murumendi
(«Abrir modelo 3D detallado»). En cuanto el modelo (MDE 1 m + halo 2,5 m + murallas) está listo se activa y funde en la propia vista
regional (aunque estemos lejos) y después la cámara hace una espiral de zoom de dos vueltas extra (~2–2,5 vueltas) alrededor del centro
del recinto amurallado, con la cámara baja (~14° de elevación); la capa de caminos sigue activa todo el tiempo. El modelo se incrusta **directamente en la escena 3D regional**, en su posición y escala reales; las capas
se controlan desde la barra superior integrada y al abrir quedan encendidas `MDE 1 m`, `Murallas`, `LiDAR suelo` (RGB), `LiDAR hierba`
(RGB) y `LiDAR árboles` (RGB→verdes), con `Etiquetas` y `Ortofoto` apagadas. El iframe con `index.html?embed=1` queda solo como
respaldo si no hay WebGL. Como visor independiente (MDE 1 m aislado, sin halo; por defecto solo `MDE 1 m` + `Murallas`) también se
puede abrir solo:

```bash
cd "repos/asierai.github.io/caminos-milenarios/murumendi"
python -m http.server 8080
# http://localhost:8080/
```

## Capas del visor (todas acumulativas)

| Capa | Qué es | Fuente / dato |
|---|---|---|
| `MDE 1 m` | Malla 600×600 m, celdas de 1 m, cotas 588,9–866,9 m | `data/murumendi_dtm_1m.bin` (LiDAR suelo) |
| `Ortofoto sobre MDE` | Ortofoto PNOA proyectada (0,25 m/px) | `data/ortofoto.jpg` (IGN WMS) |
| `Murallas (trazadas)` | 2 murallas de **piedra y madera** (mismo estilo que Intxur: 3,5 m de base, 2,6 m de coronación, 3,0 m de altura sobre el terreno, paramentos de losas + relleno + palizada de 1,45 m); interior 45 pts (recta final al E, sin giro), exterior 103 pts (tramo N según candidata-1); el visor admite además `empalizada`, `foso` y `puerta` (hueco + jambas y dintel) si se añaden al JSON | `data/murallas.json` |
| `Etiquetas` | Rótulos: cumbre, cráter / roquedo N, acantilado SE, rocas NE | — |
| `LiDAR · suelo / hierba / árboles` | Nube LAZ por clases (casilla RGB por capa) | `data/laz/*.laz` |

> Retiradas a petición del usuario: capas `Puerta / torre`, `Cabañas` y `Rocas (orto)` (y sus datos `puerta.json`,
> `cabanas.json`, `rocas_orto.png`). El análisis que las sustentaba sigue en `PLAN.md` (B4.1–B4.3, B5, B6).

## Historial

- **v0 (descartado)** — primer boceto esquemático con elipses inventadas; sustituido por el visor sobre terreno real.
- **v1** — MDE LiDAR 1 m real, ortofoto PNOA, murallas trazadas sobre el relieve (con corrección del tramo N), puerta + torre, cabañas y torre interior, rocas, etiquetas y nubes LAZ por clases con RGB.
- **v2 (actual)** — vuelta a lo esencial: solo terreno (MDE), ortofoto, murallas (interior sin giro final; exterior continuo), etiquetas y nubes LAZ. Retiradas puerta/torre, cabañas y rocas. Detalle del proceso en `PLAN.md`.
- **v3 (actual)** - las dos murallas se dibujan como en Intxur: muralla de piedra y madera (dos paramentos de losas con textura procedural, relleno de cascajo y tierra en la cumbrera, 3,0 m de altura, 3,5 m de base y 2,6 m de coronación, palizada de tablones de 1,45 m; extremos cerrados). Bloque de murallas copiado de intxur/index.html (admite tambien empalizada, foso y puerta). Probado en navegador: 2 muros (148 pts), sin errores.
