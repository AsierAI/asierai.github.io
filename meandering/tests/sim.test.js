/*
 * Pruebas del núcleo de MEANDRA. Sin dependencias:
 *   node tests/sim.test.js
 */
'use strict';

const assert = require('assert');
const C = require('../sim.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (err) {
    failed++;
    console.error('  FAIL ' + name + '\n       ' + (err && err.message ? err.message : err));
    if (process.env.VERBOSE) console.error(err.stack);
  }
}

function approx(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= tol, (msg || 'approx') + ': ' + a + ' vs ' + b + ' (tol ' + tol + ')');
}

function makeParams(over) {
  return Object.assign({}, C.DEFAULTS, over || {});
}

function advance(sim, steps, hooks) {
  const events = [];
  for (let i = 0; i < steps; i++) {
    const res = sim.step(sim.params.dt, hooks);
    if (res.cutoffs.length) events.push.apply(events, res.cutoffs);
  }
  return events;
}

function allFinite(sim) {
  for (let i = 0; i < sim.n; i++) {
    if (!Number.isFinite(sim.x[i]) || !Number.isFinite(sim.y[i])) return false;
  }
  return Number.isFinite(sim.t) && Number.isFinite(sim.erodedArea);
}

function buildCircularArc(R, ds, n) {
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const dTheta = ds / R;
  for (let i = 0; i < n; i++) {
    const th = (i - (n - 1) / 2) * dTheta;
    x[i] = 5000 + R * Math.cos(th);
    y[i] = 3200 + R * Math.sin(th);
  }
  return { x: x, y: y };
}

console.log('\nMEANDRA · pruebas del núcleo\n');

/* ------------------------------------------------------------------------- */

test('curvatura de Menger: recta, círculo y signo', () => {
  const n = 40;
  const xs = new Float64Array(n), ys = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = i * 35; ys[i] = 100; }
  const kLine = C.computeCurvature(xs, ys);
  for (let i = 0; i < n; i++) approx(kLine[i], 0, 1e-12, 'recta');

  const R = 400;
  const arc = buildCircularArc(R, 35, 60);
  const k = C.computeCurvature(arc.x, arc.y);
  for (let i = 1; i < 59; i++) approx(Math.abs(k[i]), 1 / R, 1e-9, 'círculo');
  // Recorrer el arco con θ creciente gira en sentido antihorario: κ > 0.
  assert.ok(k[30] > 0, 'signo de curvatura');
  approx(k[0], k[1], 0, 'extremo copia al vecino');
  approx(k[59], k[58], 0, 'extremo copia al vecino');
});

test('normales y orillas: el vector m es perpendicular a la tangente', () => {
  const x = Float64Array.from([0, 35, 70, 105]);
  const y = Float64Array.from([100, 100, 100, 100]);
  const nrm = C.nodeNormals(x, y);
  for (let i = 0; i < x.length; i++) {
    approx(nrm.x[i], 0, 1e-12);
    approx(nrm.y[i], -1, 1e-12);
  }
  const b = C.buildBanks(x, y, 40);
  // La orilla A queda en y = 100 - 20 = 80; la B en y = 120.
  for (let i = 0; i < x.length; i++) {
    approx(b.ay[i], 80, 1e-9);
    approx(b.by[i], 120, 1e-9);
  }
});

