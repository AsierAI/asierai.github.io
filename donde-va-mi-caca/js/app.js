/* ============================================================
   ¿Dónde va mi caca? · Donostialdea
   App de mapa: red real de saneamiento + recorrido hasta la EDAR
   ============================================================ */
(function () {
  'use strict';

  // ---------- utilidades ----------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtM = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m >= 10000 ? 1 : 2).replace('.', ',') + ' km');
  const fmtKm1 = (m) => (m / 1000).toFixed(1).replace('.', ',') + ' km';
  const fmtTime = (sec) => {
    const min = Math.max(1, Math.round(sec / 60));
    if (min < 60) return '≈ ' + min + ' min';
    return '≈ ' + Math.floor(min / 60) + ' h ' + String(min % 60).padStart(2, '0') + ' min';
  };
  const LAT0 = 43.31;
  const KX = 111320 * Math.cos(LAT0 * Math.PI / 180);
  const KY = 110540;
  const toRad = Math.PI / 180;

  const SYS = [
    { name: 'Urumea', color: '#1687b0' },
    { name: 'Herrera', color: '#7a55d6' },
    { name: 'Santa Catalina', color: '#e2673a' },
    { name: 'Otros', color: '#8d939c' },
    { name: 'Emisario', color: '#0f7f9e' }
  ];

  // Puntos de prueba (centros urbanos; ya ajustados para que "pillen" la red mapeada)
  const CHIPS = [
    { id: 'Donostia', label: 'Donostia', ll: [-1.98392, 43.32251] },
    { id: 'Errenteria', label: 'Errenteria', ll: [-1.8986, 43.31251] },
    { id: 'Hernani', label: 'Hernani', ll: [-1.97477, 43.26612] },
    { id: 'Lasarte-Oria', label: 'Lasarte-Oria', ll: [-2.01934, 43.2682] },
    { id: 'Usurbil', label: 'Usurbil', ll: [-2.05016, 43.2703] },
    { id: 'Oiartzun', label: 'Oiartzun', ll: [-1.86511, 43.29914] },
    { id: 'Lezo', label: 'Lezo', ll: [-1.8989, 43.32002] },
    { id: 'Pasaia', label: 'Pasaia', ll: [-1.92661, 43.32555] },
    { id: 'Urnieta', label: 'Urnieta', ll: [-1.99189, 43.24691] },
    { id: 'Astigarraga', label: 'Astigarraga', ll: [-1.94838, 43.28246] },
    { id: 'Gurutze', label: 'Gurutze', ll: [-1.84296, 43.30972], cls: 'chip-gurutze' }
  ];
  const MUNI_CENTERS = [
    { name: 'Donostia / San Sebastián', ll: [43.3224, -1.9839] },
    { name: 'Errenteria', ll: [43.3125, -1.8986] },
    { name: 'Hernani', ll: [43.2661, -1.9747] },
    { name: 'Lasarte-Oria', ll: [43.2685, -2.0194] },
    { name: 'Usurbil', ll: [43.2703, -2.0503] },
    { name: 'Oiartzun', ll: [43.3027, -1.8609] },
    { name: 'Lezo', ll: [43.3212, -1.8996] },
    { name: 'Pasaia', ll: [43.3240, -1.9201] },
    { name: 'Urnieta', ll: [43.2469, -1.9917] },
    { name: 'Astigarraga', ll: [43.2816, -1.9475] }
  ];

  // Notas divulgativas para instalaciones singulares (el resto de datos sale del SIG)
  const EBAR_NOTES = {
    'EBAR HERRERA': 'En tiempo seco el agua de la cuenca Herrera pasa por GRAVEDAD por el colector Herrera-EDAR (túnel de 2,8 m de diámetro, 2.775 m + 706 m en hinca). Esta EBAR —la mayor de la red, 8 bombas y 1,76 MW— se usa para impulsar los excesos de lluvia por las antiguas tuberías de 900 mm hasta el alivio del mar.',
    'EBAR ZUBIETA': 'La impulsión sube de la cota 2,93 m a los 68,04 m de la arqueta de rotura (ULPS200.3, acceso al túnel boca oeste, Hernani): ~65 m de salto en unos 2,9 km de tubería a presión. El registro de la EBAR cita como punto_rotura ULPS200.1, un pozo junto a la estación.'
  };

  const DATA = window.CACA_DATA;
  if (!DATA) { showFatal('No se han podido cargar los datos de la red (js/caca-data.js).'); return; }
  const META = DATA.meta, ND = DATA.nodes, ED = DATA.edges, FAC = DATA.facilities, OUTF = DATA.outfall, NAMES = META.names;
  const M = ED.u.length;
  const LL = (lonlat) => [lonlat[1], lonlat[0]]; // [lon,lat] -> [lat,lng]

  // ---------- estado ----------
  const state = {
    layers: { alta: true, muni: true, fac: true, rain: false },
    route: null, routeProfile: null, routeSeq: 0,
    anim: null, raf: 0, zooming: false,
    house: null, houseMarker: null,
    routeGroup: null, poopMarker: null, poopInner: null,
    phase: null, geocodeCtrl: null
  };
  let map = null, canvas = null, ctx = null, dpr = 1;

  // ============================================================
  // 1. ÍNDICES ESPACIALES
  // ============================================================
  const bbox = new Float32Array(M * 4); // minLon, minLat, maxLon, maxLat
  const GRID_M = 260;
  const edgeCells = new Map();
  function cellKey(gx, gy) { return gx + ':' + gy; }

  function buildIndexes() {
    for (let i = 0; i < M; i++) {
      const g = ED.geom[i];
      let minLon = 999, minLat = 999, maxLon = -999, maxLat = -999;
      for (let k = 0; k < g.length; k++) {
        const p = g[k];
        if (p[0] < minLon) minLon = p[0]; if (p[0] > maxLon) maxLon = p[0];
        if (p[1] < minLat) minLat = p[1]; if (p[1] > maxLat) maxLat = p[1];
      }
      bbox[i * 4] = minLon; bbox[i * 4 + 1] = minLat; bbox[i * 4 + 2] = maxLon; bbox[i * 4 + 3] = maxLat;
      if (ED.dir[i] === 0) continue; // aristas sin destino no se usan para enrutar
      const gx0 = Math.floor(minLon * KX / GRID_M), gx1 = Math.floor(maxLon * KX / GRID_M);
      const gy0 = Math.floor(minLat * KY / GRID_M), gy1 = Math.floor(maxLat * KY / GRID_M);
      for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
        const key = cellKey(gx, gy); let arr = edgeCells.get(key);
        if (!arr) { arr = []; edgeCells.set(key, arr); }
        arr.push(i);
      }
    }
  }

  // Devuelve la arista enrutable más cercana y el punto de enganche
  function nearestEdge(lon, lat, maxDist) {
    const x = lon * KX, y = lat * KY;
    const cx = Math.floor(x / GRID_M), cy = Math.floor(y / GRID_M);
    const maxRing = Math.ceil(maxDist / GRID_M) + 1;
    let best = null;
    for (let r = 0; r <= maxRing; r++) {
      if (best && best.d <= (r - 1) * GRID_M) break;
      // celdas del anillo r (Chebyshev)
      for (let gx = cx - r; gx <= cx + r; gx++) {
        for (let gy = cy - r; gy <= cy + r; gy++) {
          if (Math.max(Math.abs(gx - cx), Math.abs(gy - cy)) !== r) continue;
          const arr = edgeCells.get(cellKey(gx, gy)); if (!arr) continue;
          for (let ai = 0; ai < arr.length; ai++) {
            const ei = arr[ai];
            // descarte rápido por bbox
            const pad = (best ? Math.sqrt(best.d2) : maxDist) / 100000 + 0.0002;
            if (bbox[ei * 4 + 2] < lon - pad || bbox[ei * 4] > lon + pad || bbox[ei * 4 + 3] < lat - pad || bbox[ei * 4 + 1] > lat + pad) continue;
            const g = ED.geom[ei];
            let px = 0, py = 0, pj = 0, pt = 0;
            let d2min = Infinity;
            for (let j = 0; j < g.length - 1; j++) {
              const ax = g[j][0] * KX, ay = g[j][1] * KY, bx = g[j + 1][0] * KX, by = g[j + 1][1] * KY;
              const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
              let t = L2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
              t = t < 0 ? 0 : t > 1 ? 1 : t;
              const qx = ax + t * dx, qy = ay + t * dy;
              const d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy);
              if (d2 < d2min) { d2min = d2; px = qx; py = qy; pj = j; pt = t; }
            }
            if (!best || d2min < best.d2) {
              best = { ei, j: pj, t: pt, d2: d2min, d: Math.sqrt(d2min), lon: px / KX, lat: py / KY };
            }
          }
        }
      }
    }
    if (!best) return null;
    if (maxDist && best.d > maxDist) return null;
    return best;
  }

  function pathLenM(pts) { // pts [[lat,lng],...]
    let s = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dy = (b[0] - a[0]) * KY;
      const dx = (b[1] - a[1]) * KX;
      s += Math.sqrt(dx * dx + dy * dy);
    }
    return s;
  }

  // ---------- terreno (malla DEM) y utilidades numéricas ----------
  const DEM = DATA.dem || null;
  function demAt(lon, lat) {
    if (!DEM) return null;
    const fx = (lon - DEM.lon0) / DEM.dlon, fy = (lat - DEM.lat0) / DEM.dlat;
    if (fx < 0 || fy < 0 || fx > DEM.nx - 1 || fy > DEM.ny - 1) return null;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(x0 + 1, DEM.nx - 1), y1 = Math.min(y0 + 1, DEM.ny - 1);
    const tx = fx - x0, ty = fy - y0, v = DEM.values, nx = DEM.nx;
    return v[y0 * nx + x0] * (1 - tx) * (1 - ty) + v[y0 * nx + x1] * tx * (1 - ty) + v[y1 * nx + x0] * (1 - tx) * ty + v[y1 * nx + x1] * tx * ty;
  }
  function numOf(v) {
    if (v == null || v === '') return null;
    const n = parseFloat(String(v).replace(',', '.'));
    return isFinite(n) ? n : null;
  }
  function fmtElev(z) {
    if (z == null || !isFinite(z)) return '—';
    const r = Math.round(z * 10) / 10;
    return (r > 0 ? '+' : '') + String(r).replace('.', ',') + ' m';
  }

  // ============================================================
  // 2. CÁLCULO DE RUTA
  // ============================================================
  function prettyCollector(n) {
    if (!n) return '';
    const KEEP = { ULOH: 1, HE: 1, ETPZ: 1, EDAR: 1 };
    function cap(word) {
      if (!word) return word;
      if (KEEP[word]) return word;
      if (word.length <= 3 && word === word.toUpperCase()) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
    return n.replace(/_/g, ' ').trim().split(/\s+/).map(function (w) {
      return w.split('-').map(cap).join('-');
    }).join(' ');
  }

  function computeRoute(lat, lon) {
    const near = nearestEdge(lon, lat, 1600);
    if (!near) return { error: 'far' };
    const ei = near.ei, g = ED.geom[ei], dr = ED.dir[ei];
    const snap = [near.lat, near.lon];
    const segs = [];
    // primer tramo parcial: desde el punto de enganche hasta el extremo aguas abajo
    let firstPts, cur;
    if (dr === 1) {
      firstPts = [snap];
      for (let k = near.j + 1; k < g.length; k++) firstPts.push(LL(g[k]));
      cur = ED.v[ei];
    } else {
      firstPts = [snap];
      for (let k = near.j; k >= 0; k--) firstPts.push(LL(g[k]));
      cur = ED.u[ei];
    }
    const zNull = function (v) { return (v == null || v === -9999) ? null : v; };
    const partLen = pathLenM(firstPts);
    const edgeLen = Math.max(0.01, ED.len[ei]);
    const rawFrac = dr === 1 ? clamp((edgeLen - partLen) / edgeLen, 0, 1) : clamp(partLen / edgeLen, 0, 1);
    const ezi = zNull(ED.zi[ei]), ezf = zNull(ED.zf[ei]);
    const zSnap = (ezi != null && ezf != null) ? ezi + (ezf - ezi) * rawFrac : null;
    const zEndFirst = dr === 1 ? ezf : ezi;
    segs.push({ kind: ED.kind[ei], layer: ED.layer[ei], sys: ED.sys[ei], name: ED.name[ei], pts: firstPts, len: partLen, muni: ED.muni[ei], z0: zSnap, z1: zEndFirst, tc: ED.tc[ei] || 0 });
    let guard = 0;
    while (ND.parentEdge[cur] !== -1 && guard++ < 20000) {
      const pe = ND.parentEdge[cur];
      const pg = ED.geom[pe];
      const rev = ED.dir[pe] !== 1;
      let pts;
      if (!rev) { pts = pg.map(LL); }
      else { pts = pg.slice().reverse().map(LL); }
      const pzi = zNull(ED.zi[pe]), pzf = zNull(ED.zf[pe]);
      segs.push({ kind: ED.kind[pe], layer: ED.layer[pe], sys: ED.sys[pe], name: ED.name[pe], pts: pts, len: pathLenM(pts), muni: ED.muni[pe],
                  z0: rev ? pzf : pzi, z1: rev ? pzi : pzf, tc: ED.tc[pe] || 0 });
      cur = ND.parentNode[cur];
    }
    const root = ND.root[cur];
    if (root !== 0 && root !== 1) return { error: 'far' };

    // estadísticas
    let muniLen = 0, altaLen = 0, bridgeLen = 0, nBridges = 0;
    const layerLen = { 1: 0, 2: 0, 3: 0 };
    const muniNames = new Set();
    const sysLen = [0, 0, 0, 0];
    const collectors = [];
    let lastKey = null;
    const phaseMarks = []; // {d, phase}
    let dCursor = 0, lastPhase = null;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      let ph;
      if (s.kind === 1) { ph = 'muni'; muniLen += s.len; layerLen[s.layer] = (layerLen[s.layer] || 0) + s.len; if (s.muni) muniNames.add(s.muni); }
      else if (s.kind === 0) { ph = 'alta'; altaLen += s.len; if (s.sys >= 0 && s.sys < 4) sysLen[s.sys] += s.len; }
      else { bridgeLen += s.len; nBridges += 1; ph = lastPhase || 'alta'; } // puente: hereda fase
      s.phase = ph;
      if (ph !== lastPhase) { phaseMarks.push({ d: dCursor, phase: ph }); lastPhase = ph; }
      dCursor += s.len;
      if (s.kind === 0) {
        const nm = s.name >= 0 ? NAMES[s.name] : 'Colector sin nombre';
        const key = nm + '|' + s.sys;
        if (key !== lastKey) {
          const prev = collectors[collectors.length - 1];
          // fusionar si es el mismo colector aunque un puente se haya colado en medio
          const prevSame = collectors.find ? null : null;
          if (collectors.length && collectors[collectors.length - 1].name === nm) {
            collectors[collectors.length - 1].len += s.len;
          } else {
            collectors.push({ name: nm, sys: s.sys, len: s.len });
          }
          lastKey = key;
        } else {
          collectors[collectors.length - 1].len += s.len;
        }
      }
    }
    const totalLen = muniLen + altaLen + bridgeLen;
    // colectores: fusionar consecutivos con el mismo nombre (por si hay puentes entre medias)
    const collMerged = [];
    for (let i = 0; i < collectors.length; i++) {
      const c = collectors[i];
      const last = collMerged[collMerged.length - 1];
      if (last && last.name === c.name) last.len += c.len;
      else collMerged.push({ name: c.name, sys: c.sys, len: c.len });
    }
    let domSys = 0;
    for (let i = 1; i < 4; i++) if (sysLen[i] > sysLen[domSys]) domSys = i;

    // municipio de referencia
    let muniName = '';
    muniNames.forEach(function (m) { if (!muniName) muniName = m; });
    let nearestMuni = MUNI_CENTERS[0], nd2 = Infinity;
    for (const mc of MUNI_CENTERS) {
      const d = Math.pow((mc.ll[0] - lat) * KY, 2) + Math.pow((mc.ll[1] - lon) * KX, 2);
      if (d < nd2) { nd2 = d; nearestMuni = mc; }
    }
    const municipio = muniName || nearestMuni.name;

    return {
      lat: lat, lon: lon, snap: snap, snapDist: near.d,
      segs: segs, root: root, totalLen: totalLen, muniLen: muniLen, altaLen: altaLen, bridgeLen: bridgeLen, nBridges: nBridges,
      layerLen: layerLen, collectors: collMerged, domSys: domSys, muniName: muniName, municipio: municipio,
      timeSec: muniLen / 0.8 + altaLen / 1.2,
      outLen: root === 0 ? pathLenM(OUTF.full.map(LL)) : 0
    };
  }

  // ============================================================
  // 3. MAPA
  // ============================================================
  function initMap() {
    map = L.map('map', {
      zoomControl: false, minZoom: 11, maxZoom: 19, preferCanvas: false,
      renderer: L.svg({ padding: 0.6 }),
      attributionControl: true, zoomSnap: 1, wheelPxPerZoomLevel: 110
    });
    window.cacaMap = map; // útil para depurar desde la consola
    map.attributionControl.setPrefix('');
    map.attributionControl.addAttribution('Mapa base: Esri, HERE, Garmin, © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Datos: <a href="https://www.agasa.eus" target="_blank" rel="noopener">Aguas del Añarbe</a> y ayuntamientos');
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: '' }).addTo(map);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: '' }).addTo(map);
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);

    const isMobile = window.matchMedia('(max-width: 860px)').matches;
    if (isMobile) {
      // en móvil el panel ocupa la parte inferior: dejamos Donostialdea en la franja visible de arriba
      map.setView([43.1735, -1.953], 11);
    } else {
      map.setView([43.305, -1.953], 12);
      setTimeout(function () {
        map.fitBounds([[43.245, -2.075], [43.352, -1.825]], { paddingTopLeft: [20, 20], paddingBottomRight: [450, 20], animate: false });
      }, 0);
    }

    // canvas de la red (dentro de overlayPane, por debajo de las polilíneas y los marcadores)
    const pane = map.getPane('overlayPane');
    canvas = document.createElement('canvas');
    canvas.className = 'network-canvas';
    Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', transition: 'opacity .18s ease' });
    pane.insertBefore(canvas, pane.firstChild);
    ctx = canvas.getContext('2d');

    map.on('zoomstart', function () { state.zooming = true; if (canvas) canvas.style.opacity = '0'; });
    map.on('zoomend', function () {
      state.zooming = false;
      resizeCanvas(); drawNetwork(); if (canvas) canvas.style.opacity = '1'; updateFacilityVisibility();
    });
    map.on('move', function () { if (map._animatingZoom || state.zooming) return; scheduleDraw(); });
    map.on('resize', function () { resizeCanvas(); scheduleDraw(); });
    map.on('moveend', function () { resizeCanvas(); scheduleDraw(); });

    state.routeGroup = L.layerGroup().addTo(map);
    initFacilities();
    initOutfallDecor();
  }

  // ---------- canvas de red ----------
  let drawScheduled = false;
  function scheduleDraw() {
    if (drawScheduled) return;
    drawScheduled = true;
    requestAnimationFrame(function () {
      drawScheduled = false;
      if (!map._animatingZoom && !state.zooming) drawNetwork();
    });
  }
  function resizeCanvas() {
    const size = map.getSize();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(size.x * dpr), h = Math.round(size.y * dpr);
    canvas.style.width = size.x + 'px'; canvas.style.height = size.y + 'px';
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  function drawNetwork() {
    if (!ctx || !canvas) return;
    const size = map.getSize();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(size.x * dpr) || canvas.height !== Math.round(size.y * dpr)) resizeCanvas();
    // El canvas vive dentro de overlayPane (que se mueve con el mapPane al arrastrar).
    // Lo fijamos al origen del contenedor y dibujamos en coordenadas de contenedor:
    //   punto_contedor = (punto_proyectado - pixelOrigin) + posicion_del_mapPane
    // Sin ese último término las líneas se desplazan respecto al mapa en cuanto se hace pan.
    const paneOffset = map.containerPointToLayerPoint([0, 0]); // = -posición del mapPane
    L.DomUtil.setPosition(canvas, paneOffset);
    const shiftX = -paneOffset.x, shiftY = -paneOffset.y;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.x, size.y);
    const zoom = map.getZoom();
    const origin = map.getPixelOrigin();
    const scale = 256 * Math.pow(2, zoom);
    const view = map.getBounds();
    const minLon = view.getWest() - 0.004, maxLon = view.getEast() + 0.004;
    const minLat = view.getSouth() - 0.003, maxLat = view.getNorth() + 0.003;
    const showMuni = state.layers.muni && zoom >= 12;
    const showAlta = state.layers.alta;

    // proyección rápida (Web Mercator) a coordenadas de contenedor
    function px(lon, lat) {
      return (lon + 180) / 360 * scale - origin.x + shiftX;
    }
    function py(lat) {
      const s = Math.sin(lat * toRad);
      return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale - origin.y + shiftY;
    }
    // agrupar aristas visibles
    const muniGroups = [[], [], [], []];
    const altaGroups = [[], [], [], []];
    for (let i = 0; i < M; i++) {
      const kind = ED.kind[i];
      if (kind === 2) continue; // puentes: solo se ven en la ruta
      if (kind === 1) { if (!showMuni) continue; }
      else { if (!showAlta) continue; }
      if (bbox[i * 4 + 2] < minLon || bbox[i * 4] > maxLon || bbox[i * 4 + 3] < minLat || bbox[i * 4 + 1] > maxLat) continue;
      if (kind === 1) muniGroups[ED.layer[i] === 3 ? 3 : ED.layer[i] === 2 ? 2 : 1].push(i);
      else altaGroups[Math.min(3, Math.max(0, ED.sys[i]))].push(i);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    function traceGroup(list) {
      ctx.beginPath();
      for (let a = 0; a < list.length; a++) {
        const g = ED.geom[list[a]];
        for (let k = 0; k < g.length; k++) {
          const X = px(g[k][0], g[k][1]), Y = py(g[k][1]);
          if (k === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
        }
      }
      ctx.stroke();
    }
    // red municipal (fina, debajo)
    if (showMuni) {
      const w = zoom >= 15 ? 1.5 : zoom >= 13 ? 1.15 : 0.9;
      ctx.lineWidth = w;
      ctx.strokeStyle = 'rgba(198,140,96,' + (zoom >= 14 ? 0.6 : 0.42) + ')'; // fecales
      traceGroup(muniGroups[1]);
      ctx.strokeStyle = 'rgba(104,148,155,' + (zoom >= 14 ? 0.62 : 0.44) + ')'; // unitarias
      traceGroup(muniGroups[2]);
      ctx.lineWidth = w + 0.4;
      ctx.strokeStyle = 'rgba(143,74,32,.58)'; // colectores municipales
      traceGroup(muniGroups[3]);
    }
    // red de alta
    if (showAlta) {
      const w = zoom >= 15 ? 3.4 : zoom >= 13 ? 2.9 : zoom >= 12 ? 2.4 : 2.0;
      ctx.lineWidth = w;
      const alpha = zoom >= 13 ? 0.9 : 0.82;
      for (let s = 0; s < 4; s++) {
        if (!altaGroups[s].length) continue;
        ctx.strokeStyle = SYS[s].color; ctx.globalAlpha = alpha;
        traceGroup(altaGroups[s]);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- instalaciones ----------
  const facilityGroups = { fac: null, minor: null, rain: null };
  let rotRouteGroup = null;
  function roturaPopupHtml(r, linked) {
    const lnk = linked && linked.length ? linked : roturaLinked(r);
    let tipo = String(r.tipo_registro || 'cámara de rotura de carga');
    if (!/rotura/i.test(tipo) && /rotura/i.test(String(r.observaciones || ''))) tipo = 'Arqueta de rotura · ' + tipo;
    const title = lnk.length ? 'Rotura de impulsión · ' + lnk.join(' / ') : roturaTitle(r);
    return popupHtml(title, tipo, [
      r.clave_campo ? 'Código: ' + r.clave_campo : null,
      r.municipio,
      r.denominacion_colector ? 'Colector: ' + r.denominacion_colector : null,
      numOf(r.cota_fondo) != null ? 'Cota de fondo: ' + fmtElev(numOf(r.cota_fondo)) : null,
      numOf(r.cota_tapa) != null ? 'Cota de tapa: ' + fmtElev(numOf(r.cota_tapa)) : null,
      r.dimensiones_interiores ? 'Dimensiones: ' + r.dimensiones_interiores : null,
      lnk.length ? 'Recibe la impulsión de: ' + lnk.join(', ') : null,
      r.observaciones
    ]);
  }
  function clearRoturas() {
    if (rotRouteGroup) { map.removeLayer(rotRouteGroup); rotRouteGroup = null; }
  }
  // Pinta en el mapa solo las cámaras de rotura que atraviesa el recorrido actual
  function showRouteRoturas(prof) {
    clearRoturas();
    if (!prof || !prof.pois) return;
    const grp = L.layerGroup();
    const seen = {};
    prof.pois.forEach(function (p) {
      if (p.type !== 'rotura' || !p.data || !p.data.ll) return;
      const r = p.data;
      const key = String(r.clave_campo || r.ll.join(','));
      if (seen[key]) return; seen[key] = true;
      const mk = L.marker(LL(r.ll), { icon: markerIcon('rotura', '⤵️'), zIndexOffset: 480, riseOnHover: true, keyboard: false });
      mk.bindTooltip(p.name, { direction: 'top', offset: [0, -13], className: 'fac-tip' });
      mk.bindPopup(roturaPopupHtml(r, p.linked || []), { closeButton: true, maxWidth: 270, autoPan: true });
      mk.addTo(grp);
    });
    if (grp.getLayers().length) { grp.addTo(map); rotRouteGroup = grp; }
  }
  function roturaLinked(r) {
    const code = String(r.clave_campo || '');
    const out = [];
    if (!code) return out;
    FAC.bombeos.forEach(function (b) {
      if (String(b.punto_rotura || '').trim().toLowerCase() === code.trim().toLowerCase()) {
        const nm = String(b.denominacion || '').trim();
        if (nm && out.indexOf(nm) < 0) out.push(nm);
      }
    });
    return out;
  }
  function roturaTitle(r) {
    const linked = roturaLinked(r);
    if (linked.length) return 'Rotura de impulsión · ' + linked.join(' / ');
    return 'Cámara de rotura · ' + (r.clave_campo || r.tipo_registro || 'sin código');
  }
  function trimEBAR(nm) { return String(nm || '').replace(/^EBAR\s+/i, ''); }
  function markerIcon(cls, emoji, size) {
    const sz = size || 26;
    return L.divIcon({
      className: 'fac-marker', iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2], popupAnchor: [0, -sz / 2],
      html: '<div class="fac-inner ' + cls + '">' + emoji + '</div>'
    });
  }
  function popupHtml(title, kind, lines) {
    let h = '<div class="fp-title">' + esc(title) + '</div><div class="fp-kind">' + esc(kind) + '</div>';
    for (const ln of lines) { if (ln) h += '<div class="fp-line">' + esc(ln) + '</div>'; }
    return h;
  }
  function addFacility(group, ll, icon, popup, tooltip) {
    const mk = L.marker(ll, { icon: icon, keyboard: false, riseOnHover: true });
    if (popup) mk.bindPopup(popup, { closeButton: true, maxWidth: 270, autoPan: true });
    if (tooltip) mk.bindTooltip(tooltip, { direction: 'top', offset: [0, -13], className: 'fac-tip' });
    mk.addTo(group);
    return mk;
  }
  function initFacilities() {
    facilityGroups.fac = L.layerGroup();
    facilityGroups.minor = L.layerGroup();
    facilityGroups.rain = L.layerGroup();

    // EDAR Loiola (siempre visible)
    const edarL = L.marker(LL(META.edar_loiola), { icon: markerIcon('edar', '🏭', 36), zIndexOffset: 500, keyboard: false });
    edarL.bindTooltip('EDAR Loiola', { permanent: true, direction: 'top', offset: [0, -18], className: 'fac-tip edar-tip' });
    edarL.bindPopup(popupHtml('EDAR de Loiola', 'Estación depuradora de aguas residuales', [
      'Donostia / San Sebastián · junto al río Urumea',
      'En servicio desde 2005.',
      'Capacidad: hasta 4.500 l/s.',
      '430.000 habitantes equivalentes.',
      'Trata unos 40 hm³ de agua residual al año.'
    ]));
    edarL.addTo(facilityGroups.fac);

    // EDAR Gurutze (Oiartzun)
    const edarG = L.marker(LL(META.edar_gurutze), { icon: markerIcon('edar', '🏭', 32), zIndexOffset: 500, keyboard: false });
    edarG.bindTooltip('EDAR Gurutze', { direction: 'top', offset: [0, -16], className: 'fac-tip edar-tip' });
    edarG.bindPopup(popupHtml('EDAR de Gurutze', 'Estación depuradora de aguas residuales', [
      'Oiartzun · en servicio desde 2011.', 'Depuradora propia de la zona de Gurutze.'
    ]));
    edarG.addTo(facilityGroups.fac);

    // EBAR (bombeos)
    FAC.bombeos.forEach(function (b) {
      if (!b.ll) return;
      const name = b.denominacion || 'Estación de bombeo';
      addFacility(facilityGroups.minor, LL(b.ll), markerIcon('ebar', '⚙️'), popupHtml(name, 'Estación de bombeo · EBAR', [
        [b.municipio, b.direccion].filter(Boolean).join(' · '),
        b.tipo, b.caudal_maximo_bombeo ? 'Caudal máx. de bombeo: ' + b.caudal_maximo_bombeo : null,
        b.ano_entrada_servicio ? 'En servicio desde ' + b.ano_entrada_servicio : null,
        EBAR_NOTES[name] ? 'ⓘ ' + EBAR_NOTES[name] : null, b.observaciones
      ]), name);
    });
    // Tanques de tormenta
    FAC.tanques.forEach(function (t) {
      if (!t.ll) return;
      const name = t.denominacion || t.clave_campo || 'Tanque de tormenta';
      addFacility(facilityGroups.minor, LL(t.ll), markerIcon('tanque', '💧'), popupHtml(name, 'Tanque de tormenta', [
        [t.municipio, t.sistema].filter(Boolean).join(' · '), t.tipo,
        t.dimensiones_camara ? 'Cámara: ' + t.dimensiones_camara : null,
        t.ano_entrada_servicio ? 'En servicio desde ' + t.ano_entrada_servicio : null, t.observaciones
      ]), name);
    });
    // Las cámaras de rotura NO se pintan de forma permanente: solo se muestran las del recorrido activo
    // (ver showRouteRoturas / clearRoturas).

    // Aliviaderos (modo lluvia)
    FAC.aliviaderos.forEach(function (a) {
      if (!a.ll) return;
      const name = a.denominacion || a.clave_campo || 'Aliviadero';
      addFacility(facilityGroups.rain, LL(a.ll), markerIcon('alivio', '💦'), popupHtml(name, 'Aliviadero · modo lluvia', [
        a.municipio, a.sistema ? 'Sistema ' + a.sistema : null, a.observaciones
      ]), name);
    });
    FAC.vertidos.forEach(function (v) {
      if (!v.ll) return;
      addFacility(facilityGroups.rain, LL(v.ll), markerIcon('vertido', '⚠️'), popupHtml(v.clave_campo || 'Punto de vertido', 'Punto de vertido', [
        v.municipio, v.sistema ? 'Sistema ' + v.sistema : null, v.observaciones
      ]), v.clave_campo || 'Punto de vertido');
    });

    facilityGroups.fac.addTo(map);
    updateFacilityVisibility();
  }

  function updateFacilityVisibility() {
    if (!map) return;
    const showMinor = state.layers.fac && map.getZoom() >= 13;
    if (showMinor) { if (!map.hasLayer(facilityGroups.minor)) facilityGroups.minor.addTo(map); }
    else if (map.hasLayer(facilityGroups.minor)) map.removeLayer(facilityGroups.minor);
  }

  // ---------- decoración del emisario ----------
  function initOutfallDecor() {
    const full = OUTF.full.map(LL);
    if (!full.length) return;
    L.polyline(full, { color: '#0f7f9e', weight: 2.4, opacity: 0.62, dashArray: '1 7', lineCap: 'round', interactive: false }).addTo(map);
    const end = full[full.length - 1];
    // zona de difusores
    L.circleMarker(end, { radius: 6, color: '#0f7f9e', weight: 2, fillColor: '#c9eef8', fillOpacity: 0.95, interactive: false }).addTo(map);
    const lbl = L.marker(end, {
      icon: L.divIcon({ className: '', html: '<div class="mompas-label" title="Difusores del emisario submarino de Mompás, a 43–46 m de profundidad">Difusores de Mompás</div>', iconSize: [0, 0], iconAnchor: [-12, 8] }),
      interactive: false, keyboard: false
    }).addTo(map);
    lbl.setZIndexOffset(400);
  }

  // ============================================================
  // 4. PINTAR RUTA Y ANIMACIÓN
  // ============================================================
  function routeLatLngs(route) {
    // polilínea continua de la red (sin la fase mar)
    const out = [];
    for (const s of route.segs) for (const p of s.pts) {
      const last = out[out.length - 1];
      if (!last || Math.abs(last[0] - p[0]) > 1e-7 || Math.abs(last[1] - p[1]) > 1e-7) out.push(p);
    }
    return out;
  }

  function drawRouteVisuals(route) {
    // limpiar
    state.routeGroup.clearLayers();
    if (state.houseMarker) { map.removeLayer(state.houseMarker); state.houseMarker = null; }

    // marcador de casa
    const homeIcon = L.divIcon({
      className: 'home-marker-wrap', iconSize: [40, 40], iconAnchor: [20, 40],
      html: '<div class="home-marker-inner"><span>🏠</span></div><div class="home-tag">Tu casa</div>'
    });
    state.houseMarker = L.marker([route.lat, route.lon], { icon: homeIcon, zIndexOffset: 900, interactive: false, keyboard: false }).addTo(map);

    // conector casa -> red (si no está justo encima)
    if (route.snapDist > 4) {
      L.polyline([[route.lat, route.lon], route.snap], { color: '#8f4a20', weight: 2.2, opacity: 0.8, dashArray: '2 6', lineCap: 'round', interactive: false }).addTo(state.routeGroup);
    }

    const netLL = routeLatLngs(route);
    const g = state.routeGroup;

    // ---- red hasta la EDAR
    L.polyline(netLL, { color: '#fffaf0', weight: 11, opacity: 0.92, lineCap: 'round', lineJoin: 'round', interactive: false, className: 'route-casing' }).addTo(g);
    L.polyline(netLL, { color: '#2a1a10', weight: 5.2, opacity: 0.96, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(g);

    // tramos de conexión estimada (puentes) resaltados en discontinuo coral
    let run = [];
    function flushRun() {
      if (run.length > 1) L.polyline(run, { color: '#f2793f', weight: 5.6, opacity: 1, dashArray: '3 9', lineCap: 'round', interactive: false }).addTo(g);
      run = [];
    }
    for (const s of route.segs) {
      if (s.kind === 2) { for (const p of s.pts) { const last = run[run.length - 1]; if (!last || last[0] !== p[0] || last[1] !== p[1]) run.push(p); } }
      else flushRun();
    }
    flushRun();

    // puntos en movimiento (red)
    L.polyline(netLL, { color: '#ffffff', weight: 2.6, opacity: 0.95, dashArray: '0.1 13', lineCap: 'round', interactive: false, className: 'route-flow' }).addTo(g);

    // ---- emisario (si va a Loiola)
    if (route.root === 0 && OUTF.full.length) {
      const endNet = netLL[netLL.length - 1];
      const edarLL = LL(META.edar_loiola);
      const outLL = [endNet, edarLL];
      for (const p of OUTF.full) { const q = LL(p); const last = outLL[outLL.length - 1]; if (Math.abs(last[0] - q[0]) > 1e-7 || Math.abs(last[1] - q[1]) > 1e-7) outLL.push(q); }
      L.polyline(outLL, { color: '#fffaf0', weight: 11, opacity: 0.92, lineCap: 'round', lineJoin: 'round', interactive: false, className: 'route-casing' }).addTo(g);
      L.polyline(outLL, { color: '#0f7f9e', weight: 5.2, opacity: 0.97, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(g);
      L.polyline(outLL, { color: '#e9fbff', weight: 2.6, opacity: 0.95, dashArray: '0.1 13', lineCap: 'round', interactive: false, className: 'route-flow' }).addTo(g);
    }
  }

  function cancelAnim() {
    if (state.raf) { cancelAnimationFrame(state.raf); state.raf = 0; }
    if (state.anim) state.anim.cancelled = true;
    state.anim = null;
  }

  function buildJourneyPath(route) {
    // path completo para la animación: red + (EDAR -> mar). `cum` siempre en paralelo a `pts`.
    const pts = [], cum = [];
    let d = 0, lastPhase = null;
    const phaseMarks = [{ d: 0, phase: 'house' }];
    function metric(a, b) { return Math.sqrt(Math.pow((b[0] - a[0]) * KY, 2) + Math.pow((b[1] - a[1]) * KX, 2)); }
    function addPoint(p) {
      if (pts.length) {
        const last = pts[pts.length - 1];
        const step = metric(last, p);
        if (step < 0.01) return;
        d += step;
      }
      pts.push(p); cum.push(d);
    }
    for (const s of route.segs) {
      if (s.phase !== lastPhase) { phaseMarks.push({ d: d, phase: s.phase }); lastPhase = s.phase; }
      for (let i = 0; i < s.pts.length; i++) addPoint(s.pts[i]);
    }
    const dEdar = d; // llegada a la EDAR
    phaseMarks.push({ d: dEdar, phase: 'edar' });
    let dOutStart = dEdar, dTotal = dEdar;
    if (route.root === 0 && OUTF.full.length) {
      // conector hasta el centro de la EDAR (por dentro de la planta)
      addPoint(LL(META.edar_loiola));
      dOutStart = d; // a partir de aquí, agua limpia
      lastPhase = 'out';
      phaseMarks.push({ d: dOutStart, phase: 'out' });
      for (const q of OUTF.full) addPoint(LL(q));
      dTotal = d;
    }
    // ordenar y deduplicar fases consecutivas iguales
    phaseMarks.sort(function (a, b) { return a.d - b.d; });
    const marks = [];
    for (const m of phaseMarks) {
      if (marks.length && marks[marks.length - 1].phase === m.phase) continue;
      marks.push(m);
    }
    return { pts: pts, cum: cum, dEdar: dEdar, dOutStart: dOutStart, dTotal: dTotal, marks: marks };
  }

  function phaseAt(jp, d) {
    // fase según distancia
    let ph = jp.marks[0] ? jp.marks[0].phase : 'alta';
    for (let i = 0; i < jp.marks.length; i++) { if (d >= jp.marks[i].d - 0.01) ph = jp.marks[i].phase; else break; }
    if (jp.dTotal > 0 && d >= jp.dTotal - 0.5) ph = 'done';
    return ph;
  }
  function pointAt(jp, d) {
    const cum = jp.cum, pts = jp.pts;
    if (d <= 0) return pts[0];
    if (d >= jp.dTotal) return pts[pts.length - 1];
    let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (cum[mid] <= d) lo = mid; else hi = mid; }
    const a = pts[lo], b = pts[hi];
    let segLen = cum[hi] - cum[lo];
    const t = segLen > 0 ? (d - cum[lo]) / segLen : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  function stepKeysFor(route) { return route.root === 0 ? ['house', 'muni', 'alta', 'edar', 'out'] : ['house', 'muni', 'alta', 'edar']; }

  function setPhase(ph, route) {
    if (state.phase === ph) { /* puede cambiar el texto igualmente si es 'alta' */ }
    const keys = stepKeysFor(route);
    if (ph === 'start') ph = 'house';
    let activeKey = ph;
    if (ph === 'done') activeKey = keys[keys.length - 1];
    const idx = Math.max(0, keys.indexOf(activeKey));
    $$('#timeline .step').forEach(function (el) {
      const k = el.getAttribute('data-step');
      const i = keys.indexOf(k);
      el.classList.toggle('done', i < idx || (ph === 'done' && i <= idx));
      el.classList.toggle('active', i === idx);
    });
    // estado
    const statusEl = $('#jStatus'), txtEl = $('#jStatusText');
    if (!statusEl || !txtEl) return;
    let txt, done = false;
    if (state.phase === ph && txtEl.getAttribute('data-ph') === ph) return;
    txtEl.setAttribute('data-ph', ph);
    switch (ph) {
      case 'house': txt = 'Saliendo de tu casa…'; break;
      case 'muni': txt = 'Bajando por la red municipal…'; break;
      case 'alta': {
        const dom = route.collectors.slice().sort(function (a, b) { return b.len - a.len; })[0];
        txt = dom ? 'Por el colector ' + prettyCollector(dom.name) + '…' : 'Por los colectores principales…';
        break;
      }
      case 'edar':
        txt = route.root === 0 ? 'En la EDAR de Loiola: limpiando el agua…' : 'En la EDAR de Gurutze…';
        break;
      case 'out': txt = 'Ya limpia, camino del mar…'; break;
      case 'done':
        txt = route.root === 0 ? '🌊 Fin del viaje: agua limpia en el Cantábrico' : 'Fin del viaje: EDAR de Gurutze';
        done = true; break;
      default: txt = 'Viajando…';
    }
    statusEl.classList.toggle('done', done);
    txtEl.textContent = txt;
    state.phase = ph;
  }

  function playJourney(route) {
    cancelAnim();
    drawRouteVisuals(route);
    // marcador viajero
    if (state.poopMarker) { map.removeLayer(state.poopMarker); state.poopMarker = null; }
    const icon = L.divIcon({ className: 'poop-marker', iconSize: [42, 42], iconAnchor: [21, 21], html: '<div class="poop-marker-inner" id="poopInner">💩</div>' });
    state.poopMarker = L.marker([route.lat, route.lon], { icon: icon, zIndexOffset: 1200, interactive: false, keyboard: false }).addTo(map);
    state.poopInner = $('#poopInner');
    const jp = buildJourneyPath(route);
    if (!jp.pts.length) return;
    state.poopMarker.setLatLng(jp.pts[0]);
    state.phase = null;
    setPhase('house', route);

    const travelDist = jp.dTotal; // metros animados
    const baseMs = clamp(travelDist / 520 * 1000, 5500, 16000);
    const dwellMs = (route.root === 0 && jp.dTotal > jp.dEdar + 50) ? 1500 : 0;
    const fracEdar = jp.dTotal > 0 ? clamp(jp.dEdar / jp.dTotal, 0.05, 0.95) : 1;
    const tEdar = baseMs * fracEdar;
    const totalMs = baseMs + dwellMs;
    const anim = { cancelled: false, start: performance.now() };
    state.anim = anim;
    let lastPhase = 'house';

    const delayMs = 650;
    function frame(now) {
      if (anim.cancelled) return;
      const raw = now - anim.start;
      if (raw < delayMs) {
        // pequeño instante "saliendo de casa"
        state.poopMarker.setLatLng(jp.pts[0]);
        if (lastPhase !== 'house' || state.phase !== 'house') { lastPhase = 'house'; state.phase = null; setPhase('house', route); }
        state.raf = requestAnimationFrame(frame);
        return;
      }
      const elapsed = Math.min(totalMs, raw - delayMs);
      let d;
      if (elapsed <= tEdar) {
        d = (elapsed / tEdar) * jp.dEdar;
      } else if (elapsed <= tEdar + dwellMs) {
        // pausa en la EDAR (mostrando la fase 'edar')
        d = jp.dEdar;
      } else {
        const restT = elapsed - tEdar - dwellMs, restTotal = totalMs - tEdar - dwellMs;
        const f = restTotal > 0 ? restT / restTotal : 1;
        d = jp.dEdar + f * (jp.dTotal - jp.dEdar);
      }
      // fase
      let ph = phaseAt(jp, d);
      // durante la pausa en la EDAR, fase 'edar'
      if (dwellMs > 0 && elapsed > tEdar * 0.985 && elapsed <= tEdar + dwellMs) ph = 'edar';
      // precisión: antes de llegar del todo a la EDAR no marcar 'out'
      if (ph === 'out' && d < jp.dOutStart - 0.01) ph = 'edar';
      const pos = pointAt(jp, d);
      state.poopMarker.setLatLng(pos);
      if (state.poopInner) {
        const clean = route.root === 0 && d >= jp.dOutStart - 0.01;
        state.poopInner.classList.toggle('clean', clean);
        if (clean && state.poopInner.textContent !== '💧') state.poopInner.textContent = '💧';
        if (!clean && state.poopInner.textContent !== '💩') state.poopInner.textContent = '💩';
      }
      if (ph !== lastPhase) { lastPhase = ph; setPhase(ph, route); }
      if (elapsed >= totalMs) {
        // fin
        state.poopMarker.setLatLng(jp.pts[jp.pts.length - 1]);
        if (route.root === 0) {
          if (state.poopInner) { state.poopInner.classList.add('clean', 'at-sea'); state.poopInner.textContent = '💧'; }
          setPhase('done', route);
        } else {
          setPhase('done', route);
        }
        state.raf = 0; state.anim = null;
        return;
      }
      state.raf = requestAnimationFrame(frame);
    }
    state.raf = requestAnimationFrame(frame);
  }

  // ============================================================
  // 5. GEOCODIFICACIÓN INVERSA
  // ============================================================
  async function reverseGeocode(lat, lon) {
    if (state.geocodeCtrl) { try { state.geocodeCtrl.abort(); } catch (e) { } }
    state.geocodeCtrl = new AbortController();
    const ctrl = state.geocodeCtrl;
    try {
      const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + lat.toFixed(6) + '&lon=' + lon.toFixed(6) + '&zoom=18&addressdetails=1&accept-language=es';
      const r = await fetch(url, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }
  }

  // ============================================================
  // 6. VISTAS DEL PANEL
  // ============================================================
  function showView(name) {
    $('#viewIntro').hidden = name !== 'intro';
    $('#viewJourney').hidden = name !== 'journey';
    $('#viewError').hidden = name !== 'error';
    const sc = $('#panelScroll'); if (sc) sc.scrollTop = 0;
    expandPanel();
  }

  function renderError(kind, extra) {
    const v = $('#viewError');
    if (kind === 'far') {
      v.innerHTML =
        '<div class="err-emoji">🕳️</div>' +
        '<h2 class="err-h">Aquí no llega el alcantarillado del mapa</h2>' +
        '<p class="err-p">Has pinchado en un punto sin red de saneamiento publicada cerca (mar, monte o polígono sin datos). Prueba a pinchar sobre una casa o una calle de Donostialdea.</p>' +
        (extra && extra.near ? '<button class="btn btn-primary" id="btnNearest">📍 Llevarme al punto más cercano de la red (' + fmtM(extra.near.d) + ')</button>' : '') +
        '<button class="btn btn-ghost" id="btnErrHome" style="margin-left:6px">Volver al inicio</button>';
      const bn = $('#btnNearest'); if (bn) bn.onclick = function () { handleHouseClick(extra.near.lat, extra.near.lon, { fly: false, skipFarCheck: true }); };
    } else {
      v.innerHTML = '<div class="err-emoji">🤷</div><h2 class="err-h">No consigo encontrar la ruta</h2><p class="err-p">' + esc(extra || '') + '</p><button class="btn btn-primary" id="btnErrHome2">Volver al inicio</button>';
    }
    const b = $('#btnErrHome') || $('#btnErrHome2');
    if (b) b.onclick = function () { resetToIntro(); };
    showView('error');
  }

  function resetToIntro() {
    cancelAnim();
    closeProfile();
    profileState = null;
    clearRoturas();
    state.route = null; state.routeProfile = null;
    state.routeSeq++;
    state.routeGroup.clearLayers();
    if (state.houseMarker) { map.removeLayer(state.houseMarker); state.houseMarker = null; }
    if (state.poopMarker) { map.removeLayer(state.poopMarker); state.poopMarker = null; }
    if (window.history && history.replaceState) history.replaceState(null, '', location.pathname + location.search);
    showView('intro');
  }

  function collectorChipsHtml(route) {
    return route.collectors.map(function (c) {
      const col = SYS[Math.min(3, Math.max(0, c.sys))].color;
      return '<span class="coll"><i style="background:' + col + '"></i>' + esc(prettyCollector(c.name)) + ' <small>' + fmtKm1(c.len) + '</small></span>';
    }).join('');
  }

  function renderJourney(route) {
    const isG = route.root === 1;
    const v = $('#viewJourney');
    const kmTxt = fmtKm1(route.totalLen);
    const timeTxt = fmtTime(route.timeSec);
    const domSys = route.domSys;
    const sysTxt = isG ? 'Gurutze' : (domSys <= 2 ? SYS[domSys].name : 'Mixto');
    const sysCol = isG ? '#7a55d6' : SYS[Math.min(3, domSys)].color;

    // paso 1: casa
    let houseText, houseMeta;
    if (route.snapDist > 12) {
      houseMeta = 'conexión estimada · ' + fmtM(route.snapDist);
      houseText = 'Tu casa queda a <b>' + fmtM(route.snapDist) + '</b> de la tubería más cercana del mapa. Ese trocito inicial es una conexión estimada: la acometida privada no es un dato público.';
    } else {
      houseMeta = 'salida';
      houseText = 'Sales por la acometida y enganchas con la tubería de la calle.';
    }

    // paso 2: red municipal
    let muniTitle, muniMeta, muniText;
    const layers = route.layerLen;
    const muniParts = [];
    if (layers[1] > 1) muniParts.push('fecales');
    if (layers[2] > 1) muniParts.push('unitarias');
    if (layers[3] > 1) muniParts.push('colector municipal');
    if (route.muniLen > 1) {
      muniTitle = 'Red municipal de ' + (route.muniName || route.municipio);
      muniMeta = fmtM(route.muniLen) + (muniParts.length ? ' · ' + muniParts.join(' + ') : '');
      muniText = 'Bajas por las tuberías de la calle' + (muniParts.length ? ' (' + muniParts.join(', ') + ')' : '') + ' hasta enganchar con la red de colectores de Aguas del Añarbe.';
    } else {
      muniTitle = 'Red municipal de ' + route.municipio;
      muniMeta = 'sin red de calle publicada';
      muniText = 'En ' + route.municipio + ' no hay red municipal publicada en este mapa: conectamos directamente con el colector principal más cercano (conexión estimada).';
    }

    // paso 3: colectores
    let altaText = 'El agua entra en la red de alta y sigue los colectores reales de Aguas del Añarbe hasta la depuradora.';
    if (route.nBridges > 0 && route.bridgeLen > 1) {
      const many = route.nBridges > 1;
      altaText += ' Hay <b>' + route.nBridges + ' conexi' + (many ? 'ones estimadas' : 'ón estimada') + '</b> (' + fmtM(route.bridgeLen) + ') donde el dato publicado tiene un hueco; ' + (many ? 'van' : 'va') + ' en línea discontinua naranja.';
    }
    const altaMeta = fmtM(route.altaLen) + ' · red de alta (AGASA)';

    // paso 4: EDAR
    let edarTitle, edarMeta, edarText, edarExtra;
    if (isG) {
      edarTitle = 'EDAR de Gurutze <small>final del viaje</small>';
      edarMeta = 'Oiartzun · EDAR propia';
      edarText = 'Tu agua no va a Loiola: esta zona de Oiartzun se trata en la pequeña depuradora de Gurutze, en servicio desde 2011. El viaje termina aquí.';
      edarExtra = '<div class="edar-facts"><span>En servicio desde 2011</span><span>EDAR de Gurutze</span></div>';
    } else {
      edarTitle = 'EDAR de Loiola <small>la gran depuradora</small>';
      edarMeta = 'Donostia / San Sebastián · junto al Urumea';
      edarText = 'Tu agua llega a la depuradora que trata las aguas de 10 municipios de Donostialdea. Allí se limpia en tres fases:';
      edarExtra = '<div class="micro-steps"><span>🧹 Desbaste, desarenado y desengrasado</span><span>🦠 Tratamiento biológico</span><span>⬇️ Decantación</span></div>' +
        '<div class="edar-facts"><span>En servicio desde 2005</span><span>Hasta 4.500 l/s</span><span>430.000 hab-eq</span><span>≈ 40 hm³ al año</span></div>';
    }

    // paso 5: emisario
    const outLen = route.outLen;
    const subLen = OUTF.len_submarine + OUTF.len_diffusers;
    const outStep = isG ? '' :
      '<div class="step" data-step="out"><div class="step-ico">🌊</div><div class="step-body">' +
      '<div class="step-title">Emisario de Mompás <small>vuelta al mar</small></div>' +
      '<div class="step-text">El agua ya limpia sale de la EDAR por el emisario: tramo terrestre siguiendo el cauce del Urumea y la costa hasta Mompás, y después <b>' + fmtM(subLen) + '</b> mar adentro hasta los difusores, a 43–46 m de profundidad.</div>' +
      '<div class="edar-facts"><span>' + fmtM(outLen) + ' desde la EDAR</span><span>8 difusores</span><span>1.200 m mar adentro</span></div>' +
      '</div></div>';

    const fact = isG
      ? 'El emisario submarino de Mompás entró en servicio en 2001. Hasta 2005, las aguas residuales de Donostialdea se vertían al mar sin depurar.'
      : 'Los lodos también se aprovechan: el 100 % se seca térmicamente y se usa como fertilizante agrícola, y el biogás que generan se convierte en electricidad en la propia planta.';

    v.innerHTML =
      '<div class="j-eyebrow" id="jEyebrow">Tu viaje particular</div>' +
      '<h2 class="j-place" id="jPlace">Tu casa<small id="jPlaceSub">Pinchaste aquí · ' + esc(route.municipio) + '</small></h2>' +
      '<div class="j-stats">' +
        '<div class="j-stat"><b>' + kmTxt + '</b><span>hasta la EDAR' + (isG ? ' Gurutze' : ' Loiola') + '</span></div>' +
        '<div class="j-stat"><b>' + timeTxt + '</b><span>en llegar (estimado)</span></div>' +
        '<div class="j-stat sys"><b style="color:' + sysCol + '">' + esc(sysTxt) + '</b><span>sistema</span></div>' +
      '</div>' +
      '<div class="status" id="jStatus"><span class="pulse"></span><span id="jStatusText">Saliendo de tu casa…</span></div>' +
      '<div class="timeline" id="timeline">' +
        '<div class="step" data-step="house"><div class="step-ico">🏠</div><div class="step-body">' +
          '<div class="step-title">Tu casa <small>' + esc(houseMeta) + '</small></div>' +
          '<div class="step-text">' + houseText + '</div></div></div>' +
        '<div class="step" data-step="muni"><div class="step-ico">🕳️</div><div class="step-body">' +
          '<div class="step-title">' + esc(muniTitle) + ' <small>' + esc(muniMeta) + '</small></div>' +
          '<div class="step-text">' + muniText + '</div></div></div>' +
        '<div class="step" data-step="alta"><div class="step-ico">🧵</div><div class="step-body">' +
          '<div class="step-title">Colectores principales <small>' + esc(altaMeta) + '</small></div>' +
          '<div class="step-text">' + altaText + '</div>' +
          '<div class="collectors">' + collectorChipsHtml(route) + '</div></div></div>' +
        '<div class="step" data-step="edar"><div class="step-ico">🏭</div><div class="step-body">' +
          '<div class="step-title">' + edarTitle + '</div>' +
          '<div class="step-text"><b>' + esc(edarMeta) + '.</b> ' + edarText + '</div>' + edarExtra + '</div></div>' +
        outStep +
      '</div>' +
      '<div class="fact-box"><span class="fb-ico">💡</span><div><b>¿Sabías que…?</b> ' + fact + '</div></div>' +
      '<div class="j-actions">' +
        '<button class="btn btn-primary" id="btnProfile">📈 Ver perfil en altura</button>' +
        '<button class="btn btn-ghost" id="btnReplay">🔄 Repetir viaje</button>' +
        '<button class="btn btn-ghost" id="btnNew">🏠 Probar otra casa</button>' +
        '<button class="btn btn-ghost" id="btnShare">🔗 Copiar enlace</button>' +
      '</div>' +
      '<div class="j-foot"><b>Cómo se lee:</b> distancias medidas sobre la geometría real de la red (AGASA y redes municipales). Tiempo estimado a velocidad de flujo por gravedad (0,8 m/s en red municipal y 1,2 m/s en colectores); no es una medición hidráulica.</div>';

    $('#btnProfile').onclick = function () { openProfile(); };
    $('#btnReplay').onclick = function () { playJourney(route); };
    $('#btnNew').onclick = function () { resetToIntro(); };
    $('#btnShare').onclick = function () { shareRoute(route); };
    showView('journey');
  }

  function shareRoute(route) {
    const url = location.href.split('#')[0] + '#casa=' + route.lat.toFixed(5) + ',' + route.lon.toFixed(5);
    if (window.history && history.replaceState) history.replaceState(null, '', url);
    const done = function () { toast('🔗 Enlace copiado: ábrelo para repetir este viaje'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url, done); });
    } else fallbackCopy(url, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done(); } catch (e) { toast('No se ha podido copiar. Copia la URL a mano.'); }
    document.body.removeChild(ta);
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }

  // ============================================================
  // 7. CLICK EN CASA
  // ============================================================
  function handleHouseClick(lat, lon, opts) {
    opts = opts || {};
    let route;
    try { route = computeRoute(lat, lon); }
    catch (e) { console.error(e); route = { error: 'fail' }; }
    if (route.error === 'far' && !opts.skipFarCheck) {
      // buscar el punto más cercano (sin límite) para ofrecerlo
      const near = nearestEdge(lon, lat, 6000);
      cancelAnim();
      state.route = null; state.routeProfile = null; state.routeSeq++;
      clearRoturas();
      state.routeGroup.clearLayers();
      if (state.houseMarker) { map.removeLayer(state.houseMarker); state.houseMarker = null; }
      if (state.poopMarker) { map.removeLayer(state.poopMarker); state.poopMarker = null; }
      renderError('far', near ? { near: near } : null);
      return;
    }
    if (route.error) { clearRoturas(); state.routeProfile = null; renderError('fail', 'Prueba a pinchar en otra casa o en una calle de Donostialdea.'); return; }
    if (opts.skipFarCheck && route.error === 'far') { route = null; }
    if (!route) { clearRoturas(); state.routeProfile = null; renderError('far', null); return; }

    state.route = route;
    state.routeSeq++;
    const seq = state.routeSeq;
    // perfil (cotas, instalaciones y cámaras de rotura del recorrido) y roturas solo de este recorrido en el mapa
    try {
      state.routeProfile = buildProfile(route);
      showRouteRoturas(state.routeProfile);
    } catch (e) { console.warn('perfil:', e); state.routeProfile = null; clearRoturas(); }

    // etiqueta provisional
    if (opts.place) {
      route.placeMain = opts.place.main; route.placeSub = opts.place.sub;
    } else {
      route.placeMain = 'Tu casa en ' + route.municipio;
      route.placeSub = 'Pinchaste aquí · ' + route.municipio;
    }
    status0(route, seq);
    if (!opts.place) {
      reverseGeocode(lat, lon).then(function (j) {
        if (seq !== state.routeSeq || !j || !j.address) return;
        const a = j.address;
        const barrio = a.neighbourhood || a.suburb || a.quarter || a.city_district || a.hamlet || a.village || a.town;
        const city = a.city || a.town || a.village || a.municipality || route.municipio;
        const road = a.road || a.pedestrian || a.footway || a.cycleway || a.path;
        if (barrio) { route.placeMain = 'Tu casa en ' + barrio; route.placeSub = [road, city].filter(Boolean).join(' · '); }
        else if (road) { route.placeMain = 'Tu casa en ' + road; route.placeSub = city + ' · Donostialdea'; }
        else if (city) { route.placeMain = 'Tu casa en ' + city; route.placeSub = 'Donostialdea'; }
        updatePlace(seq);
      });
    }

    // hash
    if (window.history && history.replaceState) {
      history.replaceState(null, '', location.pathname + location.search + '#casa=' + lat.toFixed(5) + ',' + lon.toFixed(5));
    }
    // encuadrar el viaje completo (casa -> EDAR -> mar)
    fitJourney(route, !!opts.immediate);
  }

  function journeyBounds(route) {
    const b = L.latLngBounds([]);
    b.extend([route.lat, route.lon]);
    for (const s of route.segs) for (const p of s.pts) b.extend(p);
    if (route.root === 0) {
      b.extend(LL(META.edar_loiola));
      for (const p of OUTF.full) b.extend(LL(p));
    }
    return b;
  }
  function fitJourney(route, immediate) {
    const b = journeyBounds(route);
    const mobile = window.matchMedia('(max-width: 860px)').matches;
    let opts;
    if (mobile) {
      const h = window.innerHeight;
      const panelEl = document.getElementById('panel');
      const pr = panelEl ? panelEl.getBoundingClientRect() : null;
      const covered = pr ? Math.max(0, Math.min(h, h - pr.top)) : Math.min(h * 0.56, 540);
      opts = { paddingTopLeft: [14, 74], paddingBottomRight: [14, Math.round(covered) + 24], maxZoom: 14 };
    } else {
      opts = { paddingTopLeft: [40, 172], paddingBottomRight: [452, 30], maxZoom: 14 };
    }
    if (immediate) { opts.animate = false; map.fitBounds(b, opts); }
    else { opts.duration = 1.1; map.flyToBounds(b, opts); }
  }

  function updatePlace(seq) {
    if (seq !== state.routeSeq || !state.route) return;
    const el = $('#jPlace'), sub = $('#jPlaceSub');
    if (el && el.childNodes[0] && el.childNodes[0].nodeType === 3) { el.childNodes[0].nodeValue = state.route.placeMain; }
    if (sub) sub.textContent = state.route.placeSub;
  }

  function status0(route, seq) {
    // render inicial del viaje y lanzar animación (después de que el DOM exista)
    renderJourney(route);
    updatePlace(seq);
    playJourney(route);
  }

  // ============================================================
  // 7-bis. PERFIL LONGITUDINAL DEL RECORRIDO
  // ============================================================
  let profileState = null;
  const PF_COL = { gra: '#2a1a10', imp: '#e2673a', est: '#e2673a', out: '#0f7f9e', 'out-est': '#0f7f9e' };
  const POI_COL = { ebar: '#e2673a', bombeo: '#e2673a', tanque: '#1687b0', aliviadero: '#1687b0', vertido: '#c9584a', edar: '#8f4a20', house: '#8f4a20', difusores: '#0f7f9e', coast: '#0f7f9e', rotura: '#c9584a' };
  function softName(nm) {
    return String(nm || '').replace(/^EBAR\s+/i, '').trim().split(/\s+/).map(function (w) {
      if (/\d/.test(w) || w.length <= 3) return w;
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(' ');
  }

  function cleanFacName(raw, fallback) {
    let n = String(raw == null ? '' : raw).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    if (!n) return fallback;
    if (/^\d+$/.test(n)) return fallback + ' ' + n;
    return n;
  }

  // Construye el perfil (cotas del tubo, terreno, mar, puntos) para una ruta
  function buildProfile(route) {
    const segs = route.segs, N = segs.length;
    const bS = new Array(N + 1), bLL = new Array(N + 1), bRaw = new Array(N + 1);
    const segInfo = [];
    let s = 0;
    for (let i = 0; i < N; i++) {
      const seg = segs[i];
      bS[i] = s; bLL[i] = seg.pts[0]; bRaw[i] = (seg.z0 != null ? seg.z0 : null);
      const nm = (seg.kind === 0 && seg.name >= 0) ? prettyCollector(NAMES[seg.name]) : '';
      segInfo.push({ s0: s, s1: s + seg.len, len: seg.len, kind: seg.kind, layer: seg.layer, sys: seg.sys, name: seg.name, pname: nm, tc: seg.tc || 0, muni: seg.muni || '' });
      s += seg.len;
    }
    bS[N] = s;
    bLL[N] = segs[N - 1].pts[segs[N - 1].pts.length - 1];
    bRaw[N] = (segs[N - 1].z1 != null ? segs[N - 1].z1 : null);
    // si el extremo final de un tramo tiene cota pero el inicio del siguiente no la trae,
    // heredamos esa cota para no perderla (p. ej. el techo de una impulsión: 68,04 m en Zubieta)
    for (let i = N - 1; i > 0; i--) {
      if (bRaw[i] == null && segs[i - 1].z1 != null) bRaw[i] = segs[i - 1].z1;
    }
    const sEdar = s;

    // terreno (DEM) en cada frontera
    const bTer = bLL.map(function (p) { return demAt(p[1], p[0]); });

    // rellenar cotas que faltan: interpolando entre puntos conocidos o, si no hay, a partir del terreno
    const knownIdx = [];
    for (let i = 0; i <= N; i++) if (bRaw[i] != null) knownIdx.push(i);
    const bZ = new Array(N + 1), bKnown = new Array(N + 1);
    for (let i = 0; i <= N; i++) {
      if (bRaw[i] != null) { bZ[i] = bRaw[i]; bKnown[i] = true; continue; }
      bKnown[i] = false;
      let p = -1, n = -1;
      for (let k = knownIdx.length - 1; k >= 0; k--) { if (knownIdx[k] < i) { p = knownIdx[k]; break; } }
      for (let k = 0; k < knownIdx.length; k++) { if (knownIdx[k] > i) { n = knownIdx[k]; break; } }
      if (p >= 0 && n >= 0) {
        const t = (bS[i] - bS[p]) / Math.max(0.001, bS[n] - bS[p]);
        bZ[i] = bRaw[p] + (bRaw[n] - bRaw[p]) * t;
      } else if (p >= 0) { bZ[i] = bRaw[p]; }
      else if (n >= 0) { bZ[i] = bRaw[n]; }
      else {
        const ter = bTer[i] != null ? bTer[i] : 15;
        const isImp = segInfo[Math.min(i, N - 1)].tc === 1 && segInfo[Math.min(i, N - 1)].kind !== 2;
        bZ[i] = ter - (isImp ? 1.5 : 3.5);
      }
    }

    // piezas del tubo por la red
    const pieces = [];
    for (let i = 0; i < N; i++) {
      const info = segInfo[i];
      const cls = info.kind === 2 ? 'est' : (info.tc === 1 ? 'imp' : 'gra');
      pieces.push({
        s0: bS[i], s1: bS[i + 1], z0: bZ[i], z1: bZ[i + 1], cls: cls,
        real: !!(bKnown[i] && bKnown[i + 1]), label: info.pname || '', segIdx: i
      });
    }

    // terreno: fronteras + puntos medios de tramos largos
    const terrain = [];
    for (let i = 0; i <= N; i++) if (bTer[i] != null) terrain.push({ s: bS[i], z: bTer[i] });
    for (let i = 0; i < N; i++) {
      if (segs[i].len > 140 && segs[i].pts.length >= 2) {
        const p = segs[i].pts[Math.floor(segs[i].pts.length / 2)];
        const t = demAt(p[1], p[0]);
        if (t != null) terrain.push({ s: bS[i] + segs[i].len / 2, z: t });
      }
    }

    // grupos de impulsión (tramos contiguos con tc=1, sin contar puentes).
    // Se excluyen los bombeos internos de la propia EDAR (los últimos ~220 m antes de llegar).
    const allImpGroups = [];
    let g = null;
    for (let i = 0; i < N; i++) {
      const info = segInfo[i];
      const isImp = info.kind !== 2 && info.tc === 1;
      if (isImp) { if (!g) g = { s0: info.s0, s1: info.s1, idx0: i, idx1: i }; else { g.s1 = info.s1; g.idx1 = i; } }
      else if (g) { allImpGroups.push(g); g = null; }
    }
    if (g) allImpGroups.push(g);
    const impGroups = allImpGroups.filter(function (gr) { return gr.s0 < sEdar - 220; });

    // emisario (solo Loiola): EDAR -> mar
    const root = route.root;
    let sOut0 = sEdar, sCoast = sEdar, sEnd = sEdar;
    const zEdar = bZ[N];
    if (root === 0 && OUTF.full.length) {
      const edarLL = LL(META.edar_loiola);
      const lastPt = bLL[N];
      const connLen = Math.hypot((edarLL[0] - lastPt[0]) * KY, (edarLL[1] - lastPt[1]) * KX);
      sOut0 = sEdar + connLen;
      const outLL = OUTF.full.map(LL);
      let acc = 0; const dOut = [0];
      for (let i = 1; i < outLL.length; i++) {
        acc += Math.hypot((outLL[i][0] - outLL[i - 1][0]) * KY, (outLL[i][1] - outLL[i - 1][1]) * KX);
        dOut.push(acc);
      }
      const L1 = OUTF.len_land, L2 = OUTF.len_tunnel, L3 = OUTF.len_submarine, L4 = OUTF.len_diffusers;
      const Lland = L1 + L2, Lsub = L3, Ldiff = L4;
      const relTotal = dOut[outLL.length - 1] || (Lland + Lsub + Ldiff);
      const scaleOut = relTotal / Math.max(1, Lland + Lsub + Ldiff);
      sCoast = sOut0 + Lland;
      sEnd = sOut0 + Lland + Lsub + Ldiff;
      function zOut(rel) {
        if (rel <= Lland) return zEdar + (-4 - zEdar) * (rel / Math.max(1, Lland));
        const r = rel - Lland;
        if (r <= Lsub) {
          const u = r / Math.max(1, Lsub);
          if (u <= 0.38) return -4 + (-33.5 + 4) * (u / 0.38);
          return -33.5 + (-43 + 33.5) * ((u - 0.38) / 0.62);
        }
        return -43 + (-45 + 43) * clamp((r - Lsub) / Math.max(1, Ldiff), 0, 1);
      }
      // conector por dentro de la EDAR
      pieces.push({ s0: sEdar, s1: sOut0, z0: zEdar, z1: zEdar, cls: 'out-est', real: false, label: 'EDAR', segIdx: -1 });
      let prevS = sOut0, prevZ = zEdar;
      for (let i = 1; i < outLL.length; i++) {
        const rel = dOut[i] / scaleOut;
        const gs = sOut0 + rel, z = zOut(rel);
        const schem = rel <= Lland; // terrestre + túnel: esquema; submarino y difusores: según proyecto
        pieces.push({ s0: prevS, s1: gs, z0: prevZ, z1: z, cls: schem ? 'out-est' : 'out', real: !schem, label: 'Emisario de Mompás', segIdx: -1 });
        prevS = gs; prevZ = z;
      }
      for (let i = 0; i < outLL.length; i++) {
        const gs = sOut0 + dOut[i] / scaleOut;
        if (gs > sCoast + 1) break;
        const t = demAt(outLL[i][1], outLL[i][0]);
        if (t != null) terrain.push({ s: gs, z: t });
      }
    }
    terrain.sort(function (a, b) { return a.s - b.s; });

    // helpers de consulta
    function terrainAt(sq) {
      if (!terrain.length) return null;
      if (sq <= terrain[0].s) return terrain[0].z;
      const lastT = terrain[terrain.length - 1];
      if (sq >= lastT.s) return lastT.z;
      let lo = 0, hi = terrain.length - 1;
      while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (terrain[mid].s <= sq) lo = mid; else hi = mid; }
      const a = terrain[lo], b = terrain[hi];
      const t = b.s > a.s ? (sq - a.s) / (b.s - a.s) : 0;
      return a.z + (b.z - a.z) * t;
    }
    function pipeAt(sq) {
      for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        if (sq >= p.s0 - 0.01 && sq <= p.s1 + 0.01) {
          const t = p.s1 > p.s0 ? clamp((sq - p.s0) / (p.s1 - p.s0), 0, 1) : 0;
          return { z: p.z0 + (p.z1 - p.z0) * t, piece: p };
        }
      }
      return null;
    }
    function segAt(sq) {
      if (sq < 0 || sq > sEdar) return null;
      for (let i = 0; i < N; i++) if (sq >= segInfo[i].s0 - 0.001 && sq <= segInfo[i].s1 + 0.001) return segInfo[i];
      return segInfo[N - 1];
    }

    const prof = {
      route: route, root: root, segs: segInfo, pieces: pieces, terrain: terrain, impGroups: impGroups,
      sEdar: sEdar, sOut0: sOut0, sCoast: sCoast, sEnd: sEnd, zEdar: zEdar, total: sEnd,
      terrainAt: terrainAt, pipeAt: pipeAt, segAt: segAt, pois: []
    };

    // ---------- puntos por los que pasa ----------
    const pois = [];
    function nearestOnRoute(lat, lng) {
      let best = null;
      for (let i = 0; i < N; i++) {
        const pts = segs[i].pts, L = segs[i].len, s0 = segInfo[i].s0;
        let acc = 0;
        for (let k = 0; k < pts.length; k++) {
          if (k > 0) acc += Math.hypot((pts[k][0] - pts[k - 1][0]) * KY, (pts[k][1] - pts[k - 1][1]) * KX);
          const d = Math.hypot((pts[k][0] - lat) * KY, (pts[k][1] - lng) * KX);
          if (!best || d < best.d) best = { d: d, s: s0 + Math.min(acc, L), lat: pts[k][0], lng: pts[k][1] };
        }
      }
      return best;
    }
    // inicio
    pois.push({ type: 'house', icon: '🏠', name: 'Tu casa', sub: 'Salida', s: 0, z: (bTer[0] != null ? bTer[0] : demAt(route.lon, route.lat)), anchor: 'surface' });
    // EDAR
    pois.push({ type: 'edar', icon: '🏭', name: root === 0 ? 'EDAR de Loiola' : 'EDAR de Gurutze', sub: root === 0 ? 'Final de la red · Donostia' : 'Final del viaje · Oiartzun', s: sEdar, z: terrainAt(sEdar), anchor: 'surface' });
    if (root === 0 && OUTF.full.length) {
      pois.push({ type: 'coast', icon: '📍', name: 'Mompás · costa', sub: 'Entrada del emisario submarino', s: sCoast, z: 0, anchor: 'sea' });
      pois.push({ type: 'difusores', icon: '🌊', name: 'Difusores de Mompás', sub: '8 difusores · 43–46 m de profundidad', s: sEnd, z: -45, anchor: 'sea' });
    }
    // estaciones de bombeo ligadas a tramos de impulsión
    const usedBombeos = {};
    const usedRot = {};
    function isPlantWell(b) { const n = String(b.denominacion || ''); return /^POZO BOMBEO/i.test(n) || /AUXILIAR/i.test(n); }
    impGroups.forEach(function (gr) {
      const p0 = segs[gr.idx0].pts[0];
      const endPts = segs[gr.idx1].pts; const p1 = endPts[endPts.length - 1];
      let best = null;
      FAC.bombeos.forEach(function (b) {
        if (!b.ll || isPlantWell(b)) return;
        const bl = LL(b.ll);
        const d = Math.hypot((bl[0] - p0[0]) * KY, (bl[1] - p0[1]) * KX);
        if (d <= 280 && (!best || d < best.d)) best = { d: d, b: b };
      });
      const pz = pipeAt(gr.s0);
      let pumpName = null, pumpData = null;
      if (best) {
        pumpData = best.b; pumpName = cleanFacName(best.b.denominacion, 'EBAR');
        gr.pump = pumpName;
        if (!usedBombeos[pumpName]) {
          usedBombeos[pumpName] = true;
          pois.push({ type: 'ebar', icon: '⚙️', name: pumpName, sub: 'Estación de bombeo · impulsión', s: gr.s0, z: pz ? pz.z : 0, anchor: 'pipe', data: best.b });
        }
      } else {
        pois.push({ type: 'bombeo', icon: '⬆️', name: 'Tramo de impulsión', sub: 'Bombeo' + (segs[gr.idx0].muni ? ' · ' + segs[gr.idx0].muni : ''), s: gr.s0, z: pz ? pz.z : 0, anchor: 'pipe' });
      }
      // cámara de rotura al final de la impulsión: la que indica el SIG (punto_rotura de la EBAR)
      // o, si no consta, la cámara de rotura más cercana al final del tramo (≤ 90 m)
      const pzEnd = pipeAt(gr.s1 - 0.5) || pipeAt(gr.s1);
      let rot = null, rdist = 0;
      if (pumpData && pumpData.punto_rotura) {
        const code = String(pumpData.punto_rotura).trim().toLowerCase();
        rot = (FAC.roturas || []).find(function (r) { return String(r.clave_campo || '').trim().toLowerCase() === code; }) || null;
      }
      if (!rot) {
        (FAC.roturas || []).forEach(function (r) {
          if (!r.ll) return;
          const bl = LL(r.ll); const d = Math.hypot((bl[0] - p1[0]) * KY, (bl[1] - p1[1]) * KX);
          if (d <= 90 && (!rot || d < rdist)) { rot = r; rdist = d; }
        });
      }
      const zEnd = pzEnd ? pzEnd.z : 0;
      if (rot) {
        if (rot.clave_campo) usedRot[String(rot.clave_campo).toLowerCase()] = true;
        const linked = roturaLinked(rot);
        const nm = linked.length ? 'Rotura ' + softName(linked[0]) : (pumpName ? 'Rotura ' + softName(pumpName) : 'Rotura ' + (rot.clave_campo || 'de carga'));
        let tipo = String(rot.tipo_registro || 'cámara de rotura').toLowerCase();
        if (!/rotura/.test(tipo) && /rotura/i.test(String(rot.observaciones || ''))) tipo = 'arqueta de rotura · ' + tipo;
        pois.push({ type: 'rotura', icon: '⤵️', name: nm, sub: tipo, s: gr.s1, z: zEnd, anchor: 'pipe', data: rot, linked: linked.length ? linked : (pumpName ? [pumpName] : []) });
        gr.rotura = nm;
      } else {
        pois.push({ type: 'rotura', icon: '⤵️', name: 'Rotura de carga', sub: 'fin de la impulsión', s: gr.s1, z: zEnd, anchor: 'pipe', data: {}, linked: pumpName ? [pumpName] : [] });
      }
    });
    // otras EBAR cercanas al recorrido
    FAC.bombeos.forEach(function (b) {
      if (!b.ll || isPlantWell(b)) return;
      const nm = cleanFacName(b.denominacion, 'EBAR');
      if (usedBombeos[nm]) return;
      const bl = LL(b.ll); const nr = nearestOnRoute(bl[0], bl[1]);
      if (nr && nr.d <= 38 && Math.abs(nr.s - sEdar) > 90) {
        // evitar duplicar una EBAR ya anotada a menos de 150 m
        const dup = pois.some(function (p) { return p.type === 'ebar' && Math.abs(p.s - nr.s) < 150; });
        if (dup) return;
        usedBombeos[nm] = true;
        const pz = pipeAt(nr.s);
        const subE = EBAR_NOTES[nm] ? 'Estación de bombeo · alivios de lluvia' : 'Estación de bombeo · junto al recorrido';
        pois.push({ type: 'ebar', icon: '⚙️', name: nm, sub: subE, s: nr.s, z: pz ? pz.z : (terrainAt(nr.s) || 0), anchor: 'pipe', data: b });
      }
    });
    // otras cámaras de rotura que el recorrido atraviesa (≤ 22 m), además de las de fin de impulsión
    (FAC.roturas || []).forEach(function (r) {
      if (!r.ll) return;
      const code = String(r.clave_campo || '').toLowerCase();
      if (code && usedRot[code]) return;
      const bl = LL(r.ll); const nr = nearestOnRoute(bl[0], bl[1]);
      if (!nr || nr.d > 22 || Math.abs(nr.s - sEdar) < 70) return;
      if (code) usedRot[code] = true;
      const linked = roturaLinked(r);
      const nm = linked.length ? 'Rotura ' + softName(linked[0]) : ('Rotura ' + (r.clave_campo || 'de carga'));
      let tipo = String(r.tipo_registro || 'cámara de rotura').toLowerCase();
      if (!/rotura/.test(tipo) && /rotura/i.test(String(r.observaciones || ''))) tipo = 'arqueta de rotura · ' + tipo;
      const pz2 = pipeAt(nr.s);
      pois.push({ type: 'rotura', icon: '⤵️', name: nm, sub: tipo, s: nr.s, z: pz2 ? pz2.z : (terrainAt(nr.s) || 0), anchor: 'pipe', data: r, linked: linked });
    });
    // tanques de tormenta cercanos
    const tankSeen = {};
    const tankCands = [];
    FAC.tanques.forEach(function (t) {
      if (!t.ll) return;
      const nm = cleanFacName(t.denominacion || t.clave_campo, 'Tanque de tormenta');
      if (tankSeen[nm]) return;
      tankSeen[nm] = true;
      const bl = LL(t.ll); const nr = nearestOnRoute(bl[0], bl[1]);
      if (nr && nr.d <= 40) tankCands.push({ nm: nm, nr: nr, t: t });
    });
    tankCands.sort(function (a, b) { return a.nr.d - b.nr.d; });
    const tankAcc = [];
    tankCands.forEach(function (c) {
      if (tankAcc.length >= 5) return;
      if (tankAcc.some(function (s2) { return Math.abs(s2 - c.nr.s) < 90; })) return;
      tankAcc.push(c.nr.s);
      pois.push({ type: 'tanque', icon: '💧', name: c.nm, sub: 'Tanque de tormenta', s: c.nr.s, z: terrainAt(c.nr.s), anchor: 'surface', data: c.t });
    });
    // aliviaderos cercanos (los más próximos, sin saturar)
    const alivCands = [];
    FAC.aliviaderos.forEach(function (a) {
      if (!a.ll) return;
      const bl = LL(a.ll); const nr = nearestOnRoute(bl[0], bl[1]);
      if (nr && nr.d <= 24) alivCands.push({ nr: nr, a: a });
    });
    alivCands.sort(function (a, b) { return a.nr.d - b.nr.d; });
    const alivAcc = [];
    alivCands.forEach(function (c) {
      if (alivAcc.length >= 4) return;
      if (alivAcc.some(function (s2) { return Math.abs(s2 - c.nr.s) < 110; })) return;
      alivAcc.push(c.nr.s);
      const raw = c.a.denominacion || c.a.clave_campo;
      const nm = raw ? cleanFacName(raw, 'Aliviadero') : 'Aliviadero s/n';
      pois.push({ type: 'aliviadero', icon: '💦', name: nm, sub: 'Aliviadero', s: c.nr.s, z: terrainAt(c.nr.s), anchor: 'surface', data: c.a });
    });
    // puntos de vertido
    const vertCands = [];
    FAC.vertidos.forEach(function (v) {
      if (!v.ll) return;
      const bl = LL(v.ll); const nr = nearestOnRoute(bl[0], bl[1]);
      if (nr && nr.d <= 20) vertCands.push({ nr: nr, v: v });
    });
    vertCands.sort(function (a, b) { return a.nr.d - b.nr.d; });
    vertCands.slice(0, 2).forEach(function (c) {
      pois.push({ type: 'vertido', icon: '⚠️', name: cleanFacName(c.v.clave_campo, 'Punto de vertido'), sub: 'Punto de vertido', s: c.nr.s, z: terrainAt(c.nr.s), anchor: 'surface', data: c.v });
    });

    // ordenar y limitar etiquetas: los puntos muy juntos se mantienen, el layout decide carriles
    pois.sort(function (a, b) { return a.s - b.s; });
    prof.pois = pois;
    return prof;
  }

  // ---------- modal y render ----------
  function openProfile() {
    if (!state.route) return;
    let prof = state.routeProfile;
    if (!prof) {
      try { prof = buildProfile(state.route); state.routeProfile = prof; showRouteRoturas(prof); }
      catch (e) { console.error(e); toast('No se ha podido calcular el perfil'); return; }
    }
    profileState = { prof: prof, tipPoi: null };
    const modal = $('#profileModal');
    modal.hidden = false;
    requestAnimationFrame(function () { modal.classList.add('open'); });
    renderProfile();
    const pc = $('#profileClose'); if (pc) pc.focus();
  }
  function closeProfile() {
    const modal = $('#profileModal');
    if (!modal || modal.hidden) return;
    modal.classList.remove('open');
    modal.hidden = true;
    hideProfileTip();
  }

  function renderProfile() {
    if (!profileState) return;
    const prof = profileState.prof, route = state.route;
    const scroller = $('#profileChartScroll');
    const avail = Math.max(300, Math.floor(scroller.clientWidth) - 1);
    const mobile = window.matchMedia('(max-width: 860px)').matches;
    const W = mobile ? Math.max(avail, 800) : avail;
    const H = mobile ? 440 : 456;
    const g = buildProfileSvg(prof, W, H);
    const wrap = $('#profileChart');
    wrap.style.width = W + 'px';
    wrap.innerHTML = '<div class="pf-tip" id="pfTip" hidden></div>' + g.svg;
    profileState.geom = g.geom;

    // cabecera
    $('#profileSub').textContent = (route.placeMain || 'Tu casa') + (route.placeSub ? ' · ' + route.placeSub : '') + ' · perfil esquemático con la altura exagerada';

    // estadísticas
    let minZ = 1e9, maxZ = -1e9;
    prof.pieces.forEach(function (p) { minZ = Math.min(minZ, p.z0, p.z1); maxZ = Math.max(maxZ, p.z0, p.z1); });
    let impLen = 0, nImp = 0;
    prof.segs.forEach(function (sg) { if (sg.kind !== 2 && sg.tc === 1) impLen += sg.len; });
    nImp = prof.impGroups.length;
    let maxTer = -1e9; prof.terrain.forEach(function (t) { if (t.s <= prof.sEdar + 1) maxTer = Math.max(maxTer, t.z); });
    const edarKm = (prof.sEdar / 1000).toFixed(1).replace('.', ',') + ' km';
    const totKm = (prof.total / 1000).toFixed(1).replace('.', ',') + ' km';
    $('#profileStats').innerHTML =
      '<div class="pf-stat"><b>' + totKm + '</b><span>recorrido total · ' + edarKm + ' hasta la EDAR</span></div>' +
      '<div class="pf-stat"><b>' + (nImp > 0 ? nImp + ' · ' + (impLen / 1000).toFixed(1).replace('.', ',') + ' km' : 'ninguno') + '</b><span>tramos bombeados (impulsión)</span></div>' +
      '<div class="pf-stat"><b>' + fmtElev(minZ) + ' <small style="font-size:12px;color:var(--muted)">→</small> ' + fmtElev(maxZ) + '</b><span>cotas del tubo (mín → máx)</span></div>' +
      '<div class="pf-stat"><b>' + fmtElev(maxTer) + '</b><span>terreno máximo junto al recorrido (DEM)</span></div>';

    // lista de puntos
    const poisEl = $('#profilePois');
    poisEl.innerHTML = '';
    prof.pois.forEach(function (p, i) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'pf-poi-card'; b.setAttribute('data-poi', i);
      b.innerHTML = '<span class="pf-poi-ic">' + p.icon + '</span><span class="pf-poi-tx"><b>' + esc(p.name) + '</b><small>' + esc(p.sub || '') + ' · ' + (p.s / 1000).toFixed(2).replace('.', ',') + ' km</small></span>';
      poisEl.appendChild(b);
    });
    if (!prof.pois.length) poisEl.innerHTML = '<div style="font-size:12px;color:var(--muted)">No hay instalaciones catalogadas junto a este recorrido.</div>';

    $('#profileNote').innerHTML = '<b>Cómo se lee:</b> la línea oscura es la cota de fondo del tubo (invert) según el SIG de Aguas del Añarbe y la red municipal de Donostia; los tramos sin cota publicada se interpolan entre puntos conocidos (en discontinuo) y, si no hay ninguno, se estiman a partir del terreno. Los tramos naranjas son impulsiones: el agua sube porque se bombea desde una EBAR. En el emisario, la hinca (−4 → −33,5 m) y los difusores (43–46 m) son datos del proyecto; el resto del tramo terrestre es esquemático. La escala vertical está muy exagerada para que se aprecie el relieve.';

    initProfileEvents();
  }

  // Genera el SVG del perfil y devuelve también la geometría para los eventos
  function buildProfileSvg(prof, W, H) {
    const padL = 56, padR = 28, padT = 120, padB = 48;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const total = Math.max(1, prof.total);
    const X = function (s) { return padL + (s / total) * plotW; };
    // rango vertical
    let maxZ = 30, minZ = -50, maxTer = -1e9;
    prof.pieces.forEach(function (p) { maxZ = Math.max(maxZ, p.z0, p.z1); minZ = Math.min(minZ, p.z0, p.z1); });
    // el terreno que cuenta para la escala es el del recorrido por la red; el que queda
    // por encima del túnel del emisario (p. ej. monte Ulía) se recorta arriba y no aplasta el resto
    prof.terrain.forEach(function (t) { if (t.s <= prof.sEdar + 1) maxTer = Math.max(maxTer, t.z); });
    maxZ = Math.max(maxZ, maxTer + 8, 25);
    let step = (maxZ + 55) > 260 ? 50 : (maxZ + 55) > 130 ? 20 : 10;
    const zHi = Math.ceil(maxZ / step) * step;
    const minFloor = prof.root === 0 ? -50 : Math.min(0, minZ);
    const zLo = Math.floor(Math.min(minZ, minFloor) / step) * step;
    const Y = function (z) { return padT + (zHi - z) / (zHi - zLo) * plotH; };
    const out = [];
    function push(x) { out.push(x); }
    const f1 = function (v) { return Math.round(v * 10) / 10; };
    const totKm = total / 1000;

    push('<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Perfil longitudinal del recorrido">');
    push('<defs><clipPath id="pfClip"><rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" rx="14"/></clipPath></defs>');
    // fondo
    push('<rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" rx="14" fill="#fbf6ec"/>');

    push('<g clip-path="url(#pfClip)">');
    // mar
    if (prof.sCoast < prof.total - 1) {
      push('<rect x="' + f1(X(prof.sCoast)) + '" y="' + f1(Y(0)) + '" width="' + f1(X(prof.total) - X(prof.sCoast) + 2) + '" height="' + f1(Y(zLo) - Y(0)) + '" fill="#cfeae2" opacity=".85"/>');
      push('<rect x="' + f1(X(prof.sCoast)) + '" y="' + f1(Y(-15)) + '" width="' + f1(X(prof.total) - X(prof.sCoast) + 2) + '" height="' + f1(Y(zLo) - Y(-15)) + '" fill="#b9dfe3" opacity=".55"/>');
    }
    // bandas de impulsión
    prof.impGroups.forEach(function (gr) {
      const x0 = X(gr.s0), x1 = X(gr.s1), w = Math.max(3, x1 - x0);
      push('<rect x="' + f1(x0) + '" y="' + padT + '" width="' + f1(w) + '" height="' + plotH + '" fill="rgba(226,103,58,.11)"/>');
      push('<line x1="' + f1(x0) + '" y1="' + padT + '" x2="' + f1(x0) + '" y2="' + (padT + plotH) + '" stroke="rgba(226,103,58,.45)" stroke-width="1" stroke-dasharray="3 4"/>');
      if (w > 46) push('<text class="pf-band-t" x="' + f1(x0 + w / 2) + '" y="' + (padT + plotH - 7) + '" text-anchor="middle">IMPULSIÓN</text>');
    });
    // rejilla horizontal
    for (let z = zLo; z <= zHi; z += step) {
      if (z === 0) continue;
      push('<line x1="' + padL + '" y1="' + f1(Y(z)) + '" x2="' + (padL + plotW) + '" y2="' + f1(Y(z)) + '" stroke="rgba(36,26,19,.065)" stroke-width="1"/>');
    }
    // terreno
    const ter = prof.terrain.filter(function (t) { return t.s <= prof.sCoast + 1 || prof.sCoast >= prof.total - 1; });
    if (ter.length) {
      let d = 'M ' + f1(X(ter[0].s)) + ' ' + f1(Y(ter[0].z));
      for (let i = 1; i < ter.length; i++) d += ' L ' + f1(X(ter[i].s)) + ' ' + f1(Y(ter[i].z));
      const lastX = X(ter[ter.length - 1].s);
      push('<path d="' + d + ' L ' + f1(lastX) + ' ' + f1(Y(zLo)) + ' L ' + f1(X(ter[0].s)) + ' ' + f1(Y(zLo)) + ' Z" fill="#eadbc3" opacity=".9"/>');
      push('<path d="' + d + '" fill="none" stroke="#c9ae87" stroke-width="1.3" stroke-linejoin="round"/>');
    }
    // línea del mar (nivel 0)
    if (prof.sCoast < prof.total - 1) {
      push('<line x1="' + f1(X(prof.sCoast)) + '" y1="' + f1(Y(0)) + '" x2="' + f1(X(prof.total)) + '" y2="' + f1(Y(0)) + '" stroke="#2b93b8" stroke-width="1.7" stroke-dasharray="6 4"/>');
      push('<line x1="' + f1(X(prof.sCoast)) + '" y1="' + padT + '" x2="' + f1(X(prof.sCoast)) + '" y2="' + f1(Y(zLo)) + '" stroke="rgba(15,111,140,.35)" stroke-width="1" stroke-dasharray="2 4"/>');
      push('<text class="pf-ax" x="' + f1(X(prof.total) - 6) + '" y="' + f1(Y(0) - 6) + '" text-anchor="end" style="fill:#177e9e;font-weight:700">nivel del mar</text>');
    }
    // halo y línea del tubo
    function piecePath(p) { return 'M ' + f1(X(p.s0)) + ' ' + f1(Y(p.z0)) + ' L ' + f1(X(p.s1)) + ' ' + f1(Y(p.z1)); }
    prof.pieces.forEach(function (p) {
      push('<path d="' + piecePath(p) + '" fill="none" stroke="#fffaf0" stroke-width="7" stroke-linecap="round" opacity=".7"/>');
    });
    prof.pieces.forEach(function (p) {
      const col = PF_COL[p.cls] || '#2a1a10';
      const w = (p.cls === 'imp' || p.cls === 'out') ? 3.4 : (p.cls === 'est' ? 2.8 : 3.1);
      const dash = p.cls === 'est' ? ' stroke-dasharray="3 6"' : (p.cls === 'out-est' ? ' stroke-dasharray="7 5"' : (!p.real ? ' stroke-dasharray="5 4"' : ''));
      const op = !p.real && (p.cls === 'gra' || p.cls === 'imp') ? ' opacity=".7"' : '';
      push('<path d="' + piecePath(p) + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + dash + op + '/>');
    });
    // línea vertical EDAR
    push('<line x1="' + f1(X(prof.sEdar)) + '" y1="' + padT + '" x2="' + f1(X(prof.sEdar)) + '" y2="' + (padT + plotH) + '" stroke="rgba(106,52,19,.35)" stroke-width="1" stroke-dasharray="3 4"/>');
    push('</g>'); // fin clip

    // ejes
    for (let z = zLo; z <= zHi; z += step) {
      const yy = Y(z);
      push('<text class="pf-ax' + (z === 0 ? ' pf-ax-zero' : '') + '" x="' + (padL - 9) + '" y="' + f1(yy + 3.5) + '" text-anchor="end">' + z + ' m</text>');
    }
    push('<text class="pf-axis-title" x="' + padL + '" y="' + (padT - 6) + '"></text>');
    const stepKm = totKm > 24 ? 4 : totKm > 12 ? 2 : 1;
    for (let km = 0; km <= Math.floor(totKm + 1e-6); km += stepKm) {
      const xx = X(km * 1000);
      push('<line x1="' + f1(xx) + '" y1="' + (padT + plotH) + '" x2="' + f1(xx) + '" y2="' + (padT + plotH + 5) + '" stroke="rgba(36,26,19,.35)" stroke-width="1"/>');
      push('<text class="pf-ax" x="' + f1(xx) + '" y="' + (padT + plotH + 18) + '" text-anchor="middle">' + km + ' km</text>');
    }
    push('<text class="pf-axis-title" x="' + (padL + plotW / 2) + '" y="' + (H - 8) + '" text-anchor="middle">DISTANCIA DESDE TU CASA (km) · ALTURA EN METROS SOBRE EL NIVEL DEL MAR</text>');
    // banda EDAR (etiqueta vertical discreta)
    // (los puntos y etiquetas van en su propia capa, fuera del clip)

    // zona de hover
    push('<rect id="pfHover" x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + plotH + '" fill="transparent" style="cursor:crosshair"/>');

    // ---- POIs: etiquetas en carriles superiores (con detección de solapes) ----
    const lanes = [padT - 104, padT - 82, padT - 60, padT - 38, padT - 16]; // centros y de cada chip
    const placed = [[], [], [], [], []];
    const poiSvg = [];
    prof.pois.forEach(function (p, i) {
      const col = POI_COL[p.type] || '#241a13';
      const label = p.icon + ' ' + p.name;
      let tw = 20;
      for (const ch of label) tw += (ch.codePointAt(0) > 0x2000 ? 12.5 : 5.85);
      const chipW = Math.min(260, Math.max(46, tw));
      // altura del ancla
      let az;
      if (p.anchor === 'pipe') { const pz = prof.pipeAt(p.s); az = pz ? pz.z : (prof.terrainAt(p.s) || 0); }
      else if (p.anchor === 'sea') { az = (p.z != null ? p.z : 0); }
      else { const tz = prof.terrainAt(p.s); az = (tz != null ? tz : (p.z != null ? p.z : 0)); }
      const ax = X(p.s), ay = clamp(Y(az), padT + 3, padT + plotH - 3);
      const x0 = clamp(ax, padL + chipW / 2, padL + plotW - chipW / 2);
      // buscar carril y desplazamiento horizontal sin solapes
      let chosen = null;
      const shifts = [0, -30, 30, -60, 60, -92, 92];
      for (let l = 0; l < lanes.length && !chosen; l++) {
        for (const sh of shifts) {
          const cx = clamp(x0 + sh, padL + chipW / 2, padL + plotW - chipW / 2);
          let ok = true;
          for (const iv of placed[l]) { if (cx - chipW / 2 < iv[1] + 4 && cx + chipW / 2 > iv[0] - 4) { ok = false; break; } }
          if (ok) { chosen = { lane: l, xc: cx }; break; }
        }
      }
      let head = '<circle cx="' + f1(ax) + '" cy="' + f1(ay) + '" r="3.4" fill="' + col + '" stroke="#fffaf0" stroke-width="1.6"/>';
      if (!chosen) {
        // sin hueco para la etiqueta: solo el punto (el detalle está en la lista de debajo)
        poiSvg.push('<g class="pf-poi" data-poi="' + i + '" tabindex="0">' + head + '<circle cx="' + f1(ax) + '" cy="' + f1(ay) + '" r="9" fill="transparent"/></g>');
        return;
      }
      placed[chosen.lane].push([chosen.xc - chipW / 2, chosen.xc + chipW / 2]);
      const laneY = lanes[chosen.lane], xc = chosen.xc;
      const chipY = laneY - 10;
      poiSvg.push(
        '<line x1="' + f1(xc) + '" y1="' + f1(laneY + 10) + '" x2="' + f1(ax) + '" y2="' + f1(ay - 4) + '" stroke="rgba(36,26,19,.3)" stroke-width="1" stroke-dasharray="2 3"/>' +
        '<g class="pf-poi" data-poi="' + i + '" tabindex="0">' + head +
          '<rect x="' + f1(xc - chipW / 2) + '" y="' + f1(chipY) + '" width="' + f1(chipW) + '" height="20" rx="10" fill="#fffaf2" stroke="' + col + '" stroke-opacity=".55" stroke-width="1.2"/>' +
          '<text class="pf-poi-t" x="' + f1(xc) + '" y="' + f1(laneY + 3.6) + '" text-anchor="middle">' + esc(label) + '</text>' +
        '</g>'
      );
    });
    // cruz de hover (debajo de las etiquetas, encima del resto)
    push('<g id="pfCross" pointer-events="none" style="display:none">' +
      '<line id="pfCrossL" x1="0" y1="' + padT + '" x2="0" y2="' + (padT + plotH) + '" stroke="rgba(36,26,19,.45)" stroke-width="1" stroke-dasharray="4 3"/>' +
      '<circle id="pfCrossDot" cx="0" cy="0" r="4.8" fill="#fffaf2" stroke="#241a13" stroke-width="2.2"/></g>');
    push(poiSvg.join(''));
    push('</svg>');

    return {
      svg: out.join(''), geom: { W: W, H: H, padL: padL, padR: padR, padT: padT, padB: padB, plotW: plotW, plotH: plotH, total: total, zHi: zHi, zLo: zLo, step: step }
    };
  }

  function pfX(s) { const g = profileState.geom; return g.padL + (s / g.total) * g.plotW; }
  function pfY(z) { const g = profileState.geom; return g.padT + (g.zHi - z) / (g.zHi - g.zLo) * g.plotH; }

  function hideProfileTip() {
    const tip = $('#pfTip'); if (tip) tip.hidden = true;
    const cross = $('#pfCross'); if (cross) cross.style.display = 'none';
    $$('#profileChart .pf-poi.sel').forEach(function (el) { el.classList.remove('sel'); });
    if (profileState) profileState.tipPoi = null;
  }
  function positionTip(px, py, html) {
    const tip = $('#pfTip'); if (!tip || !profileState) return;
    tip.innerHTML = html; tip.hidden = false;
    const g = profileState.geom;
    const tw = tip.offsetWidth || 220, th = tip.offsetHeight || 70;
    let left = px + 16;
    if (left + tw > g.W - 6) left = px - tw - 16;
    left = clamp(left, 6, g.W - tw - 6);
    let top = py - th - 14;
    if (top < 4) top = py + 16;
    top = clamp(top, 4, g.H - th - 4);
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
  }

  function hoverInfoAt(s) {
    const prof = profileState.prof;
    const info = { s: s, z: null, real: false, label: '', ter: null };
    const pa = prof.pipeAt(s);
    if (pa) {
      info.z = pa.z; info.real = pa.piece.real;
      const pc = pa.piece;
      if (pc.cls === 'gra') info.label = 'Gravedad · ' + (pc.label || 'red municipal');
      else if (pc.cls === 'imp') info.label = 'Impulsión (bombeo) · ' + (pc.label || '');
      else if (pc.cls === 'est') info.label = 'Conexión estimada (sin cota)';
      else if (pc.cls === 'out') info.label = 'Emisario submarino · según proyecto';
      else info.label = 'Emisario terrestre / túnel · esquema';
    }
    if (s <= prof.sEdar + 0.5) {
      const sg = prof.segAt(Math.min(s, prof.sEdar - 0.01));
      if (sg && sg.kind === 1 && sg.muni) info.label += ' · ' + sg.muni;
      info.ter = prof.terrainAt(s);
    } else if (s <= prof.sCoast) {
      info.ter = prof.terrainAt(s);
      info.label += ' · terreno encima';
    } else {
      info.ter = null;
    }
    return info;
  }

  function profileMove(evt) {
    if (!profileState) return;
    const prof = profileState.prof, g = profileState.geom;
    const wrap = $('#profileChart');
    const rect = wrap.getBoundingClientRect();
    const cx = evt.clientX - rect.left, cy = evt.clientY - rect.top;
    const s = clamp((cx - g.padL) / g.plotW, 0, 1) * g.total;
    // si el puntero está sobre una etiqueta de POI, no mover la cruz
    if (evt.target && evt.target.closest && evt.target.closest('[data-poi]')) return;
    if (cx < g.padL || cx > g.padL + g.plotW || cy < g.padT || cy > g.padT + g.plotH) { hideProfileTip(); return; }
    const info = hoverInfoAt(s);
    if (info.z == null) return;
    const cross = $('#pfCross'); if (cross) {
      cross.style.display = '';
      const cl = $('#pfCrossL'), cd = $('#pfCrossDot');
      if (cl) { cl.setAttribute('x1', pfX(s)); cl.setAttribute('x2', pfX(s)); }
      if (cd) { cd.setAttribute('cx', pfX(s)); cd.setAttribute('cy', pfY(info.z)); }
    }
    let html = '<div class="pf-tip-h">a <b>' + (s / 1000).toFixed(2).replace('.', ',') + ' km</b> de tu casa</div>';
    html += '<div class="pf-tip-row"><span class="pf-tip-dot" style="background:' + (PF_COL[prof.pipeAt(s).piece.cls] || '#fff') + '"></span>' + esc(info.label) + '</div>';
    html += '<div class="pf-tip-row">Cota del tubo: <b>' + fmtElev(info.z) + '</b>' + (info.real ? '' : ' <em>(estimada)</em>') + '</div>';
    if (info.ter != null) html += '<div class="pf-tip-row">Terreno: <b>' + fmtElev(info.ter) + '</b></div>';
    positionTip(cx, cy, html);
  }

  function poiTipHtml(p, prof) {
    const km = (p.s / 1000).toFixed(2).replace('.', ',');
    const d = p.data || {};
    let h = '<div class="pf-tip-title">' + p.icon + ' ' + esc(p.name) + '</div>';
    h += '<div class="pf-tip-sub">' + esc(p.sub || '') + '</div>';
    h += '<div class="pf-tip-row">A <b>' + km + ' km</b> de tu casa</div>';
    if (p.z != null) h += '<div class="pf-tip-row">Altura en el perfil: <b>' + fmtElev(p.z) + '</b></div>';
    const lines = [];
    if (p.type === 'ebar') {
      const f = numOf(d.cota_fondo), r = numOf(d.cota_rotura);
      if (f != null) lines.push('Cota de fondo del bombeo: <b>' + fmtElev(f) + '</b>');
      if (r != null) lines.push('Cota de rotura (impulsión): <b>' + fmtElev(r) + '</b>');
      const c = numOf(d.caudal_maximo_bombeo); if (c != null) lines.push('Caudal máx. de bombeo: <b>' + esc(String(c).replace('.', ',')) + ' l/s</b>');
      if (d.tipo) lines.push('Tipo: ' + esc(String(d.tipo).toLowerCase()));
      if (d.municipio) lines.push('Municipio: ' + esc(String(d.municipio).replace('DONOSTI', 'Donostia').replace('DONOSTIA', 'Donostia')));
      if (EBAR_NOTES[p.name]) lines.push('ⓘ ' + esc(EBAR_NOTES[p.name]));
      if (d.observaciones) lines.push(esc(d.observaciones));
    } else if (p.type === 'rotura') {
      if (d.tipo_registro) lines.push('Tipo: ' + esc(String(d.tipo_registro).toLowerCase()));
      if (d.clave_campo) lines.push('Código: ' + esc(String(d.clave_campo)));
      if (d.municipio) lines.push('Municipio: ' + esc(String(d.municipio)));
      const cf2 = numOf(d.cota_fondo), ct2 = numOf(d.cota_tapa);
      if (cf2 != null) lines.push('Cota de fondo: <b>' + fmtElev(cf2) + '</b>');
      if (ct2 != null) lines.push('Cota de tapa: <b>' + fmtElev(ct2) + '</b>');
      if (d.dimensiones_interiores) lines.push('Dimensiones: ' + esc(d.dimensiones_interiores));
      if (p.linked && p.linked.length) lines.push('Recibe la impulsión de <b>' + esc(p.linked.join(', ')) + '</b>: aquí la presión pasa a gravedad.');
      else lines.push('Fin de una impulsión: aquí se rompe la presión y el agua sigue por gravedad.');
      if (d.observaciones) lines.push(esc(d.observaciones));
    } else if (p.type === 'tanque') {
      if (d.municipio) lines.push('Municipio: ' + esc(String(d.municipio)));
      const cf = numOf(d.cota_fondo), cl = numOf(d.cota_tubo_llegada);
      if (cl != null) lines.push('Cota del tubo de llegada: <b>' + fmtElev(cl) + '</b>');
      if (cf != null) lines.push('Cota de fondo: <b>' + fmtElev(cf) + '</b>');
      if (d.dimensiones_camara) lines.push('Cámara: ' + esc(d.dimensiones_camara));
      if (d.observaciones) lines.push(esc(d.observaciones));
    } else if (p.type === 'aliviadero') {
      if (d.municipio) lines.push('Municipio: ' + esc(String(d.municipio)));
      const ca = numOf(d.cota_alivio != null && d.cota_alivio !== '' ? d.cota_alivio : d.cota_mdt);
      if (ca != null) lines.push('Cota de alivio: <b>' + fmtElev(ca) + '</b>');
      if (d.observaciones) lines.push(esc(d.observaciones));
      else lines.push('Con lluvia fuerte, aquí se alivia parte del agua al río o al mar.');
    } else if (p.type === 'vertido') {
      if (d.municipio) lines.push('Municipio: ' + esc(String(d.municipio)));
      if (d.observaciones) lines.push(esc(d.observaciones));
    } else if (p.type === 'edar') {
      lines.push(prof.root === 0 ? 'Trata las aguas de 10 municipios (en servicio desde 2005).' : 'Pequeña depuradora de la zona de Gurutze (2011).');
    } else if (p.type === 'house') {
      lines.push('Aquí empieza la sección. La cota de salida es la del tubo más cercano a tu casa.');
    } else if (p.type === 'difusores') {
      lines.push('8 difusores a 43–46 m de profundidad, a unos 1.200 m de la costa.');
    } else if (p.type === 'bombeo') {
      lines.push('Tramo a presión: el agua se impulsa con bombas, no va por gravedad.');
    } else if (p.type === 'coast') {
      lines.push('Donde el emisario terrestre se convierte en submarino (cámara de conexión, cota −4 m).');
    }
    if (lines.length) { h += '<div class="pf-tip-sep"></div>'; for (const ln of lines) h += '<div class="pf-tip-row">' + ln + '</div>'; }
    return h;
  }

  function showPoiTip(i, fromList) {
    if (!profileState) return;
    const prof = profileState.prof, g = profileState.geom, p = prof.pois[i];
    if (!p) return;
    $$('#profileChart .pf-poi').forEach(function (el) { el.classList.toggle('sel', String(el.getAttribute('data-poi')) === String(i)); });
    profileState.tipPoi = i;
    let az;
    if (p.anchor === 'pipe') { const pz = prof.pipeAt(p.s); az = pz ? pz.z : 0; }
    else if (p.anchor === 'sea') az = p.z != null ? p.z : 0;
    else { const tz = prof.terrainAt(p.s); az = tz != null ? tz : (p.z != null ? p.z : 0); }
    const px = clamp(pfX(p.s), g.padL, g.padL + g.plotW), py = clamp(pfY(az), g.padT + 4, g.padT + g.plotH - 4);
    positionTip(px, py, poiTipHtml(p, prof));
    const cross = $('#pfCross'); if (cross) {
      cross.style.display = '';
      const cl = $('#pfCrossL'), cd = $('#pfCrossDot');
      if (cl) { cl.setAttribute('x1', pfX(p.s)); cl.setAttribute('x2', pfX(p.s)); }
      if (cd) { cd.setAttribute('cx', pfX(p.s)); cd.setAttribute('cy', py); }
    }
    if (fromList) {
      const sc = $('#profileChartScroll');
      if (sc && sc.scrollWidth > sc.clientWidth + 10) {
        const target = Math.max(0, pfX(p.s) - sc.clientWidth / 2);
        sc.scrollTo({ left: target, behavior: 'smooth' });
      }
    }
  }

  function initProfileEvents() {
    const wrap = $('#profileChart');
    const svg = wrap.querySelector('svg');
    if (!svg) return;
    svg.addEventListener('pointermove', profileMove);
    svg.addEventListener('pointerleave', function () { if (profileState && profileState.tipPoi == null) hideProfileTip(); });
    svg.addEventListener('pointerover', function (ev) {
      const el = ev.target.closest ? ev.target.closest('[data-poi]') : null;
      if (el) showPoiTip(parseInt(el.getAttribute('data-poi'), 10), false);
    });
    svg.addEventListener('pointerout', function (ev) {
      const el = ev.target.closest ? ev.target.closest('[data-poi]') : null;
      if (el && profileState) { profileState.tipPoi = null; }
    });
    svg.addEventListener('click', function (ev) {
      const el = ev.target.closest ? ev.target.closest('[data-poi]') : null;
      if (el) showPoiTip(parseInt(el.getAttribute('data-poi'), 10), false);
    });
    $('#profilePois').onclick = function (ev) {
      const card = ev.target.closest ? ev.target.closest('[data-poi]') : null;
      if (card) showPoiTip(parseInt(card.getAttribute('data-poi'), 10), true);
    };
    $('#profilePois').onmouseover = function (ev) {
      const card = ev.target.closest ? ev.target.closest('[data-poi]') : null;
      if (card) showPoiTip(parseInt(card.getAttribute('data-poi'), 10), false);
    };
  }

  function initProfileModal() {
    const modal = $('#profileModal');
    if (!modal) return;
    $('#profileClose').onclick = closeProfile;
    modal.addEventListener('click', function (ev) {
      const t = ev.target;
      if (t && t.getAttribute && t.getAttribute('data-close')) closeProfile();
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && modal && !modal.hidden) closeProfile();
    });
    let rsz = 0;
    window.addEventListener('resize', function () {
      if (!modal || modal.hidden) return;
      clearTimeout(rsz);
      rsz = setTimeout(function () { if (profileState && modal && !modal.hidden) renderProfile(); }, 180);
    });
  }

  // ============================================================
  // 8. UI: chips, capas, panel móvil, hash
  // ============================================================
  function initUI() {
    // chips de municipios
    const chips = $('#chips');
    CHIPS.forEach(function (c) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip' + (c.cls ? ' ' + c.cls : '');
      b.innerHTML = '<i></i>' + esc(c.label) + (c.id === 'Gurutze' ? ' <small style="opacity:.65;font-weight:500">· EDAR propia</small>' : '');
      b.title = 'Ver el viaje desde ' + c.label;
      b.onclick = function () {
        expandPanel();
        handleHouseClick(c.ll[1], c.ll[0], {
          place: { main: 'Tu casa en ' + c.label, sub: 'Donostialdea · ' + (c.id === 'Gurutze' ? 'EDAR de Gurutze' : 'prueba desde el centro del municipio') }
        });
      };
      chips.appendChild(b);
    });

    // capas
    $('#chkAlta').onchange = function (e) { state.layers.alta = e.target.checked; scheduleDraw(); };
    $('#chkMuni').onchange = function (e) { state.layers.muni = e.target.checked; scheduleDraw(); };
    $('#chkFac').onchange = function (e) { state.layers.fac = e.target.checked; toggleFacGroup(); };
    $('#chkRain').onchange = function (e) { state.layers.rain = e.target.checked; toggleRain(); };

    // leyenda (colapsable; en móvil empieza cerrada)
    const legend = $('#legend'), ltoggle = $('#legendToggle');
    const isMobile = window.matchMedia('(max-width: 860px)').matches;
    function setLegend(open) {
      legend.classList.toggle('collapsed', !open);
      ltoggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    setLegend(!isMobile);
    ltoggle.onclick = function (ev) { ev.stopPropagation(); setLegend(legend.classList.contains('collapsed')); };
    document.addEventListener('click', function (ev) {
      if (window.matchMedia('(max-width: 860px)').matches && !legend.contains(ev.target)) setLegend(false);
    });

    // botón para colapsar el panel en móvil
    const panel = $('#panel'), scroller = $('#panelScroll');
    const handle = document.createElement('button');
    handle.type = 'button'; handle.className = 'panel-handle'; handle.id = 'panelHandle'; handle.setAttribute('aria-expanded', 'true');
    handle.innerHTML = '<span id="panelHandleText">Ocultar panel</span><span aria-hidden="true">▾</span>';
    scroller.insertBefore(handle, scroller.firstChild);
    function afterSheetToggle() {
      // si hay un viaje activo, reencuadrar para aprovechar el espacio visible
      if (state.route && window.matchMedia('(max-width: 860px)').matches) {
        setTimeout(function () { if (state.route) fitJourney(state.route, false); }, 80);
      }
    }
    handle.onclick = function (ev) {
      ev.stopPropagation();
      const collapsed = panel.classList.toggle('collapsed');
      $('#panelHandleText').textContent = collapsed ? 'Ver el viaje' : 'Ocultar panel';
      handle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      afterSheetToggle();
    };
    panel.addEventListener('click', function () {
      if (panel.classList.contains('collapsed')) {
        panel.classList.remove('collapsed');
        $('#panelHandleText').textContent = 'Ocultar panel';
        handle.setAttribute('aria-expanded', 'true');
        afterSheetToggle();
      }
    });

    // click en el mapa
    map.on('click', function (e) {
      handleHouseClick(e.latlng.lat, e.latlng.lng, {});
    });

    // enlaces profundos: #casa=lat,lon
    handleHashOnLoad();
    window.addEventListener('hashchange', function () {
      const m = parseHash();
      if (!m) return;
      if (state.route && Math.abs(state.route.lat - m.lat) < 1e-5 && Math.abs(state.route.lon - m.lon) < 1e-5) return;
      handleHouseClick(m.lat, m.lon, {});
    });
  }

  function parseHash() {
    const m = (location.hash || '').match(/casa=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (!m) return null;
    const lat = parseFloat(m[1]), lon = parseFloat(m[2]);
    if (!isFinite(lat) || !isFinite(lon) || lat < 43.0 || lat > 43.5 || lon < -2.3 || lon > -1.5) return null;
    return { lat: lat, lon: lon };
  }

  function expandPanel() {
    const panel = $('#panel');
    if (panel && panel.classList.contains('collapsed')) {
      panel.classList.remove('collapsed');
      const t = $('#panelHandleText'); if (t) t.textContent = 'Ocultar panel';
      const h = $('#panelHandle'); if (h) h.setAttribute('aria-expanded', 'true');
    }
  }

  function toggleFacGroup() {
    if (!map) return;
    if (state.layers.fac) { if (!map.hasLayer(facilityGroups.fac)) facilityGroups.fac.addTo(map); }
    else { map.removeLayer(facilityGroups.fac); }
    updateFacilityVisibility();
  }
  function toggleRain() {
    const on = state.layers.rain;
    document.body.classList.toggle('rain-mode', on);
    if (on) { if (!map.hasLayer(facilityGroups.rain)) facilityGroups.rain.addTo(map); toast('🌧️ Modo lluvia: con lluvia fuerte, parte del agua se alivia al río o al mar antes de llegar a la EDAR'); }
    else { map.removeLayer(facilityGroups.rain); }
    // nota en el panel
    let note = $('#rainNote');
    if (on) {
      if (!note) {
        note = document.createElement('div'); note.id = 'rainNote'; note.className = 'rain-note';
        note.innerHTML = '<span style="font-size:16px;line-height:1.1">🌧️</span><div><b>Día de lluvia.</b> Cuando llueve fuerte, la red no puede con todo el agua mezclada: los <b>aliviaderos</b> (💦) sueltan parte al río o al mar antes de que llegue a la EDAR. Por eso es importante no conectar pluviales a la red fecal.</div>';
        scrollerPrepend(note);
      }
      note.hidden = false;
    } else if (note) note.hidden = true;
  }
  function scrollerPrepend(el) { const sc = $('#panelScroll'); sc.insertBefore(el, sc.firstChild.nextSibling); /* después del handle */ }

  function handleHashOnLoad() {
    const m = parseHash();
    if (!m) return;
    setTimeout(function () {
      handleHouseClick(m.lat, m.lon, { immediate: true });
    }, 60);
  }

  // ============================================================
  // 9. ARRANQUE
  // ============================================================
  function hideLoader() {
    const l = $('#loader'); if (!l) return;
    l.classList.add('hidden');
    setTimeout(function () { l.style.display = 'none'; }, 600);
  }
  function showFatal(msg) {
    const l = $('#loader');
    if (l) { l.innerHTML = '<div class="loader-card"><div class="loader-poop">🤷</div><div class="loader-title">Algo ha fallado</div><div class="loader-sub">' + esc(msg) + '</div></div>'; l.classList.remove('hidden'); l.style.display = 'grid'; }
  }

  function start() {
    try {
      buildIndexes();
      initMap();
      initUI();
      initProfileModal();
      scheduleDraw();
      hideLoader();
    } catch (e) {
      console.error(e);
      showFatal('No se ha podido iniciar el mapa: ' + (e && e.message ? e.message : e));
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
