# MEANDRA · laboratorio de erosión fluvial

Simulador interactivo de **migración de meandros, erosión de orillas y formación de lagos en herradura**, con dos vistas: **2D · Mapa** y **3D · Escultura**. La geometría del cauce se genera y evoluciona con una versión didáctica del modelo cinemático de **Howard & Knutson (1984)**, en la formulación de **meanderpy** (Sylvester et al., 2019) inspirada en **Ikeda, Parker & Sawai (1981)**.

No necesita compilación ni servidor: es HTML + CSS + JavaScript. La vista 2D usa Canvas 2D y la escultura 3D usa WebGL con Three.js r149 incluido localmente (`vendor/three.min.js`), así que también funciona sin conexión.

![MEANDRA · modo 3D Escultura con las paredes del río extruidas a lo largo del tiempo](preview.png)

## Cómo abrirlo

- **Más rápido:** abre `index.html` con doble clic en Chrome, Edge o Firefox modernos.
- **Servidor local (recomendado si quieres evitar restricciones de `file://`):**

```bash
cd meandering
python -m http.server 8000
# abre http://localhost:8000
```

La simulación arranca sola. El botón **Pausa / Reanudar**, la barra **espaciadora** y **Paso** controlan el tiempo; **Reiniciar** vuelve a `t = 0` con los parámetros actuales. En la cabecera, el conmutador **2D · Mapa / 3D · Escultura** cambia de vista sin perder la simulación.

## Modo 3D · escultura de tiempo

El botón **3D · Escultura** (botón dorado de la cabecera) sustituye el mapa por una escultura WebGL:

- **Una dimensión es tiempo.** El eje vertical es el tiempo de modelo y el plano horizontal es la planta del valle. Cada huella de la línea de centro se extruye hacia arriba durante el intervalo que representa; los cortes de cuello dejan los estratos inferiores completos y los superiores ya empalmados, así que los bucles abandonados quedan congelados dentro de la pieza.
- **Dos paredes.** Con la **Anchura de las paredes** a `300 m` (valor escénico por defecto, `2.5 × W`, ajustable de `0` a `800 m`) se extruyen las dos orillas como dos paredes separadas por el corredor del río.
- **Anchura hasta cero.** Al bajar **Anchura de las paredes** a `0 m`, ambas orillas coinciden y se dibuja **una sola superficie** (la línea de centro barrida por el tiempo). El panel lo indica con la pastilla `1 superficie`.
- **Controles de cámara:** arrastrar para orbitar, rueda o pinza para acercar, Mayús + arrastrar o botón derecho para desplazar, **Recentrar vista** para volver al encuadre automático y **Auto-rotar** para el giro lento de exposición.
- **Altura del tiempo:** factor `0.5×–2.5×` sobre la escala vertical (100 años de modelo ≈ 2.6 unidades con `1.0×`).
- **Límites de geometría:** hasta 150 estratos y 128 puntos por orilla; el núcleo guarda una huella cada 0.5 años (máximo 1 800, con decimación automática). La reconstrucción se limita a ~5.5 veces por segundo para no penalizar equipos modestos.

La escultura se actualiza en tiempo real mientras el río evoluciona y comparte HUD, métricas, gráficas y controles con el modo 2D. Si se cambia el ancho físico `W` en 2D, la anchura escénica vuelve a `2.5 × W` salvo que ya la hayas ajustado a mano (por ejemplo, a `0`).

## Qué hace