test('resampleCatmull conserva extremos, longitud y separación', () => {
  const pts = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    pts.push([1000 + t * 1600 + 80 * Math.sin(t * 9), 2000 + 220 * Math.sin(t * 7)]);
  }
  const x = Float64Array.from(pts.map(p => p[0]));
  const y = Float64Array.from(pts.map(p => p[1]));
  const lenBefore = C.polylineLength(x, y);
  const res = C.resampleCatmull(x, y, 17);
  assert.strictEqual(res.x.length, Math.max(24, Math.round(lenBefore / 17) + 1));
  assert.strictEqual(res.x[0], x[0]);
  assert.strictEqual(res.y[0], y[0]);
  assert.strictEqual(res.x[res.x.length - 1], x[x.length - 1]);
  assert.strictEqual(res.y[res.y.length - 1], y[y.length - 1]);
  const lens = [];
  for (let i = 1; i < res.x.length; i++) lens.push(Math.hypot(res.x[i] - res.x[i - 1], res.y[i] - res.y[i - 1]));
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  approx(mean, 17, 0.25, 'separación media');
  for (const l of lens) assert.ok(l > 10 && l < 24, 'separación local razonable: ' + l);
  const lenAfter = C.polylineLength(res.x, res.y);
  assert.ok(Math.abs(lenAfter - lenBefore) / lenBefore < 0.025, 'longitud conservada');
});

test('planformaciones iniciales: válidas, ancladas y deterministas', () => {
  const expectations = { meandro: [1.25, 9], kinoshita: [1.15, 9], recta: [0.999, 1.01] };
  for (const preset of ['meandro', 'kinoshita', 'recta']) {
    const cfg = C.PRESETS[preset];
    const p = makeParams({ preset: preset, waves: cfg.waves, amplitude: cfg.amplitude, seed: 7 });
    const s1 = new C.MeanderSim(p);
    const s2 = new C.MeanderSim(p);
    assert.ok(s1.n > 150, preset + ': nodos suficientes');
    assert.ok(allFinite(s1), preset + ': valores finitos');
    approx(s1.x[0], C.WORLD.marginX, 1e-9, preset + ': extremo aguas arriba');
    approx(s1.x[s1.n - 1], C.WORLD.width - C.WORLD.marginX, 1e-9, preset + ': extremo aguas abajo');
    approx(s1.y[0], s1.y[s1.n - 1], 1e-9, preset + ': extremos a la misma cota');
    const S = s1.computeSinuosity();
    assert.ok(S >= expectations[preset][0] && S <= expectations[preset][1], preset + ': sinuosidad inicial ' + S);
    for (let i = 0; i < s1.n; i++) {
      approx(s1.x[i], s2.x[i], 1e-12, preset + ': determinismo x');
      approx(s1.y[i], s2.y[i], 1e-12, preset + ': determinismo y');
    }
  }
  const a = new C.MeanderSim(makeParams({ seed: 7 }));
  const b = new C.MeanderSim(makeParams({ seed: 8 }));
  let diff = 0;
  for (let i = 0; i < a.n; i++) diff += Math.abs(a.y[i] - b.y[i]);
  assert.ok(diff > 100, 'semillas distintas producen geometrías distintas');
});

test('Kinoshita: la amplitud se normaliza a la solicitada', () => {
  const amp = 420;
  const s = new C.MeanderSim(makeParams({ preset: 'kinoshita', waves: 5, amplitude: amp }));
  let hi = 0, lo = 0;
  for (let i = 0; i < s.n; i++) {
    hi = Math.max(hi, s.y[i] - C.WORLD.centerY);
    lo = Math.max(lo, C.WORLD.centerY - s.y[i]);
  }
  // La curva de Kinoshita es asimétrica: la cresta y el valle no miden lo
  // mismo, pero la desviación máxima debe coincidir con la amplitud pedida.
  approx(Math.max(hi, lo), amp, 0.03 * amp, 'desviación máxima');
  assert.ok(Math.min(hi, lo) > 0.55 * amp, 'la asimetría no puede ser extrema: ' + Math.min(hi, lo));
});

