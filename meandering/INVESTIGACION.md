# Investigación aplicada para MEANDRA

Notas de investigación que sustentan el simulador: de dónde sale el modelo, qué ecuaciones se implementaron, por qué se eligieron los parámetros, qué comportamiento cabe esperar y qué queda fuera.

---

## 1. Resumen ejecutivo

1. Un río aluvial meandriforme se entiende como el resultado de **dos procesos acoplados**: erosión de la orilla exterior (cóncava) y depósito en la orilla interior (convexa, barra de meandro). La curvatura desvía el flujo hacia la orilla exterior y genera una **memoria hidrodinámica aguas arriba**: el máximo de erosión no coincide con el vértice del codo, sino que aparece aguas abajo.
2. El modelo cinemático de **Howard & Knutson (1984)** reduce esa física a una regla geométrica: curvatura → tasa nominal de migración → promedio ponderado de curvaturas aguas arriba → desplazamiento normal de la línea de centro. Con cortes de cuello, reproduce meandros realistas, migración asimétrica y equilibrio estadístico de la sinuosidad.
3. **Sylvester et al. (2019)** mostraron, con más de 1 600 curvas analizadas en siete ríos amazónicos, que la tasa de migración sigue de cerca la curvatura adimensional `W/R`, con un desfase aguas abajo de 2.1–4.7 anchos de cauce. Su implementación abierta, **meanderpy**, usa una ley lineal y añade el factor de sinuosidad `S^(−2/3)`. MEANDRA sigue esa formulación.
4. Los **cortes** son el mecanismo que impide el crecimiento indefinido: eliminan bucles maduros, generan lagos en herradura y actúan como ruido intermitente que se propaga por la memoria espacial (Camporeale et al., 2005, 2008). Stølum (1996) interpretó el equilibrio estadístico resultante como un estado crítico autoorganizado con sinuosidad media cercana a π en sus simulaciones libres.
5. **Noh & Wani (2026)** llevaron el análisis al terreno dinámico: comparando pares de simulaciones casi idénticas sobre una rejilla euleriana, encontraron que la separación (distancia de Hamming) crece exponencialmente **solo cuando los cortes están activos**. El exponente de Lyapunov escala con la tasa de migración y es poco sensible al umbral de corte; el umbral controla la frecuencia de los eventos. Esto motivó dos decisiones de diseño de MEANDRA: el interruptor de cortes y el control fino de `d_c/W`.
6. MEANDRA implementa todo lo anterior en JavaScript, con énfasis en tres cosas: **fidelidad conceptual** (ecuaciones y determinismo), **lectura geométrica** (cinturón aluvial, barras, orillas, lagos y cámara) y **transparencia** (contrafactual sin cortes, límites y parámetros expuestos).
7. Además del mapa 2D, el proyecto incluye una **escultura 3D**: el tiempo de modelo se convierte en el eje vertical y las orillas se extruyen hacia arriba capa a capa (patina de bronce a verdigrís). La anchura escénica de las paredes se puede llevar a `0 m`, momento en que ambas orillas coinciden y la pieza se reduce a **una sola superficie**. Es una lectura geométrica del proceso, no un modelo hidráulico tridimensional.
---

## 2. Contexto científico

### 2.1. Por qué se forman los meandros

En un tramo curvo, la fuerza centrífuga desplaza el núcleo de mayor velocidad hacia la orilla exterior. Allí aumenta el esfuerzo cortante y la orilla erosiona; en la orilla interior, más lenta, se deposita sedimento (barra de meandro o *point bar*). El resultado neto es un desplazamiento lateral del cauce que conserva aproximadamente su anchura.

La teoría lineal de la inestabilidad de curvas fluviales fue formulada por **Ikeda, Parker & Sawai (1981)** (modelo IPS, también llamado HIPS). Suponen una perturbación de la línea de centro y obtienen que la velocidad de exceso cerca de la orilla, `u'_b`, es proporcional a la curvatura local y a la curvatura acumulada aguas arriba. La ley de erosión de orilla es:

```
ζ = E · u'_b
```

donde `ζ` es la velocidad normal de migración y `E` un coeficiente adimensional de erosionabilidad. La consecuencia clave es que **la inestabilidad crece para longitudes de onda largas y decae para longitudes de onda cortas**, con una escala espacial de decaimiento del orden de `D / C_f` y una escala temporal que contiene `W`, `k_l` y la velocidad media. **Johannesson & Parker (1989)** corrigieron y generalizaron el tratamiento del flujo secundario y la topografía del lecho.

**Camporeale et al. (2005, 2007)** compararon modelos de distinta complejidad (IPS, JP y ZS) y encontraron que, a largo plazo, la estadística del cinturón aluvial depende sobre todo de dos escalas (una espacial, proporcional a `D/C_f`, y una temporal) y no de los detalles del modelo hidrodinámico de corto plazo. Eso justifica usar un modelo cinemático para explorar la **geometría** sin resolverNavier–Stokes.

