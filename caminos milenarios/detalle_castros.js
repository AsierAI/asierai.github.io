/* detalle_castros.js — modelo 3D de detalle de un castro (MDE LiDAR 1 m, halo 2,5 m,
   murallas trazadas, ortofoto y capas de puntos LiDAR) reutilizable por los visores
   independientes (intxur/, murumendi/) y por el visor regional integrado (terrain3d.js).

   Marco local: origen en el centro del MDE, x = este, z = sur (m), y = cota relativa a
   meta.z_base (m). El llamador coloca/escala `group` (en los visores sueltos, directo en
   escena; en el integrado, dentro de un grupo a escala 1/1000 en coordenadas kilómetro
   del relieve regional). */

import * as THREE from 'three';

/* Origen del mundo regional (km 0,0 del relieve de Caminos milenarios): centro del ámbito recortado
   a Gipuzkoa (bounds UTM [532200, 4749250]–[603250, 4805450], ver scripts/build_data.py). */
export const REGION_UTM = { x0: 567725.0, z0: 4777350.0 };

/* Celda de la malla regional (km): 50 m (antes 221 m). Se usa para el margen de la huella del halo. */
const REGIONAL_CELL_KM = 0.05;

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/* ---------- huella del halo en el relieve regional ----------
   El relieve regional (malla ~220 m, suavizada) puede quedar por encima del MDE real
   (hasta ~63 m en Intxur y ~50 m en Murumendi). Para que no asome a través del parche
   detallado, dentro de la huella del halo se hunde el relieve regional `sink` metros;
   el halo se deforma en su borde para empalmar con el relieve regional ya hundido. */
export function makeHaloFootprint(meta, haloMeta, sink = 90) {
  const [cx, cy] = meta.center_utm;
  const halfX = (haloMeta.xmax - haloMeta.xmin) / 2;
  const halfZ = (haloMeta.ymax - haloMeta.ymin) / 2;
  return {
    centerUtm: [cx, cy],
    haloCenterUtm: [(haloMeta.xmin + haloMeta.xmax) / 2, (haloMeta.ymin + haloMeta.ymax) / 2],
    halfX,
    halfZ,
    halfMin: Math.min(halfX, halfZ),
    sink
  };
}

/** Máscara de hundimiento: 1 dentro de la huella del halo, con la rampa de vuelta a la cota real
 *  terminando ~1 celda regional ANTES del borde del halo. Así el relieve regional queda intacto
 *  fuera del halo (no hay foso ni zona difuminada alrededor) y la rampa queda oculta bajo el halo. */
export function footprintMask(fp, utmX, utmY) {
  if (!fp) return 0;
  const [hcx, hcy] = fp.haloCenterUtm || [0, 0];
  const q = Math.max(Math.abs(utmX - hcx) / fp.halfX, Math.abs(utmY - hcy) / fp.halfZ);
  const margin = (1.0 * REGIONAL_CELL_KM * 1000) / fp.halfMin;   // borde del halo menos 1 celda
  const ramp = (1.6 * REGIONAL_CELL_KM * 1000) / fp.halfMin;
  return 1 - smoothstep((q - (1 - margin - ramp)) / ramp);
}

export function footprintDisplacement(fp, utmX, utmY) {
  if (!fp) return 0;
  return fp.sink * footprintMask(fp, utmX, utmY);
}

/* ---------- estilos de murallas (solo morfología) ---------- */
const WALL_STYLE = { width: 3.5, top: 2.6, rise: 3.0, sink: 1.2, palisade: 1.45, plank: 0.24, step: 0.30 };
const EMP_STYLE = { height: 1.15, plank: 0.20, step: 0.26, sink: 0.35 };
const FOSO_STYLE = { width: 5.0, lift: 0.25 };
const STONE_COL = [1.0, 0.99, 0.95], CORE_COL = [0.80, 0.70, 0.55];
const WOOD_COLS = [[0.64, 0.49, 0.32], [0.52, 0.40, 0.26], [0.72, 0.58, 0.38], [0.58, 0.45, 0.30], [0.47, 0.37, 0.26]];
const POST_COL = [0.40, 0.29, 0.18];
const LAYER_RGB = { suelo: [214, 178, 104], arboles: [47, 122, 58] };
const LOWVEG_RGB = { 3: [156, 207, 106], 4: [95, 168, 79] };
const POINT_LAYERS = ['suelo', 'hierba', 'arboles'];

function rng32(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function applyFeatherShader(material) {
  material.transparent = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFade;\nvarying float vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = aFade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vFade;');
  };
  material.customProgramCacheKey = () => 'castro-feather-fade';
}

/* Cinta de caminos: fundido alfa hacia el borde del halo + ancho variable con la distancia de
   cámara (se estrecha al acercarse). `uWidthScale` escala la cinta respecto a su eje (aCenter). */
function applyRouteShader(material, uniforms) {
  material.transparent = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWidthScale = uniforms.widthScale;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFade;\nattribute vec2 aCenter;\nvarying float vFade;\nuniform float uWidthScale;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vFade = aFade;\n  transformed.x = aCenter.x + (transformed.x - aCenter.x) * uWidthScale;\n  transformed.z = aCenter.y + (transformed.z - aCenter.y) * uWidthScale;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= vFade;');
  };
  material.customProgramCacheKey = () => 'castro-route-scale';
}

/**
 * Construye el modelo de detalle de un castro.
 * opts: {
 *   baseUrl, files:{dtmJson,dtmBin,walls,lazJson,lazBin,ortho,haloJson?,haloBin?},
 *   renderer, integrated=false, labels=null, footprint=null,
 *   regionalHeightMeters=null, onProgress, onError, onUpdate,
 *   preloaded:{meta?, haloMeta?}
 * }
 */