test('tasa de migración: arco circular y memoria aguas arriba', () => {
  // Arco circular: curvatura constante → R1/R0 = (Ω+Γ)·S^(-2/3) en el interior.
  const R = 1200, ds = 35, n = 140;
  const arc = buildCircularArc(R, ds, n);
  const sim = new C.MeanderSim(makeParams({ gamma: 2.5, omega: -1, heterogeneity: 0, kl: 20, padStart: 6, padEnd: 6 }));
  sim.x = arc.x; sim.y = arc.y; sim.n = n; sim.ds = ds; sim.bounds = sim._computeBounds(sim.x, sim.y, 90, null);
  sim._computeRates();
  const mid = 70;
  const S = sim.computeSinuosity();
  const expected = (sim.params.omega + sim.params.gamma) * Math.pow(S, -2 / 3);
  approx(sim.curvDimless[mid], 120 / R, 1e-9, 'curvatura adimensional');
  approx(sim.r0[mid], 20 * (120 / R), 1e-9, 'R0 nominal');
  approx(sim.r1[mid] / sim.r0[mid], expected, 0.015, 'R1/R0 en curvatura constante');
  for (let i = 0; i < 6; i++) assert.strictEqual(sim.r1[i], 0, 'ancla aguas arriba');
  for (let i = n - 6; i < n; i++) assert.strictEqual(sim.r1[i], 0, 'ancla aguas abajo');

  // Codo seguido de un tramo recto: la memoria deja migración aguas abajo.
  const N = 130;
  const cx = new Float64Array(N), cy = new Float64Array(N);
  const turnPerNode = 0.5 / 60; // 60 nodos de giro, luego 70 rectos
  let heading = 0;
  for (let i = 1; i < N; i++) {
    const turn = i <= 60 ? turnPerNode : 0;
    heading += turn;
    cx[i] = cx[i - 1] + ds * Math.cos(heading);
    cy[i] = cy[i - 1] + ds * Math.sin(heading);
  }
  const sim2 = new C.MeanderSim(makeParams({ gamma: 2.5, omega: -1, heterogeneity: 0, kl: 30, padStart: 6, padEnd: 6 }));
  sim2.x = cx; sim2.y = cy; sim2.n = N; sim2.ds = ds;
  sim2._computeRates();
  const justAfter = 66, farAfter = 108;
  assert.ok(Math.abs(sim2.r0[justAfter]) < 1e-4, 'R0 casi nulo en el tramo recto');
  assert.ok(sim2.r1[justAfter] > 0.02, 'la memoria produce migración tras el codo: ' + sim2.r1[justAfter]);
  assert.ok(sim2.r1[farAfter] > 0 && sim2.r1[farAfter] < sim2.r1[justAfter], 'la influencia decae aguas abajo');
});

test('un paso migra la orilla exterior, aumenta la sinuosidad y erosiona área', () => {
  const sim = new C.MeanderSim(makeParams());
  const S0 = sim.computeSinuosity();
  let substeps = 0, maxDisp = 0;
  let outwardSum = null;
  sim.step(sim.params.dt, {
    onMigrate: (p) => {
      substeps++;
      for (const d of p.disp) maxDisp = Math.max(maxDisp, Math.abs(d));
      if (outwardSum !== null) return;
      // Proyección del desplazamiento normal sobre el vector radial saliente
      // respecto al eje del valle (x=6000, y=3200). En promedio debe ser > 0:
      // los lóbulos se expanden hacia fuera, aunque la memoria desplace el
      // máximo de erosión aguas abajo del vértice.
      let sum = 0;
      for (let i = 1; i < p.xOld.length - 1; i++) {
        if (Math.abs(p.disp[i]) < 1e-9) continue;
        const tx = p.xOld[i + 1] - p.xOld[i - 1];
        const ty = p.yOld[i + 1] - p.yOld[i - 1];
        const tl = Math.hypot(tx, ty);
        const nx = ty / tl, ny = -tx / tl; // normal m = (t_y, -t_x)
        const rx = p.xOld[i] - 6000, ry = p.yOld[i] - C.WORLD.centerY;
        const rl = Math.hypot(rx, ry) || 1;
        sum += p.disp[i] * (nx * rx + ny * ry) / rl;
      }
      outwardSum = sum;
    }
  });
  assert.ok(substeps >= 1);
  assert.ok(maxDisp > 0 && maxDisp <= 0.34 * sim.ds + 1e-6);
  assert.ok(outwardSum !== null && outwardSum > 5, 'expansión neta hacia fuera: ' + outwardSum);
  assert.ok(sim.computeSinuosity() > S0, 'la sinuosidad crece en la fase inicial');
  assert.ok(sim.erodedArea > 0, 'se registra área erosionada');
  assert.ok(sim.meanRate > 0 && sim.maxRate > 0);
  assert.ok(allFinite(sim));
});