### 2.2. El modelo cinemático de Howard & Knutson (1984)

Howard & Knutson propusieron una simulación digital que parte de un cauce casi recto con perturbaciones aleatorias pequeñas. En cada paso:

1. Se calcula una **tasa nominal de migración** `R₀` a partir de la curvatura local. En su artículo original la relación no era lineal: crecía con la curvatura y se saturaba o decrecía cuando `R/W` se hacía pequeño, imitando las observaciones de Hickin & Nanson (1975) y Nanson & Hickin (1983).
2. La tasa efectiva `R₁` es una **media ponderada de tasas nominales locales y aguas arriba**, con pesos que decaen exponencialmente hacia atrás.
3. Cada nodo migra en dirección normal.
4. Se detectan y eliminan **cortes de cuello** cuando dos tramos no adyacentes se acercan demasiado.

La ponderación aguas arriba es la responsable de que los bucles sean asimétricos, migren aguas abajo y desarrollen barras de meandro complejas. Con cortes, el modelo alcanza un equilibrio estadístico; sin ellos, la sinuosidad crece indefinidamente.

### 2.3. La simplificación empírica: meanderpy y Sylvester et al. (2019)

Sylvester, Durkin & Covault (2019) midieron tasas de migración en más de 1 600 curvas de siete ríos de la cuenca amazónica con imágenes Landsat de alta resolución. Sus conclusiones:

- La tasa de migración **no disminuye** en los codos más cerrados: las curvaturas altas muestran las tasas más altas.
- Existe una relación casi lineal entre curvatura adimensional `W/R` y migración, una vez contabilizado el **desfase aguas abajo** entre el máximo de curvatura y el máximo de migración.
- Ese desfase es relativamente estable por río, entre **2.1 y 4.7 anchos de cauce**.
- Los codos más activos suelen estar aguas abajo de cortes recientes: los cortes rejuvenecen la migración.

Su implementación abierta, `meanderpy`, usa:

```
R₀ = k_l · W · κ
R₁(s) = Ω·R₀(s) + Γ · [∫₀^∞ R₀(s−ξ)·G(ξ) dξ] / [∫₀^∞ G(ξ) dξ]
G(ξ) = exp(−α·ξ),   α = 2·C_f / D   (k = 1)
R₁ ← S^(−2/3) · R₁
```

con `Ω = −1` y `Γ = 2.5`, de modo que un tramo de curvatura constante migra a `(Ω + Γ)·R₀ = 1.5·R₀`. El factor `S^(−2/3)` penaliza la migración en cauces muy sinuosos. En `meanderpy`, `pad` deja fijos muchos nodos en los extremos (por defecto 100 nodos, con más peso en la salida) y los cortes se disparan cuando la distancia entre nodos no locales cae por debajo de `crdist` (por defecto `2W`).

MEANDRA adopta esta formulación lineal (`p = 1` por defecto), pero permite un exponente `p` y una heterogeneidad espacial `E(x,y)` para explorar sensibilidad.

### 2.4. Cortes, lagos y equilibrio

- **Tipos de corte.** Un *corte de cuello* (*neck cutoff*) ocurre cuando dos brazos del mismo cauce se aproximan y se conectan; el bucle abandonado queda como lago en herradura (*oxbow lake*). Un *corte por chute* ocurre cuando el flujo excava un atajo a través de una barra o de la llanura durante crecidas, sin que las orillas exteriores lleguen a tocarse. El primero domina en ríos de alta sinuosidad; el segundo en ríos de baja sinuosidad o con gran variabilidad de caudales (Dijk et al., 2012; Finotello et al., 2024).
- **Dos papeles del corte.** Camporeale et al. (2008) distinguen una función geométrica (elimina los meandros más viejos y limita la complejidad) y una función dinámica (inyecta una perturbación intermitente que se propaga aguas arriba y aguas abajo gracias a la memoria espacial). El resultado es un equilibrio estadístico.
- **Autoorganización.** Stølum (1996) encontró que la sinuosidad de sus simulaciones libremente meandrantes oscila entre dominios de baja y alta sinuosidad con una media cercana a π ≈ 3.14, y que los cortes actúan como transiciones entre ambos. En MEANDRA, con los valores por defecto, la sinuosidad media tras el transitorio es ≈ 2.9, del mismo orden, aunque no es una reproducción de su experimento (dominio, parámetros y regla de corte son distintos).
- **Escalas de los lagos.** La longitud de los lagos generados por corte se distribuye de forma aproximadamente lognormal en ríos naturales y depende de la sinuosidad de la región (Constantine & Dunne, 2008). En nuestras carreras predominan los lagos de 3–6 km, coherente con un cauce de ~10 km de valle que corta bucles de varios kilómetros.
- **Revisión reciente.** Finotello, Durkin & Sylvester (2024) recopilan más de 8 000 curvas meandriformes y subrayan que los meandros aparecen en muy diversos ambientes y escalas; también que los cortes, las barras de meandro y los patrones de vegetación son claves para leer el registro sedimentario.

