import { createTerrain3D } from './terrain3d.js';
import { createDetalleModel, makeHaloFootprint, footprintDisplacement, REGION_UTM } from './detalle_castros.js';

const siteCategories = [
  { id: 'tumulo', label: 'Túmulos', color: '#b97a2c' },
  { id: 'dolmen', label: 'Dólmenes', color: '#c2971e' },
  { id: 'cromlech', label: 'Cromlechs', color: '#5f8f4d' },
  { id: 'monolito', label: 'Monolitos', color: '#c0583a' },
  { id: 'cista', label: 'Cistas', color: '#8664b3' },
  { id: 'castillo', label: 'Castillos', color: '#5f7c9c' },
  { id: 'otro', label: 'Otros', color: '#8f8f7a' }
];
const categoryById = new Map(siteCategories.map((category) => [category.id, category]));
categoryById.set('castro', { id: 'castro', label: 'Castro', color: '#b0472a' });

const DEFAULT_3D_STATUS = 'Arrastra para girar · rueda para acercar';
const DEFAULT_2D_STATUS = 'Explora el mapa · acerca o selecciona un punto';

// Castros con modelo 3D detallado propio (carpetas dentro de caminos-milenarios/).
// El detalle (MDE 1 m + halo 2,5 m + murallas + capas) se incrusta en la escena regional con las
// coordenadas UTM reales y escala 1/1000; `summit` es la cumbre real en coordenadas locales del MDE
// (m, relativa a z_base) y `dir`/`distanceKm` reproducen el encuadre inicial del visor local:
//   Intxur:    cámara (472, 814, 1024) → objetivo (-218.5, 314.25, 121.5) m  → dist 1.241 km · 1.241·tan20/tan19 = 1.31 km
//   Murumendi: cámara (330, 560, 470)  → objetivo (-26, 300, 23) m           → dist 0.628 km · 0.628·tan20/tan19 = 0.66 km
// `sinkDepth`: hundimiento (m) del relieve regional (malla 220 m) bajo el halo para que no asome.
const DETALLE_CASTROS = {
  'castro-intxur': {
    title: 'Intxur',
    src: './intxur/index.html',
    note: 'MDE LiDAR 1 m (1200 × 1200 m) + halo 2,5 m (2 × 2 km) · 11 muros + 2 fosos + 3 puertas',
    dir: [0.6031, 0.1219, 0.7883],      // ≈7° de elevación (cámara muy baja, casi a ras de suelo)
    distanceKm: 0.62,
    minDistanceKm: 0.06,
    maxDistanceKm: 3.4,
    summit: [-30, 302, 61],             // centro del recinto amurallado (731 m); la cumbre está en (-219,5, 314,25, 122,5)
    sinkDepth: 90,
    baseUrl: './intxur/data/',
    files: {
      dtmJson: 'intxur_dtm.json', dtmBin: 'intxur_dtm_1m.bin',
      walls: 'murallas.json',
      lazJson: 'laz_recorte.json', lazBin: 'laz_recorte.bin',
      ortho: 'ortofoto.jpg',
      haloJson: 'intxur_halo.json', haloBin: 'intxur_halo.bin'
    },
    layers: ['mde', 'orto', 'murallas', 'suelo', 'hierba', 'arboles']
  },
  'castro-murumendi': {
    title: 'Murumendi',
    src: './murumendi/index.html',
    note: 'MDE LiDAR 1 m (600 × 600 m) + halo 2,5 m (2 × 2 km) · 2 muros',
    dir: [0.6185, 0.1219, 0.7764],      // ≈7° de elevación (cámara muy baja, casi a ras de suelo)
    distanceKm: 0.42,
    minDistanceKm: 0.04,
    maxDistanceKm: 2.6,
    summit: [-55, 303, 20],             // centro del recinto amurallado (863 m), no la cumbre (866,9 m)
    sinkDepth: 80,
    baseUrl: './murumendi/data/',
    files: {
      dtmJson: 'murumendi_dtm.json', dtmBin: 'murumendi_dtm_1m.bin',
      walls: 'murallas.json',
      lazJson: 'laz_recorte.json', lazBin: 'laz_recorte.bin',
      ortho: 'ortofoto.jpg',
      haloJson: 'murumendi_halo.json', haloBin: 'murumendi_halo.bin'
    },
    labels: [
      ['Cumbre, 867 m', -25.5, 23.5, 8],
      ['Cráter / roquedo N', -64, -32, 8],
      ['Acantilado SE', -8, 98, 8],
      ['Rocas NE', -46, -70, 12]
    ],
    layers: ['mde', 'orto', 'murallas', 'etiquetas', 'suelo', 'hierba', 'arboles']
  }
};

const DETAIL_LAYERS = [
  { id: 'mde', label: 'MDE 1 m', color: '#b9b3a2' },
  { id: 'orto', label: 'Ortofoto', color: '#5f8a4c' },
  { id: 'murallas', label: 'Murallas', color: '#f0e8d4' },
  { id: 'etiquetas', label: 'Etiquetas', color: '#ffffff' },
  { id: 'suelo', label: 'LiDAR suelo', color: '#d6b268', rgb: 'RGB' },
  { id: 'hierba', label: 'LiDAR hierba', color: '#9ccf6a', rgb: 'RGB' },
  { id: 'arboles', label: 'LiDAR árboles', color: '#2f7a3a', rgb: 'RGB→verdes' }
];

// Capas activas al abrir cualquier detalle en el visor integrado: MDE + murallas + los tres
// niveles LiDAR (suelo, hierba/matorral, árboles) en su color RGB original (árboles → verdes).
const DETAIL_DEFAULT_STATE = { mde: true, orto: false, murallas: true, etiquetas: false, suelo: true, hierba: true, arboles: true };
const DETAIL_DEFAULT_RGB = { suelo: true, hierba: true, arboles: true };

const map = L.map('map', {
  zoomControl: false,
  preferCanvas: true,
  minZoom: 7,
  maxZoom: 18,
  zoomSnap: 0.25
}).setView([43.12, -2.15], 9);
const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.control.scale({ position: 'bottomright', metric: true, imperial: false, maxWidth: 110 }).addTo(map);

