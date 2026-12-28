/* Blob Territory — prototipo v0.5
 * Eres un blob que se expande sobre un mapa de costes (valle = fácil, montaña = difícil).
 * Mueve el ratón para concentrar tu expansión (foco) y compite contra 1 a 8 rivales IA
 * por el 60 % de la tierra jugable. Antes de empezar eliges mapa (procedural o real:
 * Europa, Américas, África, Asia), número de rivales y núcleo; durante la partida hay
 * pausa y velocidad ×1/×2/×4/×8. El marcador lista todos los bandos juntos (TÚ primero).
 * Reglas: fuera del foco creces despacio; los tentáculos finos tienen poco suministro;
 * conquistar celdas enemigas cuesta más que ocupar tierra libre.
 * El suministro viaja desde el núcleo por celdas propias: un trozo incomunicado (rodeado por
 * el enemigo) queda muy debilitado (le llega solo el 10 % del suministro), aunque no se destruye.
 * Cada celda propia tiene un suministro (0.10 .. 1) según su masa conectada alrededor
 * y defiende: conquistar una celda enemiga cuesta 1 + (ATTACK_DIFF - 1) · suministro_defensor.
 * El blob se pinta con color homogéneo (solo lo incomunicado se ve apagado/parpadeante).
 * En la pantalla de inicio se puede elegir el núcleo (clic en el mapa) además de mapa y rivales.
 * Todos los bandos (tú y las IA) juegan con exactamente las mismas capacidades.
 */
