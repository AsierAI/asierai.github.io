// Dominio estructural de la Torre Trabecular.
//
// La torre se modela como una celosía tridimensional de doble anillo
// perimetral (anillo exterior + anillo interior) a lo largo de los niveles.
// Sobre esa red de barras candidatas trabaja el optimizador BESO:
//   - anillos horizontales (exterior e interior),
//   - radios / diagonales horizontales entre anillos,
//   - montantes verticales,
//   - diagonales de fachada en ambos planos (exterior e interior),
//   - diagonales radiales entre anillo exterior e interior.
//
// El resultado es un volumen de diseño prismático-hueco (tubo estructural)
// con cientos o miles de barras candidatas.

/**
 * Divide el perímetro de un cuadrado de semilado `half` en `bays` vanos por
 * lado. Devuelve M = 4*bays puntos en sentido antihorario, con su normal
 * exterior asociada (la del lado al que pertenecen).
 */
function squareRing(bays, half) {
  const M = 4 * bays;
  const pts = [];
  for (let s = 0; s < 4; s++) {
    for (let j = 0; j < bays; j++) {
      const t = j / bays;
      let x, z, nx, nz;
      if (s === 0) {
        x = -half + 2 * half * t;
        z = -half;
        nx = 0;
        nz = -1;
      } else if (s === 1) {
        x = half;
        z = -half + 2 * half * t;
        nx = 1;
        nz = 0;
      } else if (s === 2) {
        x = half - 2 * half * t;
        z = half;
        nx = 0;
        nz = 1;
      } else {
        x = -half;
        z = half - 2 * half * t;
        nx = -1;
        nz = 0;
      }
      pts.push({ x, z, nx, nz });
    }
  }
  return pts;
}

