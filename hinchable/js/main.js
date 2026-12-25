import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createTubeGeometry, TUBE_BASE_Y } from './tube.js';
import { InflatableTube } from './cloth.js';

// ============================================================================
// 1. Estado y referencias del DOM
// ============================================================================

const state = {
  radius: 0.32,
  height: 2.7,
  resolution: 1.0,
  air: 0.9,
  dance: 1.0,
};

const radiusSlider = document.getElementById('radius');
const heightSlider = document.getElementById('height');
const resolutionSlider = document.getElementById('resolution');
const airSlider = document.getElementById('air');
const danceSlider = document.getElementById('dance');

const radiusOut = document.getElementById('radiusOut');
const heightOut = document.getElementById('heightOut');
const resolutionOut = document.getElementById('resolutionOut');
const airOut = document.getElementById('airOut');
const danceOut = document.getElementById('danceOut');

const gustBtn = document.getElementById('gust');
const pauseBtn = document.getElementById('pause');
const resetBtn = document.getElementById('reset');
const menu = document.getElementById('menu');
const hideMenuBtn = document.getElementById('hideMenu');
const showMenuBtn = document.getElementById('showMenu');
const statsEl = document.getElementById('stats') || null;
const airNowEl = document.getElementById('airNow');
const meterFill = document.getElementById('meterFill');
const pausedBadge = document.getElementById('pausedBadge');

// ============================================================================
// 2. Escena, cámara, luces y suelo
// ============================================================================

const BG_COLOR = 0x070b12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG_COLOR);
scene.fog = new THREE.Fog(BG_COLOR, 10, 26);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 60);
camera.position.set(2.9, 2.3, 5.2);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const canvas = renderer.domElement;

scene.add(new THREE.HemisphereLight(0xa9c7ff, 0x121722, 1.25));

const keyLight = new THREE.DirectionalLight(0xfff0da, 2.7);
keyLight.position.set(4.5, 8, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -4.5;
keyLight.shadow.camera.right = 4.5;
keyLight.shadow.camera.top = 6;
keyLight.shadow.camera.bottom = -1;
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 24;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.02;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x6ea8ff, 1.2);
rimLight.position.set(-5, 4, -4);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0xe6efff, 1.15);
fillLight.position.set(-1.5, 2.5, 6);
scene.add(fillLight);

// Suelo
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(14, 64),
  new THREE.MeshStandardMaterial({ color: 0x0c121c, roughness: 0.95, metalness: 0 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.003;
floor.receiveShadow = true;
scene.add(floor);

// Soplador (base del muñeco): se escala en X/Z según el radio
const blower = new THREE.Group();
{
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x273244,
    roughness: 0.42,
    metalness: 0.65,
  });
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 0.07, 48), housingMat);
  drum.position.y = 0.035;
  drum.castShadow = true;
  drum.receiveShadow = true;
  blower.add(drum);

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3a2a12,
    emissive: 0xffb454,
    emissiveIntensity: 1.1,
    roughness: 0.5,
    metalness: 0.2,
  });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.13, 0.035, 10, 48), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.072;
  blower.add(rim);
}
scene.add(blower);

// ============================================================================
// 3. Malla visible del muñeco (se reconstruye al cambiar geometría)
// ============================================================================

function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

// Bandas verticales de colores vivos, como los muñecos inflables de feria
const STRIPE_COLORS = [
  0x2e5fb8, // azul
  0xf7f1e3, // crema
  0xe8613c, // naranja
  0xf5c24c, // amarillo
  0x2b3f8c, // azul profundo
  0xf7f1e3, // crema
  0x4f95e6, // azul cielo
  0xe8613c, // naranja
].map((h) => new THREE.Color(h));

function fillColors(result, colors) {
  const cells = result.triCells;
  const around = result.grid.around;
  const rows = Math.max(1, result.grid.profile - 1);
  const tris = result.triangles.length / 3;

  for (let t = 0; t < tris; t++) {
    const i = cells[t * 2];
    const j = cells[t * 2 + 1];

    const stripe = Math.floor((i * 8) / around) % STRIPE_COLORS.length;
    const base = STRIPE_COLORS[stripe];

    const f = j / rows;
    const grain = hash2(i * 3 + 1, j * 5 + 2);
    const shade = (0.84 + 0.24 * f) * (0.95 + grain * 0.1);

    const r = base.r * shade;
    const g = base.g * shade;
    const b = base.b * shade;
    const o = t * 9;
    for (let k = 0; k < 3; k++) {
      colors[o + k * 3] = r;
      colors[o + k * 3 + 1] = g;
      colors[o + k * 3 + 2] = b;
    }
  }
}

const tubeMesh = new THREE.Mesh(
  new THREE.BufferGeometry(),
  new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.5,
    metalness: 0.05,
    side: THREE.DoubleSide,
  })
);
tubeMesh.castShadow = true;
tubeMesh.receiveShadow = true;
tubeMesh.frustumCulled = false;
scene.add(tubeMesh);