test('CFL adaptativo: ningún subpaso supera 0.34·Δs aunque k_l sea alto', () => {
  const sim = new C.MeanderSim(makeParams({ kl: 120, gamma: 4.5, cutoffRatio: 1.0 }));
  let substeps = 0, maxDisp = 0;
  const res = sim.step(4.0, {
    onMigrate: (p) => {
      substeps++;
      for (const d of p.disp) maxDisp = Math.max(maxDisp, Math.abs(d));
    }
  });
  assert.ok(substeps > 10, 'varios subpasos: ' + substeps);
  assert.ok(maxDisp <= 0.34 * sim.ds + 1e-6, 'CFL: ' + maxDisp + ' vs ' + (0.34 * sim.ds));
  approx(sim.t, 4.0, 1e-9, 'tiempo avanzado');
  assert.strictEqual(res.substeps, substeps);
  assert.ok(allFinite(sim));
  // dt se limita en normalizeParams para que la salvaguarda nunca se alcance.
  const norm = C.normalizeParams(makeParams({ dt: 1e9, kl: 1e9, width: 9999, cf: -4, gamma: 99, waves: 3.6, seed: '12' }));
  assert.strictEqual(norm.dt, 5);
  assert.strictEqual(norm.kl, 160);
  assert.strictEqual(norm.width, 240);
  assert.strictEqual(norm.cf, 0.003);
  assert.strictEqual(C.normalizeParams(makeParams({ depth: 1, cf: 9 })).depth, 4);
  assert.strictEqual(C.normalizeParams(makeParams({ depth: 1, cf: 9 })).cf, 0.014);
  assert.strictEqual(norm.gamma, 5);
  assert.strictEqual(norm.waves, 4);
  assert.strictEqual(norm.seed, 12);
  assert.strictEqual(C.normalizeParams(makeParams({ cutoffsEnabled: false })).cutoffsEnabled, false);
});