const status = document.getElementById('map-status');
const castroCount = document.getElementById('castro-count');
const routeCount = document.getElementById('route-count');
const castroLayerCount = document.getElementById('castro-layer-count');
const routeLayerCount = document.getElementById('route-layer-count');
const categoryList = document.getElementById('category-list');
const searchInput = document.getElementById('search-input');
const searchResults = document.getElementById('search-results');
const featureCard = document.getElementById('feature-card');
const castroToggle = document.getElementById('castros-toggle');
const routeToggle = document.getElementById('routes-toggle');
const reliefToggle = document.getElementById('relief-toggle');
const mapWrap = document.getElementById('map-wrap');
const mapContainer = document.getElementById('map');
const terrainContainer = document.getElementById('terrain3d');
const labelsContainer = document.getElementById('terrain-labels');
const mapNoteText = document.getElementById('map-note-text');
const mode3dButton = document.getElementById('mode-3d');
const mode2dButton = document.getElementById('mode-2d');
const exaggerationInput = document.getElementById('exaggeration');
const exagValue = document.getElementById('exag-value');
const paletteToggle = document.getElementById('palette-toggle');
const paletteLabel = document.getElementById('palette-label');
const paletteDots = document.getElementById('palette-dots');
const shadowsToggle = document.getElementById('shadows-toggle');
const detalleView = document.getElementById('detalle');
const detalleFrame = document.getElementById('detalle-frame');
const detalleTitle = document.getElementById('detalle-title');
const detalleNote = document.getElementById('detalle-note');
const detalleBack = document.getElementById('detalle-back');
const detalleCapas = document.getElementById('detalle-capas');
const detalleInfo = document.getElementById('detalle-info');
const detalle = { open: false, token: 0 };
// Caché de modelos de detalle por castro (metadatos ligeros + modelo Three.js ya construido).
// Al activar un castro se activan los dos (Intxur y Murumendi) para que uno sea visible desde el otro.
const detailCaches = new Map();
let detailPrimaryUid = null;
let detalleBarButtons = new Map();
let detalleRgbChecks = new Map();
let detalleBusyFlag = false;

const featureByUid = new Map();
const leafletLookup = new Map();
const leafletCategoryLayers = new Map();
let leafletCastrosLayer = null;
let leafletRouteGroup = null;
let leafletRouteTop = null;
let terrainLayer2d = null;
let initialBounds = null;
let allFeatures = [];
let allSites = [];
let allRoutes = [];
let allCastros = [];
let terrain3dData = null;
let terrain3d = null;
let currentMode = '3d';
let hasShown2d = false;
let hoveredUid3d = null;
let castrosEnabled = true;
let routesEnabled = true;
const categoryEnabled = new Map(siteCategories.map((category) => [category.id, true]));
const categoryCheckboxes = new Map();

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

function safeText(value, fallback = '') {
  const text = String(value || '').trim();
  return text || fallback;
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

function modelDetailFor(uid) {
  return DETALLE_CASTROS[uid] || null;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function waitFrameLoad(frame, timeout = 15000) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      frame.removeEventListener('load', done);
      resolve();
    };
    frame.addEventListener('load', done);
    setTimeout(done, timeout);
  });
}

/* ============================================================================
   DETALLE 3D INTEGRADO EN LA ESCENA REGIONAL
   El MDE de 1 m, el halo de 2,5 m y las capas del castro se incrustan en el mismo
   renderer/escena/cámara del relieve regional (coordenadas UTM reales, escala 1/1000).
   El vuelo de cámara y el fundido los gestiona terrain3d.js.
   ============================================================================ */
function setDetalleInfoText(text) {
  if (!detalleInfo) return;
  detalleInfo.textContent = text || '';
  detalleInfo.hidden = !text;
}

function setDetalleBusy(busy) {
  detalleBusyFlag = !!busy;
  for (const btn of detalleBarButtons.values()) btn.disabled = detalleBusyFlag;
  for (const { cb } of detalleRgbChecks.values()) cb.disabled = detalleBusyFlag;
  if (detalleBusyFlag) setDetalleInfoText('cargando capa…');
}

function primaryDetailModel() {
  const entry = detailPrimaryUid ? detailCaches.get(detailPrimaryUid) : null;
  if (entry && entry.model) return entry.model;
  return terrain3d && typeof terrain3d.getDetailModel === 'function' ? terrain3d.getDetailModel() : null;
}

function activeDetailModels() {
  if (terrain3d && typeof terrain3d.getDetailModels === 'function') {
    const models = terrain3d.getDetailModels();
    if (models.length) return models;
  }
  const model = primaryDetailModel();
  return model ? [model] : [];
}

function syncDetalleBar() {
  const model = primaryDetailModel();
  if (!model) return;
  for (const [id, btn] of detalleBarButtons) {
    btn.classList.toggle('on', !!model.state[id]);
    btn.disabled = detalleBusyFlag;
  }
  for (const [id, { cb, label }] of detalleRgbChecks) {
    const on = !!model.rgbMode[id];
    if (cb.checked !== on) cb.checked = on;
    cb.disabled = detalleBusyFlag;
    label.classList.toggle('on', on);
  }
  if (!detalleBusyFlag) setDetalleInfoText(model.infoText);
}

function buildDetalleBar(cfg) {
  if (!detalleCapas) return;
  detalleCapas.replaceChildren();
  detalleBarButtons = new Map();
  detalleRgbChecks = new Map();
  const allowed = cfg.layers || [];
  for (const def of DETAIL_LAYERS) {
    if (!allowed.includes(def.id)) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detalle-layer';
    btn.dataset.layer = def.id;
    const sw = document.createElement('i');
    sw.className = 'sw';
    sw.style.background = def.color;
    btn.append(sw, document.createTextNode(def.label));
    btn.addEventListener('click', () => onDetalleLayerClick(def.id));
    if (def.rgb) {
      const grp = document.createElement('span');
      grp.className = 'detalle-grp';
      const label = document.createElement('label');
      label.className = 'detalle-rgb';
      label.title = 'Color original del LAZ en esta capa';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.rgb = def.id;
      cb.addEventListener('change', () => onDetalleRgbChange(def.id, cb.checked));
      label.append(cb, document.createTextNode(def.rgb));
      grp.append(btn, label);
      detalleCapas.append(grp);
      detalleRgbChecks.set(def.id, { cb, label });
    } else {
      detalleCapas.append(btn);
    }
    detalleBarButtons.set(def.id, btn);
  }
  detalleCapas.hidden = false;
  setDetalleInfoText('');
}

async function onDetalleLayerClick(id) {
  const models = activeDetailModels();
  if (!models.length || detalleBusyFlag) return;
  setDetalleBusy(true);
  try {
    for (const model of models) await model.toggleLayer(id);
  } catch (error) {
    console.error('Capa de detalle:', error);
  } finally {
    setDetalleBusy(false);
    syncDetalleBar();
  }
}