### 2.5. Cortes y caos: Noh & Wani (2026)

Noh & Wani (2026) estudiaron si los cortes bastan para producir sensibilidad extrema a las condiciones iniciales en un modelo cinemático tipo meanderpy. Su diseño:

- Dos simulaciones gemelas parten de la misma curva; una recibe una perturbación transversal minúscula (hasta `10⁻¹⁰ m`).
- Para comparar estados de dimensión variable (el número de nodos cambia con la longitud), proyectan ambas líneas de centro a una rejilla euleriana fija y miden la **distancia de Hamming** `d_H(t)` (celdas de cauce ocupadas por una simulación y no por la otra).
- **Resultado central:** con cortes activos, `ln d_H(t)` crece linealmente durante una ventana y satura después; sin cortes, `d_H = 0` durante toda la simulación aunque el cauce se auto-intersecte. Los cortes son, por tanto, condición suficiente de divergencia exponencial en este modelo.
- El exponente de Lyapunov efectivo es del orden de `10⁻³ yr⁻¹` para tasas de migración de 1 m/año, aumenta con la tasa de migración y es **casi independiente del umbral de corte**. El umbral controla la frecuencia de eventos: umbrales pequeños (`d_c = W`, contacto de orillas) permiten bucles más complejos; umbrales grandes (`d_c = 20W`) podan antes.
- El horizonte de predictibilidad topológica, medido como número de cortes por tiempo de Lyapunov, es máximo (~7–10 eventos) en el régimen de corte de cuello y se reduce a ~2 eventos con umbrales grandes.
- Los propios autores advierten que su modelo omite hidrodinámica, transporte de sedimento, vegetación, variabilidad hidrológica y heterogeneidad del banco, por lo que el resultado no es un límite de predictibilidad para ríos reales.

MEANDRA no implementa (por ahora) el experimento de pares gemelos, pero sí permite reproducir su condición contrafactual (cortes activados/desactivados) y variar `d_c/W`, que es el otro eje del fenómeno. Es una extensión natural del proyecto.

---

## 3. Ecuaciones y algoritmo implementados

### 3.1. Curvatura

Para tres nodos consecutivos `P_{i−1}, P_i, P_{i+1}` se usa la curvatura de Menger:

```
κ_i = 2 · [(P_i − P_{i−1}) × (P_{i+1} − P_i)] / (|P_i − P_{i−1}| · |P_{i+1} − P_i| · |P_{i+1} − P_{i−1}|)
```

Es exacta para puntos sobre una circunferencia, invariante frente a la separación entre nodos y con signo consistente con el giro de la curva. En los extremos se copia el nodo vecino. La curvatura adimensional es `C_i = W·κ_i`, truncada a `|C_i| ≤ 2` para evitar singularidades cuando un codo es más cerrado que `R = W/2`.

*Diferencia con meanderpy:* aquel usa diferencias finitas de primer y segundo orden con `np.gradient`. Menger es más robusto ante nodos no uniformes sin renunciar a la simplicidad.

### 3.2. Tasa nominal y heterogeneidad

```
R₀,i = k_l · sgn(C_i) · |C_i|^p · E(x_i, y_i)
E(x,y) = clamp(1 + h · clamp(1.35 · Σ_k a_k · noise(x/L_k + φ_k, y/L_k + ψ_k), −1, 1), 0.25, 2.25)
```

- `p = 1` recupera la ley lineal.
- `h` es la heterogeneidad (0–0.6). El campo `E` usa tres octavas de ruido de valor con longitudes 2 600, 1 050 y 430 m y amplitudes 0.58, 0.28 y 0.14. Es determinista para cada semilla.
- Con `h = 0`, `E = 1` en todo el dominio.

### 3.3. Convolución aguas arriba en O(N)

La integral de Howard & Knutson se discretiza exactamente como una recurrencia causal. Recorriendo los nodos aguas abajo:

```
S_i = R₀,i + e^(−α·Δs_i) · S_{i−1}
G_i = 1 + e^(−α·Δs_i) · G_{i−1}
R₁,i = Ω·R₀,i + Γ · S_i / G_i
```

con `S_0 = R₀,0`, `G_0 = 1`, y `Δs_i` la distancia entre nodos consecutivos. Esto evita la doble suma `O(N²)` de la implementación de referencia y es algebraicamente idéntico a la suma discreta con normalización por la masa del núcleo disponible aguas arriba.

Después se aplica el factor de sinuosidad `S^(−2/3)` y se anulan las tasas de los nodos anclados.

### 3.4. Migración, CFL y re-muestreo

