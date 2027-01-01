# Intxur (Albiztur / Tolosa) — morfología del castro

Notas de investigación para el modelo 3D (solo morfología). Mismo método que en `../murumendi/`.

## Ficha

| Dato | Valor | Fuente |
|---|---|---|
| Coordenadas | 43°06′58″N, 2°08′43″O (43.11599, −2.14529) → UTM 30N 569.535 E, 4.774.050 N | eu.wikipedia / cálculo |
| Altitud | ~738–744 m (Barandiarán 765; MDE 744,25 m) | BIC; MDE LiDAR |
| Municipios | Albiztur / Tolosa (Aldaba), Gipuzkoa | — |
| Superficie | ~17 ha (algunas fuentes 10 ha) | Peñalver 2004; eu.wikipedia |
| Época | II Edad del Hierro | BIC |

## Emplazamiento

- Cerro alargado (loma de ~500 m de longitud, orientación **NE–SO**, dos cumbres: Intxur y Aldaba), entre los arroyos Aldaba y Salubita (cuenca del Oria).
- **Vertiente norte**: pendiente fuerte, casi sin estructuras artificiales (defensa natural).
- **Vertiente sur**: terrazas paralelas recorridas por muros; es donde se concentran las defensas y las viviendas.
- Cota del yacimiento entre ~600 y 738–744 m.

## Sistema defensivo

- Varias **líneas sucesivas de murallas y fosos** (3–4 recintos según Barandiarán 1957); desarrollo total **> 1.500 m**.
- **Fosos** en los extremos **este y oeste**, hasta 4 m de profundidad y 1,25–3 m de anchura (primera línea).
- **Murallas**: 2,5–3 m de grosor, dos lienzos paralelos de mampostería con **relleno interior de piedras y tierra** (a diferencia de Murumendi, compacta).
- Conjunto de defensas en **semicírculo** abierto al norte, recorriendo el S-SO y el E.
- **Portillo** de ~3 m de abertura en el terraplén al SE del extremo SO de la cumbre (Barandiarán lo ve reciente); accesos laterales entre cabos de muralla escalonados, también al NE.
- Montículo ovalado de ~3 m adosado a la cara interior de la muralla al S de la cumbre.

## Interior

- Zona superior relativamente llana **entre las dos cumbres**; el hábitat se dispone en terrazas y rellanos.
- **Viviendas** rectangulares talladas en la roca: vivienda 1 de 11 × 6 m y vivienda 2 de 12 × 5,5 m; muros de adobe y madera (hoy solo huellas: agujeros de poste, hogares, canales).
- Cabaña de 4,5 × 3 m adosada al muro del recinto superior (Barandiarán 1957).
- Depresiones semicirculares talladas en la roca (¿cisternas?).

## Trazado en el MDE (`data/murallas.json`)

Coordenadas en metros: x = este, z = sur respecto al centro del recorte. Red **redibujada con splines por el usuario en
`editor.html`** (plano de Bertan: centro (−37.3, 49) m, ancho 780 m, giro 0°; las murallas anteriores como referencia):
**11 splines Catmull-Rom de muro** (los fosos no se tocaron; 6–33 puntos de control cada uno). `tools/splines_a_murallas.py`
los suaviza, muestrea cada 3 m, simplifica (RDP 0,5 m) y los funde con el `murallas.json` anterior sustituyendo las 11 líneas
de muro que cubrían (≥ 50 % de sus puntos a ≤ 14 m del spline); los **2 fosos se conservan** y las **puertas** se proyectan
sobre el muro más cercano.

Resultado: **11 muros (2.848 m, 145 pts) + 2 fosos (624 m, 27 pts) + 3 puertas** = 175 pts.

