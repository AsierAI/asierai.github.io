# Need for Flow — mini simulador

Juego de coche con **dos pantallas jugables** (dos niveles) y una pantalla
inicial con el título **Need for Flow** y un botón para cada una. **Las dos
pantallas son de hielo**: se conduce con tracción trasera, se recogen **8
estrellas en orden** y se para el cronómetro al coger la última.

| Pantalla | Nombre | Ambiente |
| --- | --- | --- |
| 1 | **POOLS DE HIELO** | bowls congelados de distinto agarre, chaflanes y pozas en el fondo |
| 2 | **EVERGREEN FLOW** | skatepark congelado inspirado en Evergreen Skateparks: bowls orgánicos encadenados, chaflanes amplios, atardecer cálido y pinos |
| 3 | **SALTOS** (PANTALLA DE SALTOS) | La Espiral: half-pipe de hielo en espiral sobre la cumbre de una montaña procedural, aceleradores (el último en la propia rampa), una rampa de salida recta y alas de wingsuit al volar; el récord es la distancia horizontal al caer por la ladera, con su ranking oficial por distancia (`jump_scores`) |

**Pools de hielo** tiene bowls pequeños y empinados (radio ×1.5 respecto al
boceto original y profundidad ~1.4–1.5× la del original, con una pendiente
`2H/R` de 1.27–1.86, parecida a la del boceto original). **Evergreen Flow**
mantiene los bowls al doble de tamaño
(radio, separación y chaflanes) para trazar transiciones amplias. El coche va
**más rápido en general** en las dos pantallas (`SPEED_MUL = 1.5` sobre motor y
velocidad punta, `BRAKE_MUL = 1.25` sobre frenos).