test('rejilla espacial de cortes coincide con la búsqueda exhaustiva', () => {
  const p = makeParams();
  // Recta hasta x=350, círculo de radio 90 que vuelve a (350, 0), y salida recta.
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push([i * 35, 0]);
  const cx = 350, cy = -90, R = 90;
  for (let k = 1; k <= 29; k++) {
    const th = Math.PI / 2 - (k / 30) * Math.PI * 2;
    pts.push([cx + R * Math.cos(th), cy + R * Math.sin(th)]);
  }
  for (let i = 1; i <= 14; i++) pts.push([350 + i * 35, 0]);
  const x = Float64Array.from(pts.map(q => q[0]));
  const y = Float64Array.from(pts.map(q => q[1]));
  const fake = { params: p, n: x.length, x: x, y: y, ds: 35 };
  const got = C.MeanderSim.prototype._findBestCutoff.call(fake);

  // Búsqueda exhaustiva de referencia con los mismos criterios.
  const cutDist = p.cutoffRatio * p.width;
  const skip = Math.max(8, Math.ceil(Math.max(4 * p.width, 1.5 * cutDist + 2 * 35) / 35));
  let bestI = -1, bestJ = -1, bestD2 = cutDist * cutDist;
  for (let i = p.padStart; i < x.length - p.padEnd; i++) {
    for (let j = i + skip; j <= x.length - 1 - p.padEnd; j++) {
      const d2 = (x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2;
      if (d2 < bestD2) { bestD2 = d2; bestI = i; bestJ = j; }
    }
  }
  assert.ok(got, 'debe encontrar un corte en el bucle');
  assert.strictEqual(got.i, bestI);
  assert.strictEqual(got.j, bestJ);
  approx(got.dist, Math.sqrt(bestD2), 1e-9);
  assert.ok(got.dist < cutDist);
});

test('cortes de cuello: empalme, lagos en herradura y caída de sinuosidad', () => {
  const sim = new C.MeanderSim(makeParams());
  const x0 = sim.x[0], y0 = sim.y[0], xN = sim.x[sim.n - 1], yN = sim.y[sim.n - 1];
  const events = advance(sim, 300);
  assert.ok(events.length >= 2, 'al menos dos cortes en 150 años: ' + events.length);
  assert.strictEqual(sim.cutoffCount, events.length);
  assert.strictEqual(sim.oxbows.length, events.length);
  for (let k = 0; k < events.length; k++) {
    const e = events[k];
    const ox = sim.oxbows[k];
    assert.strictEqual(e.id, k + 1);
    assert.ok(e.t > 0 && e.t <= sim.t + 1e-9);
    assert.ok(e.loopLength > 4 * sim.params.width, 'bucle suficientemente largo');
    assert.ok(e.neckDist <= sim.params.cutoffRatio * sim.params.width + 1e-6, 'cuello dentro del umbral');
    assert.ok(e.sinuosityAfter < e.sinuosityBefore, 'el corte reduce la sinuosidad');
    assert.strictEqual(ox.x.length, ox.y.length);
    assert.ok(ox.x.length >= 9);
    approx(C.polylineLength(ox.x, ox.y), e.loopLength, 1e-6, 'longitud del lago');
    for (let i = 0; i < ox.x.length; i++) assert.ok(Number.isFinite(ox.x[i]) && Number.isFinite(ox.y[i]));
  }
  // Los extremos anclados no se mueven y el cauce sigue siendo una curva uniforme.
  approx(sim.x[0], x0, 1e-9); approx(sim.y[0], y0, 1e-9);
  approx(sim.x[sim.n - 1], xN, 1e-9); approx(sim.y[sim.n - 1], yN, 1e-9);
  let dmin = Infinity, dmax = 0, dsum = 0;
  for (let i = 1; i < sim.n; i++) {
    const d = Math.hypot(sim.x[i] - sim.x[i - 1], sim.y[i] - sim.y[i - 1]);
    dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); dsum += d;
  }
  approx(dsum / (sim.n - 1), sim.ds, 1.5, 'separación media tras cortes');
  assert.ok(dmin > 0.3 * sim.ds && dmax < 2.2 * sim.ds, 'separación local razonable: ' + dmin + '..' + dmax);
  assert.ok(allFinite(sim));
  // Lagos activos según su edad.
  const expectedActive = sim.oxbows.filter(o => sim.t - o.t < C.OXBOW_WATER_LIFE).length;
  assert.strictEqual(sim.activeOxbows(), expectedActive);
  assert.strictEqual(sim.getStats().activeLakes, expectedActive);
  assert.ok(sim.erodedArea > 0);
  assert.strictEqual(sim.history[sim.history.length - 1].cutoffs, sim.cutoffCount);
  assert.ok(sim.bounds.minY <= Math.min(...sim.y) && sim.bounds.maxY >= Math.max(...sim.y));
});

test('cortes desactivados: sin lagos y sin eliminación de auto-intersecciones', () => {
  const off = new C.MeanderSim(makeParams({ cutoffsEnabled: false }));
  const res = advance(off, 400);
  assert.strictEqual(res.length, 0);
  assert.strictEqual(off.cutoffCount, 0);
  assert.strictEqual(off.oxbows.length, 0);
  assert.strictEqual(off.events.length, 0);
  assert.ok(off.computeSinuosity() > 3.0, 'el cauce se enrolla sin cortes: ' + off.computeSinuosity());
  assert.ok(allFinite(off));
  assert.strictEqual(off.getStats().cutoffDist, 0);
});