| tipo | qué es | dónde (extremos aproximados) |
|---|---|---|
| `muro` ×11 · 2.848 m | muralla de piedra y madera (dos paramentos de losas, relleno de cascajo y tierra y palizada en la coronación; Bertan 20, figs. 75 y 77) | **M05 aro interno**, 1.231 m, 52 pts: una sola curva continua que sustituye a los antiguos M01–M03: (−2, −16) → lomo NO → gancho oeste → borde S → lazo del NE → vuelve por el N hasta (−64, 8). **M01–M04 abanico SO** (75, 168, 70 y 76 m): 4 arcos entre el foso SO y el aro. **M06–M09 NE** (193, 100, 66 y 106 m): muro largo de M06 (129, 6) → (287, −89) y tres arcos que giran al SE junto al foso NE. **M10 Sur** 447 m: (217, 10) → (−141, 262). **M11 Este** 317 m: (222, −21) → (−15, 181). |
| `foso` ×2 · 624 m | zanja colmatada (banda llana azulada en el visor, 5 m); eje = fondo de zanja en perfiles del DTM | **F1** foso SO: (−377, 62) → (−388, 110) → (−390, 128) → (−386, 170) → (−366, 211) → (−343, 240) → (−320, 251) → (−282, 264) → (−260, 274) → (−240, 279), 303 m. **F2** foso NE: (148, 93) → (254, −12) → (290, −67) → (294, −110) → (296, −172), 321 m. |
| `puerta` ×3 | hueco de 3 m en el muro + jambas y dintel de madera | **P1** portillo del SO en M05 (−236.9, 209.1). **P2** en M05 (133.7, −13.9). **P3** en M10 (47.1, 164.2). Colocadas por el usuario con la herramienta «Puerta» de `editor.html` (edición `edicion_trazado (2).json` → `data/edicion_trazado.json`); se pueden mover, cambiar de ancho o borrar en el editor y se exportan en `puertas`. |

- **Dimensiones en el visor** (`WALL_STYLE` en `index.html`): muro con **3,5 m de grosor en la base**, 2,6 m en la coronación,
  **3,0 m de altura sobre el terreno** (más 1,2 m enterrado), textura de losas y relleno de tierra en la cumbrera, y palizada
  de madera de **1,45 m** encima (total ≈ 4,2–4,7 m sobre el suelo). Fosos: banda azul llana de 5 m (+0,25 m). Puertas: hueco
  de 3 m (ancho configurable), jambas de 0,34 m y dintel de madera.
- **Fosos medidos en el DTM** (perfiles transversales, elevación a 1 m): fondo de zanja del SO en x ≈ −382 (z 90) → −388 (z 110)
  → −390 (z 130) → −386 (z 150) → −381 (z 190) → −364 (z 210) → −356 (z 225) → base S: z ≈ 241 (x −340), 251 (x −320),
  257 (x −300), 264 (x −280), 274 (x −260); NE: x ≈ 295 (z −150), 295 (z −130), 293 (z −110), al pie E del escape.
- **Herramientas**: `editor.html` + `tools/editor_server.py` (dibujo de splines y puertas sobre el terreno 3D) →
  `python tools/splines_a_murallas.py` (`--cobertura`, `--dist`, `--salida`). Edición guardada en `data/edicion_trazado.json`
  (splines con controles y puntos muestreados; plano). Flujo anterior de pincel: `tools/edicion_a_murallas.py` +
  `tools/refit_murallas.py` (reajuste a relieve; `--solo-internos-y-fosos`, `--solo-fosos`, `--internos`, `--puertas`).

## Fuentes

- Barandiarán, J.M. de (1957), «El castro de Inchur. I Campaña de excavaciones 1957», Munibe.
- Peñalver, X. & San José, S. (2003), «Burdin Aroko herri harresituak Gipuzkoan», Bertan 20 (monografía): pp. 30–31 (murallas y
  fosos: figs. 75 y 77 de construcción de la muralla de Intxur) y p. 22 (fig. 56, plano del poblado: murallas en naranja, fosos en azul).
- Peñalver, X. (2004), «Vivienda protohistórica en el poblado de Intxur (Albiztur-Tolosa, Gipuzkoa)», Kobie Anejo 6.
- Decreto BIC «Zona Arqueológica del Castro de Intxur» (2000), resumen en culturaleza.es.
- eu.wikipedia, «Intxurreko herri harresitua».
- El Diario Vasco (2022), ruta a Intxur; Arkeoikuska 1985–1994 (campañas de Peñalver) — pendiente de revisar figuras.