- **Evoluciona una línea de centro lagrangiana** mediante curvatura local + memoria aguas arriba (convolución exponencial), sin malla hidrodinámica.
- **Convierte cada subpaso en registro aluvial:** las franjas de erosión (orilla exterior) y depósito (barra de meandro) se acumulan en una capa persistente; los bucles activos muestran barras de meandro y orillas coloreadas por tasa de migración.
- **Ejecuta cortes de cuello:** cuando dos tramos no locales se acercan más que `d_c = (d_c/W)·W`, elimina el bucle, empalma el cauce y lo convierte en lago en herradura (agua abierta que envejece a humedal).
- **Reencuadra la cámara** de forma suave para contener todo el cinturón aluvial conforme el río se reorganiza.
- **Mide en vivo:** tiempo de modelo, sinuosidad, longitud activa, cortes, lagos activos, área erosionada bruta y migración media, con dos gráficas de serie temporal y marcas de cortes.
- **Es determinista:** misma semilla y mismos parámetros producen exactamente la misma historia.
- **Se extruye en 3D:** el tiempo se convierte en altura y las orillas en paredes escultóricas; la anchura escénica llega hasta `0 m` para colapsar ambas paredes en una única superficie.

## Controles

| Control | Qué hace |
|---|---|
| **Forma inicial** | `Meandro` (seno deformado con envolvente de amplitud), `Kinoshita` (bucles asimétricos integrando un rumbo θ(s)), `Casi recta` (perturbación mínima para ver crecer la inestabilidad). |
| **Ondas / Amplitud / Semilla** | Número de ondas en el valle (2–10), amplitud inicial (80–700 m) y semilla procedural (0–99 999). |
| **Erosionabilidad `k_l`** | Escala la tasa de migración (5–120 m/año). Con 28 m/año el primer corte aparece hacia los 108 años de modelo. |
| **Umbral de corte `d_c/W`** | Distancia entre líneas de centro que dispara el corte (1.0–4.0). Cerca de 1.0–1.3 W las orillas se tocan; valores mayores podan bucles antes (poda de tipo chute). |
| **Ancho `W`** | Ancho del cauce (60–240 m): fija la escala de barras, lagos y umbral de corte. |
| **Fricción `C_f` / Profundidad `D`** | Controlan la memoria aguas arriba: `α = 2·C_f / D`. Menor `α` → la influencia llega más lejos aguas arriba y el máximo de migración se desplaza más aguas abajo. |
| **Memoria `Γ`** | Peso de la curvatura acumulada aguas arriba (`Ω = −1` fijo). Con `Γ = 2.5`, un tramo de curvatura constante migra a `1.5 × R₀`. Si `Γ < 1`, la migración neta en curvatura constante se invierte y el cauce tiende a enderezarse. |
| **Heterogeneidad del banco** | Amplitud de un campo fractal suave `E(x,y)` que modula la erosionabilidad local (0–0.6). |
| **Exponente `p`** | Ley `R₀ ∝ sgn(C)·|C|^p`. `p = 1` es la relación lineal de meanderpy/Sylvester et al. (2019). |
| **Cortes de cuello** | Interruptor del mecanismo. Al desactivarlo se obtiene el experimento contrafactual de Noh & Wani (2026): el cauce se auto-intersecta sin eliminar bucles. |
| **Capas** | Historial aluvial, partículas de flujo, énfasis de erosión (halo térmico en orillas activas) y retícula cartográfica cada 2 km. |

## Una sesión sugerida (3 minutos)

1. **Observa los primeros 45 s** a velocidad ×5: los lóbulos crecen, se asimétricos y las orillas exteriores se pintan de naranja. Hacia `t ≈ 108 a` aparece el primer corte de cuello; las marcas coral en las gráficas señalan cada evento.
2. **Activa «Énfasis de erosión»** y baja `k_l` a 18 m/año: los mismos bucles tardan más y los cortes se vuelven aislados.
3. **Desactiva «Cortes de cuello»** y acelera: la sinuosidad crece sin freno y el cauce se cruza consigo mismo. Es la diferencia entre crecimiento libre y equilibrio estadístico.
4. **Prueba `d_c/W = 1.0`, `2.0` y `4.0`** con la misma semilla: cambian el tamaño típico de los lagos y la complejidad que el río puede acumular antes de cortarse.
5. **Sube la heterogeneidad a 0.5** o cambia la semilla: los bucles dejan de ser regulares y los cortes se vuelven irregulares.
6. **Prueba `Γ = 0.5`** para ver el papel de la memoria: sin suficiente contribución aguas arriba, la migración deja de amplificar los bucles.
7. **Pulsa `3D · Escultura`** en la cabecera y deja que el tiempo se extruya hacia arriba. Arrastra para orbitar y baja **Anchura de las paredes** hasta `0 m`: las dos paredes se juntan y queda una sola superficie. Prueba **Altura del tiempo** y **Recentrar vista**.

