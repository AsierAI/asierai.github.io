// Optimizador BESO (Bi-directional Evolutionary Structural Optimization)
// para la celosía de la torre.
//
// En cada iteración:
//   1. El solver FEM devuelve la densidad de energía de deformación de cada
//      barra (sensibilidad), sumada y ponderada sobre los casos de carga.
//   2. Se filtra espacialmente (radio mínimo de miembro) para evitar
//      microestructuras y dispersión.
//   3. Se reduce gradualmente el volumen activo hasta la fracción objetivo:
//      salen las barras de menor sensibilidad y pueden entrar (re-activarse)
//      barras inactivas de alta sensibilidad próximas a la estructura activa.

import { buildLoadCases } from './fem.js';

/**
 * Grafo de filtro espacial entre centros de barras.
 * Se construye una sola vez por dominio con una rejilla hash.
 */
function buildFilterGraph(domain, radius) {
  const n = domain.barsCount;
  const cx = domain.bars.cx;
  const cy = domain.bars.cy;
  const cz = domain.bars.cz;
  const r = Math.max(radius, 1e-4);
  const r2 = r * r;
  const inv = 1 / r;
  const keyOf = (ix, iy, iz) => ix + 512 + (iy + 512) * 1024 + (iz + 512) * 1048576;

  const buckets = new Map();
  for (let i = 0; i < n; i++) {
    const ix = Math.floor(cx[i] * inv);
    const iy = Math.floor(cy[i] * inv);
    const iz = Math.floor(cz[i] * inv);
    const key = keyOf(ix, iy, iz);
    let arr = buckets.get(key);
    if (!arr) {
      arr = [];
      buckets.set(key, arr);
    }
    arr.push(i);
  }

  const lists = new Array(n);
  for (let i = 0; i < n; i++) lists[i] = [i, 1];

  for (let i = 0; i < n; i++) {
    const ix = Math.floor(cx[i] * inv);
    const iy = Math.floor(cy[i] * inv);
    const iz = Math.floor(cz[i] * inv);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = buckets.get(keyOf(ix + dx, iy + dy, iz + dz));
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const j = arr[k];
            if (j <= i) continue;
            const ddx = cx[j] - cx[i];
            const ddy = cy[j] - cy[i];
            const ddz = cz[j] - cz[i];
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (d2 < r2) {
              let w = 1 - Math.sqrt(d2) / r;
              if (w < 1e-4) w = 1e-4;
              lists[i].push(j, w);
              lists[j].push(i, w);
            }
          }
        }
      }
    }
  }

  const offsets = new Int32Array(n + 1);
  let total = 0;
  for (let i = 0; i < n; i++) {
    offsets[i] = total;
    total += lists[i].length / 2;
  }
  offsets[n] = total;

  const indices = new Int32Array(total);
  const weights = new Float32Array(total);
  const denom = new Float32Array(n);

  let p = 0;
  for (let i = 0; i < n; i++) {
    const list = lists[i];
    let sum = 0;
    for (let k = 0; k < list.length; k += 2) {
      indices[p] = list[k];
      weights[p] = list[k + 1];
      sum += list[k + 1];
      p++;
    }
    denom[i] = sum;
  }

  return { offsets, indices, weights, denom };
}

export class BesoTower {
  constructor(domain, solver, params, cases = null) {
    this.domain = domain;
    this.solver = solver;
    this.params = params;
    this.cases = cases || buildLoadCases(domain, params);

    this.nBars = domain.barsCount;
    this.totalVolume = 0;
    for (let e = 0; e < this.nBars; e++) this.totalVolume += domain.bars.len[e];

    const target = Math.min(0.9, Math.max(0.02, params.material));
    this.target = target;
    this.stepFrac = 0.025;
    this.holdIters = 5;
    this.reduceIters = Math.max(8, Math.ceil((1 - target) / this.stepFrac));
    this.maxIter = this.reduceIters + this.holdIters;

    this.filterRadius = params.filter * domain.meta.bayLen;
    this.filterGraph = buildFilterGraph(domain, this.filterRadius);
    this.barMirror = domain.meta.barMirror;
    this.symmetry = !!params.symmetry;

    this.active = new Uint8Array(this.nBars);
    this.nextActive = new Uint8Array(this.nBars);
    this.nodeAlive = new Uint8Array(domain.nodeCount);
    this.sensFilt = new Float32Array(this.nBars);

    this.iter = 0;
    this.finished = false;
    this.explanation = '';
    this.stallCount = 0;
    this.lastToggles = 0;

    this.reset();
  }

  reset() {
    this.active.fill(1);
    this.iter = 0;
    this.finished = false;
    this.explanation = 'ready';
    this.stallCount = 0;
    this.lastToggles = 0;
    this.solver.prevSolutions = null;
    this.solveAndAnalyze();
    this.initialCompliance = Math.max(1e-12, this.last.compliance);
    this.pendingRemove = 0;
    this.pendingAdd = 0;
    this.reactivationCount = 0;
    this.updates = 0;
  }

