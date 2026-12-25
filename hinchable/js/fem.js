// Análisis por elementos finitos de la celosía 3D de la torre con
// DIAFRAGMAS DE FORJADO RÍGIDOS (modelo de edificio real):
//
//   · Cada forjado es una placa rígida en su plano horizontal: todos los nudos
//     de un nivel comparten dos traslaciones (Hx, Hz) y un giro (Φ) alrededor
//     de Y. Esto reduce drásticamente los grados de libertad y permite que un
//     subconjunto pequeño de barras (15–30 %) sea una estructura rígida.
//   · Cada nudo por encima de la base conserva además su desplazamiento
//     vertical propio.
//   · La base (nivel 0) está empotrada: sin grados de libertad.
//
// Grados de libertad (ndof = levels · (2M + 3)):
//   [0 .. 3·levels)                     → por nivel k=1..levels: Hx, Hz, Φ
//   [3·levels .. 3·levels + nodesSup)   → V vertical de cada nudo sobre la base
//
// Convenio de desplazamientos de un nudo n de coordenadas (x, z):
//   ux = Hx + Φ·z ,  uy = V ,  uz = Hz − Φ·x
//
// Elementos: barras axiles (k = EA/L, con E=A=1). Resolución: gradientes
// conjugados precondicionados (Jacobi) con matriz libre y arranque en caliente.

const FLOOR_WEIGHT = 0.16;

/**
 * Casos de carga en coordenadas generalizadas de diafragma.
 */
export function buildLoadCases(domain, params, options = {}) {
  const meta = domain.meta;
  const { floors, vdiv, levels, M, nodesPerLevel } = meta;
  const nx = domain.nodes.x;
  const nz = domain.nodes.z;

  const ndof = levels * (nodesPerLevel + 3);
  const vBase = 3 * levels;

  const live = Math.max(0, params.live ?? 1);
  const wind = Math.max(0, params.wind ?? 1);
  const windDir = ((params.windDir ?? 0) * Math.PI) / 180;
  const dirx = Math.cos(windDir);
  const dirz = Math.sin(windDir);

  const floorWeight = options.floorWeight ?? FLOOR_WEIGHT;
  const windShearPerFloor = options.windShearPerFloor ?? 0.045;

  // --- Peso propio + sobrecarga ---------------------------------------------
  const gravity = new Float64Array(ndof);
  const perNode = -(live * floorWeight) / nodesPerLevel;
  for (let f = 1; f <= floors; f++) {
    const level = f * vdiv;
    const baseNode = level * nodesPerLevel;
    const startV = vBase + (baseNode - nodesPerLevel);
    for (let k = 0; k < nodesPerLevel; k++) gravity[startV + k] += perNode;
  }

  const cases = [{ name: 'peso', load: gravity, weight: 1 }];

  // --- Viento lateral --------------------------------------------------------
  if (wind > 1e-3) {
    const windLoad = new Float64Array(ndof);
    const baseShear = wind * windShearPerFloor * floors;

    const floorWeights = new Float64Array(floors);
    let sumFw = 0;
    for (let f = 0; f < floors; f++) {
      const r = (f + 1) / floors;
      const w = Math.pow(r, 0.85);
      floorWeights[f] = w;
      sumFw += w;
    }

    const outerNx = domain.outerNormals.x;
    const outerNz = domain.outerNormals.z;
    const nodeWeights = new Float64Array(M);
    let sumNw = 0;
    for (let i = 0; i < M; i++) {
      const w = 0.12 + Math.max(0, outerNx[i] * dirx + outerNz[i] * dirz);
      nodeWeights[i] = w;
      sumNw += w;
    }

    for (let f = 0; f < floors; f++) {
      const F = (baseShear * floorWeights[f]) / sumFw;
      const level = (f + 1) * vdiv;
      const baseNode = level * nodesPerLevel;
      const h = (level - 1) * 3;

      for (let i = 0; i < M; i++) {
        const Fn = (F * nodeWeights[i]) / sumNw;
        const fx = Fn * dirx;
        const fz = Fn * dirz;
        const node = baseNode + i;
        // Fuerzas generalizadas del diafragma: Hx, Hz y momento Φ = z·Fx − x·Fz
        windLoad[h] += fx;
        windLoad[h + 1] += fz;
        windLoad[h + 2] += nz[node] * fx - nx[node] * fz;
      }
    }

    cases.push({ name: 'viento', load: windLoad, weight: 1 });
  }

  return cases;
}