- Tangente nodal por diferencias centrales; normal `m = (t_y, −t_x)`.
- Desplazamiento `d_i = R₁,i·h`.
- El subpaso `h` se elige como `min(restante, 0.34·Δs / max|R₁|)`. Así ningún nodo se mueve más de `0.34·Δs` (≈ 11.9 m con los valores por defecto) y el esquema es estable aunque `k_l` sea alto. `Δt` se limita a 5 años para que la salvaguarda de 5 000 subpasos nunca se alcance dentro de los rangos admitidos.
- Tras migrar, la polilínea se interpola con Catmull-Rom (que pasa por los nodos) y se re-muestrea a separación uniforme `Δs`. Los extremos se conservan exactamente.

*Diferencia con meanderpy:* aquel usa una B-spline cúbica global (`splprep`, `s=0`) y un factor CFL opcional que recorta el desplazamiento; aquí se usa Catmull-Rom local y subpasos adaptativos.

### 3.5. Detección y ejecución de cortes

1. Se construye una rejilla espacial de celdas de lado `d_c`.
2. Para cada nodo interior `i` se examinan nodos `j` en las celdas vecinas con `j − i ≥ skipNodes`, donde

```
skipArc = max(4W, 1.5·d_c + 2·Δs)
skipNodes = max(8, ceil(skipArc / Δs))
```

   y se exige que `j` tampoco esté en el tramo anclado de salida.
3. Se elige el par con menor distancia euclídea si es `< d_c`.
4. El bucle `i..j` se guarda como oxbow (línea de centro del lago). El cauce se empalma como `[0..i] ∪ [j..n−1]` y se re-muestrea.
5. Se repite hasta cuatro veces por subpaso (cortes en cascada).

**Por qué el arco mínimo crece con `d_c`:** sin esa condición, un umbral grande (`4W`, por ejemplo) cortaría cualquier codo semicircular como si fuera un cuello, produciendo miles de cortes espurios por cada centenar de años. Con `1.5·d_c + 2Δs` solo se podan bucles progresivamente más cerrados, lo que imita cualitativamente una poda temprana tipo chute. Con `d_c = 2W` el mínimo es `4W` (≈ 480 m, 14 nodos), igual que antes.

**Diferencia con meanderpy:** allí la banda diagonal excluida mide `(crdist + 20·Δs)/Δs` nodos (≈ 20 nodos más el umbral) y se toma el primer par encontrado en orden de filas; aquí se toma el de menor distancia y se itera. Nuestro mínimo es más permisivo con los bucles pequeños (4W frente a ~7W), lo que produce cortes algo más tempranos.

### 3.6. Frontera anclada

Los primeros 6 nodos y los últimos 14 nodos no migran. La cola de salida más larga evita que los bucles se enrosquen alrededor del punto de salida y generen cortes fronterizos de ~0.5 km (un artefacto observado durante el desarrollo con anclajes simétricos de 5 nodos). El coste es una ligera reflexión de la dinámica en los extremos.

### 3.7. Métricas

- **Sinuosidad:** `S = L / |P_{n−1} − P_0|` (longitud real / cuerda entre extremos).
- **Área erosionada bruta:** `Σ |d_i| · Δs_local` en cada subpaso. Incluye área reelaborada más de una vez; no es un área única del cinturón.
- **Migración media:** media de `|R₁,i|` sobre nodos no anclados al final del paso.
- **Lagos activos:** oxbows con edad `< 180` años (ventana visual de agua abierta).
- **Historial:** un punto por paso de usuario; si supera 1 500 puntos se decima por 2 para mantener las gráficas ligeras.

### 3.8. Escultura 3D: el tiempo como eje

**Motivación.** Un mapa 2D muestra la evolución como una animación que se olvida. La escultura 3D convierte la historia completa en un objeto: el plano horizontal `(X, Z)` es la planta del valle (1 unidad = 1 km, con `X = (x − 6000)/1000`, `Z = (y − 3200)/1000`) y el eje vertical `Y` es el tiempo de modelo (`Y = t · 0.026 · exageración`). Lo que en 2D es una secuencia de líneas de centro aquí son **estratos** apilados.

**Construcción de las paredes.** El núcleo guarda una huella `(x, y)` de la línea de centro cada 0.5 años de modelo (`sim.snapshots`, máximo 1 800; si se supera el límite se decima por 2 y se marca una nueva época). Para la escultura se seleccionan como máximo 150 huellas equiespaciadas en el tiempo y cada una se re-muestrea a 128 puntos por arco. Entre dos huellas consecutivas `(t_{j−1}, t_j]` se extruye la curva de la huella `j`:

- **Con anchura `w > 0`:** se generan dos superficies, `(x ± n·w/2, y, t)`, que son las paredes de ambas orillas; el hueco entre ambas es el corredor del río.
- **Con anchura `w = 0`:** ambas coinciden; se genera una única superficie con la línea de centro.

