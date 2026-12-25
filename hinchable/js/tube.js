// Geometría de un tubo inflable abierto por arriba y por abajo:
//  - pared cilíndrica vertical de tela, sin tapa ni cúpula,
//  - el anillo inferior se une al soplador y queda anclado,
//  - el borde superior queda libre (el aire sale por ahí).
//
// Los triángulos se generan con orientación hacia fuera para que la presión
// interna empuje correctamente.

export const TUBE_BASE_Y = 0.07;

export function createTubeGeometry({ radius = 0.32, height = 2.7, density = 1.0 } = {}) {
  const R = Math.max(0.06, radius);
  const H = Math.max(0.6, height);

  const Nu = Math.min(48, Math.max(12, Math.round(24 * density)));
  const Nrows = Math.min(30, Math.max(6, Math.round(16 * density)));

  const positions = new Float32Array((Nrows + 1) * Nu * 3);

  for (let j = 0; j <= Nrows; j++) {
    const y = TUBE_BASE_Y + (j / Nrows) * H;
    for (let i = 0; i < Nu; i++) {
      const angle = (i / Nu) * Math.PI * 2;
      const o = (j * Nu + i) * 3;
      positions[o] = R * Math.cos(angle);
      positions[o + 1] = y;
      positions[o + 2] = R * Math.sin(angle);
    }
  }

  const triangles = [];
  const triCells = [];

  for (let j = 0; j < Nrows; j++) {
    for (let i = 0; i < Nu; i++) {
      const i1 = (i + 1) % Nu;
      const a0 = j * Nu + i;
      const a1 = j * Nu + i1;
      const b0 = (j + 1) * Nu + i;
      const b1 = (j + 1) * Nu + i1;

      triangles.push(a0, b0, b1);
      triCells.push(i, j);
      triangles.push(a0, b1, a1);
      triCells.push(i, j);
    }
  }

  // Anillo base (anclajes al soplador), en orden angular
  const baseRing = new Uint32Array(Nu);
  for (let i = 0; i < Nu; i++) baseRing[i] = i;

  // Asegurar que las normales apuntan hacia fuera (radialmente)
  {
    const o = 0;
    const a0 = triangles[o] * 3;
    const b0 = triangles[o + 1] * 3;
    const b1 = triangles[o + 2] * 3;
    const e1x = positions[b0] - positions[a0];
    const e1y = positions[b0 + 1] - positions[a0 + 1];
    const e1z = positions[b0 + 2] - positions[a0 + 2];
    const e2x = positions[b1] - positions[a0];
    const e2y = positions[b1 + 1] - positions[a0 + 1];
    const e2z = positions[b1 + 2] - positions[a0 + 2];
    const nx = e1y * e2z - e1z * e2y;
    const nz = e1x * e2y - e1y * e2x;
    const cx = (positions[a0] + positions[b0] + positions[b1]) / 3;
    const cz = (positions[a0 + 2] + positions[b0 + 2] + positions[b1 + 2]) / 3;
    if (nx * cx + nz * cz < 0) {
      for (let t = 0; t < triangles.length; t += 3) {
        const tmp = triangles[t + 1];
        triangles[t + 1] = triangles[t + 2];
        triangles[t + 2] = tmp;
      }
    }
  }

  return {
    positions,
    triangles: Uint32Array.from(triangles),
    triCells: Uint16Array.from(triCells),
    baseRing,
    rings: Nrows + 1,
    grid: { around: Nu, profile: Nrows },
    baseY: TUBE_BASE_Y,
    radius: R,
    height: H,
  };
}
