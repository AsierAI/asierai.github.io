# Blob Territory (prototipo v0.7)

Eres un blob que se expande sobre un mapa de relieve. El terreno define la dificultad:
los **valles** se conquistan rápido, las **montañas** cuestan mucho más. Compites contra
**1 a 8 rivales (IA)** por controlar el **60 % de la tierra jugable**.

## Novedades de la v0.7: mapas nuevos, ×8, hasta 8 rivales y marcador único

- **Mapas**: se eliminan Gipuzkoa y Euskadi. Quedan **Aleatorio** (procedural) y cuatro mapas
  reales: **Europa**, **Américas**, **África** y **Asia**.

  | Mapa | Celdas jugables | Notas |
  |---|---|---|
  | **Aleatorio** | 36.000 | Procedural (fbm + crestas), relieve nuevo en cada partida |
  | **Europa** | ~16.400 | De Islandia a los Urales; Alpes, Pirineos, Cárpatos… |
  | **Américas** | ~6.100 | América del Norte, Central, Caribe y del Sur; Groenlandia queda como fondo atenuado |
  | **África** | ~10.900 | Atlas, Sáhara, Congo, Rift, Madagascar; penínsulas vecinas como fondo |
  | **Asia** | ~12.800 | Arabia, India, Sudeste asiático, China, Siberia, Japón; Rusia recortada en los Urales (lon 60), resto del mundo como fondo |

- **Velocidad ×8**: `⏸` pausa/reanuda y `×1` `×2` `×4` `×8` (atajo de teclado `8`; `1` `2` `4` para el resto).
- **Hasta 8 rivales** (1–8): 9 bandos en total con 9 colores propios (turquesa, coral, ámbar,
  violeta, lima, azul, magenta, plata y naranja). Las píldoras de RIVALES en la pantalla de inicio
  son 1–8. Todo (núcleos, conectividad, IA, marcador, final) está generalizado a 2–9 facciones.
- **Marcador único**: todos los indicadores de área van juntos en la cabecera, con **TÚ primero**
  y después RIVAL 1…n, cada uno con su punto de color, barra y porcentaje. Se reparten en 1 columna
  (hasta 3 bandos), 2 columnas (4–6) o 3 columnas (7–9). En pantallas estrechas se ocultan los
  nombres (quedan punto + barra + %); a la izquierda se muestra la marca con mapa y nº de rivales.
- **Datos**: `maps-data.js` (~580 KB) con polígonos (Natural Earth 1:50m, dominio público) y
  relieve (AWS Terrain Tiles / Terrarium, derivado de ETOPO/SRTM) en base64; sin peticiones de red
  en tiempo de ejecución.
- Se mantiene todo lo anterior: pantalla de inicio con mapa/rivales/núcleo (Aleatorio o clic en el
  mapa), pausa, defensa por suministro, corte de suministro (10 %), color homogéneo del blob
  (solo lo incomunicado se ve apagado), eliminación si te quedan 0 celdas y aceleración temporal.

## Pantalla de inicio y controles

- **MAPA**: Aleatorio / Europa / Américas / África / Asia (con vista previa del relieve detrás).
- **RIVALES**: 1–8. **NÚCLEO**: *Aleatorio* o *Elegir en el mapa* (oculta la tarjeta, clic en una
  celda de tierra jugable; en mar/fondo avisa; *Aleatorio* lo quita). Los rivales se colocan lo más
  lejos posible de tu núcleo y entre sí. *Cambiar ajustes* en el final vuelve a esta pantalla.
- **▶ Empezar** o `Enter`. Después: `R` / *Nueva partida* / *Jugar otra vez* reinician con los mismos
  ajustes (mismo núcleo elegido si lo hay); los botones de mapa del pie cambian de mapa al momento.
- **Cabecera**: `⏸`/`▶` pausa, `×1` `×2` `×4` `×8` velocidad, `↻ Nueva partida`, marca (mapa · rivales)
  y marcador con todos los bandos. Atajos: `Espacio`/`P` pausa, `1` `2` `4` `8` velocidad.

## Reglas

- **Coste del terreno**: elevación y pendiente (valle ≈ 1–1.5, colina ≈ 2–4, montaña ≈ 6–7).
  En los mapas reales: `coste = 1 + 6·(h/hHigh)^1.5 · (1 + pendiente)`. La velocidad de reclamo es
  proporcional a `1 / coste`. Solo se juega en tierra jugable (mar y fondo no se reclaman); los
  porcentajes y la victoria se calculan sobre las celdas jugables.
- **Foco**: pincel de radio 14 celdas, hasta ×5.6 en el centro; fuera del foco, 28 %.
- **Suministro para crecer** (atacante): masa propia en la ventana 9×9 alrededor de la celda
  objetivo ÷ 26 (suelo 0.33); 0.10 si la parte propia está incomunicada.