async function onDetalleRgbChange(id, checked) {
  const models = activeDetailModels();
  if (!models.length || detalleBusyFlag) return;
  setDetalleBusy(true);
  try {
    for (const model of models) await model.toggleRGB(id, checked);
  } catch (error) {
    console.error('Color de capa de detalle:', error);
  } finally {
    setDetalleBusy(false);
    syncDetalleBar();
  }
}

async function loadDetailMeta(uid, cfg) {
  const existing = detailCaches.get(uid);
  if (existing && existing.meta && existing.haloMeta) return existing;
  const base = cfg.baseUrl.endsWith('/') ? cfg.baseUrl : `${cfg.baseUrl}/`;
  const [meta, haloMeta] = await Promise.all([
    fetch(base + cfg.files.dtmJson).then((r) => { if (!r.ok) throw new Error('No se pudo cargar el MDE detallado'); return r.json(); }),
    fetch(base + cfg.files.haloJson).then((r) => { if (!r.ok) throw new Error('No se pudo cargar el halo del detalle'); return r.json(); })
  ]);
  const entry = existing || { uid, model: null, promise: null };
  entry.meta = meta;
  entry.haloMeta = haloMeta;
  entry.footprint = makeHaloFootprint(meta, haloMeta, cfg.sinkDepth ?? 90);
  if (!entry.promise) entry.promise = null;
  detailCaches.set(uid, entry);
  return entry;
}

function ensureDetailModel(uid, cfg) {
  const entry = detailCaches.get(uid);
  if (!entry) return Promise.reject(new Error('Metadatos del detalle no cargados'));
  if (entry.model) return Promise.resolve(entry.model);
  if (entry.promise) return entry.promise;
  const footprint = entry.footprint;
  const meta = entry.meta;
  const haloMeta = entry.haloMeta;
  // altura del relieve regional ya hundido bajo la huella: el halo empalma con él en su borde
  const regionalHeightMeters = (utmX, utmY) => terrain3d.baseElevationMetersAtUtm(utmX, utmY) - footprintDisplacement(footprint, utmX, utmY);
  entry.promise = createDetalleModel({
    baseUrl: cfg.baseUrl,
    files: cfg.files,
    renderer: terrain3d.getRenderer(),
    integrated: true,
    footprint,
    awaitInitialLaz: true,   // el vuelo espera a que los modelos 3D estén completos (incluido LiDAR)
    regionalHeightMeters,
    regionalColorAt: terrain3d.regionalColorAtUtm,
    labels: cfg.labels || null,
    preloaded: { meta, haloMeta },
    // Capa de caminos: la cinta regional sigue activa y el detalle dibuja su tramo drapeado
    routes: terrain3dData && Array.isArray(terrain3dData.routes) ? terrain3dData.routes : null,
    // Capas activas al abrir el detalle: MDE + murallas + LiDAR suelo/hierba/árboles con su RGB
    initialState: DETAIL_DEFAULT_STATE,
    initialRgb: DETAIL_DEFAULT_RGB,
    onProgress: (text) => { if (detalle.open && detailPrimaryUid === uid) setDetalleInfoText(text); },
    onUpdate: () => { if (detalle.open && detailPrimaryUid === uid) syncDetalleBar(); },
    onError: (error) => { console.error('Detalle:', error); }
  }).then((model) => {
    entry.model = model;
    entry.promise = null;
    return model;
  }).catch((error) => {
    entry.promise = null;
    throw error;
  });
  return entry.promise;
}

function detailTargetKm(meta, cfg) {
  const [cx, cy] = meta.center_utm;
  const [sx, sy, sz] = cfg.summit;
  return {
    x: (cx + sx - REGION_UTM.x0) / 1000,
    y: (meta.z_base + sy) / 1000,
    z: (REGION_UTM.z0 - (cy - sz)) / 1000
  };
}

