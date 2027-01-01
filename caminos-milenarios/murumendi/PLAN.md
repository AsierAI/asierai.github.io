# Masterplan — modelo 3D del castro de Murumendi

Regla: un paso por vez. Cada paso produce **un dato o artefacto que alimenta el modelo final** y se para ahí.
Sin UI, estilos ni acabados hasta el final. Visor único de trabajo: `index.html` (capas acumulativas).
La v1 (`index.html`) queda como boceto de referencia, no se pule.

Leyenda: `[x]` hecho · `[ ]` pendiente · `[~]` hecho parcial / a revisar

---

## Fase A — Terreno real

- [x] **A1. Fuente de datos.** LiDAR 2017 ETRS89 de geoEuskadi (LAZ 500×500 m, ~6 pts/m²).
  `https://www.geo.euskadi.eus/lidar/DatosDescarga/LIDAR/LIDAR_2017_ETRS89/088/<x>-<y>.laz`
  Hojas: `5645-47710`, `5650-47710`, `5645-47715`, `5650-47715` (carpeta `088/`). Alternativa verificada: IGN WCS MDT 5 m
  (`servicios.idee.es/wcs-inspire/mdt`, `Elevacion25830_5`), no usada.
- [x] **A2. Descarga + MDE 1 m.** Recorte 600×600 m (UTM 30N, centro 564929.2 / 4771303.4), solo suelo (clase 2),
  huecos por interpolación lineal + σ = 1 celda. `tools/laz2dtm.py` → `data/murumendi_dtm_1m.bin` + `.json` + `hillshade.png`.
  Cumbre MDE **866,9 m** en (564903, 4771280). LAZ originales copiados en `data/laz/`.
- [x] **A3. Visor de trabajo por capas acumulativas.** `index.html` (sustituye a `terreno.html`).
  Capas de terreno: `MDE 1 m`, `Ortofoto sobre MDE`, `Murallas (trazadas)`, `LiDAR · suelo`, `LiDAR · hierba / matorral`,
  `LiDAR · árboles` (cada capa de puntos con casilla RGB: color de capa ↔ color original del LAZ; árboles = gradiente de verdes oscuros).

## Fase B — Morfología del castro sobre el terreno real

- [x] **B1. Clases LiDAR separadas y colores.** Suelo (clase 2, 443.048 pts) · hierba/matorral (3–4, 345.667 pts) ·
  árboles (5, 1.358.689 pts). Altura sobre el MDE: clase 5 mediana ~15 m (árboles); 3–4 ≤ ~1–2 m. Clases 7 y 27 = ruido, no se muestran.
  Detalle en `README.md`.
- [x] **B2. Ortofoto proyectada sobre el MDE.** PNOA (IGN WMS `pnoa-ma`, `OI.OrthoimageCoverage`, EPSG:25830,
  2400×2400 px = 0,25 m/px) → `data/ortofoto.jpg`; textura UV sobre la malla del MDE (capa `Ortofoto sobre MDE`).
- [x] **B3. Trazado de las murallas sobre el MDE** (`data/murallas.json`, cinta de 2 m × 1,25 m de resalte, capa `Murallas (trazadas)`).
  Método: residuo de relieve (MDE − gaussiana σ 8 m) + hillshade; puntos de control ajustados a la cresta del residuo (±3 m),
  suavizados, cada ~3 m. Coordenadas del mundo: x = este, z = sur respecto al centro del MDE.
  - [x] **B3.1** Arco **interior**: 45 pts. Del borde rocoso del «cráter» (N, x≈−76, z≈−8) al **borde del acantilado SE**
    (x≈−23, z≈+77). Radio ~45 m.
  - [x] **B3.2** Arco **exterior**: 90 pts. Rodea el interior a ~85–88 m.
  - [x] **B3.3** Extremos afinados: ambos llegan al **acantilado SE** (interior z≈+77; exterior x≈−12,5, z≈+86).
  - [x] **B3.4** Tramo N del exterior corregido con la **candidata-1 del usuario** (`data/candidatas/candidata-1.json`):
    única recta desde las **rocas del NE** rel (−19,2,+90,9) = mundo (−44,7,−67,4) hasta el empalme rel (−75,8,+70,8) =
    mundo (−101,3,−47,3); sustituye el antiguo trazado por N≈+75–76; suavizada en 22 pts. Exterior: 103 pts; total 148 pts.
    Comprobación: residuo medio a lo largo de la candidata 0,46 m (trazo anterior 0,37); resalte 3,6→1,4 m en los primeros
    8 m (rocas), loma sutil de 0,5–0,9 m en el tercio central (rel E −46..−61, N 80–82), y tramo de ~8 m sin relieve
    aparente en rel E −36..−44 (posible muro enterrado/erosionado).