(() => {
  'use strict';

  // ---------------------------------------------------------------- Config
  const W = 240, H = 150, N = W * H;
  const WIN_SHARE = 0.60;
  const FULL_SHARE = 0.04;   // si queda menos tierra libre que esto, gana quien más territorio tenga
  const COST_CAP = 7;
  const ATTACK_DIFF = 1.7;   // conquistar una celda enemiga cuesta esto más que una libre
  const RAMP_TIME = 150;     // la expansión se acelera con el tiempo (×2 a los 2:30)
  const YOU = 1;
  const TAU = Math.PI * 2;

  // Todos los bandos juegan con exactamente las mismas capacidades.
  // base = velocidad fuera del foco (baja a propósito: el foco es el verbo principal)
  const UNIT = { grow: 1.25, base: 0.28, boost: 5.6, radius: 14 };
  const AI_THINK_MIN = 1.1, AI_THINK_VAR = 1.0;
  // "suministro" local: una celda fronteriza crece bien si tiene masa propia alrededor;
  // los tentáculos finos (sobreextensión) crecen lentos.
  const SUPPORT_R = 4;     // radio de la ventana de apoyo para CRECER (9x9)
  const SUPPORT_REF = 26;  // celdas propias en ventana para suministro completo al crecer
  const SUPPLY_R = 6;      // radio de la ventana del SUMINISTRO de una celda propia (13x13): defensa y color
  const SUPPLY_AREA = (2 * SUPPLY_R + 1) * (2 * SUPPLY_R + 1); // 169: ventana llena = suministro 1.0
  const SUPPLY_MIN = 0.33;
  const SUPPLY_CUT = 0.10; // suministro de una parte incomunicada (sin camino al núcleo): débil, pero no nulo
  const FIELD_CAP = 60;

  // índice 0 sin usar; 1 = tú, 2.. = rivales (IA). Se usan las primeras (1 + aiCount) facciones.
  const COLORS = [null,
    { fill: [34, 232, 202], rim: [176, 255, 240], hex: '#2ae8ca', short: 'Tú', tag: 'TÚ' },
    { fill: [255, 72, 112], rim: [255, 178, 192], hex: '#ff486e', short: 'Rival 1', tag: 'RIVAL 1' },
    { fill: [255, 184, 48], rim: [255, 234, 178], hex: '#ffb830', short: 'Rival 2', tag: 'RIVAL 2' },
    { fill: [168, 120, 255], rim: [222, 204, 255], hex: '#a878ff', short: 'Rival 3', tag: 'RIVAL 3' },
    { fill: [130, 228, 70], rim: [208, 255, 180], hex: '#82e446', short: 'Rival 4', tag: 'RIVAL 4' },
    { fill: [64, 160, 255], rim: [180, 220, 255], hex: '#40a0ff', short: 'Rival 5', tag: 'RIVAL 5' },
    { fill: [255, 96, 214], rim: [255, 200, 242], hex: '#ff60d6', short: 'Rival 6', tag: 'RIVAL 6' },
    { fill: [205, 215, 235], rim: [245, 248, 255], hex: '#cdd7eb', short: 'Rival 7', tag: 'RIVAL 7' },
    { fill: [255, 128, 40], rim: [255, 214, 168], hex: '#ff8028', short: 'Rival 8', tag: 'RIVAL 8' },
  ];
  const MAX_FACTIONS = COLORS.length - 1; // 1 tú + hasta 8 IA (9 bandos)

  // Mapas reales (los contornos y el relieve están en maps-data.js):
  // hHigh = altura (m) a la que una celda alcanza el coste máximo;
  // snow = altura (m) que se pinta como "nieve"; displayGamma = curva de color para alturas bajas;
  // shade = ganancia del sombreado del relieve.
  const REAL_MAPS = {
    europa:   { label: 'Europa',   hHigh: 2200, snow: 3400, displayGamma: 0.30, shade: 2.2 },
    americas: { label: 'Américas', hHigh: 2300, snow: 4200, displayGamma: 0.30, shade: 1.4 },
    africa:   { label: 'África',   hHigh: 1700, snow: 2900, displayGamma: 0.30, shade: 1.7 },
    asia:     { label: 'Asia',     hHigh: 2600, snow: 5400, displayGamma: 0.30, shade: 1.4 },
  };

  // elevation 0..1 -> color (valle oscuro -> cumbres nevadas)
  const PALETTE = [
    [0.00, [13, 38, 37]],
    [0.20, [22, 58, 45]],
    [0.40, [43, 78, 46]],
    [0.55, [94, 100, 54]],
    [0.67, [130, 111, 68]],
    [0.77, [118, 106, 96]],
    [0.88, [148, 142, 136]],
    [1.00, [226, 224, 219]],
  ];

  const LUT = (() => {
    const lut = new Uint8Array(256 * 3);
    for (let k = 0; k < 256; k++) {
      const e = k / 255;
      let a = PALETTE[0], b = PALETTE[PALETTE.length - 1];
      for (let s = 0; s < PALETTE.length - 1; s++) {
        if (e >= PALETTE[s][0] && e <= PALETTE[s + 1][0]) {
          a = PALETTE[s]; b = PALETTE[s + 1]; break;
        }
      }
      const t = b[0] === a[0] ? 0 : (e - a[0]) / (b[0] - a[0]);
      lut[k * 3]     = Math.round(a[1][0] + (b[1][0] - a[1][0]) * t);
      lut[k * 3 + 1] = Math.round(a[1][1] + (b[1][1] - a[1][1]) * t);
      lut[k * 3 + 2] = Math.round(a[1][2] + (b[1][2] - a[1][2]) * t);
    }
    return lut;
  })();

  // ---------------------------------------------------------------- DOM
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const hud = document.getElementById('hud');
  const foot = document.getElementById('foot');
  const timerEl = document.getElementById('timer');
  const newBtn = document.getElementById('newBtn');
  const overlay = document.getElementById('overlay');
  const ovEyebrow = document.getElementById('ovEyebrow');
  const ovTitle = document.getElementById('ovTitle');
  const ovStats = document.getElementById('ovStats');
  const ovBtn = document.getElementById('ovBtn');

  const standingsEl = document.getElementById('standings');
  const brandInfo = document.getElementById('brandInfo');
  const bars = [];        // barra de cada facción (1..MAX_FACTIONS), creadas en buildStandingsDOM()
  const pcts = [];        // porcentaje de cada facción
  const standRows = [];   // fila del marcador de cada facción
  const mapBtns = Array.from(document.querySelectorAll('.map-btn'));
  const setupMapBtns = Array.from(document.querySelectorAll('#setupMaps .pill'));
  const setupRivalBtns = Array.from(document.querySelectorAll('#setupRivals .pill'));
  const setupCoreBtns = Array.from(document.querySelectorAll('#setupCore .pill'));
  const coreInfo = document.getElementById('coreInfo');
  const pickHint = document.getElementById('pickHint');
  const pickHintText = document.getElementById('pickHintText');
  const pickCancel = document.getElementById('pickCancel');
  const startBtn = document.getElementById('startBtn');
  const adjustBtn = document.getElementById('adjustBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const pauseTag = document.getElementById('pauseTag');
  const spdBtns = Array.from(document.querySelectorAll('.spd-btn[data-speed]'));

  // ---------------------------------------------------------------- State
  let currentMap = 'random';     // 'random' | clave de REAL_MAPS
  let aiCount = 2;               // número de rivales IA (1..8)
  let factions = aiCount + 1;    // facciones en juego: tú + rivales
  let speed = 1;                 // multiplicador de velocidad (1, 2, 4)
  let paused = false;
  let chosenCore = null;         // { x, y } núcleo elegido por el jugador en la pantalla de inicio (o null = aleatorio)
  let pickingCore = false;       // true mientras se está eligiendo núcleo con un clic en el mapa
  let hoverCore = null;          // { x, y } celda bajo el ratón durante la elección de núcleo
  let elevation = null;          // Float32Array N, 0..1 (clave de color del terreno)
  let cost = null;               // Float32Array N, coste de conquista (0 = no jugable)
  let playable = new Uint8Array(N);  // 1 = tierra jugable (reclamable)
  let sea = new Uint8Array(N);       // 1 = agua (solo mapas reales)
  let seaDepth = new Uint8Array(N);  // profundidad visual del agua (0 costa .. 255 mar adentro)
  let landTotal = N;                 // celdas jugables totales (base de los porcentajes)
  let shadeGain = 9.5;               // ganancia del sombreado del relieve
  let seaIsReal = false;             // ¿el mapa actual tiene mar y tierra de fondo?
  const mapCache = {};               // relieve ya generado por mapa real
  const owner = new Uint8Array(N);
  const PSTRIDE = W + 1;
  // arrays por facción (índice 1..MAX_FACTIONS; 0 sin usar)
  const prog = new Array(MAX_FACTIONS + 1);
  const prefix = new Array(MAX_FACTIONS + 1); // imágenes integrales de celdas propias (suministro local)
  const linked = new Array(MAX_FACTIONS + 1); // 1 = celda propia conectada al núcleo
  const fieldDist = new Array(MAX_FACTIONS + 1); // distancia al rival más cercano (IA)
  const count = new Array(MAX_FACTIONS + 1).fill(0);
  const coreIdx = new Array(MAX_FACTIONS + 1).fill(0);
  const corePos = new Array(MAX_FACTIONS + 1);
  const focus = new Array(MAX_FACTIONS + 1);
  const aiTimer = new Array(MAX_FACTIONS + 1).fill(0);
  for (let k = 1; k <= MAX_FACTIONS; k++) {
    prog[k] = new Float32Array(N);
    prefix[k] = new Int32Array(PSTRIDE * (H + 1));
    linked[k] = new Uint8Array(N);
    fieldDist[k] = new Uint16Array(N);
    corePos[k] = { x: 0, y: 0 };
    focus[k] = { x: 0, y: 0, active: false };
  }

  const bfsQueue = new Int32Array(N);

  let gameState = 'setup'; // 'setup' | 'playing' | 'won' | 'lost'
  let elapsed = 0;
  let supplyTimer = 0;
  let fieldTimer = 0;
  let terrainCanvas = null;
  let scaleX = 1, scaleY = 1, dpr = 1;
  let lastHud = 0;

  // buffer de baja resolución (W x H) para pintar el territorio y escalarlo suave
  const oCan = document.createElement('canvas');
  oCan.width = W; oCan.height = H;
  const octx = oCan.getContext('2d');
  const oImg = octx.createImageData(W, H);

  // ---------------------------------------------------------------- Helpers
  const clamp01 = v => (v < 0 ? 0 : (v > 1 ? 1 : v));
  function smoothstep(a, b, x) {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }

  // ---------------------------------------------------------------- Noise
  function hash2(ix, iy, seed) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = hash2(ix, iy, seed);
    const b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed);
    const d = hash2(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y, seed, oct, gain, lac) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * vnoise(x * freq, y * freq, seed + i * 101);
      norm += amp;
      amp *= gain;
      freq *= lac;
    }
    return sum / norm;
  }

  // ---------------------------------------------------------------- Terreno
  function generateTerrain(seed) {
    const raw = new Float32Array(N);
    const e = new Float32Array(N);

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const base = fbm(x * 0.026, y * 0.026, seed, 5, 0.5, 2.0);
        const rn = fbm(x * 0.019 + 43.7, y * 0.019 + 17.3, seed + 7331, 4, 0.5, 2.0);
        let ridge = 1 - Math.abs(rn * 2 - 1);
        ridge = ridge * ridge * ridge;
        raw[i] = 0.60 * base + 0.46 * ridge;
      }
    }

    // normalizar por cuantiles para que siempre haya valles y cumbres
    const sorted = Float32Array.from(raw).sort();
    const lo = sorted[Math.floor(N * 0.10)];
    const hi = sorted[Math.floor(N * 0.94)];
    const span = Math.max(1e-5, hi - lo);
    for (let i = 0; i < N; i++) {
      const v = clamp01((raw[i] - lo) / span);
      e[i] = Math.pow(v, 1.12);
    }

    // mapa de costes: elevación (y algo de pendiente) -> dificultad
    const c = new Float32Array(N);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const xm = x > 0 ? i - 1 : i, xp = x < W - 1 ? i + 1 : i;
        const ym = y > 0 ? i - W : i, yp = y < H - 1 ? i + W : i;
        const gx = e[xp] - e[xm], gy = e[yp] - e[ym];
        const slope = Math.sqrt(gx * gx + gy * gy);
        const t = smoothstep(0.44, 0.94, e[i]);
        let k = 1 + 6 * Math.pow(t, 1.25);
        k *= 1 + Math.min(0.45, slope * 3);
        c[i] = Math.min(COST_CAP, k);
      }
    }

    elevation = e;
    cost = c;
    playable = new Uint8Array(N).fill(1);
    sea = new Uint8Array(N);
    seaDepth = new Uint8Array(N);
    landTotal = N;
    shadeGain = 9.5;
    seaIsReal = false;
  }

  // ---------------------------------------------------------------- Mapas reales
  // Rasteriza los polígonos (lon/lat) sobre la rejilla W×H con supersampling.
  // Usa la misma proyección que build.js para muestrear el relieve.
  function rasterizePlayable(def) {
    const [lon0, lat0, lon1, lat1] = def.bounds;
    const latMid = (lat0 + lat1) / 2;
    const kx = Math.cos(latMid * Math.PI / 180);
    const spanX = (lon1 - lon0) * kx, spanY = lat1 - lat0;
    const s = Math.min(W / spanX, H / spanY);
    const offX = (W - spanX * s) / 2, offY = (H - spanY * s) / 2;
    const SS = 3;
    const c = document.createElement('canvas');
    c.width = W * SS; c.height = H * SS;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.beginPath();
    for (const ring of def.polys) {
      for (let j = 0; j < ring.length; j++) {
        const x = (offX + (ring[j][0] - lon0) * kx * s) * SS;
        const y = (offY + (lat1 - ring[j][1]) * s) * SS;
        if (j === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    }
    g.fill('evenodd');
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const mask = new Uint8Array(N);
    let total = 0;
    const need = 255 * SS * SS * 0.28;
    const rx1 = offX + spanX * s, ry1 = offY + spanY * s;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // fuera del rectángulo de bounds (donde no hay relieve) no hay tierra
        if (x + 0.5 < offX || x + 0.5 > rx1 || y + 0.5 < offY || y + 0.5 > ry1) continue;
        let sum = 0;
        for (let dy = 0; dy < SS; dy++) {
          const row = (y * SS + dy) * c.width + x * SS;
          for (let dx = 0; dx < SS; dx++) sum += d[(row + dx) * 4 + 3];
        }
        if (sum > need) { mask[y * W + x] = 1; total++; }
      }
    }
    return { mask, total };
  }

  // Relieve real: altura (DEM) -> coste + clave de color; agua y tierra de fondo alrededor.
  function generateRealMap(id) {
    const def = window.MAP_DATA[id];
    const cfg = REAL_MAPS[id];
    const ras = rasterizePlayable(def);
    const mask = ras.mask;
    const raw = atob(def.elev);
    const disp = new Float32Array(N);
    const e = new Float32Array(N);
    const C = new Float32Array(N);
    const isSea = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const b = raw.charCodeAt(i);
      let hm = b === 0 ? 0 : (b / 255) * def.elevScale;
      if (mask[i] && hm <= 0) hm = 4; // tierra jugable que el DEM da a nivel del mar (costa/pólder)
      isSea[i] = hm > 0 ? 0 : 1;
      if (hm > 0) disp[i] = Math.pow(Math.min(1, hm / cfg.snow), cfg.displayGamma);
      if (mask[i]) e[i] = Math.min(1, hm / cfg.hHigh);
    }
    // coste: mismo espíritu que el procedural, adaptado a alturas reales
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!mask[i]) { C[i] = 0; continue; }
        const xm = x > 0 && mask[i - 1] ? i - 1 : i, xp = x < W - 1 && mask[i + 1] ? i + 1 : i;
        const ym = y > 0 && mask[i - W] ? i - W : i, yp = y < H - 1 && mask[i + W] ? i + W : i;
        const gx = e[xp] - e[xm], gy = e[yp] - e[ym];
        const slope = Math.sqrt(gx * gx + gy * gy);
        let k = 1 + (COST_CAP - 1) * Math.pow(e[i], 1.5);
        k *= 1 + Math.min(0.45, slope * 3);
        C[i] = Math.min(COST_CAP, k);
      }
    }
    // profundidad visual del agua (distancia a la costa)
    const dd = new Uint8Array(N).fill(255);
    const q = bfsQueue;
    let head = 0, tail = 0;
    for (let i = 0; i < N; i++) if (!isSea[i]) { dd[i] = 0; q[tail++] = i; }
    while (head < tail) {
      const i = q[head++];
      const nd = dd[i] + 1;
      if (nd > 22) continue;
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && isSea[i - 1] && dd[i - 1] > nd) { dd[i - 1] = nd; q[tail++] = i - 1; }
      if (x < W - 1 && isSea[i + 1] && dd[i + 1] > nd) { dd[i + 1] = nd; q[tail++] = i + 1; }
      if (y > 0 && isSea[i - W] && dd[i - W] > nd) { dd[i - W] = nd; q[tail++] = i - W; }
      if (y < H - 1 && isSea[i + W] && dd[i + W] > nd) { dd[i + W] = nd; q[tail++] = i + W; }
    }
    const sd = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (isSea[i]) sd[i] = Math.min(255, Math.round(dd[i] / 18 * 255));

    elevation = disp;
    cost = C;
    playable = mask;
    sea = isSea;
    seaDepth = sd;
    landTotal = ras.total;
    shadeGain = cfg.shade;
    seaIsReal = true;
  }

  // Aplica un mapa: 'random' (procedural, semilla nueva) o un mapa real (cacheado tras generarlo).
  function applyMap(id) {
    if (id === 'random' || !REAL_MAPS[id] || !window.MAP_DATA || !window.MAP_DATA[id]) {
      currentMap = 'random';
      generateTerrain((Math.random() * 1e9) | 0);
      return;
    }
    currentMap = id;
    if (mapCache[id]) {
      const m = mapCache[id];
      elevation = m.elevation; cost = m.cost; playable = m.playable;
      sea = m.sea; seaDepth = m.seaDepth; landTotal = m.landTotal;
      shadeGain = m.shadeGain; seaIsReal = true;
      return;
    }
    generateRealMap(id);
    mapCache[id] = { elevation, cost, playable, sea, seaDepth, landTotal, shadeGain };
  }

  function renderTerrain() {
    if (!elevation) return;
    terrainCanvas = document.createElement('canvas');
    terrainCanvas.width = cv.width;
    terrainCanvas.height = cv.height;
    const g = terrainCanvas.getContext('2d');
    const cw = terrainCanvas.width / W, ch = terrainCanvas.height / H;
    const real = seaIsReal;
    const disp = elevation;

    // 1) color por celda: agua / tierra de fondo / tierra jugable (+ hillshade)
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (real && sea[i]) {
          // agua: de la costa (más clara) al mar abierto (azul oscuro)
          const d = Math.sqrt(seaDepth[i] / 255);
          const r = Math.round(40 + (9 - 40) * d);
          const gg = Math.round(96 + (20 - 96) * d);
          const b = Math.round(110 + (40 - 110) * d);
          g.fillStyle = `rgb(${r},${gg},${b})`;
          g.fillRect(Math.floor(x * cw), Math.floor(y * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
          continue;
        }
        const ev = disp[i];
        const xm = (x > 0 && !(real && sea[i - 1])) ? i - 1 : i;
        const xp = (x < W - 1 && !(real && sea[i + 1])) ? i + 1 : i;
        const ym = (y > 0 && !(real && sea[i - W])) ? i - W : i;
        const yp = (y < H - 1 && !(real && sea[i + W])) ? i + W : i;
        const gx = disp[xp] - disp[xm];
        const gy = disp[yp] - disp[ym];
        let shade = 1 + (gx * 0.62 + gy * 0.70) * shadeGain;
        shade = shade < 0.55 ? 0.55 : (shade > 1.55 ? 1.55 : shade);
        const k = ((ev * 255) | 0) * 3;
        let r, gg, b;
        if (real && !playable[i]) {
          // tierra de fondo (fuera de la región jugable): apagada y azulada
          const f = shade * 0.62;
          r = LUT[k] * f * 0.74 + 8;
          gg = LUT[k + 1] * f * 0.74 + 14;
          b = LUT[k + 2] * f * 0.74 + 24;
        } else {
          const f = shade * (real ? 1.0 : 0.82);
          r = LUT[k] * f;
          gg = LUT[k + 1] * f;
          b = LUT[k + 2] * f;
        }
        g.fillStyle = `rgb(${Math.min(255, r | 0)},${Math.min(255, gg | 0)},${Math.min(255, b | 0)})`;
        g.fillRect(Math.floor(x * cw), Math.floor(y * ch), Math.ceil(cw) + 1, Math.ceil(ch) + 1);
      }
    }

    // 2) curvas de nivel (solo tierra mostrada a color)
    g.strokeStyle = 'rgba(235, 245, 235, 0.075)';
    g.lineWidth = Math.max(1, dpr * 0.6);
    g.beginPath();
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (real && (sea[i] || !playable[i])) continue;
        const b = (disp[i] * 12) | 0;
        if (x < W - 1 && !(real && (sea[i + 1] || !playable[i + 1])) && ((disp[i + 1] * 12) | 0) !== b) {
          const px = (x + 1) * cw;
          g.moveTo(px, y * ch); g.lineTo(px, (y + 1) * ch);
        }
        if (y < H - 1 && !(real && (sea[i + W] || !playable[i + W])) && ((disp[i + W] * 12) | 0) !== b) {
          const py = (y + 1) * ch;
          g.moveTo(x * cw, py); g.lineTo((x + 1) * cw, py);
        }
      }
    }
    g.stroke();

    // 3) mapas reales: espuma en la costa y contorno de la región jugable
    if (real) {
      g.strokeStyle = 'rgba(150, 220, 225, 0.30)';
      g.lineWidth = Math.max(1, dpr * 0.7);
      g.beginPath();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (!sea[i]) continue;
          if (x > 0 && !sea[i - 1]) { g.moveTo(x * cw, y * ch); g.lineTo(x * cw, (y + 1) * ch); }
          if (x < W - 1 && !sea[i + 1]) { g.moveTo((x + 1) * cw, y * ch); g.lineTo((x + 1) * cw, (y + 1) * ch); }
          if (y > 0 && !sea[i - W]) { g.moveTo(x * cw, y * ch); g.lineTo((x + 1) * cw, y * ch); }
          if (y < H - 1 && !sea[i + W]) { g.moveTo(x * cw, (y + 1) * ch); g.lineTo((x + 1) * cw, (y + 1) * ch); }
        }
      }
      g.stroke();

      g.strokeStyle = 'rgba(255, 248, 228, 0.32)';
      g.lineWidth = Math.max(1, dpr * 0.8);
      g.beginPath();
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          if (!playable[i]) continue;
          if (x === 0 || !playable[i - 1]) { g.moveTo(x * cw, y * ch); g.lineTo(x * cw, (y + 1) * ch); }
          if (x === W - 1 || !playable[i + 1]) { g.moveTo((x + 1) * cw, y * ch); g.lineTo((x + 1) * cw, (y + 1) * ch); }
          if (y === 0 || !playable[i - W]) { g.moveTo(x * cw, y * ch); g.lineTo((x + 1) * cw, y * ch); }
          if (y === H - 1 || !playable[i + W]) { g.moveTo(x * cw, (y + 1) * ch); g.lineTo((x + 1) * cw, (y + 1) * ch); }
        }
      }
      g.stroke();
    }
  }

  // ---------------------------------------------------------------- Núcleos
  // Elige n núcleos (jugador + rivales). Si fixedFirst es una celda, el primero (el del jugador)
  // se respeta y los rivales se colocan lo más lejos posible de él y entre sí.
  function pickCores(n, fixedFirst) {
    // imagen integral de tierra fácil (coste <= 2.5) para medir "fertilidad" de cada zona
    const EASY = 2.5;
    const S = PSTRIDE;
    const P = new Int32Array(S * (H + 1));
    for (let y = 1; y <= H; y++) {
      let row = 0;
      for (let x = 1; x <= W; x++) {
        const i = (y - 1) * W + (x - 1);
        if (playable[i] && cost[i] <= EASY) row++;
        P[y * S + x] = P[(y - 1) * S + x] + row;
      }
    }
    const MX = 12, MY = 10;
    const cand = [];
    for (let y = MY; y < H - MY; y++) {
      for (let x = MX; x < W - MX; x++) {
        const i = y * W + x;
        if (!playable[i] || cost[i] > EASY) continue;
        cand.push({ i, fert: windowCount(P, x, y, 11) });
      }
    }
    let pool;
    if (cand.length >= 18) {
      const ferts = cand.map(c => c.fert).sort((a, b) => a - b);
      const cutoff = ferts[Math.floor(cand.length * 0.55)];
      pool = cand.filter(c => c.fert >= cutoff).map(c => c.i);
    } else {
      pool = [];
      for (let y = MY; y < H - MY; y++) {
        for (let x = MX; x < W - MX; x++) { const i = y * W + x; if (playable[i]) pool.push(i); }
      }
      if (!pool.length) { for (let i = 0; i < N; i++) if (playable[i]) pool.push(i); }
    }

    const minPairD = (chosen) => {
      let minD = Infinity;
      for (let a = 0; a < chosen.length; a++) {
        for (let b = a + 1; b < chosen.length; b++) {
          const dx = (chosen[a] % W) - (chosen[b] % W);
          const dy = ((chosen[a] / W) | 0) - ((chosen[b] / W) | 0);
          const d = dx * dx + dy * dy;
          if (d < minD) minD = d;
        }
      }
      return minD;
    };

    // Núcleo del jugador fijado a mano: los rivales van lo más lejos posible de él y entre sí,
    // con algo de azar (entre los 3 candidatos más lejanos) para que cambien entre partidas.
    if (fixedFirst !== null && fixedFirst !== undefined && fixedFirst >= 0) {
      let best = null, bestScore = -1;
      const restarts = n > 5 ? 4 : 8;
      for (let k = 0; k < restarts; k++) {
        const chosen = [fixedFirst];
        while (chosen.length < n) {
          const top = [];
          for (let j = 0; j < pool.length; j++) {
            const b = pool[j];
            const bx = b % W, by = (b / W) | 0;
            let dmin = Infinity;
            for (let c = 0; c < chosen.length; c++) {
              const dx = bx - (chosen[c] % W), dy = by - ((chosen[c] / W) | 0);
              const d = dx * dx + dy * dy;
              if (d < dmin) dmin = d;
            }
            if (top.length < 3 || dmin > top[2].d) {
              top.push({ b, d: dmin });
              top.sort((u, v) => v.d - u.d);
              if (top.length > 3) top.pop();
            }
          }
          const near = top.filter(c => c.d >= top[0].d * 0.72);
          chosen.push(near[(Math.random() * near.length) | 0].b);
        }
        const sc = minPairD(chosen);
        if (sc > bestScore) { bestScore = sc; best = chosen; }
      }
      return best.map(i => ({ x: i % W, y: (i / W) | 0 }));
    }

    // elegir n núcleos lo más separados posible (farthest-point sampling con reinicios)
    let best = null, bestScore = -1;
    const restarts = n > 5 ? 10 : 24;
    for (let k = 0; k < restarts; k++) {
      const chosen = [pool[(Math.random() * pool.length) | 0]];
      while (chosen.length < n) {
        let far = pool[0], fd = -1;
        for (let j = 0; j < pool.length; j++) {
          const b = pool[j];
          const bx = b % W, by = (b / W) | 0;
          let dmin = Infinity;
          for (let c = 0; c < chosen.length; c++) {
            const dx = bx - (chosen[c] % W), dy = by - ((chosen[c] / W) | 0);
            const d = dx * dx + dy * dy;
            if (d < dmin) dmin = d;
          }
          if (dmin > fd) { fd = dmin; far = b; }
        }
        chosen.push(far);
      }
      const sc = minPairD(chosen);
      if (sc > bestScore) { bestScore = sc; best = chosen; }
    }
    return best.map(i => ({ x: i % W, y: (i / W) | 0 }));
  }

  // ---------------------------------------------------------------- Ownership
  function claim(i, who) {
    const prev = owner[i];
    if (prev === who) return;
    if (prev !== 0) { count[prev]--; linked[prev][i] = 0; }
    owner[i] = who;
    count[who]++;
    for (let k = 1; k <= MAX_FACTIONS; k++) prog[k][i] = 0;

    // Conectividad al instante: una celda nueva queda conectada si toca el núcleo
    // o alguna celda propia ya conectada (los cortes se recalculan con el BFS periódico).
    const seen = linked[who];
    seen[i] = 0;
    if (i === coreIdx[who]) { seen[i] = 1; return; }
    const x = i % W;
    if ((x > 0 && owner[i - 1] === who && seen[i - 1]) ||
        (x < W - 1 && owner[i + 1] === who && seen[i + 1]) ||
        (i >= W && owner[i - W] === who && seen[i - W]) ||
        (i < N - W && owner[i + W] === who && seen[i + W])) {
      seen[i] = 1;
    }
  }

  function initialDisk(ci, who) {
    const cx = ci % W, cy = (ci / W) | 0;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (dx * dx + dy * dy <= 7.3 && playable[y * W + x]) claim(y * W + x, who);
      }
    }
  }

  // Imagen integral de celdas propias -> consultar cuánta "masa" propia hay alrededor
  function buildPrefix(who, P) {
    P.fill(0);
    for (let y = 1; y <= H; y++) {
      let row = 0;
      const base = (y - 1) * W;
      for (let x = 1; x <= W; x++) {
        if (owner[base + x - 1] === who) row++;
        P[y * PSTRIDE + x] = P[(y - 1) * PSTRIDE + x] + row;
      }
    }
  }

  // nº de celdas propias en la ventana (2r+1)x(2r+1) centrada en (x, y)
  function windowCount(P, x, y, r) {
    const x0 = x > r ? x - r : 0;
    const y0 = y > r ? y - r : 0;
    const x1 = x + r < W - 1 ? x + r : W - 1;
    const y1 = y + r < H - 1 ? y + r : H - 1;
    return P[(y1 + 1) * PSTRIDE + (x1 + 1)]
      - P[y0 * PSTRIDE + (x1 + 1)]
      - P[(y1 + 1) * PSTRIDE + x0]
      + P[y0 * PSTRIDE + x0];
  }

  // Conectividad: marca qué celdas propias llegan al núcleo por celdas propias.
  // Lo conectado recibe suministro normal; lo incomunicado queda muy debilitado (SUPPLY_CUT).
  function buildSupport(who) {
    buildPrefix(who, prefix[who]);
    const seen = linked[who];
    seen.fill(0);
    let c0 = coreIdx[who];
    if (owner[c0] !== who) {
      // si le han tomado el núcleo, se traslada a la celda propia más cercana
      c0 = relocateCore(who);
      if (c0 < 0) return;
    }
    const q = bfsQueue;
    let head = 0, tail = 0;
    seen[c0] = 1;
    q[tail++] = c0;
    while (head < tail) {
      const i = q[head++];
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && owner[i - 1] === who && !seen[i - 1]) { seen[i - 1] = 1; q[tail++] = i - 1; }
      if (x < W - 1 && owner[i + 1] === who && !seen[i + 1]) { seen[i + 1] = 1; q[tail++] = i + 1; }
      if (y > 0 && owner[i - W] === who && !seen[i - W]) { seen[i - W] = 1; q[tail++] = i - W; }
      if (y < H - 1 && owner[i + W] === who && !seen[i + W]) { seen[i + W] = 1; q[tail++] = i + W; }
    }
  }

  function relocateCore(who) {
    let best = -1, bd = Infinity;
    const ox = corePos[who].x, oy = corePos[who].y;
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        if (owner[i] !== who) continue;
        const dx = x + 0.5 - ox, dy = y + 0.5 - oy;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
    }
    if (best < 0) return -1;
    coreIdx[who] = best;
    corePos[who] = { x: (best % W) + 0.5, y: ((best / W) | 0) + 0.5 };
    return best;
  }

  // Suministro de una celda PROPIA (para defensa y color): proporción de masa propia conectada
  // en su ventana 13x13 (0.10 .. 1): máximo en el corazón del blob, ~0.5 en un borde recto,
  // ~0.2-0.3 en tentáculos finos. Si la celda está incomunicada, recibe SUPPLY_CUT (0.10).
  function cellSupply(who, x, y, i) {
    if (!linked[who][i]) return SUPPLY_CUT;
    let s = windowCount(prefix[who], x, y, SUPPLY_R) / SUPPLY_AREA;
    if (s > 1) s = 1;
    else if (s < SUPPLY_CUT) s = SUPPLY_CUT;
    return s;
  }

  // campo de distancia (celda a celda, cruzando lo que sea) al territorio rival más cercano de `who`
  function recomputeField(who) {
    const d = fieldDist[who];
    d.fill(9999);
    const q = bfsQueue;
    let head = 0, tail = 0;
    for (let i = 0; i < N; i++) {
      const o = owner[i];
      if (o !== 0 && o !== who) { d[i] = 0; q[tail++] = i; }
    }
    while (head < tail) {
      const i = q[head++];
      const nd = d[i] + 1;
      if (nd > FIELD_CAP) continue;
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && playable[i - 1] && d[i - 1] > nd) { d[i - 1] = nd; q[tail++] = i - 1; }
      if (x < W - 1 && playable[i + 1] && d[i + 1] > nd) { d[i + 1] = nd; q[tail++] = i + 1; }
      if (y > 0 && playable[i - W] && d[i - W] > nd) { d[i - W] = nd; q[tail++] = i - W; }
      if (y < H - 1 && playable[i + W] && d[i + W] > nd) { d[i + W] = nd; q[tail++] = i + W; }
    }
  }

  // ---------------------------------------------------------------- Crecimiento
  function growOwner(who, dt) {
    const p = prog[who];
    const P = prefix[who];
    const f = focus[who];
    const ox = f.x, oy = f.y, active = f.active;
    const R = UNIT.radius, invR = 1 / R, B = UNIT.boost - UNIT.base;
    // aceleración temporal: lineal hasta RAMP_TIME y extra cuadrático después (para cerrar partidas largas)
    const rt = elapsed / RAMP_TIME;
    const late = Math.max(0, rt - 1);
    const grow = UNIT.grow * (1 + rt + 0.6 * late * late);
    const invRef = 1 / SUPPORT_REF;

    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        const curOwner = owner[i];
        if (curOwner === who) continue;
        if (!playable[i]) continue; // mar / tierra de fondo: no se puede reclamar

        // ¿es frontera? (celda libre o enemiga pegada a territorio propio)
        // y ¿alguna celda propia adyacente está conectada al núcleo?
        const seen = linked[who];
        let adj = false, fed = false;
        if (x > 0 && owner[i - 1] === who) { adj = true; if (seen[i - 1]) fed = true; }
        if (x < W - 1 && owner[i + 1] === who) { adj = true; if (seen[i + 1]) fed = true; }
        if (y > 0 && owner[i - W] === who) { adj = true; if (seen[i - W]) fed = true; }
        if (y < H - 1 && owner[i + W] === who) { adj = true; if (seen[i + W]) fed = true; }
        if (!adj) {
          if (p[i] > 0) p[i] = Math.max(0, p[i] - dt * 0.2);
          continue;
        }

        // peso del foco (pincel): fuera del foco se crece muy despacio
        let w = UNIT.base;
        if (active) {
          const dx = ox - (x + 0.5), dy = oy - (y + 0.5);
          const dd = Math.sqrt(dx * dx + dy * dy);
          if (dd < R) {
            const s = 1 - dd * invR;
            w = UNIT.base + B * s * s * (3 - 2 * s);
          }
        }

        // suministro: masa propia alrededor (tentáculos finos = lentos);
        // si la parte está incomunicada (sin camino al núcleo), el suministro se desploma
        let supply;
        if (fed) {
          supply = windowCount(P, x, y, SUPPORT_R) * invRef;
          if (supply < SUPPLY_MIN) supply = SUPPLY_MIN;
          else if (supply > 1) supply = 1;
        } else {
          supply = SUPPLY_CUT;
        }

        // conquistar una celda enemiga cuesta más cuanto mejor abastecida esté por su dueño:
        // factor = 1 + (ATTACK_DIFF - 1) · suministro_defensor (0.10 si está incomunicada)
        const mult = curOwner === 0 ? 1 : 1 / (1 + (ATTACK_DIFF - 1) * cellSupply(curOwner, x, y, i));
        let v = p[i] + dt * grow * w * supply * mult / cost[i];
        if (v >= 1 && owner[i] !== who) {
          claim(i, who);
          v = 0;
        }
        p[i] = v;
      }
    }
  }

  // ---------------------------------------------------------------- IA
  function aiFocusPick(who) {
    const top = [];
    const K = 7;
    const P = prefix[who];
    const fdMap = fieldDist[who];
    const invRef = 1 / SUPPORT_REF;
    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        const curOwner = owner[i];
        if (curOwner === who) continue;
        if (!playable[i]) continue;
        const seen = linked[who];
        let adj = false, fed = false;
        if (x > 0 && owner[i - 1] === who) { adj = true; if (seen[i - 1]) fed = true; }
        if (x < W - 1 && owner[i + 1] === who) { adj = true; if (seen[i + 1]) fed = true; }
        if (y > 0 && owner[i - W] === who) { adj = true; if (seen[i - W]) fed = true; }
        if (y < H - 1 && owner[i + W] === who) { adj = true; if (seen[i + W]) fed = true; }
        if (!adj) continue;

        let supply;
        if (fed) {
          supply = windowCount(P, x, y, SUPPORT_R) * invRef;
          if (supply < SUPPLY_MIN) supply = SUPPLY_MIN;
          else if (supply > 1) supply = 1;
        } else {
          supply = SUPPLY_CUT; // parte incomunicada: apenas interesa empujar ahí
        }
        const fd = fdMap[i];
        const contest = 1 + 0.55 * Math.max(0, 1 - fd / 28);
        // sesgo agresivo: si puede, empuja territorio enemigo (y mejor si está mal abastecido)
        const mult = curOwner === 0 ? 1 : 1.4 / (1 + (ATTACK_DIFF - 1) * cellSupply(curOwner, x, y, i));
        const sc = (supply * contest * mult / cost[i]) * (0.55 + 0.45 * Math.random());

        if (top.length < K || sc > top[K - 1].sc) {
          top.push({ i, sc });
          top.sort((a, b) => b.sc - a.sc);
          if (top.length > K) top.pop();
        }
      }
    }
    if (!top.length) return;

    let total = 0;
    for (const c of top) total += c.sc;
    let r = Math.random() * total;
    let pick = top[0];
    for (const c of top) {
      r -= c.sc;
      if (r <= 0) { pick = c; break; }
    }
    focus[who].x = (pick.i % W) + 0.5;
    focus[who].y = ((pick.i / W) | 0) + 0.5;
    focus[who].active = true;
  }

  // ---------------------------------------------------------------- Tick
  function tick(dt) {
    elapsed += dt;

    supplyTimer -= dt;
    if (supplyTimer <= 0) {
      for (let k = 1; k <= factions; k++) buildSupport(k);
      supplyTimer = 0.12;
    }

    fieldTimer -= dt;
    if (fieldTimer <= 0) {
      for (let k = 2; k <= factions; k++) recomputeField(k);
      fieldTimer = 0.5;
    }

    for (let k = 2; k <= factions; k++) {
      aiTimer[k] -= dt;
      if (aiTimer[k] <= 0) {
        aiFocusPick(k);
        aiTimer[k] = AI_THINK_MIN + Math.random() * AI_THINK_VAR;
      }
    }

    growOwner(YOU, dt);
    for (let k = 2; k <= factions; k++) growOwner(k, dt);

    // ¿alguien ha llegado al 60 % de la tierra jugable?
    for (let k = 1; k <= factions; k++) {
      if (count[k] >= WIN_SHARE * landTotal) { endGame(k === YOU, 'share', k); return; }
    }

    // ¿te han eliminado del mapa? (sin celdas no se puede volver a crecer)
    if (count[YOU] === 0) {
      let leader = 2;
      for (let k = 3; k <= factions; k++) if (count[k] > count[leader]) leader = k;
      endGame(false, 'elim', leader);
      return;
    }

    // ¿se acabó la tierra libre? -> gana quien controle más territorio
    let taken = 0;
    for (let k = 1; k <= factions; k++) taken += count[k];
    if (landTotal - taken <= FULL_SHARE * landTotal) {
      let leader = 0, best = -1, tie = false;
      for (let k = 1; k <= factions; k++) {
        if (count[k] > best) { best = count[k]; leader = k; tie = false; }
        else if (count[k] === best) tie = true;
      }
      if (!tie) endGame(leader === YOU, 'full', leader);
    }
  }

  function endGame(win, reason, winner) {
    gameState = win ? 'won' : 'lost';
    paused = false;
    overlay.classList.remove('hidden');
    overlay.classList.remove('setup');
    overlay.classList.toggle('lost', !win);
    document.body.classList.remove('in-setup');
    ovEyebrow.textContent = win ? 'VICTORIA' : 'DERROTA';

    const wname = COLORS[winner].short;
    ovTitle.textContent = win ? '¡Territorio conquistado!' : `${wname} te superó`;

    const s = Math.floor(elapsed);
    const time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    let why;
    if (reason === 'share') {
      why = win ? 'Has controlado el 60 % del mapa' : `${wname} ha controlado el 60 % del mapa`;
    } else if (reason === 'elim') {
      why = `${wname} te ha eliminado del mapa`;
    } else {
      why = win
        ? 'Tierra libre agotada: ganas por mayoría territorial'
        : `Tierra libre agotada: ${wname} tiene más territorio que tú`;
    }

    const parts = [];
    for (let k = 1; k <= factions; k++) {
      const pct = (count[k] / landTotal * 100).toFixed(1);
      parts.push(`<i class="ovdot" style="background:${COLORS[k].hex}"></i>${COLORS[k].short} <b>${pct}%</b>`);
    }
    ovStats.innerHTML = `${parts.join(' · ')}<br>Tiempo: <b>${time}</b><br><span class="reason">${why}</span>`;
    updateHud(true);
    syncSpeedButtons();
  }

  // ---------------------------------------------------------------- Render
  function render(t) {
    // 1) terreno
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = true;
    if (terrainCanvas) ctx.drawImage(terrainCanvas, 0, 0);

    // 2) territorio en buffer de baja resolución -> escalado suave
    const data = oImg.data;
    const pulse = 0.86 + 0.14 * Math.sin(t * 2.2);

    for (let y = 0, i = 0; y < H; y++) {
      for (let x = 0; x < W; x++, i++) {
        const o = owner[i];
        const p = i * 4;
        if (o !== 0) {
          const c = COLORS[o];
          const rim =
            x === 0 || owner[i - 1] !== o ||
            x === W - 1 || owner[i + 1] !== o ||
            y === 0 || owner[i - W] !== o ||
            y === H - 1 || owner[i + W] !== o;
          let cr, cg, cb, ca;
          if (linked[o][i]) {
            // color homogéneo para todo el territorio conectado
            if (rim) {
              cr = c.rim[0]; cg = c.rim[1]; cb = c.rim[2];
              ca = Math.round(235 * pulse);
            } else {
              cr = c.fill[0]; cg = c.fill[1]; cb = c.fill[2];
              ca = 118;
            }
          } else {
            // territorio incomunicado (suministro 0.10): color apagado y algo parpadeante
            const cool = 0.7;
            cr = c.fill[0] + (104 - c.fill[0]) * cool;
            cg = c.fill[1] + (104 - c.fill[1]) * cool;
            cb = c.fill[2] + (98 - c.fill[2]) * cool;
            const tw = 0.9 + 0.1 * Math.sin(t * 4 + i * 0.7);
            ca = (rim ? 145 : 78) * tw;
          }
          // si un enemigo está conquistando esta celda, se tiñe hacia su color
          let ap = 0, atk = 0;
          for (let k = 1; k <= factions; k++) {
            if (k === o) continue;
            const v = prog[k][i];
            if (v > ap) { ap = v; atk = k; }
          }
          if (ap > 0.04) {
            const ac = COLORS[atk];
            const m = (ap > 1 ? 1 : ap) * 0.8;
            cr += (ac.rim[0] - cr) * m;
            cg += (ac.rim[1] - cg) * m;
            cb += (ac.rim[2] - cb) * m;
          }
          data[p] = cr; data[p + 1] = cg; data[p + 2] = cb; data[p + 3] = ca;
        } else {
          let bv = 0, bk = 0;
          for (let k = 1; k <= factions; k++) {
            const v = prog[k][i];
            if (v > bv) { bv = v; bk = k; }
          }
          if (bv > 0.03) {
            const c = COLORS[bk];
            data[p] = c.fill[0]; data[p + 1] = c.fill[1]; data[p + 2] = c.fill[2];
            data[p + 3] = Math.round((bv > 1 ? 1 : bv) * 140);
          } else {
            data[p + 3] = 0;
          }
        }
      }
    }
    octx.putImageData(oImg, 0, 0);
    ctx.globalCompositeOperation = 'screen';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(oCan, 0, 0, cv.width, cv.height);
    ctx.globalCompositeOperation = 'source-over';

    // 3) núcleos (en la pantalla de inicio se dibuja el selector de núcleo)
    if (gameState !== 'setup') {
      for (let k = 1; k <= factions; k++) {
        const cx = corePos[k].x * scaleX, cy = corePos[k].y * scaleY;
        const c = COLORS[k];
        ctx.beginPath();
        ctx.arc(cx, cy, 4.4 * dpr, 0, TAU);
        ctx.fillStyle = `rgb(${c.rim[0]},${c.rim[1]},${c.rim[2]})`;
        ctx.fill();
        ctx.lineWidth = 2 * dpr;
        ctx.strokeStyle = c.hex;
        ctx.stroke();
      }
    } else {
      // marcador de núcleo: elegido (fuerte) o candidato bajo el ratón (suave)
      const drawMark = (c, strong) => {
        const cx = (c.x + 0.5) * scaleX, cy = (c.y + 0.5) * scaleY;
        const rr = (2.7 + 0.25 * Math.sin(t * 4)) * scaleX;
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU);
        ctx.fillStyle = strong ? 'rgba(70, 240, 215, 0.28)' : 'rgba(70, 240, 215, 0.12)';
        ctx.fill();
        ctx.lineWidth = 4 * dpr; ctx.strokeStyle = 'rgba(2, 10, 12, 0.5)'; ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU);
        ctx.lineWidth = 2 * dpr;
        ctx.strokeStyle = strong ? 'rgba(232, 255, 250, 0.96)' : 'rgba(200, 255, 245, 0.62)';
        ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, 4.2 * dpr, 0, TAU);
        ctx.fillStyle = strong ? '#eafffb' : 'rgba(220, 255, 248, 0.7)';
        ctx.fill();
        ctx.lineWidth = 2 * dpr; ctx.strokeStyle = COLORS[1].hex; ctx.stroke();
        ctx.restore();
      };
      if (chosenCore) drawMark(chosenCore, true);
      if (pickingCore && hoverCore) drawMark(hoverCore, false);
    }

    // 4) pincel de foco del jugador
    const fy0 = focus[YOU];
    if (gameState === 'playing' && fy0.active) {
      const fx = fy0.x * scaleX, fy = fy0.y * scaleY;
      const r = UNIT.radius * scaleX;

      const grad = ctx.createRadialGradient(fx, fy, r * 0.1, fx, fy, r);
      grad.addColorStop(0, 'rgba(120, 255, 232, 0.13)');
      grad.addColorStop(0.7, 'rgba(120, 255, 232, 0.05)');
      grad.addColorStop(1, 'rgba(120, 255, 232, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, TAU);
      ctx.fill();

      ctx.save();
      // trazo oscuro de base para que el círculo se lea sobre territorio o nieve
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, TAU);
      ctx.lineWidth = 3.8 * dpr;
      ctx.strokeStyle = 'rgba(2, 10, 12, 0.42)';
      ctx.stroke();
      // anillo discontinuo animado
      ctx.beginPath();
      ctx.arc(fx, fy, r, 0, TAU);
      ctx.setLineDash([6 * dpr, 6 * dpr]);
      ctx.lineDashOffset = -t * 16 * dpr;
      ctx.lineWidth = 1.7 * dpr;
      ctx.strokeStyle = 'rgba(225, 255, 248, 0.95)';
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(fx, fy, 2.6 * dpr, 0, TAU);
      ctx.fillStyle = 'rgba(240, 255, 252, 0.98)';
      ctx.fill();
      ctx.lineWidth = 1.4 * dpr;
      ctx.strokeStyle = 'rgba(2, 10, 12, 0.55)';
      ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- HUD
  function updateHud(force) {
    const now = performance.now();
    if (!force && now - lastHud < 80) return;
    lastHud = now;

    for (let k = 1; k <= factions; k++) {
      const p = count[k] / landTotal * 100;
      bars[k].style.width = p.toFixed(1) + '%';
      pcts[k].textContent = p.toFixed(1) + '%';
    }
    const s = Math.floor(elapsed);
    timerEl.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // ---------------------------------------------------------------- Layout
  function layout() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const chrome = 126;
    const availW = Math.max(300, window.innerWidth - 40);
    const availH = Math.max(220, window.innerHeight - chrome);
    let cssCell = Math.floor(Math.min(availW / W, availH / H));
    cssCell = Math.max(2, Math.min(12, cssCell));
    const cssW = W * cssCell, cssH = H * cssCell;

    cv.style.width = cssW + 'px';
    cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    scaleX = cv.width / W;
    scaleY = cv.height / H;

    hud.style.width = cssW + 'px';
    foot.style.width = cssW + 'px';

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    renderTerrain();
  }

  // ---------------------------------------------------------------- Input
  const PICK_HINT_DEFAULT = 'Haz clic en una celda de tierra para colocar tu núcleo';

  // Devuelve la celda de la rejilla bajo un evento de puntero (o null si cae fuera).
  function eventCell(ev) {
    const rect = cv.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const x = (ev.clientX - rect.left) / rect.width * W;
    const y = (ev.clientY - rect.top) / rect.height * H;
    if (x < 0 || y < 0 || x >= W || y >= H) return null;
    const cx = Math.floor(x), cy = Math.floor(y);
    return { x: cx, y: cy, i: cy * W + cx };
  }

  function setFocusFromEvent(ev) {
    const rect = cv.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = (ev.clientX - rect.left) / rect.width * W;
    const y = (ev.clientY - rect.top) / rect.height * H;
    const f = focus[YOU];
    f.x = Math.max(0, Math.min(W, x));
    f.y = Math.max(0, Math.min(H, y));
    f.active = true;
  }

  // En la pantalla de inicio: elegir núcleo con un clic en una celda de tierra jugable.
  function chooseCoreFromEvent(ev) {
    const c = eventCell(ev);
    if (c && playable[c.i]) {
      chosenCore = { x: c.x, y: c.y };
      pickingCore = false;
      hoverCore = null;
      syncSetupButtons();
    } else {
      // clic en mar / tierra de fondo: aviso breve
      pickHint.classList.add('invalid');
      pickHintText.textContent = 'Ahí no hay tierra jugable: elige otra celda';
      clearTimeout(chooseCoreFromEvent.timer);
      chooseCoreFromEvent.timer = setTimeout(() => {
        pickHint.classList.remove('invalid');
        pickHintText.textContent = PICK_HINT_DEFAULT;
      }, 1400);
    }
  }

  cv.addEventListener('pointermove', (ev) => {
    if (gameState === 'setup') {
      if (pickingCore) {
        const c = eventCell(ev);
        hoverCore = c && playable[c.i] ? { x: c.x, y: c.y } : null;
      }
      return;
    }
    setFocusFromEvent(ev);
  });
  cv.addEventListener('pointerdown', (ev) => {
    if (gameState === 'setup') {
      if (pickingCore) chooseCoreFromEvent(ev);
      return;
    }
    setFocusFromEvent(ev);
  });
  cv.addEventListener('pointerenter', (ev) => { if (gameState !== 'setup') setFocusFromEvent(ev); });
  cv.addEventListener('pointerleave', () => {
    if (gameState === 'setup') hoverCore = null;
    else focus[YOU].active = false;
  });

  // ---------------------------------------------------------------- Input y controles
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'r' || ev.key === 'R') { if (gameState !== 'setup') newGame(); }
    else if (ev.key === ' ' || ev.key === 'p' || ev.key === 'P') { ev.preventDefault(); togglePause(); }
    else if (ev.key === '1') setSpeed(1);
    else if (ev.key === '2') setSpeed(2);
    else if (ev.key === '4') setSpeed(4);
    else if (ev.key === '8') setSpeed(8);
    else if (ev.key === 'Enter' && gameState === 'setup') startMatch();
  });
  newBtn.addEventListener('click', newGame);
  ovBtn.addEventListener('click', newGame);
  adjustBtn.addEventListener('click', enterSetup);
  startBtn.addEventListener('click', () => { if (gameState === 'setup') startMatch(); });
  pauseBtn.addEventListener('click', togglePause);
  for (const btn of spdBtns) btn.addEventListener('click', () => setSpeed(Number(btn.dataset.speed)));
  window.addEventListener('resize', layout);

  // Crea las filas del marcador (todas las facciones posibles; luego se muestran solo las que juegan).
  // El orden es TÚ primero y después RIVAL 1..n, en columnas según cuántos bandos haya.
  function buildStandingsDOM() {
    for (let k = 1; k <= MAX_FACTIONS; k++) {
      const c = COLORS[k];
      const row = document.createElement('div');
      row.className = 'stand-row';
      row.style.display = 'none';
      const tag = document.createElement('span');
      tag.className = 'rtag';
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = c.hex;
      dot.style.boxShadow = `0 0 10px ${c.hex}`;
      const name = document.createElement('span');
      name.className = 'rname';
      name.textContent = c.tag;
      tag.appendChild(dot);
      tag.appendChild(name);
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('i');
      fill.style.background = `linear-gradient(90deg, rgb(${c.rim.join(',')}), rgb(${c.fill.join(',')}))`;
      fill.style.boxShadow = `0 0 12px rgba(${c.fill.join(',')}, .55)`;
      bar.appendChild(fill);
      const pct = document.createElement('span');
      pct.className = 'pct';
      pct.textContent = '0.0%';
      row.appendChild(tag);
      row.appendChild(bar);
      row.appendChild(pct);
      standingsEl.appendChild(row);
      standRows[k] = row;
      bars[k] = fill;
      pcts[k] = pct;
    }
  }

  function syncBrand() {
    const label = currentMap === 'random' ? 'Aleatorio' : (REAL_MAPS[currentMap] ? REAL_MAPS[currentMap].label : currentMap);
    brandInfo.textContent = `${label} · ${aiCount} ${aiCount === 1 ? 'rival' : 'rivales'}`;
  }
  function syncMapButtons() {
    for (const btn of mapBtns) btn.classList.toggle('active', btn.dataset.map === currentMap);
    syncBrand();
  }
  function syncSetupButtons() {
    for (const btn of setupMapBtns) btn.classList.toggle('active', btn.dataset.map === currentMap);
    for (const btn of setupRivalBtns) btn.classList.toggle('active', Number(btn.dataset.ai) === aiCount);
    for (const btn of setupCoreBtns) btn.classList.toggle('active', btn.dataset.core === (chosenCore ? 'pick' : 'random'));
    coreInfo.textContent = chosenCore ? '✓ colocado' : '';
    overlay.classList.toggle('picking', pickingCore && gameState === 'setup');
    syncRivalRows();
  }
  // Marcador: muestra las facciones en juego (TÚ primero) en 1-3 columnas según cuántas haya.
  function syncRivalRows() {
    for (let k = 1; k <= MAX_FACTIONS; k++) {
      if (standRows[k]) standRows[k].style.display = k <= factions ? '' : 'none';
    }
    const cols = factions <= 3 ? 1 : factions <= 6 ? 2 : 3;
    standingsEl.style.setProperty('--rows', Math.ceil(factions / cols));
    syncBrand();
  }
  function syncSpeedButtons() {
    for (const btn of spdBtns) btn.classList.toggle('active', Number(btn.dataset.speed) === speed && !paused);
    pauseBtn.classList.toggle('active', paused);
    pauseBtn.textContent = paused ? '▶' : '⏸';
    pauseBtn.title = paused ? 'Reanudar (Espacio)' : 'Pausa (Espacio)';
    pauseTag.classList.toggle('hidden', !(paused && gameState === 'playing'));
  }
  function setSpeed(s) {
    speed = s;
    paused = false;
    syncSpeedButtons();
  }
  function togglePause() {
    if (gameState !== 'playing') return;
    paused = !paused;
    syncSpeedButtons();
  }
  function setRivals(n) {
    aiCount = Math.max(1, Math.min(MAX_FACTIONS - 1, n));
    factions = aiCount + 1;
  }

  for (const btn of mapBtns) {
    btn.addEventListener('click', () => {
      if (gameState === 'setup') { previewMap(btn.dataset.map); syncSetupButtons(); return; }
      currentMap = btn.dataset.map;
      chosenCore = null;
      newGame();
    });
  }
  for (const btn of setupMapBtns) {
    btn.addEventListener('click', () => { previewMap(btn.dataset.map); syncSetupButtons(); });
  }
  for (const btn of setupRivalBtns) {
    btn.addEventListener('click', () => { setRivals(Number(btn.dataset.ai)); syncSetupButtons(); });
  }
  for (const btn of setupCoreBtns) {
    btn.addEventListener('click', () => {
      if (btn.dataset.core === 'random') {
        chosenCore = null;
        pickingCore = false;
        hoverCore = null;
      } else {
        pickingCore = true;
        hoverCore = null;
        pickHint.classList.remove('invalid');
        pickHintText.textContent = PICK_HINT_DEFAULT;
      }
      syncSetupButtons();
    });
  }
  pickCancel.addEventListener('click', () => {
    pickingCore = false;
    hoverCore = null;
    syncSetupButtons();
  });

  // ---------------------------------------------------------------- Ciclo de partida
  function clearTerritory() {
    owner.fill(0);
    count.fill(0);
    for (let k = 1; k <= MAX_FACTIONS; k++) { prog[k].fill(0); linked[k].fill(0); }
    for (let k = 2; k <= MAX_FACTIONS; k++) fieldDist[k].fill(9999);
    elapsed = 0;
  }

  // Muestra un mapa en la pantalla de inicio (sin empezar la partida).
  // Cambiar de mapa reinicia la elección de núcleo.
  function previewMap(id) {
    currentMap = id;
    chosenCore = null;
    pickingCore = false;
    hoverCore = null;
    applyMap(currentMap);
    clearTerritory();
    renderTerrain();
    updateHud(true);
    syncMapButtons();
  }

  // Pantalla de inicio: elegir mapa, número de rivales y núcleo.
  function enterSetup() {
    gameState = 'setup';
    paused = false;
    overlay.classList.remove('hidden', 'lost', 'picking');
    overlay.classList.add('setup');
    document.body.classList.add('in-setup');
    previewMap(currentMap);
    syncSetupButtons();
    syncSpeedButtons();
  }

  // Empieza la partida sobre el terreno ya aplicado (previewMap / applyMap).
  function startMatch() {
    clearTerritory();
    gameState = 'playing';
    paused = false;
    pickingCore = false;
    hoverCore = null;
    overlay.classList.add('hidden');
    overlay.classList.remove('setup', 'lost', 'picking');
    document.body.classList.remove('in-setup');
    supplyTimer = 0;
    fieldTimer = 0;

    // si el jugador colocó su núcleo en el mapa, se respeta; los rivales se reparten lejos
    let fixed = -1;
    if (chosenCore) {
      const ci = chosenCore.y * W + chosenCore.x;
      if (playable[ci]) fixed = ci; else chosenCore = null;
    }
    const cores = pickCores(factions, fixed);
    for (let k = 1; k <= factions; k++) {
      const c = cores[k - 1];
      coreIdx[k] = c.y * W + c.x;
      corePos[k] = { x: c.x + 0.5, y: c.y + 0.5 };
      initialDisk(coreIdx[k], k);
    }
    for (let k = 1; k <= factions; k++) buildSupport(k);
    for (let k = 2; k <= factions; k++) recomputeField(k);

    for (let k = 1; k <= MAX_FACTIONS; k++) {
      focus[k].x = corePos[k] ? corePos[k].x : 0;
      focus[k].y = corePos[k] ? corePos[k].y : 0;
      focus[k].active = false;
    }
    for (let k = 2; k <= factions; k++) {
      aiFocusPick(k);
      aiTimer[k] = 0.5 + (k - 2) * 0.35;
    }

    syncRivalRows();
    renderTerrain();
    updateHud(true);
    syncSpeedButtons();
  }

  // Nueva partida con el mapa y rivales actuales (regenera el terreno: semilla nueva si es Aleatorio).
  function newGame() {
    applyMap(currentMap);
    syncMapButtons();
    startMatch();
  }

  // ---------------------------------------------------------------- Loop
  const perf = { tick: 0, render: 0, fps: 0 };
  let last = performance.now();
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt < 0) dt = 0;
    if (dt > 0.25) dt = 0.25;

    const t1 = performance.now();
    if (gameState === 'playing' && !paused) {
      // subpasos para que la simulación vaya a tiempo real aunque bajen los FPS;
      // la velocidad (×1, ×2, ×4) multiplica el tiempo simulado por fotograma
      let remaining = Math.min(0.5, dt * speed);
      while (remaining > 0 && gameState === 'playing' && !paused) {
        const step = Math.min(remaining, 0.05);
        tick(step);
        remaining -= step;
      }
    }
    const t2 = performance.now();
    updateHud(false);
    render(now / 1000);
    const t3 = performance.now();

    perf.tick += (t2 - t1 - perf.tick) * 0.1;
    perf.render += (t3 - t2 - perf.render) * 0.1;
    perf.fps += (1 / Math.max(1e-3, dt) - perf.fps) * 0.1;

    requestAnimationFrame(frame);
  }

  // hook de depuración (consola): __blob.counts, __blob.cores, __blob.perf...
  // counts = [tú, rival 1, ...]; cores = [tú, rival 1, ...]
  window.__blob = {
    get state() { return gameState; },
    get rivals() { return aiCount; },
    get factions() { return factions; },
    get speed() { return speed; },
    get paused() { return paused; },
    get counts() { return count.slice(1, factions + 1); },
    get cores() { const o = []; for (let k = 1; k <= factions; k++) o.push({ ...corePos[k] }); return o; },
    get elevation() { return elevation; },
    get cost() { return cost; },
    get owner() { return owner; },
    get focus() { return focus; },
    get linked() { return linked; },
    get prog() { return prog; },
    get playable() { return playable; },
    get landTotal() { return landTotal; },
    get map() { return currentMap; },
    get chosenCore() { return chosenCore ? { ...chosenCore } : null; },
    get picking() { return pickingCore; },
    perf,
    // pinta una celda como si la hubiera reclamado `who` (solo para pruebas)
    paint(i, who) { claim(i, who); },
    // suministro (0.10..1) de una celda propia: defensa y color
    supplyAt(i) {
      const o = owner[i];
      if (!o) return 0;
      return cellSupply(o, i % W, (i / W) | 0, i);
    },
    // celda propia más lejana en la dirección (dx, dy)
    extent(who, dx, dy) {
      let best = -Infinity, bi = -1;
      for (let y = 0, i = 0; y < H; y++) {
        for (let x = 0; x < W; x++, i++) {
          if (owner[i] !== who) continue;
          const p = x * dx + y * dy;
          if (p > best) { best = p; bi = i; }
        }
      }
      if (bi < 0) return null;
      return { x: (bi % W) + 0.5, y: ((bi / W) | 0) + 0.5 };
    },
    // avanza la simulación sin renderizar (para probar balance)
    sim(seconds) {
      const steps = Math.round(seconds / 0.05);
      for (let k = 0; k < steps && gameState === 'playing'; k++) tick(0.05);
      return { state: gameState, counts: count.slice(1, factions + 1), elapsed };
    },
  };

  // ---------------------------------------------------------------- Init
  buildStandingsDOM();
  layout();
  enterSetup();
  requestAnimationFrame((now) => {
    last = now;
    requestAnimationFrame(frame);
  });
})();