Cada intervalo aporta `2 lados × (M−1) × 2` triángulos; los vértices llevan color por altura (paleta de pátina: bronce `#5c4030` en la base → arena → verdigrís → verde agua `#a1e6d6` arriba). La malla se reconstruye en un `BufferGeometry` preasignado (76 800 vértices y 228 600 índices máximos) y se limita a ~5.5 reconstrucciones por segundo para no competir con la simulación.

**Cómo se leen los cortes.** Un corte de cuello cambia la topología entre una huella y la siguiente. Los estratos por debajo de ese instante conservan el bucle completo; los de arriba ya solo muestran el atajo. La escultura es, por tanto, un registro físico de la memoria topológica: los meandros abandonados quedan como "ruinas" internas.

**Anchura escénica.** El ancho físico del cauce (120 m) es diminuto frente a la longitud de onda del valle (≈ 1.5 km) y frente al cinturón (varios km): a escala real las dos paredes se confundirían visualmente. Por eso la anchura de las paredes es un parámetro escénico independiente, por defecto `2.5 × W = 300 m` y ajustable de 0 a 800 m. No altera el modelo: solo separa o junta las dos superficies de la escultura. A `0 m` se dibuja una sola superficie, tal como pide la lectura geométrica del cauce como línea barrida.

**Otros elementos.** Pedestal oscuro ajustado al cinturón, retícula de mesa cada 1 km, regla temporal con marcas cada 50–100 años, línea de cresta color arena sobre el estrato más reciente, iluminación de estudio (luz cálida principal, relleno verdoso y contra) y material `MeshPhysicalMaterial` con barniz. La cámara orbita con esfera alrededor del centro del encuadre; en modo automático sigue el crecimiento de la pieza y gira lentamente; al interactuar pasa a control manual y **Recentrar vista** devuelve el encuadre.

**Límites.** La escultura no añade física: es una visualización de las huellas 2D. La extrusión es por intervalos (la curva de cada huella se mantiene constante durante su intervalo, con paso temporal cada vez mayor tras la decimación), de modo que los cortes aparecen como saltos discretos entre estratos. No hay grosor de pared, colisiones, ni iluminación global; Three.js r149 se incluye localmente para funcionar sin red.

---

## 4. Decisiones de diseño y parámetros

| Decisión | Valor / criterio | Motivo |
|---|---|---|
| Escala del dominio | 12 km × 6,4 km; cauce inicial entre x = 800 y 11 200 m | 10,2 km de valle; el cinturón cabe y la cámara puede alejarse. |
| `W` | 120 m | Escala de cauce mediana; `W/R` típico 0.1–1. |
| `D`, `C_f` | 5 m, 0.010 | `α = 0.004 m⁻¹`, `1/α = 250 m ≈ 2.1W`: el desfase aguas abajo es visible y no domina todo el valle. |
| `k_l` | 28 m/año | Con `λ ≈ 1,46 km`, el tiempo de crecimiento `λ²/(4π²·k_l·W)` es de unas décadas: primer corte hacia 108 años de modelo. |
| `d_c/W` | 2.0 | Valor de meanderpy; deja bucles grandes (3–6 km) antes de cortar. El rango 1.0–4.0 permite explorar desde contacto de orillas hasta poda temprana. |
| Ondas iniciales | 7 ondas → λ ≈ 1 457 m ≈ 12W | Cerca del rango habitual de longitud de onda de meandros (10–14W). |
| Amplitud | 360 m | `S₀ = 1.41`: los bucles ya son visibles pero tienen margen para crecer. |
| Envolvente de amplitud | 16–28 % con 1–2 ciclos | Rompe la simetría entre bucles; sin ella todos evolucionan casi idénticos. |
| Semilla 7 | Elegida tras explorar 20 semillas | Primeros cortes a 108 y 141.5 a, cascada alrededor de 240–310 a, `S` media ≈ 2.9 y buen equilibrio entre lagos y cinturón. |
| `Δs` | 35 m (`≈ 0.29W`) | Resuelve el cauce con ~3.4 nodos por ancho; 400–1 200 nodos en carrera típica. |
| `Δt` | 0.5 años de modelo | Pasos suaves a 16 pasos/s; el CFL adaptativo hace el resto. |
| Límites | `k_l` 5–120; `d_c/W` 1–4; `W` 60–240; `D` 4–12; `C_f` 0.004–0.014; `Γ` 0.5–4.5; `p` 0.5–1.6; `h` 0–0.6 | Evitan regímenes patológicos (p. ej. `D = 2 m` con `C_f` alto produce tormentas de cortes de escala de malla). |
| Cámara | Ajuste al rectángulo de todos los puntos visitados + relleno, con suavizado exponencial | Nunca se pierde el cinturón; el alejamiento es lento y estable. |
| Ráster de fondo e historial | 2 380 × 2 380 px para un mundo de 28 × 28 km (0,085 px/m) | Resolución suficiente para texturas y franjas; 5,7 Mpx por capa. |
| Escultura 3D | 150 estratos × 128 puntos por orilla; `Y = t · 0.026 · exageración`; Three.js r149 local | Equilibrio entre suavidad, memoria y fluidez; el tiempo es una dimensión lineal. |
| Anchura escénica 3D | 0–800 m; por defecto `2.5 × W` (300 m) | Hace legible el corredor entre las dos paredes; a 0 m colapsa en una sola superficie. |
### 4.1. Sobre el tiempo de modelo