// Zoom cinematográfico: la cámara vuela hasta la cumbre real del MDE de 1 m; mientras tanto se
// construye el modelo detallado, que se funde incrustado en la escena con el halo de 2,5 m.
async function openCastroDetail(uid) {
  const cfg = modelDetailFor(uid);
  if (!cfg || !detalleView) return false;
  if (detalle.open) return true;
  detalle.open = true;
  detailPrimaryUid = uid;
  const token = ++detalle.token;
  detalleTitle.textContent = cfg.title;
  detalleNote.textContent = cfg.note;
  detalleView.hidden = false;
  detalleView.classList.remove('visible', 'is-fallback');
  setDetalleBusy(false);

  if (!terrain3d) {
    // Respaldo sin visor 3D: iframe del visor independiente
    detalleView.classList.add('is-fallback');
    const loaded = waitFrameLoad(detalleFrame);
    detalleFrame.src = `${cfg.src}?embed=1`;
    await Promise.race([loaded, wait(2500)]);
    if (token !== detalle.token) return false;
    detalleView.classList.add('visible');
    detalleBack.focus({ preventScroll: true });
    return true;
  }
  if (currentMode !== '3d') setMode('3d', { keepDetail: true });
  if (terrain3d.isCineActive()) terrain3d.abortCine();   // p. ej. si aún estaba saliendo del detalle anterior
  mapWrap.classList.add('is-zooming');
  terrain3d.setDetailZoom(true);                          // foco en el castro: oculta castros, hitos y etiquetas; la capa de caminos sigue activa
  buildDetalleBar(cfg);
  setDetalleBusy(true);
  setDetalleInfoText('cargando detalle…');

  // Ambos castros con modelo propio se activan a la vez: el principal fija el encuadre y el otro
  // se incrusta y queda visible desde él (5,4 km de distancia).
  const otherUid = Object.keys(DETALLE_CASTROS).find((key) => key !== uid) || null;
  const otherCfg = otherUid ? DETALLE_CASTROS[otherUid] : null;
  let cache;
  let otherCache = null;
  try {
    [cache, otherCache] = await Promise.all([
      loadDetailMeta(uid, cfg),
      otherUid
        ? loadDetailMeta(otherUid, otherCfg).catch((error) => {
            console.warn(`No se pudo cargar el metadato de ${otherUid}:`, error);
            return null;
          })
        : Promise.resolve(null)
    ]);
  } catch (error) {
    console.error(error);
    if (token !== detalle.token) return false;
    detalle.open = false;
    detailPrimaryUid = null;
    detalleView.hidden = true;
    detalleCapas.hidden = true;
    setDetalleInfoText('');
    mapWrap.classList.remove('is-zooming');
    terrain3d.setDetailZoom(false);
    updateStatus('No se pudo cargar el modelo detallado.', true);
    return false;
  }
  if (token !== detalle.token) return false;

  const activeUids = [uid, ...(otherCache ? [otherUid] : [])];
  const target = detailTargetKm(cache.meta, cfg);
  let maxDistanceKm = cfg.maxDistanceKm;
  if (otherCache) {
    const otherTarget = detailTargetKm(otherCache.meta, otherCfg);
    const between = Math.hypot(target.x - otherTarget.x, target.y - otherTarget.y, target.z - otherTarget.z);
    maxDistanceKm = Math.max(maxDistanceKm, between + 2.6);   // permite alejarse lo justo para ver el otro castro
  }
  const detailOpts = { minDistanceKm: cfg.minDistanceKm, maxDistanceKm };

  // retirar modelos incrustados que no formen parte de los castros activos
  if (typeof terrain3d.getDetailModelUids === 'function') {
    for (const attachedUid of terrain3d.getDetailModelUids()) {
      if (activeUids.includes(attachedUid)) continue;
      terrain3d.detachDetailModel(attachedUid);
      const stale = detailCaches.get(attachedUid);
      if (stale) stale.model = null;
    }
  }
  const footprints = activeUids.map((u) => detailCaches.get(u)).filter(Boolean).map((e) => e.footprint);
  terrain3d.setDetailFootprints(footprints, 0);   // huellas definidas pero sin hundir hasta revelar el detalle

  // construir (o reutilizar) los modelos en paralelo al vuelo; si ya estaban en memoria se
  // restablecen las capas activas por defecto antes de volver a mostrarlos
  const prepareModel = (modelUid, entry, modelCfg) => {
    if (entry.model) {
      if (typeof entry.model.applyPreset === 'function') entry.model.applyPreset(DETAIL_DEFAULT_STATE, DETAIL_DEFAULT_RGB);
      return Promise.resolve(entry.model);
    }
    return ensureDetailModel(modelUid, modelCfg).catch((error) => {
      console.error(`No se pudo cargar el detalle de ${modelUid}:`, error);
      return null;
    });
  };
  const modelsPromise = Promise.all([
    prepareModel(uid, cache, cfg),
    otherCache && otherUid ? prepareModel(otherUid, otherCache, otherCfg) : Promise.resolve(null)
  ]).then(([primary, secondary]) => {
    if (token === detalle.token && detalle.open) {
      // primero el secundario: cuando el vuelo detecte el principal, ambos estarán ya incrustados
      if (secondary && otherUid) terrain3d.setDetailModel(secondary, { uid: otherUid, ...detailOpts });
      if (primary) terrain3d.setDetailModel(primary, { uid, ...detailOpts });
    }
    return { primary, secondary };
  });

  // La cámara termina muy cerca del suelo y del castro destino, situada en el lado opuesto al
  // segundo castro para mirar en su dirección: el castro visitado queda en primer plano y el otro
  // asoma al fondo, a 5,4 km. Si no hay segundo modelo, se usa el encuadre propio del castro.
  let finalDir = cfg.dir;
  if (otherCache) {
    const otherTarget = detailTargetKm(otherCache.meta, otherCfg);
    const dx = otherTarget.x - target.x;
    const dz = otherTarget.z - target.z;
    const len = Math.hypot(dx, dz);
    if (len > 1e-4) {
      const eps = 7 * Math.PI / 180;
      const ce = Math.cos(eps);
      finalDir = [(-dx / len) * ce, Math.sin(eps), (-dz / len) * ce];
    }
  }
  // El vuelo espera en la pose regional a que los modelos estén incrustados, los activa/funde ahí
  // mismo (aunque estemos lejos) y después hace la espiral de zoom alrededor del castro.
  const flightPromise = terrain3d.flyIntoCastro(uid, {
    dir: finalDir,
    distanceKm: cfg.distanceKm,
    duration: 18000,
    target,
    waitForModel: true,
    waitForUids: [uid]
  });
  const { primary: model, secondary: otherModel } = await modelsPromise;
  if (token !== detalle.token) return false;
  if (!model) {
    terrain3d.cancelDetailWait();
    await flightPromise;
    if (token !== detalle.token) return false;
    closeCastroDetail({ instant: true });
    updateStatus('No se pudo cargar el modelo detallado.', true);
    return false;
  }
  const flew = await flightPromise;
  if (token !== detalle.token) return false;
  if (!flew) {
    detalle.open = false;
    detailPrimaryUid = null;
    detalleView.hidden = true;
    detalleCapas.hidden = true;
    setDetalleInfoText('');
    setDetalleBusy(false);
    mapWrap.classList.remove('is-zooming');
    terrain3d.setDetailZoom(false);
    terrain3d.clearDetailFootprint();
    return false;
  }
  if (!terrain3d.hasDetailModel(uid)) terrain3d.setDetailModel(model, { uid, ...detailOpts });
  if (otherModel && otherUid && !terrain3d.hasDetailModel(otherUid)) {
    terrain3d.setDetailModel(otherModel, { uid: otherUid, ...detailOpts });
  }
  setDetalleBusy(false);
  syncDetalleBar();
  detalleView.classList.add('visible');
  detalleBack.focus({ preventScroll: true });
  return true;
}

function closeCastroDetail(opts = {}) {
  if (!detalle.open) return;
  detalle.open = false;
  const token = ++detalle.token;
  detalleView.classList.remove('visible');
  detalleBack.blur();
  const instant = !!opts.instant || currentMode !== '3d' || !terrain3d || !terrain3d.isCineActive();
  if (instant) {
    if (terrain3d) {
      terrain3d.abortCine();       // restaura la pose regional, oculta el detalle y el relieve original
      terrain3d.setDetailZoom(false);
      terrain3d.clearDetailFootprint();
    }
    detalleView.hidden = true;
    detalleView.classList.remove('is-fallback');
    detalleFrame.src = 'about:blank';
    detalleCapas.hidden = true;
    setDetalleInfoText('');
    setDetalleBusy(false);
    detailPrimaryUid = null;
    mapWrap.classList.remove('is-zooming');
    return;
  }
  // Salida: los modelos detallados se funden y la cámara retrocede hasta la pose regional guardada
  setDetalleBusy(true);
  (async () => {
    await terrain3d.flyOutOfCastro({ duration: 3200, orbit: -0.35 });
    if (token !== detalle.token) return;
    detalleView.hidden = true;
    detalleView.classList.remove('is-fallback');
    detalleFrame.src = 'about:blank';
    detalleCapas.hidden = true;
    setDetalleInfoText('');
    setDetalleBusy(false);
    detailPrimaryUid = null;
    mapWrap.classList.remove('is-zooming');
    terrain3d.setDetailZoom(false);
    terrain3d.clearDetailFootprint();
  })();
}