- [ ] **B4. Puerta y torre** (en curso).
  - [x] **B4.1** Perfiles transversales del muro exterior (cada 1 m a lo largo de los 315 m, ±12 m a cada lado; MDE 1 m
    con suavizado y sin suavizar → `tools/laz2dtm.py --no-smooth`) + residuo. Resultados (coords. relativas E,N a la celda origen):
    - **Resalte del O**: loma alargada a lo largo del muro, cresta en (−100,−46) = mundo (−125,5, +69,5), cota 842,4 m;
      realce máx. **1,16 m** sobre el plano local; zona >+0,8 m: 26 m² (~5 × 9 m); >+0,5 m: 81 m² (~11 × 12 m).
      Prominencia 1,0–1,3 m, ancho ~8,5 m en s≈186–198 (s=0 en las rocas NE). Es el resalte más fuerte del muro exterior
      y cae cerca de la mitad del arco útil (s≈95→315, mitad ≈205). Candidato a túmulo/torre.
    - **Tramos sin expresión en el residuo** (posible abertura o muro destruido): s≈92–100 (esquina NO, E≈−105, N≈+47:
      el residuo desaparece entre N +42 y +49 y por ahí cruza un sendero pálido visible en la ortofoto); s≈200–204 (justo al S
      del resalte); s≈232–236 y s≈250–254 (frente S: E≈−64,−75 y E≈−47,−75); y el tramo N sutil s≈264–292.
    - El MDE 1 m no resuelve un corte neto de puerta (el muro es loma/relleno continuo). **No concluyente** para la puerta.
  - [x] **B4.2** Contraste con las fuentes (Arkeoikuska 2013, 2014, 2015 y 2016 descargados y leídos; no publican planta
    del yacimiento, solo texto y fotos) + ortofoto. **Decisión**: la entrada está en el muro exterior, en el tramo
    **s≈197–205** (rel (−95,−52)→(−89,−58); mundo (−120,5, +75,5)→(−114,5, +81,5); centro ≈ s=201 → mundo **(−117,5, +78,5)**),
    inmediatamente al SE del resalte del O, que se interpreta como **torre circular** (rel≈(−99,−47) → mundo (−124,5, +70,5)).
    - El resalte del O (s 186–197, máx. 1,10 m en s=190) es el único bulto tumular del muro exterior y coincide con el
      «túmulo que destaca en el centro de la primera línea de la muralla» (Arkeoikuska 2013) y con la «torre de planta
      circular integrada en la muralla» (Arkeoikuska 2016; flanco oeste de la entrada según prensa 2014).
    - Justo al SE del bulto el resalte cae a 0,40–0,43 m durante ~7 m (s 199–205) y vuelve a 0,46–0,52 m: es la zona
      llana compatible con la abertura («corte en la continuidad de la muralla a un lado de los restos de la torre»,
      Arkeoikuska 2013). Anchura documentada de la estructura de entrada: ~180 cm (Arkeoikuska 2015).
    - Descartados: esquina NO (el «sendero» es una senda moderna que cruza todo el claro; sin bulto tumular) y los
      bajones del frente S (s 232–236 y 250–254; coinciden con erosión rojiza, sin estructura asociada).
  - [x] **B4.3 Puerta + torre como capa** (`data/puerta.json` + capa `Puerta / torre`, activa por defecto):
    - **Hueco** en la cinta del muro exterior: centro mundo (−117,3; +78,7) [rel (−91,8; −55,2)], ancho 2,2 m
      (paso ~1,8 m). El muro exterior se corta ahí en dos tramos (la capa Murallas lo lee de `puerta.json`).
    - **Torre circular**: centro mundo (−125,5; +70,0) [rel (−100,−46,5)], radio 2,6 m, 2,3 m sobre el terreno
      (sobre el resalte del O), flanco NO de la abertura.
    - **Posible estructura SE**: bloque 4,0 × 2,4 m, 1,2 m de alto, girado −45°, centro (−115,9; +81,8); sin confirmar.
  - [ ] **B4.4** (pendiente, fino) Ajustar cuando haya más datos: anchura real del hueco, forma en embudo y giro de 90°.
- (~) **B4.x Herramienta de candidatas dibujadas:** añadida y usada para la candidata-1 (aplicada en B3.4);
  **retirada de `index.html` a petición del usuario**. `data/candidatas/` eliminada.
- [x] **B5. Recinto superior: cabañas y torre circular.** (`data/cabanas.json`, capa `Cabañas`, activa por defecto)
  - [x] **B5.1** Depresiones del MDE dentro del arco interior (residuo z − gaussiana σ 6 m, umbral −0,12 m; 6 componentes):
    bandas alargadas de ~21 m → dos pares de cabañas adosadas E–O en el N (rel −40/+35 y −33/+35) y al NE (−22/+23 y −13/+22);
    depresión clara N–S 14 × 8 m (prof. 0,72 m) al S (−34,−31); depresión suave N–S al O pegada al muro (−66,+24; dudosa);
    depresión ovalada 7,7 × 4,5 m (prof. 0,44 m) en el centro (−27,6; +8,7) → **torre interior**, radio 2,1 m.
    Regularizado a 6 cabañas de 4,2 m de ancho (largo 9,9–14 m). Descartada una depresión somera junto al borde NE.
  - [x] **B5.2** Capa `Cabañas`: suelos rectangulares marrones adaptados al terreno (12–14 × 4,2 m) + anillo dorado de la torre interior.