El tiempo de MEANDRA es tiempo del modelo cinemático. Con `k_l = 28 m/año`, una migración típica de 2–8 m/año en el cauce equivale a unas décadas por cada 100 años de modelo. En ríos reales, las tasas de migración lateral varían enormemente (desde centímetros a decenas de metros por año) y dependen de descarga, sedimento, vegetación, cohesión y confinamiento. **No se debe leer la edad del HUD como años reales de un río concreto.**

---

## 5. Comportamiento observado y interpretación

### 5.1. Carrera por defecto (semilla 7, 1 600 años de modelo)

- `S₀ = 1.41`.
- Primeros cortes: `t = 108.0 a` (bucle 4.5 km) y `141.5 a` (5.0 km).
- Crecimiento rápido hasta `S ≈ 3.4–4.5`; cascada de cortes entre ~240 y ~310 a que hace descender la sinuosidad.
- A partir de `t ≈ 500–600 a`, oscilación estadística: `S = 2.92 ± 0.31`, con mínimo 2.35 y máximo 3.87 en la ventana 560–1600 a.
- 39 cortes; tamaños: 3 (< 1 km), 5 (1–3 km), 23 (3–6 km), 8 (≥ 6 km). Los cortes pequeños aparecen sobre todo cerca de los extremos o durante reorganizaciones; los grandes dominan el cinturón.
- Límites del cauce en 1 600 a: x ≈ 0.71–13.89 km, y ≈ 0.11–7.57 km, dentro de la región rasterizada.

### 5.2. Lectura de las gráficas

- **Sinuosidad:** dientes de sierra. Cada caída brusca coincide con una línea vertical coral (corte). Las caídas escalonadas indican cortes en cascada dentro de pocos pasos.
- **Migración media:** empieza alta (hasta ~10–15 m/año), desciende cuando el cauce se alarga (factor `S^(−2/3)`) y presenta repuntes tras los cortes, cuando el cauce se acorta y aumenta su curvatura local.
- **Cortes:** la frecuencia no es periódica; se agrupan en rachas. Esto es consistente con la naturaleza intermitente descrita por Camporeale et al. (2008) y Hooke (2004).

### 5.3. Experimentos controlados

| Experimento | Qué se observa (aprox.) | Lectura |
|---|---|---|
| **Cortes desactivados**, 200 años | `S` crece sin freno (> 4.5 en 200 a; mucho más después) y el cauce se auto-intersecta | Contrafactual de Noh & Wani (2026): sin poda topológica no hay equilibrio; la sinuosidad no es un atractor. |
| **`d_c/W = 1.0`**, 300 años | `S ≈ 4.95`, solo 2 cortes, bucles muy grandes | El contacto de orillas exige bucles más maduros y produce lagos grandes. |
| **`d_c/W = 3.0`**, 300 años | `S ≈ 2.74`, 9 cortes; `4.0`: `S ≈ 2.52`, 15 cortes | El umbral alto poda antes; el cauce se mantiene menos sinuoso y los cortes son más frecuentes y pequeños. |
| **`k_l = 60`**, 200 años | Primer corte hacia 50 a, 11 cortes | Acelera el reloj del modelo; la geometría a igual tiempo es distinta porque hay más eventos por siglo. |
| **`Γ = 0.5`**, 300 años | `S ≈ 1.03`, sin cortes | Con `Ω = −1`, la contribución aguas arriba no compensa la local: la curvatura se amortigua. |
| **`Γ = 4.5`**, 300 años | 54 cortes, `S ≈ 2.9` | La memoria larga favorece bucles de onda corta y cortes frecuentes. |
| **Heterogeneidad 0**, 300 años | `S ≈ 3.35`, 6 cortes, pero a 123 a | El campo `E(x,y)` no es imprescindible para el comportamiento cualitativo, pero rompe la regularidad y adelanta/retrasa cortes. |
| **`p = 1.4`** vs **`p = 0.6`**, 300 años | `p = 1.4`: 2 cortes, `S ≈ 3.7`; `p = 0.6`: 11 cortes, `S ≈ 3.4` | Un exponente alto exige curvaturas mayores para migrar (efecto umbral); uno bajo satura las tasas. |
| **`W = 200`**, 300 años | 22 cortes; `W = 80`: 2 cortes | Con el mismo valle, un cauce más ancho tiene umbral `d_c` mayor y `W/R` mayor: los bucles se cortan antes y el cinturón es más estrecho. |
| **Casi recta + semilla** | `S ≈ 1.00` durante ~150 a; después inestabilidad y meandros | Ilustra cómo el modelo genera meandros a partir de ruido mínimo, como el experimento original de Howard & Knutson. |

