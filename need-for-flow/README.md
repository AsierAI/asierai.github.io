# Need for Flow — mini simulador

Juego de coche con **dos pantallas jugables** (dos niveles) y una pantalla
inicial con el título **Need for Flow** y un botón para cada una. **Las dos
pantallas son de hielo**: se conduce con tracción trasera, se recogen **8
estrellas en orden** y se para el cronómetro al coger la última.

| Pantalla | Nombre | Ambiente |
| --- | --- | --- |
| 1 | **POOLS DE HIELO** | bowls congelados de distinto agarre, chaflanes y pozas en el fondo |
| 2 | **EVERGREEN FLOW** | skatepark congelado inspirado en Evergreen Skateparks: bowls orgánicos encadenados, chaflanes amplios, atardecer cálido y pinos |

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

La pantalla inicial muestra el título **NEED FOR FLOW**, la frase
**«¡Coge las 8 estrellas en tiempo récord!»**, una breve explicación de cada
pantalla y dos botones:

- **PANTALLA 1 · HIELO → POOLS DE HIELO** → `startLevel('ice')`
- **PANTALLA 2 · HIELO → EVERGREEN FLOW** → `startLevel('evergreen')`

Debajo hay un botón **★ VER RANKING** que abre un modal con el **top 10 de las
dos pantallas a la vez** (tabla `#`, jugador y tiempo de Pools de hielo y de
Evergreen Flow, cargadas en paralelo desde Supabase). Se cierra con la **✕**,
pulsando fuera de la tarjeta o con `Esc`; en móvil las dos columnas se apilan y
la tarjeta hace scroll. Mientras está abierto no se acumulan teclas para el
coche.

Detrás del menú se ve el nivel activo en una órbita de cámara lenta.

### HUD durante el juego (mínimo)

No hay títulos, descripciones, leyenda de controles ni panel negro de ayuda.
Solo se muestra:

- arriba a la izquierda: dos iconos, **☰** (volver al menú) y **↻** (reiniciar);
- arriba a la derecha: **velocidad** (km/h), **estrellas** (`n/8`) y **tiempo**;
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
  táctil y al volver a la pestaña.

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

## Ranking oficial (Supabase)

Al coger las 8 estrellas, el panel de victoria pide el nombre (1–16
caracteres; se recuerda el último usado en `localStorage`) y lo guarda en
Supabase con el tiempo en milisegundos, la pantalla (`ice` o `evergreen`) y las
estrellas. A la derecha se muestra el **top 10 de esa pantalla** ordenado por
`time_ms` ascendente (en empates, el más antiguo primero) y se resalta la fila
recién guardada. Tras guardar se indica el **puesto oficial** dentro de esa
pantalla, aunque quede fuera del top 10.

El juego habla con Supabase por su **API REST** (`/rest/v1/...`) usando `fetch`
directamente, sin SDK ni dependencias: no hay que instalar nada.

El ranking también se puede consultar **sin jugar** desde el botón
**★ VER RANKING** de la pantalla inicial (ver más arriba): modal `#rankBoard`
con las dos tablas, alimentadas por `loadBoardLevel('ice')` y
`loadBoardLevel('evergreen')`.

### Pasos en Supabase (una sola vez)

1. Entra en tu proyecto de Supabase y abre **SQL Editor → New query**.
2. Pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) (también
   está abajo) y pulsa **Run**. Debe terminar con `Success`.
3. Comprueba en **Table Editor** que aparece la tabla `scores` y en
   **Authentication → Policies** (o **Database → Policies**) que hay dos
   políticas sobre `scores`: `scores_public_select` y `scores_public_insert`,
   con RLS activado.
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
   };
   ```
6. Guarda y recarga `index.html` con `Ctrl+F5`. Termina una pantalla, escribe
   tu nombre, pulsa **GUARDAR** y mira el resultado en **Table Editor →
   `scores`**.

Si el proyecto lleva tiempo parado, Supabase (plan gratuito) lo pausa: hay que
pulsar **Restore** en el panel del proyecto antes de jugar.

### SQL de la tabla y políticas

```sql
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
```

Notas:

- El script se puede repetir sin romper nada. Si ya existía una tabla
  `scores` con otras columnas, bórrala antes con `drop table if exists
  public.scores;` y vuelve a ejecutarlo.
- La clave pública (publishable/anon) está hecha para ir en el navegador; con
  RLS activado solo permite leer e insertar en `scores`. No hay políticas de
  `update` ni `delete`: desde el juego nadie puede modificar ni borrar tiempos.
- Los nombres se pintan con `textContent`, así que no pueden inyectar HTML.
- Al ser una tabla pública y sin login, alguien con la clave podría insertar
  tiempos "a mano" desde fuera del juego. Para amigos vale; si algún día quieres
  anticheat de verdad habría que validar la carrera en una Edge Function.
- Errores habituales que muestra el panel: `permisos denegados` (faltan
  políticas RLS o se pegó mal la clave), `la tabla no existe` (no se ejecutó el
  SQL) y `sin conexión con Supabase` (internet o proyecto pausado).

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