function formatNumber(value, decimals = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '';
  return Number(value).toLocaleString('es-ES', { maximumFractionDigits: decimals });
}

function featureName(feature) {
  const props = feature.properties || {};
  if (props.kind === 'route') return safeText(props.name, 'Caminos milenarios');
  if (props.kind === 'castro') return safeText(props.name, 'Castro sin nombre');
  return safeText(props.name, 'Yacimiento sin nombre');
}

function featureSubtitle(feature) {
  const props = feature.properties || {};
  if (props.kind === 'route') return `Red de caminos · ${props.segmentCount || 0} tramos`;
  if (props.kind === 'castro') return `Castro · ${safeText(props.municipality, 'Gipuzkoa')}`;
  return safeText(props.categoryLabel, 'Yacimiento');
}

function coordinatesOf(feature) {
  const geometry = feature.geometry;
  if (!geometry) return null;
  if (geometry.type === 'Point') return geometry.coordinates;
  const findFirst = (coords) => {
    if (!Array.isArray(coords)) return null;
    if (typeof coords[0] === 'number') return coords;
    for (const child of coords) {
      const found = findFirst(child);
      if (found) return found;
    }
    return null;
  };
  return findFirst(geometry.coordinates);
}

function popupContent(feature) {
  const props = feature.properties || {};
  const wrapper = document.createElement('div');
  const name = document.createElement('strong');
  name.className = 'popup-title';
  name.textContent = featureName(feature);
  const type = document.createElement('span');
  type.className = 'popup-subtitle';
  type.textContent = props.kind === 'route'
    ? `Red de caminos · ${props.segmentCount || 0} tramos`
    : props.kind === 'castro'
      ? 'Castro de la Edad del Hierro'
      : safeText(props.categoryLabel, 'Yacimiento');
  wrapper.append(name, type);
  if (props.description) {
    const description = document.createElement('div');
    description.className = 'popup-description';
    description.textContent = props.description;
    wrapper.append(description);
  }
  if (props.alsoInRouteKml) {
    const note = document.createElement('div');
    note.className = 'popup-note';
    note.textContent = 'Aparece como punto en el KML de caminos: es un dólmen, no un castro.';
    wrapper.append(note);
  }
  const model = props.kind === 'castro' ? modelDetailFor(props.uid) : null;
  if (model) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'popup-model';
    button.textContent = 'Abrir modelo 3D detallado →';
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      openCastroDetail(props.uid);
    });
    wrapper.append(button);
  }
  return wrapper;
}

function detailCard(feature) {
  const props = feature.properties || {};
  const isRoute = props.kind === 'route';
  const isCastro = props.kind === 'castro';
  const label = isRoute
    ? 'RED DE CAMINOS'
    : isCastro
      ? 'CASTRO DE GIPUZKOA'
      : safeText(props.categoryLabel, 'YACIMIENTO').toUpperCase();
  const description = safeText(props.description, isCastro
    ? 'Yacimiento documentado en la capa de castros de Gipuzkoa.'
    : isRoute
      ? 'Red de caminos milenarios.'
      : 'Punto recogido en el inventario arqueológico.');
  const coordinates = coordinatesOf(feature);
  const meta = [];

  if (isRoute) {
    meta.push(`${props.segmentCount || 0} tramos`);
    if (props.lengthKm) meta.push(`${formatNumber(props.lengthKm, 1)} km`);
    meta.push('Línea continua');
  } else if (isCastro) {
    if (props.municipality) meta.push(props.municipality);
    if (props.altitudeM) meta.push(`${formatNumber(props.altitudeM, 0)} m`);
    if (props.areaHa) meta.push(`${formatNumber(props.areaHa, 1)} ha`);
    if (props.period) meta.push(props.period);
    if (props.alias) meta.push(props.alias);
  } else if (props.alsoInRouteKml) {
    meta.push('Dólmen · también en el KML');
  }
  if (coordinates && !isRoute) {
    meta.push(`${coordinates[1].toFixed(5)}° N · ${Math.abs(coordinates[0]).toFixed(5)}° O`);
  }

  featureCard.replaceChildren();
  const top = document.createElement('div');
  top.className = 'feature-card-top';
  const kicker = document.createElement('span');
  kicker.className = 'feature-kicker';
  kicker.textContent = label;
  const pin = document.createElement('span');
  pin.className = 'pin-icon';
  pin.setAttribute('aria-hidden', 'true');
  pin.textContent = '↗';
  top.append(kicker, pin);

  const heading = document.createElement('h2');
  heading.textContent = featureName(feature);
  const copy = document.createElement('p');
  copy.textContent = description;
  const metaRow = document.createElement('div');
  metaRow.className = 'feature-meta';
  meta.forEach((value, index) => {
    const tag = document.createElement('span');
    tag.className = `feature-tag${isCastro && index === 0 ? ' accent' : ''}`;
    tag.textContent = value;
    metaRow.append(tag);
  });
  featureCard.append(top, heading, copy, metaRow);

  if (isCastro && props.origin) {
    const origin = document.createElement('div');
    origin.className = 'feature-origin';
    origin.textContent = `Origen: ${props.origin}${props.coordinateNote ? ` · ${props.coordinateNote}` : ''}`;
    featureCard.append(origin);
  }
  if (props.alsoInRouteKml) {
    const note = document.createElement('div');
    note.className = 'feature-origin';
    note.textContent = 'El KML de caminos lo incluye como punto, pero es un dólmen: ya estaba en la capa de yacimientos de Aranzadi y no se cuenta como castro.';
    featureCard.append(note);
  }
  if (Array.isArray(props.sources) && props.sources.length) {
    const links = document.createElement('div');
    links.className = 'feature-links';
    for (const source of props.sources) {
      if (!source || !source.url) continue;
      const link = document.createElement('a');
      link.className = 'feature-link';
      link.href = source.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `${safeText(source.label, 'Fuente')} ↗`;
      links.append(link);
    }
    featureCard.append(links);
  }
  const model = isCastro ? modelDetailFor(props.uid) : null;
  if (model) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'feature-model';
    button.id = 'abrir-detalle';
    const label = document.createElement('span');
    label.textContent = 'Abrir modelo 3D detallado →';
    const note = document.createElement('small');
    note.textContent = model.note;
    label.append(note);
    button.append(label);
    button.addEventListener('click', () => openCastroDetail(props.uid));
    featureCard.append(button);
  }
}