export function buildTowerDomain({
  floors = 16,
  bays = 4,
  vdiv = 1,
  halfSize = 0.38,
  innerScale = 0.58,
  storeyHeight = 0.16,
  baseY = 0.06,
} = {}) {
  const fl = Math.max(4, Math.round(floors));
  const by = Math.max(2, Math.round(bays));
  const vd = Math.max(1, Math.round(vdiv));

  const M = 4 * by;
  const levels = fl * vd;          // intervalos verticales
  const totalLevels = levels + 1;  // niveles de nudos
  const innerHalf = halfSize * innerScale;

  const outer = squareRing(by, halfSize);
  const inner = squareRing(by, innerHalf);

  const nodesPerLevel = 2 * M;
  const nodeCount = totalLevels * nodesPerLevel;

  const px = new Float32Array(nodeCount);
  const py = new Float32Array(nodeCount);
  const pz = new Float32Array(nodeCount);

  const levelHeight = storeyHeight / vd;
  const idxO = (level, i) => level * nodesPerLevel + i;
  const idxI = (level, i) => level * nodesPerLevel + M + i;

  for (let level = 0; level < totalLevels; level++) {
    const y = baseY + level * levelHeight;
    for (let i = 0; i < M; i++) {
      const o = idxO(level, i);
      px[o] = outer[i].x;
      py[o] = y;
      pz[o] = outer[i].z;

      const n = idxI(level, i);
      px[n] = inner[i].x;
      py[n] = y;
      pz[n] = inner[i].z;
    }
  }

  // --- Barras candidatas -----------------------------------------------------
  const aList = [];
  const bList = [];
  const kindList = [];

  const addBar = (a, b, kind) => {
    aList.push(a);
    bList.push(b);
    kindList.push(kind);
  };

  for (let level = 0; level < totalLevels; level++) {
    for (let i = 0; i < M; i++) {
      const i1 = (i + 1) % M;

      // Anillos horizontales
      addBar(idxO(level, i), idxO(level, i1), 0);
      addBar(idxI(level, i), idxI(level, i1), 1);

      // Radios entre anillos
      addBar(idxO(level, i), idxI(level, i), 2);

      // Diagonal horizontal en la corona (celda anular)
      addBar(idxO(level, i), idxI(level, i1), 3);
    }
  }

  for (let level = 0; level < levels; level++) {
    for (let i = 0; i < M; i++) {
      const i1 = (i + 1) % M;

      // Montantes verticales
      addBar(idxO(level, i), idxO(level + 1, i), 4);
      addBar(idxI(level, i), idxI(level + 1, i), 5);

      // Diagonales de fachada (cruz de San Andrés) en ambos anillos
      addBar(idxO(level, i), idxO(level + 1, i1), 6);
      addBar(idxO(level, i1), idxO(level + 1, i), 6);
      addBar(idxI(level, i), idxI(level + 1, i1), 7);
      addBar(idxI(level, i1), idxI(level + 1, i), 7);

      // Diagonales radiales entre anillo exterior e interior
      addBar(idxO(level, i), idxI(level + 1, i), 8);
      addBar(idxI(level, i), idxO(level + 1, i), 9);
    }
  }

  const barsCount = aList.length;
  const a = Int32Array.from(aList);
  const b = Int32Array.from(bList);
  const kind = Uint8Array.from(kindList);

  const len = new Float32Array(barsCount);
  const invLen = new Float32Array(barsCount);
  const ux = new Float32Array(barsCount);
  const uy = new Float32Array(barsCount);
  const uz = new Float32Array(barsCount);
  const cx = new Float32Array(barsCount);
  const cy = new Float32Array(barsCount);
  const cz = new Float32Array(barsCount);

  for (let e = 0; e < barsCount; e++) {
    const na = a[e];
    const nb = b[e];
    const dx = px[nb] - px[na];
    const dy = py[nb] - py[na];
    const dz = pz[nb] - pz[na];
    const L = Math.hypot(dx, dy, dz) || 1e-9;
    len[e] = L;
    invLen[e] = 1 / L;
    ux[e] = dx / L;
    uy[e] = dy / L;
    uz[e] = dz / L;
    cx[e] = (px[na] + px[nb]) * 0.5;
    cy[e] = (py[na] + py[nb]) * 0.5;
    cz[e] = (pz[na] + pz[nb]) * 0.5;
  }

  // Nudos de la base (nivel 0: anillo exterior + interior) → apoyos fijos
  const baseNodes = new Int32Array(nodesPerLevel);
  for (let i = 0; i < nodesPerLevel; i++) baseNodes[i] = i;

  // Niveles que corresponden a forjados reales (incluye nivel 0)
  const floorNodeStarts = [];
  for (let f = 0; f <= fl; f++) floorNodeStarts.push(f * vd * nodesPerLevel);

  // Normales exteriores por nudo del anillo exterior
  const outerNx = new Float32Array(M);
  const outerNz = new Float32Array(M);
  for (let i = 0; i < M; i++) {
    outerNx[i] = outer[i].nx;
    outerNz[i] = outer[i].nz;
  }

  // --- Mapas de simetría (espejo X) -----------------------------------------
  const keyOf = (x, y, z) =>
    `${Math.round(x * 10000)},${Math.round(y * 10000)},${Math.round(z * 10000)}`;

  const nodeMap = new Map();
  for (let i = 0; i < nodeCount; i++) {
    nodeMap.set(keyOf(px[i], py[i], pz[i]), i);
  }
  const nodeMirror = new Int32Array(nodeCount);
  for (let i = 0; i < nodeCount; i++) {
    const m = nodeMap.get(keyOf(-px[i], py[i], pz[i]));
    nodeMirror[i] = m === undefined ? i : m;
  }

  const barMap = new Map();
  for (let e = 0; e < barsCount; e++) {
    const lo = Math.min(a[e], b[e]);
    const hi = Math.max(a[e], b[e]);
    barMap.set(lo * 100000 + hi, e);
  }
  const barMirror = new Int32Array(barsCount);
  for (let e = 0; e < barsCount; e++) {
    const ma = nodeMirror[a[e]];
    const mb = nodeMirror[b[e]];
    const lo = Math.min(ma, mb);
    const hi = Math.max(ma, mb);
    const m = barMap.get(lo * 100000 + hi);
    barMirror[e] = m === undefined ? e : m;
  }

  const bayLen = (2 * halfSize) / by;

  return {
    nodeCount,
    barsCount,
    nodes: { x: px, y: py, z: pz },
    bars: { a, b, kind, len, invLen, ux, uy, uz, cx, cy, cz },
    baseNodes,
    floorNodeStarts,
    outerNormals: { x: outerNx, z: outerNz },
    meta: {
      floors: fl,
      bays: by,
      vdiv: vd,
      M,
      levels,
      totalLevels,
      nodesPerLevel,
      halfSize,
      innerHalf,
      storeyHeight,
      levelHeight,
      baseY,
      topY: baseY + fl * storeyHeight,
      height: fl * storeyHeight,
      bayLen,
      nodeMirror,
      barMirror,
    },
  };
}
