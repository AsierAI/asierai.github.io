/*
 * MEANDRA · renderizador cartográfico (Canvas 2D, sin dependencias)
 * -----------------------------------------------------------------------------
 * Dibuja tres capas sobre un lienzo de "registro aluvial" persistente:
 *   1. Fondo de llanura de inundación (textura y curvas de nivel procedurales).
 *   2. Cinturón aluvial: cada subpaso deja dos franjas (erosión / depósito) que
 *      construyen barras de meandro y cicatrices de desplazamiento.
 *   3. Cauce activo, lagos en herradura, orillas coloreadas por tasa de
 *      migración, partículas de flujo y mobiliario cartográfico.
 *
 * La cámara se reencuadra suavemente para contener todo el cinturón aluvial.
 */
(function (global) {
  'use strict';

  var C = global.MeanderCore;

  // Región rasterizada del mundo (metros). Es mayor que la vista inicial para
  // que la cámara pueda alejarse sin quedarse sin fondo ni historial.
  var RASTER = (function () {
    var r = {
      xMin: -8000,
      xMax: 20000,
      yMin: -10000,
      yMax: 18000,
      ppm: 0.085
    };
    r.width = r.xMax - r.xMin;
    r.height = r.yMax - r.yMin;
    r.px = Math.round(r.width * r.ppm);
    return Object.freeze(r);
  })();

  var BELT_BANDS = [
    { dep: '#e5cda1', ero: '#bfa079' },
    { dep: '#d9bd8f', ero: '#b3906a' },
    { dep: '#ead4ac', ero: '#c8a982' },
    { dep: '#dfc59b', ero: '#ba9974' },
    { dep: '#d6bb93', ero: '#ae8d6c' },
    { dep: '#e7cfa6', ero: '#c3a37c' }
  ];
  var BELT_BAND_YEARS = 24;

  var BASE_PALETTE = [
    [185, 193, 160],
    [203, 205, 177],
    [226, 221, 202],
    [203, 189, 156],
    [172, 185, 148],
    [215, 211, 190],
    [188, 196, 168]
  ];

  var EROSION_BINS = [
    { max: 0.18, color: [217, 199, 159], width: 1.7, halo: 5.5 },
    { max: 0.36, color: [229, 176, 108], width: 2.1, halo: 7.0 },
    { max: 0.55, color: [238, 146, 84], width: 2.6, halo: 8.5 },
    { max: 0.78, color: [242, 118, 66], width: 3.2, halo: 10.5 },
    { max: 1.01, color: [246, 86, 48], width: 3.8, halo: 12.5 }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  function mixRgb(a, b, t) {
    return [
      Math.round(lerp(a[0], b[0], t)),
      Math.round(lerp(a[1], b[1], t)),
      Math.round(lerp(a[2], b[2], t))
    ];
  }

  function rgba(c, a) {
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /* ---------------------------------------------------------------------------
   * Fondo procedural de llanura aluvial
   * ------------------------------------------------------------------------- */

  function buildBaseCanvas(seed) {
    var px = RASTER.px;
    var canvas = makeCanvas(px, px);
    var g = canvas.getContext('2d');
    var rng = C.mulberry32((seed >>> 0) ^ 0x51a7c0de);

    g.fillStyle = '#d5d1b8';
    g.fillRect(0, 0, px, px);

    // Manchas de vegetación / humedad a gran escala.
    var i, k;
    for (i = 0; i < 640; i++) {
      var x = rng() * px;
      var y = rng() * px;
      var r = (0.018 + Math.pow(rng(), 1.6) * 0.1) * px;
      var col = BASE_PALETTE[(rng() * BASE_PALETTE.length) | 0];
      var alpha = 0.035 + rng() * 0.09;
      var grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, rgba(col, alpha));
      grad.addColorStop(0.6, rgba(col, alpha * 0.55));
      grad.addColorStop(1, rgba(col, 0));
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }

    // Colinas suaves: familias de curvas de nivel cerradas.
    g.lineWidth = 1;
    for (var h = 0; h < 9; h++) {
      var hx = rng() * px;
      var hy = rng() * px;
      var rad = (0.035 + rng() * 0.085) * px;
      var squash = 0.45 + rng() * 0.45;
      var rot = rng() * Math.PI;
      for (var ring = 0; ring < 5; ring++) {
        var rr = rad * (0.35 + ring * 0.24);
        g.strokeStyle = 'rgba(88, 102, 72,' + (0.085 - ring * 0.008) + ')';
        g.beginPath();
        for (var a = 0; a <= 64; a++) {
          var th = (a / 64) * Math.PI * 2;
          var wob = 1 + 0.08 * Math.sin(th * 3 + ring * 1.7 + h) + 0.05 * Math.sin(th * 5 - ring);
          var lx = Math.cos(th) * rr * wob;
          var ly = Math.sin(th) * rr * squash * wob;
          var wx = hx + lx * Math.cos(rot) - ly * Math.sin(rot);
          var wy = hy + lx * Math.sin(rot) + ly * Math.cos(rot);
          if (a === 0) g.moveTo(wx, wy); else g.lineTo(wx, wy);
        }
        g.closePath();
        g.stroke();
      }
    }

    // Curvas de nivel abiertas que atraviesan la llanura (topografía suave).
    for (k = 0; k < 34; k++) {
      var baseY = ((k + 0.5) / 34) * px + (rng() - 0.5) * 22;
      var a1 = (0.01 + rng() * 0.03) * px;
      var a2 = (0.004 + rng() * 0.011) * px;
      var a3 = (0.002 + rng() * 0.004) * px;
      var l1 = (0.55 + rng() * 0.7) * px;
      var l2 = (0.18 + rng() * 0.25) * px;
      var l3 = (0.06 + rng() * 0.09) * px;
      var p1 = rng() * Math.PI * 2;
      var p2 = rng() * Math.PI * 2;
      var p3 = rng() * Math.PI * 2;
      g.strokeStyle = 'rgba(70, 86, 62,' + (0.07 + rng() * 0.055) + ')';
      g.lineWidth = 0.9 + rng() * 0.5;
      g.beginPath();
      for (var xx = -20; xx <= px + 20; xx += 20) {
        var yy = baseY +
          a1 * Math.sin((xx / l1) * Math.PI * 2 + p1) +
          a2 * Math.sin((xx / l2) * Math.PI * 2 + p2) +
          a3 * Math.sin((xx / l3) * Math.PI * 2 + p3);
        if (xx === -20) g.moveTo(xx, yy); else g.lineTo(xx, yy);
      }
      g.stroke();
    }

    // Grano de papel muy leve.
    for (i = 0; i < 2600; i++) {
      var nx = rng() * px;
      var ny = rng() * px;
      g.fillStyle = rng() > 0.5 ? 'rgba(45,55,40,0.035)' : 'rgba(255,250,230,0.05)';
      g.fillRect(nx, ny, 1 + rng() * 1.5, 1 + rng() * 1.5);
    }

    return canvas;
  }

  /* ---------------------------------------------------------------------------
   * Renderizador
   * ------------------------------------------------------------------------- */

  function MeanderRenderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cssW = 0;
    this.cssH = 0;
    this.dpr = 1;
    this.sim = null;

    this.baseCanvas = makeCanvas(RASTER.px, RASTER.px);
    this.beltCanvas = makeCanvas(RASTER.px, RASTER.px);
    this.beltCtx = this.beltCanvas.getContext('2d');
    this._configureBeltCtx();

    this.cam = { cx: 6000, cy: 3200, width: 12000, height: 6400 };
    this.camReady = false;

    this.layers = { belt: true, flow: true, heat: false, grid: true };
    this.particles = [];
    this.flashes = [];
    this._flowClock = 0;
    this._lastNow = 0;
    this._particleRng = C.mulberry32(0x51f15e);

    this._baseBuilt = false;
    this._baseSeed = null;
  }

  MeanderRenderer.prototype._configureBeltCtx = function () {
    var g = this.beltCtx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.beltCanvas.width, this.beltCanvas.height);
    g.setTransform(RASTER.ppm, 0, 0, RASTER.ppm, -RASTER.xMin * RASTER.ppm, -RASTER.yMin * RASTER.ppm);
    g.lineJoin = 'round';
    g.lineCap = 'round';
  };

  MeanderRenderer.prototype.attach = function (sim) {
    this.sim = sim;
    this.flashes = [];
    this.camReady = false;
    this._lastNow = 0;
    this._flowClock = 0;
    this._configureBeltCtx();
    if (!this._baseBuilt || this._baseSeed !== sim.params.seed) {
      this.baseCanvas = buildBaseCanvas(sim.params.seed);
      this._baseBuilt = true;
      this._baseSeed = sim.params.seed;
    }
    this._initParticles();
    this.updateCamera(0, true);
  };

  MeanderRenderer.prototype.setLayers = function (layers) {
    for (var k in layers) {
      if (Object.prototype.hasOwnProperty.call(layers, k)) this.layers[k] = !!layers[k];
    }
  };

  MeanderRenderer.prototype.resize = function () {
    var rect = this.canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    if (w === this.cssW && h === this.cssH && dpr === this.dpr) return;
    this.cssW = w;
    this.cssH = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  };

  MeanderRenderer.prototype.aspect = function () {
    if (this.cssW > 0 && this.cssH > 0) return this.cssW / this.cssH;
    return 15 / 8;
  };

  MeanderRenderer.prototype._targetCamera = function () {
    var sim = this.sim;
    var asp = this.aspect();
    var b = sim ? sim.bounds : { minX: 800, maxX: 11200, minY: 2750, maxY: 3650 };
    var bw = Math.max(1, b.maxX - b.minX);
    var bh = Math.max(1, b.maxY - b.minY);
    var padX = Math.max(420, bw * 0.035);
    var padY = Math.max(760, bh * 0.06);
    var width = bw + 2 * padX;
    var height = bh + 2 * padY;
    if (width / height < asp) width = height * asp;
    else height = width / asp;

    // La cámara nunca sale de la región rasterizada.
    if (width > RASTER.width) { width = RASTER.width; height = width / asp; }
    if (height > RASTER.height) { height = RASTER.height; width = height * asp; }
    if (width > RASTER.width) { width = RASTER.width; height = width / asp; }

    var cx = (b.minX + b.maxX) * 0.5;
    var cy = (b.minY + b.maxY) * 0.5;
    cx = clamp(cx, RASTER.xMin + width / 2, RASTER.xMax - width / 2);
    cy = clamp(cy, RASTER.yMin + height / 2, RASTER.yMax - height / 2);
    return { cx: cx, cy: cy, width: width, height: height };
  };

  MeanderRenderer.prototype.updateCamera = function (dt, snap) {
    var target = this._targetCamera();
    if (snap || !this.camReady) {
      this.cam.cx = target.cx;
      this.cam.cy = target.cy;
      this.cam.width = target.width;
      this.cam.height = target.height;
      this.camReady = true;
      return;
    }
    var k = 1 - Math.exp(-Math.max(0, dt) * 1.6);
    this.cam.cx += (target.cx - this.cam.cx) * k;
    this.cam.cy += (target.cy - this.cam.cy) * k;
    this.cam.width += (target.width - this.cam.width) * k;
    this.cam.height += (target.height - this.cam.height) * k;
  };

  MeanderRenderer.prototype._scaleCss = function () {
    return this.cssW / this.cam.width;
  };

  MeanderRenderer.prototype.worldToCss = function (wx, wy) {
    var sc = this._scaleCss();
    return {
      x: (wx - this.cam.cx) * sc + this.cssW * 0.5,
      y: (wy - this.cam.cy) * sc + this.cssH * 0.5
    };
  };

  MeanderRenderer.prototype._pxToWorld = function (px) {
    return px / Math.max(1e-9, this._scaleCss());
  };

  MeanderRenderer.prototype.addCutoffFlash = function (event) {
    this.flashes.push({
      x: event.x,
      y: event.y,
      t0: global.performance ? performance.now() : Date.now(),
      loopLength: event.loopLength,
      id: event.id
    });
    if (this.flashes.length > 6) this.flashes.shift();
  };

  /* ---------------------------------------------------------------------------
   * Partículas de flujo
   * ------------------------------------------------------------------------- */

  MeanderRenderer.prototype._initParticles = function () {
    this.particles.length = 0;
    var rng = C.mulberry32(0x51f15e);
    var count = 86;
    for (var i = 0; i < count; i++) {
      this.particles.push({
        u: rng(),
        lat: (rng() * 2 - 1) * 0.62,
        latPhase: rng() * Math.PI * 2,
        latFreq: 0.35 + rng() * 0.5,
        speed: 0.8 + rng() * 0.45,
        length: 10 + rng() * 16,
        alpha: 0.22 + rng() * 0.36,
        width: 1.0 + rng() * 0.7,
        prevX: null,
        prevY: null
      });
    }
    this._flowClock = 0;
  };

  function sampleArc(x, y, cum, s) {
    var n = x.length;
    var total = cum[n - 1];
    if (s <= 0) return { x: x[0], y: y[0], i: 0 };
    if (s >= total) return { x: x[n - 1], y: y[n - 1], i: n - 1 };
    var lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid; else hi = mid;
    }
    var seg = cum[hi] - cum[lo];
    var t = seg > 1e-9 ? (s - cum[lo]) / seg : 0;
    return { x: lerp(x[lo], x[hi], t), y: lerp(y[lo], y[hi], t), i: lo };
  }

  MeanderRenderer.prototype._updateAndDrawParticles = function (ctx, dt) {
    if (!this.layers.flow || !this.sim) return;
    var sim = this.sim;
    var x = sim.x, y = sim.y, n = sim.n;
    var W = sim.params.width;
    var cum = C.cumulativeLengths(x, y);
    var total = cum[n - 1];
    if (!(total > 0)) return;

    var dtFlow = clamp(dt, 0, 0.05);
    this._flowClock += dtFlow;
    var normals = C.nodeNormals(x, y);
    var pxW = this._pxToWorld(1);
    var time = this._flowClock;
    var baseSpeed = total * 0.024;
    var kl = Math.max(1, sim.params.kl);

    ctx.lineCap = 'round';
    for (var p = 0; p < this.particles.length; p++) {
      var q = this.particles[p];
      var s = q.u * total;
      var loc = sampleArc(x, y, cum, s);
      var i = loc.i;
      var rate = sim.r1[i] !== undefined ? sim.r1[i] / kl : 0;
      var speedFactor = 0.72 + 0.55 * clamp(rate / 1.4, -0.25, 1.2);
      // Deriva transversal suave (efecto visual, no altera el modelo).
      var curv = sim.curvDimless[i] || 0;
      q.lat += curv * dtFlow * 0.1 * speedFactor;
      q.lat = clamp(q.lat, -0.72, 0.72);
      var lat = clamp(q.lat + 0.1 * Math.sin(time * q.latFreq + q.latPhase), -0.78, 0.78);
      var nx = normals.x[i];
      var ny = normals.y[i];
      var cxw = loc.x + nx * lat * W * 0.5;
      var cyw = loc.y + ny * lat * W * 0.5;

      var adv = dtFlow * baseSpeed * q.speed * speedFactor;
      // Estela orientada hacia atrás a lo largo del cauce.
      var back = q.length * (0.65 + 0.5 * speedFactor);
      var backLoc = sampleArc(x, y, cum, Math.max(0, s - back));
      var tx = (loc.x - backLoc.x);
      var ty = (loc.y - backLoc.y);
      var tl = Math.hypot(tx, ty) || 1;
      var tailX = cxw - (tx / tl) * back * 0.8;
      var tailY = cyw - (ty / tl) * back * 0.8;

      ctx.strokeStyle = 'rgba(206, 242, 235,' + q.alpha.toFixed(3) + ')';
      ctx.lineWidth = q.width * pxW * 0.95;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(cxw, cyw);
      ctx.stroke();

      q.u += adv / total;
      if (q.u >= 1) q.u -= 1;
    }
  };

  /* Retícula cartográfica cada 2 km, dibujada en coordenadas CSS. */
  MeanderRenderer.prototype._drawGrid = function (ctxCss) {
    if (!this.layers.grid) return;
    var cam = this.cam;
    var sc = this._scaleCss();
    var step = 2000;
    var left = cam.cx - cam.width * 0.5;
    var right = cam.cx + cam.width * 0.5;
    var top = cam.cy - cam.height * 0.5;
    var bottom = cam.cy + cam.height * 0.5;

    ctxCss.save();
    ctxCss.lineWidth = 1;
    ctxCss.strokeStyle = 'rgba(35, 54, 46, 0.085)';
    ctxCss.fillStyle = 'rgba(35, 54, 46, 0.42)';
    ctxCss.font = '600 9px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctxCss.textBaseline = 'top';

    for (var gx = Math.ceil(left / step) * step; gx <= right; gx += step) {
      var X = (gx - left) * sc;
      ctxCss.beginPath();
      ctxCss.moveTo(X, 0);
      ctxCss.lineTo(X, this.cssH);
      ctxCss.stroke();
    }
    for (var gy = Math.ceil(top / step) * step; gy <= bottom; gy += step) {
      var Y = (gy - top) * sc;
      ctxCss.beginPath();
      ctxCss.moveTo(0, Y);
      ctxCss.lineTo(this.cssW, Y);
      ctxCss.stroke();
      if (Y > 36 && Y < this.cssH - 36) {
        ctxCss.fillText((gy / 1000).toFixed(0) + ' km', 10, Y + 4);
      }
    }
    ctxCss.restore();
  };

  /* ---------------------------------------------------------------------------
   * Registro del cinturón aluvial
   * ------------------------------------------------------------------------- */

  MeanderRenderer.prototype.onMigrate = function (payload) {
    var g = this.beltCtx;
    var n = payload.xOld.length;
    if (n < 2) return;
    var sim = this.sim;
    var half = sim.params.width * 0.5;
    var band = BELT_BANDS[Math.floor(payload.t / BELT_BAND_YEARS) % BELT_BANDS.length];

    var nOld = C.nodeNormals(payload.xOld, payload.yOld);
    var nNew = C.nodeNormals(payload.xNew, payload.yNew);
    var xo = payload.xOld, yo = payload.yOld, xn = payload.xNew, yn = payload.yNew;
    var disp = payload.disp;

    var paths = {
      dep: new Path2D(),
      ero: new Path2D()
    };

    function addQuad(path, side, i) {
      // Lado +1 = orilla A (normal m); lado -1 = orilla B.
      var oxi = xo[i] + nOld.x[i] * half * side;
      var oyi = yo[i] + nOld.y[i] * half * side;
      var nxi = xn[i] + nNew.x[i] * half * side;
      var nyi = yn[i] + nNew.y[i] * half * side;
      var oxj = xo[i + 1] + nOld.x[i + 1] * half * side;
      var oyj = yo[i + 1] + nOld.y[i + 1] * half * side;
      var nxj = xn[i + 1] + nNew.x[i + 1] * half * side;
      var nyj = yn[i + 1] + nNew.y[i + 1] * half * side;
      path.moveTo(oxi, oyi);
      path.lineTo(nxi, nyi);
      path.lineTo(nxj, nyj);
      path.lineTo(oxj, oyj);
      path.closePath();
    }

    for (var i = 0; i < n - 1; i++) {
      var d = 0.5 * (disp[i] + disp[i + 1]);
      if (Math.abs(d) < 1e-7) continue;
      // Si el centro se desplaza hacia +m (d > 0):
      //   lado +1 → franja nueva de cauce (erosión de orilla)
      //   lado -1 → franja que deja de ser cauce (depósito / barra de meandro)
      var sign = d > 0 ? 1 : -1;
      addQuad(paths.ero, sign, i);
      addQuad(paths.dep, -sign, i);
    }

    g.globalAlpha = 0.86;
    g.fillStyle = band.dep;
    g.fill(paths.dep);
    g.fillStyle = band.ero;
    g.fill(paths.ero);
    g.globalAlpha = 1;
  };

  /* ---------------------------------------------------------------------------
   * Capas dinámicas
   * ------------------------------------------------------------------------- */

  MeanderRenderer.prototype._drawOxbows = function (ctx) {
    var sim = this.sim;
    if (!sim.oxbows.length) return;
    var W = sim.params.width;
    var life = C.OXBOW_WATER_LIFE;
    var waterYoung = [20, 104, 117];
    var waterOld = [66, 143, 142];
    var marsh = [151, 176, 148];
    var outline = [22, 56, 58];

    for (var k = 0; k < sim.oxbows.length; k++) {
      var ox = sim.oxbows[k];
      if (ox.x.length < 2) continue;
      var age = sim.t - ox.t;
      var banks = C.buildBanks(ox.x, ox.y, W);
      var n = ox.x.length;

      ctx.beginPath();
      ctx.moveTo(banks.ax[0], banks.ay[0]);
      for (var i = 1; i < n; i++) ctx.lineTo(banks.ax[i], banks.ay[i]);
      for (var j = n - 1; j >= 0; j--) ctx.lineTo(banks.bx[j], banks.by[j]);
      ctx.closePath();

      var fresh = 1 - smoothstep((age - 30) / Math.max(1, life - 30));
      var col;
      if (fresh > 0.5) {
        col = mixRgb(waterOld, waterYoung, (fresh - 0.5) * 2);
      } else {
        col = mixRgb(marsh, waterOld, fresh * 2);
      }
      ctx.fillStyle = rgba(col, 0.97);
      ctx.fill();
      ctx.lineWidth = this._pxToWorld(1.1);
      ctx.strokeStyle = rgba(mixRgb(outline, [88, 110, 88], 1 - fresh), 0.5);
      ctx.stroke();

      // Brillo interior del agua joven.
      if (fresh > 0.25) {
        ctx.lineWidth = this._pxToWorld(2.2);
        ctx.strokeStyle = 'rgba(190, 235, 225,' + (0.18 * fresh).toFixed(3) + ')';
        ctx.stroke();
      }
    }
  };

  MeanderRenderer.prototype._drawCurrentChannel = function (ctx) {
    var sim = this.sim;
    var x = sim.x, y = sim.y, n = sim.n;
    var W = sim.params.width;
    var half = W * 0.5;
    var banks = C.buildBanks(x, y, W);
    var i;

    // 1. Cuerpo de agua.
    ctx.beginPath();
    ctx.moveTo(banks.ax[0], banks.ay[0]);
    for (i = 1; i < n; i++) ctx.lineTo(banks.ax[i], banks.ay[i]);
    for (i = n - 1; i >= 0; i--) ctx.lineTo(banks.bx[i], banks.by[i]);
    ctx.closePath();
    var grad = ctx.createLinearGradient(this.cam.cx - this.cam.width * 0.5, 0, this.cam.cx + this.cam.width * 0.5, 0);
    grad.addColorStop(0, '#0c505f');
    grad.addColorStop(0.48, '#167782');
    grad.addColorStop(1, '#0b4b5a');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = this._pxToWorld(1.2);
    ctx.strokeStyle = 'rgba(8, 44, 54, 0.6)';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 2. Veladura central (da volumen al cauce).
    ctx.beginPath();
    ctx.moveTo(x[0], y[0]);
    for (i = 1; i < n; i++) ctx.lineTo(x[i], y[i]);
    ctx.lineWidth = W * 0.26;
    ctx.strokeStyle = 'rgba(156, 228, 220, 0.085)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.lineWidth = W * 0.07;
    ctx.strokeStyle = 'rgba(190, 240, 232, 0.08)';
    ctx.stroke();
  };

  MeanderRenderer.prototype._drawFlow = function (ctx, dt) {
    this._updateAndDrawParticles(ctx, dt);
  };

  MeanderRenderer.prototype._drawBanks = function (ctx) {
    var sim = this.sim;
    var x = sim.x, y = sim.y, n = sim.n;
    if (n < 2) return;
    var W = sim.params.width;
    var half = W * 0.5;
    var nrm = C.nodeNormals(x, y);
    var r1 = sim.r1;
    var kl = Math.max(1e-6, sim.params.kl);
    var pxW = this._pxToWorld(1);
    var heat = this.layers.heat;

    var side, i, b, q;
    // Depósitos (barras de meandro) en arena clara.
    for (side = 1; side >= -1; side -= 2) {
      ctx.beginPath();
      var anyDep = false;
      for (i = 0; i < n - 1; i++) {
        var rate = 0.5 * ((r1[i] || 0) + (r1[i + 1] || 0));
        var eroding = side === 1 ? rate > 0 : rate < 0;
        if (!eroding) {
          for (var k = 0; k <= 1; k++) {
            var idx = i + k;
            var dep = x[idx] + nrm.x[idx] * half * side;
            var depY = y[idx] + nrm.y[idx] * half * side;
            if (k === 0) ctx.moveTo(dep, depY); else ctx.lineTo(dep, depY);
          }
          anyDep = true;
        }
      }
      if (anyDep) {
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(pxW * 2.0, W * 0.045);
        ctx.strokeStyle = 'rgba(242, 223, 178, 0.9)';
        ctx.stroke();
      }
    }

    // Erosión (orilla exterior) coloreada por intensidad y por tramos.
    for (b = 0; b < EROSION_BINS.length; b++) {
      var bin = EROSION_BINS[b];
      var lo = b === 0 ? 0.02 : EROSION_BINS[b - 1].max;
      for (side = 1; side >= -1; side -= 2) {
        ctx.beginPath();
        var any = false;
        for (i = 0; i < n - 1; i++) {
          var r = 0.5 * ((r1[i] || 0) + (r1[i + 1] || 0));
          var e = side === 1 ? Math.max(0, r) : Math.max(0, -r);
          q = clamp(e / (1.5 * kl), 0, 1);
          if (q >= lo && q < bin.max) {
            for (var s = 0; s <= 1; s++) {
              var j = i + s;
              var bx = x[j] + nrm.x[j] * half * side;
              var by = y[j] + nrm.y[j] * half * side;
              if (s === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
            }
            any = true;
          }
        }
        if (!any) continue;

        if (heat) {
          ctx.lineCap = 'round';
          ctx.lineWidth = bin.halo * pxW * 1.15;
          ctx.strokeStyle = rgba(bin.color, 0.13);
          ctx.stroke();
          ctx.lineWidth = bin.halo * pxW * 0.62;
          ctx.strokeStyle = rgba(bin.color, 0.16);
          ctx.stroke();
        }
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(pxW * bin.width, W * 0.028);
        ctx.strokeStyle = rgba(bin.color, 0.95);
        ctx.stroke();
      }
    }
  };

  MeanderRenderer.prototype._drawFlashes = function (ctxCss, now) {
    if (!this.flashes.length) return;
    var sc = this._scaleCss();
    var kept = [];
    for (var i = 0; i < this.flashes.length; i++) {
      var f = this.flashes[i];
      var p = (now - f.t0) / 2600;
      if (p >= 1) continue;
      kept.push(f);
      var c = this.worldToCss(f.x, f.y);
      var ease = 1 - Math.pow(1 - clamp(p, 0, 1), 3);
      ctxCss.save();
      for (var ring = 0; ring < 2; ring++) {
        var rp = clamp(p * 1.25 - ring * 0.16, 0, 1);
        if (rp <= 0) continue;
        var radius = (12 + 54 * (1 - Math.pow(1 - rp, 3))) * (1 - ring * 0.25);
        var alpha = (1 - rp) * (ring === 0 ? 0.85 : 0.45);
        ctxCss.beginPath();
        ctxCss.arc(c.x, c.y, radius, 0, Math.PI * 2);
        ctxCss.strokeStyle = 'rgba(240, 104, 62,' + alpha.toFixed(3) + ')';
        ctxCss.lineWidth = ring === 0 ? 2.2 : 1.3;
        ctxCss.stroke();
      }
      // Punto central.
      ctxCss.beginPath();
      ctxCss.arc(c.x, c.y, 3.2 * (1 - ease * 0.5), 0, Math.PI * 2);
      ctxCss.fillStyle = 'rgba(244, 116, 72,' + (0.9 * (1 - p)).toFixed(3) + ')';
      ctxCss.fill();
      ctxCss.restore();
    }
    this.flashes = kept;
  };

  MeanderRenderer.prototype._drawFurniture = function (ctxCss) {
    var w = this.cssW, h = this.cssH;
    // En mapas estrechos la leyenda ocupa el pie; se prescinde de la barra.
    if (w < 620) return;
    var sc = this._scaleCss();
    // Barra de escala.
    var candidates = [100, 200, 500, 1000, 2000, 5000, 10000, 20000];
    var chosen = candidates[0];
    for (var i = 0; i < candidates.length; i++) {
      if (candidates[i] * sc <= 150) chosen = candidates[i];
    }
    var barPx = chosen * sc;
    var x1 = w - 30 - barPx;
    var x0 = w - 30;
    var y = h - 26;
    ctxCss.save();
    ctxCss.strokeStyle = 'rgba(24, 42, 36, 0.78)';
    ctxCss.fillStyle = 'rgba(24, 42, 36, 0.86)';
    ctxCss.lineWidth = 1.5;
    ctxCss.beginPath();
    ctxCss.moveTo(x1, y - 5);
    ctxCss.lineTo(x1, y);
    ctxCss.lineTo(x0, y);
    ctxCss.lineTo(x0, y - 5);
    ctxCss.stroke();
    ctxCss.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctxCss.textAlign = 'center';
    ctxCss.textBaseline = 'bottom';
    var label = chosen >= 1000 ? (chosen / 1000) + ' km' : chosen + ' m';
    ctxCss.fillText(label, (x0 + x1) * 0.5, y - 7);
    ctxCss.restore();
  };

  MeanderRenderer.prototype.render = function (now, dtSeconds) {
    this.resize();
    if (!this.sim) return;
    var ctx = this.ctx;
    var w = this.cssW, h = this.cssH, dpr = this.dpr;
    var sim = this.sim;

    this.updateCamera(dtSeconds, false);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.fillStyle = '#d5d1b8';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    var sc = this._scaleCss();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Fondo y retícula cartográfica.
    ctx.drawImage(this.baseCanvas, 0, 0, RASTER.px, RASTER.px, 0, 0, w, h);
    this._drawGrid(ctx);

    // El cinturón aluvial se dibuja en coordenadas de mundo.
    var toWorldTransform = function (c) {
      c.setTransform(dpr * sc, 0, 0, dpr * sc,
        dpr * (w * 0.5 - this.cam.cx * sc),
        dpr * (h * 0.5 - this.cam.cy * sc));
    }.bind(this);

    if (this.layers.belt) {
      toWorldTransform(ctx);
      ctx.drawImage(this.beltCanvas, RASTER.xMin, RASTER.yMin, RASTER.width, RASTER.height);
    }

    toWorldTransform(ctx);

    // Lagos en herradura (debajo del cauce activo).
    this._drawOxbows(ctx);

    // Cauce actual.
    this._drawCurrentChannel(ctx);

    // Partículas y orillas.
    this._drawFlow(ctx, dtSeconds);
    this._drawBanks(ctx);

    // Fogonazos de corte y mueble cartográfico en coordenadas CSS.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._drawFlashes(ctx, now);
    this._drawFurniture(ctx);
  };

  global.MeanderRenderer = MeanderRenderer;
  global.MeanderRaster = RASTER;
})(typeof window !== 'undefined' ? window : this);