export async function createDetalleModel(opts) {
  const {
    baseUrl = './data/',
    files = {},
    renderer,
    integrated = false,
    labels = null,
    footprint = null,
    regionalHeightMeters = null,
    regionalColorAt = null,      // (utmX, utmY, out[3]) → bool: albedo lineal del relieve regional
    onProgress = () => {},
    onError = () => {},
    onUpdate = () => {},
    preloaded = {},
    routes = null,            // polilíneas [x_km, z_km] del relieve regional (capa de caminos)
    initialState = null,      // capas activas al abrir (p. ej. { mde:true, murallas:true, suelo:true, ... })
    initialRgb = null         // color RGB por capa LiDAR al abrir
  } = opts;
  const url = (name) => (baseUrl.endsWith('/') ? baseUrl + name : baseUrl + '/' + name);
  const fetchJson = async (name, given) => given || (await (await fetch(url(name))).json());

  const state = { mde: true, orto: false, murallas: true, etiquetas: false, suelo: false, hierba: false, arboles: false, ...(initialState || {}) };
  const rgbMode = { suelo: false, hierba: false, arboles: false, ...(initialRgb || {}) };
  for (const id of POINT_LAYERS) if (rgbMode[id]) state[id] = true;

  const group = new THREE.Group();
  group.name = 'detalle-castro';

  let meta = null, haloMeta = null, haloQ = null, haloGridY = null;
  let dtmQ = null;
  let routesLayer = null, routesVisible = true;
  let terrain = null, terrainMat = null, orthoMat = null, orthoTex = null;
  let haloMesh = null, haloMat = null;
  let wallsGroup = null, labelsGroup = null;
  let stoneMat = null, woodMat = null, fosoMat = null;
  let wallStats = null, dtmStats = null, lazStats = null;
  let lazLoading = null, orthoLoading = null;
  let fadeValue = 1;
  let haloColorUpdater = null, mdeColorUpdater = null;
  const routeUniforms = { widthScale: { value: 1 } };
  const pointLayers = { suelo: null, hierba: null, arboles: null };
  const fadeMats = [];

  /* ---------- cota del MDE 1 m (relativa a z_base), bilineal ---------- */
  function heightAt(x, z) {
    const { cols, rows, cell, z_scale } = meta;
    const half = cols * cell / 2;
    const cc = (x + half) / cell - 0.5, rr = (z + half) / cell - 0.5;
    const c0 = Math.min(cols - 2, Math.max(0, Math.floor(cc))), r0 = Math.min(rows - 2, Math.max(0, Math.floor(rr)));
    const fc = Math.min(1, Math.max(0, cc - c0)), fr = Math.min(1, Math.max(0, rr - r0));
    const i = r0 * cols + c0;
    const qv = dtmQ[i] * (1 - fc) * (1 - fr) + dtmQ[i + 1] * fc * (1 - fr) + dtmQ[i + cols] * (1 - fc) * fr + dtmQ[i + cols + 1] * fc * fr;
    return qv * z_scale;
  }

  /* cota del halo (relativa a z_base del MDE), bilineal, en coordenadas locales del MDE */
  function haloRelAt(x, z) {
    if (!haloQ) return null;
    const hcell = haloMeta.cell;
    const utmX = meta.center_utm[0] + x;
    const utmY = meta.center_utm[1] - z;
    const cc = (utmX - haloMeta.xmin) / hcell - 0.5;
    const rr = (haloMeta.ymax - utmY) / hcell - 0.5;
    const c0 = Math.min(haloMeta.cols - 2, Math.max(0, Math.floor(cc)));
    const r0 = Math.min(haloMeta.rows - 2, Math.max(0, Math.floor(rr)));
    const fc = Math.min(1, Math.max(0, cc - c0)), fr = Math.min(1, Math.max(0, rr - r0));
    const i = r0 * haloMeta.cols + c0;
    const qv = haloQ[i] * (1 - fc) * (1 - fr) + haloQ[i + 1] * fc * (1 - fr) + haloQ[i + haloMeta.cols] * (1 - fc) * fr + haloQ[i + haloMeta.cols + 1] * fc * fr;
    return haloMeta.z_base + qv * haloMeta.z_scale - meta.z_base;
  }

  /* ---------- capa: halo 2,5 m (MDE intermedio desde todos los LAZ) ---------- */
  async function buildHalo() {
    if (!haloMeta || !haloQ) return;
    const { cols, rows, cell, xmin, xmax, ymin, ymax, z_base, z_scale } = haloMeta;
    const [cx, cy] = meta.center_utm;
    const zBase = meta.z_base;
    const zmin = meta.z_min, zmax = meta.z_max;
    const halfX = (xmax - xmin) / 2, halfZ = (ymax - ymin) / 2;
    const halfMin = Math.min(halfX, halfZ);
    const hcx = (xmin + xmax) / 2 - cx;             // centro del halo en coords locales del MDE
    const hcz = cy - (haloMeta.ymin + haloMeta.ymax) / 2;
    const detailHalf = meta.cols * meta.cell / 2;
    const featherInner = detailHalf - 45;
    const innerWarp = Math.max(detailHalf + 10, halfMin * 0.62);
    const HALO_SINK = 26;                            // el halo se hunde bajo el MDE 1 m (nunca asoma)
    const sinkEnd = featherInner - 8;
    const sinkStart = sinkEnd - 60;

    const pos = new Float32Array(cols * rows * 3);
    const col = new Float32Array(cols * rows * 3);
    const aFade = new Float32Array(cols * rows);
    const gridY = new Float32Array(cols * rows);   // altura dibujada del halo (rel. a z_base) para drapear capas
    const rgb = [0, 0, 0];
    const useRegionColor = typeof regionalColorAt === 'function';
    for (let r = 0; r < rows; r++) {
      const utmY = ymax - (r + 0.5) * cell;
      const z = cy - utmY;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const utmX = xmin + (c + 0.5) * cell;
        const x = utmX - cx;
        const elev = z_base + haloQ[i] * z_scale;
        let y = elev - zBase;
        const d = Math.max(Math.abs(x - hcx), Math.abs(z - hcz));
        const sink = HALO_SINK * (1 - smoothstep((d - sinkStart) / (sinkEnd - sinkStart)));
        if (d > innerWarp && regionalHeightMeters) {
          const w = smoothstep((d - innerWarp) / (halfMin - innerWarp));
          const regRel = regionalHeightMeters(utmX, utmY) - zBase;
          y = (y - sink) * (1 - w) + regRel * w;
        } else {
          y -= sink;
        }
        pos[i * 3] = x;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = z;
        gridY[i] = y;
        if (useRegionColor && regionalColorAt(utmX, utmY, rgb)) {
          col[i * 3] = rgb[0]; col[i * 3 + 1] = rgb[1]; col[i * 3 + 2] = rgb[2];
        } else {
          const t = clamp((elev - zmin) / Math.max(1e-6, zmax - zmin), 0, 1);
          col[i * 3] = 0.30 + 0.48 * t;
          col[i * 3 + 1] = 0.34 + 0.44 * t;
          col[i * 3 + 2] = 0.30 + 0.40 * t;
        }
        // Halo opaco hasta su borde (sin aureola difuminada): el empalme con el relieve regional
        // es geométrico (warp a la cota regional en el anillo exterior), no por transparencia.
        aFade[i] = 1;
      }
    }
    const idx = new Uint32Array((cols - 1) * (rows - 1) * 6);
    let k = 0;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, dd = a + cols, e = dd + 1;
      idx[k++] = a; idx[k++] = dd; idx[k++] = b; idx[k++] = b; idx[k++] = dd; idx[k++] = e;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aFade', new THREE.BufferAttribute(aFade, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    haloColorUpdater = (fn) => {
      const attr = geo.attributes.color;
      const arr = attr.array;
      const rgb = [0, 0, 0];
      for (let r = 0; r < rows; r++) {
        const uy = ymax - (r + 0.5) * cell;
        for (let c = 0; c < cols; c++) {
          if (fn(xmin + (c + 0.5) * cell, uy, rgb)) {
            const i = (r * cols + c) * 3;
            arr[i] = rgb[0]; arr[i + 1] = rgb[1]; arr[i + 2] = rgb[2];
          }
        }
      }
      attr.needsUpdate = true;
    };
    haloMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, depthWrite: true });
    if (integrated) { applyFeatherShader(haloMat); fadeMats.push(haloMat); }
    haloMesh = new THREE.Mesh(geo, haloMat);
    haloMesh.renderOrder = 1;
    haloMesh.frustumCulled = false;
    group.add(haloMesh);
    haloGridY = gridY;
  }

  /* ---------- capa: MDE 1 m ---------- */
  async function buildMDE() {
    const buf = await (await fetch(url(files.dtmBin))).arrayBuffer();
    const q = new Uint16Array(buf);
    dtmQ = q;
    const { cols, rows, cell, z_base, z_scale, center_utm } = meta;
    const [cx, cy] = center_utm;
    const zmin = meta.z_min, zmax = meta.z_max;
    const half = cols * cell / 2;
    const featherInner = half - 45;
    const doFeather = integrated && !!haloQ;
    const pos = new Float32Array(cols * rows * 3);
    const col = new Float32Array(cols * rows * 3);
    const uv = new Float32Array(cols * rows * 2);
    const aFade = new Float32Array(cols * rows);
    aFade.fill(1);
    const rgb = [0, 0, 0];
    const useRegionColor = typeof regionalColorAt === 'function';
    for (let r = 0; r < rows; r++) {
      const z = (r + 0.5) * cell - half;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const x = (c + 0.5) * cell - half;
        let y = q[i] * z_scale;
        if (doFeather) {
          const d = Math.max(Math.abs(x), Math.abs(z));
          if (d > featherInner) {
            const w = smoothstep((d - featherInner) / (half - featherInner));
            const h = haloRelAt(x, z);
            if (h !== null) y = y * (1 - w) + h * w;
            aFade[i] = 1 - w;
          }
        }
        pos[i * 3] = x;
        pos[i * 3 + 1] = y;
        pos[i * 3 + 2] = z;
        if (useRegionColor && regionalColorAt(cx + x, cy - z, rgb)) {
          col[i * 3] = rgb[0]; col[i * 3 + 1] = rgb[1]; col[i * 3 + 2] = rgb[2];
        } else {
          const t = clamp((y + z_base - zmin) / Math.max(1e-6, zmax - zmin), 0, 1);
          col[i * 3] = 0.30 + 0.48 * t; col[i * 3 + 1] = 0.34 + 0.44 * t; col[i * 3 + 2] = 0.30 + 0.40 * t;
        }
        uv[i * 2] = (c + 0.5) / cols;
        uv[i * 2 + 1] = 1 - (r + 0.5) / rows;
      }
    }
    const idx = new Uint32Array((cols - 1) * (rows - 1) * 6);
    let k = 0;
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      idx[k++] = a; idx[k++] = d; idx[k++] = b; idx[k++] = b; idx[k++] = d; idx[k++] = e;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // el shader de fundido integrado declara `aFade` siempre: si no hay halo, vale 1 en todo el MDE
    if (integrated) geo.setAttribute('aFade', new THREE.BufferAttribute(aFade, 1));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    mdeColorUpdater = (fn) => {
      const attr = geo.attributes.color;
      const arr = attr.array;
      const rgb = [0, 0, 0];
      for (let r = 0; r < rows; r++) {
        const z = (r + 0.5) * cell - half;
        for (let c = 0; c < cols; c++) {
          const x = (c + 0.5) * cell - half;
          if (fn(cx + x, cy - z, rgb)) {
            const i = (r * cols + c) * 3;
            arr[i] = rgb[0]; arr[i + 1] = rgb[1]; arr[i + 2] = rgb[2];
          }
        }
      }
      attr.needsUpdate = true;
    };
    terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, depthWrite: true });
    if (integrated) { applyFeatherShader(terrainMat); fadeMats.push(terrainMat); }
    terrain = new THREE.Mesh(geo, terrainMat);
    terrain.renderOrder = 2;
    terrain.frustumCulled = false;
    terrain.visible = state.mde || state.orto;
    group.add(terrain);
    dtmStats = { zmin, zmax };
  }

  /* ---------- capa: ortofoto sobre la malla del MDE ---------- */
  async function loadOrtho() {
    if (orthoTex) return;
    orthoTex = await new THREE.TextureLoader().loadAsync(url(files.ortho));
    orthoTex.colorSpace = THREE.SRGBColorSpace;
    orthoTex.anisotropy = renderer ? Math.min(renderer.capabilities.getMaxAnisotropy(), 8) : 4;
    orthoMat = new THREE.MeshStandardMaterial({ map: orthoTex, roughness: 1, metalness: 0, depthWrite: true });
    if (integrated) { applyFeatherShader(orthoMat); fadeMats.push(orthoMat); orthoMat.opacity = fadeValue; }
  }

  /* ---------- capa: murallas trazadas ---------- */
  function makeStoneTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); const rnd = rng32(7);
    g.fillStyle = '#b6a98f'; g.fillRect(0, 0, 256, 256);
    const rowsN = 9; let y = 0;
    for (let r = 0; r < rowsN; r++) {
      const rh = 256 / rowsN * (0.85 + rnd() * 0.3);
      let x = -rnd() * 30;
      while (x < 256) {
        const w = 22 + rnd() * 38, sh = 0.80 + rnd() * 0.32;
        const base = [214, 203, 180].map(v => Math.min(255, Math.round(v * sh + (rnd() - 0.5) * 18)));
        g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
        g.fillRect(x + 1.5, y + 1.5, w - 3, rh - 3);
        g.strokeStyle = 'rgba(66,54,38,0.88)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, rh - 2);
        g.fillStyle = 'rgba(255,250,235,0.18)'; g.fillRect(x + 3, y + 3, w - 6, 2);
        g.fillStyle = 'rgba(40,32,22,0.22)'; g.fillRect(x + 3, y + rh - 5, w - 6, 2);
        x += w;
      }
      y += rh;
    }
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '255,250,235' : '50,40,28'},${0.05 + rnd() * 0.1})`; g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5); }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer ? Math.min(renderer.capabilities.getMaxAnisotropy(), 8) : 4;
    return tex;
  }
  function catmull(pts, step = 1.5) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t;
        const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function prepWall(ctrl, gates) {
    const S = catmull(ctrl, 0.6);
    const near = [];
    for (const g of gates || []) {
      let bi = 0, bd = 1e9;
      for (let i = 0; i < S.length; i++) { const d = Math.hypot(S[i][0] - g.x, S[i][1] - g.z); if (d < bd) { bd = d; bi = i; } }
      if (bd > 3.5) continue;
      let i0 = bi, i1 = bi;
      while (i0 > 0 && Math.hypot(S[i0 - 1][0] - g.x, S[i0 - 1][1] - g.z) < g.ancho / 2) i0--;
      while (i1 < S.length - 1 && Math.hypot(S[i1 + 1][0] - g.x, S[i1 + 1][1] - g.z) < g.ancho / 2) i1++;
      near.push({ gate: g, i0, i1, leftIdx: Math.max(0, i0 - 1), rightIdx: Math.min(S.length - 1, i1 + 1) });
    }
    const cut = new Uint8Array(S.length);
    for (const ng of near) for (let i = ng.i0; i <= ng.i1; i++) cut[i] = 1;
    const runs = []; let a = -1;
    for (let i = 0; i < S.length; i++) {
      if (!cut[i]) { if (a < 0) a = i; } else if (a >= 0) { runs.push([a, i - 1]); a = -1; }
    }
    if (a >= 0) runs.push([a, S.length - 1]);
    return { S, runs: runs.filter(r => r[1] - r[0] >= 1), near };
  }
  function wallInfo(S) {
    const info = []; let s = 0;
    for (let i = 0; i < S.length; i++) {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      if (i > 0) s += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]);
      info.push({ x: S[i][0], z: S[i][1], tx, tz, nx: -tz, nz: tx, g: heightAt(S[i][0], S[i][1]), crest: 0, s });
    }
    return info;
  }
  function buildWall(ctrl, gates) {
    const { S, runs, near } = prepWall(ctrl, gates);
    const { width, top, rise, sink, palisade, plank, step } = WALL_STYLE;
    const hw = width / 2, hwt = top / 2;
    const info = wallInfo(S);
    for (const q of info) {
      const ix = q.x + q.nx * hw, iz = q.z + q.nz * hw, ox = q.x - q.nx * hw, oz = q.z - q.nz * hw;
      q.hi = heightAt(ix, iz); q.ho = heightAt(ox, oz);
      q.crest = Math.max(q.g, q.hi, q.ho) + rise;
    }
    const pos = [], uv = [], col = [], idx = [];
    let vc = 0;
    for (const [a, b] of runs) {
      const start = vc;
      for (let i = a; i <= b; i++) {
        const q = info[i];
        const ix = q.x + q.nx * hw, iz = q.z + q.nz * hw, ox = q.x - q.nx * hw, oz = q.z - q.nz * hw;
        const itx = q.x + q.nx * hwt, itz = q.z + q.nz * hwt, otx = q.x - q.nx * hwt, otz = q.z - q.nz * hwt;
        pos.push(ix, q.hi - sink, iz, itx, q.crest, itz, q.x, q.crest + 0.1, q.z, otx, q.crest, otz, ox, q.ho - sink, oz);
        const uu = q.s / 2.5;
        uv.push(uu, 0, uu, 1, uu, 0.9, uu, 1, uu, 0);
        col.push(...STONE_COL, ...STONE_COL, ...CORE_COL, ...STONE_COL, ...STONE_COL);
        if (i < b) {
          const A = vc + (i - a) * 5, B = A + 5;
          idx.push(A + 0, B + 0, B + 1, A + 0, B + 1, A + 1);
          idx.push(A + 1, B + 1, B + 2, A + 1, B + 2, A + 2);
          idx.push(A + 2, B + 2, B + 3, A + 2, B + 3, A + 3);
          idx.push(A + 3, B + 3, B + 4, A + 3, B + 4, A + 4);
        }
      }
      const L = vc + (b - a) * 5;
      idx.push(start, start + 1, start + 2, start, start + 2, start + 3, start, start + 3, start + 4);
      idx.push(L, L + 2, L + 1, L, L + 3, L + 2, L, L + 4, L + 3);
      vc += (b - a + 1) * 5;
    }
    const stone = new THREE.BufferGeometry();
    stone.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    stone.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    stone.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    stone.setIndex(idx); stone.computeVertexNormals();
    const wood = buildStakes(info, near, { height: palisade, plank, step, off: -(top / 2 - 0.16), sink: 0.14 });
    return { stone, wood, gates: buildGateFrame(info, near, 'muro') };
  }
  function buildEmpalizada(ctrl, gates) {
    const { S, runs, near } = prepWall(ctrl, gates);
    const full = wallInfo(S);
    for (const q of full) q.crest = q.g;
    const info = full.filter((q, i) => runs.some(r => i >= r[0] && i <= r[1]));
    const wood = buildStakes(info, near, { height: EMP_STYLE.height, plank: EMP_STYLE.plank, step: EMP_STYLE.step, off: 0, sink: EMP_STYLE.sink });
    return { wood, gates: buildGateFrame(full, near, 'empalizada') };
  }
  function buildStakes(info, near, cfg) {
    if (info.length < 2) return null;
    const total = info[info.length - 1].s;
    const pos = [], col = [], idx = [];
    const rnd = rng32(1234 + Math.round(total * 7));
    const blocked = (x, z) => near.some(g => Math.hypot(x - g.gate.x, z - g.gate.z) < g.gate.ancho / 2 + 0.05);
    let j = 0, s = 0.12, vcount = 0;
    while (s < total - 0.1) {
      while (j < info.length - 2 && info[j + 1].s < s) j++;
      const a = info[j], b = info[j + 1], f = (s - a.s) / Math.max(1e-6, b.s - a.s);
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      let tx = a.tx + (b.tx - a.tx) * f, tz = a.tz + (b.tz - a.tz) * f;
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      const crest = a.crest + (b.crest - a.crest) * f;
      const cx = x + nx * cfg.off, cz = z + nz * cfg.off;
      if (!blocked(cx, cz)) {
        const w = cfg.plank * (0.70 + rnd() * 0.55), h = cfg.height * (0.76 + rnd() * 0.42), th = 0.055 + rnd() * 0.03;
        const yaw = (rnd() - 0.5) * 0.14, lean = (rnd() - 0.5) * 0.08;
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const dx = tx * cy + nx * sy, dz = tz * cy + nz * sy;
        const ex = -dz, ez = dx;
        const y0 = crest - cfg.sink + rnd() * 0.05, y1 = y0 + h;
        const c = WOOD_COLS[Math.floor(rnd() * WOOD_COLS.length)], shade = 0.82 + rnd() * 0.34;
        const h1 = y1 + 0.10 * (rnd() - 0.5);
        const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const [sw, st] of quad) {
          const bx = cx + dx * sw * w / 2 + ex * st * th / 2, bz = cz + dz * sw * w / 2 + ez * st * th / 2;
          pos.push(bx, y0, bz);
          col.push(c[0] * shade, c[1] * shade, c[2] * shade);
          pos.push(bx + nx * lean * h, (sw < 0 ? h1 : y1), bz + nz * lean * h);
          col.push(c[0] * shade * 1.08, c[1] * shade * 1.08, c[2] * shade * 1.08);
        }
        for (let k = 0; k < 4; k++) {
          const A0 = vcount + k * 2, A1 = A0 + 1, B0 = vcount + ((k + 1) % 4) * 2, B1 = B0 + 1;
          idx.push(A0, B0, B1, A0, B1, A1);
        }
        idx.push(vcount + 1, vcount + 3, vcount + 5, vcount + 1, vcount + 5, vcount + 7);
        vcount += 8;
      }
      s += cfg.step * (0.78 + rnd() * 0.44);
    }
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }
  function pushBeam(G, p1, p2, w, c) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], dz = p2[2] - p1[2];
    const L = Math.hypot(dx, dy, dz) || 1, ux = dx / L, uy = dy / L, uz = dz / L;
    let vx = uz, vy = 0, vz = -ux; const vl = Math.hypot(vx, vy, vz);
    if (vl < 1e-4) { vx = 1; vy = 0; vz = 0; } else { vx /= vl; vz /= vl; }
    const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx;
    const hw = w / 2, cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [sv, sw] of cs) {
      const ox = vx * sv * hw + wx * sw * hw, oy = vy * sv * hw + wy * sw * hw, oz = vz * sv * hw + wz * sw * hw;
      G.pos.push(p1[0] + ox, p1[1] + oy, p1[2] + oz, p2[0] + ox, p2[1] + oy, p2[2] + oz);
      G.col.push(...c, ...c);
    }
    for (let k = 0; k < 4; k++) { const A0 = G.vc + k * 2, A1 = A0 + 1, B0 = G.vc + ((k + 1) % 4) * 2, B1 = B0 + 1; G.idx.push(A0, B0, B1, A0, B1, A1); }
    const b = G.vc;
    G.idx.push(b + 0, b + 2, b + 4, b + 0, b + 4, b + 6);
    G.idx.push(b + 1, b + 5, b + 3, b + 1, b + 7, b + 5);
    G.vc += 8;
  }
  function buildGateFrame(info, near, kind) {
    if (!near.length) return null;
    const G = { pos: [], col: [], idx: [], vc: 0 };
    const rnd = rng32(kind === 'muro' ? 99 : 77);
    const postW = kind === 'muro' ? 0.34 : 0.22, H = 2.0;
    for (const ng of near) {
      const L = info[ng.leftIdx], R = info[ng.rightIdx];
      if (!L || !R) continue;
      const tops = [];
      for (const q of [L, R]) {
        const baseY = q.g - 0.4;
        const ref = kind === 'muro' ? Math.max(q.crest, q.g + WALL_STYLE.rise) : q.g;
        const topY = ref + H * (0.90 + rnd() * 0.18);
        const p1 = [q.x, baseY, q.z], p2 = [q.x + (rnd() - 0.5) * 0.12, topY, q.z + (rnd() - 0.5) * 0.12];
        pushBeam(G, p1, p2, postW, POST_COL.map(v => v * (0.88 + rnd() * 0.22)));
        tops.push([p2[0], topY - 0.26, p2[2]]);
      }
      pushBeam(G, tops[0], tops[1], postW * 0.85, POST_COL.map(v => v * 1.08));
    }
    if (!G.pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(G.col, 3));
    geo.setIndex(G.idx); geo.computeVertexNormals();
    return geo;
  }
  function buildFosoRibbon(ctrl) {
    const S = catmull(ctrl, 1.5);
    const { width, lift } = FOSO_STYLE, hw = width / 2;
    const pos = [], idx = [];
    for (let i = 0; i < S.length; i++) {
      const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1];
      const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const p = S[i];
      const lx = p[0] - nx * hw, lz = p[1] - nz * hw, rx = p[0] + nx * hw, rz = p[1] + nz * hw;
      pos.push(lx, heightAt(lx, lz) + lift, lz, p[0], heightAt(p[0], p[1]) + lift + 0.05, p[1], rx, heightAt(rx, rz) + lift, rz);
      if (i < S.length - 1) {
        const A = i * 3, B = (i + 1) * 3;
        idx.push(A + 0, B + 0, B + 1, A + 0, B + 1, A + 1);
        idx.push(A + 1, B + 1, B + 2, A + 1, B + 2, A + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }
  async function loadWalls() {
    const data = await (await fetch(url(files.walls))).json();
    stoneMat = new THREE.MeshStandardMaterial({
      map: makeStoneTexture(), vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide,
    });
    woodMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    fosoMat = new THREE.MeshStandardMaterial({ color: 0x2f6fae, roughness: 0.55, metalness: 0, side: THREE.DoubleSide, emissive: 0x06131f });
    if (integrated) {
      for (const m of [stoneMat, woodMat, fosoMat]) { m.transparent = true; m.opacity = fadeValue; fadeMats.push(m); }
    }
    wallsGroup = new THREE.Group();
    const gates = data.muros.filter(m => m.tipo === 'puerta' && m.puntos && m.puntos.length)
      .map(m => ({ x: m.puntos[0][0], z: m.puntos[0][1], ancho: m.ancho || 3.0, nombre: m.nombre || '' }));
    let total = 0, nMuros = 0, nEmp = 0, nFosos = 0, nPuertas = gates.length;
    const add = (geo, mat) => {
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, mat);
      if (integrated) mesh.renderOrder = 3;
      wallsGroup.add(mesh);
    };
    for (const m of data.muros) {
      total += m.puntos.length;
      if (m.tipo === 'foso') { nFosos++; add(buildFosoRibbon(m.puntos), fosoMat); }
      else if (m.tipo === 'empalizada') { nEmp++; const g = buildEmpalizada(m.puntos, gates); add(g.wood, woodMat); add(g.gates, woodMat); }
      else if (m.tipo === 'puerta') { /* hueco + jambas y dintel generados en el muro cercano */ }
      else { nMuros++; const g = buildWall(m.puntos, gates); add(g.stone, stoneMat); add(g.wood, woodMat); add(g.gates, woodMat); }
    }
    wallsGroup.visible = state.murallas;
    group.add(wallsGroup);
    wallStats = { muros: nMuros, empalizadas: nEmp, fosos: nFosos, puertas: nPuertas, puntos: total };
  }

  /* ---------- capa: etiquetas (sprites con texto; solo Murumendi) ---------- */
  function makeLabel(text, x, z, dy = 7) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d');
    g.font = 'bold 42px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.min(500, g.measureText(text).width + 44);
    g.fillStyle = 'rgba(12,16,24,0.78)';
    if (g.roundRect) { g.beginPath(); g.roundRect((512 - w) / 2, 12, w, 72, 16); g.fill(); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 3; g.stroke(); }
    else g.fillRect((512 - w) / 2, 12, w, 72);
    g.fillStyle = '#ffffff'; g.fillText(text, 256, 50);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sp.position.set(x, heightAt(x, z) + dy, z);
    sp.scale.set(28, 5.3, 1);
    sp.renderOrder = 10;
    if (integrated) { sp.material.opacity = fadeValue; fadeMats.push(sp.material); }
    return sp;
  }
  function buildEtiquetas() {
    if (!labels || !labels.length) return;
    labelsGroup = new THREE.Group();
    for (const [t, x, z, dy] of labels) labelsGroup.add(makeLabel(t, x, z, dy));
    labelsGroup.visible = state.etiquetas;
    group.add(labelsGroup);
  }

  /* ---------- capa: caminos (cinta fina pegada al halo/MDE del detalle) ----------
     La capa de caminos regionales sigue visible sobre el relieve regional; dentro de la huella
     del halo se dibuja aquí, a escala de detalle, drapeada sobre la superficie real (halo 2,5 m
     + MDE 1 m) y se desvanece hacia el borde del halo. */
  function haloRelSurface(x, z) {
    if (!haloGridY) return null;
    const { cols, rows, cell, xmin, ymax } = haloMeta;
    const [cx, cy] = meta.center_utm;
    const cc = (cx + x - xmin) / cell - 0.5;
    const rr = (ymax - (cy - z)) / cell - 0.5;
    if (cc < 0 || rr < 0 || cc > cols - 2 || rr > rows - 2) return null;
    const c0 = Math.floor(cc), r0 = Math.floor(rr);
    const fc = cc - c0, fr = rr - r0;
    const i = r0 * cols + c0;
    // interpolación exacta sobre los triángulos del halo (diagonal b–d) para no quedar bajo la malla
    const A = haloGridY[i], B = haloGridY[i + 1], D = haloGridY[i + cols], E = haloGridY[i + cols + 1];
    if (fc + fr <= 1) return A + (B - A) * fc + (D - A) * fr;
    return E + (D - E) * (1 - fc) + (B - E) * (1 - fr);
  }

  function detailSurfaceRel(x, z) {
    const hs = haloRelSurface(x, z);
    const half = dtmQ ? meta.cols * meta.cell / 2 : 0;
    const d = Math.max(Math.abs(x), Math.abs(z));
    // dentro del MDE manda la malla de 1 m; fuera, el halo (2,5 m). El MDE se desvanece en sus
    // últimos 45 m, así que la cinta salta al halo justo en el borde (últimos 8 m).
    if (dtmQ && d <= half - 8) return heightAt(x, z);
    if (dtmQ && d < half && hs !== null) {
      const w = smoothstep((d - (half - 8)) / 8);
      return heightAt(x, z) * (1 - w) + hs * w;
    }
    return hs;
  }

  function clipSegment(x0, z0, x1, z1, xmin, xmax, zmin, zmax) {
    let t0 = 0, t1 = 1;
    const dx = x1 - x0, dz = z1 - z0;
    const p = [-dx, dx, -dz, dz];
    const q = [x0 - xmin, xmax - x0, z0 - zmin, zmax - z0];
    for (let i = 0; i < 4; i++) {
      if (Math.abs(p[i]) < 1e-12) { if (q[i] < 0) return null; continue; }
      const r = q[i] / p[i];
      if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    if (t1 - t0 < 1e-6) return null;
    return [x0 + dx * t0, z0 + dz * t0, x0 + dx * t1, z0 + dz * t1];
  }

  function buildDetailRoutes() {
    if (!integrated || !haloGridY || !Array.isArray(routes) || !routes.length) return;
    const [cx, cy] = meta.center_utm;
    const { xmin, xmax, ymin, ymax } = haloMeta;
    const hcx = (xmin + xmax) / 2 - cx;
    const hcz = cy - (ymin + ymax) / 2;
    const hx = (xmax - xmin) / 2, hz = (ymax - ymin) / 2;
    const halfMin = Math.min(hx, hz);
    const fadeStart = halfMin - 45;          // opaca casi hasta el borde del halo (solo 45 m de cruce)
    const bMinX = hcx - hx + 1.5, bMaxX = hcx + hx - 1.5;
    const bMinZ = hcz - hz + 1.5, bMaxZ = hcz + hz - 1.5;
    const STEP = 4.5;
    const runs = [];
    for (const line of routes) {
      if (!line || line.length < 2) continue;
      let cur = null;
      const flush = () => { if (cur && cur.length >= 2) runs.push(cur); cur = null; };
      for (let s = 0; s < line.length - 1; s++) {
        const ax = (REGION_UTM.x0 + line[s][0] * 1000) - cx;
        const az = cy - (REGION_UTM.z0 - line[s][1] * 1000);
        const bx = (REGION_UTM.x0 + line[s + 1][0] * 1000) - cx;
        const bz = cy - (REGION_UTM.z0 - line[s + 1][1] * 1000);
        const clip = clipSegment(ax, az, bx, bz, bMinX, bMaxX, bMinZ, bMaxZ);
        if (!clip) { flush(); continue; }
        const [sx, sz, ex, ez] = clip;
        const len = Math.hypot(ex - sx, ez - sz);
        const n = Math.max(1, Math.ceil(len / STEP));
        if (cur && cur.length) {
          const last = cur[cur.length - 1];
          if (Math.hypot(last[0] - sx, last[1] - sz) > 40) flush();
        }
        if (!cur) cur = [[sx, sz]];
        for (let k = 1; k <= n; k++) cur.push([sx + (ex - sx) * k / n, sz + (ez - sz) * k / n]);
      }
      flush();
    }
    if (!runs.length) return;
    const makeRibbon = (width, lift) => {
      const pos = [], fade = [], centers = [], idx = [];
      let base = 0;
      for (const run of runs) {
        const m = run.length;
        for (let i = 0; i < m; i++) {
          const p = run[i];
          const prev = run[Math.max(0, i - 1)], next = run[Math.min(m - 1, i + 1)];
          let tx = next[0] - prev[0], tz = next[1] - prev[1];
          const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          const nx = -tz * width / 2, nz = tx * width / 2;
          for (const side of [1, -1]) {
            const x = p[0] + nx * side, z = p[1] + nz * side;
            const y = detailSurfaceRel(x, z);
            pos.push(x, (y === null ? 0 : y) + lift, z);
            centers.push(p[0], p[1]);
            const d = Math.max(Math.abs(x - hcx), Math.abs(z - hcz));
            fade.push(d <= fadeStart ? 1 : Math.max(0, 1 - smoothstep((d - fadeStart) / (halfMin - fadeStart))));
          }
        }
        for (let i = 0; i < m - 1; i++) {
          const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, b, c, b, d, c);
        }
        base += m * 2;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('aCenter', new THREE.Float32BufferAttribute(centers, 2));
      geo.setAttribute('aFade', new THREE.Float32BufferAttribute(fade, 1));
      geo.setIndex(idx);
      return geo;
    };
    routesLayer = new THREE.Group();
    routesLayer.name = 'detalle-caminos';
    // Ruta toda negra (sin casco claro); el shader estrecha el ancho en función de la distancia de
    // cámara (uWidthScale) y funde solo en el borde del halo.
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x111214, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    applyRouteShader(coreMat, routeUniforms);
    coreMat.userData.baseOpacity = coreMat.opacity;
    coreMat.opacity *= fadeValue;
    fadeMats.push(coreMat);
    // Vuelo alto sobre el matorral (p99 ≈ 2,6–2,8 m sobre el MDE): 2,95 m.
    const core = new THREE.Mesh(makeRibbon(4.8, 2.95), coreMat);
    core.renderOrder = 4;
    routesLayer.add(core);
    routesLayer.visible = routesVisible;
    group.add(routesLayer);
  }

  function setRoutesVisible(visible) {
    routesVisible = !!visible;
    if (routesLayer) routesLayer.visible = routesVisible;
  }

  /* ---------- capas LiDAR (binario compacto laz_recorte.bin) ---------- */
  async function loadLAZ() {
    const metaPts = await (await fetch(url(files.lazJson))).json();
    const mb = metaPts.bytes ? (metaPts.bytes / 1048576).toFixed(1).replace('.', ',') : '?';
    onProgress(`LiDAR: descargando puntos del recorte (${mb} MB)…`);
    const buf = await (await fetch(url(files.lazBin))).arrayBuffer();
    onProgress('LiDAR: montando puntos…');
    await new Promise(r => setTimeout(r, 30));
    const dv = new DataView(buf);
    // Intxur: xz_unit 0,02 · half 600 · y_unit 0,01 · zbase 430 ; Murumendi: cm (0,01) · half 300 · zbase 560
    const xzu = metaPts.xz_unit || 0.01, half = metaPts.half || (meta.cols * meta.cell / 2), yu = metaPts.y_unit || 0.01;
    const counts = {}, L = {};
    for (const name of POINT_LAYERS) {
      const B = metaPts.bloques[name], n = B.n, stride = B.stride;
      const pos = new Float32Array(n * 3), colC = new Uint8Array(n * 3), colR = new Uint8Array(n * 3);
      const trY = name === 'arboles' ? new Float32Array(n) : null;
      const uni = LAYER_RGB[name];
      let o = B.offset;
      for (let i = 0; i < n; i++, o += stride) {
        const x = dv.getUint16(o, true) * xzu - half;
        const z = dv.getUint16(o + 2, true) * xzu - half;
        const y = dv.getUint16(o + 4, true) * yu;
        const r = dv.getUint8(o + 6), g = dv.getUint8(o + 7), b = dv.getUint8(o + 8);
        const k = i * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        const c = name === 'hierba' ? (LOWVEG_RGB[dv.getUint8(o + 9)] || LOWVEG_RGB[4]) : uni;
        colC[k] = c[0]; colC[k + 1] = c[1]; colC[k + 2] = c[2];
        colR[k] = r; colR[k + 1] = g; colR[k + 2] = b;
        if (trY) trY[i] = 0.299 * r + 0.587 * g + 0.114 * b;
      }
      L[name] = { pos, colC, colR, n, trY };
      counts[name] = n;
    }
    // ÁRBOLES · "RGB→verdes": tono original (luminancia) → gradiente de verdes oscuros
    {
      const trY = L.arboles.trY, trR = L.arboles.colR, tn = L.arboles.n;
      const step = Math.max(1, Math.floor(tn / 250000));
      const sample = [];
      for (let i = 0; i < tn; i += step) sample.push(trY[i]);
      sample.sort((a, b) => a - b);
      const p1 = sample[Math.floor(sample.length * 0.01)];
      const p99 = sample[Math.floor(sample.length * 0.99)];
      const stops = [
        [0.00, [5, 18, 11]], [0.35, [13, 42, 24]], [0.70, [25, 70, 37]], [0.90, [40, 98, 52]], [1.00, [72, 134, 76]],
      ];
      const lut = new Uint8Array(256 * 3);
      for (let i = 0; i < 256; i++) {
        const t = i / 255;
        let k = 0;
        while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
        const [t0, c0] = stops[k], [t1, c1] = stops[k + 1];
        const u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
        for (let ch = 0; ch < 3; ch++) lut[i * 3 + ch] = c0[ch] + (c1[ch] - c0[ch]) * u;
      }
      const span = Math.max(1e-6, p99 - p1);
      for (let i = 0; i < tn; i++) {
        let t = Math.min(1, Math.max(0, (trY[i] - p1) / span));
        t = Math.pow(t, 1.35);
        const j = Math.round(t * 255) * 3;
        trR[i * 3] = lut[j]; trR[i * 3 + 1] = lut[j + 1]; trR[i * 3 + 2] = lut[j + 2];
      }
    }
    const makePoints = (pos, n, colClass, colRGB) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, n * 3), 3));
      const attrClass = new THREE.BufferAttribute(colClass.subarray(0, n * 3), 3, true);
      const attrRGB = new THREE.BufferAttribute(colRGB.subarray(0, n * 3), 3, true);
      geo.setAttribute('color', attrClass);
      const mat = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true });
      if (integrated) { mat.transparent = true; mat.opacity = fadeValue; fadeMats.push(mat); }
      const pts = new THREE.Points(geo, mat);
      pts.userData = { attrClass, attrRGB };
      if (integrated) pts.renderOrder = 4;
      group.add(pts);
      return pts;
    };
    pointLayers.suelo = makePoints(L.suelo.pos, L.suelo.n, L.suelo.colC, L.suelo.colR);
    pointLayers.hierba = makePoints(L.hierba.pos, L.hierba.n, L.hierba.colC, L.hierba.colR);
    pointLayers.arboles = makePoints(L.arboles.pos, L.arboles.n, L.arboles.colC, L.arboles.colR);
    lazStats = counts;
  }

  async function ensureLaz() {
    if (pointLayers.suelo) return;
    if (!lazLoading) {
      lazLoading = loadLAZ().then(() => { lazLoading = null; applyLayers(); }).catch(e => {
        onError(e);
        lazLoading = null;
        for (const k of POINT_LAYERS) state[k] = false;
        applyLayers();
      });
    }
    await lazLoading;
  }
  async function ensureOrtho() {
    if (orthoMat) return;
    if (!orthoLoading) {
      orthoLoading = loadOrtho().then(() => { orthoLoading = null; applyLayers(); }).catch(e => {
        onError(e);
        orthoLoading = null;
        state.orto = false;
        applyLayers();
      });
    }
    await orthoLoading;
  }

  let lastInfo = '';
  function applyLayers() {
    if (terrain) {
      const terrainVisible = state.mde || state.orto;
      terrain.visible = terrainVisible;
      terrain.material = (state.orto && orthoMat) ? orthoMat : terrainMat;
      terrain.position.y = (terrainVisible && state.suelo) ? -0.5 : 0;
    }
    if (haloMesh) haloMesh.visible = true;
    if (wallsGroup) wallsGroup.visible = state.murallas;
    if (labelsGroup) labelsGroup.visible = state.etiquetas;
    if (routesLayer) routesLayer.visible = routesVisible;
    for (const id of POINT_LAYERS) {
      const pts = pointLayers[id];
      if (!pts) continue;
      pts.visible = state[id];
      pts.geometry.setAttribute('color', rgbMode[id] ? pts.userData.attrRGB : pts.userData.attrClass);
    }
    let t = '';
    const tNames = [];
    if (state.mde) tNames.push('MDE 1 m');
    if (state.orto) tNames.push('ortofoto PNOA sobre MDE');
    if (tNames.length && dtmStats) t += `${tNames.join(' + ')}: ${meta.cols}×${meta.rows} celdas · cotas ${dtmStats.zmin.toFixed(1)}–${dtmStats.zmax.toFixed(1)} m`;
    if (state.murallas && wallStats) {
      const wp = [];
      if (wallStats.muros) wp.push(`${wallStats.muros} muro${wallStats.muros > 1 ? 's' : ''}`);
      if (wallStats.empalizadas) wp.push(`${wallStats.empalizadas} empalizada${wallStats.empalizadas > 1 ? 's' : ''}`);
      if (wallStats.fosos) wp.push(`${wallStats.fosos} foso${wallStats.fosos > 1 ? 's' : ''}`);
      if (wallStats.puertas) wp.push(`${wallStats.puertas} puerta${wallStats.puertas > 1 ? 's' : ''}`);
      t += (t ? '  |  ' : '') + `murallas trazadas: ${wp.join(' + ')} (${wallStats.puntos} pts)`;
    }
    if (lazStats) {
      const parts = [];
      for (const [id, label] of [['suelo', 'suelo'], ['hierba', 'hierba/matorral'], ['arboles', 'árboles']]) {
        if (state[id]) parts.push(`${label} ${lazStats[id].toLocaleString('es-ES')}`);
      }
      if (parts.length) t += (t ? '  |  ' : '') + 'LAZ: ' + parts.join(' · ') + ' pts';
    }
    if (!t) t = 'ninguna capa activa';
    lastInfo = t;
    onUpdate();
  }

  async function toggleLayer(id) {
    if (!(id in state)) return false;
    state[id] = !state[id];
    if (POINT_LAYERS.includes(id) && state[id]) await ensureLaz();
    if (id === 'orto' && state.orto) await ensureOrtho();
    applyLayers();
    return state[id];
  }
  async function toggleRGB(id, on) {
    if (!(id in rgbMode)) return;
    rgbMode[id] = !!on;
    if (rgbMode[id] && !state[id]) state[id] = true;
    if (rgbMode[id] || (POINT_LAYERS.includes(id) && state[id])) await ensureLaz();
    applyLayers();
  }

  /** Restablece un conjunto de capas/colores (al reabrir el detalle con el modelo ya en memoria). */
  function applyPreset(nextState, nextRgb) {
    Object.assign(state, { mde: true, orto: false, murallas: true, etiquetas: false, suelo: false, hierba: false, arboles: false }, nextState || {});
    Object.assign(rgbMode, { suelo: false, hierba: false, arboles: false }, nextRgb || {});
    for (const id of POINT_LAYERS) if (rgbMode[id]) state[id] = true;
    if (POINT_LAYERS.some((id) => state[id])) ensureLaz();
    if (state.orto) ensureOrtho();
    applyLayers();
  }

  function setFade(value) {
    fadeValue = clamp(value, 0, 1);
    if (!integrated) return;
    for (const m of fadeMats) m.opacity = (m.userData.baseOpacity ?? 1) * fadeValue;
  }

  function dispose() {
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          m.dispose();
        }
      }
    });
  }

  /* ---------- carga inicial ---------- */
  meta = await fetchJson(files.dtmJson, preloaded.meta);
  if (files.haloJson && files.haloBin) {
    haloMeta = await fetchJson(files.haloJson, preloaded.haloMeta);
    const hbuf = await (await fetch(url(files.haloBin))).arrayBuffer();
    haloQ = new Uint16Array(hbuf);
  }
  onProgress('cargando MDE…');
  await buildHalo();
  await buildMDE();
  await loadWalls();
  buildEtiquetas();
  buildDetailRoutes();
  // Si hay capas LiDAR activas por defecto se descargan en segundo plano (sin bloquear la apertura).
  // En el visor integrado (awaitInitialLaz) se espera a que estén montadas antes de resolver el
  // modelo, para que el vuelo de cámara no empiece hasta que los 3D estén completos (sin tirones).
  if (files.lazJson && files.lazBin && POINT_LAYERS.some((id) => state[id]) && !pointLayers.suelo) {
    if (opts.awaitInitialLaz) await ensureLaz();
    else ensureLaz();
  }
  applyLayers();

  return {
    group,
    meta,
    haloMeta,
    footprint,
    state,
    rgbMode,
    get infoText() { return lastInfo; },
    get busy() { return !!(lazLoading || orthoLoading); },
    get legendVisible() { return (state.suelo || state.hierba || state.arboles) && !!lazStats; },
    heightAt,
    setFade,
    toggleLayer,
    toggleRGB,
    applyPreset,
    applyLayers,
    setRoutesVisible,
    setRouteWidthScale(scale) { routeUniforms.widthScale.value = clamp(scale, 0.04, 6); },
    recolorRegional(fn) {
      if (typeof fn !== 'function') return;
      if (haloColorUpdater) haloColorUpdater(fn);
      if (mdeColorUpdater) mdeColorUpdater(fn);
    },
    dispose,
    get terrain() { return terrain; },
    get wallsGroup() { return wallsGroup; },
    get haloMesh() { return haloMesh; }
  };
}
