/*
 * Need for Flow — mini simulador
 *
 * Pantalla inicial con dos pantallas jugables (8 estrellas en orden cada una):
 *
 *  1) POOLS DE HIELO: varias piscinas/cuencos parabólicos de distinto tamaño y
 *     resbaladicidad, congelados por dentro, que se solapan entre sí. Donde dos
 *     cuencos se tocan, la superficie se une con un chaflán suave (como los
 *     bowls de skate) en vez de un pico; fuera de ellos el terreno es firme y
 *     agarra. Bowls pequeños y empinados (radio x1.5 respecto al boceto
 *     original y pendiente 2H/R parecida a la del original, 1.27-1.86).
 *     El coche arranca arriba, fuera de un bowl de salida ("inicio")
 *     separado del resto, apuntando hacia él.
 *
 *  2) EVERGREEN FLOW: skatepark congelado inspirado en Evergreen Skateparks.
 *     Varios bowls orgánicos encadenados y solapados (serpentina, riñón, pool
 *     profundo, lóbulos) unidos con chaflanes muy amplios, al doble de escala
 *     que el boceto original. También es hielo: se conduce resbalando y
 *     enlazando transiciones con la inercia, pero con un ambiente cálido de
 *     atardecer y pinos alrededor.
 *
 *  3) PANTALLA DE SALTOS — LA ESPIRAL (SALTO DESDE LA MONTAÑA): un
 *     half-pipe / canal de hielo tipo bobsleigh enrollado en una espiral
 *     descendente (ver spiralDepth) sobre la cumbre plana de una montaña
 *     procedural (ver mountainY / mountainColor). Se baja girando 1,27 vueltas
 *     surfeando las paredes, se pisan los aceleradores (boosts), incluido el
 *     último en la propia rampa, y se sale por UNA sola rampa recta de salida
 *     (kicker, ver spiralLift) que sube con perfil convexo hasta un labio a
 *     ~63° para caer lo más lejos posible por la ladera (sin niebla). Sin
 *     estrellas: modo salto; el récord es la DISTANCIA HORIZONTAL desde el
 *     despegue hasta tocar la ladera (mínimo jumpMin = 15 m; la altura se
 *     muestra como dato). En el aire, dos contadores verdes semitransparentes
 *     junto al coche (#jumpDistTag encima, #jumpHeightTag a la derecha) y
 *     ranking de saltos pendiente. No tiene ranking en Supabase.
 *     La montaña (ver MOUNTAIN): cumbre plana, circo de vuelo en el sector de
 *     salida, aristas y surcos radiales que bajan en todas direcciones, laderas
 *     largas con pendiente base ~0,30, cordilleras lejanas en el horizonte y
 *     colores por pendiente (nieve/roca/valle/haze). Al volar el coche
 *     despliega alitas de wingsuit (def.wingsuit), ver el bloque "Wingsuit" en
 *     stepPhysics.
 *
 * El coche va más rápido en general: motor, velocidad punta y frenos se
 * multiplican por CFG.SPEED_MUL / CFG.BRAKE_MUL en todas las superficies.
 *
 * Durante el juego el HUD es mínimo (iconos de menú/reiniciar/música ♫, velocidad,
 * estrellas, tiempo y radar; sin títulos, descripciones ni leyenda). En móvil
 * y tablet (puntero táctil) aparecen mandos en pantalla: izquierda/derecha
 * para girar y GAS / DERRAPE a la derecha (sin botón de freno).
 *
 * Música: "Usurbilgo Txorien Libertadea" (assets/usurbilgo-txoriak.mp3) en
 * bucle mientras se juega; se reinicia con cada partida/reinicio y se para al
 * volver al menú (ver startMusic / stopMusic / resumeMusic).
 *
 * Al coger la 8.ª estrella se para el cronómetro y aparece el panel de
 * victoria: pide un nombre para guardar el tiempo en el ranking oficial
 * (Supabase, ver js/ranking-config.js y supabase/schema.sql) y muestra el
 * top 10 de esa pantalla.
 *
 * El coche (escala 3/5) es una partícula con rumbo:
 *  - En el hielo casi no hay agarre lateral: el morro gira pero la inercia sigue
 *    llevándolo hacia donde iba (derrape).
 *  - La única forma de subir la pared es "orbitar" como en un velódromo: la
 *    normal de la pared hace de fuerza centrípeta y, cuanta más velocidad,
 *    más arriba se sostiene el coche.
 *  - El agua del fondo frena a quien cruza recto por el medio, así que para
 *    salir hay que trazar círculos amplios pegados a la pared.
 *  - Tracción trasera: el motor empuja desde el eje trasero. Con gas el tren
 *    trasero suelta agarre (sobreviraje) y las ruedas traseras patinan y dejan
 *    marcas temporales de neumático; al derrapar también marcan las delanteras.
 *  - Al derrapar sobre el coping (borde redondeado de cada bowl) o sobre la
 *    cresta del chaflán que empalma dos bowls, las ruedas traseras sueltan
 *    estrellitas doradas (grind imaginario) que saltan, parpadean y se apagan.
 *  - En el aire el coche gira poco a poco su orientación hacia la normal de la
 *    superficie que tiene justo debajo (CFG.AIR_ALIGN = 2.2 /s): así, al saltar
 *    de un bowl a otro, se va adaptando y cae paralelo a la pared de destino.
 *  - En el aire, izquierda/derecha gira el coche sobre su propio eje vertical
 *    (car.normal) a CFG.AIR_STEER = 2.6 rad/s (~150º/s), para corregir el salto
 *    y orientar la caída (ver car.airFwd en stepPhysics).
 *  - En el suelo, la marcha atrás solo invierte el sentido del giro en el
 *    llano (fuera de los bowls, vLong < -1 y sin deslizamiento lateral). Dentro
 *    de los bowls el volante gira siempre igual, para no romper los 360 en la
 *    pared ni los derrapes.
 *
 * Sin dependencias más allá de three.js (incluido en lib/).
 */
