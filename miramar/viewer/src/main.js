import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import './fonts.css';
import './style.css';

/* ------------------------------------------------------------------ */
/*  Constantes                                                         */
/* ------------------------------------------------------------------ */

const DATA = {
  meta: '/data/meta.json',
  terrain: '/data/terrain.json',
  layers: '/data/layers.json',
  sea: '/data/sea.json',
  labels: '/data/labels.json',
  vegetation: '/data/vegetation.json',
  contours: '/data/contours.json',
  lidar: '/data/lidar.json',
  palace: '/data/palace.glb',
  buildings: '/data/buildings.glb',
  ortho: '/data/ortho.jpg',
};

const MODES = ['relief', 'ortho', 'slope', 'tech'];
const SLOPE_STOPS = [
  [0, '#dce6c8'], [5, '#c9dc9f'], [10, '#e5d58c'], [15, '#e5ac6d'], [25, '#cf7852'], [40, '#8f4040'],
];
const LAYER_KEYS = ['palace', 'buildings', 'trees', 'roads', 'water', 'contours', 'lidar', 'labels'];
const SKY_PALETTES = {
  relief: { top: '#789bb3', mid: '#c8d7dc', bottom: '#f0e7d7', fog: '#d9d3c5' },
  ortho: { top: '#7799b0', mid: '#c4d3d8', bottom: '#eee6d8', fog: '#d7d2c5' },
  slope: { top: '#a2b2b6', mid: '#d8d4c6', bottom: '#f0e8d9', fog: '#e2dccd' },
  tech: { top: '#b9c3c4', mid: '#e6e0d4', bottom: '#f5f0e6', fog: '#ebe5d9' },
};
const SEA_PALETTES = {
  relief: { deep: '#205a6c', shallow: '#77b6ab', foam: '#f3efe5' },
  ortho: { deep: '#1c5469', shallow: '#68a7a0', foam: '#edf3ec' },
  slope: { deep: '#275e70', shallow: '#8ab8b6', foam: '#f5f2ea' },
  tech: { deep: '#7c9fac', shallow: '#bfd3ce', foam: '#f8f4ea' },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const fmtInt = (n) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 }).format(n);
const fmt1 = (n) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
const fmt2 = (n) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const state = {
  meta: null,
  terrain: null,
  layers: null,
  sea: null,
  veg: null,
  labelsData: null,
  lidarData: null,
  ready: false,
  cx: 0, cy: 0,
  ncols: 0, nrows: 0, cell: 2, xmin: 0, ymin: 0, ymax: 0,
  heights: null, landcover: null, slopeGrid: null,
  colorArrays: {},
  terrainMesh: null,
  terrainMat: null,
  orthoMat: null,
  orthoTexture: null,
  groups: {},
  labelEls: [],
  activeLabels: true,
  seaMat: null,
  contoursMats: null,
  mode: 'relief',
  currentView: 'overview',
  layersOn: { palace: true, buildings: true, trees: true, roads: true, water: true, contours: true, lidar: false, labels: true },
  tween: null,
  autoRotate: false,
  hover: { last: 0, raycaster: new THREE.Raycaster(), mouse: new THREE.Vector2() },
  pendingLayer: false,
};

/* ------------------------------------------------------------------ */
/*  Utilidades DOM / carga                                             */
/* ------------------------------------------------------------------ */

function setLoader(progress, detail) {
  const bar = $('#loader-progress');
  if (bar) bar.style.width = `${clamp(progress, 0, 1) * 100}%`;
  const label = $('#loading-detail');
  if (detail && label) label.textContent = detail;
}
function hideLoader() {
  const el = $('#loading');
  if (!el) return;
  el.classList.add('hidden');
  setTimeout(() => el.remove(), 750);
}
let toastTimer;
function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 4200);
}
async function fetchJSON(url, label, progress) {
  if (label) setLoader(progress, label);
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}
function loadGLTF(loader, url, label, progress) {
  if (label) setLoader(progress, label);
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}
function loadTexture(loader, url) {
  return new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));
}

/* ------------------------------------------------------------------ */
/*  Colores y rampas                                                   */
/* ------------------------------------------------------------------ */

function ramp(stops) {
  return stops.map(([t, c]) => [t, new THREE.Color(c)]);
}
function sampleRamp(stops, t) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t <= stops[i + 1][0]) {
      const a = stops[i], b = stops[i + 1];
      const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
      return _c.copy(a[1]).lerp(b[1], k);
    }
  }
  return stops[stops.length - 1][1];
}
const _c = new THREE.Color();
const SLOPE_RAMP = ramp(SLOPE_STOPS);
const RELIEF_COL = {
  urban: new THREE.Color('#aeb59f'),
  park: new THREE.Color('#82a66b'),
  wood: new THREE.Color('#406c4d'),
  scrub: new THREE.Color('#96997b'),
  beach: new THREE.Color('#e3d1a8'),
  sport: new THREE.Color('#8b9d6c'),
  cemetery: new THREE.Color('#779171'),
  highlight: new THREE.Color('#d6c7a3'),
  rock: new THREE.Color('#918a7a'),
};
const TECH_COL = {
  base: new THREE.Color('#dfd9cd'),
  high: new THREE.Color('#f2ede3'),
  wood: new THREE.Color('#b6c0ad'),
  park: new THREE.Color('#d3d5c3'),
  beach: new THREE.Color('#f0ead9'),
  rock: new THREE.Color('#c8c2b8'),
  water: new THREE.Color('#afc8cc'),
};

/* ------------------------------------------------------------------ */
/*  Escena Three.js                                                    */
/* ------------------------------------------------------------------ */

const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#d9d3c5', 900, 3000);
scene.background = new THREE.Color('#d9d3c5');

const camera = new THREE.PerspectiveCamera(36, window.innerWidth / window.innerHeight, 0.5, 9000);
camera.position.set(330, 255, 560);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.55;
controls.zoomSpeed = 0.85;
controls.panSpeed = 0.85;
controls.screenSpacePanning = true;
controls.minDistance = 22;
controls.maxDistance = 1750;
controls.minPolarAngle = 0.001;
controls.maxPolarAngle = Math.PI * 0.492;
controls.autoRotateSpeed = 0.45;
controls.target.set(0, 30, 20);