const edgeLines = new THREE.LineSegments(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({
    color: 0xdfe9ff,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
  })
);
edgeLines.frustumCulled = false;
scene.add(edgeLines);

let tube = null;
let cloth = null;

let renderGeo = null;
let posAttr = null;
let norAttr = null;
let renderPositions = null;
let renderNormals = null;
let renderColors = null;

let edgeGeo = null;
let edgeAttr = null;
let edgePositions = null;

let nodeCount = 0;
let triCount = 0;
let edgeCount = 0;

/** Construye (o reconstruye) el muñeco con la geometría y resolución actuales. */
function rebuildTube() {
  if (rebuildTimer) {
    clearTimeout(rebuildTimer);
    rebuildTimer = 0;
  }

  const result = createTubeGeometry({
    radius: state.radius,
    height: state.height,
    density: state.resolution,
  });
  tube = result;

  nodeCount = result.positions.length / 3;
  triCount = result.triangles.length / 3;

  cloth = new InflatableTube({
    positions: result.positions,
    triangles: result.triangles,
    baseRing: result.baseRing,
  });
  edgeCount = cloth.edgeCount;

  // Superficie
  renderPositions = new Float32Array(triCount * 9);
  renderNormals = new Float32Array(triCount * 9);
  renderColors = new Float32Array(triCount * 9);
  fillColors(result, renderColors);

  posAttr = new THREE.BufferAttribute(renderPositions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  norAttr = new THREE.BufferAttribute(renderNormals, 3);
  norAttr.setUsage(THREE.DynamicDrawUsage);

  renderGeo = new THREE.BufferGeometry();
  renderGeo.setAttribute('position', posAttr);
  renderGeo.setAttribute('normal', norAttr);
  renderGeo.setAttribute('color', new THREE.BufferAttribute(renderColors, 3));

  const oldSurfaceGeo = tubeMesh.geometry;
  tubeMesh.geometry = renderGeo;
  if (oldSurfaceGeo) oldSurfaceGeo.dispose();

  // Aristas (articulaciones)
  edgePositions = new Float32Array(edgeCount * 6);
  edgeAttr = new THREE.BufferAttribute(edgePositions, 3);
  edgeAttr.setUsage(THREE.DynamicDrawUsage);
  edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', edgeAttr);

  const oldEdgeGeo = edgeLines.geometry;
  edgeLines.geometry = edgeGeo;
  if (oldEdgeGeo) oldEdgeGeo.dispose();

  // Soplador a escala
  const baseR = result.radius * 1.28 + 0.045;
  blower.scale.set(baseR, 1, baseR);

  if (statsEl) {
    statsEl.textContent = `${nodeCount} nodos · ${triCount} triángulos · ${edgeCount} aristas`;
  }

  surge = 0;
  accumulator = 0;

  syncGeometry();

  if (window.salon) {
    window.salon.cloth = cloth;
    window.salon.tube = tube;
  }
}

function syncGeometry() {
  if (!cloth || !tube) return;
  const p = cloth.pos;
  const tri = tube.triangles;

  for (let t = 0; t < triCount; t++) {
    const a = tri[t * 3] * 3;
    const b = tri[t * 3 + 1] * 3;
    const c = tri[t * 3 + 2] * 3;
    const o = t * 9;

    renderPositions[o] = p[a];
    renderPositions[o + 1] = p[a + 1];
    renderPositions[o + 2] = p[a + 2];
    renderPositions[o + 3] = p[b];
    renderPositions[o + 4] = p[b + 1];
    renderPositions[o + 5] = p[b + 2];
    renderPositions[o + 6] = p[c];
    renderPositions[o + 7] = p[c + 1];
    renderPositions[o + 8] = p[c + 2];
  }
  posAttr.needsUpdate = true;
  renderGeo.computeVertexNormals();

  const edges = cloth.edges;
  for (let e = 0; e < edges.length; e += 2) {
    const a = edges[e] * 3;
    const b = edges[e + 1] * 3;
    const o = e * 3;
    edgePositions[o] = p[a];
    edgePositions[o + 1] = p[a + 1];
    edgePositions[o + 2] = p[a + 2];
    edgePositions[o + 3] = p[b];
    edgePositions[o + 4] = p[b + 1];
    edgePositions[o + 5] = p[b + 2];
  }
  edgeAttr.needsUpdate = true;
}

// ============================================================================
// 4. Cámara, estado de simulación e interfaz
// ============================================================================

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, TUBE_BASE_Y + state.height * 0.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 2.0;
controls.maxDistance = 13;
controls.maxPolarAngle = Math.PI * 0.495;
controls.update();
controls.saveState();

let paused = false;
let simTime = 0;
let accumulator = 0;
let lastTime = performance.now();
let surge = 0;
let rebuildTimer = 0;

const AIR_METER_MAX = 3.0;

function syncOutputs() {
  radiusOut.textContent = state.radius.toFixed(2);
  heightOut.textContent = state.height.toFixed(2);
  resolutionOut.textContent = `×${state.resolution.toFixed(1)}`;
  airOut.textContent = state.air.toFixed(2);
  danceOut.textContent = `×${state.dance.toFixed(2)}`;
}

function updateAirUI(airNow) {
  airNowEl.textContent = airNow.toFixed(2);
  const pct = Math.min(100, (airNow / AIR_METER_MAX) * 100);
  meterFill.style.width = `${pct.toFixed(1)}%`;
}

function setPaused(value) {
  paused = value;
  pauseBtn.textContent = paused ? 'Reanudar' : 'Pausa';
  pauseBtn.classList.toggle('is-active', paused);
  pauseBtn.setAttribute('aria-pressed', String(paused));
  pausedBadge.hidden = !paused;
  accumulator = 0;
}

function setMenuVisible(visible) {
  menu.hidden = !visible;
  hideMenuBtn.setAttribute('aria-expanded', String(visible));
  showMenuBtn.setAttribute('aria-expanded', String(visible));
  showMenuBtn.hidden = visible;
  (visible ? hideMenuBtn : showMenuBtn).focus();
}

/** Chorrazo de aire: subida brusca del flujo del soplador. */
function triggerGust() {
  surge = Math.min(2.0, surge + 1.15);
}

function resetTube() {
  cloth.resetPose();
  surge = 0;
  accumulator = 0;
  updateAirUI(state.air);
  syncGeometry();
}

function scheduleRebuild() {
  if (rebuildTimer) return;
  rebuildTimer = setTimeout(() => {
    rebuildTimer = 0;
    rebuildTube();
    updateAirUI(state.air);
  }, 60);
}

// Sliders de geometría (reconstruyen el muñeco)
radiusSlider.addEventListener('input', () => {
  state.radius = parseFloat(radiusSlider.value);
  syncOutputs();
  scheduleRebuild();
});

heightSlider.addEventListener('input', () => {
  state.height = parseFloat(heightSlider.value);
  syncOutputs();
  scheduleRebuild();
});

resolutionSlider.addEventListener('input', () => {
  state.resolution = parseFloat(resolutionSlider.value);
  syncOutputs();
  scheduleRebuild();
});

// Sliders de aire (en caliente)
airSlider.addEventListener('input', () => {
  state.air = parseFloat(airSlider.value);
  syncOutputs();
  if (paused) updateAirUI(state.air);
});

danceSlider.addEventListener('input', () => {
  state.dance = parseFloat(danceSlider.value);
  syncOutputs();
});

gustBtn.addEventListener('click', triggerGust);
pauseBtn.addEventListener('click', () => setPaused(!paused));
resetBtn.addEventListener('click', resetTube);
hideMenuBtn.addEventListener('click', () => setMenuVisible(false));
showMenuBtn.addEventListener('click', () => setMenuVisible(true));

window.addEventListener('keydown', (e) => {
  const el = e.target;
  const tag = el instanceof HTMLElement ? el.tagName : '';
  const editing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON';

  if (e.code === 'Space') {
    if (editing) return;
    e.preventDefault();
    setPaused(!paused);
  } else if (!editing && (e.key === 'g' || e.key === 'G')) {
    triggerGust();
  } else if (!editing && (e.key === 'r' || e.key === 'R')) {
    resetTube();
  } else if (!editing && (e.key === 'm' || e.key === 'M')) {
    setMenuVisible(menu.hidden);
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
});

// ============================================================================
// 5. Bucle principal
// ============================================================================

const FIXED_DT = 1 / 120;
const MAX_STEPS = 4;

renderer.setAnimationLoop(() => {
  const now = performance.now();
  let frameDt = (now - lastTime) / 1000;
  lastTime = now;
  if (frameDt > 0.05) frameDt = 0.05;
  if (frameDt < 0) frameDt = 0;

  if (!paused && cloth) {
    simTime += frameDt;

    // El chorrazo decae suavemente
    surge *= Math.exp(-frameDt * 2.1);
    if (surge < 0.002) surge = 0;

    // Aire efectivo: soplador + ligera pulsación + chorrazo
    const airNow = Math.min(
      2.8,
      Math.max(0, state.air * (1 + 0.05 * Math.sin(simTime * 5.3)) + surge)
    );

    accumulator += frameDt;
    let steps = 0;
    while (accumulator >= FIXED_DT && steps < MAX_STEPS) {
      cloth.step(FIXED_DT, simTime, airNow, state.dance);
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_STEPS) accumulator = 0;

    updateAirUI(airNow);
    syncGeometry();
  }

  controls.update();
  renderer.render(scene, camera);
});

// Acceso de depuración / experimentación desde la consola del navegador
window.salon = {
  cloth: null,
  tube: null,
  scene,
  camera,
  renderer,
  controls,
  state,
  get paused() {
    return paused;
  },
  setPaused,
  triggerGust,
  resetTube,
};

window.salon.cloth = cloth;
window.salon.tube = tube;

syncOutputs();
rebuildTube();
updateAirUI(state.air);
