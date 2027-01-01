import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import { REGION_UTM, footprintDisplacement, footprintMask } from './detalle_castros.js';

const REGIONAL_LIMITS = { minDistance: 7, maxDistance: 230, minPolarAngle: 0.12, maxPolarAngle: Math.PI / 2.08, near: 0.1, far: 600 };
const DETAIL_NEAR = 0.02;   // km (20 m): primer plano del modelo de detalle integrado

const CATEGORY_COLORS = {
  tumulo: '#b97a2c',
  dolmen: '#c2971e',
  cromlech: '#5f8f4d',
  monolito: '#c0583a',
  cista: '#8664b3',
  castillo: '#5f7c9c',
  otro: '#8f8f7a',
  castro: '#b0472a'
};

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function createMarkerTexture(color, diamond = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  ctx.translate(32, 32);
  ctx.shadowColor = 'rgba(10, 18, 14, .45)';
  ctx.shadowBlur = 5;
  if (diamond) {
    const drawDiamond = (radius, fill) => {
      ctx.beginPath();
      ctx.moveTo(0, -radius);
      ctx.lineTo(radius, 0);
      ctx.lineTo(0, radius);
      ctx.lineTo(-radius, 0);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    drawDiamond(25, '#080a09');
    ctx.shadowBlur = 0;
    drawDiamond(19, color);
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 25, 0, Math.PI * 2);
    ctx.fillStyle = '#080a09';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createTerrain3D({ container, labelsContainer, data, onPick = () => {}, onHover = () => {} }) {
  const { cols, rows, widthKm, depthKm } = data;
  const heightScale = data.heightScale ?? 0.1;      // metros por unidad Uint16 de altura
  const categories = [...new Set(data.sites.map((site) => site.category))];

  const canvas = document.createElement('canvas');
  canvas.className = 'terrain3d-canvas';
  container.insertBefore(canvas, labelsContainer);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  let shadowsEnabled = false;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
  camera.position.set(0, 60, 72);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 7;
  controls.maxDistance = 230;
  controls.minPolarAngle = 0.12;
  controls.maxPolarAngle = Math.PI / 2.08;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.75;
  controls.panSpeed = 0.8;
  controls.autoRotate = false;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  scene.add(new THREE.HemisphereLight(0xfff7e8, 0x36443b, 2.1));
  const sun = new THREE.DirectionalLight(0xfff1d9, 2.8);
  sun.position.set(-35, 58, 38);
  sun.castShadow = false;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 230;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.004;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun.target);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xb8d7f2, 0.9);
  fill.position.set(42, 30, -45);
  scene.add(fill);

  const reliefGroup = new THREE.Group();
  scene.add(reliefGroup);
  let exaggeration = 2.4;
  reliefGroup.scale.y = exaggeration;

  // ---------- Malla del terreno (nodos con máscara: Gipuzkoa + orla de 3,2 km; alturas Uint16 empaquetadas) ----------
  // `data.heights`: Uint16Array con las alturas (× heightScale = m) solo de los nodos con máscara, en orden
  // fila-major; `data.mask`: Uint8Array con 1 bit por nodo (LSB primero) indicando si pertenece a la malla.
  const nodeCount = cols * rows;
  const nodeMask = data.mask;
  const heightUnits = data.heights;
  const texCols = data.texCols ?? cols;
  const texRows = data.texRows ?? rows;
  const inMask = (index) => (nodeMask[index >> 3] >> (index & 7)) & 1;
  const gridHeights = new Float32Array(nodeCount);        // cotas (m) de todos los nodos, para muestreos
  const gridToVertex = new Int32Array(nodeCount).fill(-1);
  let vertexCount = 0;
  for (let i = 0; i < nodeCount; i += 1) if (inMask(i)) vertexCount += 1;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const baseRegionY = new Float32Array(vertexCount);
  let unit = 0;
  let vtx = 0;
  for (let iy = 0; iy < rows; iy += 1) {
    const z = -depthKm / 2 + (iy / (rows - 1)) * depthKm;
    // centro de téxel de la textura que cae sobre este nodo (la textura está registrada por nodos)
    const vTexel = ((iy * (texRows - 1)) / (rows - 1) + 0.5) / texRows;
    for (let ix = 0; ix < cols; ix += 1) {
      const gridIndex = iy * cols + ix;
      if (!inMask(gridIndex)) continue;
      const heightM = heightUnits[unit] * heightScale;
      unit += 1;
      gridHeights[gridIndex] = heightM;
      gridToVertex[gridIndex] = vtx;
      const x = -widthKm / 2 + (ix / (cols - 1)) * widthKm;
      positions[vtx * 3] = x;
      positions[vtx * 3 + 1] = heightM / 1000;
      positions[vtx * 3 + 2] = z;
      baseRegionY[vtx] = heightM / 1000;
      uvs[vtx * 2] = ((ix * (texCols - 1)) / (cols - 1) + 0.5) / texCols;
      uvs[vtx * 2 + 1] = 1 - vTexel;
      vtx += 1;
    }
  }
  const indices = new Uint32Array((cols - 1) * (rows - 1) * 6);
  let cursor = 0;
  for (let iy = 0; iy < rows - 1; iy += 1) {
    for (let ix = 0; ix < cols - 1; ix += 1) {
      const a = gridToVertex[iy * cols + ix];
      if (a < 0) continue;
      const b = gridToVertex[iy * cols + ix + 1];
      const c = gridToVertex[(iy + 1) * cols + ix];
      const d = gridToVertex[(iy + 1) * cols + ix + 1];
      if (b < 0 || c < 0 || d < 0) continue;
      indices[cursor] = a;
      indices[cursor + 1] = c;
      indices[cursor + 2] = b;
      indices[cursor + 3] = b;
      indices[cursor + 4] = c;
      indices[cursor + 5] = d;
      cursor += 6;
    }
  }
  const terrainGeometry = new THREE.BufferGeometry();
  terrainGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  terrainGeometry.setIndex(new THREE.BufferAttribute(indices.subarray(0, cursor), 1));
  terrainGeometry.computeVertexNormals();

  function configureTerrainTexture(tex) {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }
  const terrainTexture = configureTerrainTexture(new THREE.TextureLoader().load(data.imageUrl));
  let activeTexture = terrainTexture;
  const palettes = Array.isArray(data.palettes) ? data.palettes : [];
  const paletteTextures = new Map();
  let currentPalette = data.palette || (palettes[0] && palettes[0].key) || null;
  if (currentPalette) paletteTextures.set(currentPalette, terrainTexture);
  let paletteToken = 0;

  let normalTexture = null;
  if (data.normalUrl) {
    normalTexture = new THREE.TextureLoader().load(data.normalUrl);
    normalTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    normalTexture.wrapS = THREE.ClampToEdgeWrapping;
    normalTexture.wrapT = THREE.ClampToEdgeWrapping;
  }

  // Muestreo del color (albedo) de la textura regional para que el detalle incrustado herede su paleta.
  // Se usa una copia reducida (~300 m por píxel) para heredar la paleta suave sin el sombreado fino.
  let regionPixels = null;
  let regionTexW = 0;
  let regionTexH = 0;
  let refreshWallColors = () => {};       // se define al construir las paredes del corte
  const srgbToLinear = new Float32Array(256);
  for (let i = 0; i < 256; i += 1) {
    const s = i / 255;
    srgbToLinear[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }
  function ensureRegionSampler() {
    if (regionPixels) return true;
    const img = activeTexture.image;
    if (!img || !img.width) {
      if (img && img.addEventListener) img.addEventListener('load', ensureRegionSampler, { once: true });
      return false;
    }
    regionTexW = Math.min(384, img.width);
    regionTexH = Math.max(1, Math.round(regionTexW * img.height / img.width));
    const samplerCanvas = document.createElement('canvas');
    samplerCanvas.width = regionTexW;
    samplerCanvas.height = regionTexH;
    const ctx = samplerCanvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, regionTexW, regionTexH);
    regionPixels = ctx.getImageData(0, 0, regionTexW, regionTexH).data;
    refreshWallColors();
    return true;
  }
  /** Color lineal (0..1) del relieve regional en coordenadas UTM; escribe en `out[0..2]`. */
  function regionalColorAtUtm(utmX, utmY, out) {
    if (!ensureRegionSampler()) return false;
    const x = (utmX - REGION_UTM.x0) / 1000;
    const z = (REGION_UTM.z0 - utmY) / 1000;
    const tx = clamp((x + widthKm / 2) / widthKm, 0, 1) * (regionTexW - 1);
    const ty = clamp((z + depthKm / 2) / depthKm, 0, 1) * (regionTexH - 1);
    const x0 = Math.floor(tx);
    const y0 = Math.floor(ty);
    const x1 = Math.min(regionTexW - 1, x0 + 1);
    const y1 = Math.min(regionTexH - 1, y0 + 1);
    const fx = tx - x0;
    const fy = ty - y0;
    const i00 = (y0 * regionTexW + x0) * 4;
    const i10 = (y0 * regionTexW + x1) * 4;
    const i01 = (y1 * regionTexW + x0) * 4;
    const i11 = (y1 * regionTexW + x1) * 4;
    for (let k = 0; k < 3; k += 1) {
      const top = srgbToLinear[regionPixels[i00 + k]] * (1 - fx) + srgbToLinear[regionPixels[i10 + k]] * fx;
      const bottom = srgbToLinear[regionPixels[i01 + k]] * (1 - fx) + srgbToLinear[regionPixels[i11 + k]] * fx;
      out[k] = top * (1 - fy) + bottom * fy;
    }
    return true;
  }

  const normalScale = data.normalScale ?? 0.9;
  const terrainMaterial = new THREE.MeshStandardMaterial({
    map: terrainTexture,
    roughness: 0.96,
    metalness: 0.0,
    ...(normalTexture ? { normalMap: normalTexture, normalScale: new THREE.Vector2(normalScale, normalScale) } : {})
  });
  const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMaterial);
  reliefGroup.add(terrainMesh);

  // ---------- Paredes verticales del corte (borde exterior del ámbito modelado) ----------
  // Donde termina la máscara (Navarra, Álava, Bizkaia) el relieve cae en vertical hasta la base (0 m),
  // sin deformar las cotas reales. Cada pared cuelga de una arista exterior de los quads de la malla
  // (misma silueta que el terreno) y se colorea con el tono del terreno en ese borde, oscureciendo
  // hacia la base para dar sensación de bloque cortado.
  const WALL_TOP = new THREE.Color('#a68d72');
  const WALL_BOTTOM = new THREE.Color('#665544');
  const wallPositions = [];
  const wallColors = [];
  const wallIndices = [];
  const wallTops = [];                      // vértices superiores de cada pared, para teñirlos con el mapa
  let wallVertexCount = 0;
  const quadIncluded = (iy, ix) => (
    iy >= 0 && iy < rows - 1 && ix >= 0 && ix < cols - 1
    && inMask(iy * cols + ix) && inMask(iy * cols + ix + 1)
    && inMask((iy + 1) * cols + ix) && inMask((iy + 1) * cols + ix + 1)
  );
  function gridCorner(ix, iy) {
    return {
      x: -widthKm / 2 + (ix / (cols - 1)) * widthKm,
      z: -depthKm / 2 + (iy / (rows - 1)) * depthKm,
      h: gridHeights[iy * cols + ix] / 1000,
      utmX: REGION_UTM.x0 + (ix / (cols - 1)) * widthKm * 1000,
      utmY: REGION_UTM.z0 - (iy / (rows - 1)) * depthKm * 1000
    };
  }
  function addWall(a, b) {
    // `a` → `b` en el sentido que deja la normal hacia el exterior; la pared baja de cada cota a 0.
    if (a.h <= 0.0005 && b.h <= 0.0005) return;
    const base = wallVertexCount;
    for (const p of [a, b]) {
      wallPositions.push(p.x, p.h, p.z, p.x, 0, p.z);
      wallColors.push(
        WALL_TOP.r, WALL_TOP.g, WALL_TOP.b,
        WALL_BOTTOM.r, WALL_BOTTOM.g, WALL_BOTTOM.b
      );
    }
    wallTops.push({ index: base * 3, utmX: a.utmX, utmY: a.utmY }, { index: (base + 2) * 3, utmX: b.utmX, utmY: b.utmY });
    wallIndices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    wallVertexCount += 4;
  }
  for (let iy = 0; iy < rows - 1; iy += 1) {
    for (let ix = 0; ix < cols - 1; ix += 1) {
      if (!quadIncluded(iy, ix)) continue;
      const a = gridCorner(ix, iy);
      const b = gridCorner(ix + 1, iy);
      const c = gridCorner(ix, iy + 1);
      const d = gridCorner(ix + 1, iy + 1);
      if (!quadIncluded(iy - 1, ix)) addWall(b, a);   // borde norte (normal -z)
      if (!quadIncluded(iy + 1, ix)) addWall(c, d);   // borde sur (normal +z)
      if (!quadIncluded(iy, ix - 1)) addWall(a, c);   // borde oeste (normal -x)
      if (!quadIncluded(iy, ix + 1)) addWall(d, b);   // borde este (normal +x)
    }
  }
  let wallGeometry = null;
  let wallMesh = null;
  if (wallVertexCount) {
    wallGeometry = new THREE.BufferGeometry();
    wallGeometry.setAttribute('position', new THREE.Float32BufferAttribute(wallPositions, 3));
    wallGeometry.setAttribute('color', new THREE.Float32BufferAttribute(wallColors, 3));
    wallGeometry.setIndex(wallIndices);
    wallGeometry.computeVertexNormals();
    wallMesh = new THREE.Mesh(
      wallGeometry,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0.0 })
    );
    reliefGroup.add(wallMesh);
    refreshWallColors = () => {
      if (!ensureRegionSampler()) return;
      const sample = [0, 0, 0];
      for (const top of wallTops) {
        if (!regionalColorAtUtm(top.utmX, top.utmY, sample)) return;
        // mitad color del terreno en el borde + mitad piedra del corte; la base se oscurece
        const r = (sample[0] + WALL_TOP.r) * 0.5;
        const g = (sample[1] + WALL_TOP.g) * 0.5;
        const bl = (sample[2] + WALL_TOP.b) * 0.5;
        const i = top.index;
        wallColors[i] = r * 0.82;
        wallColors[i + 1] = g * 0.82;
        wallColors[i + 2] = bl * 0.82;
        wallColors[i + 3] = r * 0.42;
        wallColors[i + 4] = g * 0.42;
        wallColors[i + 5] = bl * 0.42;
      }
      wallGeometry.attributes.color.needsUpdate = true;
    };
    refreshWallColors();
  }

  // Mar: lámina de agua a 1 m sobre el nivel del mar, solo donde el MDT es mar (NoData), con una
  // rejilla gruesa (500 m) que se prolonga ~20 km más allá del ámbito. El entorno de Gipuzkoa
  // (Navarra, Álava, Bizkaia) es terreno real de la orla: no hay agua alrededor del relieve.
  let seaMesh = null;
  if (data.sea && data.seaMask) {
    const sea = data.sea;
    const { cols: seaCols, rows: seaRows, cellM, boundsUtm } = sea;
    const [sx0, sy1] = [boundsUtm[0], boundsUtm[3]];
    const cellKm = cellM / 1000;
    const isSea = (index) => (data.seaMask[index >> 3] >> (index & 7)) & 1;
    const seaPositions = [];
    const seaIndices = [];
    let seaVertex = 0;
    for (let row = 0; row < seaRows; row += 1) {
      const z0 = (REGION_UTM.z0 - (sy1 - row * cellM)) / 1000;
      const z1 = z0 + cellKm;
      for (let col = 0; col < seaCols; col += 1) {
        if (!isSea(row * seaCols + col)) continue;
        const x0 = (sx0 + col * cellM - REGION_UTM.x0) / 1000;
        const x1 = x0 + cellKm;
        const a = seaVertex;
        // a = NO, b = NE, c = SO, d = SE → triángulos (a, c, b) y (b, c, d) mirando hacia arriba
        seaPositions.push(x0, 0, z0, x1, 0, z0, x0, 0, z1, x1, 0, z1);
        seaIndices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        seaVertex += 4;
      }
    }
    if (seaVertex) {
      const seaGeometry = new THREE.BufferGeometry();
      seaGeometry.setAttribute('position', new THREE.Float32BufferAttribute(seaPositions, 3));
      seaGeometry.setIndex(seaIndices);
      seaGeometry.computeVertexNormals();
      seaMesh = new THREE.Mesh(
        seaGeometry,
        new THREE.MeshStandardMaterial({ color: 0x2b6076, roughness: 0.38, metalness: 0.06 })
      );
      seaMesh.position.y = 0.001;      // nivel del mar a 1 m (antes 0.018 km = 18 m, tapaba la franja costera)
      seaMesh.frustumCulled = false;
      scene.add(seaMesh);
    }
  }

  function sampleElevationKm(x, z) {
    const gx = clamp((x + widthKm / 2) / widthKm * (cols - 1), 0, cols - 1);
    const gy = clamp((z + depthKm / 2) / depthKm * (rows - 1), 0, rows - 1);
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(x0 + 1, cols - 1);
    const y1 = Math.min(y0 + 1, rows - 1);
    const tx = gx - x0;
    const ty = gy - y0;
    const h00 = gridHeights[y0 * cols + x0];
    const h10 = gridHeights[y0 * cols + x1];
    const h01 = gridHeights[y1 * cols + x0];
    const h11 = gridHeights[y1 * cols + x1];
    return ((h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty) / 1000;
  }

  /** Altura del MDE regional original (m) en coordenadas UTM, sin hundimientos. */
  function baseElevationMetersAtUtm(utmX, utmY) {
    const x = (utmX - REGION_UTM.x0) / 1000;
    const z = (REGION_UTM.z0 - utmY) / 1000;
    return sampleElevationKm(x, z) * 1000;
  }

  // ---------- huella del detalle: hunde el relieve regional bajo el halo ----------
  // `footprintFactor` (0..1) permite hundir el relieve progresivamente durante el vuelo de entrada
  // (mientras el detalle aún es transparente) y devolverlo a su cota durante el de salida.
  // Varias huellas a la vez (uno o ambos castros activos).
  let activeFootprints = [];
  let footprintFactor = 0;
  let footprintDispList = [];          // hundimiento (m) por vértice de cada huella activa
  let footprintDispKey = [];
  function computeFootprintDisp(fps) {
    const same = fps.length === footprintDispKey.length && fps.every((fp, i) => footprintDispKey[i] === fp);
    if (same) return;
    footprintDispList = fps.map((fp) => {
      const arr = new Float32Array(vertexCount);
      for (let i = 0; i < vertexCount; i += 1) {
        const utmX = REGION_UTM.x0 + positions[i * 3] * 1000;
        const utmY = REGION_UTM.z0 - positions[i * 3 + 2] * 1000;
        arr[i] = footprintDisplacement(fp, utmX, utmY);
      }
      return arr;
    });
    footprintDispKey = fps.slice();
  }
  function applyFootprint(input, factor = 1) {
    const list = (Array.isArray(input) ? input : (input ? [input] : [])).filter(Boolean);
    activeFootprints = list;
    footprintFactor = clamp(factor, 0, 1);
    const f = footprintFactor;
    if (list.length) computeFootprintDisp(list);
    for (let i = 0; i < vertexCount; i += 1) {
      let disp = 0;
      if (f && list.length) for (const arr of footprintDispList) disp += arr[i];
      positions[i * 3 + 1] = baseRegionY[i] - (disp * f) / 1000;
    }
    terrainGeometry.attributes.position.needsUpdate = true;
    terrainGeometry.computeBoundingSphere();
    if (f === 0 || f === 1) terrainGeometry.computeVertexNormals();
    // La cinta de caminos acompaña al relieve regional: se hunde con él bajo las huellas de los halos
    // y se desvanece (alfa por vértice) en la misma rampa; dentro de cada halo la dibuja el detalle.
    for (const mesh of routeMeshes) {
      const attr = mesh.geometry.attributes.position;
      const colAttr = mesh.geometry.attributes.color;
      const baseY = mesh.geometry.userData.baseY;
      if (!baseY) continue;
      for (let i = 0; i < attr.count; i += 1) {
        const utmX = REGION_UTM.x0 + attr.getX(i) * 1000;
        const utmY = REGION_UTM.z0 - attr.getZ(i) * 1000;
        let sinkM = 0;
        let maskSum = 0;
        if (f && list.length) {
          for (const fp of list) {
            const m = footprintMask(fp, utmX, utmY);
            if (m > 0) { sinkM += fp.sink * m; maskSum += m; }
          }
        }
        attr.setY(i, baseY[i] - (f ? sinkM * f : 0) / 1000);
        if (colAttr) colAttr.setW(i, f ? 1 - clamp(f * maskSum, 0, 1) : 1);
      }
      attr.needsUpdate = true;
      if (colAttr) colAttr.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    }
  }
  function setFootprintFactor(value) {
    const f = clamp(value, 0, 1);
    if (!activeFootprints.length) { footprintFactor = f; return; }
    if (Math.abs(f - footprintFactor) < 1e-4) return;
    applyFootprint(activeFootprints, f);
  }
  function restoreRegion() {
    if (!activeFootprints.length) return;
    applyFootprint([], 0);
    activeFootprints = [];
    footprintDispKey = [];
  }

  // ---------- Cinta continua de los caminos ----------
  // El shader estrecha la cinta (ancho y elevación sobre el terreno) según la distancia de cámara.
  // En el resto del mapa la cinta se mantiene grande al hacer zoom; solo se reduce en las
  // inmediaciones de los modelos 3D activos (atributo aNear, calculado al incrustar cada castro),
  // donde la cinta regional se hunde bajo el halo y manda la cinta de detalle a escala real.
  const ribbonUniforms = { scale: { value: 1 }, near: { value: 1 } };
  function applyRegionalRibbonShader(material, uniforms) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uRibbonScale = uniforms.scale;
      shader.uniforms.uRibbonNear = uniforms.near;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aCenter;\nattribute float aNear;\nuniform float uRibbonScale;\nuniform float uRibbonNear;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  float rScale = mix(uRibbonScale, min(uRibbonScale, uRibbonNear), aNear);\n  transformed.x = aCenter.x + (transformed.x - aCenter.x) * rScale;\n  transformed.y = aCenter.y + (transformed.y - aCenter.y) * rScale * rScale;\n  transformed.z = aCenter.z + (transformed.z - aCenter.z) * rScale;');
    };
    material.customProgramCacheKey = () => 'regional-ribbon-scale-near';
  }
  function buildRibbonGeometry(lines, width, offset) {
    const ribbonPositions = [];
    const ribbonCenters = [];
    const ribbonIndices = [];
    let baseVertex = 0;
    for (const line of lines) {
      if (!line || line.length < 2) continue;
      const points = line.map(([x, z]) => new THREE.Vector2(x, z));
      for (let i = 0; i < points.length; i += 1) {
        const point = points[i];
        const previous = i > 0 ? points[i - 1] : null;
        const next = i < points.length - 1 ? points[i + 1] : null;
        let tangent = null;
        if (previous && next) {
          const dirA = point.clone().sub(previous).normalize();
          const dirB = next.clone().sub(point).normalize();
          tangent = dirA.add(dirB);
          if (tangent.lengthSq() < 1e-6) tangent = dirB.clone();
          else tangent.normalize();
        } else if (next) {
          tangent = next.clone().sub(point).normalize();
        } else if (previous) {
          tangent = point.clone().sub(previous).normalize();
        }
        const normal = new THREE.Vector2(-tangent.y, tangent.x).multiplyScalar(width / 2);
        const leftX = point.x + normal.x;
        const leftZ = point.y + normal.y;
        const rightX = point.x - normal.x;
        const rightZ = point.y - normal.y;
        const centerY = sampleElevationKm(point.x, point.y);
        ribbonPositions.push(leftX, sampleElevationKm(leftX, leftZ) + offset, leftZ);
        ribbonPositions.push(rightX, sampleElevationKm(rightX, rightZ) + offset, rightZ);
        ribbonCenters.push(point.x, centerY, point.y, point.x, centerY, point.y);
      }
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = baseVertex + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        ribbonIndices.push(a, b, c, b, d, c);
      }
      baseVertex += points.length * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(ribbonPositions, 3));
    geometry.setAttribute('aCenter', new THREE.Float32BufferAttribute(ribbonCenters, 3));
    // aNear: 1 junto a un modelo 3D activo (la cinta se estrecha), 0 en el resto del mapa
    geometry.setAttribute('aNear', new THREE.BufferAttribute(new Float32Array(ribbonPositions.length / 3), 1));
    geometry.setIndex(ribbonIndices);
    geometry.computeVertexNormals();
    // cota base de cada vértice: permite hundir la cinta con el relieve bajo la huella del detalle
    const baseY = new Float32Array(ribbonPositions.length / 3);
    for (let i = 0; i < baseY.length; i += 1) baseY[i] = ribbonPositions[i * 3 + 1];
    geometry.userData.baseY = baseY;
    // color RGBA por vértice (blanco opaco): el alfa se usa para desvanecer la cinta junto al halo
    const ribbonColors = new Float32Array((ribbonPositions.length / 3) * 4);
    ribbonColors.fill(1);
    geometry.setAttribute('color', new THREE.BufferAttribute(ribbonColors, 4));
    return geometry;
  }

  const routesGroup = new THREE.Group();
  // Ruta toda negra (sin casco claro), en una sola cinta continua.
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x111214, transparent: true, side: THREE.DoubleSide, depthWrite: false, vertexColors: true });
  applyRegionalRibbonShader(coreMat, ribbonUniforms);
  const coreMesh = new THREE.Mesh(buildRibbonGeometry(data.routes, 0.15, 0.045), coreMat);
  coreMesh.renderOrder = 3;
  routesGroup.add(coreMesh);
  reliefGroup.add(routesGroup);
  const routeMeshes = [coreMesh];

  // Marca en cada vértice de la cinta regional su proximidad a los modelos 3D incrustados: la cinta
  // solo se estrecha en las inmediaciones de los castros activos (≈2,5 radios de su halo).
  function refreshRibbonNear() {
    const models = [];
    for (const entry of detailEntries.values()) {
      const model = entry.model;
      if (!model || !model.meta) continue;
      const [cx, cy] = model.meta.center_utm;
      let half = 1.0;
      const hm = model.haloMeta;
      if (hm && hm.xmin != null && hm.xmax != null && hm.ymin != null && hm.ymax != null) {
        half = Math.min(hm.xmax - hm.xmin, hm.ymax - hm.ymin) / 2000;
      }
      models.push({
        wx: (cx - REGION_UTM.x0) / 1000,
        wz: (REGION_UTM.z0 - cy) / 1000,
        rNear: half * 0.9,
        rFar: half * 2.4
      });
    }
    for (const mesh of routeMeshes) {
      const nearAttr = mesh.geometry.attributes.aNear;
      const posAttr = mesh.geometry.attributes.position;
      if (!nearAttr) continue;
      for (let i = 0; i < nearAttr.count; i += 1) {
        const x = posAttr.getX(i);
        const z = posAttr.getZ(i);
        let v = 0;
        for (const m of models) {
          const d = Math.hypot(x - m.wx, z - m.wz);
          const n = 1 - smooth01((d - m.rNear) / (m.rFar - m.rNear));
          if (n > v) v = n;
        }
        nearAttr.setX(i, v);
      }
      nearAttr.needsUpdate = true;
    }
  }

  // ---------- Yacimientos Aranzadi ----------
  const siteGroups = new Map();
  const siteByUid = new Map(data.sites.map((site) => [site.uid, site]));
  const pickables = [];
  const siteTextureCache = new Map();

  for (const category of categories) {
    const items = data.sites.filter((site) => site.category === category);
    if (!items.length) continue;
    const sitePositions = new Float32Array(items.length * 3);
    items.forEach((site, index) => {
      sitePositions[index * 3] = site.x;
      sitePositions[index * 3 + 1] = Math.max(0, sampleElevationKm(site.x, site.z)) + 0.035;
      sitePositions[index * 3 + 2] = site.z;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(sitePositions, 3));
    const color = CATEGORY_COLORS[category] || CATEGORY_COLORS.otro;
    if (!siteTextureCache.has(category)) siteTextureCache.set(category, createMarkerTexture(color));
    const material = new THREE.PointsMaterial({
      size: 6.4,
      map: siteTextureCache.get(category),
      transparent: true,
      alphaTest: 0.12,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false
    });
    const points = new THREE.Points(geometry, material);
    points.renderOrder = 5;
    points.userData.uidList = items.map((site) => site.uid);
    reliefGroup.add(points);
    siteGroups.set(category, points);
    pickables.push({ object: points, uidList: points.userData.uidList });
  }

  // ---------- Castros de Gipuzkoa ----------
  const castroByUid = new Map(data.castros.map((castro) => [castro.uid, castro]));
  const castrosGroup = new THREE.Group();
  const stemPositions = [];
  const castroPositions = new Float32Array(data.castros.length * 3);
  data.castros.forEach((castro, index) => {
    const base = Math.max(0, sampleElevationKm(castro.x, castro.z));
    castroPositions[index * 3] = castro.x;
    castroPositions[index * 3 + 1] = base + 0.5;
    castroPositions[index * 3 + 2] = castro.z;
    stemPositions.push(castro.x, base + 0.012, castro.z, castro.x, base + 0.5, castro.z);
  });
  const stemsGeometry = new THREE.BufferGeometry();
  stemsGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stemPositions, 3));
  const stems = new THREE.LineSegments(
    stemsGeometry,
    new THREE.LineBasicMaterial({ color: 0x8f3a22, transparent: true, opacity: 0.9 })
  );
  stems.renderOrder = 4;
  const castroGeometry = new THREE.BufferGeometry();
  castroGeometry.setAttribute('position', new THREE.BufferAttribute(castroPositions, 3));
  const castroPoints = new THREE.Points(
    castroGeometry,
    new THREE.PointsMaterial({
      size: 13.5,
      map: createMarkerTexture(CATEGORY_COLORS.castro, true),
      transparent: true,
      alphaTest: 0.1,
      depthTest: false,
      depthWrite: false,
      sizeAttenuation: false
    })
  );
  castroPoints.renderOrder = 7;
  const castroUids = data.castros.map((castro) => castro.uid);
  castrosGroup.add(stems, castroPoints);
  reliefGroup.add(castrosGroup);
  pickables.push({ object: castroPoints, uidList: castroUids });

  // Etiquetas HTML de los castros.
  const labels = data.castros.map((castro) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'castro-label';
    button.textContent = castro.name;
    button.title = `Ver ficha de ${castro.name}`;
    button.dataset.uid = castro.uid;
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      onPick(castro.uid);
    });
    labelsContainer.appendChild(button);
    return {
      el: button,
      castro,
      worldBaseY: Math.max(0, sampleElevationKm(castro.x, castro.z)) + 0.56
    };
  });

  // ---------- Interacción / selección ----------
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let visible = true;
  let pointerDown = null;
  const projected = new THREE.Vector3();

  function isShown(object) {
    let current = object;
    while (current) {
      if (!current.visible) return false;
      current = current.parent;
    }
    return true;
  }

  function updatePointer(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function findPick(event) {
    if (!visible) return null;
    updatePointer(event);
    raycaster.setFromCamera(pointer, camera);
    const distance = camera.position.distanceTo(controls.target);
    raycaster.params.Points.threshold = distance * 0.0031;
    const targets = pickables.filter((item) => isShown(item.object));
    const hits = raycaster.intersectObjects(targets.map((item) => item.object), false);
    if (!hits.length) return null;
    const hit = hits[0];
    const target = targets.find((item) => item.object === hit.object);
    const uid = target && target.uidList ? target.uidList[hit.index] : null;
    return uid ? { uid, object: hit.object } : null;
  }

  canvas.addEventListener('pointerdown', (event) => {
    pointerDown = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointerDown) return;
    const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    pointerDown = null;
    if (moved > 5) return;
    const hit = findPick(event);
    onPick(hit ? hit.uid : null);
  });
  canvas.addEventListener('pointermove', (event) => {
    const hit = findPick(event);
    canvas.style.cursor = hit ? 'pointer' : 'grab';
    onHover(hit ? hit.uid : null);
  });
  canvas.addEventListener('pointerleave', () => {
    onHover(null);
    canvas.style.cursor = 'grab';
  });

  // ---------- Cámara, encuadre y animación ----------
  let fly = null;
  let cine = null;              // vuelo cinematográfico región ↔ detalle
  let savedView = null;         // pose regional guardada al entrar en el detalle (no nulo = en detalle)
  let locked = false;           // controles bloqueados
  let navExaggeration = exaggeration;   // altura que ha elegido el usuario (slider)

  // Modelos de detalle incrustados en la escena regional (uno o varios a la vez: al activar un
  // castro se activan ambos, de modo que uno es visible desde el otro).
  const detailEntries = new Map();   // uid → { uid, model, root, routeScale }
  let detailInfo = {};               // { minDistanceKm, maxDistanceKm }
  let detailFade = 0;                // opacidad del conjunto (0..1) durante el vuelo

  const easeCine = (t) => t * t * t * (t * (t * 6 - 15) + 10);   // smootherstep
  const smooth01 = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
  const shortestAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

  function attachedFootprints() {
    const out = [];
    for (const entry of detailEntries.values()) {
      if (entry.model && entry.model.footprint) out.push(entry.model.footprint);
    }
    return out;
  }

  function applyDetailFade(alpha) {
    detailFade = clamp(alpha, 0, 1);
    for (const entry of detailEntries.values()) {
      if (entry.model && entry.model.setFade) entry.model.setFade(detailFade <= 0.002 ? 1 : detailFade);
      if (entry.root) entry.root.visible = detailFade > 0.002;
    }
  }

  function applyDetailShadows(entry) {
    if (!entry || !entry.model || !entry.root) return;
    const halo = entry.model.haloMesh;
    entry.model.group.traverse((obj) => {
      if (!obj.isMesh) return;
      const basic = obj.material && obj.material.isMeshBasicMaterial;
      const isHalo = halo && obj === halo;
      obj.castShadow = shadowsEnabled && !basic && !isHalo;
      obj.receiveShadow = shadowsEnabled && !basic;
      // las mallas de altura son superficies abiertas: el mapa de sombras debe dibujar ambas caras
      if (obj.castShadow && obj.material) obj.material.shadowSide = THREE.DoubleSide;
    });
  }

  function applyDetailControls() {
    controls.minDistance = detailInfo.minDistanceKm ?? 0.06;
    controls.maxDistance = detailInfo.maxDistanceKm ?? 3.4;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = REGIONAL_LIMITS.maxPolarAngle;
    camera.near = DETAIL_NEAR;
    camera.far = REGIONAL_LIMITS.far;
    camera.updateProjectionMatrix();
  }

  function applyRegionalControls() {
    controls.minDistance = REGIONAL_LIMITS.minDistance;
    controls.maxDistance = REGIONAL_LIMITS.maxDistance;
    controls.minPolarAngle = REGIONAL_LIMITS.minPolarAngle;
    controls.maxPolarAngle = REGIONAL_LIMITS.maxPolarAngle;
    camera.near = REGIONAL_LIMITS.near;
    camera.far = REGIONAL_LIMITS.far;
    camera.updateProjectionMatrix();
  }

  /** Retira uno o todos los modelos de detalle incrustados. */
  function detachDetailModel(uid) {
    const targets = uid ? [detailEntries.get(uid)].filter(Boolean) : [...detailEntries.values()];
    for (const entry of targets) {
      if (entry.root) reliefGroup.remove(entry.root);
      if (entry.model && typeof entry.model.dispose === 'function') entry.model.dispose();
      detailEntries.delete(entry.uid);
    }
    if (!uid) detailInfo = {};
    const list = attachedFootprints();
    if (list.length) applyFootprint(list, footprintFactor);
    else restoreRegion();
    refreshRibbonNear();
  }

  /** Coloca (o reutiliza) un modelo de detalle incrustado en el relieve regional. */
  function setDetailModel(model, opts = {}) {
    if (!model) return;
    const uid = opts.uid || model.uid || `castro-${detailEntries.size}`;
    const existing = detailEntries.get(uid);
    if (existing && existing.model === model) {
      if (opts.minDistanceKm != null || opts.maxDistanceKm != null) detailInfo = { ...detailInfo, ...opts };
      return;
    }
    if (existing) detachDetailModel(uid);
    if (opts.minDistanceKm != null || opts.maxDistanceKm != null) detailInfo = { ...detailInfo, ...opts };
    const [cx, cy] = model.meta.center_utm;
    const root = new THREE.Group();
    root.name = `castro-detalle-integrado-${uid}`;
    root.scale.setScalar(0.001);                             // metros → km
    root.position.set((cx - REGION_UTM.x0) / 1000, 0, (REGION_UTM.z0 - cy) / 1000);
    model.group.position.y = model.meta.z_base;              // cota absoluta (m) → km con la escala
    root.add(model.group);
    const entry = { uid, model, root, routeScale: -1 };
    detailEntries.set(uid, entry);
    reliefGroup.add(root);
    applyDetailShadows(entry);
    refreshRibbonNear();
    if (model.footprint) {
      const list = attachedFootprints();
      const f = savedView ? footprintFactor : 0;
      applyFootprint(list, f);
    }
    if (typeof model.setRoutesVisible === 'function') model.setRoutesVisible(overlayVisibility.routes);
    applyDetailFade(savedView ? detailFade : 0);
    root.visible = detailFade > 0.002;
  }

  function offsetAngles(offset) {
    const d = offset.length();
    return { d, phi: Math.atan2(offset.x, offset.z), eps: Math.asin(clamp(offset.y / d, -1, 1)) };
  }

  function capturePose() {
    const a = offsetAngles(camera.position.clone().sub(controls.target));
    return {
      tx: controls.target.x, tz: controls.target.z,
      tyBase: controls.target.y / exaggeration,
      d: a.d, phi: a.phi, eps: a.eps, exag: exaggeration
    };
  }

  function restoreSavedView() {
    if (!savedView) return;
    exaggeration = savedView.exag;
    navExaggeration = savedView.exag;
    reliefGroup.scale.y = exaggeration;
    controls.target.copy(savedView.target);
    camera.position.copy(savedView.pos);
    camera.lookAt(controls.target);
    savedView = null;
    locked = false;
    controls.enabled = true;
    applyRegionalControls();
    applyDetailFade(0);
    restoreRegion();
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
  }

  // Espiral de entrada: la cámara nunca gira sobre sí misma ni pierde de vista el objetivo final
  // (la cumbre del castro): su trayectoria describe una espiral hacia dentro alrededor de ese
  // punto, con radio y altura descendiendo de forma suave y vueltas extra que terminan cerca del
  // suelo y del castro, mirando hacia el segundo castro que queda al fondo.
  const SPIRAL_EXTRA_TURNS = 2.0;
  function spiralDeltaPhi(phiFrom, to) {
    const diff = (to.phi - phiFrom) % (Math.PI * 2);
    const plus = ((diff % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);   // giro + hasta el objetivo
    const minus = Math.PI * 2 - plus;                                        // giro − hasta el objetivo
    return plus <= minus ? plus + SPIRAL_EXTRA_TURNS * Math.PI * 2 : -(minus + SPIRAL_EXTRA_TURNS * Math.PI * 2);
  }

  function applySpiralPose(c, t) {
    // Un solo smootherstep para ángulo, radio y altura: arranque y llegada con velocidad y
    // aceleración nulas (sin tirones ni frenazos), movimiento continuo y pausado en todo el vuelo.
    const e = easeCine(t);
    const f = c.from, g = c.to;
    const exag = f.exag + (g.exag - f.exag) * e;
    exaggeration = exag;
    reliefGroup.scale.y = exag;
    const phi = c.phiStart + c.deltaPhi * e;
    // Radio y altura en interpolación logarítmica suave (zoom percibido constante).
    const r = Math.exp(Math.log(c.r0) + (Math.log(c.r1) - Math.log(c.r0)) * e);
    const y = Math.exp(Math.log(c.y0) + (Math.log(c.y1) - Math.log(c.y0)) * e);
    const tx = g.tx;
    const tz = g.tz;
    const ty = g.tyBase * exag;                    // objetivo final (misma x/z durante todo el vuelo)
    camera.position.set(tx + r * Math.sin(phi), ty + y, tz + r * Math.cos(phi));
    controls.target.set(tx, ty, tz);
    // Mirada al objetivo final durante todo el vuelo; solo el primer 10 % reorienta la mirada desde
    // la pose regional de partida para que el arranque no sea un salto brusco.
    const aim = smooth01(clamp(t / 0.10, 0, 1));
    c.look.set(
      c.lookFrom.x + (tx - c.lookFrom.x) * aim,
      c.lookFrom.y + (ty - c.lookFrom.y) * aim,
      c.lookFrom.z + (tz - c.lookFrom.z) * aim
    );
    camera.lookAt(c.look);
  }

  function updateCine(now) {
    const c = cine;
    if (!c) return;
    if (c.last === undefined) c.last = now;
    const dt = Math.max(0, now - c.last);
    c.last = now;

    if (c.kind === 'in') {
      // 1) Mientras cargan los modelos 3D (todos los indicados), la cámara espera inmóvil en la
      //    pose regional, sin hundir el relieve ni fundir nada.
      const waitUids = c.waitForUids || [c.waitForUid];
      if (!c.modelReady && (!c.waitForModel || waitUids.every((u) => detailEntries.has(u)))) {
        c.modelReady = true;
        c.revealStart = now;
      }
      if (!c.modelReady) {
        setFootprintFactor(0);
        applyDetailFade(0);
        return;
      }
      // 2) Primero se activa el detalle en la propia pose de partida (aunque estemos lejos):
      //    se hunde el relieve regional bajo la huella y se funde el modelo completo.
      const revealElapsed = now - c.revealStart;
      const revealT = c.revealMs > 0 ? clamp(revealElapsed / c.revealMs, 0, 1) : 1;
      setFootprintFactor(smooth01(clamp(revealElapsed / c.sinkMs, 0, 1)));
      applyDetailFade(smooth01(revealT));
      // 3) Con el detalle ya activado, zoom en espiral (> 360° alrededor del castro y cada vez más cerca).
      if (c.moveStart === null && revealT >= 1) c.moveStart = now;
      const t = c.moveStart === null ? 0 : clamp((now - c.moveStart) / c.duration, 0, 1);
      applySpiralPose(c, t);
      if (t >= 1) {
        cine = null;
        c.finish(true);
      }
      return;
    }

    // Salida: el detalle se funde y la cámara retrocede hasta la pose regional guardada.
    c.elapsed = (c.elapsed ?? 0) + dt;
    const t = clamp(c.elapsed / c.duration, 0, 1);
    const e = easeCine(t);
    const f = c.from;
    const g = c.to;
    const exag = f.exag + (g.exag - f.exag) * e;
    exaggeration = exag;
    reliefGroup.scale.y = exag;
    const bump = Math.sin(Math.PI * t) ** 2;           // pequeño giro orbital que vuelve a 0
    const phi = f.phi + c.deltaPhi * e + c.orbit * bump;
    const eps = f.eps + (g.eps - f.eps) * e;
    const d = Math.exp(Math.log(f.d) + (Math.log(g.d) - Math.log(f.d)) * e);
    const tx = f.tx + (g.tx - f.tx) * e;
    const tz = f.tz + (g.tz - f.tz) * e;
    const ty = (f.tyBase + (g.tyBase - f.tyBase) * e) * exag;
    const ce = Math.cos(eps);
    camera.position.set(tx + d * ce * Math.sin(phi), ty + d * Math.sin(eps), tz + d * ce * Math.cos(phi));
    controls.target.set(tx, ty, tz);
    camera.lookAt(controls.target);
    // El fundido de salida termina antes de devolver el relieve regional a su cota (evita que asome).
    const fade = 1 - smooth01(e / 0.45);
    const sink = 1 - smooth01((e - 0.42) / 0.25);
    setFootprintFactor(sink);
    applyDetailFade(fade);
    if (t >= 1) {
      cine = null;
      c.finish(true);
    }
  }

  function abortCine() {
    if (!cine) return;
    const c = cine;
    cine = null;
    c.finish(false);
  }

  /** Cancela la espera al modelo de detalle: si el vuelo aún no ha empezado a moverse, lo da por
   *  fallido y restaura la pose regional (p. ej. si la carga del detalle falló). */
  function cancelDetailWait() {
    if (!cine || !cine.waitForModel) return;
    cine.waitForModel = false;
    const pending = (cine.waitForUids || [cine.waitForUid]).some((u) => !detailEntries.has(u));
    if (cine.kind === 'in' && pending) {
      const c = cine;
      cine = null;
      c.finish(false);
    }
  }

  /** Vuela desde la pose actual hasta el primer plano del castro en espiral (> 360° alrededor del
   *  castro y cada vez más cerca). El modelo se activa/funde primero en la pose de partida y
   *  después empieza la espiral. opts.target = { x, y, z } en km del relieve regional (cumbre real). */
  function flyIntoCastro(uid, opts = {}) {
    const castro = castroByUid.get(uid);
    if (!castro) return Promise.reject(new Error('Castro no encontrado'));
    if (cine) abortCine();
    if (savedView) restoreSavedView();
    fly = null;
    const from = capturePose();
    const startPos = camera.position.clone();
    const lookFrom = controls.target.clone();
    savedView = { pos: startPos.clone(), target: lookFrom.clone(), exag: exaggeration };
    const baseKm = Math.max(0, sampleElevationKm(castro.x, castro.z));
    const target = opts.target || { x: castro.x, y: baseKm, z: castro.z };
    const dir = new THREE.Vector3(...(opts.dir || [0.56, 0.41, 0.72])).normalize();
    const to = {
      tx: target.x, tz: target.z, tyBase: target.y,
      d: opts.distanceKm ?? 1.0,
      phi: Math.atan2(dir.x, dir.z),
      eps: Math.asin(clamp(dir.y, -1, 1)),
      exag: 1
    };
    // Coordenadas cilíndricas de la cámara respecto al objetivo FINAL (x/z fijos del castro).
    const phiStart = Math.atan2(startPos.x - target.x, startPos.z - target.z);
    const r0 = Math.max(1e-4, Math.hypot(startPos.x - target.x, startPos.z - target.z));
    const y0 = Math.max(1e-4, startPos.y - target.y * from.exag);
    const r1 = Math.max(1e-4, to.d * Math.cos(to.eps));
    const y1 = Math.max(1e-4, to.d * Math.sin(to.eps));
    controls.enabled = false;
    applyDetailFade(0);
    setFootprintFactor(0);
    return new Promise((resolve) => {
      cine = {
        kind: 'in', start: performance.now(),
        revealMs: opts.revealMs ?? 650, sinkMs: opts.sinkMs ?? 350,
        duration: opts.duration ?? 18000,
        waitForModel: !!opts.waitForModel,
        waitForUid: opts.waitForUid || uid,
        waitForUids: Array.isArray(opts.waitForUids) && opts.waitForUids.length ? opts.waitForUids.slice() : [opts.waitForUid || uid],
        modelReady: false, revealStart: null, moveStart: null,
        from, to, phiStart, r0, r1, y0, y1,
        lookFrom, look: lookFrom.clone(),
        deltaPhi: spiralDeltaPhi(phiStart, to),
        finish(ok) {
          if (ok) {
            // Al llegar, el modelo queda incrustado y la órbita se libera con los límites del detalle
            locked = false;
            applyDetailControls();
            applyDetailFade(1);
            controls.enabled = true;
            const damping = controls.enableDamping;
            controls.enableDamping = false;
            controls.update();
            controls.enableDamping = damping;
            resolve(true);
          } else {
            restoreSavedView();
            resolve(false);
          }
        }
      };
    });
  }

  /** Devuelve la cámara a la pose regional guardada (con leve giro orbital inverso). */
  function flyOutOfCastro(opts = {}) {
    if (!savedView) return Promise.resolve(false);
    if (cine) {
      // Si aún se estaba entrando (o ya saliendo), abortar restaura ya la pose regional
      abortCine();
      return Promise.resolve(false);
    }
    fly = null;
    const sv = savedView;
    const from = capturePose();
    const a = offsetAngles(sv.pos.clone().sub(sv.target));
    const to = {
      tx: sv.target.x, tz: sv.target.z, tyBase: sv.target.y / sv.exag,
      d: a.d, phi: a.phi, eps: a.eps, exag: sv.exag
    };
    controls.enabled = false;
    return new Promise((resolve) => {
      cine = {
        kind: 'out', start: performance.now(), duration: opts.duration ?? 3000, orbit: opts.orbit ?? -0.35,
        from, to, deltaPhi: shortestAngle(to.phi - from.phi),
        finish(ok) {
          restoreSavedView();
          resolve(ok);
        }
      };
    });
  }

  function overviewView() {
    const target = new THREE.Vector3(0, 1.6, 0);
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aspect = Math.max(camera.aspect || 1, 0.55);
    const distWidth = (widthKm * 0.52) / (tan * aspect);
    const distDepth = (depthKm * 0.52 * 0.86) / tan;
    const distance = Math.max(distWidth, distDepth) * 1.14;
    const direction = new THREE.Vector3(0, 0.7, 0.72).normalize();
    return { target, position: target.clone().add(direction.multiplyScalar(distance)) };
  }

  function flyTo(target, position, duration = 950) {
    if (locked || savedView) return;
    fly = {
      fromTarget: controls.target.clone(),
      toTarget: target.clone(),
      fromPosition: camera.position.clone(),
      toPosition: position.clone(),
      start: performance.now(),
      duration
    };
    controls.enabled = false;
  }

  function updateFly(now) {
    if (!fly) return;
    const t = clamp((now - fly.start) / fly.duration, 0, 1);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    controls.target.lerpVectors(fly.fromTarget, fly.toTarget, eased);
    camera.position.lerpVectors(fly.fromPosition, fly.toPosition, eased);
    if (t >= 1) {
      fly = null;
      controls.enabled = true;
    }
  }

  function resetView(animate = true) {
    if (locked || savedView) return;
    const view = overviewView();
    if (animate) {
      flyTo(view.target, view.position, 1000);
    } else {
      controls.target.copy(view.target);
      camera.position.copy(view.position);
      controls.update();
    }
  }

  function focusUid(uid, kind = 'site') {
    if (uid === 'route-network' || kind === 'route') {
      resetView(true);
      return;
    }
    const item = castroByUid.get(uid) || siteByUid.get(uid);
    if (!item) return;
    const base = Math.max(0, sampleElevationKm(item.x, item.z));
    const pin = kind === 'castro' || castroByUid.has(uid) ? 0.5 : 0.02;
    const target = new THREE.Vector3(item.x, (base + pin) * exaggeration, item.z);
    const distance = castroByUid.has(uid) ? 12 : 8.5;
    const direction = new THREE.Vector3(0.18, 0.63, 0.76).normalize();
    flyTo(target, target.clone().add(direction.multiplyScalar(distance)), 900);
  }

  // Visibilidad de capas superpuestas (rutas, yacimientos, castros). En el vuelo al detalle y en
  // el propio detalle se ocultan castros/etiquetas/yacimientos, pero la capa de caminos sigue activa:
  // la cinta regional permanece sobre el relieve y el modelo de detalle añade su tramo drapeado.
  const overlayVisibility = { castros: true, routes: true };
  let focusHideOverlays = false;

  function refreshOverlayVisibility() {
    const show = !focusHideOverlays;
    castrosGroup.visible = overlayVisibility.castros && show;
    labels.forEach((label) => { label.el.hidden = !overlayVisibility.castros || !show; });
    routesGroup.visible = overlayVisibility.routes;
    for (const entry of detailEntries.values()) {
      if (entry.model && typeof entry.model.setRoutesVisible === 'function') {
        entry.model.setRoutesVisible(overlayVisibility.routes);
      }
    }
    for (const [category, group] of siteGroups) {
      group.visible = (overlayVisibility[category] ?? true) && show;
    }
  }

  function setLayerVisibility(layer, isVisible) {
    if (layer === 'castros' || layer === 'routes' || siteGroups.has(layer)) {
      overlayVisibility[layer] = isVisible;
      refreshOverlayVisibility();
    }
  }

  function setDetailZoom(active) {
    focusHideOverlays = !!active;
    refreshOverlayVisibility();
  }

  function setExaggeration(value) {
    navExaggeration = value;
    if (cine || locked || savedView) return;
    exaggeration = value;
    reliefGroup.scale.y = exaggeration;
  }

  function setVisible(value) {
    visible = value;
    if (value) resize();
  }

  function updateLabels() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const placed = [];
    for (const label of labels) {
      if (label.el.hidden) continue;
      projected.set(label.castro.x, label.worldBaseY * exaggeration, label.castro.z);
      projected.project(camera);
      const onScreen = projected.z > -1 && projected.z < 1
        && projected.x > -1.08 && projected.x < 1.08
        && projected.y > -1.08 && projected.y < 1.08;
      if (!onScreen) {
        label.el.style.visibility = 'hidden';
        continue;
      }
      const x = (projected.x * 0.5 + 0.5) * width;
      const y = (-projected.y * 0.5 + 0.5) * height;
      const labelWidth = label.el.offsetWidth || 72;
      const labelHeight = label.el.offsetHeight || 22;
      const rect = {
        left: x - labelWidth / 2 - 3,
        right: x + labelWidth / 2 + 3,
        top: y - 9 - labelHeight - 3,
        bottom: y - 9 + 3
      };
      const overlaps = placed.some((other) => !(
        rect.right < other.left || rect.left > other.right || rect.bottom < other.top || rect.top > other.bottom
      ));
      if (overlaps) {
        label.el.style.visibility = 'hidden';
        continue;
      }
      placed.push(rect);
      label.el.style.visibility = 'visible';
      label.el.style.transform = `translate(-50%, calc(-100% - 9px)) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  let overviewDist = 100;
  function resize() {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const ov = overviewView();
    overviewDist = ov.position.distanceTo(ov.target);
  }

  // Ancho de las cintas de caminos según la cámara: en el resto del mapa la cinta regional se
  // mantiene grande al hacer zoom (solo se acorta un poco, nunca hasta desaparecer); en las
  // inmediaciones de los modelos 3D activos (aNear) y en la cinta de detalle sí se reduce hasta
  // escala real al acercarse. La elevación sobre el terreno acompaña al ancho.
  function updateRibbonScales() {
    const camDist = camera.position.distanceTo(controls.target);
    const ratio = clamp(camDist / overviewDist, 0, 4);
    const regionalScale = clamp(Math.pow(ratio, 0.3), 0.42, 1.0);
    const nearScale = clamp(ratio, 0.02, 1.0);
    if (Math.abs(regionalScale - ribbonUniforms.scale.value) > 0.0005) {
      ribbonUniforms.scale.value = regionalScale;
    }
    if (Math.abs(nearScale - ribbonUniforms.near.value) > 0.0005) {
      ribbonUniforms.near.value = nearScale;
    }
    for (const entry of detailEntries.values()) {
      const model = entry.model;
      if (!model || !model.meta) continue;
      const [cx, cy] = model.meta.center_utm;
      const wx = (cx - REGION_UTM.x0) / 1000;
      const wz = (REGION_UTM.z0 - cy) / 1000;
      const wy = ((model.meta.z_base + 300) / 1000) * exaggeration;
      const dx = camera.position.x - wx;
      const dy = camera.position.y - wy;
      const dz = camera.position.z - wz;
      const distKm = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const scale = clamp(distKm, 0.16, 2.4);
      if (Math.abs(scale - entry.routeScale) > 0.004) {
        entry.routeScale = scale;
        if (typeof model.setRouteWidthScale === 'function') model.setRouteWidthScale(scale);
      }
    }
  }

  // ---------- Color del terreno (paletas), sombras del sol y efectos ----------
  let requestedPalette = currentPalette;
  function setPalette(key) {
    const entry = palettes.find((p) => p.key === key);
    if (!entry) return Promise.resolve(false);
    if (key === currentPalette && key === requestedPalette) return Promise.resolve(true);
    const token = ++paletteToken;
    requestedPalette = key;
    if (key === currentPalette) return Promise.resolve(true);   // cancela cualquier carga pendiente
    const applyTexture = (tex) => {
      if (token !== paletteToken) return;
      currentPalette = key;
      activeTexture = tex;
      terrainMaterial.map = tex;
      terrainMaterial.needsUpdate = true;
      // La capa «Mapa 2D» (kind: 'map') es cartografía superpuesta al relieve, no una paleta de
      // terreno: las paredes del corte y los modelos LiDAR incrustados conservan los colores de
      // la última paleta activa en lugar de heredar calles y etiquetas del mapa.
      if (entry.kind !== 'map') {
        regionPixels = null;
        ensureRegionSampler();
        refreshWallColors();
        for (const item of detailEntries.values()) {
          if (item.model && typeof item.model.recolorRegional === 'function') item.model.recolorRegional(regionalColorAtUtm);
        }
      }
    };
    const cached = paletteTextures.get(key);
    if (cached) {
      applyTexture(cached);
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      new THREE.TextureLoader().load(entry.url, (tex) => {
        configureTerrainTexture(tex);
        paletteTextures.set(key, tex);
        if (token === paletteToken) applyTexture(tex);
        resolve(token === paletteToken);
      }, undefined, () => {
        if (token === paletteToken) requestedPalette = currentPalette;
        resolve(false);
      });
    });
  }

  function setShadows(enabled) {
    const on = !!enabled;
    if (shadowsEnabled === on) return;
    shadowsEnabled = on;
    renderer.shadowMap.enabled = on;
    sun.castShadow = on;
    if (on) sun.shadow.camera.updateProjectionMatrix();
    terrainMesh.castShadow = on;
    terrainMesh.receiveShadow = on;
    if (wallMesh) { wallMesh.castShadow = on; wallMesh.receiveShadow = on; }
    if (seaMesh) seaMesh.receiveShadow = on;
    for (const entry of detailEntries.values()) applyDetailShadows(entry);
    scene.traverse((obj) => {
      if (!obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (obj.castShadow) m.shadowSide = THREE.DoubleSide;
        m.needsUpdate = true;
      }
    });
  }

  // La sombra del sol sigue al objetivo de la cámara: el frustum orto del mapa de sombras se
  // ajusta a la distancia de vista (amplio en la vista regional, fino en el detalle) manteniendo
  // siempre la misma dirección de luz.
  const shadowFocus = new THREE.Vector3();
  let shadowHalf = 0;
  function updateSunShadow() {
    if (!shadowsEnabled) return;
    const dist = camera.position.distanceTo(controls.target);
    const half = clamp(dist * 0.8, 1.6, 64);
    if (shadowHalf === 0 || Math.abs(half - shadowHalf) > shadowHalf * 0.03) {
      shadowHalf = half;
      const sc = sun.shadow.camera;
      sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
      sc.near = 1; sc.far = 260;
      sc.updateProjectionMatrix();
      sun.shadow.normalBias = clamp(half * 0.00012, 0.0002, 0.012);
      sun.shadow.bias = clamp(half * 0.000012, -0.001, -0.0001);
    }
    shadowFocus.set(controls.target.x, 0, controls.target.z);
    sun.position.set(shadowFocus.x - 35, 58, shadowFocus.z + 38);
    sun.target.position.copy(shadowFocus);
    sun.target.updateMatrixWorld();
  }

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(container);

  function animate(now) {
    requestAnimationFrame(animate);
    if (!visible) return;
    if (cine) {
      updateCine(now);
    } else {
      updateFly(now);
      if (!locked) controls.update();
    }
    updateSunShadow();
    updateRibbonScales();
    updateLabels();
    renderer.render(scene, camera);
  }

  resize();
  resetView(false);
  requestAnimationFrame(animate);

  return {
    resize,
    resetView,
    focusUid,
    setLayerVisibility,
    setExaggeration,
    setVisible,
    getExaggeration: () => exaggeration,
    flyIntoCastro,
    flyOutOfCastro,
    abortCine,
    cancelDetailWait,
    setDetailZoom,
    isCineActive: () => !!savedView || !!cine,
    getRenderer: () => renderer,
    baseElevationMetersAtUtm,
    regionalColorAtUtm,
    setDetailFootprint: applyFootprint,
    setDetailFootprints: applyFootprint,
    clearDetailFootprint: restoreRegion,
    setDetailModel,
    detachDetailModel,
    getDetailModel: () => {
      const first = detailEntries.values().next().value;
      return first ? first.model : null;
    },
    getDetailModels: () => [...detailEntries.values()].map((entry) => entry.model),
    getDetailModelUids: () => [...detailEntries.keys()],
    hasDetailModel: (uid) => detailEntries.has(uid),
    setPalette,
    getPalette: () => currentPalette,
    getPalettes: () => palettes,
    setShadows,
    getShadows: () => shadowsEnabled
  };
}