  solveAndAnalyze() {
    const sol = this.solver.solve(this.active, this.cases);
    this.last = sol;
    this.sensFilt = this.filterSensitivities(sol.sens);

    let vol = 0;
    for (let e = 0; e < this.nBars; e++) if (this.active[e]) vol += this.domain.bars.len[e];
    this.activeVol = vol;
  }

  filterSensitivities(raw) {
    const { offsets, indices, weights, denom } = this.filterGraph;
    const out = new Float32Array(this.nBars);

    for (let i = 0; i < this.nBars; i++) {
      let sum = 0;
      for (let k = offsets[i]; k < offsets[i + 1]; k++) {
        sum += weights[k] * raw[indices[k]];
      }
      out[i] = sum / denom[i];
    }

    if (this.symmetry) {
      const m = this.barMirror;
      for (let i = 0; i < this.nBars; i++) {
        const j = m[i];
        if (j > i) {
          const v = 0.5 * (out[i] + out[j]);
          out[i] = v;
          out[j] = v;
        }
      }
    }

    return out;
  }

  /** Una iteración BESO. Devuelve { finished, toggles, iteration, maxIter }. */
  step() {
    if (this.finished) return { finished: true, toggles: 0, iteration: this.iter, maxIter: this.maxIter };

    const nextIter = this.iter + 1;
    const reduction = Math.min(1, nextIter / this.reduceIters);
    const targetFrac = 1 - (1 - this.target) * reduction;

    const info = this.applyUpdate(targetFrac);

    this.iter = nextIter;
    this.lastToggles = info.toggles;
    this.updates++;

    this.solveAndAnalyze();

    if (reduction >= 1) {
      const tiny = info.toggles <= Math.max(2, Math.floor(0.0025 * this.nBars));
      if (tiny) this.stallCount++;
      else this.stallCount = 0;
    }

    if (this.iter >= this.maxIter) {
      this.finished = true;
      this.explanation = 'max-iterations';
    } else if (reduction >= 1 && this.stallCount >= 2) {
      this.finished = true;
      this.explanation = 'stable';
    }

    return {
      finished: this.finished,
      toggles: info.toggles,
      iteration: this.iter,
      maxIter: this.maxIter,
    };
  }

  applyUpdate(targetFrac) {
    const { domain, active, nextActive, sensFilt: sens, nodeAlive } = this;
    const n = this.nBars;
    const len = domain.bars.len;
    const A = domain.bars.a;
    const B = domain.bars.b;
    const goal = targetFrac * this.totalVolume;

    // 1) Activas ordenadas de mayor a menor sensibilidad
    const act = [];
    for (let e = 0; e < n; e++) if (active[e]) act.push(e);
    act.sort((x, y) => sens[y] - sens[x] || x - y);

    nextActive.fill(0);
    let vol = 0;
    let cut = act.length;

    for (let k = 0; k < act.length; k++) {
      const e = act[k];
      if (k > 0 && vol + len[e] > goal + 1e-12) {
        cut = k;
        break;
      }
      nextActive[e] = 1;
      vol += len[e];
    }

    let threshold = 0;
    if (cut < act.length) threshold = sens[act[cut]];
    else if (act.length) threshold = sens[act[act.length - 1]];

    // 2) Nudos conectados a la estructura conservada
    nodeAlive.fill(0);
    for (let e = 0; e < n; e++) {
      if (nextActive[e]) {
        nodeAlive[A[e]] = 1;
        nodeAlive[B[e]] = 1;
      }
    }

    // 3) Candidatas inactivas de alta sensibilidad junto a la estructura
    const thAdd = threshold > 0 ? threshold * 1.05 : 0;
    const cand = [];
    for (let e = 0; e < n; e++) {
      if (active[e]) continue;
      if (sens[e] > thAdd && (nodeAlive[A[e]] || nodeAlive[B[e]])) {
        cand.push(e);
      }
    }
    cand.sort((x, y) => sens[y] - sens[x] || x - y);

    for (let k = 0; k < cand.length; k++) {
      const e = cand[k];
      nextActive[e] = 1;
      vol += len[e];
    }

    // 4) Si nos pasamos del volumen objetivo, recortamos las de menor
    //    sensibilidad (las candidatas de alta sensibilidad pueden sustituir a
    //    activas de baja sensibilidad)
    if (vol > goal * 1.0005) {
      const pool = [];
      for (let e = 0; e < n; e++) if (nextActive[e]) pool.push(e);
      pool.sort((x, y) => sens[x] - sens[y] || x - y);

      for (let k = 0; k < pool.length && vol > goal; k++) {
        const e = pool[k];
        nextActive[e] = 0;
        vol -= len[e];
        this.pendingRemove++;
      }
    }

    // 5) Aplicar y contar cambios
    let toggles = 0;
    for (let e = 0; e < n; e++) {
      if (active[e] !== nextActive[e]) {
        toggles++;
        if (nextActive[e]) this.reactivationCount++;
      }
      active[e] = nextActive[e];
    }

    return { toggles, volume: vol, goal };
  }
}