(function () {
  'use strict';

  if (typeof THREE === 'undefined') {
    document.getElementById('error').hidden = false;
    return;
  }

  // ¿Móvil / tablet táctil? Entonces se muestran los mandos en pantalla y se
  // añade la clase `touch` al body (el CSS reorganiza el HUD para el pulgar).
  const IS_TOUCH = (function () {
    try {
      const mm = window.matchMedia ? window.matchMedia.bind(window) : null;
      if (mm && mm('(pointer: coarse)').matches) return true;
      if (mm && mm('(any-pointer: coarse)').matches && !mm('(any-pointer: fine)').matches) return true;
    } catch (e) {}
    return false;
  })();
  if (IS_TOUCH) document.body.classList.add('touch');

  // ---------------------------------------------------------------------------
  // Configuración general (se sobreescribe al elegir pantalla; las dos son de hielo)
  // ---------------------------------------------------------------------------
  const CFG = {
    H: 12,           // altura del terreno exterior (y del borde de todos los bowls)
    G: 9.81,         // gravedad (m/s²)
    START_X: 0,
    START_Z: 85.0,   // fuera del bowl de salida, en lo alto y apuntando hacia él
    START_YAW: Math.PI, // rumbo inicial (π = mirando al sur); cada nivel puede cambiarlo
    BLEND: 11.0,     // ancho del chaflán que empalma dos bowls solapados (m)
    SPEED_MUL: 1.5,  // multiplicador global de motor y velocidad punta (ambas pantallas)
    BRAKE_MUL: 1.25, // multiplicador global de frenos
    AIR_ALIGN: 2.2,  // en el aire (1/s): rapidez con la que el coche se alinea con la superficie de abajo
    AIR_STEER: 2.6,  // en el aire (rad/s): giro del volante sobre el eje vertical del propio coche (~150º/s)
    AIR_STEER_WING: 3.3, // con wingsuit (rad/s): giro más vivo, ayuda a girar en el aire (~190º/s)
  };

  // Superficie exterior firme (fuera de todos los bowls)
  const SURFACES = {
    asfalto: { grip: 9.0, engine: 8.5, brake: 12, roll: 0.06, drag: 0.0010, vmax: 14 },
  };

  const GROUND_COLOR = new THREE.Color('#6f695d');
  const SLUSH_COLOR = new THREE.Color('#b4d9ef');

  // Montaña procedural de la pantalla del salto (ver mountainY): un pico
  // alpino con la cumbre plana (radio topR, altura CFG.H) donde se asienta la
  // espiral, un gran CIRCO de cara a la salida del kicker (sector de vuelo),
  // aristas y contrafuertes que bajan en todas direcciones, laderas largas con
  // una pendiente base de ~0.30 y, al fondo, cordilleras lejanas que cierran
  // el horizonte. La malla exterior llega hasta `extent` con paso creciente.
  const MOUNTAIN = {
    topR: 50,                 // radio de la cumbre plana (m)
    // Ladera más tendida que antes (0.30 → 0.22): el terreno cae menos bajo el
    // planeador y los saltos aterrizan antes (ni vuelos eternos ni récords de
    // cientos de metros; el salto sigue siendo largo pero se acaba).
    slope: 0.22, slopeScale: 55,   // pendiente base de la ladera y arranque suave
    // circo de vuelo: sector centrado en la dirección de salida del kicker
    // (θ = atan2(z, x) ≈ −1.425 rad, casi sur). face = 1 en |da| ≤ faceHalf−faceEdge,
    // 0 en |da| ≥ faceHalf. Dentro del circo la caída extra es algo mayor (pero
    // mucho más suave que antes: 34 m en vez de 72) y las aristas se apagan
    // (faceMute) para dejar una cara de nieve limpia.
    flightTh: -1.425, faceHalf: 0.98, faceEdge: 0.80,
    faceDrop: 34, faceDropSide: 16, faceLen: 190, faceLenSide: 300, faceMute: 0.72,
    // relieve radial (aristas y surcos): amplitud de las crestas (m)
    relief: 70,
    // rugosidad de la ladera (ondulación suave)
    rugAmp1: 3.5,
    // cordilleras lejanas (solo paisaje): empiezan a farStart y suben hasta farBase
    farStart: 1750, farRise: 950, farBase: 1150,
    extent: 4200, firstStep: 2.5, grow: 1.12,
    // colores (se usan como colores lineales: el render los pasa a sRGB)
    snow: new THREE.Color('#8493a6'), snowShade: new THREE.Color('#3c506b'),
    rock: new THREE.Color('#070b11'), rockDark: new THREE.Color('#030508'),
    valley: new THREE.Color('#040910'), haze: new THREE.Color('#162a42'),
    valleyDrop: 640,
  };

  // ---------------------------------------------------------------------------
  // Pantallas / niveles. Cada una tiene sus bowls, sus 8 estrellas, su salida,
  // su aspecto y su carácter (las dos son de hielo, con ambientación distinta).
  // ---------------------------------------------------------------------------
  const LEVEL_DEFS = [
    {
      // PANTALLA 1: el complejo de bowls de hielo original. Bowls más pequeños
      // y empinados que en la versión doblada anterior, pero sin pasarse: radio
      // ×1.5 respecto al original, profundidad 1.45–1.55× la del original y
      // chaflán de 11 m. La pendiente en el borde (2H/R = 1.27–1.86) queda en
      // torno a la del boceto original (1.18–1.90) y muy por encima de la
      // versión doblada (0.59–0.95). El punto más bajo es y = -4.5.
      id: 'ice',
      title: 'POOLS DE HIELO',
      icy: true,
      H: 12, blend: 11.0, startX: 0, startZ: 85.0,
      outside: { grip: 9.0, engine: 8.5, brake: 12, roll: 0.06, drag: 0.0010, vmax: 14 },
      ground: '#6f695d', slushColor: '#b4d9ef',
      terrainRough: 0.45, terrainMetal: 0.04,
      sky: 0x86aecf, fogNear: 120, fogFar: 380,
      hemiSky: 0xcfe3ff, hemiGround: 0x4f4a41, hemiIntensity: 0.62,
      sunColor: 0xfff1d8, sunIntensity: 1.05, sunPos: [34, 46, 26],
      flags: [0xe8552f, 0xf2c53d, 0x3f8fd6],
      flagCount: 44, pines: 0,
      radarFill: 'rgba(110, 175, 220, 0.16)',
      radarStroke: 'rgba(170, 205, 235, 0.7)',
      radarSlush: 'rgba(205, 232, 252, 0.22)',
      bowls: [
        {
          // Bowl de salida, separado del resto. El coche arranca fuera, en lo alto.
          name: 'inicio', x: 0, z: 66, R: 15, H: 9.5,
          grip: 0.60, engine: 4.0, brake: 6, roll: 0.09, drag: 0.0009, vmax: 28, slushK: 0.006,
          tintA: '#eef3fb', tintB: '#7fa6c8',
        },
        {
          name: 'principal', x: 0, z: 0, R: 25, H: 16.5,
          grip: 0.50, engine: 3.2, brake: 5, roll: 0.08, drag: 0.0010, vmax: 30, slushK: 0.020,
          tintA: '#e3edf4', tintB: '#6e9fbe',
        },
        {
          name: 'resbaladizo', x: 31.5, z: 12, R: 17.5, H: 13,
          grip: 0.30, engine: 2.6, brake: 4, roll: 0.06, drag: 0.0008, vmax: 26, slushK: 0.015,
          tintA: '#dcf6f2', tintB: '#56b6bc',
        },
        {
          name: 'carving', x: -24, z: 22.5, R: 13.5, H: 11,
          grip: 0.75, engine: 4.4, brake: 7, roll: 0.10, drag: 0.0010, vmax: 27, slushK: 0.012,
          tintA: '#e9ebff', tintB: '#7b89d6',
        },
        {
          name: 'hondo', x: -28.5, z: -13.5, R: 14, H: 13,
          grip: 0.38, engine: 3.4, brake: 5, roll: 0.07, drag: 0.0009, vmax: 28, slushK: 0.020,
          tintA: '#dcecf8', tintB: '#5c84a8',
        },
      ],
      // Todas en la pared y en su parte alta (salvo la 8, fuera de los bowls)
      stars: [
        { x: 8.5, z: 74.5 },      // 1: pared alta de "inicio" (u≈0.80)
        { x: -8.5, z: 57.8 },     // 2: pared alta de "inicio", lado opuesto (u≈0.78)
        { x: 6.9, z: 17.8 },      // 3: pared norte-alta del principal (u≈0.76)
        { x: -30.6, z: -23.6 },   // 4: pared alta de "hondo", lado exterior (u≈0.74)
        { x: -19.4, z: 1.4 },     // 5: pared alta oeste del principal (u≈0.78)
        { x: -31.7, z: 30.2 },    // 6: pared alta de "carving", lado exterior (u≈0.80)
        { x: 42.1, z: 21.0 },     // 7: pared alta de "resbaladizo", lado exterior (u≈0.80)
        { x: 0.0, z: -34.0 },     // 8: fuera de todos, en el llano
      ],
    },
    {
      // PANTALLA 2: skatepark helado inspirado en Evergreen Skateparks.
      // Bowls orgánicos encadenados y solapados (serpentina, riñón, pool profundo,
      // lóbulos) con chaflanes muy amplios: todo fluye de un cuenco al siguiente.
      id: 'evergreen',
      title: 'EVERGREEN FLOW',
      icy: true,
      H: 12, blend: 20.0, startX: 0, startZ: 117.0,
      outside: { grip: 9.0, engine: 8.5, brake: 12, roll: 0.06, drag: 0.0010, vmax: 14 },
      ground: '#947c60', slushColor: '#cfe9f7',
      terrainRough: 0.62, terrainMetal: 0.02,
      sky: 0xe3a66c, fogNear: 130, fogFar: 420,
      hemiSky: 0xffe3c0, hemiGround: 0x5b3d2a, hemiIntensity: 0.64,
      sunColor: 0xffd0a0, sunIntensity: 1.25, sunPos: [28, 40, -30],
      flags: [0xd95d2b, 0xf1c14b, 0x2f7d8c],
      flagCount: 52, pines: 64,
      radarFill: 'rgba(120, 190, 235, 0.18)',
      radarStroke: 'rgba(200, 235, 255, 0.8)',
      radarSlush: 'rgba(225, 245, 255, 0.22)',
      bowls: [
        { name: 'entrada', x: 0, z: 92, R: 21, H: 6.2, grip: 0.60, engine: 4.0, brake: 6, roll: 0.09, drag: 0.0009, vmax: 28, slushK: 0.006, tintA: '#eaf6ff', tintB: '#8fb7cf' },
        { name: 'serpentina', x: -11, z: 60, R: 19, H: 5.4, grip: 0.66, engine: 4.1, brake: 6.5, roll: 0.10, drag: 0.0008, vmax: 29, slushK: 0.008, tintA: '#e6f4fd', tintB: '#7eaecb' },
        { name: 'rinon', x: 10, z: 40, R: 25, H: 7.5, grip: 0.52, engine: 3.5, brake: 5.5, roll: 0.08, drag: 0.0009, vmax: 29, slushK: 0.012, tintA: '#e9f2fb', tintB: '#789fbd' },
        { name: 'profundo', x: -8, z: 16, R: 30, H: 10, grip: 0.45, engine: 3.2, brake: 5, roll: 0.08, drag: 0.0010, vmax: 30, slushK: 0.020, tintA: '#dfeef8', tintB: '#5f88a8' },
        { name: 'lobulo-este', x: 26, z: 8, R: 19, H: 6.0, grip: 0.60, engine: 4.0, brake: 6, roll: 0.09, drag: 0.0008, vmax: 28, slushK: 0.008, tintA: '#eaf6fb', tintB: '#82b4c9' },
        { name: 'bolsillo-oeste', x: -42, z: 0, R: 18, H: 5.5, grip: 0.36, engine: 2.8, brake: 4, roll: 0.07, drag: 0.0009, vmax: 27, slushK: 0.014, tintA: '#e4f3f8', tintB: '#6ea6b8' },
        { name: 'cola', x: 30, z: -20, R: 17, H: 4.8, grip: 0.72, engine: 4.3, brake: 7, roll: 0.10, drag: 0.0010, vmax: 27, slushK: 0.010, tintA: '#ecf7fd', tintB: '#8abdd4' },
      ],
      // En la pared alta de cada bowl (u≈0.73–0.77); la 8.ª fuera de todos.
      stars: [
        { x: 12.0, z: 101.6 },      // 1: pared alta de "entrada" (norte)
        { x: -12.0, z: 82.4 },      // 2: pared alta de "entrada", lado opuesto
        { x: -23.4, z: 67.2 },      // 3: pared noroeste de "serpentina"
        { x: -29.4, z: 23.8 },      // 4: pared oeste de "profundo"
        { x: -51.8, z: -9.8 },      // 5: pared alta exterior de "bolsillo-oeste"
        { x: 23.4, z: 53.4 },       // 6: pared noreste de "rinon"
        { x: 38.6, z: 15.4 },       // 7: pared noreste de "lobulo-este"
        { x: 30.0, z: -45.0 },      // 8: fuera de los bowls, en el llano (sur de "cola")
      ],
    },
    {
      // PANTALLA 3: SALTOS — LA ESPIRAL (MODO SALTO). Un half-pipe / canal de hielo tipo
      // bobsleigh enrollado en una espiral descendente (ver spiralDepth). Se
      // entra por el norte, se baja girando 1,27 vueltas hacia dentro surfeando
      // las paredes, se pasa por encima de los aceleradores (boosts) y al final
      // una rampa de lanzamiento muy pronunciada dispara el coche hacia arriba
      // y hacia el sur. El objetivo es CAER LO MÁS LEJOS POSIBLE por la ladera:
      // el récord es la distancia horizontal desde el despegue hasta tocar la
      // ladera; un salto cuenta a partir de jumpMin metros (15 m) y su ranking
      // propio llegará más adelante (aquí no se guarda).
      id: 'saltos',
      title: 'PANTALLA DE SALTOS',
      icy: true,
      jumpMin: 15.0,   // distancia horizontal mínima (m) para que el salto cuente
      H: 12, blend: 11.0, startX: 9.0, startZ: 36.0, startYaw: -1.657,
      // Toda la pista está en la cumbre plana de una montaña procedural larga
      // (ver mountainY): al saltar por el kicker se sale de la cumbre, se vuela
      // y se cae por la ladera; al tocar la ladera se mide la distancia.
      // margin 16: la malla fina (paso 0,5 m) rodea toda la cumbre y el borde
      // del recuadro cae ya en la ladera, donde el empalme con la malla exterior
      // (más gruesa) no deja un cuadrado visible alrededor de la espiral.
      mountain: true, margin: 16,
      // Al volar: alas de wingsuit (muy poco lift, giro y planeo tipo planeador)
      wingsuit: true,
      outside: { grip: 9.0, engine: 8.5, brake: 12, roll: 0.06, drag: 0.0010, vmax: 14 },
      ground: '#9dbbd8', slabColor: '#101e2f', slushColor: '#9fe4ff',
      terrainRough: 0.55, terrainMetal: 0.04,
      // Sin niebla en esta pantalla (near/far enormes): se ve toda la ladera
      sky: 0x16273f, fogNear: 9000, fogFar: 15000,
      hemiSky: 0xc4e0ff, hemiGround: 0x1c2a3c, hemiIntensity: 0.72,
      // sol bajo del sur: ilumina de lleno el circo de vuelo y deja el resto
      // de la montaña con luces y sombras largas
      sunColor: 0xe6f0ff, sunIntensity: 1.0, sunPos: [-35, 85, -70],
      flags: [0x38bdf8, 0x818cf8, 0xa3e635],
      flagCount: 40, pines: 0,
      radarFill: 'rgba(110, 220, 255, 0.16)',
      radarStroke: 'rgba(160, 235, 255, 0.8)',
      radarSlush: 'rgba(160, 235, 255, 0.1)',
      bowls: [],
      // Espiral: centro (cx, cz); empieza en el norte a radio R0 (φ = 0) y gira
      // en sentido antihorario acercándose al centro: rc(φ) = R0 − pitch·φ.
      // halfW = semiancho radial del canal; sweep = giro total (rad);
      // dStart/dMax = profundidad del fondo al entrar / al salir de la espiral;
      // rampIn = rad de rampa de bajada.
      // SUBIDA FINAL: desde φ ≈ 6,0 (unos 28,5 m antes del labio) el fondo del
      // canal empieza a subir con un perfil convexo (la pendiente crece desde 0
      // hasta lipSlope = 1,95 ≈ 63° en el labio, sin crestas intermedias), y en
      // φ = sweep (rayo radial de unión) el canal sigue EN LÍNEA RECTA: UNA
      // sola rampa de salida (kicker recto) de rampLen = 11,5 m, a todo el ancho
      // del canal (sin recortes: su lado exterior pasa a ~0,2 m del coping de la
      // vuelta exterior, sin pisarlo). En la rampa el canal se acaba de aplanar
      // y la plataforma sube E(s) = eLip·(s/rampLen)^ePow (eLip 8 → labio a
      // H + 8 = 20 m) hasta un labio recto (cresta plana topLen 0,5 y caída
      // corta dropLen 0,5 por detrás). El fondo del canal vale dEnd ≈ 8,6 en la
      // unión. Lanza el coche hacia el sur (tangente en P0 ≈ (0,145; −0,989))
      // por encima de la vuelta exterior y fuera de la montaña. La plataforma
      // (kickerEdge) es ancha (|u| ≤ 0,90): quien llegue surfando la pared
      // exterior sube con la rampa (una vez arriba, el borde exterior de la
      // plataforma forma una pared que lo devuelve al centro).
      spirals: [
        {
          name: 'espiral', cx: 0, cz: 0,
          R0: 36, halfW: 7, sweep: 8.0, pitch: 3.125,
          dStart: 6, dMax: 18, rampIn: 0.5,
          rampLen: 11.5, topLen: 0.5, dropLen: 0.5, eLip: 8.0, ePow: 3.0, lipSlope: 1.95,
          grip: 0.55, engine: 4.0, brake: 6, roll: 0.07, drag: 0.0009, vmax: 31, slushK: 0,
          tintA: '#e9f6ff', tintB: '#6aa9d2',
        },
      ],
      // Aceleradores: bandas luminosas que cruzan el canal (en φ) y dan un
      // empujón hacia delante al pasar por encima. power en m/s. El último
      // (s = metros de la rampa recta, 0..rampLen) está EN LA PROPIA RAMPA:
      // banda dorada y más fuerte (14 m/s) que impulsa la subida al labio.
      boosts: [
        { phi: 2.15, power: 11 },
        { phi: 4.1, power: 12 },
        { phi: 5.9, power: 13 },
        { s: 3.0, half: 3.0, power: 14, msg: '¡ÚLTIMO ACELERÓN!' },
      ],
      stars: [],   // esta pantalla no tiene estrellas: su objetivo es el salto
    },
  ];

  const RIM_START = 0.86;   // a partir de aquí el borde del bowl se redondea
  const RIM_SPAN = 1 - RIM_START;
  const SP_RIM_START = 0.76; // en las espirales el coping es más ancho (malla más suave)
  const SP_RIM_SPAN = 1 - SP_RIM_START;

  let activeLevel = null;
  let BOWLS = [];
  let SPIRALS = [];    // espirales / half-pipes enrollados (solo pantalla de saltos)
  let BOOSTS = [];     // aceleradores (pantalla de saltos): { phi, half, power, cool }
  const RADAR = { cx: 0, cz: 0, viewR: 40 };

  // Suavizado 0→1 con derivada nula en los extremos.
  function smooth01(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return t * t * (3 - 2 * t);
  }

  function compileSpirals(defs) {
    return (defs || []).map(function (s) {
      const A = new THREE.Color(s.tintA);
      const B = new THREE.Color(s.tintB);
      const cx = s.cx || 0, cz = s.cz || 0;
      const sweep = s.sweep, pitch = s.pitch, R0 = s.R0;
      // Marco ORTOGONAL del final de la espiral (φ = sweep): punto P0, radio rc0,
      // E0 radial hacia fuera y T0 tangente verdadera en P0 (⟂ E0, hacia delante).
      // La rampa de salto (kicker) es RECTA y arranca en P0 siguiendo T0: el
      // plano de unión (s = 0) es el rayo radial del final de la espiral, así el
      // arco y la rampa empalman de sección a sección sin cuñas ni sesgos.
      const rc0 = R0 - pitch * sweep;
      const sn = Math.sin(sweep), cs = Math.cos(sweep);
      const p0x = cx - rc0 * sn, p0z = cz + rc0 * cs;
      const e0x = -sn, e0z = cs;
      const t0x = -cs, t0z = -sn;
      // SUBIDA DEL LABIO: el perfil del centro, en función de la distancia σ al
      // inicio de la subida, es y_c(σ) = (H − dMax) + C·(σ/Σ)^ePow, con
      // C = dMax + eLip y Σ = C·ePow / lipSlope. Es convexo (la pendiente crece
      // desde 0 hasta lipSlope en el labio: el coche siempre queda apretado
      // contra la rampa, sin crestas intermedias en las que pueda saltar).
      // Los A = Σ − rampLen primeros metros de la subida van en el ARCO (el
      // fondo del canal sube de dMax a dEnd) y los rampLen últimos en la RAMPA
      // RECTA (el canal acaba de aplanarse y sube la plataforma E(s)).
      const eLip = s.eLip || 0, ePow = s.ePow || 3;
      const rampLen = s.rampLen || 12, topLen = s.topLen || 1.2, dropLen = s.dropLen || 6;
      const climbC = s.dMax + eLip;
      const lipSlope = s.lipSlope || 1.95;
      const climbLen = eLip > 0 ? (climbC * ePow / lipSlope) : 0;
      const arcClimb = Math.max(0, climbLen - rampLen);
      let phiClimb = sweep;   // φ donde empieza a subir el fondo del arco
      let dEnd = s.dMax;
      if (eLip > 0) {
        let dPhi = (-rc0 + Math.sqrt(rc0 * rc0 + 2 * pitch * arcClimb)) / pitch;
        if (dPhi > sweep) dPhi = sweep;
        phiClimb = sweep - dPhi;
        dEnd = s.dMax - climbC * Math.pow((rc0 * dPhi + 0.5 * pitch * dPhi * dPhi) / climbLen, ePow);
      }
      return {
        name: s.name || 'espiral', cx: cx, cz: cz,
        R0: R0, halfW: s.halfW, sweep: sweep, pitch: pitch,
        dStart: s.dStart, dMax: s.dMax, rampIn: s.rampIn || 0.4,
        // subida: ver arriba. phiClimb = inicio de la subida en el arco, dEnd =
        // fondo del canal en φ = sweep (arranque de la rampa recta).
        phiClimb: phiClimb, climbC: climbC, climbLen: climbLen, arcClimb: arcClimb, dEnd: dEnd,
        // rampa recta: rampLen = largo de la subida (m), topLen = cresta plana
        // tras el labio, dropLen = caída suave por detrás hasta la cumbre.
        rampLen: rampLen, topLen: topLen, dropLen: dropLen,
        eLip: eLip, ePow: ePow,
        // recorte del lado exterior de la rampa (ver kickerOuterU): desde
        // taperFrom (m) el borde exterior pasa de u = 1 a u = taperTo.
        taperFrom: s.taperFrom || 0, taperTo: (s.taperTo != null) ? s.taperTo : 1,
        rc0: rc0, p0x: p0x, p0z: p0z, e0x: e0x, e0z: e0z, t0x: t0x, t0z: t0z,
        grip: s.grip, engine: s.engine, brake: s.brake, roll: s.roll,
        drag: s.drag, vmax: s.vmax,
        colA: [A.r, A.g, A.b], colB: [B.r, B.g, B.b],
      };
    });
  }

  function compileBowls(defs) {
    return defs.map(function (b) {
      const A = new THREE.Color(b.tintA);
      const B = new THREE.Color(b.tintB);
      const slushK = b.slushK || 0;
      return {
        name: b.name, x: b.x, z: b.z, R: b.R, R2: b.R * b.R, H: b.H,
        grip: b.grip, engine: b.engine, brake: b.brake, roll: b.roll,
        drag: b.drag, vmax: b.vmax, slushK: slushK,
        slushR: slushK > 0 ? b.R * 0.39 : 0,
        colA: [A.r, A.g, A.b], colB: [B.r, B.g, B.b],
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Geometría de la superficie (heightfield): y = H - D(x, z)
  // D = unión suave de las profundidades de todos los bowls.
  // ---------------------------------------------------------------------------

  // Profundidad cruda de un bowl en (dx, dz) relativos a su centro (0 fuera)
  function bowlDepth(b, dx, dz, r2) {
    if (r2 >= b.R2) return 0;
    const u2 = r2 / b.R2;
    const u = Math.sqrt(u2);
    let d = b.H * (1 - u2);
    if (u > RIM_START) {
      const t = (u - RIM_START) / RIM_SPAN;
      const s = t >= 1 ? 1 : t * t * (3 - 2 * t);
      d *= 1 - s;
    }
    return d;
  }

  // ---------------------------------------------------------------------------
  // Espiral descendente + kicker recto (pantalla de saltos).
  //
  // ESPIRAL (arco): parámetro φ (rad), empieza en el norte (φ = 0) y gira en
  // sentido antihorario acercándose al centro:
  //   radio del eje:  rc(φ) = R0 − pitch·φ        (φ de 0 a sweep)
  //   posición:       (cx, cz) + (−rc·sin φ, rc·cos φ)
  //   sección:        perfil parabólico en U en la dirección radial
  //                   u = (r − rc)/halfW ∈ (−1, 1), p(u) = 1 − u² con coping
  //                   redondeado en |u| > 0.76 (spiralCross)
  //   fondo:          Dc(φ): rampa de bajada (rampIn) de 0 a dStart, bajada
  //                   lineal de dStart a dMax y, desde φClimb (≈ 6,0) hasta
  //                   sweep, la SUBIDA del labio: Dc = dMax − C·(σ/Σ)^ePow con
  //                   σ = distancia recorrida desde φClimb (ver compileSpirals).
  //
  // KICKER RECTO (UNA sola rampa de salida): en φ = sweep (rayo radial de
  // unión) el canal continúa EN LÍNEA RECTA a lo largo de la tangente T0
  // (marco ORTOGONAL P0, T0, E0 calculado en compileSpirals), así la salida no
  // tiene curva ni gancho. Coordenadas locales: s = metros a lo largo de T0
  // desde P0, u = offset radial / halfW.
  //   s ∈ [0, rampLen]:  continúa la subida: el fondo Dc se acaba de aplanar
  //                      (Dc = dMax − C·((A+s)/Σ)^ePow + E(s)) y la plataforma
  //                      sube E(s) = eLip·(s/rampLen)^ePow, de modo que el centro
  //                      de la superficie sigue y_c(σ) = H − dMax + C·(σ/Σ)^ePow.
  //                      El perfil es convexo: la pendiente crece desde 0 hasta
  //                      lipSlope ≈ 1,95 (63°) en el labio, sin crestas
  //                      intermedias en las que el coche pueda saltar.
  //   s = rampLen:       LABIO recto en ángulo: la superficie pasa de subir
  //                      empinada a una cresta plana (el coche despega limpio).
  //   s ∈ (rampLen, rampLen+topLen]: cresta plana a eLip.
  //   después:           caída corta (dropLen) por detrás hasta la cumbre.
  //   El borde lateral de la elevación (kickerEdge) vale 1 en |u| ≤ 0,90 y baja
  //   a 0 en |u| = 1 (solo el último medio metro de cada borde).
  // ---------------------------------------------------------------------------
  const _sp = { phi: 0, u: 0, r: 0 };   // datos del último punto dentro de la espiral/kicker

  // Perfil transversal de la espiral: p(u) = 1 − u², con coping redondeado.
  function spiralCross(u) {
    const au = Math.abs(u);
    let p = 1 - u * u;
    if (au > SP_RIM_START) {
      const t = (au - SP_RIM_START) / SP_RIM_SPAN;
      const sm = t >= 1 ? 1 : t * t * (3 - 2 * t);
      p *= 1 - sm;
    }
    return p;
  }

  // Borde de la elevación del kicker: 1 en casi toda la anchura (|u| ≤ 0,90) →
  // 0 en |u| = 1. La plataforma de la rampa es ancha (12,6 m de los 14 m) para
  // que el coche suba entero aunque llegue pegado a la pared exterior; solo el
  // último medio metro de cada borde baja hasta la cumbre.
  function kickerEdge(u) {
    const au = Math.abs(u);
    if (au <= 0.90) return 1;
    return 1 - smooth01((au - 0.90) / 0.10);
  }

  // Coordenadas locales (s, u) en la franja recta del kicker.
  const _ck = { s: 0, u: 0 };
  function kickerLocal(sp, x, z) {
    const dx = x - sp.p0x, dz = z - sp.p0z;
    _ck.s = dx * sp.t0x + dz * sp.t0z;
    _ck.u = (dx * sp.e0x + dz * sp.e0z) / sp.halfW;
    return _ck;
  }

  // Punto (x, z) de la rampa con coordenadas (s, u) de kickerLocal: s metros a
  // lo largo de la rampa desde P0 y u desvío lateral / halfW (E0 radial).
  const _kp = { x: 0, z: 0 };
  function kickerPoint(sp, sl, u) {
    _kp.x = sp.p0x + sl * sp.t0x + u * sp.halfW * sp.e0x;
    _kp.z = sp.p0z + sl * sp.t0z + u * sp.halfW * sp.e0z;
    return _kp;
  }

  // Borde exterior (u máximo) de la rampa en s = sl. Por defecto es 1 (rampa a
  // todo el ancho del canal); solo si se define taperFrom > 0 en la espiral, el
  // lado exterior se recorta a partir de esa distancia hasta taperTo. La espiral
  // actual no lo usa (la rampa cabe entera sin pisar la vuelta exterior).
  function kickerOuterU(sp, sl) {
    if (!(sp.taperFrom > 0) || sl <= sp.taperFrom) return 1;
    const q = (sl - sp.taperFrom) / Math.max(0.01, sp.rampLen + sp.topLen - sp.taperFrom);
    return 1 + (sp.taperTo - 1) * smooth01(q);
  }

  // Profundidad del canal del ARCO de la espiral en (dx, dz) relativo al centro;
  // -1 si el punto no cae dentro. Si cae, deja _sp.phi/_sp.u/_sp.r con sus datos.
  function arcChannelDepth(s, dx, dz, r) {
    const TWO = Math.PI * 2;
    let phi0 = Math.atan2(dz, dx) - Math.PI * 0.5;
    phi0 -= Math.floor(phi0 / TWO) * TWO;
    for (let k = 0; k < 2; k++) {
      const phi = phi0 + k * TWO;
      if (phi > s.sweep) break;
      const rc = s.R0 - s.pitch * phi;
      const u = (r - rc) / s.halfW;
      if (u <= -1 || u >= 1) continue;
      let Dc;
      if (phi < s.rampIn) Dc = s.dStart * smooth01(phi / s.rampIn);
      else if (s.eLip && phi > s.phiClimb) {
        // tramo final del arco: subida del labio (ver compileSpirals). σ es la
        // distancia recorrida desde el inicio de la subida (φClimb).
        const dp = s.sweep - phi;
        const sig = s.arcClimb - (s.rc0 * dp + 0.5 * s.pitch * dp * dp);
        const uu = sig / s.climbLen;
        Dc = s.dMax - s.climbC * Math.pow(uu, s.ePow);
      } else {
        const den = s.phiClimb - s.rampIn;
        Dc = den > 1e-6 ? s.dStart + (s.dMax - s.dStart) * ((phi - s.rampIn) / den) : s.dMax;
      }
      _sp.phi = phi; _sp.u = u; _sp.r = r;
      return Dc * spiralCross(u);
    }
    return -1;
  }

  // Profundidad de la superficie de la espiral en (x, z): el ARCO para φ ≤ sweep
  // (todo él queda detrás del rayo radial de unión) y la RAMPA RECTA para s ≥ 0
  // (delante de ese rayo), donde continúa la subida del labio y el canal se
  // acaba de aplanar:
  //   Dc(s) = dMax − C·((A + s)/Σ)^ePow + eLip·(s / rampLen)^ePow
  // El lado exterior se limita con kickerOuterU. No hay solapes ni cuñas.
  function spiralDepth(s, x, z) {
    const dx = x - s.cx, dz = z - s.cz;
    const r = Math.hypot(dx, dz);
    // (1) rampa recta del kicker
    const ck = kickerLocal(s, x, z);
    if (ck.s >= 0 && ck.s <= s.rampLen && ck.u > -1 && ck.u < kickerOuterU(s, ck.s)) {
      _sp.phi = s.sweep + ck.s / Math.max(1, s.rc0);   // fase equivalente para las bandas de color
      _sp.u = ck.u; _sp.r = r;
      // La subida continúa la del arco: el fondo del canal se acaba de aplanar
      // (Dc = dMax − C·((A+s)/Σ)^ePow + E(s), con E(s) = eLip·(s/rampLen)^ePow),
      // de modo que el centro de la superficie sigue y_c(σ) = H − dMax + C·(σ/Σ)^ePow.
      let Dc = s.dMax;
      if (s.eLip) {
        const sl = ck.s;
        const uu = (s.arcClimb + sl) / s.climbLen;
        Dc = s.dMax - s.climbC * Math.pow(uu, s.ePow) + s.eLip * Math.pow(sl / s.rampLen, s.ePow);
      }
      return Dc * spiralCross(ck.u);
    }
    // (2) arco de la espiral
    if (r > 0) {
      const d = arcChannelDepth(s, dx, dz, r);
      if (d >= 0) return d;
    }
    return 0;
  }

  // Elevación de la rampa (m sobre la cumbre) en (x, z): sube E(t) = eLip·t^ePow
  // a lo largo de la rampa recta (t = s / rampLen), con una cresta plana
  // (topLen) tras el labio y una caída corta (dropLen) por detrás.
  const _sl = { lift: 0, u: 0, s: 0 };
  function spiralLift(s, x, z) {
    _sl.lift = 0;
    if (!s.eLip) return 0;
    const ck = kickerLocal(s, x, z);
    const sl = ck.s, L = s.rampLen, top = s.topLen, drop = s.dropLen;
    if (sl < 0 || sl > L + top + drop) return 0;
    if (ck.u <= -1 || ck.u >= kickerOuterU(s, sl)) return 0;
    let lift;
    if (sl <= L) lift = s.eLip * Math.pow(sl / L, s.ePow);
    else if (sl <= L + top) lift = s.eLip;
    else { const q = (sl - L - top) / drop; lift = s.eLip * (1 - smooth01(q)); }
    lift *= kickerEdge(ck.u);
    _sl.lift = lift; _sl.u = ck.u; _sl.s = sl;
    return lift;
  }

  // Elevación del kicker en (x, z) para cualquiera de las espirales activas.
  function spiralLiftAt(x, z) {
    let lift = 0;
    for (let i = 0; i < SPIRALS.length; i++) {
      const l = spiralLift(SPIRALS[i], x, z);
      if (l > lift) lift = l;
    }
    return lift;
  }

  // φ de la espiral (arco) en (x, z) si el punto cae dentro del canal; si no, -1.
  function spiralPhiAt(s, x, z) {
    const dx = x - s.cx, dz = z - s.cz;
    const r = Math.hypot(dx, dz);
    if (r <= 0) return -1;
    const TWO = Math.PI * 2;
    let phi0 = Math.atan2(dz, dx) - Math.PI * 0.5;
    phi0 -= Math.floor(phi0 / TWO) * TWO;
    for (let k = 0; k < 2; k++) {
      const phi = phi0 + k * TWO;
      if (phi > s.sweep) break;
      const rc = s.R0 - s.pitch * phi;
      if (Math.abs(r - rc) <= s.halfW) return phi;
    }
    return -1;
  }

  // Posición local (s, u) en la rampa recta si el coche está sobre ella; null
  // si no. (Para el último acelerador, colocado en la propia rampa.)
  function kickerPosAt(s, x, z) {
    const ck = kickerLocal(s, x, z);
    if (ck.s < 0 || ck.s > s.rampLen + s.topLen + s.dropLen) return null;
    if (ck.u <= -1 || ck.u >= kickerOuterU(s, ck.s)) return null;
    return ck;
  }

  // donde se cruzan dos bowls. Con b=0 se reduce a a (no deforma el terreno).
  function smaxDepth(a, b, k) {
    if (b <= 0) return a;
    if (a <= 0) return b;
    const diff = Math.abs(a - b);
    const hi = a > b ? a : b;
    if (diff >= k) return hi;
    const h = (k - diff) / k;
    const mn = a < b ? a : b;
    let w = mn / (k * 0.5);
    if (w > 1) w = 1;
    w = w * w * (3 - 2 * w);
    return hi + h * h * k * 0.25 * w;
  }

  // Muestrea la superficie en (x, z): rellena _surf con las propiedades
  // mezcladas (según la profundidad de cada bowl) y devuelve D.
  const _surf = {
    grip: 0, engine: 0, brake: 0, roll: 0, drag: 0, vmax: 0, slush: 0,
    tr: 0, tg: 0, tb: 0, depth: 0,
  };

  function sampleSurface(x, z) {
    let sumW = 0, D = 0, tr = 0, tg = 0, tb = 0, slush = 0;
    let grip = 0, engine = 0, brake = 0, roll = 0, drag = 0, vmax = 0;
    for (let i = 0; i < BOWLS.length; i++) {
      const b = BOWLS[i];
      const dx = x - b.x, dz = z - b.z;
      const r2 = dx * dx + dz * dz;
      if (r2 >= b.R2) continue;
      const d = bowlDepth(b, dx, dz, r2);
      if (d <= 1e-5) continue;
      D = smaxDepth(D, d, CFG.BLEND);
      const w = d;
      sumW += w;
      grip += b.grip * w; engine += b.engine * w; brake += b.brake * w;
      roll += b.roll * w; drag += b.drag * w; vmax += b.vmax * w;

      const rr = Math.sqrt(r2);
      const band = Math.floor(rr / 2.2) % 2;
      const c = band ? b.colB : b.colA;
      let cr = c[0], cg = c[1], cb = c[2];
      if (rr < b.slushR) {
        const f = 1 - (rr / b.slushR) * (rr / b.slushR);
        slush += b.slushK * f * f * w;
        let mix = (b.slushR + 1.2 - rr) / 2.4;
        if (mix > 1) mix = 1; else if (mix < 0) mix = 0;
        mix *= 0.85;
        cr += (SLUSH_COLOR.r - cr) * mix;
        cg += (SLUSH_COLOR.g - cg) * mix;
        cb += (SLUSH_COLOR.b - cb) * mix;
      }
      tr += cr * w; tg += cg * w; tb += cb * w;
    }
    // espirales / half-pipes (pantalla de saltos)
    for (let i = 0; i < SPIRALS.length; i++) {
      const c = SPIRALS[i];
      const d = spiralDepth(c, x, z);
      if (d <= 1e-5) continue;
      D = smaxDepth(D, d, CFG.BLEND);
      const w = d;
      sumW += w;
      grip += c.grip * w; engine += c.engine * w; brake += c.brake * w;
      roll += c.roll * w; drag += c.drag * w; vmax += c.vmax * w;

      // bandas de color a lo largo de la espiral (según φ)
      const band = Math.floor(_sp.phi * 2.2) % 2;
      const col = band ? c.colB : c.colA;
      tr += col[0] * w; tg += col[1] * w; tb += col[2] * w;
    }
    if (sumW > 0) {
      const inv = 1 / sumW;
      _surf.grip = grip * inv; _surf.engine = engine * inv; _surf.brake = brake * inv;
      _surf.roll = roll * inv; _surf.drag = drag * inv; _surf.vmax = vmax * inv;
      _surf.slush = slush * inv;
      _surf.tr = tr * inv; _surf.tg = tg * inv; _surf.tb = tb * inv;
    } else {
      _surf.grip = 0; _surf.engine = 0; _surf.brake = 0; _surf.roll = 0;
      _surf.drag = 0; _surf.vmax = 0; _surf.slush = 0;
      _surf.tr = GROUND_COLOR.r; _surf.tg = GROUND_COLOR.g; _surf.tb = GROUND_COLOR.b;
    }
    _surf.depth = D;
    return D;
  }

  function depthAt(x, z) {
    let D = 0;
    for (let i = 0; i < BOWLS.length; i++) {
      const b = BOWLS[i];
      const dx = x - b.x, dz = z - b.z;
      const d = bowlDepth(b, dx, dz, dx * dx + dz * dz);
      if (d > 0) D = smaxDepth(D, d, CFG.BLEND);
    }
    for (let i = 0; i < SPIRALS.length; i++) {
      const d = spiralDepth(SPIRALS[i], x, z);
      if (d > 0) D = smaxDepth(D, d, CFG.BLEND);
    }
    return D;
  }

  // ---------------------------------------------------------------------------
  // Montaña procedural (pantalla del salto). Altura absoluta del terreno base
  // (sin bowls ni espiral) en (x, z). Ver MOUNTAIN.
  // ---------------------------------------------------------------------------
  function mountainY(x, z) {
    const M = MOUNTAIN;
    const r = Math.hypot(x, z);
    if (r <= M.topR) return CFG.H;
    const th = Math.atan2(z, x);
    const d0 = r - M.topR;

    // (1) perfil radial base: pendiente ~0.30 con arranque suave en la cumbre.
    const ls = M.slopeScale;
    let y = CFG.H - M.slope * (d0 - ls * (1 - Math.exp(-d0 / ls)));

    // (2) caída extra de la ladera superior: 34 m en todo el borde de la cumbre
    //     (hombro) y hasta 72 m dentro del circo de vuelo, el sector de salida
    //     del kicker. La caída se aplica SIEMPRE (con face = 0 fuera del sector)
    //     para que no haya escalón en el borde del circo.
    let da = th - M.flightTh;
    da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
    const face = smooth01((M.faceHalf - Math.abs(da)) / M.faceEdge);
    const A = M.faceDropSide + (M.faceDrop - M.faceDropSide) * face;
    const L = M.faceLenSide + (M.faceLen - M.faceLenSide) * face;
    y -= A * smooth01(d0 / L);

    // (3) aristas y surcos: relieve radial con crestas vivas (dos familias de
    //     crestas que se retuercen un poco con la distancia). Nace en el borde
    //     de la cumbre, crece y se apaga ladera abajo; dentro del circo de
    //     vuelo queda muy atenuado.
    const env = smooth01(d0 / 45);
    if (env > 0) {
      const amp = M.relief * env * (0.62 + 0.38 * smooth01(d0 / 300))
                * Math.exp(-d0 / 1800) * (1 - M.faceMute * face);
      const a1 = 2.5 * th + 0.36 * Math.sin(2 * th + 0.7) + 0.0009 * r + 0.35;
      const a2 = 4.5 * th - 0.26 * Math.sin(3 * th + 1.9) - 0.0012 * r + 1.2;
      // crestas redondeadas (|cos|^p) en vez de aristas en pico: con la malla
      // exterior, más gruesa lejos de la cumbre, las crestas vivas harían dientes
      // de sierra; así las aristas salen limpias a cualquier distancia.
      let c1 = Math.cos(a1 * 0.5); if (c1 < 0) c1 = -c1;
      let c2 = Math.cos(a2 * 0.5); if (c2 < 0) c2 = -c2;
      const rho = 0.78 * (Math.pow(c1, 1.55) * 2 - 1) + 0.22 * (Math.pow(c2, 1.35) * 2 - 1);
      y += rho * amp;

      // (4) rugosidad: ondulación suave que rompe la ladera
      y += env * (M.rugAmp1 + 0.003 * d0) * Math.sin(x * 0.047 + z * 0.036 + 1.1) * Math.sin(z * 0.041 - x * 0.031 + 0.6);
    }

    // (5) cordilleras lejanas: la ladera vuelve a subir muy lejos formando
    //     sierras que cierran el horizonte (solo paisaje).
    const fr = smooth01((r - M.farStart) / M.farRise);
    if (fr > 0) {
      const fade = 1 - 0.45 * smooth01((r - 3500) / 700);
      const pk = 0.60 + 0.22 * Math.sin(3 * th + 0.7) + 0.14 * Math.sin(5 * th + 2.1)
               + 0.09 * Math.sin(8 * th + 0.4 + 0.0013 * r) + 0.05 * Math.sin(13 * th + 1.3);
      y += M.farBase * fr * fade * pk;
    }
    return y;
  }

  // Altura del terreno base (antes de restar la profundidad de bowls/espiral).
  function baseHeight(x, z) {
    return (activeLevel && activeLevel.mountain) ? mountainY(x, z) : CFG.H;
  }

  // Color procedural de la montaña en (x, z) a una altura base `y`: nieve en lo
  // llano y en las crestas, roca en las paredes (según la pendiente) con
  // estratos, azul oscuro en el fondo del valle y perspectiva aérea al fondo.
  const _mtnC = new THREE.Color(), _mtnR = new THREE.Color(), _mtnS = new THREE.Color();
  function mountainSlope(x, z) {
    const e = 6.0;
    const gx = (mountainY(x + e, z) - mountainY(x - e, z)) / (2 * e);
    const gz = (mountainY(x, z + e) - mountainY(x, z - e)) / (2 * e);
    return Math.hypot(gx, gz);
  }
  function mountainColor(x, y, z) {
    const M = MOUNTAIN;
    const H = CFG.H;
    const r = Math.hypot(x, z);
    const slope = mountainSlope(x, z);
    // manchas coherentes de nieve/roca a gran escala (nada de ruido fino, que
    // con los vértices separados de la malla exterior haría dientes de sierra)
    const n1 = Math.sin(x * 0.031 + z * 0.027 + 0.7) * Math.sin(z * 0.029 - x * 0.021 + 2.1);
    const n2 = Math.sin(x * 0.083 - z * 0.069 + 1.3) * Math.sin(z * 0.071 + x * 0.057 + 0.4);
    const noise = 0.5 + 0.34 * n1 + 0.16 * n2;                    // ~0..1
    const strata = 0.5 + 0.5 * Math.sin(y * 0.06 + x * 0.005 + z * 0.004 + 1.1 * n1);
    // roca: en las paredes (pendiente alta) y en franjas desnudas de la ladera
    const th = 0.62 + 0.45 * noise;
    let rockAmt = smooth01((slope - th) / 0.42);
    const streak = smooth01((noise - 0.60) / 0.22) * smooth01((slope - 0.45) / 0.35) * 0.8;
    if (streak > rockAmt) rockAmt = streak * (0.55 + 0.45 * strata);
    // nieve: clara en las crestas, azulada en los huecos; roca con estratos
    _mtnS.copy(M.snow).lerp(M.snowShade, 0.10 + 0.36 * (0.5 - 0.5 * n1) + 0.12 * (0.5 - 0.5 * n2));
    _mtnR.copy(M.rock).lerp(M.rockDark, 0.25 + 0.35 * strata + 0.20 * n2);
    _mtnC.copy(_mtnS).lerp(_mtnR, rockAmt);
    // valle profundo: se enfría y oscurece hacia abajo
    const rel = Math.max(0, Math.min(1, (y - (H - M.valleyDrop)) / M.valleyDrop));
    const valAmt = (1 - smooth01(rel / 0.42)) * 0.85;
    if (valAmt > 0) _mtnC.lerp(M.valley, valAmt);
    // perspectiva aérea: lo lejano se funde con el azul del horizonte
    const haze = smooth01((r - 1100) / 2500) * 0.70;
    if (haze > 0) _mtnC.lerp(M.haze, haze);
    return _mtnC;
  }

  function surfaceY(x, z) {
    return baseHeight(x, z) - sampleSurface(x, z) + spiralLiftAt(x, z);
  }

  // Normal por gradiente numérico del heightfield (sirve para cualquier empalme)
  function surfaceNormal(x, z, out) {
    const e = 0.06;
    const gx = (surfaceY(x + e, z) - surfaceY(x - e, z)) / (2 * e);
    const gz = (surfaceY(x, z + e) - surfaceY(x, z - e)) / (2 * e);
    return out.set(-gx, 1, -gz).normalize();
  }

  // ---------------------------------------------------------------------------
  // Estado del coche
  // ---------------------------------------------------------------------------
  const car = {
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    yaw: Math.PI,       // rumbo: forward = (sin yaw, 0, cos yaw)
    steer: 0,
    vLong: 0,
    vLat: 0,
    wheelspin: 0,       // 0..1 patinaje de las ruedas traseras (tracción trasera)
    powerSlide: 0,      // 0..1 gas sobre hielo (sobreviraje)
    airFwd: new THREE.Vector3(0, 0, -1), // adelante real del coche en el aire (⊥ car.normal)
    airFwdValid: false, // true mientras se está en el aire con airFwd en uso
    bank: 0,            // wingsuit: balanceo al girar (rad, + derecha)
    pitch: -0.5,        // wingsuit: cabeceo de la senda de planeo (rad, + morro arriba)
    stalled: false,     // wingsuit: alas en pérdida (flyspeed < WING_STALL_V)
    inIce: false,
    grounded: true,
    inside: false,      // ya ha estado dentro del cráter
    best: 0,
    exits: 0,
  };

  const trail = [];

  function reset() {
    car.pos.set(CFG.START_X, surfaceY(CFG.START_X, CFG.START_Z), CFG.START_Z);
    car.vel.set(0, 0, 0);
    surfaceNormal(CFG.START_X, CFG.START_Z, car.normal);
    car.yaw = CFG.START_YAW;
    car.steer = 0;
    car.vLong = 0;
    car.vLat = 0;
    car.wheelspin = 0;
    car.powerSlide = 0;
    car.inIce = false;
    car.airFwdValid = false;
    car.bank = 0;
    car.pitch = -WING_GLIDE_ANG;
    car.stalled = false;
    car.airFwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    car.grounded = true;
    car.inside = false;
    trail.length = 0;
    clearSkidMarks();
    clearSparks();
    snapCamera = true;
  }

  // ---------------------------------------------------------------------------
  // Física (paso fijo)
  // ---------------------------------------------------------------------------
  const _fwd = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _airN = new THREE.Vector3();   // normal de la superficie bajo el coche en el aire
  const _turnQ = new THREE.Quaternion(); // giro del coche en el aire sobre su eje vertical
  // temporales del modo wingsuit / planeador
  const _airF = new THREE.Vector3(), _airR = new THREE.Vector3(), _airU = new THREE.Vector3(), _airU2 = new THREE.Vector3();
  const _wingAxis = new THREE.Vector3(), _wingDir = new THREE.Vector3();
  const _UPV = new THREE.Vector3(0, 1, 0);
  // Wingsuit (solo tras el salto del kicker), modelo de planeador:
  //  - resistencia: V baja con kD·V² (velocidad de equilibrio en planeo ~29 m/s)
  //  - senda de planeo: tras el ápice la trayectoria gira hacia "rumbo del coche
  //    con WING_GLIDE_ANG (~35°) hacia abajo" a WING_GLIDE_ROT rad/s: el coche
  //    planea (relación ~1,4:1; con flare dosificado algo mejor) pero SIN ganar
  //    altura ni volar eternamente: las alas son de papel, no un parapente.
  //  - la gravedad sigue actuando (acelera al bajar, frena al subir).
  // Ajuste de "menos lift": planeo más tendido (0,62 rad), más resistencia base
  // (0,0086) y flare más corto (0,16 rad) y con más resistencia inducida (3,0).
  const WING_GLIDE_ANG = 0.62;  // rad (~35,5°) de planeo neutro bajo la horizontal (relación ~1,4:1)
  const WING_GLIDE_ROT = 1.9;   // rad/s: giro máximo de la trayectoria hacia la senda (a velocidad plena)
  const WING_DRAG = 0.0086;     // 1/m: resistencia base (V de equilibrio en planeo neutro ≈ 29 m/s)
  const WING_FLARE_DRAG = 3.0;  // resistencia inducida extra al levantar el morro (flare)
  const WING_STALL_V = 13.0;    // m/s (~47 km/h): por debajo de esta flyspeed las alas entran en pérdida
  const WING_RECOVER = 1.3;     // hay que superar stall·1,3 para recuperar el planeo (salida de pérdida costosa)
  const WING_V_REF = 22.0;      // m/s: velocidad de referencia para la autoridad de giro (cerca del stall gira poco)
  const WING_MIN_PUSH = 6;      // m/s² de empujón a lo largo de la senda si V es casi 0
  const WING_BANK = 0.55;       // rad: balanceo máximo al girar
  // Cabeceo (pitch) controlado: acelerar = morro abajo (picado); frenar o derrapar
  // (freno de mano / botón DERRAPE en móvil) = morro arriba (flare).
  const WING_PITCH_UP = 0.16;   // rad (+9,2°): morro arriba máximo al frenar/derrapar
  const WING_PITCH_DIVE = 1.0;  // rad (-57°): morro abajo máximo al acelerar
  const WING_PITCH_RATE = 4.0;  // 1/s: suavizado del cabeceo

  function stepPhysics(dt, input) {
    // Superficie bajo el coche: mezcla de los bowls helados que lo cubren o el
    // terreno exterior firme si no está sobre ninguno.
    const depthHere = sampleSurface(car.pos.x, car.pos.z);
    const inCrater = depthHere > 1e-4;
    const surf = inCrater ? _surf : SURFACES.asfalto;
    const slushDrag = inCrater ? _surf.slush : 0;
    const icy = !!(activeLevel && activeLevel.icy);
    const wingsuit = !!(activeLevel && activeLevel.wingsuit);
    // Las alas solo se activan al empezar a volar: en el aire Y habiendo
    // alcanzado la altura del labio de la rampa + 0,2 m (game.airFromKicker,
    // ver updateJumpState).
    const wingsOn = wingsuit && !car.grounded && !!game.airFromKicker;

    // dirección de giro suavizada
    car.steer += (input.steer - car.steer) * Math.min(1, dt * 10);

    // gravedad
    car.vel.y -= CFG.G * dt;

    if (car.grounded) {
      const n = car.normal;

      // ejes tangentes al suelo
      _fwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
      _fwd.addScaledVector(n, -_fwd.dot(n));
      if (_fwd.lengthSq() < 1e-8) _fwd.set(1, 0, 0);
      _fwd.normalize();
      _right.crossVectors(_fwd, n).normalize(); // derecha del coche (forward = +z)

      let vLong = car.vel.dot(_fwd);
      let vLat = car.vel.dot(_right);

      // Tracción trasera: el motor empuja desde el eje trasero. En el hielo,
      // al pedir gas el tren trasero suelta parte del poco agarre lateral que
      // tiene (sobreviraje) y las ruedas traseras patinan.
      let grip = surf.grip;
      if (input.handbrake) grip *= 0.12;
      const gas = Math.max(0, Math.min(1, input.throttle));
      // Sobre hielo el gas suelta bastante el tren trasero (sobreviraje); en
      // una superficie firme solo lo suelta un poco.
      if (gas > 0) grip *= 1 - (icy ? 0.22 : 0.10) * gas;
      vLat *= Math.exp(-grip * dt);

      car.vLat = vLat;
      car.inIce = inCrater;
      car.powerSlide = (inCrater && icy) ? gas : 0;
      car.wheelspin = 0;

      // motor (eje trasero). SPEED_MUL acelera y sube la punta en todas las superficies.
      const engine = surf.engine * CFG.SPEED_MUL;
      const vmax = surf.vmax * CFG.SPEED_MUL;
      if (gas > 0) {
        const taper = Math.max(0, 1 - Math.max(0, vLong) / vmax);
        vLong += engine * gas * taper * dt;
        // patinaje de las ruedas traseras sobre hielo (marcas + giro visual)
        if (inCrater && icy) car.wheelspin = gas * taper;
      }

      // freno / marcha atrás
      if (input.brake > 0) {
        if (vLong > 0.5) vLong = Math.max(0, vLong - surf.brake * CFG.BRAKE_MUL * dt);
        else vLong = Math.max(-7, vLong - 3.5 * dt);
      }

      // freno de mano
      if (input.handbrake) {
        vLong -= Math.sign(vLong) * Math.min(Math.abs(vLong), 6 * dt);
      }

      // resistencias (rodadura + aerodinámica + poza de agua/nieve del fondo)
      vLong *= Math.exp(-surf.roll * dt);
      const drag = surf.drag + slushDrag;
      vLong -= Math.sign(vLong) * drag * vLong * vLong * dt;

      // Reconstruimos la velocidad EN EL PLANO TANGENTE: la componente normal
      // se elimina, y eso es justo la fuerza que hace la pared del cráter.
      car.vel.copy(_fwd).multiplyScalar(vLong).addScaledVector(_right, vLat);
      car.vLong = vLong;
    } else {
      car.vLong = car.vel.dot(_fwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw)));
      car.vLat = 0;
      car.wheelspin = 0;
      car.powerSlide = 0;
      car.inIce = false;
    }

    // Giro del volante. En el suelo es el rumbo horizontal (car.yaw) y necesita
    // algo de velocidad. En el aire el coche gira sobre SU PROPIO eje vertical
    // (car.normal) a un ritmo ágil y constante, para poder corregir el salto.
    const speed = car.vel.length();
    if (car.grounded) {
      // Base algo más viva y menos castigo por velocidad: con el coche más rápido
      // sigue pudiendo trazar los bowls.
      let steerRate = 1.7 * (Math.min(1, speed / 3) / (1 + speed * 0.022));
      // tracción trasera: con gas sobre hielo el morro gira un poco más vivo
      steerRate *= 1 + 0.25 * car.powerSlide;
      // Marcha atrás como en un coche real: con el volante a la derecha el culo
      // se va a la derecha y el morro gira al lado contrario. PERO solo en el
      // llano y yendo claramente hacia atrás sin deslizar. Dentro de los bowls
      // NUNCA se invierte: orbitando en la pared (360) o derrapando en hielo el
      // coche va de lado y su vLong suele ser negativo; ahí el volante tiene que
      // girar siempre en el mismo sentido que yendo hacia delante.
      const reversing = !inCrater && car.vLong < -1.0 && Math.abs(car.vLat || 0) < 1.3;
      const reverseSign = reversing ? -1 : 1;
      car.yaw -= car.steer * steerRate * dt * reverseSign;
    } else {
      // En el aire el coche gira sobre SU PROPIO eje vertical (car.normal). Se
      // mantiene un vector "adelante" real (car.airFwd), tangente al plano del
      // coche, y se rota alrededor de la normal con el volante: así el giro es
      // el mismo aunque el coche esté inclinado siguiendo la superficie de abajo.
      if (!car.airFwdValid) {
        car.airFwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
        car.airFwdValid = true;
      }
      // La normal cambia (alineación con el suelo / giro del coche): mantener
      // airFwd tangente a su plano.
      car.airFwd.addScaledVector(car.normal, -car.airFwd.dot(car.normal));
      if (car.airFwd.lengthSq() < 1e-8) car.airFwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
      car.airFwd.normalize();

      if (car.steer !== 0) {
        // Mismo sentido que en suelo: a la derecha (steer > 0) el rumbo baja.
        // Con alas (tras el salto) el volante en el aire es más vivo.
        const airRate = wingsOn ? CFG.AIR_STEER_WING : CFG.AIR_STEER;
        _turnQ.setFromAxisAngle(car.normal, -car.steer * airRate * dt);
        car.airFwd.applyQuaternion(_turnQ);
        car.airFwd.normalize();
      }

      // Rumbo (car.yaw) equivalente: el vector horizontal h(yaw) que, proyectado
      // sobre el plano del coche, da exactamente car.airFwd. (Cambiar el yaw
      // "a pelo" no vale en planos inclinados: la proyección de un heading
      // horizontal gira menos de lo que parece.)
      const ny = car.normal.y;
      const wx = ny * car.airFwd.x - car.airFwd.y * car.normal.x;
      const wz = ny * car.airFwd.z - car.airFwd.y * car.normal.z;
      if (wx * wx + wz * wz > 1e-8) car.yaw = Math.atan2(wx, wz);

      // --- Wingsuit: solo tras el salto del kicker (wingsOn) -------------------
      // Modelo de planeador: (1) resistencia kD·V²; (2) tras el ápice la
      // trayectoria gira hacia la senda de planeo (rumbo horizontal del coche
      // bajando WING_GLIDE_ANG ≈ 18°) a WING_GLIDE_ROT rad/s, así el coche
      // "flarea" y planea en vez de caer en picado; la gravedad sigue sumando
      // energía al descender. (3) Orientación: morro en la dirección del vuelo
      // (pitch según la trayectoria) + balanceo (bank) al girar.
      if (wingsOn) {
        let vx = car.vel.x, vy = car.vel.y, vz = car.vel.z;
        let V = Math.sqrt(vx * vx + vy * vy + vz * vz);
        // (0) PÉRDIDA (stall): si la flyspeed (V) cae por debajo de
        //     WING_STALL_V las alas dejan de sustentar: no se puede girar la
        //     trayectoria ni encabritar (solo gravedad y algo de resistencia) y
        //     el coche cae en picado hasta que recupera V > stall·WING_RECOVER.
        if (!car.stalled) {
          if (V < WING_STALL_V) car.stalled = true;
        } else if (V > WING_STALL_V * WING_RECOVER) {
          car.stalled = false;
        }
        // (1) cabeceo comandado: acelerar = morro abajo; frenar/derrapar = morro
        //     arriba; sin tocar nada = planeo neutro. En pérdida no manda.
        const pIn = ((input.brake > 0 || input.handbrake) ? 1 : 0) - (input.throttle > 0 ? 1 : 0);
        let tgtPitch = -WING_GLIDE_ANG;
        if (pIn > 0) tgtPitch = -WING_GLIDE_ANG + (WING_PITCH_UP + WING_GLIDE_ANG) * pIn;
        else if (pIn < 0) tgtPitch = -WING_GLIDE_ANG - (WING_PITCH_DIVE - WING_GLIDE_ANG) * (-pIn);
        const ctrlPitch = car.stalled ? -1.2 : tgtPitch;
        car.pitch += (ctrlPitch - car.pitch) * (1 - Math.exp(-WING_PITCH_RATE * dt));
        // (2) resistencia: base kD·V² más inducida extra al levantar el morro
        //     (flare): mantenerse con el morro arriba frena y lleva al stall.
        if (V > 0.01) {
          let flare = (car.pitch + WING_GLIDE_ANG) / (WING_PITCH_UP + WING_GLIDE_ANG);
          if (flare < 0) flare = 0; else if (flare > 1) flare = 1;
          // en pérdida el flujo es turbulento: más resistencia todavía
          const kD = WING_DRAG * (car.stalled ? 1.6 : (1 + WING_FLARE_DRAG * flare));
          const nV = Math.max(0, V - kD * V * V * dt);
          const sc = nV / V;
          vx *= sc; vy *= sc; vz *= sc; V = nV;
        }
        // (3) sustentación / senda de planeo (solo si NO hay pérdida)
        const fh = Math.hypot(car.airFwd.x, car.airFwd.z);
        if (!car.stalled && fh > 1e-4) {
          const hx = car.airFwd.x / fh, hz = car.airFwd.z / fh;
          const cp = Math.cos(car.pitch), sp = Math.sin(car.pitch);
          const tx = hx * cp, ty = sp, tz = hz * cp;
          if (vy <= 1.0 && V > 3) {
            // girar la dirección de vuelo hacia la senda: la autoridad de giro
            // depende de la velocidad (cerca del stall las alas responden poco)
            const q = Math.max(0.1, Math.min(1.05, (V - WING_STALL_V) / (WING_V_REF - WING_STALL_V)));
            const ux = vx / V, uy = vy / V, uz = vz / V;
            const ax = uy * tz - uz * ty, ay = uz * tx - ux * tz, az = ux * ty - uy * tx;
            const sinA = Math.sqrt(ax * ax + ay * ay + az * az);
            if (sinA > 1e-5) {
              const ang = Math.atan2(sinA, ux * tx + uy * ty + uz * tz);
              const rot = Math.min(ang, WING_GLIDE_ROT * q * dt);
              _turnQ.setFromAxisAngle(_wingAxis.set(ax / sinA, ay / sinA, az / sinA), rot);
              _wingDir.set(ux, uy, uz).applyQuaternion(_turnQ);
              vx = _wingDir.x * V; vy = _wingDir.y * V; vz = _wingDir.z * V;
            }
          } else if (vy <= 1.0) {
            // casi parado en el ápice: empujoncito a lo largo de la senda
            vx += tx * WING_MIN_PUSH * dt; vy += ty * WING_MIN_PUSH * dt; vz += tz * WING_MIN_PUSH * dt;
          }
        }
        car.vel.set(vx, vy, vz);
        // (4) orientación de planeador: morro hacia la velocidad + balanceo
        const vlen = car.vel.length();
        if (vlen > 1) {
          _airF.copy(car.vel).multiplyScalar(1 / vlen);            // morro (F) = dirección de vuelo
          _airR.crossVectors(_airF, _UPV);                          // derecha base
          if (_airR.lengthSq() < 1e-6) _airR.set(1, 0, 0);
          _airR.normalize();
          _airU.crossVectors(_airR, _airF).normalize();             // arriba base (⊥ F)
          const bankTarget = car.steer * WING_BANK;
          car.bank += (bankTarget - car.bank) * (1 - Math.exp(-6 * dt));
          const cb = Math.cos(car.bank), sb = Math.sin(car.bank);
          // al balancearse a la derecha (bank > 0), el "arriba" se inclina hacia la derecha
          _airU2.copy(_airU).multiplyScalar(cb).addScaledVector(_airR, sb).normalize();
          car.normal.copy(_airU2);
          // car.yaw: rumbo horizontal cuya proyección sobre el plano del coche da F
          const nx = _airU2.x, ny2 = _airU2.y, nz = _airU2.z;
          const wx2 = ny2 * _airF.x - _airF.y * nx;
          const wz2 = ny2 * _airF.z - _airF.y * nz;
          if (wx2 * wx2 + wz2 * wz2 > 1e-8) car.yaw = Math.atan2(wx2, wz2);
          car.airFwd.copy(_airF);   // el rumbo de vuelo es el morro
        }
      }
    }

    // integrar posición
    car.pos.addScaledVector(car.vel, dt);

    // contacto con el suelo (heightfield de todos los bowls + chaflanes)
    const sy = surfaceY(car.pos.x, car.pos.z);
    if (car.pos.y <= sy) {
      car.pos.y = sy;
      surfaceNormal(car.pos.x, car.pos.z, car.normal);
      car.airFwdValid = false;   // en suelo manda car.yaw; al volver a saltar se re-toma de ahí
      car.bank = 0;
      car.pitch = -WING_GLIDE_ANG;
      car.stalled = false;
      const vn = car.vel.dot(car.normal);
      if (vn < 0) car.vel.addScaledVector(car.normal, -vn); // quita la componente que entra
      car.grounded = true;
    } else {
      car.grounded = false;
      // En el aire, poco a poco: el "arriba" del coche va girando hacia la
      // normal de la superficie que tiene justo debajo (el bowl por el que
      // pasará o al que va a caer). Al saltar de un bowl a otro se adapta y
      // llega paralelo a la pared/rampa de destino. Interpolación exponencial:
      // mismo resultado a cualquier dt (paso fijo 1/240).
      // Con alas (tras el salto) no: la orientación es de planeador (morro hacia
      // la velocidad, con pitch y bank) y ya se ha calculado arriba.
      if (!wingsOn) {
        surfaceNormal(car.pos.x, car.pos.z, _airN);
        const kAir = 1 - Math.exp(-CFG.AIR_ALIGN * dt);
        car.normal.lerp(_airN, kAir).normalize();
      }
    }

    if (car.pos.y > car.best) car.best = car.pos.y;
  }

  // ---------------------------------------------------------------------------
  // Escena 3D
  // ---------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  // En táctil se limita un poco más el pixel ratio para que vaya fluido en móvil.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const SKY = new THREE.Color(0x86aecf);
  scene.background = SKY;
  scene.fog = new THREE.Fog(SKY, 95, 270);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 3800);

  // En vertical (móvil) se abre el campo de visión para no perder los lados.
  const BASE_FOV = 62;
  function fitCamera() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect < 1 ? Math.min(88, BASE_FOV + (1 - aspect) * 46) : BASE_FOV;
    camera.updateProjectionMatrix();
  }
  fitCamera();

  // luces
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x4f4a41, 0.62);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff1d8, 1.05);
  sun.position.set(34, 46, 26);
  sun.target.position.set(0, 4, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -130;
  sun.shadow.camera.right = 130;
  sun.shadow.camera.top = 130;
  sun.shadow.camera.bottom = -130;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 380;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  // ---------------------------------------------------------------------------
  // Mundo dinámico: se reconstruye al cambiar de pantalla (nivel)
  // ---------------------------------------------------------------------------
  let worldGroup = null;
  let starObjs = [];
  let boostMat = null;      // material (compartido) de los aceleradores del arco; se pulsa cada frame
  let boostGoldMat = null;  // material de la banda dorada de la rampa (último acelerón)

  function disposeWorld() {
    boostMat = null;
    boostGoldMat = null;
    if (!worldGroup) return;
    scene.remove(worldGroup);
    const geos = new Set(), mats = new Set();
    worldGroup.traverse(function (o) {
      if (o.geometry) geos.add(o.geometry);
      if (o.material) {
        if (Array.isArray(o.material)) { for (let i = 0; i < o.material.length; i++) mats.add(o.material[i]); }
        else mats.add(o.material);
      }
    });
    geos.forEach(function (g) { g.dispose(); });
    mats.forEach(function (m) { m.dispose(); });
    worldGroup = null;
  }

  function buildWorld(def) {
    disposeWorld();
    const group = new THREE.Group();
    worldGroup = group;
    scene.add(group);

    // --- tema visual del nivel ---
    SKY.setHex(def.sky);
    scene.fog.color.copy(SKY);
    scene.fog.near = def.fogNear;
    scene.fog.far = def.fogFar;
    hemi.color.setHex(def.hemiSky);
    hemi.groundColor.setHex(def.hemiGround);
    hemi.intensity = def.hemiIntensity;
    sun.color.setHex(def.sunColor);
    sun.intensity = def.sunIntensity;
    sun.position.set(def.sunPos[0], def.sunPos[1], def.sunPos[2]);
    GROUND_COLOR.set(def.ground);
    SLUSH_COLOR.set(def.slushColor || '#b4d9ef');

    // --- encuadre: radar, banderines y rectángulo del heightfield ---
    // Bowls (y espirales / half-pipes de la pantalla de saltos) definen el área.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < BOWLS.length; i++) {
      const b = BOWLS[i];
      if (b.x - b.R < minX) minX = b.x - b.R;
      if (b.x + b.R > maxX) maxX = b.x + b.R;
      if (b.z - b.R < minZ) minZ = b.z - b.R;
      if (b.z + b.R > maxZ) maxZ = b.z + b.R;
    }
    // Espirales: recorrer su eje muestreando φ y quedarse con los bordes exterior
    // e interior (rc ± halfW) para sacar la caja y el radio de banderines.
    const spiralPts = [];   // puntos de las dos orillas para el radar
    for (let i = 0; i < SPIRALS.length; i++) {
      const s = SPIRALS[i];
      const n = Math.max(8, Math.ceil(s.sweep / 0.12));
      const inner = [], outer = [];
      for (let k = 0; k <= n; k++) {
        const phi = (k / n) * s.sweep;
        const rc = s.R0 - s.pitch * phi;
        for (let e = 0; e < 2; e++) {
          const rr = rc + (e === 0 ? -s.halfW : s.halfW);
          const x = s.cx - rr * Math.sin(phi), z = s.cz + rr * Math.cos(phi);
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
          (e === 0 ? inner : outer).push([x, z]);
        }
      }
      spiralPts.push({ inner: inner, outer: outer });
      // Kicker recto: sus dos orillas (u = ±1) a lo largo de T0. Para el recuadro
      // del heightfield se recorre hasta el final de la caída trasera; para el
      // radar solo la rampa y la cresta.
      if (s.eLip) {
        const kRadarIn = [], kRadarOut = [];
        const lenFull = s.rampLen + s.topLen + s.dropLen;
        const nK = Math.max(6, Math.ceil(lenFull / 1.5));
        for (let k = 0; k <= nK; k++) {
          const sl = (k / nK) * lenFull;
          for (let e = 0; e < 2; e++) {
            const kp = kickerPoint(s, sl, e === 0 ? -1 : kickerOuterU(s, sl));
            const x = kp.x, z = kp.z;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
            if (sl <= s.rampLen + s.topLen) (e === 0 ? kRadarIn : kRadarOut).push([x, z]);
          }
        }
        spiralPts.push({ inner: kRadarIn, outer: kRadarOut });
      }
    }
    RADAR.spirals = spiralPts;
    RADAR.cx = (minX + maxX) / 2;
    RADAR.cz = (minZ + maxZ) / 2;
    RADAR.viewR = Math.max(maxX - minX, maxZ - minZ) / 2 + 4;
    // incluir también la salida (fuera del bowl / espiral) en el radar
    const startDist = Math.hypot(def.startX - RADAR.cx, def.startZ - RADAR.cz);
    if (startDist + 4 > RADAR.viewR) RADAR.viewR = startDist + 4;
    let flagR = 0;
    for (let i = 0; i < BOWLS.length; i++) {
      const b = BOWLS[i];
      const d = Math.hypot(b.x - RADAR.cx, b.z - RADAR.cz) + b.R;
      if (d > flagR) flagR = d;
    }
    for (let i = 0; i < spiralPts.length; i++) {
      const rings = [spiralPts[i].inner, spiralPts[i].outer];
      for (let r = 0; r < 2; r++) {
        for (let k = 0; k < rings[r].length; k++) {
          const d = Math.hypot(rings[r][k][0] - RADAR.cx, rings[r][k][1] - RADAR.cz);
          if (d > flagR) flagR = d;
        }
      }
    }
    flagR += 5.5;

    const STEP = 0.5, MARGIN = (def.margin != null) ? def.margin : 10;
    const X0 = Math.floor((minX - MARGIN) / STEP) * STEP;
    const X1 = Math.ceil((maxX + MARGIN) / STEP) * STEP;
    const Z0 = Math.floor((minZ - MARGIN) / STEP) * STEP;
    const Z1 = Math.ceil((maxZ + MARGIN) / STEP) * STEP;

    // --- Terreno: heightfield con todos los bowls, sus chaflanes de empalme
    //     y las espirales de la pantalla de saltos ---
    (function buildTerrain() {
      const W = X1 - X0, Dp = Z1 - Z0;
      const nx = Math.round(W / STEP), nz = Math.round(Dp / STEP);
      const geo = new THREE.PlaneGeometry(W, Dp, nx, nz);
      geo.rotateX(-Math.PI / 2);
      geo.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
      const p = geo.attributes.position;
      const colors = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const depth = sampleSurface(x, z);
        const by = baseHeight(x, z);
        const lift = spiralLiftAt(x, z);
        p.setY(i, by - depth + lift);
        // color: terreno exterior (montaña o llano) -> color del bowl/espiral
        let k = depth / 0.45;
        if (k > 1) k = 1;
        k = k * k * (3 - 2 * k);
        const j = 0.985 + 0.015 * Math.sin(x * 0.9 + z * 1.7);
        const tr = _surf.tr, tg = _surf.tg, tb = _surf.tb;
        let br = GROUND_COLOR.r, bg2 = GROUND_COLOR.g, bb = GROUND_COLOR.b;
        if (def.mountain) {
          const mc = mountainColor(x, by, z);
          br = mc.r; bg2 = mc.g; bb = mc.b;
        }
        if (lift > 0) {
          // el kicker elevado se tiñe de hielo claro para que se vea
          br = 0.72; bg2 = 0.9; bb = 1.0;
        }
        colors[i * 3] = (br + (tr - br) * k) * j;
        colors[i * 3 + 1] = (bg2 + (tg - bg2) * k) * j;
        colors[i * 3 + 2] = (bb + (tb - bb) * k) * j;
      }
      p.needsUpdate = true;
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      const terrainMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: def.terrainRough,
        metalness: def.terrainMetal,
      });
      const terrain = new THREE.Mesh(geo, terrainMat);
      terrain.receiveShadow = true;
      terrain.castShadow = false;
      group.add(terrain);
    })();

    // --- Montaña procedural (pantalla del salto) ---------------------------
    // Malla exterior que rodea la malla fina de la cumbre. El eje de cada lado
    // crece geométricamente (paso firstStep que se multiplica por `grow`), así
    // cubre hasta `extent` (±4200 m, más allá del far de la cámara) con pocos
    // vértices: fino cerca de la cumbre y grueso a lo lejos. En el borde del
    // hueco (X0..X1, Z0..Z1) se muestrea a 0,5 m, igual que la malla interior,
    // para que el empalme sea exacto.
    if (def.mountain) {
      (function buildMountainMesh() {
        const M = MOUNTAIN, L = M.extent;
        function axis(a0, in0, in1, a1) {
          const nMid = Math.max(1, Math.round((in1 - in0) / STEP));
          const mid = [];
          for (let i = 0; i <= nMid; i++) mid.push(in0 + (in1 - in0) * (i / nMid));
          const left = [];
          let x = in0, st = M.firstStep;
          while (x - st > a0 + st * 0.5) { x -= st; left.push(x); st *= M.grow; }
          left.push(a0);
          left.reverse();
          const right = [];
          x = in1; st = M.firstStep;
          while (x + st < a1 - st * 0.5) { x += st; right.push(x); st *= M.grow; }
          right.push(a1);
          return { arr: left.concat(mid, right), i0: left.length, nMid: nMid };
        }
        const ax = axis(-L, X0, X1, L), az = axis(-L, Z0, Z1, L);
        const xs = ax.arr, zs = az.arr;
        const NX = xs.length, NZ = zs.length;
        const pos = new Float32Array(NX * NZ * 3);
        const col = new Float32Array(NX * NZ * 3);
        const iX0 = ax.i0, iX1 = ax.i0 + ax.nMid, iZ0 = az.i0, iZ1 = az.i0 + az.nMid;
        // Solo se calculan los vértices que tocan alguna celda exterior al hueco
        for (let iz = 0; iz < NZ; iz++) {
          for (let ix = 0; ix < NX; ix++) {
            const o = (iz * NX + ix) * 3;
            const x = xs[ix], z = zs[iz];
            // vértice interior al hueco (no lo usa ninguna celda exterior): y = 0
            const inHoleX = ix > iX0 && ix < iX1, inHoleZ = iz > iZ0 && iz < iZ1;
            if (inHoleX && inHoleZ) { pos[o] = x; pos[o + 1] = 0; pos[o + 2] = z; continue; }
            const y = mountainY(x, z);
            pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
            const mc = mountainColor(x, y, z);
            col[o] = mc.r; col[o + 1] = mc.g; col[o + 2] = mc.b;
          }
        }
        // índices: todas las celdas menos las que caen dentro del hueco interior
        const idx = [];
        for (let iz = 0; iz < NZ - 1; iz++) {
          for (let ix = 0; ix < NX - 1; ix++) {
            if (ix >= iX0 && ix < iX1 && iz >= iZ0 && iz < iZ1) continue;
            const a = iz * NX + ix, b = a + 1, c = a + NX, d = c + 1;
            idx.push(a, c, b, b, c, d);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        // mismos parámetros que la malla fina de la cumbre para que el empalme
        // entre ambas no se note como un recuadro
        const mMat = new THREE.MeshStandardMaterial({
          color: 0xffffff, vertexColors: true,
          roughness: def.terrainRough, metalness: def.terrainMetal,
        });
        const mesh = new THREE.Mesh(g, mMat);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        group.add(mesh);
      })();
    }

    // --- Planicie exterior: 4 losas alrededor del heightfield (dejan ver los
    //     bowls). En la montaña no hacen falta: la malla de la montaña llega
    //     más allá del alcance de la cámara en todas las direcciones. ---
    if (!def.mountain) {
      (function buildSlabs() {
        const E = 900;
        const groundMat = new THREE.MeshStandardMaterial({
          color: GROUND_COLOR.clone(), roughness: def.terrainRough, metalness: def.terrainMetal,
        });
        function slab(x0, x1, z0, z1) {
          const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
          g.rotateX(-Math.PI / 2);
          g.translate((x0 + x1) / 2, CFG.H, (z0 + z1) / 2);
          const m = new THREE.Mesh(g, groundMat);
          m.receiveShadow = true;
          group.add(m);
        }
        slab(-E, X0, -E, E);
        slab(X1, E, -E, E);
        slab(X0, X1, -E, Z0);
        slab(X0, X1, Z1, E);
      })();
    }

    // --- Aceleradores (pantalla de saltos): bandas luminosas que cruzan el
    //     canal en perpendicular al avance y dan un empujón al pasar. Las del
    //     arco son turquesa; la de la rampa recta (bp.s) es dorada y más ancha. ---
    if (def.boosts && def.boosts.length && SPIRALS.length) {
      boostMat = new THREE.MeshBasicMaterial({
        color: 0x4dffd2, transparent: true, opacity: 0.75, depthWrite: false,
        side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending,
      });
      boostGoldMat = new THREE.MeshBasicMaterial({
        color: 0xffc23d, transparent: true, opacity: 0.85, depthWrite: false,
        side: THREE.DoubleSide, toneMapped: false, blending: THREE.AdditiveBlending,
      });
      const sp = SPIRALS[0];
      const NU = 24;
      for (let bi = 0; bi < def.boosts.length; bi++) {
        const bp = def.boosts[bi];
        const vpos = [], vidx = [];
        if (bp.s != null) {
          // banda dorada sobre la rampa recta: dos bordes en s = bp.s ± 0,8 m
          const HALF_S = 0.8;
          for (let e = 0; e < 2; e++) {
            const sl = bp.s + (e === 0 ? -HALF_S : HALF_S);
            for (let k = 0; k <= NU; k++) {
              const u = -0.97 + (1.94 * k) / NU;
              const kp = kickerPoint(sp, sl, u);
              const x = kp.x, z = kp.z;
              vpos.push(x, surfaceY(x, z) + 0.07, z);
            }
          }
          for (let k = 0; k < NU; k++) {
            const a = k, b2 = k + 1, c = NU + 1 + k, d2 = NU + 2 + k;
            vidx.push(a, c, b2, b2, c, d2);
          }
          const bg = new THREE.BufferGeometry();
          bg.setAttribute('position', new THREE.Float32BufferAttribute(vpos, 3));
          bg.setIndex(vidx);
          const bm = new THREE.Mesh(bg, boostGoldMat);
          bm.renderOrder = 1;
          group.add(bm);
          continue;
        }
        const HALF = 0.03;
        for (let e = 0; e < 2; e++) {
          const phi = bp.phi + (e === 0 ? -HALF : HALF);
          const rc = sp.R0 - sp.pitch * phi;
          for (let k = 0; k <= NU; k++) {
            const u = -0.94 + (1.88 * k) / NU;
            const rr = rc + u * sp.halfW;
            const x = sp.cx - rr * Math.sin(phi), z = sp.cz + rr * Math.cos(phi);
            const y = CFG.H - spiralDepth(sp, x, z) + 0.07;
            vpos.push(x, y, z);
          }
        }
        for (let k = 0; k < NU; k++) {
          const a = k, b2 = k + 1, c = NU + 1 + k, d2 = NU + 2 + k;
          vidx.push(a, c, b2, b2, c, d2);
        }
        const bg = new THREE.BufferGeometry();
        bg.setAttribute('position', new THREE.Float32BufferAttribute(vpos, 3));
        bg.setIndex(vidx);
        const bm = new THREE.Mesh(bg, boostMat);
        bm.renderOrder = 1;
        group.add(bm);
      }
    }

    // --- Banderines alrededor (dan sensación de velocidad) ---
    (function buildFlags() {
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6 });
      const flagMats = def.flags.map(function (c) {
        return new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide });
      });
      const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6);
      const flagGeo = new THREE.PlaneGeometry(1.0, 0.62);
      flagGeo.translate(0.5, 0, 0);
      const N = def.flagCount || 28;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const g = new THREE.Group();
        g.position.set(RADAR.cx + Math.cos(a) * flagR, CFG.H, RADAR.cz + Math.sin(a) * flagR);
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.y = 1.6;
        pole.castShadow = true;
        const flag = new THREE.Mesh(flagGeo, flagMats[i % flagMats.length]);
        flag.position.set(0, 2.75, 0);
        flag.rotation.y = -a + Math.PI / 2 + 0.5;
        g.add(pole, flag);
        group.add(g);
      }
    })();

    // --- Hielo picado / nieve fundida en el fondo de cada bowl (solo bowls helados) ---
    (function buildSlush() {
      const slushBowls = BOWLS.filter(function (b) { return b.slushR > 0; });
      if (!slushBowls.length) return;
      const PER = 96;
      const N = slushBowls.length * PER;
      const mesh = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(1, 0),
        new THREE.MeshStandardMaterial({ color: 0xf2fbff, roughness: 0.25, metalness: 0.0, flatShading: true }),
        N
      );
      const d = new THREE.Object3D();
      let k = 0;
      for (let bi = 0; bi < slushBowls.length; bi++) {
        const b = slushBowls[bi];
        for (let i = 0; i < PER; i++) {
          const rr = Math.pow(Math.random(), 0.62) * (b.slushR + 0.5);
          const a = Math.random() * Math.PI * 2;
          const x = b.x + Math.cos(a) * rr;
          const z = b.z + Math.sin(a) * rr;
          const s = (0.11 + Math.random() * 0.3) * (0.55 + 0.45 * b.R / 18);
          d.position.set(x, surfaceY(x, z) + s * 0.22, z);
          d.scale.set(s, s * 0.38, s * (0.7 + Math.random() * 0.6));
          d.rotation.set(Math.random() * 0.6, Math.random() * 6.28, Math.random() * 0.6);
          d.updateMatrix();
          mesh.setMatrixAt(k++, d.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      group.add(mesh);
    })();

    // --- Pinos low-poly alrededor (solo en la pantalla Evergreen) ---
    if (def.pines > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 2.2, 6);
      trunkGeo.translate(0, 1.1, 0);
      const coneGeos = [
        new THREE.ConeGeometry(2.1, 3.6, 7),
        new THREE.ConeGeometry(1.65, 3.2, 7),
        new THREE.ConeGeometry(1.2, 2.9, 7),
      ];
      coneGeos[1].translate(0, 5.0, 0);
      coneGeos[2].translate(0, 6.7, 0);
      coneGeos[0].translate(0, 3.3, 0);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3c27, roughness: 0.9 });
      const needleMats = [
        new THREE.MeshStandardMaterial({ color: 0x2e5a3a, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0x356844, roughness: 0.85 }),
        new THREE.MeshStandardMaterial({ color: 0x275035, roughness: 0.85 }),
      ];
      let seed = 7919;
      function rnd() {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      }
      let placed = 0, tries = 0;
      while (placed < def.pines && tries < def.pines * 8) {
        tries++;
        const ang = (placed / def.pines) * Math.PI * 2 + (rnd() - 0.5) * 0.55 + rnd() * 0.25;
        const rr = flagR + 2 + rnd() * 38;
        const x = RADAR.cx + Math.cos(ang) * rr;
        const z = RADAR.cz + Math.sin(ang) * rr;
        if (x > X0 - 4 && x < X1 + 4 && z > Z0 - 4 && z < Z1 + 4) continue;
        const t = new THREE.Group();
        t.position.set(x, CFG.H, z);
        t.scale.setScalar(0.8 + rnd() * 0.75);
        t.rotation.y = rnd() * Math.PI * 2;
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.castShadow = true;
        t.add(trunk);
        for (let k = 0; k < coneGeos.length; k++) {
          const cone = new THREE.Mesh(coneGeos[k], needleMats[(placed + k) % needleMats.length]);
          cone.castShadow = true;
          t.add(cone);
        }
        group.add(t);
        placed++;
      }
    }

    // --- Estrellas del juego (8 en orden; solo se ve la siguiente) ---
    starObjs = [];
    (function buildStars() {
      const shape = new THREE.Shape();
      const spikes = 5, outer = 1, inner = 0.46;
      for (let i = 0; i < spikes * 2; i++) {
        const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 === 0 ? outer : inner;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
      starGeo.center();
      const starMat = new THREE.MeshStandardMaterial({
        color: 0xffd34a, emissive: 0xffae00, emissiveIntensity: 1.15,
        metalness: 0.55, roughness: 0.25,
      });
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xffd76a, transparent: true, opacity: 0.28, depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd76a, transparent: true, opacity: 0.55, depthWrite: false,
      });
      // Columna vertical que marca dónde está la estrella: más alta y más gorda
      // (18 m de alto y 0,44 m de diámetro; antes 6 m y 0,16 m) para verla desde
      // lejos y desde el fondo de los bowls.
      const BEAM_H = 18, BEAM_R = 0.22;
      const beamGeo = new THREE.CylinderGeometry(BEAM_R, BEAM_R, BEAM_H, 12, 1, true);
      const ringGeo = new THREE.TorusGeometry(1.1, 0.045, 8, 32);
      for (let i = 0; i < def.stars.length; i++) {
        const sd = def.stars[i];
        const groundY = surfaceY(sd.x, sd.z);
        const sg = new THREE.Group();
        const mesh = new THREE.Mesh(starGeo, starMat);
        mesh.castShadow = true;
        mesh.scale.setScalar(0.85);
        sg.add(mesh);
        // haz vertical para localizarla desde lejos (arranca en la estrella y sube 18 m)
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.y = BEAM_H / 2;
        sg.add(beam);
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = -0.65;
        sg.add(ring);
        sg.position.set(sd.x, groundY + 1.7, sd.z);
        sg.visible = false;
        group.add(sg);
        starObjs.push({ group: sg, mesh, ring, x: sd.x, z: sd.z, groundY, baseY: groundY + 1.7 });
      }
    })();
  }

  // Cambia la configuración activa y reconstruye el mundo de una pantalla.
  function setLevel(id) {
    let def = LEVEL_DEFS[0];
    for (let i = 0; i < LEVEL_DEFS.length; i++) {
      if (LEVEL_DEFS[i].id === id) { def = LEVEL_DEFS[i]; break; }
    }
    activeLevel = def;
    CFG.H = def.H;
    CFG.BLEND = def.blend;
    CFG.START_X = def.startX;
    CFG.START_Z = def.startZ;
    CFG.START_YAW = (typeof def.startYaw === 'number') ? def.startYaw : Math.PI;
    SURFACES.asfalto = Object.assign({}, def.outside);
    BOWLS = compileBowls(def.bowls);
    SPIRALS = compileSpirals(def.spirals);
    BOOSTS = (def.boosts || []).map(function (b) {
      const kicker = (b.s != null);
      // half: media anchura de disparo (rad en el arco, metros en la rampa).
      // Es más ancha que la banda visible para que no se escape a alta velocidad.
      return {
        kicker: kicker, phi: kicker ? 0 : b.phi, s: kicker ? b.s : 0,
        half: b.half || (kicker ? 3.0 : 0.06), power: b.power || 8,
        msg: b.msg || '¡ACELERÓN!', cool: 0,
      };
    });
    buildWorld(def);
  }

  // ---------------------------------------------------------------------------
  // Coche (escala 3/5 respecto al modelo original)
  // ---------------------------------------------------------------------------
  const CAR_SCALE = 0.6;
  const carGroup = new THREE.Group();
  carGroup.scale.setScalar(CAR_SCALE);
  scene.add(carGroup);

  const wheels = [];
  const frontPivots = [];
  const wings = [];   // alitas triangulares de wingsuit (pantalla del salto, en el aire)

  (function buildCar() {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd94836, roughness: 0.38, metalness: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: 0.7, metalness: 0.2 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1b2a36, roughness: 0.1, metalness: 0.6 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.9 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c8, roughness: 0.35, metalness: 0.7 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff1cc,
      emissive: 0xffe2a0,
      emissiveIntensity: 1.1,
      roughness: 0.3,
    });
    const tailMat = new THREE.MeshStandardMaterial({
      color: 0x7a0f0c,
      emissive: 0xff2a1a,
      emissiveIntensity: 0.7,
      roughness: 0.4,
    });

    function add(geo, mat, x, y, z) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      carGroup.add(m);
      return m;
    }

    // carrocería
    add(new THREE.BoxGeometry(1.92, 0.56, 4.3), bodyMat, 0, 0.66, 0);
    // capó / maletero algo más bajos
    add(new THREE.BoxGeometry(1.86, 0.16, 4.1), bodyMat, 0, 0.99, 0);
    // cabina
    add(new THREE.BoxGeometry(1.66, 0.56, 2.0), glassMat, 0, 1.32, -0.25);
    // techo
    add(new THREE.BoxGeometry(1.6, 0.09, 1.75), bodyMat, 0, 1.63, -0.3);
    // parachoques
    add(new THREE.BoxGeometry(1.96, 0.22, 0.22), darkMat, 0, 0.52, 2.16);
    add(new THREE.BoxGeometry(1.96, 0.22, 0.22), darkMat, 0, 0.52, -2.16);
    // bajos
    add(new THREE.BoxGeometry(1.8, 0.14, 4.0), darkMat, 0, 0.38, 0);
    // faros
    add(new THREE.BoxGeometry(0.42, 0.16, 0.06), lampMat, 0.6, 0.78, 2.16);
    add(new THREE.BoxGeometry(0.42, 0.16, 0.06), lampMat, -0.6, 0.78, 2.16);
    // pilotos
    add(new THREE.BoxGeometry(0.42, 0.14, 0.06), tailMat, 0.6, 0.8, -2.16);
    add(new THREE.BoxGeometry(0.42, 0.14, 0.06), tailMat, -0.6, 0.8, -2.16);

    // ruedas
    const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 12);
    hubGeo.rotateZ(Math.PI / 2);

    const positions = [
      [0.93, 1.38, true], [-0.93, 1.38, true],
      [0.93, -1.38, false], [-0.93, -1.38, false],
    ];
    for (const [x, z, isFront] of positions) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.36, z);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, rimMat);
      tire.add(hub);
      pivot.add(tire);
      carGroup.add(pivot);
      wheels.push(tire);
      if (isFront) frontPivots.push(pivot);
    }

    // Alitas de wingsuit: dos triángulos finos a los lados del coche, como una
    // membrana entre la parte delantera y la trasera con la punta hacia fuera y
    // retrasada. Están ocultas salvo al volar en la pantalla del salto.
    const wingMat = new THREE.MeshStandardMaterial({
      color: 0xff6a4a, roughness: 0.42, metalness: 0.25, side: THREE.DoubleSide,
      emissive: 0x5a120a, emissiveIntensity: 0.6,
    });
    [1, -1].forEach(function (sgn) {
      // anclaje delantero (junto a la puerta), anclaje trasero y punta exterior
      const a = [sgn * 0.98, 0.76, 1.45];
      const b = [sgn * 0.98, 0.76, -1.45];
      const c = [sgn * 2.6, 0.74, -0.85];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]], 3));
      g.computeVertexNormals();
      const wing = new THREE.Mesh(g, wingMat);
      wing.castShadow = true;
      wing.visible = false;
      carGroup.add(wing);
      wings.push(wing);
    });
  })();

  // ---------------------------------------------------------------------------
  // Marcas temporales de neumático (estela de las 4 ruedas al derrapar)
  // ---------------------------------------------------------------------------
  const SKID_MAX = 900;            // segmentos en el pool circular
  const SKID_LIFE = 7.0;           // segundos que tarda una marca en borrarse
  const SKID_LOCAL = [             // posición local (x, z) de cada rueda (escala 3/5)
    [0.93 * CAR_SCALE, 1.38 * CAR_SCALE], [-0.93 * CAR_SCALE, 1.38 * CAR_SCALE],
    [0.93 * CAR_SCALE, -1.38 * CAR_SCALE], [-0.93 * CAR_SCALE, -1.38 * CAR_SCALE],
  ];
  const skidPos = new Float32Array(SKID_MAX * 4 * 3);
  const skidCol = new Float32Array(SKID_MAX * 4 * 4);
  const skidIdx = new Uint16Array(SKID_MAX * 6);
  for (let i = 0; i < SKID_MAX; i++) {
    const v = i * 4;
    skidIdx[i * 6] = v; skidIdx[i * 6 + 1] = v + 1; skidIdx[i * 6 + 2] = v + 2;
    skidIdx[i * 6 + 3] = v; skidIdx[i * 6 + 4] = v + 2; skidIdx[i * 6 + 5] = v + 3;
  }
  const skidGeo = new THREE.BufferGeometry();
  const skidPosAttr = new THREE.BufferAttribute(skidPos, 3).setUsage(THREE.DynamicDrawUsage);
  const skidColAttr = new THREE.BufferAttribute(skidCol, 4).setUsage(THREE.DynamicDrawUsage);
  skidGeo.setAttribute('position', skidPosAttr);
  skidGeo.setAttribute('color', skidColAttr);
  skidGeo.setIndex(new THREE.BufferAttribute(skidIdx, 1));
  const skidMesh = new THREE.Mesh(
    skidGeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
  );
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 1;
  scene.add(skidMesh);

  const SKID_R = 0.05, SKID_G = 0.075, SKID_B = 0.11;
  const skidAge = new Float32Array(SKID_MAX);
  const skidLife = new Float32Array(SKID_MAX).fill(1);
  const skidBase = new Float32Array(SKID_MAX);
  const skidActive = new Uint8Array(SKID_MAX);
  let skidCursor = 0;
  let skidHasAny = false;
  const skidWheels = [];
  for (let i = 0; i < 4; i++) skidWheels.push({ px: 0, py: 0, pz: 0, has: false });

  const _skFwd = new THREE.Vector3();
  const _skRight = new THREE.Vector3();
  const _skN1 = new THREE.Vector3();
  const _skN2 = new THREE.Vector3();
  const _skDir = new THREE.Vector3();
  const _skSide = new THREE.Vector3();
  const _skA = new THREE.Vector3();
  const _skB = new THREE.Vector3();

  function clearSkidMarks() {
    skidPos.fill(0);
    skidCol.fill(0);
    skidAge.fill(0);
    skidLife.fill(1);
    skidBase.fill(0);
    skidActive.fill(0);
    skidCursor = 0;
    skidHasAny = false;
    skidPosAttr.needsUpdate = true;
    skidColAttr.needsUpdate = true;
    for (let i = 0; i < 4; i++) skidWheels[i].has = false;
  }

  function addSkidQuad(ax, ay, az, bx, by, bz, width, alpha, life) {
    const qi = skidCursor;
    skidCursor = (skidCursor + 1) % SKID_MAX;
    const q = qi * 4;
    const halfW = width * 0.5;
    surfaceNormal(ax, az, _skN1);
    surfaceNormal(bx, bz, _skN2);
    _skDir.set(bx - ax, by - ay, bz - az);
    if (_skDir.lengthSq() < 1e-8) return;
    _skDir.normalize();
    _skA.set(ax, ay, az).addScaledVector(_skN1, 0.025);
    _skB.set(bx, by, bz).addScaledVector(_skN2, 0.025);

    // vértice 0: A - lado
    _skSide.crossVectors(_skDir, _skN1).normalize().multiplyScalar(halfW);
    let o = q * 3;
    skidPos[o] = _skA.x - _skSide.x; skidPos[o + 1] = _skA.y - _skSide.y; skidPos[o + 2] = _skA.z - _skSide.z;
    // vértice 1: A + lado
    skidPos[o + 3] = _skA.x + _skSide.x; skidPos[o + 4] = _skA.y + _skSide.y; skidPos[o + 5] = _skA.z + _skSide.z;
    // vértice 2: B + lado  /  vértice 3: B - lado
    _skSide.crossVectors(_skDir, _skN2).normalize().multiplyScalar(halfW);
    skidPos[o + 6] = _skB.x + _skSide.x; skidPos[o + 7] = _skB.y + _skSide.y; skidPos[o + 8] = _skB.z + _skSide.z;
    skidPos[o + 9] = _skB.x - _skSide.x; skidPos[o + 10] = _skB.y - _skSide.y; skidPos[o + 11] = _skB.z - _skSide.z;

    const c = q * 4;
    for (let v = 0; v < 4; v++) {
      skidCol[c + v * 4] = SKID_R;
      skidCol[c + v * 4 + 1] = SKID_G;
      skidCol[c + v * 4 + 2] = SKID_B;
      skidCol[c + v * 4 + 3] = alpha;
    }
    skidAge[qi] = 0;
    skidLife[qi] = life;
    skidBase[qi] = alpha;
    skidActive[qi] = 1;
    skidPosAttr.needsUpdate = true;
    skidHasAny = true;
  }

  function updateSkidMarks(dt) {
    // 1) envejecer y desvanecer las marcas activas
    let dirtyCol = false;
    let dirtyPos = false;
    for (let i = 0; i < SKID_MAX; i++) {
      if (!skidActive[i]) continue;
      skidAge[i] += dt;
      const k = 1 - skidAge[i] / skidLife[i];
      const c = i * 16;
      const a = k > 0 ? skidBase[i] * k * k : 0;
      skidCol[c + 3] = a; skidCol[c + 7] = a; skidCol[c + 11] = a; skidCol[c + 15] = a;
      dirtyCol = true;
      if (k <= 0) {
        skidActive[i] = 0;
        skidPos.fill(0, i * 12, i * 12 + 12);
        dirtyPos = true;
      }
    }
    if (dirtyCol || skidHasAny) skidColAttr.needsUpdate = true;
    if (dirtyPos) skidPosAttr.needsUpdate = true;
    skidHasAny = false;

    // 2) decidir si las ruedas están resbalando
    if (!car.grounded) {
      for (let i = 0; i < 4; i++) skidWheels[i].has = false;
      return;
    }
    const speed = car.vel.length();
    const lat = Math.abs(car.vLat || 0);
    // derrape lateral (las 4 ruedas) y freno de mano
    let slipAll = Math.max(0, lat - 0.9) / 4.0;
    if (input.handbrake && speed > 1.2) slipAll = Math.max(slipAll, 0.72);
    slipAll = Math.min(1, slipAll);
    // tracción trasera: las traseras además marcan cuando patinan con gas
    const slipRear = Math.min(1, Math.max(slipAll, (car.wheelspin || 0) * (0.55 + 0.45 * Math.min(1, speed / 6))));

    // ejes tangentes al suelo en la posición del coche
    const n = car.normal;
    _skFwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    _skFwd.addScaledVector(n, -_skFwd.dot(n));
    if (_skFwd.lengthSq() < 1e-6) _skFwd.set(1, 0, 0);
    _skFwd.normalize();
    _skRight.crossVectors(_skFwd, n).normalize();

    for (let i = 0; i < 4; i++) {
      const isFront = i < 2;
      const intensity = isFront ? slipAll : slipRear;
      const w = skidWheels[i];
      if (intensity < 0.08) { w.has = false; continue; }
      const lx = SKID_LOCAL[i][0], lz = SKID_LOCAL[i][1];
      const x = car.pos.x + _skRight.x * lx + _skFwd.x * lz;
      const z = car.pos.z + _skRight.z * lx + _skFwd.z * lz;
      const y = surfaceY(x, z);
      if (!w.has) {
        w.px = x; w.py = y; w.pz = z; w.has = true;
        continue;
      }
      const dx = x - w.px, dy = y - w.py, dz = z - w.pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= 0.28 * 0.28) {
        if (d2 < 2.2 * 2.2) {
          addSkidQuad(w.px, w.py, w.pz, x, y, z, (isFront ? 0.21 : 0.24) * CAR_SCALE, 0.58 * intensity, SKID_LIFE);
        }
        w.px = x; w.py = y; w.pz = z;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Estrellitas de "grind": al derrapar sobre el coping (borde redondeado de un
  // bowl) o sobre la cresta del chaflán que empalma dos bowls, las ruedas
  // traseras sueltan estrellitas doradas hacia atrás y hacia arriba.
  // ---------------------------------------------------------------------------
  const SPARK_MAX = 180;

  function makeStarTexture() {
    const size = 64;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const cx = size / 2, cy = size / 2;
    // halo suave alrededor de la estrella
    const halo = g.createRadialGradient(cx, cy, 2, cx, cy, 31);
    halo.addColorStop(0, 'rgba(255, 240, 190, 0.55)');
    halo.addColorStop(0.45, 'rgba(255, 190, 90, 0.16)');
    halo.addColorStop(1, 'rgba(255, 160, 60, 0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, size, size);
    // estrella de 5 puntas
    g.beginPath();
    const spikes = 5, outer = 24, inner = 10.5;
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? outer : inner;
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#fff6cf';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255, 205, 100, 0.95)';
    g.stroke();
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  const sparkPos = new Float32Array(SPARK_MAX * 3);
  const sparkCol = new Float32Array(SPARK_MAX * 3);
  const sparkVel = new Float32Array(SPARK_MAX * 3);
  const sparkLife = new Float32Array(SPARK_MAX);   // tiempo de vida restante (s)
  const sparkMax = new Float32Array(SPARK_MAX);    // vida total (s)
  const sparkBright = new Float32Array(SPARK_MAX); // brillo inicial
  let sparkCursor = 0;
  let sparkAny = false;

  for (let i = 0; i < SPARK_MAX; i++) sparkPos[i * 3 + 1] = -9999;

  const sparkGeo = new THREE.BufferGeometry();
  const sparkPosAttr = new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage);
  const sparkColAttr = new THREE.BufferAttribute(sparkCol, 3).setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute('position', sparkPosAttr);
  sparkGeo.setAttribute('color', sparkColAttr);
  const sparkPoints = new THREE.Points(
    sparkGeo,
    new THREE.PointsMaterial({
      map: makeStarTexture(),
      size: 0.9,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  sparkPoints.frustumCulled = false;
  sparkPoints.renderOrder = 2;
  scene.add(sparkPoints);

  function clearSparks() {
    for (let i = 0; i < SPARK_MAX; i++) {
      const o = i * 3;
      sparkLife[i] = 0;
      sparkPos[o] = 0; sparkPos[o + 1] = -9999; sparkPos[o + 2] = 0;
      sparkCol[o] = 0; sparkCol[o + 1] = 0; sparkCol[o + 2] = 0;
      sparkVel[o] = 0; sparkVel[o + 1] = 0; sparkVel[o + 2] = 0;
    }
    sparkCursor = 0;
    sparkAny = false;
    grindAcc = 0;
    sparkPosAttr.needsUpdate = true;
    sparkColAttr.needsUpdate = true;
  }

  function spawnStar(px, py, pz, vx, vy, vz, life, bright) {
    const i = sparkCursor;
    sparkCursor = (sparkCursor + 1) % SPARK_MAX;
    const o = i * 3;
    sparkPos[o] = px; sparkPos[o + 1] = py; sparkPos[o + 2] = pz;
    sparkVel[o] = vx; sparkVel[o + 1] = vy; sparkVel[o + 2] = vz;
    sparkLife[i] = life;
    sparkMax[i] = life;
    sparkBright[i] = bright;
    sparkCol[o] = bright; sparkCol[o + 1] = bright * 0.84; sparkCol[o + 2] = bright * 0.42;
    sparkAny = true;
  }

  // 0..1: cuánto de "coping" (borde redondeado, último 14 % del radio) o de
  // chaflán de empalme (zona donde la unión suave smaxDepth levanta el suelo
  // respecto a la profundidad cruda de los bowls) hay en (x, z).
  function grindZoneAt(x, z) {
    let rim = 0;
    let D = 0, rawMax = 0;
    const k = CFG.BLEND;
    for (let i = 0; i < BOWLS.length; i++) {
      const b = BOWLS[i];
      const dx = x - b.x, dz = z - b.z;
      const r2 = dx * dx + dz * dz;
      if (r2 >= b.R2) continue;
      const d = bowlDepth(b, dx, dz, r2);
      if (d <= 1e-5) continue;
      if (d > rawMax) rawMax = d;
      D = smaxDepth(D, d, k);
      const u = Math.sqrt(r2) / b.R;
      if (u > RIM_START) {
        const t = (u - RIM_START) / RIM_SPAN;
        const c = Math.sin(Math.PI * t);   // 0 en los extremos de la banda, 1 en medio
        if (c > rim) rim = c;
      }
    }
    // Espirales / half-pipes (pantalla de saltos): su "coping" son las dos
    // bandas redondeadas de los bordes del canal (|u| en el último 14 %).
    for (let i = 0; i < SPIRALS.length; i++) {
      const c = SPIRALS[i];
      const d = spiralDepth(c, x, z);
      if (d <= 1e-5) continue;
      if (d > rawMax) rawMax = d;
      D = smaxDepth(D, d, k);
      const au = Math.abs(_sp.u);
      if (au > SP_RIM_START) {
        const t = (au - SP_RIM_START) / SP_RIM_SPAN;
        const g = Math.sin(Math.PI * t);
        if (g > rim) rim = g;
      }
    }
    if (D <= 1e-5) return 0;
    const seam = (D - rawMax) / (k * 0.25);   // 0 fuera del empalme, 1 en la cresta
    const s = seam > 1 ? 1 : seam;
    return rim > s ? rim : s;
  }

  const _grFwd = new THREE.Vector3();
  const _grRight = new THREE.Vector3();
  const _grN = new THREE.Vector3();
  let grindAcc = 0;   // acumulador de emisión (estrellas fraccionarias por frame)

  // Umbrales para que salgan las estrellas (un poco más exigentes que antes,
  // cuando bastaba 0.12 / 0.12 / 3.5 m/s): hay que derrapar de verdad y pisar
  // bien el coping/empalme.
  const GRIND_MIN_SPEED = 5.0;    // m/s (18 km/h)
  const GRIND_MIN_DRIFT = 0.35;   // 0..1 de derrape
  const GRIND_MIN_ZONE = 0.3;     // 0..1 de zona de coping/empalme

  function updateGrindStars(dt) {
    if (screen !== 'play' || !car.grounded) { grindAcc = 0; return; }
    const speed = car.vel.length();
    if (speed < GRIND_MIN_SPEED) { grindAcc = 0; return; }

    // "Derrapando": mismo criterio que las marcas de neumático (deslizamiento
    // lateral, freno de mano o ruedas traseras patinando con gas).
    let drift = Math.max(0, Math.abs(car.vLat || 0) - 0.9) / 4.0;
    if (input.handbrake) drift = Math.max(drift, 0.72);
    drift = Math.max(drift, (car.wheelspin || 0) * 0.75);
    drift = Math.min(1, drift);
    if (drift < GRIND_MIN_DRIFT) { grindAcc = 0; return; }

    const n = car.normal;
    _grFwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    _grFwd.addScaledVector(n, -_grFwd.dot(n));
    if (_grFwd.lengthSq() < 1e-6) _grFwd.set(1, 0, 0);
    _grFwd.normalize();
    _grRight.crossVectors(_grFwd, n).normalize();

    // Zona de coping/empalme bajo las dos ruedas traseras (SKID_LOCAL[2] y [3])
    // y bajo el centro del eje trasero, por si el chaflán queda entre ambas.
    const samples = [
      [SKID_LOCAL[2][0], SKID_LOCAL[2][1]],
      [SKID_LOCAL[3][0], SKID_LOCAL[3][1]],
      [0, -1.38 * CAR_SCALE - 0.35],
    ];
    let strength = 0;
    for (let s = 0; s < samples.length; s++) {
      const lx = samples[s][0], lz = samples[s][1];
      const x = car.pos.x + _grRight.x * lx + _grFwd.x * lz;
      const z = car.pos.z + _grRight.z * lx + _grFwd.z * lz;
      const v = grindZoneAt(x, z);
      if (v > strength) strength = v;
    }
    if (strength < GRIND_MIN_ZONE) { grindAcc = 0; return; }

    // Más estrellas cuanto más derrapa, más centrado pisa el coping/empalme y
    // más rápido va.
    const speedK = Math.min(1.25, Math.max(0.35, speed / 22));
    const rate = (24 + 78 * drift) * strength * speedK;   // estrellas por segundo
    grindAcc += rate * dt;
    let count = Math.floor(grindAcc);
    if (count <= 0) return;
    grindAcc -= count;
    if (count > 10) count = 10;

    // Las dos ruedas traseras; se alternan (las estrellas salen de las dos).
    for (let k = 0; k < count; k++) {
      const wheel = (k + sparkCursor) % 2;       // 0: trasera derecha, 1: trasera izquierda
      const lx = SKID_LOCAL[2 + wheel][0], lz = SKID_LOCAL[2 + wheel][1];
      const x = car.pos.x + _grRight.x * lx + _grFwd.x * lz;
      const z = car.pos.z + _grRight.z * lx + _grFwd.z * lz;
      const y = surfaceY(x, z);
      surfaceNormal(x, z, _grN);

      const jx = (Math.random() - 0.5) * 0.35;
      const jz = (Math.random() - 0.5) * 0.35;
      const px = x + _grN.x * 0.12 + _grRight.x * jx + _grFwd.x * jz;
      const py = y + _grN.y * 0.12 + 0.04;
      const pz = z + _grN.z * 0.12 + _grRight.z * jx + _grFwd.z * jz;

      const carry = 0.10 + Math.random() * 0.24;         // arrastre con el coche
      const out = 1.5 + Math.random() * 2.4;             // salto hacia fuera/arriba
      const side = (Math.random() - 0.5) * 3.4;          // dispersión lateral
      const vx = car.vel.x * carry + _grN.x * out + _grRight.x * side;
      const vy = car.vel.y * carry + _grN.y * out + (Math.random() - 0.25) * 0.9;
      const vz = car.vel.z * carry + _grN.z * out + _grRight.z * side;

      spawnStar(px, py, pz, vx, vy, vz, 0.38 + Math.random() * 0.42, 0.8 + Math.random() * 0.55);
    }
  }

  // Integra las estrellitas: gravedad suave, rozamiento, saltitos sobre la
  // superficie, parpadeo y desvanecimiento (con blending aditivo, color→negro).
  function updateSparks(dt) {
    if (!sparkAny) return;
    let any = false;
    const dragK = Math.exp(-1.5 * dt);
    for (let i = 0; i < SPARK_MAX; i++) {
      const life = sparkLife[i];
      if (life <= 0) continue;
      const o = i * 3;
      let nl = life - dt;
      if (nl <= 0) {
        sparkLife[i] = 0;
        sparkPos[o + 1] = -9999;
        sparkCol[o] = 0; sparkCol[o + 1] = 0; sparkCol[o + 2] = 0;
        continue;
      }
      any = true;
      sparkLife[i] = nl;

      let vx = sparkVel[o], vy = sparkVel[o + 1], vz = sparkVel[o + 2];
      vy -= 7.5 * dt;
      vx *= dragK; vy *= dragK; vz *= dragK;
      let x = sparkPos[o] + vx * dt;
      let y = sparkPos[o + 1] + vy * dt;
      let z = sparkPos[o + 2] + vz * dt;
      const floor = surfaceY(x, z) + 0.05;
      if (y < floor) {
        y = floor;
        if (vy < 0) vy = -vy * 0.35;
        vx *= 0.62; vz *= 0.62;
      }
      sparkVel[o] = vx; sparkVel[o + 1] = vy; sparkVel[o + 2] = vz;
      sparkPos[o] = x; sparkPos[o + 1] = y; sparkPos[o + 2] = z;

      const f = nl / sparkMax[i];
      const flick = 0.78 + 0.22 * Math.sin(nl * 34 + i * 1.7);
      const c = sparkBright[i] * f * f * flick;
      sparkCol[o] = c; sparkCol[o + 1] = c * 0.84; sparkCol[o + 2] = c * 0.42;
    }
    sparkAny = any;
    sparkPosAttr.needsUpdate = true;
    sparkColAttr.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // Entrada
  // ---------------------------------------------------------------------------
  const keys = new Set();
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: false };

  // Mandos táctiles: cada botón mete/saca su código de tecla en el mismo `keys`
  // que usa el teclado (KeyW gas, KeyS freno, KeyA/KeyD giro, Space derrape).
  const touchEl = document.getElementById('touch');
  const touchButtons = touchEl ? touchEl.querySelectorAll('[data-touch]') : [];
  if (IS_TOUCH && touchEl) {
    touchEl.hidden = false;
    for (let i = 0; i < touchButtons.length; i++) {
      (function (btn) {
        const code = btn.getAttribute('data-touch');
        function press(e) {
          e.preventDefault();
          keys.add(code);
          btn.classList.add('active');
          resumeMusic();
          try { btn.setPointerCapture(e.pointerId); } catch (err) {}
        }
        function release() {
          keys.delete(code);
          btn.classList.remove('active');
        }
        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('lostpointercapture', release);
        btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      })(touchButtons[i]);
    }
  }

  // Suelta todo lo que esté pulsado (teclado o táctil).
  function clearInput() {
    keys.clear();
    for (let i = 0; i < touchButtons.length; i++) touchButtons[i].classList.remove('active');
  }

  window.addEventListener('keydown', function (e) {
    const t = e.target;
    const typing = !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
    // Mientras se escribe el nombre en el ranking, las teclas son para el input
    // (nada de acelerar, reiniciar ni salir al menú).
    if (typing) {
      if (e.code === 'Escape' && t.blur) t.blur();
      return;
    }
    // Ranking abierto desde la pantalla inicial: Esc lo cierra y las teclas no
    // se acumulan para el coche.
    if (!rankBoardEl.hidden) {
      if (e.code === 'Escape') { e.preventDefault(); closeRankBoard(); }
      return;
    }
    // Buzón de sugerencias abierto: Esc lo cierra y las teclas no van al coche
    // (dentro de los campos de texto ya se ha salido antes por `typing`).
    if (suggestBoxEl && !suggestBoxEl.hidden) {
      if (e.code === 'Escape') { e.preventDefault(); closeSuggestBox(); }
      return;
    }
    const onButton = t && t.tagName === 'BUTTON';
    if (!onButton && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) !== -1) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (screen === 'play') {
      if (e.code === 'KeyR') restartGame();
      else if (e.code === 'Escape') showMenu();
      else resumeMusic();
    }
  });
  window.addEventListener('keyup', function (e) { keys.delete(e.code); });
  window.addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) clearInput();
    else resumeMusic();
  });

  function readInput() {
    const up = keys.has('KeyW') || keys.has('ArrowUp');
    const down = keys.has('KeyS') || keys.has('ArrowDown');
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    input.throttle = up ? 1 : 0;
    input.brake = down ? 1 : 0;
    input.steer = (right ? 1 : 0) - (left ? 1 : 0);
    input.handbrake = keys.has('Space');
  }

  // ---------------------------------------------------------------------------
  // HUD
  // ---------------------------------------------------------------------------
  const ui = {
    speed: document.getElementById('speed'),
    stars: document.getElementById('stars'),
    time: document.getElementById('time'),
    stat2Label: document.getElementById('stat2Label'),
    stat3Label: document.getElementById('stat3Label'),
    toast: document.getElementById('toast'),
    radar: document.getElementById('radarCanvas'),
  };
  const radarCtx = ui.radar.getContext('2d');

  let toastTimer = 0;
  function toast(text) {
    ui.toast.textContent = text;
    ui.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { ui.toast.classList.remove('show'); }, 1700);
  }

  // ---------------------------------------------------------------------------
  // Juego: 8 estrellas en orden + cronómetro
  // ---------------------------------------------------------------------------
  const winEl = document.getElementById('win');
  const winTimeEl = document.getElementById('winTime');
  const winTitleEl = document.getElementById('winTitle');
  const winLabelEl = document.getElementById('winLabel');
  const jumpDistTagEl = document.getElementById('jumpDistTag');
  const jumpDistValEl = document.getElementById('jumpDistVal');
  const jumpHeightTagEl = document.getElementById('jumpHeightTag');
  const jumpHeightValEl = document.getElementById('jumpHeightVal');
  const restartBtn = document.getElementById('restartBtn');
  const winMenuBtn = document.getElementById('winMenuBtn');
  const menuEl = document.getElementById('menu');
  const hudEl = document.getElementById('hud');
  const playIceBtn = document.getElementById('playIce');
  const playFlowBtn = document.getElementById('playFlow');
  const playExpBtn = document.getElementById('playExp');
  const menuBtn = document.getElementById('menuBtn');
  const restartHudBtn = document.getElementById('restartHudBtn');
  const winLevelEl = document.getElementById('winLevel');
  const rankForm = document.getElementById('rankForm');
  const rankNameInput = document.getElementById('rankName');
  const rankSubmitBtn = document.getElementById('rankSubmit');
  const rankStatusEl = document.getElementById('rankStatus');
  const rankLevelTag = document.getElementById('rankLevelTag');
  const rankNoteEl = document.getElementById('rankNote');
  const rankTable = document.getElementById('rankTable');
  const rankColValueEl = document.getElementById('rankColValue');
  const rankBody = document.getElementById('rankBody');
  const rankEmpty = document.getElementById('rankEmpty');
  const menuRankBtn = document.getElementById('menuRankBtn');
  const rankBoardEl = document.getElementById('rankBoard');
  const rankBoardClose = document.getElementById('rankBoardClose');
  const boardBodies = {
    ice: document.getElementById('boardIce'),
    evergreen: document.getElementById('boardEvergreen'),
    saltos: document.getElementById('boardSaltos'),
  };
  // Buzón de sugerencias (modal desde la pantalla inicial)
  const suggestBoxEl = document.getElementById('suggestBox');
  const suggestCloseEl = document.getElementById('suggestClose');
  const suggestFormEl = document.getElementById('suggestForm');
  const suggestNameInput = document.getElementById('suggestName');
  const suggestTextInput = document.getElementById('suggestText');
  const suggestSubmitBtn = document.getElementById('suggestSubmit');
  const suggestStatusEl = document.getElementById('suggestStatus');
  const suggestCountEl = document.getElementById('suggestCount');
  const menuSuggestBtn = document.getElementById('menuSuggestBtn');
  const musicEl = document.getElementById('music');

  let screen = 'menu';        // 'menu' (pantalla inicial) | 'play'
  let menuAngle = 0.62;       // órbita de fondo del menú
  const game = {
    starIndex: 0,
    started: false,    // el coche se suelta con la primera orden de conducción
    timing: false,     // el cronómetro corre desde que se coge la 1.ª estrella
    startTime: 0, elapsed: 0, finished: false, finalTime: 0,
    // Modo salto (pantalla de saltos): altura sobre el borde de la rampa (y = CFG.H)
    air: false,        // true mientras el coche está en el aire
    airPeak: 0,        // altura máxima (y absoluta) del salto en curso
    airX: 0, airZ: 0,  // punto (x, z) donde empezó el vuelo actual
    airFromKicker: false, // vuelo actual ya empezado a la altura del labio + 0,2 m (con alas)
    currentJump: 0,    // altura en curso sobre el labio (m), en vivo
    currentDist: 0,    // distancia horizontal en curso desde el despegue (m)
    lastJump: 0,       // distancia horizontal del último salto válido (m)
    lastHeight: 0,     // altura máxima del último salto válido (m)
    bestJump: 0,       // récord de la sesión: distancia horizontal (m)
    stallToasted: false, // ya se ha avisado con ¡STALL! en esta pérdida
  };

  function fmtTime(t) {
    const m = Math.floor(t / 60);
    const sec = t - m * 60;
    const ss = sec.toFixed(2);
    return m > 0 ? m + ':' + ss.padStart(5, '0') : ss;
  }

  // ---------------------------------------------------------------------------
  // Música: "Usurbilgo Txorien Libertadea" (assets/usurbilgo-txoriak.mp3).
  // Suena en bucle mientras juegas y se para al volver al menú. Los navegadores
  // solo permiten audio tras un gesto del usuario (pulsar JUGAR / una tecla),
  // así que play() se lanza desde esas acciones y los rechazos se ignoran.
  // ---------------------------------------------------------------------------
  let musicWanted = false;   // true mientras estamos en una partida
  // Silencio de música: botón ♫ del HUD (junto a ☰ y ↻). Se recuerda entre
  // partidas y recargas en localStorage (clave nff_music_muted).
  const MUSIC_MUTED_KEY = 'nff_music_muted';
  let musicMuted = false;
  try { musicMuted = window.localStorage.getItem(MUSIC_MUTED_KEY) === '1'; } catch (e) {}
  const muteBtnEl = document.getElementById('muteBtn');
  if (musicEl) {
    musicEl.volume = 0.6;
    musicEl.loop = true;
  }

  function updateMuteBtn() {
    if (musicEl) musicEl.muted = musicMuted;
    if (!muteBtnEl) return;
    muteBtnEl.classList.toggle('music-off', musicMuted);
    muteBtnEl.setAttribute('aria-pressed', musicMuted ? 'true' : 'false');
    muteBtnEl.setAttribute('aria-label', musicMuted ? 'Activar música' : 'Silenciar música');
    muteBtnEl.title = musicMuted ? 'Activar música' : 'Silenciar música';
  }

  function setMusicMuted(muted) {
    musicMuted = !!muted;
    try { window.localStorage.setItem(MUSIC_MUTED_KEY, musicMuted ? '1' : '0'); } catch (e) {}
    updateMuteBtn();
    if (!musicMuted) resumeMusic();
  }

  updateMuteBtn();
  if (muteBtnEl) {
    muteBtnEl.addEventListener('click', function () {
      setMusicMuted(!musicMuted);
      // soltar el foco para que Espacio/Enter no vuelvan a pulsarlo sin querer
      try { muteBtnEl.blur(); } catch (e) {}
    });
  }

  function startMusic(fromStart) {
    if (!musicEl) return;
    musicWanted = true;
    if (fromStart) {
      try { musicEl.currentTime = 0; } catch (e) {}
    }
    try {
      const p = musicEl.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  function stopMusic() {
    musicWanted = false;
    if (!musicEl) return;
    try { musicEl.pause(); } catch (e) {}
    try { musicEl.currentTime = 0; } catch (e) {}
  }

  // Reintenta la reproducción si el navegador la bloqueó o el móvil la pausó
  // al cambiar de app; se llama en cuanto hay una pulsación durante el juego.
  function resumeMusic() {
    if (!musicEl || !musicWanted || !musicEl.paused) return;
    try {
      const p = musicEl.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) {}
  }

  function showWin() {
    winTitleEl.textContent = '¡8 ESTRELLAS!';
    winLabelEl.textContent = 'TIEMPO';
    winTimeEl.textContent = fmtTime(game.finalTime);
    clearInput();
    winEl.hidden = false;
    openRanking();
  }

  // --- Modo salto (pantalla de saltos) ---------------------------------------
  // El récord es la DISTANCIA HORIZONTAL recorrida en el aire desde que el
  // coche despega del kicker hasta que vuelve a tocar la ladera. Un salto
  // cuenta si despegó del kicker y la distancia es >= jumpMin (15 m).
  // La altura (máxima sobre el labio) se sigue mostrando en el contador verde.
  function showJumpWin(dist, height, isRecord) {
    winTitleEl.textContent = isRecord ? '¡NUEVO RÉCORD!' : '¡SALTO VÁLIDO!';
    winLabelEl.textContent = 'DISTANCIA DEL SALTO';
    winTimeEl.textContent = dist.toFixed(2) + ' m';
    clearInput();
    winEl.hidden = false;
    openRanking();
  }

  function registerJump(dist, height) {
    game.lastJump = dist;
    game.lastHeight = height;
    const isRecord = dist > game.bestJump + 1e-6;
    if (isRecord) game.bestJump = dist;
    game.finished = true;   // se congela la partida y se muestra el panel
    showJumpWin(dist, height, isRecord);
  }

  // Altura del labio del kicker: las marcas de altura se miden desde aquí.
  function jumpBaseY() {
    return CFG.H + ((SPIRALS.length && SPIRALS[0].eLip) ? SPIRALS[0].eLip : 0);
  }

  // Margen (m) por encima de la altura del labio a partir del cual el coche
  // "empieza a volar" (se activan las alas y cuenta el salto).
  const JUMP_START_MARGIN = 0.2;

  // Se llama cada frame durante el juego: detecta el despegue (guarda el punto
  // de salida), sigue la distancia horizontal y la altura en el aire, y al
  // aterrizar (tocar la ladera) valida el salto.
  function updateJumpState() {
    if (!activeLevel || !activeLevel.jumpMin) return;
    if (screen !== 'play' || !game.started || game.finished) return;
    const base = jumpBaseY();
    if (!car.grounded) {
      if (!game.air) {
        game.air = true;
        game.airPeak = car.pos.y;
        game.airX = car.pos.x;
        game.airZ = car.pos.z;
        game.airFromKicker = false;
      } else if (car.pos.y > game.airPeak) {
        game.airPeak = car.pos.y;
      }
      // EMPEZAR A VOLAR: en cuanto el coche está en el aire a la altura del
      // final de la rampa (labio = CFG.H + eLip = 20 m) + un poco (0,2 m) →
      // game.airFromKicker = true: se despliegan las alas, el coche empieza a
      // planear y el salto cuenta. Es una condición de ALTURA ABSOLUTA (no
      // depende de dónde despegó exactamente, así no falla si se sale un poco
      // antes o después del labio); los saltitos dentro del canal, mucho más
      // bajos que el labio, no la cumplen y no activan las alas.
      if (!game.airFromKicker && car.pos.y >= base + JUMP_START_MARGIN) {
        game.airFromKicker = true;
        // el vuelo arranca con las alas limpias: planeo neutro y sin pérdida
        car.stalled = false;
        car.pitch = -WING_GLIDE_ANG;
      }
      game.currentJump = Math.max(0, game.airPeak - base);
      game.currentDist = Math.hypot(car.pos.x - game.airX, car.pos.z - game.airZ);
      // Pérdida (stall): ya no hay caja de flyspeed en el HUD; se avisa una vez
      // por pérdida con el toast ¡STALL! (mientras el coche cae en picado).
      if (game.airFromKicker && car.stalled) {
        if (!game.stallToasted) {
          game.stallToasted = true;
          toast('¡STALL!');
        }
      } else if (!car.stalled) {
        game.stallToasted = false;
      }
    } else if (game.air) {
      game.air = false;
      const dist = Math.hypot(car.pos.x - game.airX, car.pos.z - game.airZ);
      const h = Math.max(0, game.airPeak - base);
      const fromKicker = game.airFromKicker;
      game.currentJump = 0;
      game.currentDist = 0;
      game.airFromKicker = false;
      game.stallToasted = false;
      if (fromKicker && dist >= activeLevel.jumpMin) registerJump(dist, h);
    }
  }

  // Aceleradores: bandas que cruzan el canal (en el arco, según φ) o la rampa
  // recta (según s, el último acelerón); al pisarlas dan un empujón hacia
  // delante (en la dirección del coche) y un aviso. Cooldown de 2 s por banda.
  function updateBoosts(dt) {
    if (!BOOSTS.length || !SPIRALS.length) return;
    for (let i = 0; i < BOOSTS.length; i++) {
      if (BOOSTS[i].cool > 0) BOOSTS[i].cool -= dt;
    }
    if (screen !== 'play' || !game.started || game.finished) return;
    const sp = SPIRALS[0];
    const phi = spiralPhiAt(sp, car.pos.x, car.pos.z);
    const ck = kickerPosAt(sp, car.pos.x, car.pos.z);
    const ckS = ck ? ck.s : -1;           // copiar: surfaceY() reutiliza _ck
    const fwdSpeed = car.vel.x * sp.t0x + car.vel.z * sp.t0z;
    for (let i = 0; i < BOOSTS.length; i++) {
      const b = BOOSTS[i];
      if (b.cool > 0) continue;
      let hit = false;
      if (b.kicker) {
        // Último acelerón, en la propia rampa: dispara al pasar por su zona hacia
        // delante aunque el coche vaya dando un saltito sobre la superficie.
        if (ckS >= 0 && Math.abs(ckS - b.s) <= b.half && fwdSpeed > 1 &&
            (car.grounded || (car.pos.y - surfaceY(car.pos.x, car.pos.z)) < 2.5)) {
          hit = true;
        }
      } else if (car.grounded && phi >= 0 && Math.abs(phi - b.phi) <= b.half) {
        hit = true;
      }
      if (hit) {
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        car.vel.x += fx * b.power;
        car.vel.z += fz * b.power;
        b.cool = 2.0;
        toast(b.msg || '¡ACELERÓN!');
      }
    }
  }

  function collectStar() {
    const got = game.starIndex + 1;
    const s = starObjs[game.starIndex];
    if (s) s.group.visible = false;
    game.starIndex = got;

    // El cronómetro empieza a contar justo al coger la primera estrella.
    if (got === 1 && !game.timing) {
      game.timing = true;
      game.startTime = performance.now();
      game.elapsed = 0;
    }

    if (got >= starObjs.length) {
      if (game.timing) game.elapsed = (performance.now() - game.startTime) / 1000;
      game.finished = true;
      game.finalTime = game.elapsed;
      showWin();
      return;
    }
    if (got === 1) toast('¡TIEMPO EN MARCHA!');
    else toast('ESTRELLA ' + got + '/' + starObjs.length);
    starObjs[got].group.visible = true;
  }

  // Durante el juego no se muestra título ni descripción: solo el título de la
  // pestaña y, al terminar, el nombre de la pantalla en el panel de victoria.
  function applyLevelLabels() {
    if (!activeLevel) return;
    document.title = 'Need for Flow — ' + activeLevel.title;
    // En la pantalla del salto los marcadores de estrellas/tiempo pasan a ser
    // salto actual y récord de la sesión (en metros).
    // (El HUD no tiene contador aparte de "km/h aire": en la pantalla de saltos
    // se queda solo el contador normal de velocidad, que ya marca la velocidad
    // real del coche también en el aire.)
    const jump = !!activeLevel.jumpMin;
    ui.stat2Label.textContent = jump ? 'dist. (m)' : '★';
    ui.stat3Label.textContent = jump ? 'récord (m)' : 's';
  }

  // Empieza una pantalla: construye su mundo, muestra el HUD y reinicia el juego.
  function startLevel(id) {
    clearInput();
    closeRankBoard();
    setLevel(id);
    applyLevelLabels();
    screen = 'play';
    menuEl.hidden = true;
    hudEl.hidden = false;
    carGroup.visible = true;
    restartGame();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // Vuelve a la pantalla inicial (el nivel actual queda de fondo, orbitando).
  function showMenu() {
    clearInput();
    if (!activeLevel) {
      setLevel('ice');
      applyLevelLabels();
    }
    screen = 'menu';
    stopMusic();
    winEl.hidden = true;
    jumpDistTagEl.hidden = true;
    jumpHeightTagEl.hidden = true;
    hudEl.hidden = true;
    menuEl.hidden = false;
    carGroup.visible = false;
    reset();
    for (let i = 0; i < starObjs.length; i++) starObjs[i].group.visible = (i === 0);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function restartGame() {
    reset();
    clearInput();
    game.starIndex = 0;
    game.started = false;
    game.timing = false;
    game.startTime = 0;
    game.elapsed = 0;
    game.finished = false;
    game.finalTime = 0;
    game.air = false;
    game.airPeak = 0;
    game.airFromKicker = false;
    game.currentJump = 0;
    game.currentDist = 0;
    game.lastJump = 0;
    game.lastHeight = 0;
    for (let i = 0; i < BOOSTS.length; i++) BOOSTS[i].cool = 0;
    winEl.hidden = true;
    jumpDistTagEl.hidden = true;
    jumpHeightTagEl.hidden = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    for (let i = 0; i < starObjs.length; i++) starObjs[i].group.visible = false;
    if (starObjs.length) starObjs[0].group.visible = true;
    // La música arranca de principio en cada partida / reinicio (botón JUGAR,
    // REINICIAR, icono ↻ o tecla R).
    if (screen === 'play') startMusic(true);
  }

  function updateGame(dt) {
    // La estrella que toca gira siempre (en el menú, la primera del nivel de fondo).
    const starSlot = screen === 'menu' ? 0 : (game.finished ? -1 : game.starIndex);
    const cur = starSlot >= 0 ? starObjs[starSlot] : null;
    if (cur) {
      const now = performance.now() * 0.001;
      cur.mesh.rotation.y += dt * 2.2;
      cur.ring.rotation.z += dt * 1.4;
      cur.group.position.y = cur.baseY + Math.sin(now * 2.3) * 0.18;
    }
    if (screen !== 'play' || game.finished) return;

    // El coche se suelta con la primera orden de conducción, pero el cronómetro
    // no empieza a contar hasta que se coge la primera estrella (ver collectStar).
    if (!game.started) {
      if (input.throttle > 0 || input.brake > 0 || input.steer !== 0 || input.handbrake) {
        game.started = true;
      } else {
        return;
      }
    }
    if (game.timing) game.elapsed = (performance.now() - game.startTime) / 1000;

    const s = starObjs[game.starIndex];
    if (!s) return;

    // Recogida: cerca en horizontal y a ras de suelo (no vale pasar muy alto).
    const dx = car.pos.x - s.x;
    const dz = car.pos.z - s.z;
    if (dx * dx + dz * dz < 2.8 * 2.8 && Math.abs(car.pos.y - s.groundY) < 4.5) {
      collectStar();
    }
  }

  restartBtn.addEventListener('click', restartGame);
  restartHudBtn.addEventListener('click', restartGame);
  winMenuBtn.addEventListener('click', showMenu);
  menuBtn.addEventListener('click', showMenu);
  playIceBtn.addEventListener('click', function () { startLevel('ice'); });
  playFlowBtn.addEventListener('click', function () { startLevel('evergreen'); });
  playExpBtn.addEventListener('click', function () { startLevel('saltos'); });

  // ---------------------------------------------------------------------------
  // Ranking oficial (Supabase, API REST con fetch; sin librerías externas)
  //
  // Configuración en js/ranking-config.js (URL del proyecto + clave pública).
  // Tablas creadas con supabase/schema.sql (sin borrar nunca datos anteriores):
  //   - `scores`:       (id, created_at, name, level, time_ms, stars) para las
  //                     pantallas de hielo (level = 'ice' | 'evergreen'); top 10
  //                     por MENOR tiempo.
  //   - `jump_scores`:  (id, created_at, name, distance_m, height_m) para
  //                     SALTOS; top 10 por MAYOR distancia.
  // RLS deja leer e insertar al rol anon, nada más (no se puede editar ni borrar).
  // ---------------------------------------------------------------------------
  const RANK_LIMIT = 10;
  const RANK_LEVELS = { ice: 'POOLS DE HIELO', evergreen: 'EVERGREEN FLOW' };
  const RANK_NAME_KEY = 'nff_rank_name';
  const ranking = {
    ownId: null,        // id de la fila guardada en esta ronda (para resaltarla)
    submitting: false,
    submitted: false,
    rows: [],
    jump: false,        // el ranking mostrado es el de saltos (distancia)
    token: 0,           // descarta respuestas de peticiones antiguas
  };

  function rankingConfig() {
    const c = window.RANKING_CONFIG || {};
    const url = String(c.url || '').trim().replace(/\/+$/, '');
    const key = String(c.anonKey || c.key || '').trim();
    const table = String(c.table || 'scores').trim() || 'scores';
    const jumpTable = String(c.jumpTable || 'jump_scores').trim() || 'jump_scores';
    const suggestTable = String(c.suggestTable || 'suggestions').trim() || 'suggestions';
    return {
      url: url, key: key, table: table, jumpTable: jumpTable, suggestTable: suggestTable,
      ready: /^https?:\/\//i.test(url) && key.length > 10,
    };
  }

  // ¿Esta pantalla usa el ranking de saltos (distancia) en vez del de tiempos?
  function isJumpLevel(def) {
    return !!(def && def.jumpMin);
  }

  // Distancia en metros con un decimal: "123.4 m".
  function fmtMeters(v) {
    return (Math.round((Number(v) || 0) * 10) / 10).toFixed(1) + ' m';
  }

  function rankingFetch(path, options) {
    const cfg = rankingConfig();
    if (!cfg.ready) return Promise.reject(new Error('not-configured'));
    const opts = options || {};
    const headers = Object.assign({
      apikey: cfg.key,
      Authorization: 'Bearer ' + cfg.key,
      Accept: 'application/json',
    }, opts.headers || {});
    const init = {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body,
      cache: 'no-store',
    };
    let timer = 0;
    if (window.AbortController) {
      const ctrl = new window.AbortController();
      init.signal = ctrl.signal;
      timer = window.setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 15000);
    }
    return window.fetch(cfg.url + '/rest/v1/' + path, init).then(
      function (res) { window.clearTimeout(timer); return res; },
      function (err) { window.clearTimeout(timer); throw err; }
    );
  }

  function describeRankError(err) {
    const m = String((err && err.message) || err || '');
    if (m === 'not-configured') return 'Supabase sin configurar en js/ranking-config.js';
    if (m === 'http-401' || m === 'http-403') return 'permisos denegados: revisa las políticas RLS de la tabla';
    if (m === 'http-404') return 'la tabla no existe: ejecuta supabase/schema.sql en Supabase';
    if (m === 'http-400' || m === 'http-409') return 'datos rechazados por la tabla';
    if (m === 'AbortError' || /abort|timed? ?out/i.test(m)) return 'tiempo de espera agotado';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'sin conexión con Supabase';
    return m || 'error desconocido';
  }

  function loadRankName() {
    try { return window.localStorage.getItem(RANK_NAME_KEY) || ''; } catch (e) { return ''; }
  }

  function saveRankName(name) {
    try { window.localStorage.setItem(RANK_NAME_KEY, name); } catch (e) {}
  }

  function cleanRankName(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 16)
      .trim();
  }

  function setRankEmpty(text) {
    rankTable.hidden = true;
    rankEmpty.hidden = false;
    rankEmpty.textContent = text;
  }

  function setRankStatus(text, kind) {
    rankStatusEl.textContent = text || '';
    rankStatusEl.className = 'rank-status' + (kind ? ' ' + kind : '');
  }

  // Pintado con DOM + textContent: los nombres de otros jugadores nunca se
  // interpretan como HTML. En SALTOS la tercera columna es la distancia.
  function renderRanking() {
    const rows = ranking.rows || [];
    const jump = ranking.jump;
    rankBody.textContent = '';
    if (rankColValueEl) rankColValueEl.textContent = jump ? 'DISTANCIA' : 'TIEMPO';
    if (!rows.length) {
      setRankEmpty(jump
        ? 'Aún no hay saltos guardados en esta pantalla. ¡Sé el primero en guardar el tuyo!'
        : 'Aún no hay tiempos en esta pantalla. ¡Sé el primero en guardar el tuyo!');
      return;
    }
    rankEmpty.hidden = true;
    rankTable.hidden = false;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const tr = document.createElement('tr');
      if (ranking.ownId != null && row.id === ranking.ownId) tr.className = 'own';
      const tdPos = document.createElement('td');
      tdPos.className = 'rank-pos';
      tdPos.textContent = '#' + (i + 1);
      const tdName = document.createElement('td');
      tdName.className = 'rank-name';
      tdName.textContent = String(row.name == null ? '' : row.name);
      const tdTime = document.createElement('td');
      tdTime.className = 'rank-time';
      tdTime.textContent = jump ? fmtMeters(row.distance_m) : fmtTime((Number(row.time_ms) || 0) / 1000);
      tr.appendChild(tdPos);
      tr.appendChild(tdName);
      tr.appendChild(tdTime);
      rankBody.appendChild(tr);
    }
  }

  // Top 10 de la pantalla: en hielo, menor tiempo primero; en SALTOS, mayor
  // distancia primero (en empates, el más antiguo antes).
  function loadRanking(levelId) {
    const cfg = rankingConfig();
    if (!cfg.ready) return Promise.resolve();
    const jump = isJumpLevel(activeLevel);
    const token = ++ranking.token;
    const path = jump
      ? encodeURIComponent(cfg.jumpTable) +
        '?select=id,name,distance_m,height_m,created_at' +
        '&order=distance_m.desc,created_at.asc' +
        '&limit=' + RANK_LIMIT
      : encodeURIComponent(cfg.table) +
        '?select=id,name,time_ms,created_at' +
        '&level=eq.' + encodeURIComponent(levelId) +
        '&order=time_ms.asc,created_at.asc' +
        '&limit=' + RANK_LIMIT;
    return rankingFetch(path).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
      return res.json();
    }).then(function (rows) {
      if (token !== ranking.token) return;
      if (!activeLevel || activeLevel.id !== levelId) return;
      ranking.jump = jump;
      ranking.rows = Array.isArray(rows) ? rows : [];
      renderRanking();
    }).catch(function (err) {
      if (token !== ranking.token) return;
      setRankEmpty('No se pudo cargar el ranking: ' + describeRankError(err) + '.');
    });
  }

  // Puesto oficial recién guardado (hielo): filas con tiempo <= al mío (acabo
  // de insertarme, así que en empates soy el más moderno y voy detrás).
  function fetchRankPosition(cfg, levelId, timeMs) {
    const path = encodeURIComponent(cfg.table) +
      '?select=id&level=eq.' + encodeURIComponent(levelId) +
      '&time_ms=lte.' + timeMs + '&limit=1000';
    return rankingFetch(path).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
      return res.json();
    }).then(function (rows) {
      return Array.isArray(rows) && rows.length ? rows.length : null;
    });
  }

  // Puesto oficial recién guardado (SALTOS): filas con distancia >= a la mía.
  function fetchJumpRankPosition(cfg, dist) {
    const path = encodeURIComponent(cfg.jumpTable) +
      '?select=id&distance_m=gte.' + encodeURIComponent(String(dist)) + '&limit=1000';
    return rankingFetch(path).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
      return res.json();
    }).then(function (rows) {
      return Array.isArray(rows) && rows.length ? rows.length : null;
    });
  }

  // Se llama al aparecer el panel de victoria: prepara el formulario y carga el ranking.
  function openRanking() {
    const cfg = rankingConfig();
    const levelId = activeLevel ? activeLevel.id : 'ice';
    const jump = isJumpLevel(activeLevel);
    ranking.ownId = null;
    ranking.submitting = false;
    ranking.submitted = false;
    ranking.rows = [];
    ranking.jump = jump;
    ranking.token++;
    rankBody.textContent = '';
    rankNameInput.disabled = false;
    rankSubmitBtn.disabled = false;
    rankSubmitBtn.textContent = 'GUARDAR';
    setRankStatus('', '');
    winLevelEl.textContent = activeLevel ? activeLevel.title : '';
    rankLevelTag.textContent = jump ? (activeLevel ? activeLevel.title : 'SALTOS') : (RANK_LEVELS[levelId] || (activeLevel ? activeLevel.title : ''));
    if (rankColValueEl) rankColValueEl.textContent = jump ? 'DISTANCIA' : 'TIEMPO';
    if (rankNoteEl) {
      rankNoteEl.textContent = jump
        ? 'Top 10 · mayores distancias de esta pantalla, de mayor a menor'
        : 'Top 10 · mejores tiempos de esta pantalla, de menor a mayor';
    }
    const saved = loadRankName();
    if (saved) rankNameInput.value = saved;
    if (!jump && !RANK_LEVELS[levelId]) {
      // Otras pantallas sin ranking oficial.
      setRankEmpty('Esta pantalla no guarda marcas en el ranking.');
      rankSubmitBtn.disabled = true;
      rankNameInput.disabled = true;
      return;
    }
    if (!cfg.ready) {
      setRankEmpty('Ranking no configurado: añade la URL y la clave pública de Supabase en js/ranking-config.js.');
      rankSubmitBtn.disabled = true;
      return;
    }
    setRankEmpty('Cargando ranking…');
    // Foco en el campo para escribir el nombre directamente (el coche ya no
    // recibe teclas mientras se escribe).
    window.setTimeout(function () {
      if (winEl.hidden || screen !== 'play' || ranking.submitted) return;
      try { rankNameInput.focus(); rankNameInput.select(); } catch (e) {}
    }, 80);
    loadRanking(levelId);
  }

  function submitScore() {
    if (ranking.submitting || ranking.submitted) return;
    if (screen !== 'play' || !activeLevel || !game.finished) return;
    const cfg = rankingConfig();
    const jump = isJumpLevel(activeLevel);
    const levelId = activeLevel.id;
    if (!jump && !RANK_LEVELS[levelId]) {
      setRankStatus('Esta pantalla no guarda marcas en el ranking.', 'err');
      return;
    }
    const name = cleanRankName(rankNameInput.value);
    if (!name) {
      setRankStatus('Escribe un nombre (1–16 caracteres) para guardar ' + (jump ? 'tu salto.' : 'tu tiempo.'), 'err');
      try { rankNameInput.focus(); } catch (e) {}
      return;
    }
    rankNameInput.value = name;
    if (!cfg.ready) {
      setRankStatus('Ranking no configurado: añade la URL y la clave pública en js/ranking-config.js.', 'err');
      return;
    }
    // En SALTOS se guarda la distancia (m, 1 decimal) y la altura máxima; en las
    // pantallas de hielo, el tiempo en milisegundos.
    const dist = Math.min(9999.9, Math.max(0, Math.round(game.lastJump * 10) / 10));
    const height = Math.min(999.9, Math.max(0, Math.round(game.lastHeight * 10) / 10));
    const timeMs = Math.max(1, Math.round(game.finalTime * 1000));
    const url = encodeURIComponent(jump ? cfg.jumpTable : cfg.table);
    const body = jump
      ? { name: name, distance_m: dist, height_m: height }
      : { name: name, level: levelId, time_ms: timeMs, stars: 8 };
    ranking.submitting = true;
    rankSubmitBtn.disabled = true;
    rankSubmitBtn.textContent = 'GUARDANDO…';
    setRankStatus(jump ? 'Guardando tu salto en el ranking oficial…' : 'Guardando tu tiempo en el ranking oficial…', '');
    rankingFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      body: JSON.stringify(body),
    }).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
      return res.json().catch(function () { return null; });
    }).then(function (data) {
      const row = Array.isArray(data) && data.length ? data[0] : null;
      ranking.submitting = false;
      ranking.submitted = true;
      ranking.ownId = row && row.id != null ? row.id : null;
      rankNameInput.value = name;
      rankNameInput.disabled = true;
      rankSubmitBtn.textContent = 'GUARDADO ✓';
      saveRankName(name);
      const posP = jump ? fetchJumpRankPosition(cfg, dist) : fetchRankPosition(cfg, levelId, timeMs);
      return posP.catch(function () { return null; }).then(function (pos) {
        if (screen !== 'play' || winEl.hidden) return;
        const label = jump ? (activeLevel.title || 'SALTOS') : (RANK_LEVELS[levelId] || activeLevel.title);
        const mark = jump ? fmtMeters(dist) : fmtTime(timeMs / 1000);
        if (pos != null) {
          setRankStatus('¡Guardado! ' + (jump ? 'Tu salto (' : 'Tu tiempo (') + mark + ') entra en el ranking oficial en el puesto #' + pos + ' de ' + label + '.', 'ok');
        } else {
          setRankStatus('¡Guardado en el ranking oficial! ' + mark + '.', 'ok');
        }
        return loadRanking(levelId);
      });
    }).catch(function (err) {
      ranking.submitting = false;
      rankSubmitBtn.disabled = false;
      rankSubmitBtn.textContent = 'GUARDAR';
      if (screen !== 'play' || winEl.hidden) return;
      setRankStatus('No se pudo guardar: ' + describeRankError(err) + '. Inténtalo de nuevo.', 'err');
    });
  }

  rankForm.addEventListener('submit', function (e) {
    e.preventDefault();
    submitScore();
  });

  // ---------------------------------------------------------------------------
  // Ranking desde la pantalla inicial: modal con el top 10 de las tres pantallas
  // (Pools de hielo y Evergreen Flow por tiempo; SALTOS por distancia)
  // ---------------------------------------------------------------------------
  let boardToken = 0;

  function boardMessage(el, text) {
    el.textContent = '';
    const p = document.createElement('p');
    p.className = 'board-msg';
    p.textContent = text;
    el.appendChild(p);
  }

  function boardTable(el, rows, jump) {
    el.textContent = '';
    const table = document.createElement('table');
    table.className = 'rank-table';
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    const heads = ['#', 'JUGADOR', jump ? 'DISTANCIA' : 'TIEMPO'];
    for (let h = 0; h < heads.length; h++) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = heads[h];
      htr.appendChild(th);
    }
    thead.appendChild(htr);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const tr = document.createElement('tr');
      const tdPos = document.createElement('td');
      tdPos.className = 'rank-pos';
      tdPos.textContent = '#' + (i + 1);
      const tdName = document.createElement('td');
      tdName.className = 'rank-name';
      tdName.textContent = String(row.name == null ? '' : row.name);
      const tdTime = document.createElement('td');
      tdTime.className = 'rank-time';
      tdTime.textContent = jump ? fmtMeters(row.distance_m) : fmtTime((Number(row.time_ms) || 0) / 1000);
      tr.appendChild(tdPos);
      tr.appendChild(tdName);
      tr.appendChild(tdTime);
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    el.appendChild(table);
  }

  function loadBoardLevel(levelId, token) {
    const el = boardBodies[levelId];
    if (!el) return;
    const cfg = rankingConfig();
    if (!cfg.ready) {
      boardMessage(el, 'Ranking no configurado: añade la URL y la clave pública de Supabase en js/ranking-config.js.');
      return;
    }
    boardMessage(el, 'Cargando ranking…');
    const jump = (levelId === 'saltos');
    const path = jump
      ? encodeURIComponent(cfg.jumpTable) +
        '?select=id,name,distance_m,created_at' +
        '&order=distance_m.desc,created_at.asc' +
        '&limit=' + RANK_LIMIT
      : encodeURIComponent(cfg.table) +
        '?select=id,name,time_ms,created_at' +
        '&level=eq.' + encodeURIComponent(levelId) +
        '&order=time_ms.asc,created_at.asc' +
        '&limit=' + RANK_LIMIT;
    rankingFetch(path).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
      return res.json();
    }).then(function (rows) {
      if (token !== boardToken) return;
      if (!Array.isArray(rows) || !rows.length) {
        boardMessage(el, jump ? 'Aún no hay saltos guardados. ¡Sé el primero!' : 'Aún no hay tiempos en esta pantalla. ¡Sé el primero!');
        return;
      }
      boardTable(el, rows, jump);
    }).catch(function (err) {
      if (token !== boardToken) return;
      boardMessage(el, 'No se pudo cargar: ' + describeRankError(err) + '.');
    });
  }

  function openRankBoard() {
    const token = ++boardToken;
    rankBoardEl.hidden = false;
    loadBoardLevel('ice', token);
    loadBoardLevel('evergreen', token);
    loadBoardLevel('saltos', token);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function closeRankBoard() {
    boardToken++;
    if (rankBoardEl) rankBoardEl.hidden = true;
  }

  menuRankBtn.addEventListener('click', openRankBoard);
  rankBoardClose.addEventListener('click', closeRankBoard);
  rankBoardEl.addEventListener('click', function (e) {
    if (e.target === rankBoardEl) closeRankBoard();
  });

  // ---------------------------------------------------------------------------
  // Buzón de sugerencias (botón «¿A QUÉ QUIERES JUGAR MAÑANA?» del menú)
  //
  // Envía el mensaje a Supabase, a la tabla `suggestions` (id, created_at, name,
  // message). La tabla tiene RLS de SOLO INSERCIÓN para anon: desde el juego
  // (ni desde fuera con la clave pública) no se puede leer nada; las sugerencias
  // solo se ven en el panel de Supabase (Table Editor → suggestions).
  // ---------------------------------------------------------------------------
  const SUGGEST_MAX = 1000;
  const suggestState = { sending: false };

  function cleanSuggestName(value) {
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 24)
      .trim();
  }

  function cleanSuggestText(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, SUGGEST_MAX)
      .trim();
  }

  function setSuggestStatus(text, kind) {
    suggestStatusEl.textContent = text || '';
    suggestStatusEl.className = 'rank-status' + (kind ? ' ' + kind : '');
  }

  function updateSuggestCount() {
    suggestCountEl.textContent = suggestTextInput.value.length + '/' + SUGGEST_MAX;
  }

  // Al volver a escribir tras un envío correcto se reactiva el botón ENVIAR.
  function onSuggestEdit() {
    updateSuggestCount();
    if (!suggestState.sending && suggestSubmitBtn.textContent !== 'ENVIAR') {
      suggestSubmitBtn.disabled = false;
      suggestSubmitBtn.textContent = 'ENVIAR';
      if (suggestStatusEl.classList.contains('ok')) setSuggestStatus('', '');
    }
  }

  function resetSuggestForm(keepName) {
    suggestState.sending = false;
    if (!keepName) suggestNameInput.value = '';
    suggestTextInput.value = '';
    suggestSubmitBtn.disabled = false;
    suggestSubmitBtn.textContent = 'ENVIAR';
    suggestNameInput.disabled = false;
    suggestTextInput.disabled = false;
    setSuggestStatus('', '');
    updateSuggestCount();
  }

  function openSuggestBox() {
    if (!suggestBoxEl) return;
    closeRankBoard();
    resetSuggestForm(true);
    if (!suggestNameInput.value) suggestNameInput.value = cleanSuggestName(loadRankName());
    suggestBoxEl.hidden = false;
    window.setTimeout(function () {
      if (suggestBoxEl.hidden) return;
      try { suggestTextInput.focus(); } catch (e) {}
    }, 60);
  }

  function closeSuggestBox() {
    if (!suggestBoxEl) return;
    suggestBoxEl.hidden = true;
    resetSuggestForm(true);
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  function submitSuggestion() {
    if (suggestState.sending) return;
    const message = cleanSuggestText(suggestTextInput.value);
    if (!message) {
      setSuggestStatus('Escribe tu sugerencia, idea o bug antes de enviar.', 'err');
      try { suggestTextInput.focus(); } catch (e) {}
      return;
    }
    const name = cleanSuggestName(suggestNameInput.value);
    suggestTextInput.value = message;
    updateSuggestCount();
    const cfg = rankingConfig();
    if (!cfg.ready) {
      setSuggestStatus('Buzón no configurado: añade la URL y la clave pública de Supabase en js/ranking-config.js.', 'err');
      return;
    }
    suggestState.sending = true;
    suggestSubmitBtn.disabled = true;
    suggestSubmitBtn.textContent = 'ENVIANDO…';
    suggestNameInput.disabled = true;
    suggestTextInput.disabled = true;
    setSuggestStatus('Enviando tu mensaje…', '');
    rankingFetch(encodeURIComponent(cfg.suggestTable), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ name: name, message: message }),
    }).then(function (res) {
      if (!res.ok) throw new Error('http-' + res.status);
    }).then(function () {
      suggestState.sending = false;
      setSuggestStatus('¡Enviado! Muchas gracias: lo leeré en Supabase.', 'ok');
      suggestSubmitBtn.textContent = 'ENVIADO ✓';
      suggestSubmitBtn.disabled = true;
      suggestTextInput.value = '';
      suggestTextInput.disabled = false;
      suggestNameInput.disabled = false;
      updateSuggestCount();
      try { suggestTextInput.focus(); } catch (e) {}
    }).catch(function (err) {
      suggestState.sending = false;
      suggestSubmitBtn.disabled = false;
      suggestSubmitBtn.textContent = 'ENVIAR';
      suggestNameInput.disabled = false;
      suggestTextInput.disabled = false;
      if (suggestBoxEl.hidden) return;
      setSuggestStatus('No se pudo enviar: ' + describeRankError(err) + '. Inténtalo de nuevo.', 'err');
    });
  }

  if (suggestBoxEl) {
    menuSuggestBtn.addEventListener('click', openSuggestBox);
    suggestCloseEl.addEventListener('click', closeSuggestBox);
    suggestBoxEl.addEventListener('click', function (e) {
      if (e.target === suggestBoxEl) closeSuggestBox();
    });
    suggestTextInput.addEventListener('input', onSuggestEdit);
    suggestNameInput.addEventListener('input', onSuggestEdit);
    suggestFormEl.addEventListener('submit', function (e) {
      e.preventDefault();
      submitSuggestion();
    });
    updateSuggestCount();
  }

  function drawRadar() {
    const ctx = radarCtx;
    const W = 150, cx = 75, cy = 75;
    const s = 70 / RADAR.viewR;
    const ox = RADAR.cx, oz = RADAR.cz;
    const lvl = activeLevel;
    const lvlFill = lvl ? lvl.radarFill : 'rgba(110, 175, 220, 0.16)';
    const lvlStroke = lvl ? lvl.radarStroke : 'rgba(170, 205, 235, 0.7)';
    const lvlSlush = lvl ? lvl.radarSlush : 'rgba(205, 232, 252, 0.22)';

    ctx.clearRect(0, 0, W, W);

    // espirales / half-pipes (pantalla de saltos): sus dos orillas
    const sp = RADAR.spirals || [];
    for (let i = 0; i < sp.length; i++) {
      const rings = [sp[i].inner, sp[i].outer];
      for (let r = 0; r < 2; r++) {
        const pts = rings[r];
        ctx.beginPath();
        for (let k = 0; k < pts.length; k++) {
          const px = cx + (pts[k][0] - ox) * s, py = cy + (pts[k][1] - oz) * s;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = lvlStroke;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    }

    // bowls (cada uno con su tamaño y, si es de hielo, su poza del fondo)
    for (let i = 0; i < BOWLS.length; i++) {
      const b = BOWLS[i];
      const bx = cx + (b.x - ox) * s;
      const by = cy + (b.z - oz) * s;
      ctx.beginPath();
      ctx.arc(bx, by, b.R * s, 0, Math.PI * 2);
      ctx.fillStyle = lvlFill;
      ctx.fill();
      ctx.strokeStyle = lvlStroke;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (b.slushR > 0) {
        ctx.beginPath();
        ctx.arc(bx, by, b.slushR * s, 0, Math.PI * 2);
        ctx.fillStyle = lvlSlush;
        ctx.fill();
      }
    }

    // estrella objetivo en el radar
    if (!game.finished) {
      const st = starObjs[game.starIndex];
      if (st) {
        const sx = cx + (st.x - ox) * s;
        const sy = cy + (st.z - oz) * s;
        const pulse = 4.5 + Math.sin(performance.now() * 0.006) * 1.2;
        ctx.beginPath();
        ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 216, 77, 0.85)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(sx, sy, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd84d';
        ctx.fill();
      }
    }

    // estela
    if (trail.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < trail.length; i++) {
        const x = cx + (trail[i].x - ox) * s;
        const y = cy + (trail[i].z - oz) * s;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(255, 190, 110, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // coche
    const px = cx + (car.pos.x - ox) * s;
    const py = cy + (car.pos.z - oz) * s;
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    ctx.beginPath();
    ctx.moveTo(px + fx * 6, py + fz * 6);
    ctx.lineTo(px - fx * 3 + fz * 3, py - fz * 3 - fx * 3);
    ctx.lineTo(px - fx * 3 - fz * 3, py - fz * 3 + fx * 3);
    ctx.closePath();
    ctx.fillStyle = '#ff7a59';
    ctx.fill();
  }

  // ---------------------------------------------------------------------------
  // Bucle principal
  // ---------------------------------------------------------------------------
  const WORLD_UP = new THREE.Vector3(0, 1, 0);
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _m = new THREE.Matrix4();
  let snapCamera = true;

  function updateVisuals(dt) {
    // --- fondo del menú: órbita lenta alrededor del complejo del nivel activo ---
    if (screen === 'menu') {
      menuAngle += dt * 0.055;
      const mtn = !!(activeLevel && activeLevel.mountain);
      const D = RADAR.viewR * (mtn ? 4.0 : 1.7);
      const cx = RADAR.cx, cz = RADAR.cz;
      camera.position.set(
        cx + Math.sin(menuAngle) * D,
        CFG.H + (mtn ? 92 : 32) + Math.sin(menuAngle * 0.7) * (mtn ? 14 : 4),
        cz - Math.cos(menuAngle) * D
      );
      camera.lookAt(cx, CFG.H - (mtn ? 12 : 3), cz);
      return;
    }

    // --- orientación del coche pegada a la pared ---
    const n = car.normal;
    _v1.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));          // forward deseado
    _v1.addScaledVector(n, -_v1.dot(n));
    if (_v1.lengthSq() < 1e-6) _v1.set(1, 0, 0);
    _v1.normalize();                                            // z local
    _v2.copy(n).normalize();                                    // y local
    _v3.crossVectors(_v2, _v1).normalize();                     // x local = y × z
    _m.makeBasis(_v3, _v2, _v1);
    _q.setFromRotationMatrix(_m);

    carGroup.position.copy(car.pos);
    const k = snapCamera ? 1 : 1 - Math.exp(-dt * 11);
    carGroup.quaternion.slerp(_q, k);

    // ruedas: las delanteras ruedan; las traseras traccionan y patinan con gas
    const frontSpin = car.vLong / (0.36 * CAR_SCALE);
    let rearSpin = frontSpin;
    if (input.handbrake && car.grounded) rearSpin = 0;
    else if (car.grounded) rearSpin += (car.wheelspin || 0) * 34;
    for (let i = 0; i < wheels.length; i++) {
      wheels[i].rotation.x += (i < 2 ? frontSpin : rearSpin) * dt;
    }
    for (let i = 0; i < frontPivots.length; i++) frontPivots[i].rotation.y = -car.steer * 0.42;

    // Alas de wingsuit: aparecen solo en la pantalla del salto mientras el coche
    // está en el aire (se pliegan ligeramente con el balanceo).
    const wingsOn = !!(activeLevel && activeLevel.wingsuit) && !car.grounded && !!game.airFromKicker;
    for (let i = 0; i < wings.length; i++) {
      wings[i].visible = wingsOn;
      if (wingsOn) {
        // la punta sube/baja un poco al girar (bank): efecto de membrana
        wings[i].rotation.z = (i === 0 ? 1 : -1) * car.bank * 0.25;
      }
    }

    // --- cámara persecución ---
    const fwd = _v1.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    const camUp = _v2.copy(n).multiplyScalar(0.45).addScaledVector(WORLD_UP, 0.55).normalize();
    const desired = _v3.copy(car.pos)
      .addScaledVector(fwd, -10)
      .addScaledVector(camUp, 4.3);
    // que no se meta por debajo del terreno
    const floor = surfaceY(desired.x, desired.z) + 1.9;
    if (desired.y < floor) desired.y = floor;

    if (snapCamera) {
      camPos.copy(desired);
      camLook.copy(car.pos).addScaledVector(WORLD_UP, 1.2);
      snapCamera = false;
    } else {
      camPos.lerp(desired, 1 - Math.exp(-dt * 5.5));
      camLook.lerp(_v1.copy(car.pos).addScaledVector(WORLD_UP, 1.2), 1 - Math.exp(-dt * 10));
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);

    // --- HUD ---
    const kmh = car.vel.length() * 3.6;
    ui.speed.textContent = kmh.toFixed(0);
    if (activeLevel && activeLevel.jumpMin) {
      // Pantalla del salto: distancia en curso y récord de la sesión (m). La
      // velocidad es la caja normal (km/h), también durante el vuelo; la
      // pérdida (stall) se avisa con el toast ¡STALL! (ver updateJumpState).
      ui.stars.textContent = game.currentDist.toFixed(1);
      ui.time.textContent = game.bestJump.toFixed(1);
    } else {
      ui.stars.textContent = Math.min(game.starIndex, starObjs.length) + '/' + starObjs.length;
      ui.time.textContent = fmtTime(game.finished ? game.finalTime : game.elapsed);
    }

    // Contadores verdes del salto (semitransparentes), junto al coche mientras
    // vuela tras despegar del kicker:
    //   - DISTANCIA encima del coche, con un triangulito hacia abajo (al coche)
    //   - ALTURA a la derecha del coche, con un triangulito hacia la izquierda
    if (activeLevel && activeLevel.jumpMin && !game.finished && !car.grounded && game.airFromKicker) {
      camera.updateMatrixWorld();
      _v1.copy(car.pos);
      _v1.y += 1.7;
      _v1.project(camera);
      if (_v1.z < 1) {
        const w = window.innerWidth, h = window.innerHeight;
        const sx = (_v1.x * 0.5 + 0.5) * w, sy = (-_v1.y * 0.5 + 0.5) * h;
        jumpDistTagEl.hidden = false;
        jumpHeightTagEl.hidden = false;
        jumpDistValEl.textContent = game.currentDist.toFixed(1) + ' m';
        jumpHeightValEl.textContent = game.currentJump.toFixed(1) + ' m';
        jumpDistTagEl.style.left = Math.max(48, Math.min(w - 48, sx)).toFixed(0) + 'px';
        jumpDistTagEl.style.top = (sy - 34).toFixed(0) + 'px';
        jumpHeightTagEl.style.left = Math.min(w - 120, sx + 34).toFixed(0) + 'px';
        jumpHeightTagEl.style.top = sy.toFixed(0) + 'px';
      } else {
        jumpDistTagEl.hidden = true;
        jumpHeightTagEl.hidden = true;
      }
    } else {
      jumpDistTagEl.hidden = true;
      jumpHeightTagEl.hidden = true;
    }

    // Los aceleradores laten mientras están visibles (la banda dorada de la
    // rampa late más rápido para que se vea venir).
    if (boostMat) boostMat.opacity = 0.55 + 0.32 * Math.sin(performance.now() * 0.006);
    if (boostGoldMat) boostGoldMat.opacity = 0.62 + 0.34 * Math.sin(performance.now() * 0.011);
  }

  function postPhysics() {
    const D = depthAt(car.pos.x, car.pos.z);

    // estela para el radar
    if (car.vel.lengthSq() > 1) {
      trail.push({ x: car.pos.x, z: car.pos.z });
      if (trail.length > 260) trail.shift();
    }

    // "Dentro" = metido en algún bowl; "fuera" = de vuelta en el terreno llano
    if (D > 2.5) car.inside = true;
    if (car.inside && D < 0.2 && car.grounded) {
      car.inside = false;
      car.exits++;
      trail.length = 0;
      // En la pantalla del salto salir de la espiral es el objetivo: no se
      // anuncia "¡FUERA!" (además taparía la etiqueta verde del salto).
      if (!(activeLevel && activeLevel.jumpMin)) {
        toast('¡FUERA! ' + (car.vel.length() * 3.6).toFixed(0) + ' km/h');
      }
    }
  }

  const FIXED = 1 / 240;
  let acc = 0;
  let last = performance.now();

  // Arranque: se construye la pantalla 1 como fondo y se muestra el menú inicial
  // (el coche queda arriba, fuera del bowl de salida, apuntando hacia él).
  setLevel('ice');
  applyLevelLabels();
  showMenu();

  function frame(now) {
    window.requestAnimationFrame(frame);

    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1; // pestaña en segundo plano

    readInput();
    updateGame(dt);

    // El coche está retenido arriba, fuera del bowl, hasta la primera orden de
    // conducción; el cronómetro no corre hasta coger la primera estrella.
    if (screen === 'play' && game.started) {
      acc += dt;
      let guard = 0;
      while (acc >= FIXED && guard < 40) {
        stepPhysics(FIXED, input);
        acc -= FIXED;
        guard++;
      }
      if (guard >= 40) acc = 0;
    } else {
      acc = 0;
    }

    if (screen === 'play') {
      updateJumpState();
      updateBoosts(dt);
      postPhysics();
      drawRadar();
      updateGrindStars(dt);
    }
    updateSkidMarks(dt);
    updateSparks(dt);
    updateVisuals(dt);
    renderer.render(scene, camera);
  }

  function onViewportChange() {
    fitCamera();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('orientationchange', function () {
    window.setTimeout(onViewportChange, 150);
  });

  window.requestAnimationFrame(frame);

  // accesos útiles para depurar desde la consola
  window.__crater = {
    car: car, CFG: CFG, SURFACES: SURFACES, game: game, levels: LEVEL_DEFS,
    startLevel: startLevel, showMenu: showMenu, setLevel: setLevel,
    reset: reset, restartGame: restartGame,
    surfaceY: surfaceY, depthAt: depthAt,
    skidCount: function () { let n = 0; for (let i = 0; i < SKID_MAX; i++) if (skidActive[i]) n++; return n; },
    get BOWLS() { return BOWLS; },
    get SPIRALS() { return SPIRALS; },
    get stars() { return starObjs; },
    get level() { return activeLevel; },
    get screen() { return screen; },
    ranking: ranking,
    loadRanking: loadRanking,
    openRanking: openRanking,
    submitScore: submitScore,
    openSuggestBox: openSuggestBox,
    closeSuggestBox: closeSuggestBox,
    submitSuggestion: submitSuggestion,
  };
})();
