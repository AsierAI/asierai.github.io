/*
 * MEANDRA · escultura 3D
 * -----------------------------------------------------------------------------
 * Extrusión temporal del cauce: cada huella de la línea de centro se extruye
 * verticalmente durante el intervalo de tiempo que representa. El eje Y es el
 * tiempo de modelo; el plano XZ es la planta del valle.
 *
 *   - Con anchura > 0 se dibujan dos superficies (orilla A y orilla B), que
 *     forman las "paredes" del río separadas por el ancho escénico pedido.
 *   - Con anchura = 0 ambas orillas coinciden y se dibuja una sola superficie
 *     (la línea de centro barrida por el tiempo).
 *   - Los cortes de cuello dejan estratos inferiores completos y estratos
 *     superiores ya empalmados: la escultura conserva la memoria del bucle.
 *
 * Requiere THREE (r149, build UMD vendor/three.min.js) y MeanderCore.
 */
(function (global) {
  'use strict';

  if (!global.THREE) {
    global.MeanderSculpture3D = null;
    return;
  }

  var THREE = global.THREE;
  var C = global.MeanderCore;

  var LAYER_TARGET = 150;      // número máximo de estratos temporales
  var WALL_SAMPLES = 128;      // puntos por línea de orilla en cada estrato
  var TIME_SCALE = 0.026;      // unidades verticales por año de modelo (× exageración)
  var MIN_HEIGHT = 0.013;      // altura mínima cuando t = 0
  var PLINTH_H = 0.22;
  var MAX_VERTS = LAYER_TARGET * 2 * 2 * WALL_SAMPLES;
  var MAX_INDICES = LAYER_TARGET * 2 * (WALL_SAMPLES - 1) * 6;
  var WORLD_CX = 6000;
  var WORLD_CZ = 3200;
  var KM = 1000;

  // Paleta de pátina: bronce antiguo en la base → arena → verdigrís → verde agua.
  var RAMP = [
    { t: 0.00, c: [0.36, 0.25, 0.18] },
    { t: 0.30, c: [0.67, 0.49, 0.32] },
    { t: 0.62, c: [0.29, 0.59, 0.57] },
    { t: 1.00, c: [0.63, 0.90, 0.84] }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function rampColor(u) {
    u = clamp(u, 0, 1);
    for (var i = 1; i < RAMP.length; i++) {
      if (u <= RAMP[i].t) {
        var a = RAMP[i - 1], b = RAMP[i];
        var k = (u - a.t) / (b.t - a.t);
        return [lerp(a.c[0], b.c[0], k), lerp(a.c[1], b.c[1], k), lerp(a.c[2], b.c[2], k)];
      }
    }
    return RAMP[RAMP.length - 1].c.slice();
  }

  function niceTimeStep(raw) {
    if (!(raw > 0)) return 10;
    var pow = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var f = raw / pow;
    var nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nf * pow;
  }

  /* Muestrea una polilínea en M puntos equiespaciados en arco. */
  function samplePolyline(sx, sy, M, outX, outY, cum) {
    var n = sx.length;
    cum[0] = 0;
    for (var i = 1; i < n; i++) {
      cum[i] = cum[i - 1] + Math.hypot(sx[i] - sx[i - 1], sy[i] - sy[i - 1]);
    }
    var total = cum[n - 1];
    var seg = 0;
    for (var k = 0; k < M; k++) {
      var target = total * k / (M - 1);
      while (seg < n - 2 && cum[seg + 1] < target) seg++;
      var segLen = cum[seg + 1] - cum[seg];
      var tt = segLen > 1e-9 ? (target - cum[seg]) / segLen : 0;
      tt = clamp(tt, 0, 1);
      outX[k] = sx[seg] + (sx[seg + 1] - sx[seg]) * tt;
      outY[k] = sy[seg] + (sy[seg + 1] - sy[seg]) * tt;
    }
  }

  /* Normales m = (t_y, -t_x) en los M puntos muestreados. */
  function sampleNormals(sx, sy, M, nx, ny) {
    for (var k = 0; k < M; k++) {
      var i0 = k > 0 ? k - 1 : 0;
      var i1 = k < M - 1 ? k + 1 : M - 1;
      var tx = sx[i1] - sx[i0];
      var ty = sy[i1] - sy[i0];
      var len = Math.hypot(tx, ty);
      if (len > 1e-12) {
        nx[k] = ty / len;
        ny[k] = -tx / len;
      } else {
        nx[k] = 0;
        ny[k] = 0;
      }
    }
  }

  function MeanderSculpture3D(canvas) {
    this.canvas = canvas;
    this.sim = null;
    this.widthMeters = 300;
    this.timeExag = 1.0;
    this.autoRotate = true;
    this.autoFollow = true;
    this.theta = -0.58;
    this.phi = 1.07;
    this.zoomFactor = 1.0;
    this.target = new THREE.Vector3(0, 1, 0);
    this.radius = 22;
    this.fit = { cx: 0, cy: 1, cz: 0, radius: 22 };
    this.builtEpoch = -1;
    this.builtCount = -1;
    this.builtWidth = -1;
    this.builtExag = -1;
    this.layers = 0;
    this.surfaces = 2;
    this.tTop = 0;
    this.lastBuild = 0;
    this.cssW = 0;
    this.cssH = 0;
    this.snapCamera = true;
    this.pointers = new Map();
    this._pinch = null;

    this._initScene();
    this._initGeometry();
    this._initControls();
  }

  MeanderSculpture3D.prototype._initScene = function () {
    var canvas = this.canvas;
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    renderer.setClearColor(0x0a1311, 1);
    this.renderer = renderer;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a1311);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 500);

    // Iluminación de estudio: luz cálida principal + relleno verdoso + contra.
    var hemi = new THREE.HemisphereLight(0xcdeee5, 0x1a1813, 0.82);
    scene.add(hemi);
    var key = new THREE.DirectionalLight(0xffe4bd, 1.25);
    key.position.set(-9, 15, 11);
    scene.add(key);
    var fill = new THREE.DirectionalLight(0x65d0c1, 0.62);
    fill.position.set(11, 6, -9);
    scene.add(fill);
    var rim = new THREE.DirectionalLight(0xffbe78, 0.45);
    rim.position.set(3, 10, -13);
    scene.add(rim);
    this.keyLight = key;

    // Mesa de trabajo: retícula tenue y pedestal a medida.
    var grid = new THREE.GridHelper(42, 42, 0x2d5950, 0x18302b);
    grid.material.transparent = true;
    grid.material.opacity = 0.42;
    grid.material.depthWrite = false;
    grid.position.set(1.5, -PLINTH_H - 0.014, 0);
    scene.add(grid);
    this.grid = grid;

    var plinth = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x101b19, roughness: 0.82, metalness: 0.22 })
    );
    plinth.position.y = -PLINTH_H * 0.5;
    scene.add(plinth);
    this.plinth = plinth;

    // Grupo para la regla temporal (se reconstruye con cada geometría).
    this.ruler = new THREE.Group();
    scene.add(this.ruler);
  };

  MeanderSculpture3D.prototype._initGeometry = function () {
    var pos = new Float32Array(MAX_VERTS * 3);
    var col = new Float32Array(MAX_VERTS * 3);
    var nor = new Float32Array(MAX_VERTS * 3);
    var idx = new Uint32Array(MAX_INDICES);

    var geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geom.setIndex(new THREE.BufferAttribute(idx, 1));
    geom.setDrawRange(0, 0);

    var mat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      metalness: 0.18,
      roughness: 0.40,
      clearcoat: 0.58,
      clearcoatRoughness: 0.26,
      emissive: 0x08201f,
      emissiveIntensity: 0.38,
      side: THREE.DoubleSide
    });

    var mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    this.scene.add(mesh);

    this.wallPos = pos;
    this.wallCol = col;
    this.wallIdx = idx;
    this.wallGeom = geom;
    this.wallMesh = mesh;

    // Muestreadores reutilizables.
    this._sx = new Float64Array(WALL_SAMPLES);
    this._sy = new Float64Array(WALL_SAMPLES);
    this._nx = new Float64Array(WALL_SAMPLES);
    this._ny = new Float64Array(WALL_SAMPLES);
    this._cum = new Float64Array(4096);

    // Línea de cresta: orilla(s) del estrato más reciente.
    var rimPos = new Float32Array(2 * 2 * (WALL_SAMPLES - 1) * 3);
    var rimGeom = new THREE.BufferGeometry();
    rimGeom.setAttribute('position', new THREE.BufferAttribute(rimPos, 3));
    rimGeom.setDrawRange(0, 0);
    var rimMat = new THREE.LineBasicMaterial({ color: 0xffe2ad, transparent: true, opacity: 0.95 });
    var rim = new THREE.LineSegments(rimGeom, rimMat);
    rim.frustumCulled = false;
    this.scene.add(rim);
    this.rimPos = rimPos;
    this.rimGeom = rimGeom;
    this.rim = rim;
  };

  MeanderSculpture3D.prototype._yOf = function (t) {
    return t * TIME_SCALE * this.timeExag;
  };

  /* ---------------------------------------------------------------------------
   * Construcción de la geometría
   * ------------------------------------------------------------------------- */

  MeanderSculpture3D.prototype.rebuild = function () {
    if (!this.sim || !this.sim.snapshots || !this.sim.snapshots.length) return;
    var sim = this.sim;
    var snaps = sim.snapshots;
    var S = snaps.length;
    var tTop = snaps[S - 1].t;
    var hasTime = tTop > 1e-6;
    var single = this.widthMeters < 0.5;
    var halfW = single ? 0 : this.widthMeters / (2 * KM);
    var sides = single ? [0] : [1, -1];
    var L = Math.min(S, LAYER_TARGET);
    var intervals = [];
    var j, a, b;

    if (hasTime && L >= 2) {
      for (j = 1; j < L; j++) {
        a = Math.round(((j - 1) * (S - 1)) / (L - 1));
        b = Math.round((j * (S - 1)) / (L - 1));
        if (b <= a) continue;
        intervals.push({ curve: snaps[b], t0: snaps[a].t, t1: snaps[b].t });
      }
    } else {
      intervals.push({ curve: snaps[S - 1], t0: 0, t1: hasTime ? tTop : 1 });
    }

    var pos = this.wallPos, col = this.wallCol, idx = this.wallIdx;
    var sx = this._sx, sy = this._sy, nx = this._nx, ny = this._ny, cum = this._cum;
    var M = WALL_SAMPLES;
    var vptr = 0; // vértices
    var iptr = 0; // índices
    var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;
    var topInfo = null;
    var maxSnapLen = 0;
    for (j = 0; j < S; j += Math.max(1, Math.floor(S / 40))) maxSnapLen = Math.max(maxSnapLen, snaps[j].x.length);
    if (cum.length < maxSnapLen + 2) this._cum = cum = new Float64Array(maxSnapLen + 2);

    for (var q = 0; q < intervals.length; q++) {
      var it = intervals[q];
      var curve = it.curve;
      samplePolyline(curve.x, curve.y, M, sx, sy, cum);
      sampleNormals(sx, sy, M, nx, ny);

      // El color se interpola por altura relativa dentro de la escultura.
      var u0 = hasTime ? it.t0 / tTop : 0;
      var u1 = hasTime ? it.t1 / tTop : 1;
      var cc0 = rampColor(u0);
      var cc1 = rampColor(u1);

      var y0 = hasTime ? this._yOf(it.t0) : 0;
      var y1 = hasTime ? this._yOf(it.t1) : MIN_HEIGHT;
      if (y1 - y0 < 1e-5) y1 = y0 + 1e-4;
      if (y1 > maxY) maxY = y1;

      var isTopInterval = q === intervals.length - 1;

      for (var sIdx = 0; sIdx < sides.length; sIdx++) {
        var side = sides[sIdx];
        var off = side === 0 ? 0 : side * halfW;
        var base = vptr;
        for (var k = 0; k < M; k++) {
          var wx = sx[k] + nx[k] * off;
          var wz = sy[k] + ny[k] * off;
          var X = (wx - WORLD_CX) / KM;
          var Z = (wz - WORLD_CZ) / KM;
          if (X < minX) minX = X;
          if (X > maxX) maxX = X;
          if (Z < minZ) minZ = Z;
          if (Z > maxZ) maxZ = Z;

          var vi = vptr * 3;
          pos[vi] = X; pos[vi + 1] = y0; pos[vi + 2] = Z;
          col[vi] = cc0[0]; col[vi + 1] = cc0[1]; col[vi + 2] = cc0[2];
          var vj = (vptr + 1) * 3;
          pos[vj] = X; pos[vj + 1] = y1; pos[vj + 2] = Z;
          col[vj] = cc1[0]; col[vj + 1] = cc1[1]; col[vj + 2] = cc1[2];
          vptr += 2;
        }
        for (var e = 0; e < M - 1; e++) {
          var A = base + 2 * e;
          var B = A + 2;
          idx[iptr++] = A; idx[iptr++] = B; idx[iptr++] = A + 1;
          idx[iptr++] = B; idx[iptr++] = B + 1; idx[iptr++] = A + 1;
        }
      }

      if (isTopInterval) {
        topInfo = {
          y: y1,
          M: M,
          sx: Float64Array.from(sx.subarray(0, M)),
          sy: Float64Array.from(sy.subarray(0, M)),
          nx: Float64Array.from(nx.subarray(0, M)),
          ny: Float64Array.from(ny.subarray(0, M))
        };
      }
    }

    // Los índices no usados apuntan al vértice 0: así computeVertexNormals()
    // recorre el buffer completo sin contaminar normales y el índice se
    // reutiliza sin reasignar memoria GPU en cada reconstrucción.
    for (var z = iptr; z < MAX_INDICES; z++) idx[z] = 0;
    var geom = this.wallGeom;
    geom.attributes.position.needsUpdate = true;
    geom.attributes.color.needsUpdate = true;
    geom.index.needsUpdate = true;
    geom.setDrawRange(0, iptr);
    geom.computeVertexNormals();
    geom.attributes.normal.needsUpdate = true;

    // Línea de cresta del estrato superior.
    this._buildRim(topInfo, halfW, single);

    // Límites del pedestal y de la cámara.
    if (!isFinite(minX)) {
      minX = -5; maxX = 5; minZ = -2; maxZ = 2;
    }
    var baseBounds = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, maxY: maxY };
    var plinthW = (maxX - minX) + 1.0;
    var plinthD = (maxZ - minZ) + 1.0;
    var pcx = (minX + maxX) * 0.5;
    var pcz = (minZ + maxZ) * 0.5;
    this.plinth.scale.set(plinthW, PLINTH_H, plinthD);
    this.plinth.position.set(pcx, -PLINTH_H * 0.5, pcz);

    // Regla temporal en la esquina delantera izquierda del pedestal.
    var axisX = pcx - plinthW * 0.5 - 0.26;
    var axisZ = pcz + plinthD * 0.5 - 0.22;
    this._buildRuler(axisX, axisZ, tTop, maxY, hasTime);

    // Caja de encuadre (incluye regla y etiquetas).
    var fitMinX = pcx - plinthW * 0.5 - 1.15;
    var fitMaxX = pcx + plinthW * 0.5 + 0.3;
    var fitMinZ = pcz - plinthD * 0.5 - 0.35;
    var fitMaxZ = pcz + plinthD * 0.5 + 0.55;
    var fitMinY = -PLINTH_H;
    var fitMaxY = maxY + 0.45;
    var cx = (fitMinX + fitMaxX) * 0.5;
    var cz = (fitMinZ + fitMaxZ) * 0.5;
    var cy = (fitMinY + fitMaxY) * 0.5;
    var halfX = (fitMaxX - fitMinX) * 0.5;
    var halfY = (fitMaxY - fitMinY) * 0.5;
    var halfZ = (fitMaxZ - fitMinZ) * 0.5;
    var vFov = (this.camera.fov * Math.PI) / 180;
    var hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * Math.max(0.5, this.camera.aspect));
    var effFov = Math.min(vFov, hFov);
    var halfDiag = Math.sqrt(halfX * halfX + halfY * halfY + halfZ * halfZ);
    // El encuadre por esfera circunscrita es conservador en vistas oblicuas;
    // el factor 0.68 aprovecha el marco sin cortar el pedestal ni la regla.
    var fitRadius = (halfDiag / Math.sin(effFov * 0.5)) * 0.68 + 0.25;
    this.fit = { cx: cx, cy: cy, cz: cz, radius: fitRadius };
    this.bounds = baseBounds;

    this.layers = intervals.length;
    this.surfaces = single ? 1 : 2;
    this.tTop = tTop;
    this.builtEpoch = sim._snapshotEpoch;
    this.builtCount = snaps.length;
    this.builtWidth = this.widthMeters;
    this.builtExag = this.timeExag;
    this.lastBuild = (global.performance ? performance.now() : Date.now());

    if (this.snapCamera) {
      this.target.set(cx, cy, cz);
      this.radius = fitRadius * this.zoomFactor;
      this.snapCamera = false;
    }
  };

  MeanderSculpture3D.prototype._buildRim = function (top, halfW, single) {
    if (!top) { this.rimGeom.setDrawRange(0, 0); return; }
    var M = top.M;
    var rp = this.rimPos;
    var ptr = 0;
    var sides = single ? [0] : [1, -1];
    for (var s = 0; s < sides.length; s++) {
      var side = sides[s];
      var off = side === 0 ? 0 : side * halfW;
      for (var k = 0; k < M - 1; k++) {
        for (var e = 0; e < 2; e++) {
          var i = k + e;
          var wx = top.sx[i] + top.nx[i] * off;
          var wz = top.sy[i] + top.ny[i] * off;
          rp[ptr++] = (wx - WORLD_CX) / KM;
          rp[ptr++] = top.y + 0.012;
          rp[ptr++] = (wz - WORLD_CZ) / KM;
        }
      }
    }
    this.rimGeom.attributes.position.needsUpdate = true;
    this.rimGeom.setDrawRange(0, ptr / 3);
  };

  MeanderSculpture3D.prototype._clearRuler = function () {
    var g = this.ruler;
    for (var i = g.children.length - 1; i >= 0; i--) {
      var ch = g.children[i];
      g.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
      if (ch.material) {
        if (ch.material.map) ch.material.map.dispose();
        ch.material.dispose();
      }
    }
  };

  MeanderSculpture3D.prototype._buildRuler = function (axisX, axisZ, tTop, maxY, hasTime) {
    this._clearRuler();
    if (!hasTime) return;
    var g = this.ruler;

    var lineMat = new THREE.LineBasicMaterial({ color: 0xa8bdb3, transparent: true, opacity: 0.55 });
    var pts = [
      axisX, 0, axisZ, axisX, maxY + 0.06, axisZ
    ];
    var lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.Line(lineGeom, lineMat));

    var rawStep = tTop / 5;
    var step = niceTimeStep(rawStep);
    var tickPts = [];
    var tickLabels = [];
    for (var tv = 0; tv <= tTop + 1e-6; tv += step) {
      var y = this._yOf(tv);
      tickPts.push(axisX, y, axisZ, axisX + 0.2, y, axisZ);
      tickLabels.push({ t: tv, y: y });
    }
    if (tickLabels.length && tTop - tickLabels[tickLabels.length - 1].t > step * 0.35) {
      tickLabels.push({ t: tTop, y: this._yOf(tTop) });
    }

    var tickGeom = new THREE.BufferGeometry();
    tickGeom.setAttribute('position', new THREE.Float32BufferAttribute(tickPts, 3));
    g.add(new THREE.LineSegments(tickGeom, lineMat.clone()));

    for (var i = 0; i < tickLabels.length; i++) {
      var lb = tickLabels[i];
      var text = (Math.round(lb.t * 10) / 10) + ' a';
      var sprite = this._makeTextSprite(text);
      sprite.position.set(axisX - 0.18, lb.y, axisZ);
      g.add(sprite);
    }
  };

  MeanderSculpture3D.prototype._makeTextSprite = function (text) {
    var canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 72;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 72);
    ctx.font = '600 38px ui-monospace, "Cascadia Code", Consolas, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(232, 226, 208, 0.94)';
    ctx.fillText(text, 244, 38);
    var tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    var mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false });
    var sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.05, 0.295, 1);
    return sprite;
  };

  /* ---------------------------------------------------------------------------
   * Cámara y controles
   * ------------------------------------------------------------------------- */

  MeanderSculpture3D.prototype.updateCamera = function (dt) {
    var fit = this.fit;
    if (this.autoFollow) {
      var k = 1 - Math.exp(-Math.max(0, dt) * 2.2);
      this.target.x += (fit.cx - this.target.x) * k;
      this.target.y += (fit.cy - this.target.y) * k;
      this.target.z += (fit.cz - this.target.z) * k;
      var desired = fit.radius * this.zoomFactor;
      this.radius += (desired - this.radius) * k;
      if (this.autoRotate) this.theta += Math.max(0, dt) * 0.07;
    }

    this.phi = clamp(this.phi, 0.14, 1.54);
    var minR = Math.max(2, fit.radius * 0.22);
    var maxR = Math.max(60, fit.radius * 4.5);
    this.radius = clamp(this.radius, minR, maxR);

    var sp = Math.sin(this.phi);
    var x = this.target.x + this.radius * sp * Math.sin(this.theta);
    var y = this.target.y + this.radius * Math.cos(this.phi);
    var z = this.target.z + this.radius * sp * Math.cos(this.theta);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.target);
  };

  MeanderSculpture3D.prototype._pan = function (dx, dy) {
    var cam = this.camera;
    cam.updateMatrix();
    var right = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 0);
    var up = new THREE.Vector3().setFromMatrixColumn(cam.matrix, 1);
    var h = Math.max(1, this.cssH);
    var scale = (2 * this.radius * Math.tan((cam.fov * Math.PI) / 360)) / h;
    this.target.addScaledVector(right, -dx * scale);
    this.target.addScaledVector(up, dy * scale);
  };

  MeanderSculpture3D.prototype._initControls = function () {
    var self = this;
    var canvas = this.canvas;

    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button > 2) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
      self.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      self._panMode = e.pointerType === 'mouse' && (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey));
      self.autoFollow = false;
      if (self.pointers.size === 2) self._startPinch();
      else self._pinch = null;
      canvas.classList.add('is-grabbing');
    });

    canvas.addEventListener('pointermove', function (e) {
      var p = self.pointers.get(e.pointerId);
      if (!p) return;
      var nx = e.clientX, ny = e.clientY;
      var dx = nx - p.x, dy = ny - p.y;
      p.x = nx; p.y = ny;
      if (self.pointers.size === 1) {
        if (self._panMode) {
          self._pan(dx, dy);
        } else {
          self.theta -= dx * 0.0062;
          self.phi = clamp(self.phi - dy * 0.0062, 0.14, 1.54);
        }
      } else if (self.pointers.size === 2) {
        var pts = [];
        self.pointers.forEach(function (v) { pts.push(v); });
        var dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        var midX = (pts[0].x + pts[1].x) * 0.5;
        var midY = (pts[0].y + pts[1].y) * 0.5;
        if (self._pinch) {
          if (dist > 1e-3) self.radius *= self._pinch.dist / dist;
          self._pan(midX - self._pinch.midX, midY - self._pinch.midY);
        }
        self._pinch = { dist: dist, midX: midX, midY: midY };
      }
    });

    function endPointer(e) {
      if (!self.pointers.has(e.pointerId)) return;
      self.pointers.delete(e.pointerId);
      if (self.pointers.size < 2) self._pinch = null;
      if (self.pointers.size === 0) canvas.classList.remove('is-grabbing');
      else self._panMode = false;
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('lostpointercapture', endPointer);

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.autoFollow = false;
      var factor = Math.exp(clamp(e.deltaY, -240, 240) * 0.0013);
      self.radius *= factor;
    }, { passive: false });
  };

  MeanderSculpture3D.prototype._startPinch = function () {
    var pts = [];
    this.pointers.forEach(function (v) { pts.push(v); });
    if (pts.length < 2) { this._pinch = null; return; }
    this._pinch = {
      dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
      midX: (pts[0].x + pts[1].x) * 0.5,
      midY: (pts[0].y + pts[1].y) * 0.5
    };
  };

  /* ---------------------------------------------------------------------------
   * API pública
   * ------------------------------------------------------------------------- */

  MeanderSculpture3D.prototype.attach = function (sim) {
    this.sim = sim;
    this.builtEpoch = -1;
    this.builtCount = -1;
    this.autoFollow = true;
    this.theta = -0.58;
    this.phi = 1.07;
    this.zoomFactor = 1.0;
    this.snapCamera = true;
    this.pointers.clear();
    this._pinch = null;
    this.canvas.classList.remove('is-grabbing');
    this.resize(true);
    this.rebuild();
  };

  MeanderSculpture3D.prototype.setWidth = function (meters) {
    var v = clamp(Number(meters) || 0, 0, 1000);
    if (v === this.widthMeters) return;
    this.widthMeters = v;
    if (this.sim) this.rebuild();
  };

  MeanderSculpture3D.prototype.setTimeExaggeration = function (x) {
    var v = clamp(Number(x) || 1, 0.3, 3);
    if (v === this.timeExag) return;
    this.timeExag = v;
    if (this.sim) this.rebuild();
  };

  MeanderSculpture3D.prototype.setAutoRotate = function (on) {
    this.autoRotate = !!on;
  };

  MeanderSculpture3D.prototype.recenter = function () {
    this.autoFollow = true;
    this.theta = -0.58;
    this.phi = 1.07;
    this.zoomFactor = 1.0;
    this.target.set(this.fit.cx, this.fit.cy, this.fit.cz);
    this.radius = this.fit.radius;
  };

  MeanderSculpture3D.prototype.resize = function (force) {
    var rect = this.canvas.getBoundingClientRect();
    var w = Math.round(rect.width);
    var h = Math.round(rect.height);
    if (w < 2 || h < 2) return false;
    if (!force && w === this.cssW && h === this.cssH) return false;
    this.cssW = w;
    this.cssH = h;
    this.renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    return true;
  };

  MeanderSculpture3D.prototype.getInfo = function () {
    return {
      layers: this.layers,
      surfaces: this.surfaces,
      widthMeters: this.widthMeters,
      tTop: this.tTop
    };
  };

  MeanderSculpture3D.prototype.render = function (now, dt) {
    if (!this.sim) return;
    var resized = this.resize(false);
    if (resized && this.sim) {
      // El encuadre depende del aspecto de la cámara.
      this.rebuild();
    }

    var snaps = this.sim.snapshots;
    var stale = this.builtEpoch !== this.sim._snapshotEpoch ||
      this.builtCount !== snaps.length ||
      this.builtWidth !== this.widthMeters ||
      this.builtExag !== this.timeExag;
    if (stale && (this.builtCount < 0 || this.lastBuild === 0 || now - this.lastBuild > 180)) {
      this.rebuild();
    }

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  };

  global.MeanderSculpture3D = MeanderSculpture3D;
})(typeof window !== 'undefined' ? window : this);