- **Suministro de una celda propia** (defensa): proporción de masa propia conectada al núcleo en
  su ventana 13×13 (0.10–1). **Conquista**: cuesta `1 + 0.7 · suministro_defensor` veces una celda
  libre (corazón ×1.7; borde ≈ ×1.38; tentáculo ≈ ×1.15–1.25; incomunicado ≈ ×1.07).
- **Conexión con el núcleo**: BFS desde el núcleo por celdas propias. Lo incomunicado recibe solo
  el 10 % del suministro (crece ~10× más despacio, se defiende mal y se ve apagado/grisáceo), pero
  no se destruye. Si capturan tu núcleo, la capital se traslada a la celda propia más cercana.
- **Aceleración**: `grow = UNIT.grow · (1 + t/150 + 0.6·max(0, t/150 − 1)²)`.
- **Fin de partida**: gana quien llegue al **60 %** de la tierra jugable, o quien tenga más
  territorio cuando quede menos del **4 %** libre. Si te quedas sin celdas, derrota (eliminado).

## IA

Cada 1.1–2.1 s cada IA elige una celda fronteriza con buena puntuación
(`suministro_atacante × contestar × ataque / coste × ruido`), donde `ataque` = 1.4 / factor de
defensa del dueño (prefiere zonas mal abastecidas). Cada IA tiene su campo de distancia a sus
rivales (solo tierra jugable); sin pactos ni preferencias contra ti. Capacidades idénticas a las tuyas.

## Archivos

- `index.html` — estructura, HUD (marca, controles, marcador único), overlays y selector de mapa.
- `style.css` — estilos (marcador en 1–3 columnas, responsive).
- `game.js` — terreno (procedural y real), costes, simulación, suministro/conectividad, IA, render y entrada.
- `maps-data.js` — polígonos + relieve (base64) de Europa, Américas, África y Asia.
- Sin dependencias ni paso de build.

## Depuración

Hook `window.__blob`:

- `state` → `setup` | `playing` | `won` | `lost`; `rivals` (1–8), `factions` (2–9), `speed` (1/2/4/8), `paused`
- `map` → mapa activo (`random`, `europa`, `americas`, `africa`, `asia`); `landTotal` → celdas jugables
- `chosenCore` → `{x, y}` del núcleo elegido (o `null`); `picking`
- `counts` / `cores` → un elemento por facción en juego (tú primero); `focus` → array por facción (1 = tú)
- `supplyAt(i)` → suministro (0.10–1) de la celda propia `i`
- `owner` (0 libre, 1 tú, 2.. rivales), `cost`, `elevation`, `playable`, `linked`, `prog`, `perf`
- `paint(i, who)`, `extent(who, dx, dy)`, `sim(segundos)` para pruebas

## Constantes de ajuste (inicio de `game.js`)

| Constante | Valor | Efecto |
|---|---|---|
| `W`, `H` | 240, 150 | tamaño de la rejilla (igual para todos los mapas) |
| `WIN_SHARE` / `FULL_SHARE` | 0.60 / 0.04 | umbral de victoria por porcentaje o por tierra libre agotada |
| `UNIT` | grow 1.25 · base 0.28 · boost 5.6 · radius 14 | capacidades de todos los bandos |
| `ATTACK_DIFF` | 1.7 | coste máximo al conquistar una celda enemiga (defensor con suministro 1.0) |
| `COST_CAP` | 7 | coste máximo de una montaña |
| `RAMP_TIME` | 150 | segundos para duplicar la velocidad de expansión (base del extra cuadrático) |
| `SUPPORT_R` / `SUPPORT_REF` | 4 / 26 | ventana 9×9 y referencia para el suministro **al crecer** |
| `SUPPLY_R` / `SUPPLY_AREA` | 6 / 169 | ventana 13×13 y área para el **suministro de una celda propia** (defensa) |
| `SUPPLY_MIN` / `SUPPLY_CUT` | 0.33 / 0.10 | suministro mínimo al crecer desde un tentáculo / suministro de una parte incomunicada |
| `AI_THINK_MIN` / `AI_THINK_VAR` | 1.1 / 1.0 | cada cuánto reevalúa su foco cada IA |
| `COLORS` | 9 entradas | colores, nombres y hex de los 9 bandos (tú + hasta 8 rivales) |
| `REAL_MAPS` | europa · americas · africa · asia | `hHigh`, `snow`, `displayGamma`, `shade` de cada mapa real |

## Ideas para siguientes versiones

- Coste por **pendiente** (y no por altura) en los mapas reales.
- Más capa estrategia (economía mínima, adaptaciones, núcleo como objetivo).
- Selector de dificultad de la IA, niebla de guerra, mapa semilla compartido.
- Render del blob con marching squares/WebGL y relieve 3D.