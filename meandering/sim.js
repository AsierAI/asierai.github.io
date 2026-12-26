/*
 * MEANDRA · núcleo de simulación
 * -----------------------------------------------------------------------------
 * Modelo cinemático de migración de meandros basado en:
 *   Howard, A. D. & Knutson, T. R. (1984), Water Resources Research 20(11).
 *   Ikeda, S., Parker, G. & Sawai, K. (1981), J. Fluid Mech. 112.
 *   Sylvester, Z., Durkin, P. & Covault, J. A. (2019), Geology 47 (meanderpy).
 *
 * La línea de centro del cauce es una curva lagrangiana muestreada a intervalos
 * regulares. En cada subpaso:
 *   1. Se calcula la curvatura adimensional W·κ en cada nodo.
 *   2. Se obtiene la tasa nominal R0 = k_l · f(W·κ) · E(x,y).
 *   3. Se convoluciona aguas arriba con un núcleo exponencial (memoria espacial).
 *   4. Cada nodo se desplaza en la normal; se re-muestrea la curva.
 *   5. Si dos tramos no adyacentes se acercan más que d_c, se ejecuta un corte
 *      de cuello: el bucle se convierte en lago en herradura y se empalma el río.
 *
 * El módulo es UMD: funciona en el navegador (window.MeanderCore) y en Node
 * (require('./sim.js')) para poder probar el algoritmo sin interfaz.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MeanderCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Dominio de visualización en metros. El eje Y crece hacia abajo (como canvas).
  var WORLD = Object.freeze({
    width: 12000,
    height: 6400,
    centerY: 3200,
    marginX: 800
  });

  var OXBOW_WATER_LIFE = 180; // años que un lago en herradura se representa como agua abierta
  var MAX_DIMLESS_CURVATURE = 2.0; // |W·κ| máximo para evitar singularidades numéricas
  var MIN_POINTS = 24;
  var SNAPSHOT_LIMIT = 1800; // huellas de línea de centro que alimentan la escultura 3D

  // Ajustes curados para cada planformación inicial.
  var PRESETS = Object.freeze({
    meandro: { label: 'Meandro', waves: 7, amplitude: 360 },
    kinoshita: { label: 'Kinoshita', waves: 5, amplitude: 420 },
    recta: { label: 'Casi recta', waves: 6, amplitude: 360 }
  });

  var DEFAULTS = Object.freeze({
    seed: 7,
    preset: 'meandro',
    waves: 7,
    amplitude: 360,

    // Geometría e hidráulica
    width: 120,        // W, ancho del cauce (m)
    depth: 5.0,        // D, profundidad media (m)
    kl: 28.0,          // k_l, erosionabilidad / tasa de migración (m/año)
    cf: 0.010,         // C_f, coeficiente de fricción adimensional
    gamma: 2.5,        // Γ, peso de la memoria aguas arriba
    omega: -1.0,       // Ω, peso de la curvatura local (Howard & Knutson)
    nonlinearity: 1.0, // exponente p en R0 = k_l · signo(C) · |C|^p
    cutoffRatio: 2.0,  // d_c / W (2.0 es el valor usual de meanderpy)
    heterogeneity: 0.18,
    cutoffsEnabled: true,

    // Discretización
    ds: 35,            // separación entre nodos (m)
    dt: 0.5,           // años de tiempo de modelo por paso
    padStart: 6,       // nodos anclados aguas arriba
    padEnd: 14         // nodos anclados aguas abajo (cola recta de salida)
  });

  var PARAM_LIMITS = Object.freeze({
    width: [60, 240],
    depth: [4, 12],
    kl: [5, 160],
    cf: [0.003, 0.014],
    gamma: [0.5, 5],
    nonlinearity: [0.4, 2.0],
    cutoffRatio: [0.9, 4.0],
    heterogeneity: [0, 0.7],
    waves: [2, 10],
    amplitude: [80, 700],
    ds: [24, 55]
  });

  /* ---------------------------------------------------------------------------
   * Utilidades matemáticas
   * ------------------------------------------------------------------------- */

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  function mulberry32(seed) {
    var a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashSeed(seed) {
    var h = (Number(seed) >>> 0) ^ 0x9e3779b9;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
  }

  /* Ruido de valor 2D con retícula periódica de 64×64. */
  function makeValueNoise(rng) {
    var N = 64;
    var MASK = N - 1;
    var table = new Float64Array(N * N);
    for (var i = 0; i < table.length; i++) table[i] = rng() * 2 - 1;

    function at(ix, iy) {
      return table[((iy & MASK) << 6) | (ix & MASK)];
    }

    return function noise(x, y) {
      var x0 = Math.floor(x);
      var y0 = Math.floor(y);
      var tx = smoothstep(x - x0);
      var ty = smoothstep(y - y0);
      var a = at(x0, y0);
      var b = at(x0 + 1, y0);
      var c = at(x0, y0 + 1);
      var d = at(x0 + 1, y0 + 1);
      return lerp(lerp(a, b, tx), lerp(c, d, tx), ty);
    };
  }

  /* Campo fractal de erosionabilidad relativa E(x,y) ∈ [1-h, 1+h]. */
  function makeErodibilityField(seed, heterogeneity) {
    var rng = mulberry32(hashSeed(seed) ^ 0x51ed270b);
    var noise = makeValueNoise(rng);
    var octaves = [
      { len: 2600, amp: 0.58, ox: 13.1, oy: 7.7 },
      { len: 1050, amp: 0.28, ox: -4.2, oy: 21.3 },
      { len: 430, amp: 0.14, ox: 31.7, oy: -11.9 }
    ];

    function raw(x, y) {
      var v = 0;
      for (var k = 0; k < octaves.length; k++) {
        var o = octaves[k];
        v += o.amp * noise(x / o.len + o.ox, y / o.len + o.oy);
      }
      return v;
    }

    return {
      raw: raw,
      sample: function (x, y) {
        if (heterogeneity <= 0) return 1;
        // Se normaliza suavemente para que la mayoría de valores queden en ±1.
        var r = clamp(raw(x, y) * 1.35, -1, 1);
        return clamp(1 + heterogeneity * r, 0.25, 2.25);
      }
    };
  }

  /* ---------------------------------------------------------------------------
   * Geometría de polilíneas
   * ------------------------------------------------------------------------- */

  function polylineLength(x, y) {
    var total = 0;
    for (var i = 1; i < x.length; i++) {
      total += Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
    }
    return total;
  }

  function cumulativeLengths(x, y) {
    var n = x.length;
    var cum = new Float64Array(n);
    for (var i = 1; i < n; i++) {
      cum[i] = cum[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
    }
    return cum;
  }

  function catmullRom(p0, p1, p2, p3, t) {
    var t2 = t * t;
    var t3 = t2 * t;
    return 0.5 * (
      2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  }

  /*
   * Re-muestrea una polilínea a separación aproximadamente uniforme `ds` usando
   * una spline de Catmull-Rom que interpola los nodos (sin suavizado global).
   * Devuelve Float64Array x, y.
   */
  function resampleCatmull(x, y, ds) {
    var n = x.length;
    if (n < 2) return { x: Float64Array.from(x), y: Float64Array.from(y) };

    var cum = cumulativeLengths(x, y);
    var total = cum[n - 1];
    if (!(total > 0)) return { x: Float64Array.from(x), y: Float64Array.from(y) };

    var nNew = Math.max(MIN_POINTS, Math.round(total / ds) + 1);
    var nx = new Float64Array(nNew);
    var ny = new Float64Array(nNew);
    var seg = 0;

    for (var k = 0; k < nNew; k++) {
      var target = total * k / (nNew - 1);
      while (seg < n - 2 && cum[seg + 1] < target) seg++;
      var segLen = cum[seg + 1] - cum[seg];
      var t = segLen > 1e-12 ? (target - cum[seg]) / segLen : 0;
      t = clamp(t, 0, 1);

      var i0 = seg > 0 ? seg - 1 : 0;
      var i1 = seg;
      var i2 = seg + 1;
      var i3 = seg + 2 < n ? seg + 2 : n - 1;

      nx[k] = catmullRom(x[i0], x[i1], x[i2], x[i3], t);
      ny[k] = catmullRom(y[i0], y[i1], y[i2], y[i3], t);
    }
    // Los extremos deben permanecer exactamente anclados.
    nx[0] = x[0];
    ny[0] = y[0];
    nx[nNew - 1] = x[n - 1];
    ny[nNew - 1] = y[n - 1];
    return { x: nx, y: ny };
  }

  /*
   * Curvatura con signo mediante la fórmula de Menger (circunferencia por tres
   * puntos consecutivos). Es invariante frente a la separación entre nodos.
   * El signo es positivo cuando la curva gira hacia el lado +m = (t_y, -t_x).
   */
  function computeCurvature(x, y) {
    var n = x.length;
    var kappa = new Float64Array(n);
    for (var i = 1; i < n - 1; i++) {
      var ax = x[i] - x[i - 1];
      var ay = y[i] - y[i - 1];
      var bx = x[i + 1] - x[i];
      var by = y[i + 1] - y[i];
      var cx = x[i + 1] - x[i - 1];
      var cy = y[i + 1] - y[i - 1];
      var cross = ax * by - ay * bx;
      var denom = Math.hypot(ax, ay) * Math.hypot(bx, by) * Math.hypot(cx, cy);
      kappa[i] = denom > 1e-12 ? 2 * cross / denom : 0;
    }
    if (n > 2) {
      kappa[0] = kappa[1];
      kappa[n - 1] = kappa[n - 2];
    }
    return kappa;
  }

  /*
   * Normales en los nodos. Devuelve el vector unitario m = (t_y, -t_x), que es
   * la dirección de migración cuando R1 > 0. Se usa la tangente media de los
   * segmentos adyacentes (vector bisector) para que las orillas no se abran.
   */
  function nodeNormals(x, y, outNx, outNy) {
    var n = x.length;
    var nx = outNx || new Float64Array(n);
    var ny = outNy || new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var tx, ty;
      if (i === 0) {
        tx = x[1] - x[0];
        ty = y[1] - y[0];
      } else if (i === n - 1) {
        tx = x[n - 1] - x[n - 2];
        ty = y[n - 1] - y[n - 2];
      } else {
        tx = x[i + 1] - x[i - 1];
        ty = y[i + 1] - y[i - 1];
      }
      var len = Math.hypot(tx, ty);
      if (len > 1e-12) {
        nx[i] = ty / len;
        ny[i] = -tx / len;
      } else {
        nx[i] = 0;
        ny[i] = 0;
      }
    }
    return { x: nx, y: ny };
  }

  /*
   * Construye el polígono de las dos orillas separadas W/2 de la línea de centro.
   * Devuelve {ax, ay, bx, by}: orilla A (lado +m) y orilla B (lado -m).
   */
  function buildBanks(x, y, width) {
    var n = x.length;
    var nrm = nodeNormals(x, y);
    var half = width * 0.5;
    var ax = new Float64Array(n);
    var ay = new Float64Array(n);
    var bx = new Float64Array(n);
    var by = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      ax[i] = x[i] + nrm.x[i] * half;
      ay[i] = y[i] + nrm.y[i] * half;
      bx[i] = x[i] - nrm.x[i] * half;
      by[i] = y[i] - nrm.y[i] * half;
    }
    return { ax: ax, ay: ay, bx: bx, by: by };
  }

  /* Área aproximada de un polígono cerrado (teorema de la ruta). */
  function polygonArea(x, y) {
    var a = 0;
    for (var i = 0, j = x.length - 1; i < x.length; j = i++) {
      a += x[j] * y[i] - x[i] * y[j];
    }
    return Math.abs(a) * 0.5;
  }

  /* ---------------------------------------------------------------------------
   * Planformaciones iniciales
   * ------------------------------------------------------------------------- */

  function finalizeInitial(x, y, ds) {
    return resampleCatmull(x, y, ds);
  }

  function generateSineLike(seed, waves, amplitude, ds, straight) {
    var xStart = WORLD.marginX;
    var xEnd = WORLD.width - WORLD.marginX;
    var valley = xEnd - xStart;
    var n = Math.round(valley / (ds * 0.8)) + 1;
    var px = new Float64Array(n);
    var py = new Float64Array(n);
    var rng = mulberry32(hashSeed(seed) ^ 0x2f6e2b1d);
    var eps = straight ? (2 + 0.018 * amplitude) : amplitude;
    var phase1 = rng() * 2 * Math.PI;
    var phase2 = rng() * 2 * Math.PI;
    // Envolvente de amplitud a lo largo del valle: hace que unos bucles sean
    // más grandes que otros, como en una llanura aluvial real. No altera los
    // extremos porque multiplica a un seno que ya se anula en u = 0 y u = 1.
    var envPhase1 = rng() * 2 * Math.PI;
    var envPhase2 = rng() * 2 * Math.PI;
    var envFreq = 1 + Math.floor(rng() * 2);
    var envStrength = 0.16 + rng() * 0.12;

    for (var i = 0; i < n; i++) {
      var u = i / (n - 1);
      px[i] = xStart + valley * u;
      var y;
      if (straight) {
        // Perturbación multi-modo de amplitud muy pequeña; deja que la
        // inestabilidad de curvatura genere los meandros.
        y = eps * (
          0.66 * Math.sin(2 * Math.PI * waves * u + phase1 * Math.sin(2 * Math.PI * u)) +
          0.34 * Math.sin(2 * Math.PI * (waves + 3) * u + phase2 * Math.sin(2 * Math.PI * u) + 0.7)
        );
      } else {
        // Meandro sinusoidal con deformación de fase y envolvente de amplitud.
        var env = 1 +
          envStrength * Math.sin(2 * Math.PI * envFreq * u + envPhase1) +
          0.45 * envStrength * Math.sin(2 * Math.PI * (envFreq + 2) * u + envPhase2);
        var phase = 2 * Math.PI * waves * u + 0.40 * Math.sin(2 * Math.PI * u);
        y = amplitude * env * (
          0.94 * Math.sin(phase) +
          0.08 * Math.sin(2 * phase + 0.8)
        );
      }
      py[i] = WORLD.centerY + y;
    }
    return finalizeInitial(px, py, ds);
  }

  function generateKinoshita(seed, waves, amplitude, ds) {
    var xStart = WORLD.marginX;
    var xEnd = WORLD.width - WORLD.marginX;
    var valley = xEnd - xStart;
    var wavelength = valley / waves;
    // La amplitud de la curva de Kinoshita se controla con la amplitud del
    // ángulo de rumbo θ0. Para que la escala sea intuitiva se calibra θ0 con
    // la aproximación de pequeña amplitud y se normaliza la desviación final.
    var theta0 = clamp(Math.PI * amplitude / wavelength, 0.15, 1.38);
    var steps = 4096;
    var Ls = valley / 0.9;
    var tx = new Float64Array(steps + 1);
    var ty = new Float64Array(steps + 1);
    var tries = 0;

    // Ajuste iterativo de la longitud de arco para que el desplazamiento en x
    // coincida con el ancho del valle.
    while (tries < 4) {
      var h = Ls / steps;
      tx[0] = 0;
      ty[0] = 0;
      var xmin = 0, xmax = 0;
      for (var i = 1; i <= steps; i++) {
        var s = (i - 0.5) * h;
        // θ(s) = θ0·sen(k s); esta integración da lugar a bucles asimétricos
        // (el lado aguas arriba es más cerrado que el lado aguas abajo).
        var theta = theta0 * Math.sin(2 * Math.PI * waves * s / Ls) +
                    0.16 * theta0 * Math.sin(4 * Math.PI * waves * s / Ls + 0.6);
        tx[i] = tx[i - 1] + h * Math.cos(theta);
        ty[i] = ty[i - 1] + h * Math.sin(theta);
        if (tx[i] < xmin) xmin = tx[i];
        if (tx[i] > xmax) xmax = tx[i];
      }
      var span = xmax - xmin;
      if (span <= 0) break;
      var ratio = valley / span;
      if (Math.abs(ratio - 1) < 0.002) break;
      Ls *= ratio;
      tries++;
    }

    // El armónico secundario puede introducir una deriva neta en y; se elimina
    // con una corrección lineal para que ambos extremos queden a la misma cota.
    var yStart = ty[0];
    var yEnd = ty[steps];
    var dxTotal = tx[steps] - tx[0];
    for (var d = 0; d <= steps; d++) {
      var frac = Math.abs(dxTotal) > 1e-9 ? (tx[d] - tx[0]) / dxTotal : d / steps;
      ty[d] -= yStart + (yEnd - yStart) * frac;
    }

    var maxDev = 0;
    var meanY = 0;
    for (var j = 0; j <= steps; j++) meanY += ty[j];
    meanY /= (steps + 1);
    for (var k = 0; k <= steps; k++) {
      ty[k] -= meanY;
      maxDev = Math.max(maxDev, Math.abs(ty[k]));
    }
    var scale = maxDev > 1e-9 ? amplitude / maxDev : 1;
    // x se reescala suavemente al rango del dominio.
    var xmin2 = tx[0], xmax2 = tx[0];
    for (var m = 0; m <= steps; m++) {
      if (tx[m] < xmin2) xmin2 = tx[m];
      if (tx[m] > xmax2) xmax2 = tx[m];
    }
    var xscale = valley / Math.max(1e-9, xmax2 - xmin2);
    var px = new Float64Array(steps + 1);
    var py = new Float64Array(steps + 1);
    for (var q = 0; q <= steps; q++) {
      px[q] = xStart + (tx[q] - xmin2) * xscale;
      py[q] = WORLD.centerY + ty[q] * scale;
    }
    return finalizeInitial(px, py, ds);
  }

  function generateInitialCenterline(params) {
    var ds = params.ds;
    if (params.preset === 'kinoshita') {
      return generateKinoshita(params.seed, params.waves, params.amplitude, ds);
    }
    return generateSineLike(params.seed, params.waves, params.amplitude, ds, params.preset === 'recta');
  }

  /* ---------------------------------------------------------------------------
   * Simulador
   * ------------------------------------------------------------------------- */

  function normalizeParams(input) {
    var p = {};
    var src = input || {};
    var keys = Object.keys(DEFAULTS);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      p[k] = src[k] !== undefined ? src[k] : DEFAULTS[k];
    }
    p.width = clamp(Number(p.width), PARAM_LIMITS.width[0], PARAM_LIMITS.width[1]);
    p.depth = clamp(Number(p.depth), PARAM_LIMITS.depth[0], PARAM_LIMITS.depth[1]);
    p.kl = clamp(Number(p.kl), PARAM_LIMITS.kl[0], PARAM_LIMITS.kl[1]);
    p.cf = clamp(Number(p.cf), PARAM_LIMITS.cf[0], PARAM_LIMITS.cf[1]);
    p.gamma = clamp(Number(p.gamma), PARAM_LIMITS.gamma[0], PARAM_LIMITS.gamma[1]);
    p.nonlinearity = clamp(Number(p.nonlinearity), PARAM_LIMITS.nonlinearity[0], PARAM_LIMITS.nonlinearity[1]);
    p.cutoffRatio = clamp(Number(p.cutoffRatio), PARAM_LIMITS.cutoffRatio[0], PARAM_LIMITS.cutoffRatio[1]);
    p.heterogeneity = clamp(Number(p.heterogeneity), PARAM_LIMITS.heterogeneity[0], PARAM_LIMITS.heterogeneity[1]);
    p.waves = clamp(Math.round(Number(p.waves)), PARAM_LIMITS.waves[0], PARAM_LIMITS.waves[1]);
    p.amplitude = clamp(Number(p.amplitude), PARAM_LIMITS.amplitude[0], PARAM_LIMITS.amplitude[1]);
    p.ds = clamp(Number(p.ds), PARAM_LIMITS.ds[0], PARAM_LIMITS.ds[1]);
    p.dt = clamp(Number(p.dt) > 0 ? Number(p.dt) : DEFAULTS.dt, 0.02, 5);
    p.seed = Math.round(Number(p.seed)) || 0;
    p.cutoffsEnabled = p.cutoffsEnabled !== false;
    p.padStart = Math.max(3, Math.round(p.padStart));
    p.padEnd = Math.max(3, Math.round(p.padEnd));
    return p;
  }

  function MeanderSim(options) {
    this.params = normalizeParams(options);
    this.reset();
  }

  MeanderSim.prototype.reset = function () {
    var p = this.params;
    this.field = makeErodibilityField(p.seed, p.heterogeneity);
    var init = generateInitialCenterline(p);
    this.x = init.x;
    this.y = init.y;
    this.n = this.x.length;
    this.ds = p.ds;

    this.t = 0;
    this.steps = 0;
    this.oxbows = [];
    this.events = [];
    this.snapshots = [];
    this._snapshotEpoch = 0;
    this.cutoffCount = 0;
    this.erodedArea = 0; // m² brutos de orilla erosionada
    this.history = [];
    this.lastCutoffs = [];
    this.curvDimless = new Float64Array(this.n);
    this.r0 = new Float64Array(this.n);
    this.r1 = new Float64Array(this.n);
    this.maxRate = 0;
    this.meanRate = 0;
    this.maxCurv = 0;
    this.sinuosity = this.computeSinuosity();
    this.bounds = this._computeBounds(this.x, this.y, p.width * 0.75, null);

    this._computeRates();
    this._recordHistory();
    this._recordSnapshot();
  };

  /*
   * Guarda una huella (x, y) de la línea de centro para la escultura 3D.
   * El número de huellas está acotado: al superar SNAPSHOT_LIMIT se decima por
   * 2 y se incrementa _snapshotEpoch para que el renderizador 3D reconstruya.
   */
  MeanderSim.prototype._recordSnapshot = function () {
    this.snapshots.push({
      t: this.t,
      x: Float32Array.from(this.x),
      y: Float32Array.from(this.y)
    });
    if (this.snapshots.length > SNAPSHOT_LIMIT) {
      var src = this.snapshots;
      var next = [];
      for (var i = 0; i < src.length; i += 2) next.push(src[i]);
      if (next[next.length - 1] !== src[src.length - 1]) next.push(src[src.length - 1]);
      this.snapshots = next;
      this._snapshotEpoch++;
    }
  };

  MeanderSim.prototype._computeBounds = function (x, y, pad, into) {
    var b = into || { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (var i = 0; i < x.length; i++) {
      var px = x[i], py = y[i];
      if (px - pad < b.minX) b.minX = px - pad;
      if (px + pad > b.maxX) b.maxX = px + pad;
      if (py - pad < b.minY) b.minY = py - pad;
      if (py + pad > b.maxY) b.maxY = py + pad;
    }
    return b;
  };

  MeanderSim.prototype.computeSinuosity = function () {
    var n = this.n;
    var len = polylineLength(this.x, this.y);
    var chord = Math.hypot(this.x[n - 1] - this.x[0], this.y[n - 1] - this.y[0]);
    return chord > 1e-9 ? len / chord : 1;
  };

  MeanderSim.prototype.length = function () {
    return polylineLength(this.x, this.y);
  };

  /*
   * Calcula curvatura, tasa nominal y tasa efectiva de migración.
   * Rellena this.curvDimless, this.r0 y this.r1.
   */
  MeanderSim.prototype._computeRates = function () {
    var p = this.params;
    var n = this.n;
    var x = this.x;
    var y = this.y;
    var W = p.width;
    var kappa = computeCurvature(x, y);
    var alpha = 2 * p.cf / p.depth;
    var omega = p.omega;
    var gamma = p.gamma;
    var kl = p.kl;
    var expo = p.nonlinearity;

    var curv = new Float64Array(n);
    var r0 = new Float64Array(n);
    var r1 = new Float64Array(n);

    for (var i = 0; i < n; i++) {
      var c = clamp(W * kappa[i], -MAX_DIMLESS_CURVATURE, MAX_DIMLESS_CURVATURE);
      curv[i] = c;
      var ac = Math.abs(c);
      var f = ac < 1e-12 ? 0 : Math.sign(c) * Math.pow(ac, expo);
      var e = this.field.sample(x[i], y[i]);
      r0[i] = kl * f * e;
    }

    // Convolución causal aguas arriba:
    //   S_i = R0_i + e^{-α Δs_i} S_{i-1}
    //   R1_i = Ω R0_i + Γ S_i / G_i,   G_i = 1 + e^{-α Δs_i} G_{i-1}
    // Es algebraicamente idéntica a la suma discreta de Howard & Knutson,
    // pero O(N) en lugar de O(N²).
    var sumR = 0;
    var sumG = 0;
    for (var j = 0; j < n; j++) {
      if (j === 0) {
        sumR = r0[0];
        sumG = 1;
      } else {
        var ds = Math.hypot(x[j] - x[j - 1], y[j] - y[j - 1]);
        var w = Math.exp(-alpha * ds);
        sumR = r0[j] + w * sumR;
        sumG = 1 + w * sumG;
      }
      r1[j] = omega * r0[j] + gamma * sumR / sumG;
    }

    var sinuosity = this.computeSinuosity();
    var factor = Math.pow(Math.max(sinuosity, 1), -2 / 3);

    var padS = p.padStart;
    var padE = p.padEnd;
    var maxRate = 0;
    var sumRate = 0;
    var moved = 0;
    var maxCurv = 0;

    for (var k = 0; k < n; k++) {
      var anchored = k < padS || k >= n - padE;
      if (anchored) {
        r1[k] = 0;
      } else {
        r1[k] *= factor;
        var a = Math.abs(r1[k]);
        if (a > maxRate) maxRate = a;
        sumRate += a;
        moved++;
      }
      var cc = Math.abs(curv[k]);
      if (!anchored && cc > maxCurv) maxCurv = cc;
    }

    this.curvDimless = curv;
    this.r0 = r0;
    this.r1 = r1;
    this.sinuosity = sinuosity;
    this.maxRate = maxRate;
    this.meanRate = moved ? sumRate / moved : 0;
    this.maxCurv = maxCurv;
    this._cutoffDist = p.cutoffsEnabled ? p.cutoffRatio * W : 0;
  };

  /*
   * Busca el par (i, j) no adyacente con menor distancia euclídea por debajo
   * de d_c usando una rejilla espacial (O(N) esperado).
   */
  MeanderSim.prototype._findBestCutoff = function () {
    var p = this.params;
    if (!p.cutoffsEnabled) return null;
    var cutDist = p.cutoffRatio * p.width;
    var cutDist2 = cutDist * cutDist;
    var n = this.n;
    var x = this.x;
    var y = this.y;
    // Longitud mínima de arco del bucle para que un acercamiento cuente como
    // corte y no como un simple codo. Crece con d_c: umbrales grandes podan
    // bucles más cerrados, no cualquier curva.
    var skipArc = Math.max(4 * p.width, 1.5 * cutDist + 2 * this.ds);
    var skip = Math.max(8, Math.ceil(skipArc / this.ds));
    var padS = p.padStart;
    var padE = p.padEnd;
    var cell = cutDist;
    var inv = 1 / cell;
    var buckets = new Map();

    for (var a = 0; a < n; a++) {
      var ix = Math.floor(x[a] * inv);
      var iy = Math.floor(y[a] * inv);
      var key = ix * 100003 + iy;
      var list = buckets.get(key);
      if (list) list.push(a);
      else buckets.set(key, [a]);
    }

    var bestI = -1;
    var bestJ = -1;
    var bestD2 = cutDist2;

    for (var i = padS; i < n - padE; i++) {
      var cxi = Math.floor(x[i] * inv);
      var cyi = Math.floor(y[i] * inv);
      for (var dx = -1; dx <= 1; dx++) {
        for (var dy = -1; dy <= 1; dy++) {
          var arr = buckets.get((cxi + dx) * 100003 + (cyi + dy));
          if (!arr) continue;
          for (var q = 0; q < arr.length; q++) {
            var j = arr[q];
            if (j - i < skip) continue;
            if (j > n - 1 - padE) continue;
            var ddx = x[j] - x[i];
            var ddy = y[j] - y[i];
            var d2 = ddx * ddx + ddy * ddy;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestI = i;
              bestJ = j;
            }
          }
        }
      }
    }

    if (bestI >= 0) {
      return { i: bestI, j: bestJ, dist: Math.sqrt(bestD2) };
    }
    return null;
  };

  /* Ejecuta cortes de cuello en cadena hasta que ninguno sea posible. */
  MeanderSim.prototype._applyCutoffs = function (tNow) {
    var cuts = [];
    if (!this.params.cutoffsEnabled) return cuts;

    for (var pass = 0; pass < 4; pass++) {
      var pair = this._findBestCutoff();
      if (!pair) break;

      var i = pair.i;
      var j = pair.j;
      var loopX = this.x.slice(i, j + 1);
      var loopY = this.y.slice(i, j + 1);
      var loopLen = polylineLength(loopX, loopY);
      var sinBefore = this.computeSinuosity();
      var id = this.cutoffCount + 1;
      var oxbow = {
        id: id,
        x: loopX,
        y: loopY,
        t: tNow,
        loopLength: loopLen,
        neckDist: pair.dist,
        neckX: 0.5 * (this.x[i] + this.x[j]),
        neckY: 0.5 * (this.y[i] + this.y[j]),
        sinuosityBefore: sinBefore,
        sinuosityAfter: 0
      };
      this.oxbows.push(oxbow);
      this.cutoffCount = id;

      // Empalme topológico: se conservan los nodos [0..i] y [j..n-1].
      var newN = (i + 1) + (this.n - j);
      var nx = new Float64Array(newN);
      var ny = new Float64Array(newN);
      nx.set(this.x.subarray(0, i + 1), 0);
      nx.set(this.x.subarray(j), i + 1);
      ny.set(this.y.subarray(0, i + 1), 0);
      ny.set(this.y.subarray(j), i + 1);

      var res = resampleCatmull(nx, ny, this.ds);
      this.x = res.x;
      this.y = res.y;
      this.n = res.x.length;
      this.sinuosity = this.computeSinuosity();
      oxbow.sinuosityAfter = this.sinuosity;

      var event = {
        id: id,
        t: tNow,
        x: oxbow.neckX,
        y: oxbow.neckY,
        loopLength: loopLen,
        removedNodes: j - i,
        neckDist: pair.dist,
        sinuosityBefore: sinBefore,
        sinuosityAfter: oxbow.sinuosityAfter
      };
      this.events.push(event);
      cuts.push(event);
    }
    return cuts;
  };

  /*
   * Avanza el tiempo de modelo `dtYears`. Devuelve { cutoffs, substeps }.
   * hooks.onMigrate recibe, por cada subpaso, la curva antes y después de
   * migrar (antes de cortes) para registrar el cinturón aluvial.
   */
  MeanderSim.prototype.step = function (dtYears, hooks) {
    if (!(dtYears > 0)) return { cutoffs: [], substeps: 0 };

    var p = this.params;
    var remaining = dtYears;
    var maxMove = 0.34 * this.ds;
    var guard = 0;
    var substeps = 0;
    var allCuts = [];
    var MAX_SUBSTEPS = 5000;

    while (remaining > 1e-9) {
      this._computeRates();
      // Subpaso adaptativo: el desplazamiento máximo nunca supera 0.34·Δs
      // (salvo que se agote la salvaguarda de iteraciones, algo imposible
      // dentro de los rangos de parámetros admitidos).
      var h = this.maxRate > 1e-12
        ? Math.min(remaining, maxMove / this.maxRate)
        : remaining;
      if (guard >= MAX_SUBSTEPS - 1) h = remaining;
      var tAfter = this.t + h;
      var n0 = this.n;
      var x0 = this.x;
      var y0 = this.y;

      var movedX = new Float64Array(n0);
      var movedY = new Float64Array(n0);
      var disp = new Float64Array(n0);
      var dsLoc = new Float64Array(n0);
      var padS = p.padStart;
      var padE = p.padEnd;

      for (var i = 0; i < n0; i++) {
        if (i < padS || i >= n0 - padE) {
          movedX[i] = x0[i];
          movedY[i] = y0[i];
          continue;
        }
        var tx = x0[i + 1] - x0[i - 1];
        var ty = y0[i + 1] - y0[i - 1];
        var tl = Math.hypot(tx, ty);
        if (tl < 1e-12) {
          movedX[i] = x0[i];
          movedY[i] = y0[i];
          continue;
        }
        tx /= tl;
        ty /= tl;
        var d = this.r1[i] * h;
        // Normal m = (t_y, -t_x)
        movedX[i] = x0[i] + d * ty;
        movedY[i] = y0[i] - d * tx;
        disp[i] = d;
        var prevDs = i > 0 ? Math.hypot(x0[i] - x0[i - 1], y0[i] - y0[i - 1]) : 0;
        var nextDs = i < n0 - 1 ? Math.hypot(x0[i + 1] - x0[i], y0[i + 1] - y0[i]) : 0;
        dsLoc[i] = 0.5 * (prevDs + nextDs);
      }

      // Área bruta erosionada en este subpaso (m²): |desplazamiento| · ds local.
      var area = 0;
      for (var a = 0; a < n0; a++) area += Math.abs(disp[a]) * dsLoc[a];
      this.erodedArea += area;

      this._computeBounds(movedX, movedY, p.width * 0.75, this.bounds);

      var res = resampleCatmull(movedX, movedY, this.ds);
      this.x = res.x;
      this.y = res.y;
      this.n = res.x.length;
      this.t = tAfter;
      this.steps++;
      substeps++;

      if (hooks && typeof hooks.onMigrate === 'function') {
        hooks.onMigrate({
          xOld: x0,
          yOld: y0,
          xNew: movedX,
          yNew: movedY,
          disp: disp,
          rates: this.r1,
          dsLoc: dsLoc,
          h: h,
          t: tAfter
        });
      }

      if (p.cutoffsEnabled) {
        var cuts = this._applyCutoffs(tAfter);
        if (cuts.length) {
          for (var c = 0; c < cuts.length; c++) allCuts.push(cuts[c]);
        }
      }

      remaining -= h;
      guard++;
    }

    this._computeRates();
    this._recordHistory();
    this._recordSnapshot();
    this.lastCutoffs = allCuts;
    return { cutoffs: allCuts, substeps: substeps };
  };

  MeanderSim.prototype.activeOxbows = function () {
    var count = 0;
    for (var i = 0; i < this.oxbows.length; i++) {
      if (this.t - this.oxbows[i].t < OXBOW_WATER_LIFE) count++;
    }
    return count;
  };

  MeanderSim.prototype.getStats = function () {
    var length = this.length();
    return {
      t: this.t,
      steps: this.steps,
      n: this.n,
      sinuosity: this.computeSinuosity(),
      length: length,
      cutoffs: this.cutoffCount,
      activeLakes: this.activeOxbows(),
      totalOxbows: this.oxbows.length,
      erodedAreaHa: this.erodedArea / 10000,
      maxRate: this.maxRate,
      meanRate: this.meanRate,
      maxCurv: this.maxCurv,
      cutoffDist: this._cutoffDist || 0
    };
  };

  MeanderSim.prototype._recordHistory = function () {
    var h = this.history;
    h.push({
      t: this.t,
      sinuosity: this.computeSinuosity(),
      length: this.length(),
      meanRate: this.meanRate,
      maxRate: this.maxRate,
      cutoffs: this.cutoffCount,
      activeLakes: this.activeOxbows(),
      erodedAreaHa: this.erodedArea / 10000
    });
    if (h.length > 1500) {
      var next = [];
      for (var i = 0; i < h.length; i += 2) next.push(h[i]);
      if (next[next.length - 1] !== h[h.length - 1]) next.push(h[h.length - 1]);
      this.history = next;
    }
  };

  /* ---------------------------------------------------------------------------
   * Exportaciones
   * ------------------------------------------------------------------------- */

  return {
    WORLD: WORLD,
    DEFAULTS: DEFAULTS,
    PARAM_LIMITS: PARAM_LIMITS,
    PRESETS: PRESETS,
    OXBOW_WATER_LIFE: OXBOW_WATER_LIFE,
    MAX_DIMLESS_CURVATURE: MAX_DIMLESS_CURVATURE,
    SNAPSHOT_LIMIT: SNAPSHOT_LIMIT,
    MeanderSim: MeanderSim,
    // Utilidades expuestas para pruebas y para el renderizador
    computeCurvature: computeCurvature,
    nodeNormals: nodeNormals,
    buildBanks: buildBanks,
    resampleCatmull: resampleCatmull,
    polylineLength: polylineLength,
    cumulativeLengths: cumulativeLengths,
    polygonArea: polygonArea,
    makeErodibilityField: makeErodibilityField,
    mulberry32: mulberry32,
    hashSeed: hashSeed,
    clamp: clamp,
    normalizeParams: normalizeParams
  };
});