test('determinismo tras cortes y sensibilidad a la semilla', () => {
  const p = makeParams();
  const a = new C.MeanderSim(p), b = new C.MeanderSim(p), c = new C.MeanderSim(makeParams({ seed: 19 }));
  const ea = advance(a, 280), eb = advance(b, 280), ec = advance(c, 280);
  assert.strictEqual(a.n, b.n);
  for (let i = 0; i < a.n; i++) {
    approx(a.x[i], b.x[i], 1e-9, 'x idéntica');
    approx(a.y[i], b.y[i], 1e-9, 'y idéntica');
  }
  assert.strictEqual(ea.length, eb.length);
  for (let k = 0; k < ea.length; k++) {
    approx(ea[k].t, eb[k].t, 1e-12);
    approx(ea[k].loopLength, eb[k].loopLength, 1e-9);
  }
  let diff = 0;
  const nMin = Math.min(a.n, c.n);
  for (let i = 0; i < nMin; i++) diff = Math.max(diff, Math.abs(a.x[i] - c.x[i]), Math.abs(a.y[i] - c.y[i]));
  assert.ok(diff > 10 || ea.length !== ec.length, 'otra semilla diverge');
});

test('historial acotado, métricas coherentes y largo plazo estable', () => {
  const sim = new C.MeanderSim(makeParams());
  let lastT = -1, lastArea = -1, lastCuts = -1;
  const steps = 1500;
  for (let i = 0; i < steps; i++) {
    sim.step(sim.params.dt);
    if (i % 97 === 0) {
      const s = sim.getStats();
      assert.ok(s.t >= lastT, 't no decrece');
      assert.ok(s.erodedAreaHa >= lastArea, 'área no decrece');
      assert.ok(s.cutoffs >= lastCuts, 'cortes no decrecen');
      assert.ok(s.sinuosity >= 1 && Number.isFinite(s.sinuosity));
      lastT = s.t; lastArea = s.erodedAreaHa; lastCuts = s.cutoffs;
    }
  }
  assert.ok(sim.history.length <= 1501, 'historial decimado: ' + sim.history.length);
  approx(sim.history[sim.history.length - 1].t, sim.t, 1e-9, 'último punto del historial');
  assert.ok(sim.cutoffCount >= 15, 'varios cortes a lo largo de 750 años: ' + sim.cutoffCount);
  assert.ok(allFinite(sim));
  assert.ok(sim.t > 700 && sim.t < 800);
  // El cauce debe seguir siendo una polilínea sin saltos enormes.
  let maxSeg = 0;
  for (let i = 1; i < sim.n; i++) maxSeg = Math.max(maxSeg, Math.hypot(sim.x[i] - sim.x[i - 1], sim.y[i] - sim.y[i - 1]));
  assert.ok(maxSeg < 2.2 * sim.ds, 'segmento máximo tras largo plazo: ' + maxSeg);
  assert.ok(sim.bounds.minY <= Math.min(...sim.y) && sim.bounds.maxY >= Math.max(...sim.y));
});

test('el cauce no se sale de la región rasterizable en una carrera típica', () => {
  const sim = new C.MeanderSim(makeParams());
  advance(sim, 1000);
  const R = { xMin: -8000, xMax: 20000, yMin: -10000, yMax: 18000 };
  assert.ok(sim.bounds.minX >= R.xMin && sim.bounds.maxX <= R.xMax, 'x dentro del ráster: ' + sim.bounds.minX + '..' + sim.bounds.maxX);
  assert.ok(sim.bounds.minY >= R.yMin && sim.bounds.maxY <= R.yMax, 'y dentro del ráster: ' + sim.bounds.minY + '..' + sim.bounds.maxY);
});

/* ------------------------------------------------------------------------- */

console.log('\n' + passed + ' pruebas superadas, ' + failed + ' fallidas.\n');
process.exit(failed ? 1 : 0);