*Nota:* los valores anteriores son de corridas de 200–300 años con la semilla 7 y pueden variar unas décimas con otros parámetros; sirven para comparar tendencias, no como leyes.

---

## 6. Qué no modela y qué sería necesario para ir más lejos

### 6.1. Límites actuales

- **Hidrodinámica:** no hay campo de velocidades ni esfuerzos; la erosión se parametriza con `k_l`. No se representan pozas-rápidos, flujo secundario tridimensional ni asimetría de sección.
- **Sedimento:** no hay transporte, balance de masa, granulometría, ni acoplamiento entre migración y pendiente.
- **Cortes:** solo se implementan cortes geométricos por proximidad de la línea de centro. No hay chutes reales por crecida, avulsiones ni erosión progresiva de un canal de chute. El umbral `d_c/W` alto imita la poda temprana, pero no la física del chute.
- **Llanura aluvial:** el fondo es decorativo; la heterogeneidad `E(x,y)` no se actualiza con los depósitos. No hay topografía, terrazas, abanicos de desbordamiento ni colmatación de lagos (solo un cambio visual de agua a humedal).
- **Estratigrafía:** el cinturón aluvial es un registro 2D de ocupación, no una reconstrucción de facies ni de edades depositacionales; no hay sección 3D.
- **Frontera:** anclaje fijo de 6 nodos aguas arriba y 14 aguas abajo. No hay condiciones periódicas ni acoplamiento a un tramo mayor.
- **Validez de la ley:** la relación lineal curvatura–migración es válida mientras `|W·κ|` no sea extrema; se trunca en 2.0. La memoria exponencial supone un río somero, casi uniforme y en régimen subresonante (bend migration aguas abajo). Los meandros superresonantes (migración aguas arriba) no se capturan.
- **Calibración:** `k_l` y `d_c` son parámetros de exploración, no valores medidos en un río concreto.

### 6.2. Extensiones de mayor valor

1. **Experimento de los gemelos digitales** (Noh & Wani, 2026): lanzar dos simulaciones con una perturbación mínima, proyectar a una rejilla euleriana y calcular la distancia de Hamming y el exponente de Lyapunov. Es la extensión más natural porque el núcleo ya es determinista y el contrafactual sin cortes ya existe.
2. **Exportación de datos:** PNG/SVG del mapa, CSV del historial y GeoJSON de líneas de centro, oxbows y cinturón. Útil para llevarlo a CAD/GIS o a un flujo arquitectónico.
3. **Cortes por chute probabilísticos** al estilo SINOUS/Howard (1996): evaluar acortamientos a través de barras con una probabilidad que dependa de la curvatura, el ángulo y la longitud del atajo.
4. **Heterogeneidad ligada a la historia:** modificar `E(x,y)` cuando el cauce deposita sedimento, de modo que las zonas reelaboradas sean más erosionables.
5. **Estratigrafía y secciones:** capas de edad, sondeos verticales sintéticos y secciones 2.5D.
6. **Control de cámara:** zoom/pan manual, vista de detalle de un codo y comparación lado a lado de dos escenarios.
7. **Validación:** calibrar `k_l` con ortofotos multitemporales de un tramo (por ejemplo, ríos amazónicos del conjunto de Sylvester et al., 2019) y comparar distribución de curvaturas y tamaños de lagos.

---

## 7. Referencias