/* --------------------------- cielo ---------------------------------- */
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  fog: false,
  uniforms: {
    uTop: { value: new THREE.Color('#789bb3') },
    uMid: { value: new THREE.Color('#c8d7dc') },
    uBottom: { value: new THREE.Color('#f0e7d7') },
    uSunDir: { value: new THREE.Vector3(-0.42, 0.72, 0.55).normalize() },
  },
  vertexShader: `
    varying vec3 vWorld;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uTop, uMid, uBottom, uSunDir;
    varying vec3 vWorld;
    void main() {
      vec3 dir = normalize(vWorld);
      float h = dir.y;
      vec3 col = mix(uBottom, uMid, smoothstep(-0.03, 0.22, h));
      col = mix(col, uTop, smoothstep(0.16, 0.72, h));
      float sunAmt = pow(max(dot(dir, normalize(uSunDir)), 0.0), 240.0);
      float halo = pow(max(dot(dir, normalize(uSunDir)), 0.0), 12.0);
      col += vec3(1.0, 0.86, 0.64) * sunAmt * 0.75;
      col += vec3(1.0, 0.80, 0.55) * halo * 0.10;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(3800, 32, 16), skyMat);
sky.renderOrder = -20;
sky.frustumCulled = false;
scene.add(sky);

/* --------------------------- luces ---------------------------------- */
const hemi = new THREE.HemisphereLight(0xdfeaf2, 0x6d6558, 1.05);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d8, 2.55);
sun.position.set(-310, 520, 330);
sun.target.position.set(0, 18, 0);
scene.add(sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.left = -660;
sun.shadow.camera.right = 660;
sun.shadow.camera.top = 660;
sun.shadow.camera.bottom = -660;
sun.shadow.camera.near = 80;
sun.shadow.camera.far = 1500;
sun.shadow.bias = -0.00035;
sun.shadow.normalBias = 0.75;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xcfe0ea, 0.28);
fill.position.set(320, 180, -260);
scene.add(fill);

const groups = {
  terrain: new THREE.Group(),
  palace: new THREE.Group(),
  buildings: new THREE.Group(),
  trees: new THREE.Group(),
  roads: new THREE.Group(),
  water: new THREE.Group(),
  contours: new THREE.Group(),
  lidar: new THREE.Group(),
};
Object.values(groups).forEach((g) => scene.add(g));
groups.lidar.visible = false;
groups.trees.name = 'trees';

/* ------------------------------------------------------------------ */
/*  Terreno                                                            */
/* ------------------------------------------------------------------ */

function landcoverColorClass(code) {
  switch (code) {
    case 2: return RELIEF_COL.park;
    case 3: return RELIEF_COL.wood;
    case 4: return RELIEF_COL.scrub;
    case 5: return RELIEF_COL.beach;
    case 6: return RELIEF_COL.sport;
    case 7: return RELIEF_COL.cemetery;
    default: return RELIEF_COL.urban;
  }
}

function buildTerrain(terrain, meta) {
  const { ncols, nrows, cell, xmin, ymin, heights, landcover, ortho_bbox } = terrain;
  const n = ncols * nrows;
  const cx = state.cx, cy = state.cy;
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const cRelief = new Float32Array(n * 3);
  const cSlope = new Float32Array(n * 3);
  const cTech = new Float32Array(n * 3);
  const slopeGrid = new Float32Array(n);
  const hArr = new Float32Array(n);
  const [ox0, oy0, ox1, oy1] = ortho_bbox;
  const col = new THREE.Color();
  const tmp = new THREE.Color();
  const [wx, wy] = [ox1 - ox0, oy1 - oy0];
  for (let j = 0; j < nrows; j++) {
    const N = ymin + j * cell;
    const z = cy - N;
    for (let i = 0; i < ncols; i++) {
      const idx = j * ncols + i;
      const E = xmin + i * cell;
      const h = heights[idx];
      hArr[idx] = h;
      pos[idx * 3] = E - cx;
      pos[idx * 3 + 1] = h;
      pos[idx * 3 + 2] = z;
      uv[idx * 2] = (E - ox0) / wx;
      uv[idx * 2 + 1] = (N - oy0) / wy;

      const i0 = Math.max(0, i - 1), i1 = Math.min(ncols - 1, i + 1);
      const j0 = Math.max(0, j - 1), j1 = Math.min(nrows - 1, j + 1);
      const dzdx = (heights[j * ncols + i1] - heights[j * ncols + i0]) / ((i1 - i0) * cell);
      const dzdy = (heights[j1 * ncols + i] - heights[j0 * ncols + i]) / ((j1 - j0) * cell);
      const slope = Math.hypot(dzdx, dzdy) * 100;
      slopeGrid[idx] = slope;

      const lc = landcover.charCodeAt(idx) - 48;
      const tElev = clamp((h - 0.8) / 76.8, 0, 1);
      const hash = ((Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1 + 1) % 1;

      // --- relieve: base de cobertura + luz hipsometrica calida ---
      const base = landcoverColorClass(lc);
      col.copy(base);
      const lift = lc === 3 ? 0.015 + 0.07 * tElev : 0.02 + 0.16 * tElev;
      col.lerp(RELIEF_COL.highlight, lift);
      if (slope > 26 && lc !== 3 && lc !== 2 && lc !== 5) {
        col.lerp(RELIEF_COL.rock, clamp((slope - 26) / 42, 0, 0.46));
      }
      col.multiplyScalar(0.94 + 0.12 * hash);
      cRelief[idx * 3] = col.r; cRelief[idx * 3 + 1] = col.g; cRelief[idx * 3 + 2] = col.b;

      // --- pendientes ---
      col.copy(sampleRamp(SLOPE_RAMP, slope));
      col.multiplyScalar(0.97 + 0.05 * hash);
      cSlope[idx * 3] = col.r; cSlope[idx * 3 + 1] = col.g; cSlope[idx * 3 + 2] = col.b;

      // --- tecnico / maqueta ---
      tmp.copy(TECH_COL.base).lerp(TECH_COL.high, tElev);
      if (lc === 3) tmp.lerp(TECH_COL.wood, 0.34);
      else if (lc === 2) tmp.lerp(TECH_COL.park, 0.32);
      else if (lc === 5) tmp.lerp(TECH_COL.beach, 0.45);
      else if (lc === 4) tmp.lerp(TECH_COL.rock, 0.36);
      tmp.multiplyScalar(0.975 + 0.045 * hash);
      cTech[idx * 3] = tmp.r; cTech[idx * 3 + 1] = tmp.g; cTech[idx * 3 + 2] = tmp.b;
    }
  }
  const indices = new Uint32Array((ncols - 1) * (nrows - 1) * 6);
  let k = 0;
  for (let j = 0; j < nrows - 1; j++) {
    for (let i = 0; i < ncols - 1; i++) {
      const a = j * ncols + i;
      const b = a + 1;
      const c = a + ncols;
      const d = c + 1;
      // orden con normales hacia arriba: al crecer j crece el norte y disminuye z
      indices[k++] = a; indices[k++] = b; indices[k++] = c;
      indices[k++] = b; indices[k++] = d; indices[k++] = c;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(cRelief, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.FrontSide,
  });
  const orthoMat = new THREE.MeshStandardMaterial({
    map: state.orthoTexture,
    roughness: 0.94,
    metalness: 0.0,
    color: 0xffffff,
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  mesh.name = 'terrain';
  groups.terrain.add(mesh);

  state.terrainMesh = mesh;
  state.terrainMat = mat;
  state.orthoMat = orthoMat;
  state.colorArrays = { relief: cRelief, slope: cSlope, tech: cTech };
  state.heights = hArr;
  state.landcover = landcover;
  state.slopeGrid = slopeGrid;

  // faldon lateral para leer el modelo como una maqueta
  addSkirt(ncols, nrows, cell, xmin, ymin, heights, cx, cy);
  return mesh;
}

function addSkirt(ncols, nrows, cell, xmin, ymin, heights, cx, cy) {
  const baseY = -2.4;
  const pts = [];
  const idx = [];
  const edge = (getIdx, n) => {
    let base = pts.length / 3;
    for (let k = 0; k < n; k++) {
      const [i, j] = getIdx(k);
      const idx0 = j * ncols + i;
      const x = xmin + i * cell - cx;
      const z = cy - (ymin + j * cell);
      pts.push(x, heights[idx0], z, x, baseY, z);
    }
    for (let k = 0; k < n - 1; k++) {
      const a = base + k * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  };
  edge((k) => [k, 0], ncols);                    // sur
  edge((k) => [ncols - 1 - k, nrows - 1], ncols); // norte
  edge((k) => [0, nrows - 1 - k], nrows);        // oeste
  edge((k) => [ncols - 1, k], nrows);            // este
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: '#aca391', roughness: 1.0, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  groups.terrain.add(mesh);
}

/* ------------------------------------------------------------------ */
/*  Mar                                                                */
/* ------------------------------------------------------------------ */

function buildSea(sea) {
  const verts = sea.vertices || [];
  if (!verts.length) return;
  const pos = new Float32Array(verts.length * 3);
  const shore = new Float32Array(verts.length);
  for (let i = 0; i < verts.length; i++) {
    pos[i * 3] = verts[i][0];
    pos[i * 3 + 1] = sea.level;
    pos[i * 3 + 2] = verts[i][1];
    shore[i] = sea.shore[i];
  }
  const idx = new Uint32Array(sea.triangles.length * 3);
  sea.triangles.forEach((t, i) => { idx[i * 3] = t[0]; idx[i * 3 + 1] = t[1]; idx[i * 3 + 2] = t[2]; });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('shore', new THREE.BufferAttribute(shore, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(SEA_PALETTES.relief.deep) },
      uShallow: { value: new THREE.Color(SEA_PALETTES.relief.shallow) },
      uFoam: { value: new THREE.Color(SEA_PALETTES.relief.foam) },
      uSunDir: { value: sun.position.clone().normalize() },
    },
    vertexShader: `
      uniform float uTime;
      attribute float shore;
      varying vec3 vWorld;
      varying float vShore;
      void main() {
        vec3 p = position;
        p.y += 0.040 * sin(p.x * 0.12 + uTime * 0.72) + 0.026 * sin(p.z * 0.17 - uTime * 0.55 + p.x * 0.04);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorld = wp.xyz;
        vShore = shore;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep, uShallow, uFoam, uSunDir;
      varying vec3 vWorld;
      varying float vShore;
      void main() {
        float w1 = sin(vWorld.x * 0.42 + vWorld.z * 0.27 + uTime * 1.35);
        float w2 = sin(vWorld.x * 0.21 - vWorld.z * 0.36 - uTime * 0.95);
        float w3 = sin(vWorld.x * 0.88 + vWorld.z * 0.64 + uTime * 2.0);
        vec3 n = normalize(vec3((w1 * 0.55 + w2 * 0.45 + w3 * 0.20) * 0.11, 1.0, (w2 * 0.5 - w1 * 0.35 + w3 * 0.15) * 0.11));
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 2.6);
        vec3 base = mix(uShallow, uDeep, smoothstep(0.045, 0.82, vShore));
        float swell = smoothstep(0.50, 0.95, sin(vWorld.x * 0.16 + vWorld.z * 0.09 + uTime * 0.32) * 0.5 + 0.5);
        float foamWave = sin(vWorld.x * 0.62 + vWorld.z * 0.47 + uTime * 1.5 + sin(vWorld.z * 0.13 + uTime * 0.4) * 2.2);
        float foam = smoothstep(0.22, 0.0, vShore) * smoothstep(0.15, 0.8, foamWave);
        foam = clamp(foam * 0.85, 0.0, 0.58);
        vec3 col = base + vec3(0.10, 0.12, 0.11) * fres;
        col += vec3(0.08, 0.10, 0.09) * swell * 0.45;
        float glint = pow(max(dot(reflect(-normalize(uSunDir), n), V), 0.0), 85.0);
        col += vec3(1.0, 0.93, 0.80) * glint * 0.5;
        col = mix(col, uFoam, foam);
        gl_FragColor = vec4(col, 0.955);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  mesh.name = 'sea';
  groups.water.add(mesh);
  state.seaMat = mat;
  state.sea = { ...sea, mesh };

  // lamina de agua lejana: prolonga la bahia hasta el horizonte y evita ver el borde del modelo
  const farGeo = new THREE.CircleGeometry(3900, 72);
  farGeo.rotateX(-Math.PI / 2);
  const farMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(SEA_PALETTES.relief.deep), fog: true });
  const farPlane = new THREE.Mesh(farGeo, farMat);
  farPlane.position.y = -6.0; // muy por debajo del mar local para evitar z-fighting a distancia
  farPlane.renderOrder = -5;
  farPlane.frustumCulled = false;
  farPlane.name = 'sea-far';
  groups.water.add(farPlane);
  state.farSeaMat = farMat;

  // espuma / linea de costa
  const coast = state.layers?.coastline || [];
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0xf4f1e8, transparent: true, opacity: 0.58, depthWrite: false });
  const lp = [];
  for (const c of coast) {
    for (let i = 0; i < c.pts.length - 1; i++) {
      const p = c.pts[i], q = c.pts[i + 1];
      lp.push(p[0] - state.cx, sea.level + 0.045, -(p[1] - state.cy), q[0] - state.cx, sea.level + 0.045, -(q[1] - state.cy));
    }
  }
  if (lp.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    const line = new THREE.LineSegments(lg, lineMaterial);
    line.renderOrder = 3;
    groups.water.add(line);
    state.coastLine = line;
  }
}

