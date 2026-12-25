// Física de un cilindro inflable de tela (Verlet + presión interna + aire).
//
//  - Nodos: vértices de la malla. El anillo base está anclado al soplador y el
//    borde superior queda libre (abierto).
//  - Triángulos sólidos: aristas rígidas (restricción de distancia).
//  - Articulaciones: flexión entre vértices opuestos de aristas compartidas.
//  - Presión interna: el tubo está abierto por arriba y por abajo. El aire del
//    soplador empuja la pared hacia fuera: cada triángulo recibe una fuerza
//    normal proporcional a la presión (proporcional al caudal de aire) y a su
//    área.
//  - Chorro ascendente: el aire que sube por dentro empuja la tela hacia arriba.
//  - Baile: fuerzas laterales oscilantes según la altura y el tiempo, como el
//    bamboleo del chorro de aire dentro del muñeco.
//  - No hay memoria de forma ni fuerzas que devuelvan la tela a su sitio: solo
//    inercia, gravedad, restricciones y aire.

const EDGE_STIFFNESS = 1.0;

export class InflatableTube {
  constructor({ positions, triangles, baseRing }) {
    this.initial = new Float32Array(positions);
    this.pos = new Float32Array(positions);
    this.prev = new Float32Array(positions);
    this.triangles = triangles;
    this.count = positions.length / 3;

    this.invMass = new Float32Array(this.count).fill(1);
    this.isAnchor = new Uint8Array(this.count);
    this.anchorIndices = Array.from(baseRing);
    this.baseRing = Array.from(baseRing);
    for (let k = 0; k < baseRing.length; k++) {
      const i = baseRing[k];
      this.isAnchor[i] = 1;
      this.invMass[i] = 0;
    }

    // Altura del anillo base (el tubo está abierto arriba y abajo)
    this.baseY = this.initial[baseRing[0] * 3 + 1];

    // --- Aristas únicas (rígidas) + flexión entre triángulos
    this.bendStiffness = 0.06;
    const edgeMap = new Map();
    const edges = [];
    const cA = [];
    const cB = [];
    const cRest = [];
    const cStiff = [];

    const addConstraint = (a, b, stiffness) => {
      const a3 = a * 3;
      const b3 = b * 3;
      const dx = this.initial[b3] - this.initial[a3];
      const dy = this.initial[b3 + 1] - this.initial[a3 + 1];
      const dz = this.initial[b3 + 2] - this.initial[a3 + 2];
      cA.push(a);
      cB.push(b);
      cRest.push(Math.hypot(dx, dy, dz));
      cStiff.push(stiffness);
    };

    const opposite = new Map();
    const visitEdge = (u, v, w) => {
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      const key = lo * 65536 + hi;
      if (!edgeMap.has(key)) {
        edgeMap.set(key, true);
        edges.push(lo, hi);
        addConstraint(lo, hi, EDGE_STIFFNESS);
      }
      const other = opposite.get(key);
      if (other === undefined) {
        opposite.set(key, w);
      } else {
        addConstraint(other, w, this.bendStiffness);
      }
    };

    for (let t = 0; t < triangles.length; t += 3) {
      const v0 = triangles[t];
      const v1 = triangles[t + 1];
      const v2 = triangles[t + 2];
      visitEdge(v0, v1, v2);
      visitEdge(v1, v2, v0);
      visitEdge(v2, v0, v1);
    }

    this.edges = Uint32Array.from(edges); // pares de índices para dibujar aristas
    this.edgeCount = edges.length / 2;
    this.cA = Int32Array.from(cA);
    this.cB = Int32Array.from(cB);
    this.cRest = Float32Array.from(cRest);
    this.cStiff = Float32Array.from(cStiff);
    this.bendCount = this.cA.length - this.edgeCount;

    // --- Fuerzas y parámetros
    this.forces = new Float32Array(this.count * 3);

    this.gravityY = -3.4;
    this.damping = 0.992;
    this.iterations = 12;
    this.floorY = 0.02;
    this.groundFriction = 0.45;

    // Aire: como el tubo está abierto por arriba, la presión interna es
    // directamente proporcional al caudal del soplador.
    this.pressureK = 5200;     // presión = aire * pressureK (empuje hacia fuera)
    this.maxPressure = 12000;
    this.updraftK = 5.0;       // chorro ascendente por unidad de aire
    this.swayK = 8.0;          // bamboleo lateral por unidad de aire y baile

    this.restHeight = 0.5;
    for (let i = 0; i < this.count; i++) {
      const y = this.initial[i * 3 + 1] - this.baseY;
      if (y > this.restHeight) this.restHeight = y;
    }
  }

  resetPose() {
    this.pos.set(this.initial);
    this.prev.set(this.initial);
    this.forces.fill(0);
  }

