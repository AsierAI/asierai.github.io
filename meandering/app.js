/*
 * MEANDRA · interfaz, estado y bucle de animación
 */
(function () {
  'use strict';

  var C = window.MeanderCore;
  var $ = function (id) { return document.getElementById(id); };

  var SPEEDS = {
    1: { steps: 2, label: '×1' },
    2: { steps: 4, label: '×2' },
    3: { steps: 7, label: '×3' },
    4: { steps: 11, label: '×4' },
    5: { steps: 16, label: '×5' },
    6: { steps: 24, label: '×6' }
  };

  var PRESET_HINTS = {
    meandro: 'Siete ondas suaves en el valle, con amplitudes desiguales: una forma reconocible para ver crecer y cortarse los bucles.',
    kinoshita: 'Bucles asimétricos generados al integrar un rumbo θ(s) = θ₀·sen(ks), la familia clásica de los estudios de meandros.',
    recta: 'Un cauce casi recto (perturbación de pocos metros) que se vuelve meandriforme por inestabilidad de curvatura.'
  };

  // Definición de cada control deslizante: clave de estado, formato y pintado.
  var FIELD_DEFS = [
    { key: 'waves', fmt: function (v) { return String(Math.round(v)); } },
    { key: 'amplitude', fmt: function (v) { return Math.round(v) + ' m'; } },
    { key: 'kl', fmt: function (v) { return Math.round(v) + ' m/año'; } },
    { key: 'cutoffRatio', fmt: function (v) { return Number(v).toFixed(2) + ' ×'; } },
    { key: 'width', fmt: function (v) { return Math.round(v) + ' m'; } },
    { key: 'cf', fmt: function (v) { return Number(v).toFixed(3); } },
    { key: 'gamma', fmt: function (v) { return Number(v).toFixed(2); } },
    { key: 'depth', fmt: function (v) { return Number(v).toFixed(1) + ' m'; } },
    { key: 'heterogeneity', fmt: function (v) { return Number(v).toFixed(2); } },
    { key: 'nonlinearity', fmt: function (v) { return Number(v).toFixed(2); } }
  ];

  var state = {
    params: Object.assign({}, C.DEFAULTS),
    speed: 5,
    layers: { belt: true, flow: true, heat: false, grid: true },
    running: true,
    mode: '2d',
    sculptWidth: 300,
    sculptTouched: false,
    timeExag: 1.0,
    autoRotate3d: true
  };

  var renderer = null;
  var sculpture3d = null;
  var sim = null;
  var initialSin = 1;
  var resetTimer = null;
  var toastTimer = null;
  var acc = 0;
  var lastFrame = 0;
  var lastReadout = 0;
  var forceReadout = true;
  var chartsDirty = true;

  /* ---------------------------------------------------------------------------
   * Utilidades
   * ------------------------------------------------------------------------- */

  function getSpeed() {
    return SPEEDS[state.speed] || SPEEDS[4];
  }

  function formatInt(n) {
    return Math.round(n).toLocaleString('es-ES');
  }

  function clampNum(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  /* ---------------------------------------------------------------------------
   * Modo 3D: escultura de tiempo
   * ------------------------------------------------------------------------- */

  function applySculptWidthUI() {
    var input = $('sculptWidth');
    var out = $('sculptWidthOut');
    if (!input || !out) return;
    var v = Math.max(0, Math.min(800, Number(state.sculptWidth) || 0));
    state.sculptWidth = v;
    input.value = v;
    input.style.setProperty('--fill', ((v / 800) * 100).toFixed(2) + '%');
    out.textContent = v < 1 ? '0 m · 1 superficie' : v + ' m';
    updateSculptPills();
  }

  function updateSculptPills() {
    if (!sculpture3d) return;
    var info = sculpture3d.getInfo();
    var s = $('sculptSurfaces');
    var l = $('sculptLayers');
    if (s) s.textContent = info.surfaces === 1 ? '1 superficie' : info.surfaces + ' superficies';
    if (l) l.textContent = info.layers + (info.layers === 1 ? ' estrato' : ' estratos');
  }

  function ensureSculpture() {
    if (sculpture3d) return true;
    if (typeof window.MeanderSculpture3D !== 'function') {
      $('footStatus').textContent = 'WebGL / Three.js no disponible';
      return false;
    }
    try {
      sculpture3d = new window.MeanderSculpture3D($('sculptureCanvas'));
      sculpture3d.setWidth(state.sculptWidth);
      sculpture3d.setTimeExaggeration(state.timeExag);
      sculpture3d.setAutoRotate(state.autoRotate3d);
      sculpture3d.attach(sim);
      return true;
    } catch (err) {
      sculpture3d = null;
      if (window.console && console.error) console.error('No se pudo iniciar el modo 3D:', err);
      $('footStatus').textContent = 'No se pudo iniciar WebGL';
      return false;
    }
  }

  function setMode(mode) {
    if (mode !== '2d' && mode !== '3d') return;
    if (mode === state.mode) return;
    if (mode === '3d' && !ensureSculpture()) return;
    state.mode = mode;
    var is3d = mode === '3d';
    document.body.classList.toggle('mode-3d', is3d);
    $('mode2dBtn').classList.toggle('is-active', !is3d);
    $('mode2dBtn').setAttribute('aria-selected', is3d ? 'false' : 'true');
    $('mode3dBtn').classList.toggle('is-active', is3d);
    $('mode3dBtn').setAttribute('aria-selected', is3d ? 'true' : 'false');
    $('sculptureControls').hidden = !is3d;

    if (is3d && sculpture3d) {
      if (sculpture3d.sim !== sim) sculpture3d.attach(sim);
      sculpture3d.setWidth(state.sculptWidth);
      sculpture3d.setTimeExaggeration(state.timeExag);
      sculpture3d.setAutoRotate(state.autoRotate3d);
      sculpture3d.resize(true);
      if (!state.running && sim && sim.t < 1) setRunning(true);
    } else if (!is3d) {
      renderer.resize();
    }
    forceReadout = true;
    chartsDirty = true;
    lastFrame = performance.now();
    acc = 0;
  }

  function bindSculptureControls() {
    var widthInput = $('sculptWidth');
    var widthOut = $('sculptWidthOut');
    applySculptWidthUI();
    widthInput.addEventListener('input', function () {
      state.sculptWidth = Math.max(0, Math.min(800, Number(widthInput.value)));
      state.sculptTouched = true;
      widthOut.textContent = state.sculptWidth < 1 ? '0 m · 1 superficie' : state.sculptWidth + ' m';
      widthInput.style.setProperty('--fill', ((state.sculptWidth / 800) * 100).toFixed(2) + '%');
      if (sculpture3d) {
        sculpture3d.setWidth(state.sculptWidth);
        updateSculptPills();
      }
    });

    var exagInput = $('timeExag');
    var exagOut = $('timeExagOut');
    function paintExag() {
      var v = Number(exagInput.value);
      exagInput.style.setProperty('--fill', (((v - 0.5) / 2.0) * 100).toFixed(2) + '%');
      exagOut.textContent = v.toFixed(1) + ' ×';
    }
    exagInput.value = state.timeExag;
    paintExag();
    exagInput.addEventListener('input', function () {
      state.timeExag = Number(exagInput.value);
      paintExag();
      if (sculpture3d) sculpture3d.setTimeExaggeration(state.timeExag);
    });

    var auto = $('autoRotate3d');
    auto.checked = state.autoRotate3d;
    auto.addEventListener('change', function () {
      state.autoRotate3d = auto.checked;
      if (sculpture3d) sculpture3d.setAutoRotate(state.autoRotate3d);
    });

    $('recenter3d').addEventListener('click', function () {
      if (sculpture3d) sculpture3d.recenter();
      lastFrame = performance.now();
    });

    $('mode2dBtn').addEventListener('click', function () { setMode('2d'); });
    $('mode3dBtn').addEventListener('click', function () { setMode('3d'); });
  }

  function syncPresetUI(preset) {
    state.params.preset = preset;
    var buttons = document.querySelectorAll('#presetGroup button');
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].getAttribute('data-preset') === preset;
      buttons[i].classList.toggle('is-active', active);
      buttons[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    $('presetHint').textContent = PRESET_HINTS[preset] || PRESET_HINTS.meandro;
  }

  /* ---------------------------------------------------------------------------
   * Construcción / reinicio de la simulación
   * ------------------------------------------------------------------------- */

  function buildParams() {
    var p = {};
    for (var k in C.DEFAULTS) {
      if (Object.prototype.hasOwnProperty.call(C.DEFAULTS, k)) p[k] = state.params[k];
    }
    return p;
  }

  function resetSimulation() {
    if (resetTimer) {
      clearTimeout(resetTimer);
      resetTimer = null;
    }
    sim = new C.MeanderSim(buildParams());
    initialSin = sim.computeSinuosity();
    renderer.attach(sim);

    // La escultura 3D usa su propia anchura visual. Si el usuario aún no la
    // ha tocado, sigue al ancho físico del cauce (×2.5 para que el corredor
    // entre paredes sea legible); si la bajó a 0, se respeta.
    if (!state.sculptTouched) {
      state.sculptWidth = Math.min(800, Math.round((sim.params.width * 2.5) / 10) * 10);
      applySculptWidthUI();
    }
    if (sculpture3d) {
      sculpture3d.setWidth(state.sculptWidth);
      sculpture3d.setTimeExaggeration(state.timeExag);
      sculpture3d.attach(sim);
    }

    acc = 0;
    forceReadout = true;
    hideToast();
  }

  function scheduleReset() {
    if (resetTimer) clearTimeout(resetTimer);
    resetTimer = setTimeout(function () {
      resetTimer = null;
      resetSimulation();
    }, 70);
  }

  /* ---------------------------------------------------------------------------
   * Lectura de controles
   * ------------------------------------------------------------------------- */

  function bindFields() {
    FIELD_DEFS.forEach(function (def) {
      var input = $(def.key);
      var out = $(def.key + 'Out');
      if (!input) return;
      input.value = state.params[def.key];
      paintRange(def.key, input, out, def, Number(input.value));

      input.addEventListener('input', function () {
        var v = Number(input.value);
        state.params[def.key] = v;
        paintRange(def.key, input, out, def, v);
        scheduleReset();
      });
      input.addEventListener('change', function () {
        var v = Number(input.value);
        if (def.key === 'waves') v = Math.round(v);
        state.params[def.key] = v;
        input.value = v;
        paintRange(def.key, input, out, def, v);
        resetSimulation();
      });
    });

    var seedInput = $('seed');
    seedInput.value = state.params.seed;
    function applySeed(silent) {
      var raw = Number(seedInput.value);
      if (!isFinite(raw)) raw = C.DEFAULTS.seed;
      var v = Math.max(0, Math.min(99999, Math.round(raw)));
      seedInput.value = v;
      if (state.params.seed === v && silent) return;
      state.params.seed = v;
      resetSimulation();
    }
    seedInput.addEventListener('change', function () { applySeed(false); });
    seedInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        seedInput.blur();
      }
    });

    $('diceBtn').addEventListener('click', function () {
      var v;
      if (window.crypto && window.crypto.getRandomValues) {
        var arr = new Uint32Array(1);
        window.crypto.getRandomValues(arr);
        v = (arr[0] % 99999) + 1;
      } else {
        v = Math.floor(Math.random() * 99999) + 1;
      }
      seedInput.value = v;
      state.params.seed = v;
      resetSimulation();
    });

    // Planformaciones iniciales.
    var presetButtons = document.querySelectorAll('#presetGroup button');
    for (var i = 0; i < presetButtons.length; i++) {
      presetButtons[i].addEventListener('click', function () {
        var preset = this.getAttribute('data-preset');
        var cfg = C.PRESETS[preset];
        if (!cfg) return;
        state.params.waves = cfg.waves;
        state.params.amplitude = cfg.amplitude;
        applyFieldValue('waves', cfg.waves);
        applyFieldValue('amplitude', cfg.amplitude);
        syncPresetUI(preset);
        resetSimulation();
      });
    }

    // Cortes de cuello.
    var cutoffSwitch = $('cutoffsEnabled');
    cutoffSwitch.checked = !!state.params.cutoffsEnabled;
    cutoffSwitch.addEventListener('change', function () {
      state.params.cutoffsEnabled = cutoffSwitch.checked;
      resetSimulation();
    });

    // Velocidad (no reinicia).
    var speedInput = $('speed');
    speedInput.value = state.speed;
    paintSpeed();
    speedInput.addEventListener('input', function () {
      state.speed = Number(speedInput.value);
      paintSpeed();
    });

    // Capas.
    var layerMap = {
      layerBelt: 'belt',
      layerFlow: 'flow',
      layerHeat: 'heat',
      layerGrid: 'grid'
    };
    Object.keys(layerMap).forEach(function (id) {
      var el = $(id);
      var key = layerMap[id];
      el.checked = !!state.layers[key];
      el.addEventListener('change', function () {
        state.layers[key] = el.checked;
        renderer.setLayers(state.layers);
      });
    });
  }

  function paintRange(key, input, out, def, value) {
    // Compatibilidad: pinta el relleno y el valor textual del control.
    var min = Number(input.min);
    var max = Number(input.max);
    var pct = clampNum(((value - min) / (max - min)) * 100, 0, 100);
    input.style.setProperty('--fill', pct.toFixed(2) + '%');
    if (out) out.textContent = def.fmt(value);
  }

  function applyFieldValue(key, value) {
    var def = null;
    for (var i = 0; i < FIELD_DEFS.length; i++) {
      if (FIELD_DEFS[i].key === key) { def = FIELD_DEFS[i]; break; }
    }
    var input = $(key);
    var out = $(key + 'Out');
    if (!input || !def) return;
    input.value = value;
    paintRange(key, input, out, def, value);
  }

  function paintSpeed() {
    var sp = getSpeed();
    $('speed').value = state.speed;
    var min = 1, max = 6;
    $('speed').style.setProperty('--fill', (((state.speed - min) / (max - min)) * 100).toFixed(2) + '%');
    $('speedOut').textContent = sp.label;
    var yearsPerSec = sp.steps * state.params.dt;
    $('speedDetail').textContent = sp.steps + ' pasos/s · ' + yearsPerSec.toFixed(1) + ' años/s';
  }

  /* ---------------------------------------------------------------------------
   * Reproducción
   * ------------------------------------------------------------------------- */

  function runningFootText() {
    return state.mode === '3d' ? 'Escultura 3D · tiempo ↑' : 'Cálculo local · Canvas 2D';
  }

  function setRunning(running) {
    state.running = !!running;
    var playBtn = $('playBtn');
    playBtn.classList.toggle('is-paused', !state.running);
    playBtn.setAttribute('aria-pressed', state.running ? 'true' : 'false');
    $('playLabel').textContent = state.running ? 'Pausa' : 'Reanudar';
    $('statusPill').classList.toggle('is-paused', !state.running);
    $('statusText').textContent = state.running ? 'EN CURSO' : 'EN PAUSA';
    $('footStatus').textContent = state.running ? runningFootText() : 'Simulación en pausa';
    acc = 0;
    lastFrame = performance.now();
  }

  function hideToast() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    $('cutToast').classList.remove('is-visible');
  }

  function showCutToast(cuts) {
    var last = cuts[cuts.length - 1];
    var loopKm = (last.loopLength / 1000).toFixed(1);
    var msg;
    if (cuts.length > 1) {
      msg = cuts.length + ' cortes en cascada · t = ' + last.t.toFixed(1) + ' a · último bucle ' + loopKm + ' km';
    } else {
      msg = 'Corte de cuello #' + last.id + ' · t = ' + last.t.toFixed(1) + ' a · bucle de ' + loopKm + ' km abandonado';
    }
    var toast = $('cutToast');
    toast.textContent = msg;
    toast.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('is-visible');
      toastTimer = null;
    }, 4500);
  }

  function runOneStep() {
    if (!sim) return;
    var res = sim.step(state.params.dt, {
      onMigrate: function (payload) { renderer.onMigrate(payload); }
    });
    if (res.cutoffs && res.cutoffs.length) {
      for (var i = 0; i < res.cutoffs.length; i++) renderer.addCutoffFlash(res.cutoffs[i]);
      showCutToast(res.cutoffs);
    }
    forceReadout = true;
    chartsDirty = true;
  }

  /* ---------------------------------------------------------------------------
   * Gráficas
   * ------------------------------------------------------------------------- */

  function prepareCanvas(canvas) {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var pw = Math.round(w * dpr);
    var ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    return { w: w, h: h, dpr: dpr };
  }

  function drawSeriesChart(canvas, opts) {
    var dims = prepareCanvas(canvas);
    var w = dims.w, h = dims.h, dpr = dims.dpr;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var hist = sim.history;
    if (!hist || !hist.length) return;

    var padL = 31, padR = 7, padT = 7, padB = 15;
    var x0 = padL, x1 = w - padR, y0 = padT, y1 = h - padB;
    var tMax = Math.max(hist[hist.length - 1].t, 1);

    var minV = Infinity, maxV = -Infinity;
    var vals = new Array(hist.length);
    for (var i = 0; i < hist.length; i++) {
      var v = opts.get(hist[i]);
      vals[i] = v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    if (opts.zeroFloor) minV = Math.min(0, minV);
    var span = maxV - minV;
    if (span < 1e-9) span = Math.max(0.2, Math.abs(maxV) * 0.2);
    var lo = minV - span * 0.12;
    var hi = maxV + span * 0.12;
    if (opts.zeroFloor) lo = Math.max(0, lo);
    if (opts.minLo !== undefined) lo = Math.max(opts.minLo, lo);
    if (hi - lo < 1e-6) hi = lo + 1;

    var mapX = function (t) { return x0 + (t / tMax) * (x1 - x0); };
    var mapY = function (val) { return y1 - ((val - lo) / (hi - lo)) * (y1 - y0); };

    // Rejilla horizontal y etiquetas del eje Y.
    ctx.font = '500 8.5px ui-monospace, "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (var g = 0; g <= 2; g++) {
      var tv = lo + ((hi - lo) * g) / 2;
      var gy = Math.round(mapY(tv)) + 0.5;
      ctx.strokeStyle = 'rgba(235, 229, 208, 0.065)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, gy);
      ctx.lineTo(x1, gy);
      ctx.stroke();
      ctx.fillStyle = 'rgba(149, 166, 157, 0.78)';
      ctx.fillText(opts.tick(tv), x0 - 5, gy);
    }

    // Marcas de cortes de cuello.
    if (sim.events.length) {
      ctx.save();
      ctx.strokeStyle = 'rgba(238, 122, 82, 0.30)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      for (var e = 0; e < sim.events.length; e++) {
        var et = sim.events[e].t;
        if (et > tMax) break;
        var ex = Math.round(mapX(et)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(ex, y0);
        ctx.lineTo(ex, y1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Trazado (submuestreado si hay muchos puntos).
    var stride = Math.max(1, Math.ceil(hist.length / 520));
    var line = new Path2D();
    var first = true;
    var lastIdx = 0;
    for (var k = 0; k < hist.length; k += stride) {
      var px = mapX(hist[k].t);
      var py = mapY(vals[k]);
      if (first) { line.moveTo(px, py); first = false; } else { line.lineTo(px, py); }
      lastIdx = k;
    }
    if (lastIdx !== hist.length - 1) {
      line.lineTo(mapX(hist[hist.length - 1].t), mapY(vals[hist.length - 1]));
    }

    // Relleno degradado bajo la curva.
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0 - 1, x1 - x0, y1 - y0 + 2);
    ctx.clip();
    var area = new Path2D(line);
    area.lineTo(mapX(hist[hist.length - 1].t), y1);
    area.lineTo(mapX(hist[0].t), y1);
    area.closePath();
    var grad = ctx.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, opts.fillTop);
    grad.addColorStop(1, opts.fillBottom);
    ctx.fillStyle = grad;
    ctx.fill(area);
    ctx.restore();

    ctx.strokeStyle = opts.stroke;
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(line);

    // Punto actual.
    var cx = mapX(hist[hist.length - 1].t);
    var cy = mapY(vals[hist.length - 1]);
    ctx.fillStyle = opts.dotGlow;
    ctx.beginPath();
    ctx.arc(cx, cy, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = opts.stroke;
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();

    // Etiquetas del eje X.
    ctx.font = '500 8.5px ui-monospace, "Cascadia Code", Consolas, monospace';
    ctx.fillStyle = 'rgba(111, 129, 120, 0.92)';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText('0', x0, y1 + 4);
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(tMax) + ' años', x1, y1 + 4);
  }

  function formatSinTick(v) {
    return (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(2));
  }

  function formatMigTick(v) {
    return v >= 9.95 ? v.toFixed(0) : v.toFixed(1);
  }

  function drawCharts() {
    drawSeriesChart($('sinChart'), {
      get: function (d) { return d.sinuosity; },
      tick: formatSinTick,
      stroke: '#74cdb9',
      fillTop: 'rgba(116, 205, 185, 0.24)',
      fillBottom: 'rgba(116, 205, 185, 0)',
      dotGlow: 'rgba(116, 205, 185, 0.22)'
    });
    drawSeriesChart($('migChart'), {
      get: function (d) { return d.meanRate; },
      tick: formatMigTick,
      zeroFloor: true,
      stroke: '#e3b573',
      fillTop: 'rgba(227, 181, 115, 0.22)',
      fillBottom: 'rgba(227, 181, 115, 0)',
      dotGlow: 'rgba(227, 181, 115, 0.22)'
    });
    chartsDirty = false;
  }

  /* ---------------------------------------------------------------------------
   * Actualización de lecturas
   * ------------------------------------------------------------------------- */

  function updateReadouts() {
    if (!sim) return;
    var s = sim.getStats();

    $('hudTime').textContent = formatInt(s.t);
    $('hudSin').textContent = s.sinuosity.toFixed(2);
    $('hudLen').textContent = (s.length / 1000).toFixed(1) + ' km';

    $('mSin').textContent = s.sinuosity.toFixed(2);
    var delta = s.sinuosity - initialSin;
    $('mSinNote').textContent = 'S₀ = ' + initialSin.toFixed(2) + ' · Δ ' + (delta >= 0 ? '+' : '') + delta.toFixed(2);

    $('mLen').textContent = (s.length / 1000).toFixed(1);

    $('mCuts').textContent = formatInt(s.cutoffs);
    if (sim.events.length) {
      var last = sim.events[sim.events.length - 1];
      $('mCutsNote').textContent = 'último: t = ' + last.t.toFixed(1) + ' a';
    } else {
      $('mCutsNote').textContent = 'd_c = ' + Math.round(s.cutoffDist) + ' m';
    }

    $('mLakes').textContent = formatInt(s.activeLakes);
    $('mLakesNote').textContent = s.totalOxbows
      ? s.totalOxbows + ' en total · agua < ' + C.OXBOW_WATER_LIFE + ' a'
      : 'agua abierta < ' + C.OXBOW_WATER_LIFE + ' a';

    var area = s.erodedAreaHa;
    $('mEroded').textContent = area >= 1000 ? formatInt(area) : area.toFixed(1);
    $('mRate').textContent = s.meanRate.toFixed(1);
    $('mRateNote').textContent = 'máx ' + s.maxRate.toFixed(1) + ' m/año';

    $('chartSinVal').textContent = s.sinuosity.toFixed(2);
    $('chartMigVal').textContent = s.meanRate.toFixed(1);

    // El pie refleja actividad y el modo activo.
    if (state.running) {
      $('footStatus').textContent = state.mode === '3d'
        ? 'Escultura 3D · ' + sim.n + ' nodos · tiempo ↑'
        : 'Cálculo local · ' + sim.n + ' nodos · Canvas 2D';
    }
    if (state.mode === '3d') updateSculptPills();
  }

  /* ---------------------------------------------------------------------------
   * Bucle principal
   * ------------------------------------------------------------------------- */

  function frame(now) {
    if (!lastFrame) lastFrame = now;
    var dt = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;

    if (state.running) {
      var stepsPerSec = getSpeed().steps;
      acc += dt * stepsPerSec;
      var budget = Math.min(8, Math.floor(acc));
      if (budget > 0) {
        acc -= budget;
        for (var i = 0; i < budget; i++) runOneStep();
      }
    }

    if (state.mode === '3d' && sculpture3d) {
      sculpture3d.render(now, dt);
    } else {
      renderer.render(now, dt);
    }

    var interval = state.running ? 75 : 160;
    if (forceReadout || now - lastReadout >= interval) {
      lastReadout = now;
      forceReadout = false;
      updateReadouts();
      drawCharts();
    } else if (chartsDirty) {
      drawCharts();
    }

    window.requestAnimationFrame(frame);
  }

  /* ---------------------------------------------------------------------------
   * Arranque
   * ------------------------------------------------------------------------- */

  function init() {
    var canvas = $('riverCanvas');
    renderer = new window.MeanderRenderer(canvas);
    renderer.setLayers(state.layers);

    bindFields();
    bindSculptureControls();
    syncPresetUI(state.params.preset);
    paintSpeed();
    resetSimulation();

    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setRunning(!reduceMotion);

    $('playBtn').addEventListener('click', function () {
      setRunning(!state.running);
    });

    $('stepBtn').addEventListener('click', function () {
      if (state.running) setRunning(false);
      acc = 0;
      runOneStep();
      lastFrame = performance.now();
    });

    $('resetBtn').addEventListener('click', function () {
      resetSimulation();
      lastFrame = performance.now();
    });

    // Teclado: espacio para pausar / reanudar.
    document.addEventListener('keydown', function (e) {
      if (e.code !== 'Space' && e.key !== ' ') return;
      var tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return;
      if ($('methodDialog').open) return;
      e.preventDefault();
      setRunning(!state.running);
    });

    // Modal de metodología.
    var dialog = $('methodDialog');
    $('openMethod').addEventListener('click', function () {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    });
    $('closeMethod').addEventListener('click', function () {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) dialog.close();
    });

    // Redibujar gráficas si cambia el tamaño de la ventana.
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        resizeTimer = null;
        chartsDirty = true;
        forceReadout = true;
      }, 120);
    });

    // Exponer un punto de inspección para pruebas manuales y depuración.
    window.Meandra = {
      getSim: function () { return sim; },
      getState: function () { return state; },
      getRenderer: function () { return renderer; },
      getSculpture: function () { return sculpture3d; },
      setMode: setMode,
      reset: resetSimulation,
      step: runOneStep,
      setRunning: setRunning
    };

    window.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