## El modelo en breve

Para cada nodo `i` de la línea de centro:

```
C_i = W · κ_i                                  (curvatura adimensional, |C_i| ≤ 2)
R₀,i = k_l · sgn(C_i) · |C_i|^p · E(x_i, y_i)  (tasa nominal)
R₁(s) = Ω·R₀(s) + Γ · ∫₀^∞ R₀(s−ξ)·e^(−αξ) dξ / ∫₀^∞ e^(−αξ) dξ
α = 2·C_f / D,   Ω = −1,   Γ = 2.5
R₁ ← S^(−2/3) · R₁                             (S = longitud / cuerda entre extremos)
Δx_i = R₁,i · Δt · m_i,   m = (t_y, −t_x)      (migración normal)
```

- La convolución se evalúa con una recurrencia `O(N)` exactamente equivalente a la suma discreta de Howard & Knutson.
- El paso se subdivide adaptativamente para que ningún nodo se desplace más de `0.34·Δs` (`Δs = 35 m`).
- Tras cada subpaso se interpola con Catmull-Rom y se re-muestrea a separación uniforme.
- Los extremos están anclados (6 nodos aguas arriba, 14 aguas abajo).
- Un corte se dispara si dos nodos no locales (arco mínimo `max(4W, 1.5·d_c + 2Δs)`) quedan a distancia `< d_c`; se eliminan hasta cuatro bucles en cascada por subpaso.

### Valores por defecto

| Parámetro | Valor | Comentario |
|---|---:|---|
| `W` | 120 m | Ancho de cauce; `Δs/W ≈ 0.29`. |
| `D` | 5.0 m | Con `C_f = 0.010`, `α = 0.004 m⁻¹`, longitud de memoria `1/α = 250 m ≈ 2.1 W`. |
| `k_l` | 28 m/año | Erosionabilidad de ajuste didáctico. |
| `d_c/W` | 2.00 | Valor usual de meanderpy (`d_c = 2W`). Con 1.0–1.25 W se acerca al contacto físico de orillas. |
| `Γ` / `Ω` | 2.5 / −1.0 | Howard & Knutson; `R₁ = 1.5·R₀` en curvatura constante. |
| `p` | 1.00 | Ley lineal de meanderpy. |
| Heterogeneidad | 0.18 | Campo fractal `E(x,y)` con tres octavas (2.6 km, 1.05 km, 0.43 km). |
| Semilla / ondas / amplitud | 7 / 7 / 360 m | Longitud de onda inicial ≈ 1.46 km ≈ 12 W. |
| `Δs` / `Δt` | 35 m / 0.5 años | `Δt` es tiempo de modelo, no una edad calibrada. |

### Comportamiento observado con los valores por defecto

En una carrera de 1 600 años de modelo (3 200 pasos, semilla 7):

- Sinuosidad inicial `1.41`; primeros cortes en `t = 108.0` y `141.5` años; máximo local `S ≈ 4.45`.
- 39 cortes en total; por tamaño de bucle: 3 menores de 1 km, 5 entre 1–3 km, 23 entre 3–6 km y 8 de 6 km o más.
- Tras el transitorio (`t > 560 a`): `S = 2.92 ± 0.31` (rango 2.35–3.87).
- El cinturón se autoconfine: los límites del cauce quedan dentro de la región rasterizada (≈ 0.7–13.9 km en x, 0.1–7.6 km en y).

Son valores de **tiempo de modelo**: no están calibrados con un río real ni pretenden serlo.

## Archivos