/* ------------------------------------------------------------------ */
/*  Viario, muros, escaleras y curvas                                  */
/* ------------------------------------------------------------------ */

function ribbonGeometry(items, widthOf, yOffset = 0.12) {
  const pos = [];
  const idx = [];
  const cx = state.cx, cy = state.cy;
  for (const item of items) {
    const pts = item.pts;
    if (!pts || pts.length < 2) continue;
    const L = [], R = [];
    const hw = widthOf(item) / 2;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let dx, dz;
      if (i === 0) {
        dx = pts[1][0] - pts[0][0]; dz = -(pts[1][1] - pts[0][1]);
      } else if (i === pts.length - 1) {
        dx = pts[i][0] - pts[i - 1][0]; dz = -(pts[i][1] - pts[i - 1][1]);
      } else {
        dx = pts[i + 1][0] - pts[i - 1][0]; dz = -(pts[i + 1][1] - pts[i - 1][1]);
      }
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      // normal perpendicular en el plano XZ
      let nx = dz, nz = -dx;
      // ensanche de junta (miter suave)
      if (i > 0 && i < pts.length - 1) {
        const pdx = pts[i][0] - pts[i - 1][0], pdz = -(pts[i][1] - pts[i - 1][1]);
        const ndx = pts[i + 1][0] - pts[i][0], ndz = -(pts[i + 1][1] - pts[i][1]);
        const pl = Math.hypot(pdx, pdz) || 1, nl = Math.hypot(ndx, ndz) || 1;
        const mx = (pdx / pl + ndx / nl) * 0.5, mz = (pdz / pl + ndz / nl) * 0.5;
        const ml = Math.hypot(mx, mz) || 1;
        nx = mz / ml; nz = -mx / ml;
        const dot = nx * (ndz / nl) + nz * (-ndx / nl);
        const scale = clamp(1 / Math.max(0.55, Math.abs(dot)), 1, 1.9);
        nx *= scale; nz *= scale;
      }
      const x = p[0] - cx, z = -(p[1] - cy), y = p[2] + yOffset;
      L.push([x + nx * hw, y, z + nz * hw]);
      R.push([x - nx * hw, y, z - nz * hw]);
    }
    const base = pos.length / 3;
    for (let i = 0; i < pts.length; i++) pos.push(...L[i], ...R[i]);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function buildRoads(layers) {
  const roadMat = new THREE.MeshStandardMaterial({
    color: '#4e5458', roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const pathMat = new THREE.MeshStandardMaterial({
    color: '#cbbda2', roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -2.5,
  });
  const stepMat = new THREE.MeshStandardMaterial({
    color: '#d9cab0', roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2.2, polygonOffsetUnits: -2.2,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#796b5d', roughness: 1.0, metalness: 0.0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2.0, polygonOffsetUnits: -2.0,
  });
  const roads = layers.roads.filter((r) => r.kind === 'road');
  const paths = layers.roads.filter((r) => r.kind === 'path');
  const roadMesh = new THREE.Mesh(ribbonGeometry(roads, (r) => r.width, 0.11), roadMat);
  roadMesh.receiveShadow = true; roadMesh.renderOrder = 1;
  groups.roads.add(roadMesh);
  const pathMesh = new THREE.Mesh(ribbonGeometry(paths, (r) => r.width, 0.13), pathMat);
  pathMesh.receiveShadow = true; pathMesh.renderOrder = 1;
  groups.roads.add(pathMesh);
  if (layers.steps.length) {
    const stepMesh = new THREE.Mesh(ribbonGeometry(layers.steps, (s) => 2.4, 0.16), stepMat);
    stepMesh.receiveShadow = true; stepMesh.renderOrder = 1;
    groups.roads.add(stepMesh);
  }
  if (layers.walls.length) {
    const wallMesh = new THREE.Mesh(ribbonGeometry(layers.walls, (w) => 0.72, 0.15), wallMat);
    wallMesh.receiveShadow = true; wallMesh.renderOrder = 1;
    groups.roads.add(wallMesh);
  }
  state.roadMats = { road: roadMat, path: pathMat, step: stepMat, wall: wallMat };
}

function buildContours(contours) {
  const mk = (lines) => {
    const pts = [];
    for (const line of lines) {
      for (let i = 0; i < line.pts.length - 1; i++) {
        const p = line.pts[i], q = line.pts[i + 1];
        pts.push(p[0] - state.cx, line.elev + 0.065, -(p[1] - state.cy));
        pts.push(q[0] - state.cx, line.elev + 0.065, -(q[1] - state.cy));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  };
  const matMinor = new THREE.LineBasicMaterial({ color: '#5e5140', transparent: true, opacity: 0.30, depthWrite: false });
  const matMajor = new THREE.LineBasicMaterial({ color: '#4b392b', transparent: true, opacity: 0.56, depthWrite: false });
  const minor = new THREE.LineSegments(mk(contours.minor), matMinor);
  const major = new THREE.LineSegments(mk(contours.major), matMajor);
  minor.renderOrder = 4; major.renderOrder = 4;
  groups.contours.add(minor, major);
  state.contoursMats = { minor: matMinor, major: matMajor };
}

/* ------------------------------------------------------------------ */
/*  Arbolado                                                           */
/* ------------------------------------------------------------------ */

function lobeGeometry(parts) {
  const geos = [];
  for (const [x, y, z, r] of parts) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    g.translate(x, y, z);
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

function broadleafCanopyGeometry() {
  return lobeGeometry([
    [0.00, 0.65, 0.00, 0.54],
    [-0.36, 0.55, 0.08, 0.39],
    [0.36, 0.57, -0.08, 0.41],
    [0.06, 0.84, 0.08, 0.34],
    [-0.08, 0.50, -0.30, 0.36],
    [0.08, 0.52, 0.32, 0.35],
  ]);
}

function coniferCanopyGeometry() {
  const geos = [];
  const cones = [[0.86, 0.62, 0.22], [0.63, 0.55, 0.46], [0.41, 0.45, 0.70]];
  for (const [r, h, baseY] of cones) {
    const g = new THREE.ConeGeometry(r, h, 9, 1, false);
    g.translate(0, baseY + h / 2, 0);
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

function buildTrees(veg) {
  const trees = veg.trees || [];
  const groupsByType = { broadleaf: [], conifer: [] };
  trees.forEach((t) => groupsByType[t.type === 'conifer' ? 'conifer' : 'broadleaf'].push(t));
  const matCanopy = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0, flatShading: true });
  const matTrunk = new THREE.MeshStandardMaterial({ color: '#59412e', roughness: 1.0, metalness: 0.0, flatShading: true });
  const palette = veg.palette || ['#3f6b3f', '#4b7b48', '#547f4c', '#5d8c54', '#4a7447', '#38633e', '#67935a', '#456f43'];
  const up = new THREE.Vector3(0, 1, 0);
  const dummy = new THREE.Object3D();
  const leafGeos = { broadleaf: broadleafCanopyGeometry(), conifer: coniferCanopyGeometry() };
  const trunkGeo = new THREE.CylinderGeometry(0.5, 0.82, 1, 6, 1, false);
  trunkGeo.translate(0, 0.5, 0);
  const c = new THREE.Color();
  for (const type of ['broadleaf', 'conifer']) {
    const list = groupsByType[type];
    if (!list.length) continue;
    const canopy = new THREE.InstancedMesh(leafGeos[type], matCanopy, list.length);
    const trunks = new THREE.InstancedMesh(trunkGeo, matTrunk, list.length);
    canopy.castShadow = true; canopy.receiveShadow = false;
    trunks.castShadow = true; trunks.receiveShadow = false;
    canopy.frustumCulled = false; trunks.frustumCulled = false;
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const seed = Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453;
      const rnd = seed - Math.floor(seed);
      const rotY = rnd * Math.PI * 2;
      const sy = t.h * (type === 'conifer' ? 0.88 : 0.90);
      // copa
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(t.r, sy, t.r);
      dummy.updateMatrix();
      canopy.setMatrixAt(i, dummy.matrix);
      c.set(palette[t.shade % palette.length]);
      c.offsetHSL(0, 0, (rnd - 0.5) * 0.05);
      canopy.setColorAt(i, c);
      // tronco
      const tr = (0.16 + 0.014 * t.h) * (type === 'conifer' ? 0.9 : 1.0);
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(tr, t.h * (type === 'conifer' ? 0.42 : 0.55), tr);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
    }
    canopy.instanceMatrix.needsUpdate = true;
    trunks.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    groups.trees.add(canopy, trunks);
  }
  state.treeCount = trees.length;
}

/* ------------------------------------------------------------------ */
/*  Nube LiDAR                                                         */
/* ------------------------------------------------------------------ */

function buildLidar(data) {
  const pts = data.points || [];
  const pos = new Float32Array(pts.length * 3);
  const col = new Float32Array(pts.length * 3);
  const C = {
    1: new THREE.Color('#7b88b5'),
    2: new THREE.Color('#9f7c5a'),
    3: new THREE.Color('#4c9a5a'),
    4: new THREE.Color('#4c9a5a'),
    5: new THREE.Color('#2f7f4f'),
    6: new THREE.Color('#d06a4d'),
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1] + 0.25; pos[i * 3 + 2] = p[2];
    const cc = C[p[3]] || C[1];
    col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({ size: 1.05, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  groups.lidar.add(points);
}

/* ------------------------------------------------------------------ */
/*  Palacio y edificios (GLB)                                          */
/* ------------------------------------------------------------------ */

function prepareGLB(root, group) {
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        m.side = THREE.DoubleSide;
        if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
        m.needsUpdate = true;
      }
    }
  });
  group.add(root);
}

/* ------------------------------------------------------------------ */
/*  Etiquetas HTML                                                     */
/* ------------------------------------------------------------------ */

function buildLabels(labels) {
  const container = $('#labels');
  state.labelEls = [];
  for (const l of labels) {
    const el = document.createElement('div');
    el.className = `label ${l.type || ''}${l.important ? ' important' : ''}`;
    el.textContent = l.name;
    el.title = l.name;
    container.appendChild(el);
    state.labelEls.push({ ...l, el, pos: new THREE.Vector3(l.x, l.y, l.z) });
  }
}

const _v = new THREE.Vector3();
function updateLabels() {
  if (!state.labelEls.length) return;
  const w = window.innerWidth, h = window.innerHeight;
  const panel = $('#panel');
  const mobile = w <= 860;
  const panelOpen = mobile && panel && panel.classList.contains('open');
  const left = mobile ? (panelOpen ? panel.getBoundingClientRect().right : 0) : (panel ? panel.getBoundingClientRect().right : 0);
  const minX = left + 26, maxX = w - 64;
  const minY = 88, maxY = h - 130;
  const cam = camera.position;
  for (const l of state.labelEls) {
    const active = state.activeLabels && state.ready;
    if (!active) { l.el.classList.remove('visible'); continue; }
    _v.copy(l.pos).project(camera);
    const sx = (_v.x * 0.5 + 0.5) * w;
    const sy = (-_v.y * 0.5 + 0.5) * h;
    const dist = cam.distanceTo(l.pos);
    const inFront = _v.z > -1 && _v.z < 1;
    const within = sx > minX && sx < maxX && sy > minY && sy < maxY;
    // etiquetas secundarias solo en lecturas cercanas; los hitos principales siempre
    const near = l.important || dist < 105;
    if (!inFront || !within || !near) {
      l.el.classList.remove('visible');
      continue;
    }
    l.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    l.el.classList.add('visible');
  }
}

/* ------------------------------------------------------------------ */
/*  Modos de vista y capas                                             */
/* ------------------------------------------------------------------ */

function applyMode(mode) {
  state.mode = mode;
  const buttons = $$('.mode-tab');
  buttons.forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const idx = MODES.indexOf(mode);
  const mi = $('#mode-index');
  if (mi) mi.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(MODES.length).padStart(2, '0')}`;

  if (!state.terrainMesh) return;
  const mesh = state.terrainMesh;
  if (mode === 'ortho') {
    mesh.material = state.orthoMat;
    mesh.geometry.deleteAttribute('color');
  } else {
    if (!mesh.geometry.getAttribute('color')) {
      mesh.geometry.setAttribute('color', new THREE.BufferAttribute(state.colorArrays[mode], 3));
    } else {
      // El atributo cambia de tamano solo si la malla se reconstruye; aqui basta con reemplazar el array.
      mesh.geometry.setAttribute('color', new THREE.BufferAttribute(state.colorArrays[mode], 3));
    }
    state.terrainMat.vertexColors = true;
    state.terrainMat.color.set(0xffffff);
    state.terrainMat.needsUpdate = true;
    mesh.material = state.terrainMat;
  }

  // paleta de cielo, niebla y agua
  const skyPal = SKY_PALETTES[mode] || SKY_PALETTES.relief;
  skyMat.uniforms.uTop.value.set(skyPal.top);
  skyMat.uniforms.uMid.value.set(skyPal.mid);
  skyMat.uniforms.uBottom.value.set(skyPal.bottom);
  scene.fog.color.set(skyPal.fog);
  scene.background.set(skyPal.fog);
  const seaPal = SEA_PALETTES[mode] || SEA_PALETTES.relief;
  if (state.seaMat) {
    state.seaMat.uniforms.uDeep.value.set(seaPal.deep);
    state.seaMat.uniforms.uShallow.value.set(seaPal.shallow);
    state.seaMat.uniforms.uFoam.value.set(seaPal.foam);
  }
  if (state.farSeaMat) state.farSeaMat.color.set(seaPal.deep).multiplyScalar(mode === 'tech' ? 0.78 : 0.56);
  if (state.contoursMats) {
    const o = mode === 'ortho' ? { minor: 0.20, major: 0.44 } : mode === 'slope' ? { minor: 0.26, major: 0.50 } : { minor: 0.30, major: 0.56 };
    state.contoursMats.minor.opacity = o.minor;
    state.contoursMats.major.opacity = o.major;
  }
  if (state.coastLine) state.coastLine.material.opacity = mode === 'ortho' ? 0.45 : 0.58;
  if (state.roadMats) {
    if (mode === 'tech') {
      state.roadMats.road.color.set('#6f7776');
      state.roadMats.path.color.set('#d2c5ad');
    } else {
      state.roadMats.road.color.set('#4e5458');
      state.roadMats.path.color.set('#cbbda2');
    }
  }
  hemi.intensity = mode === 'ortho' ? 1.00 : mode === 'tech' ? 1.12 : 1.05;
  sun.intensity = mode === 'ortho' ? 2.45 : mode === 'tech' ? 2.55 : 2.55;

  const legend = $('#legend');
  if (legend) legend.classList.toggle('show', mode === 'slope');

  // actualizar etiquetas del DOM (solo si ya existe el DOM)
  $$('.mode-tab').forEach((b) => { if (b.dataset.mode === mode) b.classList.add('active'); else b.classList.remove('active'); });
}

function updateLayerCount() {
  const total = LAYER_KEYS.length;
  const on = LAYER_KEYS.reduce((acc, k) => acc + (state.layersOn[k] ? 1 : 0), 0);
  const el = $('#layer-count');
  if (el) el.textContent = `${on} / ${total}`;
}

function applyLayer(name, on) {
  state.layersOn[name] = on;
  if (name === 'labels') {
    state.activeLabels = on;
    updateLabels();
  } else {
    const g = groups[name];
    if (g) g.visible = on;
  }
  if (name === 'trees') { state.treesOn = on; }
  renderer.shadowMap.needsUpdate = true;
  updateLayerCount();
}

/* ------------------------------------------------------------------ */
/*  Vistas de camara                                                   */
/* ------------------------------------------------------------------ */

function updateViewChips() {
  $$('.cam-row .chip').forEach((b) => b.classList.toggle('active', b.dataset.view === state.currentView));
}

function flyTo(cameraPos, target, duration = 1.25) {
  state.tween = {
    t0: performance.now(),
    dur: duration * 1000,
    fromPos: camera.position.clone(),
    toPos: new THREE.Vector3(...cameraPos),
    fromTarget: controls.target.clone(),
    toTarget: new THREE.Vector3(...target),
  };
}

function setView(name, instant = false) {
  const views = state.meta?.views || {};
  const v = views[name] || views.overview;
  if (!v) return;
  state.currentView = name;
  updateViewChips();
  if (instant) {
    camera.position.set(...v.camera);
    controls.target.set(...v.target);
    controls.update();
    state.tween = null;
  } else {
    flyTo(v.camera, v.target, 1.25);
  }
}

function zoomBy(factor) {
  const dist = camera.position.distanceTo(controls.target);
  if (dist * factor > controls.maxDistance || dist * factor < controls.minDistance) return;
  const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

/* ------------------------------------------------------------------ */
/*  Lectura del terreno                                                */
/* ------------------------------------------------------------------ */

function sampleGrid(arr, E, N) {
  const fi = clamp((E - state.xmin) / state.cell, 0, state.ncols - 1.001);
  const fj = clamp((N - state.ymin) / state.cell, 0, state.nrows - 1.001);
  const i = Math.floor(fi), j = Math.floor(fj);
  const tx = fi - i, ty = fj - j;
  const a = arr[j * state.ncols + i], b = arr[j * state.ncols + i + 1];
  const c = arr[(j + 1) * state.ncols + i], d = arr[(j + 1) * state.ncols + i + 1];
  return lerp(lerp(a, c, ty), lerp(b, d, ty), tx);
}

function initReadout() {
  const el = $('#readout-text');
  const canvasEl = renderer.domElement;
  let raf = 0;
  const run = (ev) => {
    raf = 0;
    if (!state.ready || !state.terrainMesh) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
    state.hover.mouse.x = (x / rect.width) * 2 - 1;
    state.hover.mouse.y = -(y / rect.height) * 2 + 1;
    state.hover.raycaster.setFromCamera(state.hover.mouse, camera);
    const hits = state.hover.raycaster.intersectObject(state.terrainMesh, false);
    if (!hits.length) { el.textContent = 'Mueve el cursor sobre el terreno'; return; }
    const p = hits[0].point;
    const E = p.x + state.cx, N = state.cy - p.z;
    const slope = sampleGrid(state.slopeGrid, E, N);
    el.innerHTML = `<b>E ${fmtInt(E)}</b> · <b>N ${fmtInt(N)}</b> · cota <b>${fmt1(p.y)} m</b> · pendiente <b>${fmt1(slope)} %</b>`;
  };
  canvasEl.addEventListener('pointermove', (ev) => {
    if (raf) return;
    raf = requestAnimationFrame(() => run(ev));
  });
  canvasEl.addEventListener('pointerleave', () => {
    if (el) el.textContent = 'Mueve el cursor sobre el terreno';
  });
}

/* ------------------------------------------------------------------ */
/*  Brújula                                                            */
/* ------------------------------------------------------------------ */

function updateCompass() {
  const dir = camera.getWorldDirection(_v);
  const fl = Math.hypot(dir.x, dir.z) || 1;
  const fx = dir.x / fl, fz = dir.z / fl;
  // derecha en el plano XZ = (-fz, fx); norte = (0, -1)
  const rx = -fz, rz = fx;
  const dotRight = 0 * rx + (-1) * rz;
  const dotFwd = 0 * fx + (-1) * fz;
  const angle = Math.atan2(dotRight, dotFwd);
  const compass = $('#compass');
  if (compass) compass.style.setProperty('--rot', `${angle}rad`);
}

/* ------------------------------------------------------------------ */
/*  Carga de datos y arranque                                          */
/* ------------------------------------------------------------------ */

function fillStats(meta) {
  const s = meta.stats;
  const areaEl = $('#stat-area');
  const reliefEl = $('#stat-relief');
  const palaceEl = $('#stat-palace');
  const treesEl = $('#stat-trees');
  const pointsEl = $('#stat-points');
  if (areaEl) areaEl.textContent = `${fmt1(s.area_ha)} ha`;
  if (reliefEl) reliefEl.textContent = `${fmt1(s.relief)} m`;
  if (palaceEl) palaceEl.textContent = fmtInt(s.n_palace_triangles);
  if (treesEl) treesEl.textContent = fmtInt(s.n_trees);
  if (pointsEl) pointsEl.textContent = `${(s.lidar_points_total / 1e6).toFixed(1)} M`;
  const modalDate = $('#modal-date');
  if (modalDate) modalDate.textContent = `Edición ${meta.created}`;
}

function setupUI() {
  // tabs de modo
  $$('.mode-tab').forEach((b) => b.addEventListener('click', () => applyMode(b.dataset.mode)));
  // capas
  for (const key of LAYER_KEYS) {
    const input = document.getElementById(`layer-${key}`);
    if (!input) continue;
    input.checked = !!state.layersOn[key];
    input.addEventListener('change', () => applyLayer(key, input.checked));
  }
  updateLayerCount();
  // vistas
  $$('.cam-row .chip').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  // zoom / reset / rotacion
  $('#zoom-in')?.addEventListener('click', () => zoomBy(0.82));
  $('#zoom-out')?.addEventListener('click', () => zoomBy(1.22));
  $('#reset-view')?.addEventListener('click', () => setView('overview'));
  $('#toggle-rotate')?.addEventListener('click', (e) => {
    state.autoRotate = !state.autoRotate;
    controls.autoRotate = state.autoRotate;
    e.currentTarget.classList.toggle('active', state.autoRotate);
    toast(state.autoRotate ? 'Órbita automática activada' : 'Órbita automática desactivada');
  });
  // panel movil
  $('#panel-toggle')?.addEventListener('click', () => {
    $('#panel')?.classList.toggle('open');
  });
  // modal
  const modal = $('#info-modal');
  const openModal = () => { modal?.classList.add('open'); modal?.setAttribute('aria-hidden', 'false'); };
  const closeModal = () => { modal?.classList.remove('open'); modal?.setAttribute('aria-hidden', 'true'); };
  $('#open-info')?.addEventListener('click', openModal);
  $$('[data-close-modal]').forEach((el) => el.addEventListener('click', closeModal));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal();
      $('#panel')?.classList.remove('open');
    }
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (e.key >= '1' && e.key <= '4') {
      const m = MODES[Number(e.key) - 1];
      if (m) applyMode(m);
    }
    if (e.key.toLowerCase() === 'r') setView('overview');
  });
  // cancelar vuelo si el usuario interactua
  controls.addEventListener('start', () => {
    state.tween = null;
    if (state.currentView) { state.currentView = null; updateViewChips(); }
    if (window.innerWidth <= 860) $('#panel')?.classList.remove('open');
  });
  // boton del canvas: quitar foco de botones tras click
  renderer.domElement.addEventListener('pointerdown', () => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
}

function initCompassLegend() {
  const bar = $('#legend-bar');
  if (bar) {
    bar.style.background = `linear-gradient(90deg, ${SLOPE_STOPS.map(([t, c]) => `${c} ${(t / 40 * 100).toFixed(1)}%`).join(', ')})`;
  }
  const labels = $('#legend-labels');
  if (labels) labels.innerHTML = ['0', '10', '20', '30', '40+'].map((x) => `<span>${x}${x === '40+' ? '' : ' %'}</span>`).join('');
}

async function loadAll() {
  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();
  setLoader(0.03, 'Leyendo el ámbito y los metadatos…');
  const meta = await fetchJSON(DATA.meta, 'Leyendo el ámbito y los metadatos…', 0.06);
  state.meta = meta;
  state.cx = meta.center_utm[0];
  state.cy = meta.center_utm[1];
  setLoader(0.12, 'Descargando el MDT LiDAR de 2 m…');
  const terrain = await fetchJSON(DATA.terrain, 'Descargando el MDT LiDAR de 2 m…', 0.15);
  state.terrain = terrain;
  state.ncols = terrain.ncols; state.nrows = terrain.nrows; state.cell = terrain.cell;
  state.xmin = terrain.xmin; state.ymin = terrain.ymin; state.ymax = terrain.ymin + (terrain.nrows - 1) * terrain.cell;
  setLoader(0.28, 'Cargando capas, mar y etiquetas…');
  const [layers, sea, labels, veg, contours] = await Promise.all([
    fetchJSON(DATA.layers, 'Cargando viario y toponimia…', 0.30),
    fetchJSON(DATA.sea, 'Cargando la bahía…', 0.32),
    fetchJSON(DATA.labels, 'Cargando etiquetas…', 0.34),
    fetchJSON(DATA.vegetation, 'Detectando el arbolado LiDAR…', 0.36),
    fetchJSON(DATA.contours, 'Trazando curvas de nivel…', 0.38),
  ]);
  state.layers = layers; state.sea = sea; state.labelsData = labels; state.veg = veg; state.contours = contours;
  setLoader(0.45, 'Descargando ortofoto 2025 y modelos 3D…');
  // ortofoto, palacio y edificios en paralelo
  const [ortho, palaceGltf, buildingsGltf, lidar] = await Promise.all([
    loadTexture(texLoader, DATA.ortho),
    loadGLTF(gltfLoader, DATA.palace, 'Cargando el palacio…', 0.5),
    loadGLTF(gltfLoader, DATA.buildings, 'Cargando los edificios…', 0.6),
    fetchJSON(DATA.lidar, 'Preparando la nube LiDAR…', 0.7),
  ]);
  state.lidarData = lidar;
  ortho.colorSpace = THREE.SRGBColorSpace;
  ortho.anisotropy = renderer.capabilities.getMaxAnisotropy();
  ortho.wrapS = THREE.ClampToEdgeWrapping;
  ortho.wrapT = THREE.ClampToEdgeWrapping;
  ortho.needsUpdate = true;
  state.orthoTexture = ortho;

  setLoader(0.78, 'Tejiendo el terreno y la bahía…');
  buildTerrain(terrain, meta);
  buildSea(sea);
  buildRoads(layers);
  buildContours(contours);
  buildTrees(veg);
  buildLidar(lidar);
  buildLabels(labels);
  prepareGLB(palaceGltf.scene, groups.palace);
  prepareGLB(buildingsGltf.scene, groups.buildings);

  // estado inicial de capas
  for (const key of LAYER_KEYS) {
    if (key === 'labels') { state.activeLabels = state.layersOn.labels; continue; }
    if (groups[key]) groups[key].visible = !!state.layersOn[key];
  }
  groups.lidar.visible = false;

  fillStats(meta);
  initCompassLegend();
  setupUI();
  initReadout();
  updateCameraView();
  applyMode(state.mode);
  setView('overview', true);
  state.ready = true;
  renderer.shadowMap.needsUpdate = true;
  setLoader(0.94, 'Encajando luces y sombras…');
  await new Promise((res) => setTimeout(res, 120));
  renderer.shadowMap.needsUpdate = true;
  setLoader(1, 'Listo');
  setTimeout(hideLoader, 180);
}

/* ------------------------------------------------------------------ */
/*  Bucle de animación                                                 */
/* ------------------------------------------------------------------ */

let lastTime = performance.now();
function animate(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // vuelo de camara
  if (state.tween) {
    const tw = state.tween;
    const t = clamp((now - tw.t0) / tw.dur, 0, 1);
    const e = easeInOutCubic(t);
    camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    if (t >= 1) state.tween = null;
  }

  controls.update(dt);
  if (state.seaMat) state.seaMat.uniforms.uTime.value = now / 1000;
  sky.position.copy(camera.position); // cielo infinito
  sky.position.y = 0;
  updateCompass();
  updateLabels();
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ */
/*  Arranque                                                           */
/* ------------------------------------------------------------------ */

function updateCameraView() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  if (w > 860) {
    const panel = $('#panel');
    const shift = panel ? panel.getBoundingClientRect().width * 0.5 : 0;
    // desplaza el centro optico a la zona libre que queda a la derecha del panel
    camera.setViewOffset(w, h, -shift, 0, w, h);
  } else {
    camera.clearViewOffset();
    camera.aspect = w / h;
  }
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', () => {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  updateCameraView();
});

// Acceso de solo lectura para depuracion y comprobaciones automatizadas
window.__miramar = { state, renderer, scene, camera, controls, groups, applyMode, setView, applyLayer };
window.__THREE = THREE;

loadAll()
  .then(() => {
    renderer.setAnimationLoop(animate);
    animate(performance.now());
  })
  .catch((err) => {
    console.error(err);
    const title = $('#loading-title');
    const detail = $('#loading-detail');
    if (title) title.textContent = 'No se pudo cargar el modelo';
    if (detail) detail.textContent = String(err.message || err);
  });