Al terminar cada pantalla se pide un **nombre** para guardar el tiempo en el
**ranking oficial** (uno por pantalla) alojado en **Supabase**, y se muestra el
top 10. Ver [Ranking oficial (Supabase)](#ranking-oficial-supabase).

## Cómo se abre

Abre `index.html` con doble clic (Chrome, Edge o Firefox). No hace falta servidor
ni instalar nada: `three.min.js` está incluido en `lib/`. El juego funciona sin
internet; solo el ranking necesita conexión y que Supabase esté configurado
(ver más abajo).

## Pantalla inicial y controles

La pantalla inicial (textos reducidos: una línea por pantalla) muestra el título
**NEED FOR FLOW**, la frase **«¡Coge las 8 estrellas en tiempo récord!»** y un
botón para cada pantalla:

- **PANTALLA 1 · HIELO → POOLS DE HIELO** → `startLevel('ice')` · «Bowls de hielo: orbita pegado a la pared para salir.»
- **PANTALLA 2 · HIELO → EVERGREEN FLOW** → `startLevel('evergreen')` · «Skatepark congelado: bowls encadenados y chaflanes amplios.»
- **PANTALLA 3 · SALTO → SALTOS** → `startLevel('saltos')` · «Espiral de hielo: acelera, salta y vuela con wingsuit lo más lejos posible.»

Debajo hay un botón **★ VER RANKING** que abre un modal con el **top 10 de las
tres pantallas a la vez**: Pools de hielo y Evergreen Flow por tiempo y SALTOS
por distancia (tabla `#`, jugador y tiempo/distancia, cargadas en paralelo desde
Supabase: `scores` y `jump_scores`). Se cierra con la **✕**, pulsando fuera de la
tarjeta o con `Esc`; en pantallas estrechas (≤ 900 px) las tres columnas se
apilan y la tarjeta hace scroll. Mientras está abierto no se acumulan teclas
para el coche.

Debajo de **★ VER RANKING** hay otro botón, **«¿A QUÉ QUIERES JUGAR MAÑANA?»**
(`#menuSuggestBtn`), que abre el **buzón de sugerencias** (`#suggestBox`, modal
con la frase «Envía tus sugerencias de mejora, ideas de nuevos juegos y quéjate
de los bugs.»): un campo de nombre opcional (máx. 24; se rellena con el último
nombre usado en el ranking), un mensaje (obligatorio, máx. 1000 caracteres, con
contador `n/1000`) y el botón **ENVIAR**. Al enviar se guarda en Supabase (tabla
`suggestions`) y se muestra «¡Enviado! Muchas gracias: lo leeré en Supabase.».
Se cierra con la **✕**, pulsando fuera o con `Esc`. Ver
[Buzón de sugerencias](#buzón-de-sugerencias).

Detrás del menú se ve el nivel activo en una órbita de cámara lenta.

### HUD durante el juego (mínimo)

No hay títulos, descripciones, leyenda de controles ni panel negro de ayuda.
Solo se muestra:

- arriba a la izquierda: tres iconos, **☰** (volver al menú), **↻** (reiniciar)
  y **♫** (silenciar / activar la música; apagado y tachado en rojo cuando está
  silenciada);
- arriba a la derecha: **velocidad** (km/h), **estrellas** (`n/8`) y **tiempo**
  (en la pantalla de saltos: **velocidad** km/h, **dist. (m)** y **récord (m)**;
  no hay contador aparte de velocidad en el aire);
- abajo a la izquierda: el **radar** (en táctil, arriba a la izquierda);
- avisos puntuales en el centro (`ESTRELLA 3/8`, `¡FUERA!`).

En el panel de victoria también hay **REINICIAR** y **MENÚ**.

### Teclado

| Tecla | Acción |
| --- | --- |
| `W` / `↑` | Acelerar |
| `S` / `↓` | Frenar / marcha atrás |
| `A` / `D` o `←` / `→` | Girar |
| `Espacio` | Freno de mano (más derrape) |
| `R` | Reiniciar el recorrido y el cronómetro de la pantalla actual |
| `Esc` | Volver a la pantalla inicial |

### Móvil y tablet (táctil)

El juego es *mobile friendly*: si el dispositivo tiene puntero táctil
(`pointer: coarse`), aparecen automáticamente mandos en pantalla con el pulgar:

- izquierda: **◀** y **▶** para girar;
- derecha: **GAS** (grande) y **DERRAPE** (freno de mano). No hay botón de
  frenar en táctil; en teclado `S` / `↓` sigue frenando y metiendo marcha atrás.

Los botones se pueden mantener pulsados y combinar a la vez (multi-touch); cada
uno mete su tecla virtual en la misma entrada que usa el teclado. Además:

- el viewport bloquea zoom/doble toque y respeta los *safe areas* (notch);
- en vertical se abre el campo de visión de la cámara para no perder los lados;
- el radar se coloca arriba a la izquierda y los marcadores se compactan;
- el panel de victoria y el menú se apilan en una columna y se puede hacer
  scroll; el campo del nombre usa letra de 16 px para que iOS no haga zoom;
- el *pixel ratio* se limita a 1.5 en táctil para que corra más fluido.

Para probarlo en un PC: en Chrome/Edge, `F12` → modo dispositivo (Ctrl+Shift+M)
y recarga; con el emulador táctil activo se muestra la clase `touch` y los mandos.

### Música

Suena **«Usurbilgo Txorien Libertadea»** en bucle mientras juegas:

- archivo: `assets/usurbilgo-txoriak.mp3` (copia del `usurbilgo txoriak.mpeg` de
  Descargas; es un MP3 real con extensión `.mpeg`, ~9:33, 64 kbps, 48 kHz);
- se reproduce con un `<audio id="music" loop>` de `index.html`, volumen 0.6;
- arranca desde el principio al pulsar **JUGAR** (los navegadores no dejan
  sonar audio sin un gesto del usuario) y también al reiniciar la partida
  (`R`, icono **↻** o **REINICIAR**);
- sigue sonando mientras se escribe el nombre en el panel de victoria y se
  para (volviendo a 0) al volver al menú (`Esc`, **☰** o **MENÚ**);
- si el navegador bloquea el primer `play()` o el móvil pausa el audio al
  cambiar de app, se reintenta con la siguiente pulsación de tecla o botón
  táctil y al volver a la pestaña;
- **botón ♫** (`#muteBtn`, en `#hudTop` junto a ☰ y ↻): silencia o reactiva la
  música durante el juego (`musicEl.muted`); cuando está silenciada la nota se
  ve apagada y tachada con una raya roja (`class="music-off"`,
  `aria-pressed="true"`, título «Activar música»). El estado se guarda en
  `localStorage` (`nff_music_muted` = `'1'`/`'0'`) y se recuerda entre partidas y
  recargas; al reactivarla se reanuda la reproducción si estaba en pausa. El
  botón se suelta del foco tras pulsarlo para que Espacio/Enter no lo activen
  sin querer.

### Salida

En las dos pantallas el coche arranca **arriba, fuera del bowl de salida, en el
llano y apuntando hacia él** (mira al sur, hacia el centro del bowl). Está
retenido hasta la primera orden de conducción (acelerar, frenar, girar o freno
de mano). Entonces el coche se suelta y entra rodando en el bowl, pero **el
cronómetro no empieza a contar hasta que se coge la primera estrella** (sale
`¡TIEMPO EN MARCHA!` y el reloj del HUD pasa de `0.00` a correr). Hasta ese
momento el tiempo que se tarde en llegar a la primera estrella no cuenta.

## Juego: 8 estrellas en orden

En cada pantalla hay **8 estrellas**. Solo se ve la siguiente: aparece flotando
con un haz dorado (una columna vertical de **18 m de alto y 0,22 m de radio**,
antes 6 m y 0,08 m, para verla desde lejos y desde el fondo de los bowls), gira
y se marca con un punto pulsante en el radar. Al pasar
cerca (2.8 m en horizontal y a ras de suelo) se recoge y aparece la siguiente; el
HUD muestra `n/8` y el tiempo. **El cronómetro arranca al coger la 1.ª** y al
coger la 8.ª se para y aparece el
panel de victoria con el **tiempo final**, el formulario **TU NOMBRE PARA EL
RANKING** + **GUARDAR**, el **RANKING OFICIAL** de esa pantalla (top 10) y los
botones **REINICIAR** y **MENÚ**. Mientras se escribe el nombre, las teclas van
al campo (no al coche); `Esc` quita el foco del campo.

Las 2 primeras estrellas están siempre en el bowl de salida, las de los bowls
van en su pared y en su parte alta (a ~73–80 % del radio, lejos del centro), y
la 8.ª está **fuera de todos los bowls**, en el llano.

---

## Pantalla 1 — Pools de hielo

Arrancas arriba del todo, en el llano al norte del bowl de salida (`inicio`),
que sigue separado del resto (26 m hasta el borde del `principal`). Apuntas al
centro de `inicio`; con la primera orden entras en él. Los bowls son pequeños y
empinados, **en torno a la pendiente del boceto original** (la pendiente en el
borde, `2H/R`, va de 1.27 a 1.86; el original era 1.18–1.90, y la versión
doblada anterior se quedaba en 0.59–0.95): bastante más que la doblada, sin la
caída exagerada de la revisión anterior. El punto más bajo es y = −4.5 (centro
del `principal`). Recto hasta el fondo no se sale (el agua del centro frena y el
hielo no agarra lo suficiente): hay que **dar círculos amplios pegados a la
pared** (toques cortos de volante) para coger velocidad y salir despedido por el
borde, cruzar el llano y pasar a los demás bowls por sus chaflanes.

### Bowls (en `js/sim.js`, `LEVEL_DEFS[0].bowls`)

| Bowl | Centro (x, z) | R | Profundidad | 2H/R | grip | engine | brake | roll | vmax | Carácter |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| inicio | (0, 66) | 15 m | 9.5 m | 1.27 | 0.60 | 4.0 | 6 | 0.09 | 28 | bowl de salida, **separado** de los demás |
| principal | (0, 0) | 25 m | 16.5 m | 1.32 | 0.50 | 3.2 | 5 | 0.08 | 30 | el clásico, profundo |
| resbaladizo | (31.5, 12) | 17.5 m | 13 m | 1.49 | 0.30 | 2.6 | 4 | 0.06 | 26 | muy poco agarre, casi hielo puro |
| carving | (-24, 22.5) | 13.5 m | 11 m | 1.63 | 0.75 | 4.4 | 7 | 0.10 | 27 | el más pequeño y el que más agarra |
| hondo | (-28.5, -13.5) | 14 m | 13 m | 1.86 | 0.38 | 3.4 | 5 | 0.07 | 28 | estrecho y el más empinado |

`inicio` no toca a los demás: su borde sur está en z = 51 y el norte del
`principal` en z = 25. `resbaladizo`, `carving` y `hondo` se solapan con
`principal` (8.8 m, 5.6 m y 7.5 m de solape) y comparten con él chaflanes de
empalme (`blend = 11.0 m`). El terreno exterior sigue a y = 12 y el punto más
bajo del complejo es y = −4.5 (centro de `principal`).

| Estrella | Bowl | Posición (x, z) |
| --- | --- | --- |
| 1 | inicio, pared alta | (8.5, 74.5) |
| 2 | inicio, pared alta (lado opuesto) | (-8.5, 57.8) |
| 3 | principal, pared norte-alta | (6.9, 17.8) |
| 4 | hondo, pared alta exterior | (-30.6, -23.6) |
| 5 | principal, pared oeste-alta | (-19.4, 1.4) |
| 6 | carving, pared alta exterior | (-31.7, 30.2) |
| 7 | resbaladizo, pared alta exterior | (42.1, 21.0) |
| 8 | **fuera de los bowls**, en el llano | (0.0, -34.0) |

La 8.ª está 9 m más allá del borde sur del bowl principal (z = -25), ya en el
terreno exterior. La salida está en (0, 85), 4 m al norte del borde de `inicio`.

---

## Pantalla 2 — Evergreen Flow

Inspirada en los skateparks de **Evergreen Skateparks**: hormigón orgánico de
formas fluidas que aquí está **completamente congelado**. Los bowls están
encadenados y se derraman unos en otros mediante transiciones muy amplias, sin
picos ni aristas. El cielo es de atardecer cálido, el terreno exterior es tierra
apisonada y el parque está rodeado de pinos low-poly; dentro de los bowls el
hielo es blanco y azulado, con sus pozas de hielo picado.

La física es **la misma que en Pools de hielo** (`icy: true`): poco agarre
lateral (`grip` 0.36–0.72), motor y frenos suaves y tracción trasera. La gracia
está en aprovechar la inercia y los chaflanes extra-anchos (`blend = 20.0 m`)
para dejarse caer de `entrada` a `serpentina`, cruzar `rinon` y `profundo`,
salir a los lóbulos y terminar en el llano.

Arrancas arriba, en el llano al norte de `entrada`, apuntando hacia su centro.

### Bowls (en `js/sim.js`, `LEVEL_DEFS[1].bowls`)

| Bowl | Centro (x, z) | R | Profundidad | grip | engine | brake | roll | vmax | Carácter |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| entrada | (0, 92) | 21 m | 6.2 m | 0.60 | 4.0 | 6 | 0.09 | 28 | bowl de salida, encadena con la serpentina |
| serpentina | (-11, 60) | 19 m | 5.4 m | 0.66 | 4.1 | 6.5 | 0.10 | 29 | transición suave y rápida |
| rinon | (10, 40) | 25 m | 7.5 m | 0.52 | 3.5 | 5.5 | 0.08 | 29 | bowl central con forma de riñón |
| profundo | (-8, 16) | 30 m | 10 m | 0.45 | 3.2 | 5 | 0.08 | 30 | el pool principal, hondo y amplio |
| lobulo-este | (26, 8) | 19 m | 6.0 m | 0.60 | 4.0 | 6 | 0.09 | 28 | lóbulo rápido hacia la cola |
| bolsillo-oeste | (-42, 0) | 18 m | 5.5 m | 0.36 | 2.8 | 4 | 0.07 | 27 | bolsillo exterior al oeste |
| cola | (30, -20) | 17 m | 4.8 m | 0.72 | 4.3 | 7 | 0.10 | 27 | cuenco final antes del llano |

Están todos encadenados y solapados: `entrada ↔ serpentina` (6.2 m),
`serpentina ↔ rinon` (15.0 m), `serpentina ↔ profundo` (4.9 m),
`rinon ↔ profundo` (25.0 m), `rinon ↔ lobulo-este` (8.2 m),
`profundo ↔ lobulo-este` (14.1 m), `profundo ↔ bolsillo-oeste` (10.4 m) y
`lobulo-este ↔ cola` (7.7 m). El chaflán es aún más ancho que en Pools de
hielo (`blend = 20.0 m`). Fuera de los bowls el terreno es firme
(`grip 9.0`, `engine 8.5`, `brake 12`, `vmax 14`).

| Estrella | Bowl | Posición (x, z) |
| --- | --- | --- |
| 1 | entrada, pared alta norte | (12.0, 101.6) |
| 2 | entrada, pared alta lado opuesto | (-12.0, 82.4) |
| 3 | serpentina, pared noroeste | (-23.4, 67.2) |
| 4 | profundo, pared oeste | (-29.4, 23.8) |
| 5 | bolsillo-oeste, pared exterior | (-51.8, -9.8) |
| 6 | rinon, pared noreste | (23.4, 53.4) |
| 7 | lobulo-este, pared noreste | (38.6, 15.4) |
| 8 | **fuera de los bowls**, en el llano | (30.0, -45.0) |

La 8.ª está 8 m al sur del borde de `cola` (z = -37), ya en el terreno exterior.

---

## Pantalla 3 — Saltos: La Espiral (salto desde la montaña)

Pantalla de saltos (`LEVEL_DEFS[2]`, id `saltos`, título `PANTALLA DE SALTOS`;
el botón del menú es `#playExp` → `startLevel('saltos')`). No tiene estrellas:
**el objetivo es caer lo más lejos posible por la ladera de la montaña**. El
récord es la **distancia horizontal** recorrida en el aire desde que el coche
despega de la rampa hasta que vuelve a tocar el suelo, y se guarda en su propio
ranking oficial (tabla `jump_scores`, top 10 por distancia; ver
[Ranking oficial](#ranking-oficial-supabase)).

**La idea**: toda la pista está en la **cumbre plana de una montaña procedural
sin niebla** rediseñada como pico alpino. Un *half-pipe* de hielo tipo bobsleigh
enrollado en espiral descendente baja girando 1,27 vueltas alrededor de una
meseta central, atraviesa tres **aceleradores** en el arco y **un último
acelerón dorado en la propia rampa**, y termina en **una sola rampa de salida
recta** con perfil convexo que acaba en un labio a ~63°. Al saltar, el coche
despliega **alitas de wingsuit**: planea un poco, gira mucho mejor con el
volante y se orienta como un planeador (morro en la dirección de vuelo,
balanceo al girar) mientras cae por la ladera.

### Montaña procedural (ver `mountainY`, `mountainColor`, `MOUNTAIN`)

- Cumbre plana de radio `topR = 50` m a altura `CFG.H = 12` (ahí están la
  espiral, la rampa y los banderines).
- **Perfil radial base (ladera tendida)**: para `d0 = r − topR > 0`,
  `y = CFG.H − slope·(d0 − sc·(1 − e^(−d0/sc)))` con `slope = 0.22` y
  `slopeScale sc = 55`: la pendiente arranca en 0 junto a la cumbre y tiende a
  0,22 sin llegar nunca a 0 (la montaña sigue bajando, pero cae menos que antes:
  así el planeador alcanza el suelo antes y los saltos no se eternizan).
- **Circo de vuelo** (sector de salida del kicker): `flightTh = −1.425 rad`
  (`θ = atan2(z, x)`, casi sur), `faceHalf = 0.98`, `faceEdge = 0.80`:
  `face = smooth01((faceHalf − |da|)/faceEdge)` vale 1 en el centro del sector
  y 0 fuera. La caída extra es
  `A(θ)·smooth01(d0/L(θ))` con `A = 16 + 18·face` (16 m en todo el borde de la
  cumbre y hasta 34 m en el circo; antes 34 y 72) y `L = 300 − 110·face` m; se
  aplica siempre (también con `face = 0`) para que no haya escalón en el borde
  del sector. En el eje del circo (sin aristas): r = 100 → ≈ 2; 150 → ≈ −18;
  200 → ≈ −40; 300 → ≈ −65; 600 → ≈ −131; 1000 → ≈ −219.
- **Aristas y surcos radiales**: dos familias de crestas que se retuercen con la
  distancia, `a1 = 2.5θ + 0.36·sin(2θ + 0.7) + 0.0009·r + 0.35` y
  `a2 = 4.5θ − 0.26·sin(3θ + 1.9) − 0.0012·r + 1.2`;
  `ρ = 0.78·(|cos(a1/2)|^1.55·2 − 1) + 0.22·(|cos(a2/2)|^1.35·2 − 1)` (crestas
  redondeadas para que la malla exterior no haga dientes de sierra) y
  `y += ρ · 70 · smooth01(d0/45) · (0.62 + 0.38·smooth01(d0/300)) · e^(−d0/1800) · (1 − 0.72·face)`.
  Dentro del circo quedan muy atenuadas (cara de nieve limpia para el salto).
- **Rugosidad**: `smooth01(d0/45) · (3.5 + 0.003·d0) · sin(0.047x + 0.036z + 1.1) · sin(0.041z − 0.031x + 0.6)`.
- **Cordilleras lejanas** (solo paisaje): `fr = smooth01((r − 1750)/950)`,
  `fade = 1 − 0.45·smooth01((r − 3500)/700)`,
  `pk = 0.60 + 0.22·sin(3θ + 0.7) + 0.14·sin(5θ + 2.1) + 0.09·sin(8θ + 0.4 + 0.0013r) + 0.05·sin(13θ + 1.3)`,
  `y += 1150 · fr · fade · pk`: sierras que cierran el horizonte.
- **Color por vértice** (`mountainColor`, colores lineales: el render los pasa a
  sRGB): se calcula la pendiente local (`e = 6` m) y unas manchas coherentes de
  ruido `n1`, `n2`; hay roca (`#070b11`) donde la pendiente supera un umbral
  `0.62 + 0.45·noise` (o en franjas desnudas de laderas medias), nieve
  (`#8493a6` → `#3c506b` en huecos) en el resto, valle oscuro (`#040910`) por
  debajo de `H − 640` m y perspectiva aérea (`#162a42`) que funde lo lejano
  (desde `r = 1100` hasta `3600`).
- **Mallas**: la malla fina (paso 0,5 m) cubre la espiral con `margin = 16` m
  (el borde del recuadro cae ya en la ladera y no se ve un cuadrado); alrededor
  va la malla exterior de montaña con hueco para la interior, con eje geométrico
  (`firstStep = 2.5` m × `grow = 1.12`) hasta `extent = ±4200` m. En el borde
  del hueco se muestrea a 0,5 m (empalme exacto) y ambas mallas usan el mismo
  material (`terrainRough = 0.55`, `terrainMetal = 0.04`) para que el empalme no
  se note. Sin niebla: `fogNear = 9000`, `fogFar = 15000`; sol desde el sur
  (`sunPos = [−35, 85, −70]`) para iluminar el circo de vuelo.
- `baseHeight(x, z)` devuelve `mountainY` en esta pantalla y `CFG.H` en el
  resto; `surfaceY = baseHeight − profundidad + spiralLift`. La cámara del menú
  para la montaña orbita a `D = 4.0·viewR`, altura `CFG.H + 92` (±14) y mira a
  `CFG.H − 12`.

### Espiral, rampa de salida y aceleradores

- **Espiral** (`spirals[0]`, `spiralDepth`): centro (0, 0), `R0 = 36`,
  `halfW = 7`, `sweep = 8.0 rad` (1,27 vueltas), `pitch = 3.125` m/rad
  (`rc(φ) = R0 − pitch·φ`; acaba en `rc0 = 11`). Sección en U
  (`u = (r − rc)/halfW`, `p = 1 − u²`, coping redondeado en `|u| > 0.76`).
  Fondo: `dStart = 6` (rampa de bajada `rampIn = 0.5`), bajada lineal hasta
  `dMax = 18` (y = −6 en el fondo). El fondo es constante hasta
  `φClimb ≈ 5.986 rad`; desde ahí empieza la **subida del labio**.
- **Subida del labio (perfil convexo)**: el centro de la superficie sigue
  `y_c(σ) = (H − dMax) + C·(σ/Σ)^ePow`, con `C = dMax + eLip = 18 + 8 = 26` m,
  `ePow = 3` y `lipSlope = 1.95` (≈ 63° en el labio) → `Σ = C·ePow/lipSlope =
  40` m. Los primeros `A = Σ − rampLen = 28.5` m de la subida van en el **arco**
  (de `φClimb ≈ 5.986` a `sweep`; el fondo del canal sube de 18 a
  `dEnd = 18 − 26·(28.5/40)³ = 8.60` m) y los `rampLen = 11.5` m últimos en la
  **rampa recta**. Como la pendiente crece siempre (0 → 0,99 en la unión → 1,95
  en el labio), el coche queda apretado contra la superficie: no hay crestas
  intermedias donde saltar ni despegues antes de tiempo.
- **UNA sola rampa de salida recta (kicker)**: en `φ = sweep` el canal continúa
  en línea recta con un marco **ortogonal** en `P0 = (−10.883, −1.6005)`:
  `E0 = (−0.9894, −0.1455)` radial hacia fuera y `T0 = (0.1455, −0.9894)`
  tangente verdadera (⊥ E0, hacia el sur). El plano de unión (`s = 0`) es el rayo
  radial del final de la espiral: el arco (φ ≤ sweep) queda entero detrás y la
  rampa (s ≥ 0) delante, sin solapes ni cuñas. `kickerLocal` da
  `s = (P − P0)·T0` y `u = (P − P0)·E0/halfW`; `kickerPoint` hace la conversión
  inversa (bandas y orillas).
  - Fondo en la rampa: `Dc(s) = dMax − C·((A + s)/Σ)^ePow + eLip·(s/rampLen)^ePow`
    (en `s = 0` vale `dEnd = 8.60` y en el labio 0).
  - Plataforma (`spiralLift`): `E(s) = eLip·(s/rampLen)^ePow` con `eLip = 8` m
    → **labio recto a y = 12 + 8 = 20 m**, cresta plana `topLen = 0.5` m y caída
    corta `dropLen = 0.5` m por detrás (la rampa completa mide 12,5 m y cabe
    entera en el ojo de la espiral; su lado exterior pasa a ~0,2 m del coping de
    la vuelta exterior sin pisarlo; opcionalmente `kickerOuterU` permite
    recortar el lado exterior con `taperFrom`/`taperTo`, pero no hace falta).
  - Plataforma ancha (`kickerEdge`): vale 1 en `|u| ≤ 0.90` (12,6 m de los 14 m)
    y baja a 0 en `|u| = 1`: quien llegue surfando la pared exterior sube con la
    rampa y, ya arriba, el borde exterior forma una pared que lo devuelve al
    centro.
  - Al despegar, `T0` apunta al sur: el coche sale por encima de la vuelta
    exterior y fuera de la cumbre.
- **Aceleradores** (`boosts`): bandas luminosas (malla aditiva que cruza el canal
  y late) con empujón hacia delante al pasar (`updateBoosts`, cooldown 2 s por
  banda):
  - tres en el arco, en φ = 2.15, 4.1 y 5.9, de **11, 12 y 13 m/s** (turquesa,
    `¡ACELERÓN!`, zona de disparo ±0,06 rad);
  - **el último, en la propia rampa**: `s = 3.0` m (banda **dorada** más ancha,
    ±0,8 m, que late más rápido), **+14 m/s** y aviso `¡ÚLTIMO ACELERÓN!`.
    Dispara en `|s − 3| ≤ 3` (de s = 0 a 6) si el coche pasa hacia delante
    (`vel·T0 > 1`) aunque vaya dando un saltito sobre la superficie (vale si
    está en el suelo o a menos de 2,5 m de ella).

### Wingsuit al volar (solo esta pantalla: `wingsuit: true`)

- **Cuándo se activan (por altura absoluta)**: en cuanto el coche está en el
  aire a la **altura del final de la rampa + un poco**: labio
  `jumpBaseY() = CFG.H + eLip = 20` m más `JUMP_START_MARGIN = 0,2` m → con
  `car.pos.y ≥ 20,2` m, `updateJumpState` pone `game.airFromKicker = true` y el
  coche **empieza a volar** (se despliegan las alas —física y visuales—, los
  contadores y el salto). No depende de dónde despegó exactamente (antes se
  miraba que el punto de salida estuviera sobre la rampa y a veces fallaba si
  se salía un poco antes o después); si el coche se queda un poco por debajo al
  primer frame, en cuanto sube a 20,2 m empieza a volar. Los saltitos dentro del
  canal (mucho más bajos que el labio) no la cumplen y no activan las alas
  (caída libre normal).
- **Alitas**: dos triángulos finos rojo-anaranjados (`#ff6a4a`) a los lados del
  coche, como una membrana de wingsuit entre la parte delantera y la trasera
  con la punta hacia fuera y retrasada (`anclajes x = ±0,98, z = 1,45 / −1,45`;
  punta `x = ±2,6, z = −0,85`). Ocultas siempre salvo al volar tras el salto; la
  punta se flexiona un poco con el balanceo (`rotation.z = ±bank·0,25`).
- **Modelo de planeador** (en `stepPhysics`, bloque `wingsOn`):
  - **resistencia**: `V ← V − kD·V²·dt` con `kD` base `WING_DRAG = 0.0086` (velocidad
    de equilibrio en planeo neutro ≈ 29 m/s). Al levantar el morro por encima
    del planeo neutro se añade resistencia inducida (`kD × (1 + 3,0·flare)`):
    levantar el morro frena mucho y lleva a la pérdida.
  - **pérdida (stall)**: si la **flyspeed** (V) baja de `WING_STALL_V = 13 m/s`
    (**47 km/h**) las alas dejan de sustentar: `car.stalled = true`, no se puede
    girar la trayectoria ni encabritar (el cabeceo se va a −69°, solo gravedad y
    resistencia turbulenta ×1,6) y el coche cae en picado. Se recupera al superar
    `13 × WING_RECOVER = 16,9 m/s`; la autoridad de giro depende de la velocidad:
    `q = clamp((V − 13)/(22 − 13), 0,1, 1,05)` (cerca del stall las alas apenas
    responden), y el giro máximo es `WING_GLIDE_ROT·q = 1,9·q rad/s`.
  - **senda de planeo y cabeceo (pitch)**: tras el ápice (`vy ≤ 1 m/s`) y sin
    pérdida, la dirección de la velocidad gira hacia la senda objetivo — rumbo
    horizontal del coche (`airFwd`) con el ángulo `car.pitch` — a `1,9·q rad/s`.
    El cabeceo **se controla con acelerar / frenar**:
    - **acelerar** (`W` / `↑` / botón **GAS** en móvil): morro abajo hasta
      `WING_PITCH_DIVE = 1,0 rad` (**−57°**, picado: se gana velocidad);
    - **frenar** (`S` / `↓`) o **derrapar** (`Espacio` / botón **DERRAPE** en
      móvil): morro arriba hasta `WING_PITCH_UP = 0,16 rad` (**+9,2°**, flare:
      frena y acorta el salto, con resistencia inducida);
    - sin tocar nada: planeo neutro `WING_GLIDE_ANG = 0,62 rad` (**−35,5°**,
      relación ≈ 1,4:1: las alas son de papel, no un parapente).
    `car.pitch` se suaviza hacia el objetivo a `WING_PITCH_RATE = 4 /s`. La
    gravedad sigue actuando (frena al subir, acelera al bajar) y el coche
    cabecea con la trayectoria (morro abajo en picado, arriba en flare).
  - **giro**: en el aire el volante gira el rumbo más vivo que sin alas
    (`CFG.AIR_STEER_WING = 3,3 rad/s` frente a 2,6); la trayectoria sigue a la
    senda de planeo a `1,9·q rad/s` (q según la velocidad).
  - **yaw y pitch de planeador**: la orientación sale de la velocidad: morro
    `F = normalize(vel)` (el coche cabecea con la trayectoria: morro arriba al
    subir, ~−29° en planeo), derecha `R = F × (0,1,0)`, arriba `U = R × F`, y
    balanceo `bank → steer·0,55 rad` (suavizado). `car.normal` es ese "arriba"
    balanceado y `car.yaw` el rumbo horizontal equivalente. Con alas activas no
    se aplica la alineación con el suelo de abajo; al aterrizar se vuelve a la
    normal del terreno y `bank = 0`.

### Modo salto, récord de distancia y contadores

- **Récord = distancia horizontal** (`jumpMin = 15` m): al despegar
  (`updateJumpState`) se guarda el punto de salida `(airX, airZ)` y se marca
  `airFromKicker` cuando el coche, ya en el aire, alcanza `jumpBaseY() + 0,2 =
  20,2` m (altura del labio + un poco: empieza a volar). Mientras vuela se
  acumulan `currentDist` (distancia horizontal desde el despegue) y
  `currentJump` (altura sobre el labio, `jumpBaseY = CFG.H + eLip = 20`). Al
  **tocar el suelo**, si `airFromKicker` está activo y la distancia es
  **≥ 15 m**, el salto cuenta: `lastJump` = distancia, `lastHeight` = altura
  máxima; si supera `bestJump` se actualiza el récord de la sesión y sale el
  panel con `¡SALTO VÁLIDO!` o `¡NUEVO RÉCORD!`, `DISTANCIA DEL SALTO` y
  REINICIAR / MENÚ.
- **Contadores verdes semitransparentes** (`opacity: 0.72`), junto al coche
  desde que despega de la rampa hasta que aterriza: `#jumpDistTag`
  (**DISTANCIA**) encima del coche con un triangulito hacia abajo, y
  `#jumpHeightTag` (**ALTURA**) a la derecha con un triangulito hacia la
  izquierda.
- **HUD**: velocidad (km/h, la caja normal de siempre: también marca la
  velocidad real del coche durante el vuelo; **no** hay contador aparte de
  «km/h aire»), **dist. (m)** en curso y **récord (m)** de la sesión (récord de
  distancia; no se borra al reiniciar, sí al recargar). La **pérdida (stall)**
  se avisa con el aviso central **`¡STALL!`** una vez por pérdida (al entrar en
  pérdida con las alas desplegadas; `game.stallToasted`), sin caja en el HUD.
- **Ranking de saltos** (tabla `jump_scores` de Supabase, ver
  [Ranking oficial](#ranking-oficial-supabase)): al aterrizar un salto válido el
  panel muestra `DISTANCIA DEL SALTO`, pide el nombre y lo guarda con la
  distancia (m, 1 decimal) y la altura máxima; a la derecha sale el **top 10 por
  mayor distancia** (columna `DISTANCIA`, fila recién guardada resaltada) y el
  puesto oficial al guardar. El modal ★ VER RANKING del menú tiene una tercera
  columna `SALTOS` con ese top 10. Si la tabla `jump_scores` aún no existe, el
  panel avisa «la tabla no existe: ejecuta supabase/schema.sql en Supabase» y el
  resto de rankings (Pools de hielo y Evergreen Flow) siguen funcionando igual.
- **Resto**: hielo en el canal (`grip 0.55`, `engine 4.0`, `brake 6`,
  `roll 0.07`, `drag 0.0009`, `vmax 31`, sin poza); fuera de la espiral la
  cumbre y la montaña son firmes. Grind en el coping de las dos orillas, huellas
  de derrape normales, radar con las dos orillas de la espiral y las de la rampa.
  En esta pantalla no se anuncia `¡FUERA!` al salir de la espiral.
- **Salida**: `(9, 36)` en la cumbre, 9 m al este de la boca, mirando al oeste
  (`startYaw ≈ −1.657`; `reset()` usa `CFG.START_YAW`).
- **Ambiente**: noche azul, cumbre nevada con la espiral de hielo, pico con
  aristas, circo de vuelo, roca y cordilleras lejanas, 40 banderines.

Comprobado con Chromium headless:

- **Perfil de la salida** (eje del canal): en el arco, y = −6,0 en φ = 6,0 →
  −4,4 en φ = 7,0 → −0,5 en φ = 7,6 → 3,4 en la unión (φ = 8,0); en la rampa,
  3,4 → 20,0 en el labio (s = 11,5) con pendientes crecientes 0,07 → 0,49 →
  1,18 → 1,69 → 2,03 (≈ 64°). Las líneas `u = 0,85` (pared exterior) y
  `u = −0,5` suben de forma continua hasta 20 m: no hay saltos ni escalones.
- **Rampa recta desde el centro** (coche colocado en s = −2, u = 0 con 26–30
  m/s y gas): dispara `¡ÚLTIMO ACELERÓN!` en s ≈ 0,2–0,5 (+14 m/s), despega en
  el labio (s ≈ 11,6–11,8, y ≈ 20,4, `airFromKicker = true`) a 78–87 km/h y
  aterriza a 35–45 m con `¡SALTO VÁLIDO!`.
- **Empezar a volar por altura** (`y ≥ 20,2` m): un saltito dentro del canal
  (φ = 3,4; altura máxima 2,5 m) no activa las alas (`airFromKicker = false`, no
  cuenta salto); en cambio desde la rampa (s = 2, u = 0, 24 m/s y gas) despega a
  y = 20,6 → `airFromKicker = true`, alas desplegadas, y aterriza a 32,1 m con
  `¡NUEVO RÉCORD!`.
- **Vuelo real desde el labio** (lanzado en y = 20,4 a 63°, sin tocar nada en el
  aire; la montaña tendida y el planeo más corto hacen que siempre se aterrice):

  | Velocidad de salida | Planeo neutro | Con flare (S si V > 17,5 m/s) |
  | --- | --- | --- |
  | 41 m/s (148 km/h) | 187,4 m en 11,7 s | 94,8 m en 8,1 s |
  | 33 m/s (119 km/h) | 102,8 m en 7,7 s | 75,2 m en 6,9 s |
  | 25 m/s (90 km/h) | 75,2 m en 6,7 s | 33,1 m en 4,2 s |

  Es decir: con el lanzamiento empinado de la rampa lo que más lejos llega es
  **no tocar nada** (planeo neutro); cualquier flare frena y acorta el salto.
  Ya no hay vuelos de 18 s ni saltos de 280–660 m: el máximo ronda 190 m y 12 s.
- **Wingsuit / flyspeed / pérdida** (caída de 120 m desde y = 300 con v = 25
  m/s; distancia horizontal recorrida):

  | Estrategia | Distancia | Relación | Mín. flyspeed | Pérdidas |
  | --- | --- | --- | --- | --- |
  | Neutro (sin tocar nada) | 172 m | 1,43:1 | 88 km/h | 0 |
  | Flare cuando V > 20 m/s | 219 m | 1,82:1 | 65 km/h | 0 |
  | Flare cuando V > 17,5 m/s | **239 m** | **1,99:1** | 56 km/h | 0 |
  | **S / DERRAPE mantenido** | **135 m** | 1,13:1 | 46 km/h | 1 (+STALL) |
  | **W mantenido** (picado) | 83 m | 0,70:1 | 88 km/h | 0 |

  Es decir: levantar el morro todo el rato **no** llega más lejos que el planeo
  neutro (entra en pérdida) y picar todo el rato es mucho peor. En una caída con
  velocidad inicial alta (25 m/s) dosificar el flare por encima de la velocidad
  de pérdida alarga algo el planeo; en el salto real desde la rampa (que sale
  muy empinado y con menos velocidad horizontal) el flare siempre acorta.
- HUD en vuelo: solo tres cajas (`km/h` normal, `dist. (m)` y `récord (m)`); la
  antigua caja `km/h aire` ya no existe. En pérdida (probado con V = 12 m/s en
  el aire) sale el aviso central `¡STALL!` una vez (`stallToasted = true`) y la
  caja normal de velocidad marca 52 km/h.
- Botón de música: `#muteBtn` (♫) junto a ☰ y ↻; al pulsarlo `music.muted` pasa
  a `true`, la clase `music-off` y `aria-pressed="true"` se aplican y
  `localStorage.nff_music_muted = '1'`; al recargar la página sigue silenciada;
  al pulsar otra vez vuelve `muted = false` y `'0'`.
- Las tres pantallas cargan sin errores (Pools de hielo y Evergreen Flow siguen
  intactos; la pantalla de saltos tarda ~0,6 s en construir la montaña).
- **Ranking de saltos** (probado con la API simulada en el navegador): el panel
  carga el top 10 por `distance_m` descendente con la columna `DISTANCIA`, al
  guardar «Asier · 186,6 m» responde «¡Guardado! Tu salto (186.6 m) entra en el
  ranking oficial en el puesto #2 de PANTALLA DE SALTOS.» y la fila sale
  resaltada; el modal ★ VER RANKING muestra la tercera columna `SALTOS`. Los
  rankings reales de `scores` (POOLS DE HIELO y EVERGREEN FLOW) siguen cargando
  y guardándose igual.

---

## Ranking oficial (Supabase)

Hay **dos tablas** en Supabase, una por tipo de marca:

- `scores` — **POOLS DE HIELO** (`level = 'ice'`) y **EVERGREEN FLOW**
  (`'evergreen'`): `(id, created_at, name, level, time_ms, stars)`. Al coger las 8
  estrellas, el panel de victoria pide el nombre (1–16 caracteres; se recuerda el
  último usado en `localStorage`) y guarda el tiempo en milisegundos. A la derecha
  se muestra el **top 10 de esa pantalla** ordenado por `time_ms` ascendente (en
  empates, el más antiguo primero) y se resalta la fila recién guardada; tras
  guardar se indica el **puesto oficial** dentro de esa pantalla, aunque quede
  fuera del top 10.
- `jump_scores` — **SALTOS** (La Espiral): `(id, created_at, name, distance_m,
  height_m)`. Al aterrizar un salto válido el panel muestra `DISTANCIA DEL SALTO`
  y pide el nombre; se guarda la distancia horizontal en metros con 1 decimal
  (`distance_m`, entre 15 y 5000) y la altura máxima (`height_m`). El **top 10**
  va ordenado por `distance_m` **descendente** (en empates, el más antiguo
  primero), la columna del panel pasa a llamarse `DISTANCIA` y el puesto oficial
  se calcula contando los saltos con distancia ≥ a la tuya.

El juego habla con Supabase por su **API REST** (`/rest/v1/...`) usando `fetch`
directamente, sin SDK ni dependencias: no hay que instalar nada.

El ranking también se puede consultar **sin jugar** desde el botón
**★ VER RANKING** de la pantalla inicial: modal `#rankBoard` con **tres columnas**
(POOLS DE HIELO y EVERGREEN FLOW por tiempo; SALTOS por distancia), alimentadas
por `loadBoardLevel('ice' | 'evergreen' | 'saltos')`.

### Activar el ranking de SALTOS (sin borrar los rankings anteriores)

La tabla `scores` (los tiempos que ya tengas de Pools de hielo y Evergreen Flow)
**no se toca**: el ranking de saltos vive en una tabla aparte, `jump_scores`.
Para activarlo:

1. Entra en tu proyecto de Supabase y abre **SQL Editor → New query**.
2. Pega el contenido **actualizado** de [`supabase/schema.sql`](supabase/schema.sql)
   (también está abajo) y pulsa **Run**. El script es **no destructivo**: no tiene
   ningún `DROP TABLE` ni `DELETE`; usa `create table if not exists` /
   `create index if not exists` y (re)define las políticas. Si `scores` ya existe
   con sus rankings, se queda exactamente igual (mismos datos) y solo se crea la
   tabla nueva `jump_scores` con su índice y sus dos políticas RLS.
3. Comprueba en **Table Editor** que están las dos tablas: `scores` (con sus filas
   de siempre) y `jump_scores` (vacía al principio), y en **Policies** que
   `jump_scores` tiene `jump_scores_public_select` y `jump_scores_public_insert`.
4. En `js/ranking-config.js` ya está `jumpTable: 'jump_scores'` (junto a
   `table: 'scores'`, la URL y la clave). No hay que cambiar nada más.
5. Guarda y recarga `index.html` con `Ctrl+F5`. Haz un salto válido, escribe tu
   nombre, pulsa **GUARDAR** y mira el resultado en **Table Editor →
   `jump_scores`** y en ★ VER RANKING.

Mientras la tabla `jump_scores` no exista, el panel de SALTOS muestra «No se pudo
cargar el ranking: la tabla no existe: ejecuta supabase/schema.sql en Supabase.» y
al guardar «No se pudo guardar: la tabla no existe: …»; en cuanto se ejecuta el SQL
funciona sin más cambios.

### Pasos en Supabase (una sola vez)

1. Entra en tu proyecto de Supabase y abre **SQL Editor → New query**.
2. Pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) (también
   está abajo) y pulsa **Run**. Debe terminar con `Success`.
3. Comprueba en **Table Editor** que aparecen las tablas `scores` y `jump_scores`
   y en **Authentication → Policies** (o **Database → Policies**) que hay dos
   políticas sobre cada una: `scores_public_select` / `scores_public_insert` y
   `jump_scores_public_select` / `jump_scores_public_insert`, con RLS activado.
4. Copia los datos de conexión en **Project Settings (engranaje) → API**
   (en las versiones nuevas del panel: **Data API** para la URL y **API Keys**
   para la clave):
   - **Project URL**: `https://<algo>.supabase.co`
   - **Publishable key** (`sb_publishable_...`) o, si no la ves, la legacy
     **anon public** (`eyJhbGciOi...`).
   - **Nunca** uses la clave `service_role` / secreta en el navegador.
5. Abre `js/ranking-config.js` y pega ambos valores:
   ```js
   window.RANKING_CONFIG = {
     url: 'https://<algo>.supabase.co',
     anonKey: 'sb_publishable_...',
     table: 'scores',
     jumpTable: 'jump_scores',
   };
   ```
6. Guarda y recarga `index.html` con `Ctrl+F5`. Termina una pantalla, escribe tu
   nombre, pulsa **GUARDAR** y mira el resultado en **Table Editor**.

Si el proyecto lleva tiempo parado, Supabase (plan gratuito) lo pausa: hay que
pulsar **Restore** en el panel del proyecto antes de jugar.

### SQL de las tablas y políticas

```sql
-- 1) HIELO: scores (POOLS DE HIELO y EVERGREEN FLOW) — top 10 por menor tiempo
create table if not exists public.scores (
  id         bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  name       text        not null check (char_length(name) between 1 and 16),
  level      text        not null check (level in ('ice', 'evergreen')),
  time_ms    integer     not null check (time_ms between 500 and 86400000),
  stars      smallint    not null default 8 check (stars between 0 and 8)
);

create index if not exists scores_level_time_idx
  on public.scores (level, time_ms asc, created_at asc);

alter table public.scores enable row level security;

drop policy if exists "scores_public_select" on public.scores;
create policy "scores_public_select"
  on public.scores for select to anon, authenticated using (true);

drop policy if exists "scores_public_insert" on public.scores;
create policy "scores_public_insert"
  on public.scores for insert to anon, authenticated with check (true);

grant select, insert on table public.scores to anon, authenticated;
grant usage, select on sequence public.scores_id_seq to anon, authenticated;

-- 2) SALTOS: jump_scores — top 10 por mayor distancia (tabla aparte, no toca scores)
create table if not exists public.jump_scores (
  id         bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  name       text          not null check (char_length(name) between 1 and 16),
  distance_m numeric(7,1)  not null check (distance_m >= 15 and distance_m <= 5000),
  height_m   numeric(6,1)  not null default 0 check (height_m >= 0)
);

create index if not exists jump_scores_distance_idx
  on public.jump_scores (distance_m desc, created_at asc);

alter table public.jump_scores enable row level security;

drop policy if exists "jump_scores_public_select" on public.jump_scores;
create policy "jump_scores_public_select"
  on public.jump_scores for select to anon, authenticated using (true);

drop policy if exists "jump_scores_public_insert" on public.jump_scores;
create policy "jump_scores_public_insert"
  on public.jump_scores for insert to anon, authenticated with check (true);

grant select, insert on table public.jump_scores to anon, authenticated;
grant usage, select on sequence public.jump_scores_id_seq to anon, authenticated;

-- 3) BUZÓN: suggestions — enviar sugerencias sí, leerlas no (solo panel Supabase)
create table if not exists public.suggestions (
  id         bigint generated by default as identity primary key,
  created_at timestamptz not null default now(),
  name       text        not null default '' check (char_length(name) <= 24),
  message    text        not null check (char_length(message) between 1 and 1000)
);

create index if not exists suggestions_created_idx
  on public.suggestions (created_at desc);

alter table public.suggestions enable row level security;

drop policy if exists "suggestions_public_insert" on public.suggestions;
create policy "suggestions_public_insert"
  on public.suggestions for insert to anon, authenticated with check (true);

grant insert on table public.suggestions to anon, authenticated;
grant usage, select on sequence public.suggestions_id_seq to anon, authenticated;
```

Notas:

- **El script no borra nada**: se puede repetir sin perder rankings. No hay
  `drop table` ni `delete` en ninguna parte; `create table if not exists` no hace
  nada si la tabla ya existe (conserva sus filas) y los `drop policy if exists`
  solo sustituyen la política por una idéntica. Ejecútalo sin miedo sobre tu base
  de datos actual: los tiempos de `scores` siguen ahí.
- La clave pública (publishable/anon) está hecha para ir en el navegador; con RLS
  activado solo permite **leer e insertar** en `scores` y `jump_scores`, e
  **insertar (no leer)** en `suggestions`. No hay políticas de `update` ni
  `delete`: desde el juego nadie puede modificar ni borrar marcas ni mensajes.
- Los nombres se pintan con `textContent`, así que no pueden inyectar HTML.
- Al ser tablas públicas y sin login, alguien con la clave podría insertar marcas
  "a mano" desde fuera del juego. Para amigos vale; si algún día quieres anticheat
  de verdad habría que validar la carrera en una Edge Function.
- Errores habituales que muestra el panel: `permisos denegados` (faltan políticas
  RLS o se pegó mal la clave), `la tabla no existe` (no se ejecutó el SQL; en
  SALTOS suele ser que falta la parte nueva de `jump_scores` y en el buzón la de
  `suggestions`) y `sin conexión con Supabase` (internet o proyecto pausado).

## Buzón de sugerencias

En la pantalla inicial, debajo de **★ VER RANKING**, el botón **«¿A QUÉ QUIERES
JUGAR MAÑANA?»** abre un buzón para que cualquiera mande ideas sin salir del
juego:

- **Textos**: título «¿A QUÉ QUIERES JUGAR MAÑANA?» y la frase «Envía tus
  sugerencias de mejora, ideas de nuevos juegos y quéjate de los bugs.».
- **Formulario**: nombre opcional (máx. 24 caracteres; se rellena solo con el
  último nombre usado en el ranking), mensaje obligatorio (máx. 1000 caracteres,
  contador `n/1000`) y botón **ENVIAR**.
- **Envío**: `POST` a Supabase `/rest/v1/suggestions` con `{ name, message }` y
  `Prefer: return=minimal` (no devuelve la fila). Al terminar muestra «¡Enviado!
  Muchas gracias: lo leeré en Supabase.» y el botón pasa a `ENVIADO ✓`; al
  escribir otro mensaje se reactiva.
- **Tabla `suggestions`**: `(id, created_at, name, message)` con
  `char_length(name) <= 24` y `char_length(message) between 1 and 1000`.
- **Privacidad**: la tabla tiene RLS activado y **solo** una política de
  `INSERT` para `anon` (`suggestions_public_insert`); no hay política ni
  `grant` de `SELECT`/`UPDATE`/`DELETE`. Es decir, desde el juego (o con la
  clave pública) **se puede enviar pero no leer** lo que han mandado los demás.
- **Cómo leerlas**: entra en tu proyecto de Supabase → **Table Editor →
  `suggestions`** (o SQL Editor: `select created_at, name, message from
  public.suggestions order by created_at desc;`). El panel de Supabase usa la
  clave de servicio del propietario, así que tú sí las ves todas. Para borrar
  spam, selecciona la fila y pulsa la papelera (o `delete from
  public.suggestions where id = ...;` desde el SQL Editor).
- **Activarlo**: el mismo `supabase/schema.sql` actualizado crea la tabla
  `suggestions` (sección 3) sin tocar `scores` ni `jump_scores`. Mientras no se
  ejecute, el buzón avisa «No se pudo enviar: la tabla no existe: ejecuta
  supabase/schema.sql en Supabase.». En `js/ranking-config.js` ya está
  `suggestTable: 'suggestions'`.

## Cómo está hecho

La superficie de cada nivel es un **heightfield** `y = H - D(x, z)` generado a
partir de la definición de sus bowls:

- La profundidad cruda de cada bowl es la de un paraboloide,
  `d_i = H_i·(1 - r_i²/R_i²)`, con el último 14 % del radio redondeado
  (*coping* del bowl) hasta cero.
- La profundidad total `D` es la **unión suave** de todos los bowls: se combinan
  con un máximo suave (`smaxDepth`) de ancho `CFG.BLEND` (11 m en Pools de
  hielo, 20 m en Evergreen Flow). Donde dos bowls se cruzan, la cresta que
  formaría un pico se rebaja y se redondea en un **chaflán de empalme** ancho
  que los une como en un pool de skate. Las propiedades de superficie (agarre,
  motor, freno, color, poza...) se mezclan proporcionalmente a la profundidad de
  cada bowl.
- La malla visual del terreno se muestrea cada 0.5 m dentro de un rectángulo que
  cubre todos los bowls con 10 m de margen; alrededor se prolonga con cuatro
  losas planas a la altura `H`, de modo que el terreno exterior nunca tapa los
  cuencos. Las normales de la física salen del gradiente numérico del mismo
  heightfield, así que coche, marcas, radar y dibujo coinciden.
- La salida está en el llano, 4 m al norte del borde del bowl de salida, a la
  altura `H` y con el rumbo mirando al sur (hacia el centro del bowl). El radar
  incluye la salida en su encuadre.

Física del coche:

- La gravedad tira hacia abajo; cada paso se elimina la componente de velocidad
  que entra en la superficie (la fuerza normal de la pared o del chaflán).
- El motor empuja proyectado sobre la superficie, con la velocidad máxima de la
  superficie que pisa. **Multiplicadores globales** (`CFG.SPEED_MUL = 1.5` y
  `CFG.BRAKE_MUL = 1.25`): motor, punta y frenos se escalan en todas las
  superficies de las dos pantallas; además el giro es algo más vivo y pierde
  menos con la velocidad (`1.7 / (1 + 0.022·v)`). En llano y con `vmax` 30 se
  pasa de ~91 a ~128 km/h; fuera de los bowls, de ~48 a ~73 km/h.
- **Alineación en el aire**: mientras el coche no toca el suelo, su vector
  "arriba" (`car.normal`) no se queda congelado con el de la pared de la que
  saltó, sino que se interpola poco a poco hacia la normal de la superficie que
  tiene justo debajo en ese momento:
  `car.normal.lerp(normalBajoElCoche, 1 − e^(−2.2·dt))`. La constante
  `CFG.AIR_ALIGN = 2.2 /s` da ~67 % de alineación en 0.5 s y ~89 % en 1 s; al
  saltar de un bowl a otro el coche se va adaptando y llega paralelo a la pared
  o rampa de destino. Solo afecta a la orientación (la física de partícula y el
  rumbo no cambian) y al tocar suelo se fija exactamente a la normal del
  heightfield.
- **Marcha atrás (solo en el llano)**: cuando el coche está **fuera de los
  bowls** (`!inCrater`), rueda claramente hacia atrás (`car.vLong < -1`) y sin
  deslizar de lado (`|vLat| < 1.3`; el derrape con freno de mano en el llano
  queda fuera), el sentido del giro se invierte como en un
  coche real: con el volante a la derecha el culo se va a la derecha y el morro
  gira a la izquierda (el rumbo sube en vez de bajar). **Dentro de los bowls
  nunca se invierte**: orbitando en la pared (los 360) o derrapando en hielo el
  coche va de lado y su `vLong` suele ser negativo; ahí el volante gira siempre
  en el mismo sentido que yendo hacia delante, igual que antes de añadir la
  marcha atrás. Las ruedas delanteras siguen girando visualmente hacia el lado
  que marca el volante. En el aire tampoco se invierte nada: izquierda/derecha
  gira siempre sobre el eje vertical del coche en el sentido de siempre.
- **Control en el aire**: mientras el coche vuela, izquierda/derecha (`A`/`D`,
  flechas o ◀ ▶ en táctil) lo hace girar **sobre su propio eje vertical**
  (`car.normal`) a `CFG.AIR_STEER = 2.6 rad/s` (~150°/s), sin depender apenas
  de la velocidad (antes se multiplicaba el giro normal por 0.25 y en la
  práctica no se podía corregir el salto). Para que el giro sea exacto aunque
  el coche esté inclinado, en el aire se mantiene un vector "adelante" real
  (`car.airFwd`, tangente al plano del coche y re-proyectado cuando cambia la
  normal) que se rota con un cuaternión alrededor de `car.normal`; después se
  deriva `car.yaw` como el rumbo horizontal cuya proyección sobre ese plano da
  exactamente `airFwd`:
  `atan2(ny·F.x − F.y·n.x, ny·F.z − F.y·n.z)`. Al aterrizar, la física de suelo
  usa ese mismo rumbo, así que no hay salto de orientación. Comprobado con
  three.js: 74.48° girados en 0.5 s con error 0.00° tanto en plano como en
  paredes inclinadas 53–57°.
- **En los dos niveles todos los bowls son de hielo** (`icy: true`) y el agarre
  lateral es mínimo (0.30–0.75): el coche gira el morro pero la inercia sigue
  llevándolo hacia donde iba (derrape). Solo la restricción de la pared y la
  fuerza centrípeta permiten orbitar y subir.
- Cada bowl tiene una **poza** de agua/nieve fundida en su centro
  (`r < 0.39·R`) que añade arrastre cuadrático extra (`slushK`) a quien la cruza
  y se ve como hielo picado blanco.
- **Tracción trasera**: el motor empuja desde el eje trasero. Sobre hielo, con
  gas el tren trasero suelta agarre lateral (sobreviraje), el morro gira algo
  más vivo y las ruedas traseras patinan. Las delanteras solo giran y las
  traseras son las que traccionan.
- **Marcas de neumático temporales**: al derrapar (deslizamiento lateral o freno
  de mano) las 4 ruedas dejan estela sobre el suelo; al acelerar sobre hielo las
  traseras marcan aunque vayas recto. Se dibujan como segmentos pegados a la
  superficie (adaptados a la curva y a los chaflanes) y se desvanecen en ~7 s.
- **Estrellitas de grind**: si derrapas (mismo criterio: deslizamiento lateral,
  freno de mano o ruedas traseras patinando con gas) por encima del **coping**
  (banda redondeada del borde de cada bowl, el último 14 % del radio, con más
  fuerza hacia el 93 %) o de la **cresta del chaflán de empalme** entre dos
  bowls (donde `smaxDepth` levanta el suelo respecto a la profundidad cruda),
  las **ruedas traseras** sueltan estrellas doradas de 5 puntas hacia atrás y
  hacia arriba, como un grind imaginario. Se dibujan con un `THREE.Points`
  aditivo (pool de 180, textura de estrella generada en canvas), hacen saltitos
  sobre la superficie, parpadean y se apagan en ~0,4–0,8 s. La tasa sale de
  `(24 + 78·derrape) · zona · velocidad` estrellas/s; con el coche en el centro
  de un bowl o en el llano (zona = 0) no salen. Se limpian al reiniciar.
  Umbrales (`GRIND_MIN_SPEED`, `GRIND_MIN_DRIFT`, `GRIND_MIN_ZONE`): hace falta
  más de 5 m/s (18 km/h), un derrape ≥ 0.35 (≈ 2.3 m/s de deslizamiento lateral,
  freno de mano o patinaje fuerte de las traseras) y una zona ≥ 0.3
  (t ≈ 10–90 % de la banda de coping, o donde el empalme levanta al menos el
  30 % de su altura máxima). Antes bastaba 3.5 m/s, 0.12 y 0.12.
- El coche se dibuja a **escala 3/5** (`CAR_SCALE = 0.6`), incluidas las
  posiciones de las ruedas para las marcas; la física de partícula no cambia.
- Se considera "fuera" cuando el coche, tras haber bajado a más de 2.5 m de
  profundidad en algún bowl, vuelve a estar sobre terreno llano (`D < 0.2 m`).

El **cambio de pantalla** reconstruye el mundo (`buildWorld`): configura cielo,
niebla, luces, terreno, losas, banderines (44 en Pools de hielo, 52 en
Evergreen), pozas o pinos (64 pinos en Evergreen), estrellas y el encuadre del
radar para el nivel elegido, y libera la geometría y materiales anteriores.
Todo se integra a paso fijo (240 Hz) y se renderiza con `THREE` (r149).

Entrada: teclado (`keys` es un `Set` de códigos) y, en táctil, botones en
pantalla que añaden/quitan esos mismos códigos con *Pointer Events* y captura
de puntero (por eso se pueden pulsar a la vez y no se quedan "pegados" al salir
el panel de victoria, que además limpia la entrada). `fitCamera()` ajusta
`aspect` y `fov` (62° apaisado, hasta 88° en vertical) y se llama al redimensionar
y al girar el dispositivo.

## Archivos

- `index.html` — pantalla inicial (Need for Flow), HUD, panel de victoria con formulario de nombre y ranking, y el elemento `<audio>` de la música.
- `style.css` — estilos del menú, HUD, panel de victoria y ranking.
- `js/sim.js` — niveles, bowls, heightfield, física, escena, coche, marcas, estrellas, ranking, música, cámara y bucle.
- `assets/usurbilgo-txoriak.mp3` — canción «Usurbilgo Txorien Libertadea» (bucle mientras se juega).
- `js/ranking-config.js` — URL y clave pública de Supabase (rellenar tras crear la tabla).
- `supabase/schema.sql` — tabla `scores`, índice y políticas RLS para pegar en el SQL Editor.
- `lib/three.min.js` — three.js r149 (copia local).