```
meandering/
├── index.html          Estructura, controles, modal de metodología
├── styles.css          Tema visual, layout responsive (escritorio, tablet, móvil)
├── sim.js              Núcleo: geometría, tasas, convolución, cortes (UMD: navegador + Node)
├── renderer.js         Fondo procedural, cinturón aluvial, cauce, lagos, partículas y cámara 2D
├── sculpture3d.js      Escultura WebGL: extrusión temporal, patina, regla de tiempo, órbita
├── vendor/three.min.js Three.js r149 (build UMD local, licencia MIT)
├── app.js              Estado, bucle de animación, gráficas, modo 2D/3D, accesibilidad e interacción
├── tests/sim.test.js   14 pruebas del núcleo (Node, sin dependencias)
├── INVESTIGACION.md    Notas de investigación, ecuaciones, decisiones y límites
├── preview.png         Captura del modo 3D
└── README.md
```

## Pruebas

```bash
cd meandering
node tests/sim.test.js
```

Cubren: curvatura de Menger, normales/orillas, re-muestreo, planformaciones iniciales y determinismo, amplitud de Kinoshita, tasa de migración en arco circular y memoria aguas arriba, migración hacia el exterior, CFL adaptativo, rejilla espacial de cortes frente a búsqueda exhaustiva, empalme y lagos, modo sin cortes, determinismo tras cortes, historial acotado y largo plazo. Resultado actual: **14/14**.

El modo 3D se verificó en Chromium (escritorio y móvil): conmutación 2D↔3D sin perder el estado, extrusión en tiempo real, órbita/zoom, `anchura = 0 → 1 superficie` y actualización de la geometría sin errores de consola.

## Límites (resumen)

Modelo cinemático sin hidrodinámica 2D, sin transporte de sedimento, sin chutes ni avulsiones reales, sin estratigrafía 3D y con frontera anclada. La curvatura se trunca en `|W·κ| = 2`. Los lagos en herradura solo envejecen visualmente. Es una herramienta conceptual y de exploración geométrica; para predicción real hay que calibrar `k_l` y la resistencia del banco con datos de campo o teledetección. El detalle está en `INVESTIGACION.md` y en el botón **Metodología** de la aplicación.

## Referencias principales

- Ikeda, Parker & Sawai (1981), *J. Fluid Mech.* 112, 363–377. [doi:10.1017/S0022112081000451](https://doi.org/10.1017/S0022112081000451)
- Howard & Knutson (1984), *Water Resources Research* 20(11), 1659–1667. [doi:10.1029/WR020i011p01659](https://doi.org/10.1029/WR020i011p01659)
- Johannesson & Parker (1989), en *River Meandering*, AGU Water Resources Monograph 12, 181–213. [doi:10.1029/WM012p0181](https://doi.org/10.1029/WM012p0181)
- Stølum (1996), *Science* 271, 1710–1713. [doi:10.1126/science.271.5256.1710](https://doi.org/10.1126/science.271.5256.1710)
- Camporeale et al. (2005, 2007); Camporeale, Perucca & Ridolfi (2008). [doi:10.1029/2005WR004109](https://doi.org/10.1029/2005WR004109) · [doi:10.1029/2006JF000694](https://doi.org/10.1029/2006JF000694)
- Sylvester, Durkin & Covault (2019), *Geology* 47, 263–266. [doi:10.1130/G45608.1](https://doi.org/10.1130/G45608.1) · [meanderpy](https://github.com/zsylvester/meanderpy)
- Finotello, Durkin & Sylvester (2024), *Geol. Soc. London Spec. Publ.* 540. [doi:10.1144/SP540-2024-33](https://doi.org/10.1144/SP540-2024-33)
- Noh & Wani (2026), *Communications Earth & Environment* 7, 379. [doi:10.1038/s43247-026-03370-w](https://doi.org/10.1038/s43247-026-03370-w)

## Créditos

Código y diseño originales de este proyecto. `meanderpy` (Apache 2.0) se cita como referencia conceptual y de parámetros; no se copió su código. La vista 3D usa **Three.js r149** (licencia MIT), incluido localmente en `vendor/three.min.js`. Las capas de fondo, el cinturón aluvial, los lagos, la escultura y las gráficas se generan proceduralmente en el navegador.