export class TrussSolver {
  constructor(domain) {
    this.domain = domain;
    const meta = domain.meta;
    const nodeCount = domain.nodeCount;
    const nodesPerLevel = meta.nodesPerLevel;
    const levels = meta.levels;

    this.levels = levels;
    this.nodesPerLevel = nodesPerLevel;
    this.vBase = 3 * levels;
    this.ndof = levels * (nodesPerLevel + 3);

    // Mapeo nudo → DOF horizontal (base del trío Hx,Hz,Φ) y vertical
    this.nodeH = new Int32Array(nodeCount).fill(-1);
    this.nodeV = new Int32Array(nodeCount).fill(-1);
    for (let n = nodesPerLevel; n < nodeCount; n++) {
      const level = Math.floor(n / nodesPerLevel);
      this.nodeH[n] = (level - 1) * 3;
      this.nodeV[n] = this.vBase + (n - nodesPerLevel);
    }

    // Vectores de trabajo PCG
    const nd = this.ndof;
    this.r = new Float64Array(nd);
    this.z = new Float64Array(nd);
    this.p = new Float64Array(nd);
    this.Ap = new Float64Array(nd);
    this.x = new Float64Array(nd);
    this.diag = new Float64Array(nd);

    this.prevSolutions = null;
    this.lastCgIterations = 0;

    // Rigidez mínima de suelo (regularización de mecanismos locales)
    this.reg = 2e-3;
  }

  /** y = K x (matriz ensamblada implícitamente sobre las barras activas). */
  matvec(inp, out, activeList) {
    const dom = this.domain;
    const A = dom.bars.a;
    const B = dom.bars.b;
    const ux = dom.bars.ux;
    const uy = dom.bars.uy;
    const uz = dom.bars.uz;
    const kArr = dom.bars.invLen;
    const px = dom.nodes.x;
    const pz = dom.nodes.z;
    const nodeH = this.nodeH;
    const nodeV = this.nodeV;

    out.fill(0);

    for (let li = 0; li < activeList.length; li++) {
      const e = activeList[li];
      const na = A[e];
      const nb = B[e];
      const dx = ux[e];
      const dy = uy[e];
      const dz = uz[e];

      const ha = nodeH[na];
      const hb = nodeH[nb];

      let uax = 0, uay = 0, uaz = 0;
      let ubx = 0, uby = 0, ubz = 0;

      if (ha >= 0) {
        const phi = inp[ha + 2];
        const xa = px[na];
        const za = pz[na];
        uax = inp[ha] + phi * za;
        uaz = inp[ha + 1] - phi * xa;
        uay = inp[nodeV[na]];
      }
      if (hb >= 0) {
        const phi = inp[hb + 2];
        const xb = px[nb];
        const zb = pz[nb];
        ubx = inp[hb] + phi * zb;
        ubz = inp[hb + 1] - phi * xb;
        uby = inp[nodeV[nb]];
      }

      const d = dx * (ubx - uax) + dy * (uby - uay) + dz * (ubz - uaz);
      const f = kArr[e] * d;

      if (ha >= 0) {
        const xa = px[na];
        const za = pz[na];
        const cphi = dx * za - dz * xa;
        out[ha] -= dx * f;
        out[ha + 1] -= dz * f;
        out[ha + 2] -= cphi * f;
        out[nodeV[na]] -= dy * f;
      }
      if (hb >= 0) {
        const xb = px[nb];
        const zb = pz[nb];
        const cphi = dx * zb - dz * xb;
        out[hb] += dx * f;
        out[hb + 1] += dz * f;
        out[hb + 2] += cphi * f;
        out[nodeV[nb]] += dy * f;
      }
    }

    const reg = this.reg;
    if (reg > 0) {
      for (let i = 0; i < this.ndof; i++) out[i] += reg * inp[i];
    }
  }