function updateStatus(message, hide = false) {
  status.textContent = message;
  status.classList.toggle('hidden', hide);
}

function ensureFeatureVisible(feature) {
  const props = feature.properties || {};
  let changed = false;
  if (props.kind === 'castro') {
    if (!castrosEnabled) {
      castrosEnabled = true;
      castroToggle.checked = true;
      changed = true;
    }
  } else if (props.kind === 'route') {
    if (!routesEnabled) {
      routesEnabled = true;
      routeToggle.checked = true;
      changed = true;
    }
  } else {
    const category = props.category || 'otro';
    if (categoryEnabled.has(category) && !categoryEnabled.get(category)) {
      categoryEnabled.set(category, true);
      const checkbox = categoryCheckboxes.get(category);
      if (checkbox) checkbox.checked = true;
      changed = true;
    }
  }
  if (changed) applyLayerVisibility();
}

function focusFeature(feature) {
  const props = feature.properties || {};
  closeCastroDetail({ instant: true });
  detailCard(feature);
  const uid = props.uid;
  if (currentMode === '3d') {
    if (terrain3d) terrain3d.focusUid(uid, props.kind);
    return;
  }
  const layer = leafletLookup.get(uid);
  if (!layer) return;
  if (props.kind === 'route') {
    const target = leafletRouteTop || layer;
    if (target.getBounds) map.fitBounds(target.getBounds().pad(0.12), { maxZoom: 14 });
  } else if (layer.getLatLng) {
    map.setView(layer.getLatLng(), Math.max(map.getZoom(), 14), { animate: true });
    if (layer.openPopup) layer.openPopup();
  }
}

function createSearchResults(query) {
  const needle = normalize(query);
  if (!needle) {
    searchResults.hidden = true;
    searchResults.replaceChildren();
    return;
  }
  const matches = allFeatures.filter((feature) => {
    const props = feature.properties || {};
    const haystack = `${featureName(feature)} ${props.alias || ''} ${props.municipality || ''} ${props.categoryLabel || ''} ${props.description || ''} ${props.folder || ''}`;
    return normalize(haystack).includes(needle);
  }).slice(0, 10);

  searchResults.replaceChildren();
  if (!matches.length) {
    const empty = document.createElement('div');
    empty.className = 'search-empty';
    empty.textContent = 'No hay coincidencias en las capas cargadas.';
    searchResults.append(empty);
  } else {
    for (const feature of matches) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-result';
      const name = document.createElement('strong');
      name.textContent = featureName(feature);
      const subtitle = document.createElement('span');
      subtitle.textContent = featureSubtitle(feature);
      button.append(name, subtitle);
      button.addEventListener('click', () => {
        searchResults.hidden = true;
        searchInput.blur();
        ensureFeatureVisible(feature);
        focusFeature(feature);
      });
      searchResults.append(button);
    }
  }
  searchResults.hidden = false;
}

function buildCategoryControls(siteFeatures) {
  const counts = new Map(siteCategories.map((category) => [category.id, 0]));
  for (const feature of siteFeatures) {
    const category = feature.properties && feature.properties.category || 'otro';
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  categoryList.replaceChildren();
  categoryCheckboxes.clear();
  for (const category of siteCategories) {
    const count = counts.get(category.id) || 0;
    if (!count) continue;
    const label = document.createElement('label');
    label.className = 'category-toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = true;
    input.dataset.category = category.id;
    const dot = document.createElement('span');
    dot.className = 'category-dot';
    dot.style.color = category.color;
    const name = document.createElement('span');
    name.className = 'category-name';
    name.textContent = category.label;
    const total = document.createElement('span');
    total.className = 'category-count';
    total.textContent = String(count);
    label.append(input, dot, name, total);
    input.addEventListener('change', () => {
      categoryEnabled.set(category.id, input.checked);
      applyLayerVisibility();
    });
    categoryCheckboxes.set(category.id, input);
    categoryList.append(label);
  }
}

// Nota inferior del visor 3D: atribución OSM cuando la textura activa es la capa «Mapa 2D».
function update3dNote(key) {
  if (!mapNoteText) return;
  const active = key || (terrain3d && typeof terrain3d.getPalette === 'function' ? terrain3d.getPalette() : null);
  mapNoteText.textContent = active === 'mapa2d'
    ? 'Mapa © OpenStreetMap contributors · MDT LiDAR 25 m'
    : 'Modelo 3D · MDT LiDAR 25 m · malla 50 m';
}

function eachVectorLayer(layer, callback) {
  if (layer && typeof layer.eachLayer === 'function') {
    layer.eachLayer((child) => eachVectorLayer(child, callback));
  } else if (layer) {
    callback(layer);
  }
}

function toggleLeafletLayer(layer, enabled) {
  if (!layer) return;
  if (enabled && !map.hasLayer(layer)) layer.addTo(map);
  else if (!enabled && map.hasLayer(layer)) map.removeLayer(layer);
}

function syncLeafletVisibility() {
  for (const category of siteCategories) {
    toggleLeafletLayer(leafletCategoryLayers.get(category.id), categoryEnabled.get(category.id));
  }
  toggleLeafletLayer(leafletRouteGroup, routesEnabled);
  toggleLeafletLayer(leafletCastrosLayer, castrosEnabled);
}

function applyLayerVisibility() {
  syncLeafletVisibility();
  if (terrain3d) {
    terrain3d.setLayerVisibility('castros', castrosEnabled);
    terrain3d.setLayerVisibility('routes', routesEnabled);
    for (const category of siteCategories) {
      terrain3d.setLayerVisibility(category.id, !!categoryEnabled.get(category.id));
    }
  }
}

function makeCastroIcon(feature) {
  const name = escapeHtml(featureName(feature));
  return L.divIcon({
    className: 'castro-marker-2d',
    html: `<span class="pin"></span><span class="name">${name}</span>`,
    iconSize: [15, 15],
    iconAnchor: [7.5, 7.5]
  });
}

function makeSite2DLayers() {
  for (const category of siteCategories) {
    const features = allSites.filter((feature) => (feature.properties.category || 'otro') === category.id);
    if (!features.length) continue;
    const layer = L.geoJSON({ type: 'FeatureCollection', features }, {
      pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
        radius: 4.2,
        color: '#0b0d0c',
        weight: 1.3,
        fillColor: category.color,
        fillOpacity: 0.98,
        opacity: 1
      }),
      onEachFeature: (feature, featureLayer) => {
        const props = feature.properties || {};
        leafletLookup.set(props.uid, featureLayer);
        featureLayer.bindPopup(popupContent(feature), { maxWidth: 270 });
        featureLayer.on('click', () => detailCard(feature));
      }
    });
    leafletCategoryLayers.set(category.id, layer);
  }
}