- Camporeale, C., Perona, P., Porporato, A., & Ridolfi, L. (2005). On the long-term behavior of meandering rivers. *Water Resources Research*, 41, W12403. https://doi.org/10.1029/2005WR004109
- Camporeale, C., Perona, P., Porporato, A., & Ridolfi, L. (2007). Hierarchy of models for meandering rivers and related morphodynamic processes. *Reviews of Geophysics*, 45, RG1001. https://doi.org/10.1029/2005RG000185
- Camporeale, C., Perucca, E., & Ridolfi, L. (2008). Significance of cutoff in meandering river dynamics. *Journal of Geophysical Research: Earth Surface*, 113, F01001. https://doi.org/10.1029/2006JF000694
- Constantine, J. A., & Dunne, T. (2008). Meander cutoff and the controls on the production of oxbow lakes. *Geology*, 36(1), 23–26. https://doi.org/10.1130/G24130A.1 (consultado vía resumen de GeoScienceWorld).
- Dijk, W. M., van de Lageweg, W. I., & Kleinhans, M. G. (2012). Experimental meandering river with chute cutoffs. *Journal of Geophysical Research: Earth Surface*, 117, F03023. https://doi.org/10.1029/2011JF002314
- Finotello, A., Durkin, P. R., & Sylvester, Z. (2024). Meandering streamflows across landscapes and scales: a review and discussion. *Geological Society, London, Special Publications*, 540, 1–41. https://doi.org/10.1144/SP540-2024-33
- Hooke, J. (2004). Cutoffs galore!: occurrence and causes of multiple cutoffs on a meandering river. *Geomorphology*, 61, 225–238. https://doi.org/10.1016/j.geomorph.2003.12.006
- Howard, A. D., & Knutson, T. R. (1984). Sufficient conditions for river meandering: A simulation approach. *Water Resources Research*, 20(11), 1659–1667. https://doi.org/10.1029/WR020i011p01659
- Ikeda, S., Parker, G., & Sawai, K. (1981). Bend theory of river meanders. Part 1. Linear development. *Journal of Fluid Mechanics*, 112, 363–377. https://doi.org/10.1017/S0022112081000451
- Johannesson, H., & Parker, G. (1989). Linear theory of river meanders. In S. Ikeda & G. Parker (Eds.), *River Meandering* (Water Resources Monograph 12, pp. 181–213). American Geophysical Union. https://doi.org/10.1029/WM012p0181
- Noh, B., & Wani, O. (2026). Cutoffs as a sufficient condition for chaos in kinematic river channel evolution. *Communications Earth & Environment*, 7, 379. https://doi.org/10.1038/s43247-026-03370-w · Código: https://github.com/braydennoh/MeanderChaos
- Stølum, H.-H. (1996). River meandering as a self-organization process. *Science*, 271(5256), 1710–1713. https://doi.org/10.1126/science.271.5256.1710
- Sylvester, Z., Durkin, P., & Covault, J. A. (2019). High curvatures drive river meandering. *Geology*, 47(3), 263–266. https://doi.org/10.1130/G45608.1 · Código: https://github.com/zsylvester/meanderpy
- Documentación de SINOUS (Howard, 2021), modelo de evolución de meandros derivado de Howard & Knutson, consultada como referencia sobre corte por chute y modelado de llanura: https://csdms.colorado.edu/csdms_wiki/images/Documentation_for_Meander_Evolution_Model.pdf

### Fuentes consultadas durante la investigación

- Artículo de Noh & Wani (2026) y su repositorio (algoritmo de migración, convolución, corte y re-muestreo; planteamiento del contrafactual).
- README y código de `meanderpy` (parámetros y funciones `migrate_one_step`, `compute_migration_rate`, `find_cutoffs`, `cut_off_cutoffs`).
- Blog de Zoltán Sylvester sobre el modelo de convolución y la relación curvatura–migración (https://zsylvester.github.io/post/curvature_migration_rate).
- Resúmenes y textos completos de Ikeda et al. (1981), Howard & Knutson (1984), Johannesson & Parker (1989), Stølum (1996), Camporeale et al. (2005, 2007, 2008), Sylvester et al. (2019), Finotello et al. (2024), Dijk et al. (2012) y Constantine & Dunne (2008), accesibles en abierto o mediante resúmenes editoriales.

---

## 8. Cómo se probó

- **Pruebas unitarias del núcleo** (`node tests/sim.test.js`, 14/14): propiedades geométricas, tasas, memoria, CFL, cortes, determinismo, modo sin cortes y largo plazo.
- **Pruebas manuales de interfaz** en Chromium (Playwright) a 1440×900, 1280×720, 820×1180 y 390×844: carga sin errores de consola, autoreproducción, pausa, paso, presets, semilla aleatoria, capas, cambio de parámetros, modal y respuesta responsive.
- **Comprobación visual** de la cámara, cinturón aluvial, lagos, partículas, halo de erosión y legibilidad de HUD, métricas y gráficas.

---

## 9. Posibles preguntas de investigación para continuar

- ¿Cómo cambia el horizonte de predictibilidad topológica (`N_c = r_c / λ_FT`) al variar `k_l`, `d_c/W` y la heterogeneidad `E(x,y)` en esta implementación?
- ¿La heterogeneidad espacial del banco reduce o aumenta la divergencia entre gemelos digitales?
- ¿Qué métricas geométricas (sinuosidad, distribución de curvaturas, tamaño de lagos, ancho del cinturón) se estabilizan antes y cuáles siguen derivando a 5 000–10 000 años de modelo?
- ¿Cómo se compara la distribución de tamaños de lagos con la lognormal observada en ríos naturales (Constantine & Dunne, 2008)?
- ¿Qué le ocurre al cinturón cuando se impone una llanura de inundación con erodibilidad estratificada (antiguos depósitos más resistentes que los recientes)?