  /** Gradientes conjugados precondicionados (Jacobi). x puede venir caliente. */
  solveCase(load, activeList, diag, tol, maxIter) {
    const n = this.ndof;
    const r = this.r;
    const z = this.z;
    const p = this.p;
    const Ap = this.Ap;
    const x = this.x;

    this.matvec(x, Ap, activeList);

    let bnorm = 0;
    let rnorm = 0;
    for (let i = 0; i < n; i++) {
      const bi = load[i];
      const ri = bi - Ap[i];
      r[i] = ri;
      bnorm += bi * bi;
      rnorm += ri * ri;
    }

    if (bnorm <= 1e-30) {
      x.fill(0);
      return 0;
    }

    const bnormSqrt = Math.sqrt(bnorm);
    let rz = 0;

    if (rnorm > tol * tol * bnorm) {
      for (let i = 0; i < n; i++) {
        const zi = r[i] / Math.max(diag[i], 1e-14);
        z[i] = zi;
        p[i] = zi;
        rz += r[i] * zi;
      }
    } else {
      return 0;
    }

    let it = 0;
    for (; it < maxIter; it++) {
      this.matvec(p, Ap, activeList);

      let pAp = 0;
      for (let i = 0; i < n; i++) pAp += p[i] * Ap[i];
      if (pAp <= 1e-30) break;

      const alpha = rz / pAp;
      let rnew = 0;
      for (let i = 0; i < n; i++) {
        x[i] += alpha * p[i];
        r[i] -= alpha * Ap[i];
        rnew += r[i] * r[i];
      }

      if (Math.sqrt(rnew) <= tol * bnormSqrt) {
        it++;
        break;
      }

      let rzNew = 0;
      for (let i = 0; i < n; i++) {
        const zi = r[i] / Math.max(diag[i], 1e-14);
        z[i] = zi;
        rzNew += r[i] * zi;
      }

      if (Math.abs(rz) < 1e-30) break;
      const beta = rzNew / rz;
      for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
      rz = rzNew;
    }

    return it;
  }