function makeRoute2DLayer() {
  const collection = { type: 'FeatureCollection', features: allRoutes };
  leafletRouteTop = L.geoJSON(collection, {
    style: () => ({
      color: '#111214',
      weight: 3.8,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round'
    }),
    onEachFeature: (feature, layer) => {
      const props = feature.properties || {};
      leafletLookup.set(props.uid, layer);
      layer.bindPopup(popupContent(feature), { maxWidth: 270 });
      layer.on('click', () => detailCard(feature));
      eachVectorLayer(layer, (vector) => {
        if (!vector.setStyle) return;
        vector.on('mouseover', () => vector.setStyle({ color: '#000000', weight: 4.8, opacity: 1 }));
        vector.on('mouseout', () => vector.setStyle({ color: '#111214', weight: 3.8, opacity: 1 }));
      });
    }
  });
  leafletRouteGroup = L.layerGroup([leafletRouteTop]);
}

function makeCastros2DLayer() {
  leafletCastrosLayer = L.geoJSON({ type: 'FeatureCollection', features: allCastros }, {
    pointToLayer: (feature, latlng) => L.marker(latlng, {
      icon: makeCastroIcon(feature),
      keyboard: true,
      riseOnHover: true,
      zIndexOffset: 800
    }),
    onEachFeature: (feature, layer) => {
      const props = feature.properties || {};
      leafletLookup.set(props.uid, layer);
      layer.bindPopup(popupContent(feature), { maxWidth: 290 });
      layer.on('click', () => detailCard(feature));
    }
  });
}

function setMode(mode, opts = {}) {
  if (!opts.keepDetail) closeCastroDetail({ instant: true });
  if (mode === '3d' && !terrain3d) {
    if (!terrain3d) {
      updateStatus('No se pudo iniciar el visor 3D; mostrando el mapa 2D.');
      mode = '2d';
    }
  }
  currentMode = mode;
  const is3d = mode === '3d';
  document.body.classList.toggle('mode-3d', is3d);
  document.body.classList.toggle('mode-2d', !is3d);
  terrainContainer.classList.toggle('is-hidden', !is3d);
  mapContainer.classList.toggle('is-hidden', is3d);
  mode3dButton.classList.toggle('active', is3d);
  mode3dButton.setAttribute('aria-pressed', String(is3d));
  mode2dButton.classList.toggle('active', !is3d);
  mode2dButton.setAttribute('aria-pressed', String(!is3d));
  if (is3d) {
    terrain3d.setVisible(true);
    labelsContainer.hidden = !castrosEnabled;
    update3dNote();
    updateStatus(DEFAULT_3D_STATUS);
  } else {
    if (terrain3d) terrain3d.setVisible(false);
    labelsContainer.hidden = true;
    map.invalidateSize();
    if (!hasShown2d && initialBounds) {
      map.fitBounds(initialBounds.pad(0.025), { animate: false });
      hasShown2d = true;
    }
    mapNoteText.textContent = 'Relieve derivado de MDT LiDAR · paso de 25 m';
    updateStatus(DEFAULT_2D_STATUS, true);
  }
}

function handle3dHover(uid) {
  if (currentMode !== '3d') return;
  if (!uid) {
    if (hoveredUid3d !== null) {
      hoveredUid3d = null;
      updateStatus(DEFAULT_3D_STATUS);
    }
    return;
  }
  if (uid === hoveredUid3d) return;
  hoveredUid3d = uid;
  const feature = featureByUid.get(uid);
  if (feature) updateStatus(`${featureName(feature)} · ${featureSubtitle(feature)}`);
}

function handle3dPick(uid) {
  if (!uid) return;
  const feature = featureByUid.get(uid);
  if (!feature) return;
  ensureFeatureVisible(feature);
  detailCard(feature);
}