  /** Presión interna: fuerza hacia fuera proporcional a presión × área. */
  addPressureForces(pressure) {
    const { pos, triangles, forces } = this;

    for (let t = 0; t < triangles.length; t += 3) {
      const a = triangles[t] * 3;
      const b = triangles[t + 1] * 3;
      const c = triangles[t + 2] * 3;

      const ax = pos[a], ay = pos[a + 1], az = pos[a + 2];
      const bx = pos[b], by = pos[b + 1], bz = pos[b + 2];
      const cx = pos[c], cy = pos[c + 1], cz = pos[c + 2];

      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;

      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (len < 1e-12) continue;

      // Fuerza total = presión × área × normal unitaria; /3 por vértice
      const k = (pressure * 0.5 * len) / (3 * len);
      const fx = nx * k;
      const fy = ny * k;
      const fz = nz * k;

      forces[a] += fx;
      forces[a + 1] += fy;
      forces[a + 2] += fz;
      forces[b] += fx;
      forces[b + 1] += fy;
      forces[b + 2] += fz;
      forces[c] += fx;
      forces[c + 1] += fy;
      forces[c + 2] += fz;
    }
  }

  /** Chorro ascendente + bamboleo lateral del aire. */
  addAirForces(air, time, dance) {
    const { pos, forces, invMass, count, restHeight } = this;
    const up = air * this.updraftK;
    const effectiveAir = Math.min(air, 1.8);
    const swayAmp = this.swayK * dance * effectiveAir;
    const baseY = this.baseY;
    const invH = 1 / Math.max(0.3, restHeight);

    for (let i = 0; i < count; i++) {
      if (invMass[i] === 0) continue;
      const i3 = i * 3;
      const x = pos[i3];
      const y = pos[i3 + 1];
      const z = pos[i3 + 2];

      let h = (y - baseY) * invH;
      h = h < 0 ? 0 : h > 1 ? 1 : h;

      const amp = swayAmp * (0.35 + 0.65 * h);
      const fx = amp * (
        Math.sin(time * 2.4 + y * 2.3 + z * 1.4) +
        0.55 * Math.sin(time * 4.15 + y * 3.9 + 1.7)
      );
      const fz = amp * (
        Math.cos(time * 2.05 + y * 2.1 + x * 1.2) +
        0.55 * Math.cos(time * 3.65 + y * 3.6 + 0.4)
      );

      forces[i3] += fx;
      forces[i3 + 1] += up;
      forces[i3 + 2] += fz;
    }
  }

  /** Un paso de simulación de duración fija dt. */
  step(dt, time, air, dance) {
    const { pos, prev, invMass, count, forces } = this;
    forces.fill(0);

    const airFlow = air > 0 ? air : 0;

    // Presión interna del tubo abierto: proporcional al caudal de aire
    const pressure = Math.min(this.maxPressure, airFlow * this.pressureK);

    if (pressure > 0.01) this.addPressureForces(pressure);
    if (airFlow > 0.001) this.addAirForces(airFlow, time, dance);

    const damping = this.damping;
    const gdt2 = this.gravityY * dt * dt;
    const fdt2 = dt * dt;

    // Integración de Verlet
    for (let i = 0; i < count; i++) {
      if (invMass[i] === 0) continue;
      const i3 = i * 3;
      const x = pos[i3];
      const y = pos[i3 + 1];
      const z = pos[i3 + 2];

      const vx = (x - prev[i3]) * damping;
      const vy = (y - prev[i3 + 1]) * damping;
      const vz = (z - prev[i3 + 2]) * damping;

      prev[i3] = x;
      prev[i3 + 1] = y;
      prev[i3 + 2] = z;

      pos[i3] = x + vx + forces[i3] * fdt2;
      pos[i3 + 1] = y + vy + forces[i3 + 1] * fdt2 + gdt2;
      pos[i3 + 2] = z + vz + forces[i3 + 2] * fdt2;
    }

    // Restricciones + suelo
    for (let it = 0; it < this.iterations; it++) {
      this.solveConstraints();
      this.collideFloor();
    }
  }

  solveConstraints() {
    const { pos, invMass, cA, cB, cRest, cStiff } = this;
    const n = cA.length;

    for (let c = 0; c < n; c++) {
      const a = cA[c];
      const b = cB[c];
      const wa = invMass[a];
      const wb = invMass[b];
      const w = wa + wb;
      if (w === 0) continue;

      const a3 = a * 3;
      const b3 = b * 3;
      const dx = pos[b3] - pos[a3];
      const dy = pos[b3 + 1] - pos[a3 + 1];
      const dz = pos[b3 + 2] - pos[a3 + 2];

      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 === 0) continue;

      const d = Math.sqrt(d2);
      const k = cStiff[c] * (d - cRest[c]) / d;
      const fa = k * (wa / w);
      const fb = k * (wb / w);

      pos[a3] += dx * fa;
      pos[a3 + 1] += dy * fa;
      pos[a3 + 2] += dz * fa;

      pos[b3] -= dx * fb;
      pos[b3 + 1] -= dy * fb;
      pos[b3 + 2] -= dz * fb;
    }
  }

  collideFloor() {
    const { pos, prev, count } = this;
    const floorY = this.floorY;
    const keep = 1 - this.groundFriction;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      if (pos[i3 + 1] < floorY) {
        pos[i3 + 1] = floorY;
        prev[i3] = pos[i3] - (pos[i3] - prev[i3]) * keep;
        prev[i3 + 2] = pos[i3 + 2] - (pos[i3 + 2] - prev[i3 + 2]) * keep;
        prev[i3 + 1] = pos[i3 + 1];
      }
    }
  }
}