- [x] **B6. Rocas visibles en la ortofoto.** Capa `Rocas (orto)`: máscara de 1 m (`data/rocas_orto.png`, 600×600) extraída de la
  ortofoto PNOA (píxel claro L > 0,46, saturación < 0,115, R−B > 0,025; apertura 3×3 px; celda si > 40 % de píxeles roca;
  componentes ≥ 6 m²). 15.729 celdas (4,4 % del recorte): roquedo del cráter/cresta, caliza y acantilado SE, pedriza del S-SO
  y piedras sueltas. En el visor se pintan como losas claras de 1 m adaptadas al terreno (opacidad 0,58).
  (Sustituye a la primera versión de la capa, que era por pendiente del MDE.)

## Fase C — Modelo final del poblado (sobre el terreno real)

- [x] **C1.** Muros con alzado sencillo: cinta de 2 m × 1,25 m con caras y coronación (fábrica de lajas no modelada).
- [x] **C2.** Recinto superior + cabañas + torre interior + puerta/torre integrados en `index.html`.
- [x] **C3.** `index.html` final = visor por capas (sustituye al boceto v0; `capas.html` renombrado).

## Fase D — Acabado y publicación

- [x] **D1.** Colores/materiales, luz, navegación, leyenda y **etiquetas** (capa `Etiquetas`: cumbre, torre+puerta, cabañas,
  cráter, acantilado SE, rocas NE).
- [x] **D2.** `preview.png` nuevo, README final. Publicación: lista para commit/push en `asierai.github.io` (no hecho aquí).

---

## Registro

- **v0 (boceto):** sustituido y retirado de `index.html` (el visor final ocupa su lugar).
- **A1–A3 hechos.** MDE 1 m real + visor por capas; LAZ origen en `data/laz/`.
- **B1–B3 hechos.** LiDAR separado por clases con RGB por capa; ortofoto PNOA sobre el MDE; dos murallas trazadas
  y extendidas hasta el acantilado (ambas al SE) y el exterior hasta las rocas del NE por el N.
- **B4.1–B4.2 hechos.** Puerta localizada por descarte y contraste con fuentes: muro exterior, s≈197–205 (mundo ≈ −117,5, +78,5),
  junto a la torre circular del resalte del O (mundo ≈ −124,5, +70,5).
- **B3.4 hecho.** Candidata-1 del usuario analizada y aplicada al tramo N del muro exterior.
- **B4.3 hecho.** Capa `Puerta / torre`: hueco en el muro exterior + torre circular + posible estructura SE (`data/puerta.json`).
- **Herramienta de dibujo retirada** de `index.html` (a petición del usuario).
- **B5, B6, C1–C3, D1–D2 hechos.** Cabañas + torre interior, rocas, etiquetas, `index.html` final, preview y README.
- **v2 — vuelta a solo las murallas (petición del usuario):** retiradas las capas `Puerta / torre`, `Cabañas` y
  `Rocas (orto)` y sus datos (`puerta.json`, `cabanas.json`, `rocas_orto.png`); muro exterior continuo (sin hueco);
  interior sin el giro final (recta al E hasta el borde del acantilado, rel +4,−44); etiquetas sin torre/cabañas;
  por defecto solo `MDE 1 m` + `Murallas (trazadas)`. Lo retirado sigue documentado arriba (B4, B5, B6) por si se recupera.
- **Carga LiDAR sin descompresión en el navegador (sin caché):** `tools/laz2pts.py` genera una vez
  `data/laz_recorte.bin` (19,7 MB; 3 bloques: suelo 443.048, hierba/matorral 345.667, árboles 1.358.689; registro de
  9–10 B: px,pz,py u16 en cm + RGB u8 + clase para hierba). `index.html` descarga ese binario y monta los puntos:
  ~1,5 s la primera capa (antes ~14 s con laz-perf) y ~0,9 s las otras dos. Los 4 LAZ originales siguen en `data/laz/`.
- Pendiente: publicación (commit/push) por el usuario.
- **v3 - murallas de piedra y madera (peticion del usuario, 29-dic):** se copia el bloque de murallas de Intxur
  (WALL_STYLE 3,5/2,6/3,0 m + palizada 1,45 m, uildWall, uildPalisade, uildFosoRibbon, uildEmpalizada,
  uildGateFrame, loadWalls con tipos muro/empalizada/foso/puerta) a index.html; los dos muros de Murumendi
  (interior, exterior, sin 	ipo) se dibujan como muros. Probado en navegador: #info = «2 muros (148 pts)»,
  #err vacio, aspecto de hiladas de losas + palizada correcto; preview.png actualizado.