async function start() {
  if (!window.L) throw new Error('No se pudo cargar Leaflet. Comprueba la conexión y vuelve a abrir el mapa.');
  updateStatus('Cargando caminos, castros y relieve…');
  const [routesResponse, sitesResponse, castrosResponse, terrainResponse, terrain3dResponse] = await Promise.all([
    fetch('./data/caminos.geojson'),
    fetch('./data/yacimientos.geojson'),
    fetch('./data/castros.geojson'),
    fetch('./data/terreno.json'),
    fetch('./data/terreno3d.json')
  ]);
  if (!routesResponse.ok || !sitesResponse.ok || !castrosResponse.ok || !terrainResponse.ok || !terrain3dResponse.ok) {
    throw new Error('Faltan los datos cartográficos de la aplicación.');
  }
  const [routesData, sitesData, castrosData, terrainData, terrain3dJson] = await Promise.all([
    routesResponse.json(), sitesResponse.json(), castrosResponse.json(), terrainResponse.json(), terrain3dResponse.json()
  ]);
  // Relieve 3D: alturas Uint16 empaquetadas + máscara de nodos + lámina de mar, en binario
  const [heightsResponse, maskResponse, seaResponse] = await Promise.all([
    fetch(terrain3dJson.heightsUrl),
    fetch(terrain3dJson.maskUrl),
    fetch(terrain3dJson.sea.url)
  ]);
  if (!heightsResponse.ok || !maskResponse.ok || !seaResponse.ok) {
    throw new Error('Faltan los datos de altura del relieve 3D.');
  }
  terrain3dJson.heights = new Uint16Array(await heightsResponse.arrayBuffer());
  terrain3dJson.mask = new Uint8Array(await maskResponse.arrayBuffer());
  terrain3dJson.seaMask = new Uint8Array(await seaResponse.arrayBuffer());
  allRoutes = routesData.features || [];
  allSites = sitesData.features || [];
  allCastros = castrosData.features || [];
  terrain3dData = terrain3dJson;
  allFeatures = [...allCastros, ...allSites, ...allRoutes];
  for (const feature of allFeatures) {
    const uid = feature.properties && feature.properties.uid;
    if (uid) featureByUid.set(uid, feature);
  }

  const network = allRoutes[0];
  const segmentCount = network && network.properties ? network.properties.segmentCount : 0;
  castroCount.textContent = String(allCastros.length);
  routeCount.textContent = String(segmentCount);
  castroLayerCount.textContent = String(allCastros.length);
  routeLayerCount.textContent = String(segmentCount);
  buildCategoryControls(allSites);

  makeSite2DLayers();
  makeRoute2DLayer();
  makeCastros2DLayer();
  initialBounds = L.latLngBounds(terrainData.imageBounds[0], terrainData.imageBounds[1]);
  terrainLayer2d = L.imageOverlay(terrainData.imageUrl || './data/terreno.webp', terrainData.imageBounds, {
    opacity: 0.43,
    interactive: false,
    alt: 'Modelo de relieve LiDAR de Gipuzkoa'
  }).addTo(map);
  map.fitBounds(initialBounds.pad(0.025), { animate: false });
  map.setMaxBounds(initialBounds.pad(0.3));

  try {
    terrain3d = createTerrain3D({
      container: terrainContainer,
      labelsContainer,
      data: terrain3dData,
      onPick: handle3dPick,
      onHover: handle3dHover
    });
  } catch (error) {
    console.error('No se pudo crear el visor 3D:', error);
    terrain3d = null;
  }

  if (terrain3d) {
    const paletteList = Array.isArray(terrain3dData.palettes) ? terrain3dData.palettes : [];
    if (paletteToggle && paletteList.length) {
      let paletteIndex = Math.max(0, paletteList.findIndex((entry) => entry.key === (terrain3d.getPalette() || terrain3dData.palette)));
      const syncPaletteButton = () => {
        const entry = paletteList[paletteIndex];
        if (!entry) return;
        const label = entry.label || entry.key;
        if (paletteLabel) paletteLabel.textContent = label;
        if (paletteDots) {
          const dots = paletteDots.querySelectorAll('i');
          dots.forEach((dot, i) => { dot.style.background = (entry.swatch && entry.swatch[i]) || '#888'; });
        }
        paletteToggle.title = `Color del terreno: ${label} · clic para cambiar`;
        paletteToggle.setAttribute('aria-label', `Cambiar color del terreno (actual: ${label})`);
        paletteToggle.dataset.palette = entry.key;
        update3dNote(entry.key);
      };
      paletteToggle.hidden = false;
      syncPaletteButton();
      paletteToggle.addEventListener('click', () => {
        paletteIndex = (paletteIndex + 1) % paletteList.length;
        const entry = paletteList[paletteIndex];
        syncPaletteButton();
        terrain3d.setPalette(entry.key).catch((error) => console.warn('Paleta del terreno:', error));
      });
    } else if (paletteToggle) {
      paletteToggle.hidden = true;
    }
    if (shadowsToggle) {
      const syncShadows = () => {
        const on = !!terrain3d.getShadows();
        shadowsToggle.classList.toggle('on', on);
        shadowsToggle.setAttribute('aria-pressed', String(on));
      };
      syncShadows();
      shadowsToggle.addEventListener('click', () => {
        terrain3d.setShadows(!terrain3d.getShadows());
        syncShadows();
      });
    }
  }
  castroToggle.addEventListener('change', () => {
    castrosEnabled = castroToggle.checked;
    applyLayerVisibility();
  });
  routeToggle.addEventListener('change', () => {
    routesEnabled = routeToggle.checked;
    applyLayerVisibility();
  });
  reliefToggle.addEventListener('click', () => {
    const visible = map.hasLayer(terrainLayer2d);
    if (visible) map.removeLayer(terrainLayer2d);
    else terrainLayer2d.addTo(map);
    reliefToggle.classList.toggle('active', !visible);
    reliefToggle.setAttribute('aria-pressed', String(!visible));
  });
  document.getElementById('fit-map').addEventListener('click', () => {
    if (detalle.open) closeCastroDetail({ instant: true });
    if (currentMode === '3d' && terrain3d) terrain3d.resetView(true);
    else if (initialBounds) map.fitBounds(initialBounds.pad(0.025));
  });
  document.getElementById('show-all').addEventListener('click', () => {
    castrosEnabled = true;
    routesEnabled = true;
    castroToggle.checked = true;
    routeToggle.checked = true;
    for (const category of siteCategories) {
      categoryEnabled.set(category.id, true);
      const checkbox = categoryCheckboxes.get(category.id);
      if (checkbox) checkbox.checked = true;
    }
    applyLayerVisibility();
  });
  mode3dButton.addEventListener('click', () => setMode('3d'));
  mode2dButton.addEventListener('click', () => setMode('2d'));
  exaggerationInput.addEventListener('input', () => {
    const value = Number(exaggerationInput.value);
    exagValue.textContent = `×${value.toFixed(1).replace('.', ',')}`;
    if (terrain3d) terrain3d.setExaggeration(value);
  });

  searchInput.addEventListener('input', () => createSearchResults(searchInput.value));
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      searchInput.value = '';
      createSearchResults('');
      searchInput.blur();
    }
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.explore-section')) searchResults.hidden = true;
  });
  detalleBack.addEventListener('click', () => closeCastroDetail());
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && detalle.open) {
      closeCastroDetail();
      return;
    }
    if (event.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      event.preventDefault();
      searchInput.focus();
    }
  });

  map.on('click', (event) => {
    const lat = event.latlng.lat.toFixed(5);
    const lon = Math.abs(event.latlng.lng).toFixed(5);
    updateStatus(`${lat}° N · ${lon}° O`, true);
  });
  map.on('mousemove', (event) => {
    if (currentMode !== '2d') return;
    const lat = event.latlng.lat.toFixed(4);
    const lon = Math.abs(event.latlng.lng).toFixed(4);
    updateStatus(`${lat}° N · ${lon}° O`);
  });
  map.on('mouseout', () => {
    if (currentMode === '2d') updateStatus(DEFAULT_2D_STATUS);
  });

  applyLayerVisibility();
  setMode(terrain3d ? '3d' : '2d');
}

start().catch((error) => {
  console.error(error);
  updateStatus(error.message || 'No se pudieron cargar los datos.');
});