  /**
   * Resuelve todos los casos de carga y devuelve sensibilidades, axiles y
   * métricas. `active` es Uint8Array por barra.
   */
  solve(active, cases, tol = 1e-3, maxIter = 400) {
    const dom = this.domain;
    const meta = dom.meta;
    const nBars = dom.barsCount;
    const ndof = this.ndof;
    const A = dom.bars.a;
    const B = dom.bars.b;
    const ux = dom.bars.ux;
    const uy = dom.bars.uy;
    const uz = dom.bars.uz;
    const invLen = dom.bars.invLen;
    const px = dom.nodes.x;
    const pz = dom.nodes.z;
    const nodeH = this.nodeH;
    const nodeV = this.nodeV;

    // 1) Lista de barras activas
    let activeCount = 0;
    for (let e = 0; e < nBars; e++) if (active[e]) activeCount++;
    let activeIdx = this._activeIdx;
    if (!activeIdx || activeIdx.length < Math.max(64, activeCount * 2)) {
      activeIdx = this._activeIdx = new Int32Array(Math.max(64, activeCount * 2));
    }
    let ac = 0;
    for (let e = 0; e < nBars; e++) if (active[e]) activeIdx[ac++] = e;
    const activeList = activeIdx.subarray(0, ac);

    // 2) Diagonal de K para el precondicionador
    const diag = this.diag;
    diag.fill(0);
    for (let li = 0; li < ac; li++) {
      const e = activeList[li];
      const na = A[e];
      const nb = B[e];
      const k = invLen[e];
      const dx = ux[e];
      const dy = uy[e];
      const dz = uz[e];
      const ha = nodeH[na];
      const hb = nodeH[nb];

      if (ha >= 0) {
        const xa = px[na];
        const za = pz[na];
        const cphi = dx * za - dz * xa;
        diag[ha] += k * dx * dx;
        diag[ha + 1] += k * dz * dz;
        diag[ha + 2] += k * cphi * cphi;
        diag[nodeV[na]] += k * dy * dy;
      }
      if (hb >= 0) {
        const xb = px[nb];
        const zb = pz[nb];
        const cphi = dx * zb - dz * xb;
        diag[hb] += k * dx * dx;
        diag[hb + 1] += k * dz * dz;
        diag[hb + 2] += k * cphi * cphi;
        diag[nodeV[nb]] += k * dy * dy;
      }
    }
    if (this.reg > 0) {
      for (let i = 0; i < ndof; i++) diag[i] += this.reg;
    }

    // 3) Resolver casos y acumular
    const sens = new Float32Array(nBars);
    const signedAxial = new Float32Array(nBars);
    const axialSq = new Float32Array(nBars);
    let compliance = 0;
    let topDrift = 0;
    let cgTotal = 0;

    const topH = (meta.levels - 1) * 3;

    for (let ci = 0; ci < cases.length; ci++) {
      const c = cases[ci];
      const w = c.weight ?? 1;
      const x = this.x;

      if (this.prevSolutions && this.prevSolutions[ci]) x.set(this.prevSolutions[ci]);
      else x.fill(0);

      const its = this.solveCase(c.load, activeList, diag, tol, maxIter);
      cgTotal += its;

      if (!this.prevSolutions || this.prevSolutions.length !== cases.length) {
        this.prevSolutions = cases.map(() => new Float64Array(ndof));
      }
      this.prevSolutions[ci].set(x);

      // --- Sensibilidad y axil de TODAS las barras (energía virtual en las
      //     inactivas) ---------------------------------------------------------
      for (let e = 0; e < nBars; e++) {
        const na = A[e];
        const nb = B[e];
        const ha = nodeH[na];
        const hb = nodeH[nb];

        let uax = 0, uay = 0, uaz = 0;
        let ubx = 0, uby = 0, ubz = 0;

        if (ha >= 0) {
          const phi = x[ha + 2];
          const xa = px[na];
          const za = pz[na];
          uax = x[ha] + phi * za;
          uaz = x[ha + 1] - phi * xa;
          uay = x[nodeV[na]];
        }
        if (hb >= 0) {
          const phi = x[hb + 2];
          const xb = px[nb];
          const zb = pz[nb];
          ubx = x[hb] + phi * zb;
          ubz = x[hb + 1] - phi * xb;
          uby = x[nodeV[nb]];
        }

        const d = ux[e] * (ubx - uax) + uy[e] * (uby - uay) + uz[e] * (ubz - uaz);
        const strain = d * invLen[e];
        const e2 = strain * strain;
        sens[e] += w * 0.5 * e2;
        axialSq[e] += w * e2;
        if (ci === 0) signedAxial[e] = strain;
      }

      // --- Cumplimiento --------------------------------------------------------
      let comp = 0;
      for (let i = 0; i < ndof; i++) comp += c.load[i] * x[i];
      compliance += w * Math.abs(comp);

      // --- Deriva de coronación (máxima en el anillo exterior superior) --------
      if (c.name === 'viento') {
        const Hx = x[topH];
        const Hz = x[topH + 1];
        const Phi = x[topH + 2];
        const topLevel = meta.levels;
        const base = topLevel * meta.nodesPerLevel;
        for (let i = 0; i < meta.M; i++) {
          const node = base + i;
          const dux = Hx + Phi * pz[node];
          const duz = Hz - Phi * px[node];
          const d = Math.hypot(dux, duz);
          if (d > topDrift) topDrift = d;
        }
      }
    }

    const axialMag = new Float32Array(nBars);
    let maxAxial = 0;
    for (let e = 0; e < nBars; e++) {
      const m = Math.sqrt(axialSq[e]);
      axialMag[e] = m;
      if (active[e] && m > maxAxial) maxAxial = m;
    }

    this.lastCgIterations = cgTotal;

    return {
      sens,
      signedAxial,
      axialMag,
      compliance,
      topDrift,
      maxAxial,
      activeCount: ac,
      cgIterations: cgTotal,
      solutions: this.prevSolutions,
    };
  }
}
