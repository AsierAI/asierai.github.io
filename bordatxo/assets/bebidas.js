import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Utilidades comunes
// ---------------------------------------------------------------------------

function crearMalla(geometria, material, nombre) {
  const malla = new THREE.Mesh(geometria, material);
  malla.name = nombre;
  malla.castShadow = true;
  malla.receiveShadow = true;
  return malla;
}

function agregarMalla(grupo, geometria, material, nombre, posicion) {
  const malla = crearMalla(geometria, material, nombre);
  malla.position.set(posicion[0], posicion[1], posicion[2]);
  grupo.add(malla);
  return malla;
}

// Perfil -> LatheGeometry (siluetas suaves y realistas con una sola malla)
function lathe(puntos, segmentos = 24) {
  const perfil = puntos.map(([radio, altura]) => new THREE.Vector2(radio, altura));
  return new THREE.LatheGeometry(perfil, segmentos);
}

function hexANumero(valor, porDefecto = 0xffffff) {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor >>> 0 & 0xffffff;
  if (typeof valor === 'string') {
    const limpio = valor.trim().replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(limpio)) return parseInt(limpio, 16);
  }
  return porDefecto;
}

function css(hex) {
  return `#${(hex >>> 0 & 0xffffff).toString(16).padStart(6, '0')}`;
}

function mezclarHex(a, b, t) {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

function luminanciaHex(hex) {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// Degradado vertical por colores de vértice (cerveza, vino...)
function aplicarDegradadoAltura(geometria, yMin, yMax, colorInferior, colorMedio, colorSuperior) {
  const posiciones = geometria.attributes.position;
  const colores = new Float32Array(posiciones.count * 3);
  const cInf = colorInferior && colorInferior.isColor ? colorInferior : new THREE.Color(colorInferior);
  const cMed = colorMedio && colorMedio.isColor ? colorMedio : new THREE.Color(colorMedio);
  const cSup = colorSuperior && colorSuperior.isColor ? colorSuperior : new THREE.Color(colorSuperior);
  const temporal = new THREE.Color();
  const rango = yMax - yMin || 1;
  for (let i = 0; i < posiciones.count; i++) {
    const t = THREE.MathUtils.clamp((posiciones.getY(i) - yMin) / rango, 0, 1);
    if (t < 0.5) {
      temporal.copy(cInf).lerp(cMed, t * 2);
    } else {
      temporal.copy(cMed).lerp(cSup, (t - 0.5) * 2);
    }
    colores[i * 3] = temporal.r;
    colores[i * 3 + 1] = temporal.g;
    colores[i * 3 + 2] = temporal.b;
  }
  geometria.setAttribute('color', new THREE.BufferAttribute(colores, 3));
  return geometria;
}

// --- Texturas procedurales (canvas), cacheadas por paleta -------------------
const cacheTexturas = new Map();

function crearTexturaEtiqueta(paleta) {
  if (typeof document === 'undefined') return null;
  const clave = JSON.stringify(paleta);
  if (cacheTexturas.has(clave)) return cacheTexturas.get(clave);

  const ancho = paleta.ancho || 512;
  const alto = paleta.alto || 320;
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return null;

  const fondo = paleta.fondo;
  const banda = paleta.banda;
  const acento = paleta.acento || 0xc9a24a;
  const claro = luminanciaHex(fondo) > 0.48;
  const tinta = claro ? 0x241a10 : 0xf4e8cf;
  const tintaSuave = claro ? 0x4a3520 : 0xe6d4ae;

  // Fondo con leve degradado
  const degradado = ctx.createLinearGradient(0, 0, 0, alto);
  degradado.addColorStop(0, css(mezclarHex(fondo, 0xffffff, 0.16)));
  degradado.addColorStop(0.55, css(fondo));
  degradado.addColorStop(1, css(mezclarHex(fondo, 0x000000, 0.12)));
  ctx.fillStyle = degradado;
  ctx.fillRect(0, 0, ancho, alto);

  // Marco doble
  const margen = Math.round(alto * 0.055);
  ctx.strokeStyle = css(banda);
  ctx.lineWidth = Math.max(3, Math.round(alto * 0.018));
  ctx.strokeRect(margen, margen, ancho - margen * 2, alto - margen * 2);
  ctx.strokeStyle = css(acento);
  ctx.lineWidth = Math.max(1, Math.round(alto * 0.006));
  ctx.strokeRect(margen * 1.6, margen * 1.6, ancho - margen * 3.2, alto - margen * 3.2);

  // Bandas superior e inferior
  const bandaAlta = Math.round(alto * 0.17);
  ctx.fillStyle = css(banda);
  ctx.fillRect(margen * 1.6, margen * 1.6, ancho - margen * 3.2, bandaAlta);
  ctx.fillRect(margen * 1.6, alto - margen * 1.6 - bandaAlta, ancho - margen * 3.2, bandaAlta);
  ctx.fillStyle = css(acento);
  ctx.fillRect(margen * 1.6, margen * 1.6 + bandaAlta, ancho - margen * 3.2, Math.max(2, alto * 0.008));
  ctx.fillRect(margen * 1.6, alto - margen * 1.6 - bandaAlta - Math.max(2, alto * 0.008), ancho - margen * 3.2, Math.max(2, alto * 0.008));

  // Escudo circular
  const cx = ancho / 2;
  const cy = alto * 0.255;
  const radio = alto * 0.125;
  ctx.beginPath();
  ctx.arc(cx, cy, radio, 0, Math.PI * 2);
  ctx.fillStyle = css(fondo);
  ctx.fill();
  ctx.lineWidth = Math.max(2, alto * 0.016);
  ctx.strokeStyle = css(acento);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, radio * 0.78, 0, Math.PI * 2);
  ctx.lineWidth = Math.max(1, alto * 0.007);
  ctx.strokeStyle = css(banda);
  ctx.stroke();
  ctx.fillStyle = css(banda);
  ctx.font = `bold ${Math.round(radio * 1.25)}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(paleta.inicial || 'B', cx, cy + radio * 0.04);

  // Título
  ctx.fillStyle = css(tinta);
  ctx.font = `bold ${Math.round(alto * 0.19)}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(paleta.titulo || 'BORDATXO', cx, alto * 0.585);

  // Subtítulo
  ctx.fillStyle = css(tintaSuave);
  ctx.font = `${Math.round(alto * 0.068)}px Arial, Helvetica, sans-serif`;
  ctx.fillText(paleta.subtitulo || 'CERVEZA ARTESANA', cx, alto * 0.71);

  // Pie dentro de la banda inferior
  ctx.fillStyle = css(claro ? 0xf4e8cf : tinta);
  ctx.font = `bold ${Math.round(alto * 0.058)}px Arial, Helvetica, sans-serif`;
  ctx.fillText(paleta.pie || 'USURBIL · 33 cl', cx, alto - margen * 1.6 - bandaAlta * 0.5);

  const textura = new THREE.CanvasTexture(lienzo);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.wrapS = THREE.RepeatWrapping;
  textura.wrapT = THREE.ClampToEdgeWrapping;
  textura.anisotropy = 4;
  cacheTexturas.set(clave, textura);
  return textura;
}

function crearTexturaEspuma() {
  if (typeof document === 'undefined') return null;
  const clave = 'espuma';
  if (cacheTexturas.has(clave)) return cacheTexturas.get(clave);

  const tam = 128;
  const lienzo = document.createElement('canvas');
  lienzo.width = tam;
  lienzo.height = tam;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f7efdc';
  ctx.fillRect(0, 0, tam, tam);

  let semilla = 987654321;
  const azar = () => {
    semilla = (semilla * 1664525 + 1013904223) >>> 0;
    return semilla / 4294967296;
  };

  for (let i = 0; i < 90; i++) {
    const x = azar() * tam;
    const y = azar() * tam;
    const r = 1.5 + azar() * 6.5;
    const tono = azar();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = tono > 0.62 ? 'rgba(255,253,244,0.9)' : tono > 0.3 ? 'rgba(232,218,190,0.75)' : 'rgba(214,196,162,0.6)';
    ctx.fill();
    ctx.lineWidth = 0.7;
    ctx.strokeStyle = 'rgba(255,255,248,0.35)';
    ctx.stroke();
  }

  const textura = new THREE.CanvasTexture(lienzo);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.wrapS = THREE.RepeatWrapping;
  textura.wrapT = THREE.RepeatWrapping;
  textura.repeat.set(2, 2);
  textura.anisotropy = 4;
  cacheTexturas.set(clave, textura);
  return textura;
}

function crearMaterialEspuma(extra = {}) {
  const textura = crearTexturaEspuma();
  return new THREE.MeshStandardMaterial({
    color: textura ? 0xffffff : 0xf7efdc,
    map: textura || null,
    roughness: 0.94,
    metalness: 0,
    emissive: 0x3a2c16,
    emissiveIntensity: 0.14,
    ...extra,
  });
}

function crearMaterialCristal(opacidad = 0.22, color = 0xe4f4ff) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.05,
    metalness: 0.04,
    transparent: true,
    opacity: opacidad,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x1b2a33,
    emissiveIntensity: 0.12,
  });
}

function crearMaterialBrillo(opacidad = 0.16) {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: opacidad,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x9fb4c0,
    emissiveIntensity: 0.18,
  });
}

// ---------------------------------------------------------------------------
// Botella de cerveza (~0.29 de alto)
// ---------------------------------------------------------------------------

export function crearBotella(color = 0x2f5d3a, opciones = {}) {
  const { etiquetaColor = 0xf1e3c2, taponColor = 0xb08d3e } = opciones;
  const etiquetaHex = hexANumero(etiquetaColor, 0xf1e3c2);
  const bandaHex = hexANumero(
    opciones.bandaColor,
    mezclarHex(etiquetaHex, luminanciaHex(etiquetaHex) > 0.48 ? 0x241408 : 0xf1e3c2, 0.72)
  );

  const grupo = new THREE.Group();
  grupo.name = 'Botella';

  const matVidrio = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.09,
    metalness: 0.16,
    emissive: color,
    emissiveIntensity: 0.12,
  });
  const texturaEtiqueta = crearTexturaEtiqueta({
    fondo: etiquetaHex,
    banda: bandaHex,
    acento: 0xc9a24a,
    titulo: 'BORDATXO',
    subtitulo: 'CERVEZA ARTESANA',
    pie: 'USURBIL · 33 cl',
    inicial: 'B',
    ancho: 512,
    alto: 320,
  });
  const matEtiqueta = new THREE.MeshStandardMaterial({
    color: texturaEtiqueta ? 0xffffff : etiquetaColor,
    map: texturaEtiqueta || null,
    roughness: 0.82,
    metalness: 0.03,
    emissive: 0x2a2118,
    emissiveIntensity: 0.08,
  });
  const matBanda = new THREE.MeshStandardMaterial({
    color: 0xd2ab55,
    roughness: 0.34,
    metalness: 0.55,
  });
  const matTapon = new THREE.MeshStandardMaterial({
    color: taponColor,
    roughness: 0.28,
    metalness: 0.72,
    emissive: 0x2a1c08,
    emissiveIntensity: 0.15,
  });
  const matBrillo = crearMaterialBrillo(0.14);

  // Vidrio: base, cuerpo, hombro curvo, cuello, labio y boca (una silueta)
  agregarMalla(
    grupo,
    lathe(
      [
        [0.000, 0.000],
        [0.026, 0.000],
        [0.033, 0.003],
        [0.035, 0.010],
        [0.035, 0.148],
        [0.0345, 0.157],
        [0.033, 0.166],
        [0.030, 0.175],
        [0.0255, 0.184],
        [0.0205, 0.192],
        [0.0165, 0.201],
        [0.0142, 0.212],
        [0.0134, 0.228],
        [0.0132, 0.252],
        [0.0138, 0.261],
        [0.0162, 0.265],
        [0.0166, 0.271],
        [0.0158, 0.275],
        [0.0136, 0.277],
        [0.0115, 0.275],
        [0.0110, 0.266],
        [0.000, 0.266],
      ],
      24
    ),
    matVidrio,
    'botella_vidrio',
    [0, 0, 0]
  );

  // Reflejo longitudinal del vidrio
  agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0367, 0.0367, 0.126, 6, 1, true, -0.95, 0.42),
    matBrillo,
    'botella_brillo',
    [0, 0.082, 0]
  );

  // Etiqueta de papel con textura procedural
  const etiqueta = agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0357, 0.0357, 0.072, 24, 1, true),
    matEtiqueta,
    'botella_etiqueta',
    [0, 0.092, 0]
  );
  etiqueta.rotation.y = Math.PI;
  if (texturaEtiqueta) {
    texturaEtiqueta.repeat.set(2, 1);
    texturaEtiqueta.offset.x = -0.5;
  }

  // Bandas doradas que enmarcan la etiqueta
  agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0362, 0.0362, 0.005, 24, 1, true),
    matBanda,
    'botella_etiqueta_banda_superior',
    [0, 0.1255, 0]
  );
  agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0362, 0.0362, 0.005, 24, 1, true),
    matBanda,
    'botella_etiqueta_banda_inferior',
    [0, 0.0585, 0]
  );

  // Cápsula corona con falda y cúpula
  agregarMalla(
    grupo,
    lathe(
      [
        [0.0176, 0.262],
        [0.0178, 0.278],
        [0.0172, 0.2845],
        [0.0150, 0.2885],
        [0.0090, 0.290],
        [0.000, 0.290],
      ],
      20
    ),
    matTapon,
    'botella_capsula',
    [0, 0, 0]
  );
  const aro = agregarMalla(
    grupo,
    new THREE.TorusGeometry(0.0176, 0.0013, 8, 20),
    matTapon,
    'botella_capsula_aro',
    [0, 0.2635, 0]
  );
  aro.rotation.x = Math.PI / 2;

  return grupo;
}

// ---------------------------------------------------------------------------
// Vaso de cerveza (~0.14 de alto)
// ---------------------------------------------------------------------------

export function crearVaso(opciones = {}) {
  const llena = opciones.llena !== false;
  const grupo = new THREE.Group();
  grupo.name = 'Vaso';

  const matCristal = crearMaterialCristal(0.22, 0xdff2ff);
  const matBorde = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x8fa8b8,
    emissiveIntensity: 0.22,
  });

  // Vaso de cristal con base gruesa y pared interior (perfil único)
  agregarMalla(
    grupo,
    lathe(
      [
        [0.000, 0.000],
        [0.023, 0.000],
        [0.026, 0.002],
        [0.0265, 0.006],
        [0.0290, 0.100],
        [0.0306, 0.137],
        [0.0310, 0.140],
        [0.0302, 0.140],
        [0.0298, 0.137],
        [0.0282, 0.100],
        [0.0257, 0.014],
        [0.0240, 0.012],
        [0.0190, 0.011],
        [0.000, 0.011],
      ],
      24
    ),
    matCristal,
    'vaso_vidrio',
    [0, 0, 0]
  );

  const borde = agregarMalla(
    grupo,
    new THREE.TorusGeometry(0.0304, 0.0013, 6, 28),
    matBorde,
    'vaso_borde',
    [0, 0.1402, 0]
  );
  borde.rotation.x = Math.PI / 2;

  if (llena) {
    // Cerveza con degradado ámbar (más oscura abajo, dorada arriba)
    const matCerveza = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.2,
      metalness: 0.04,
      emissive: 0x8a4a00,
      emissiveIntensity: 0.22,
    });
    const geoCerveza = new THREE.CylinderGeometry(0.0282, 0.0244, 0.104, 24, 6);
    aplicarDegradadoAltura(geoCerveza, -0.052, 0.052, 0xb86a0a, 0xe4a01c, 0xf6c34a);
    agregarMalla(grupo, geoCerveza, matCerveza, 'vaso_cerveza', [0, 0.064, 0]);

    const matEspuma = crearMaterialEspuma();

    // Corona de espuma
    agregarMalla(
      grupo,
      new THREE.CylinderGeometry(0.0290, 0.0286, 0.014, 24),
      matEspuma,
      'vaso_espuma_base',
      [0, 0.1235, 0]
    );

    const geoBurbuja = new THREE.SphereGeometry(1, 12, 8);
    const burbujas = [
      { x: 0.0, y: 0.1315, z: 0.0, r: 0.013 },
      { x: 0.006, y: 0.133, z: 0.017, r: 0.0105 },
      { x: -0.014, y: 0.132, z: 0.009, r: 0.0095 },
      { x: 0.015, y: 0.1325, z: -0.006, r: 0.0095 },
      { x: -0.006, y: 0.132, z: -0.015, r: 0.009 },
      { x: -0.002, y: 0.136, z: 0.004, r: 0.0085 },
    ];
    burbujas.forEach((b, indice) => {
      const malla = agregarMalla(grupo, geoBurbuja, matEspuma, `vaso_espuma_burbuja_${indice + 1}`, [b.x, b.y, b.z]);
      malla.scale.set(b.r, b.r * 0.82, b.r);
    });
  }

  return grupo;
}

// ---------------------------------------------------------------------------
// Máquina expendedora de tabaco (huella 0.90 x 0.32, alto ~1.88, frente +Z)
// ---------------------------------------------------------------------------

function crearTexturaLetreroTabaco() {
  if (typeof document === 'undefined') return null;
  const clave = 'letrero_tabaco';
  if (cacheTexturas.has(clave)) return cacheTexturas.get(clave);

  const ancho = 1024;
  const alto = 160;
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return null;

  const fondo = ctx.createLinearGradient(0, 0, 0, alto);
  fondo.addColorStop(0, '#f6ecd2');
  fondo.addColorStop(0.55, '#efe3c4');
  fondo.addColorStop(1, '#e2d2ac');
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, ancho, alto);

  ctx.strokeStyle = '#c9a24a';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, ancho - 20, alto - 20);
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, ancho - 40, alto - 40);

  ctx.fillStyle = '#5a1616';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "bold 86px Georgia, 'Times New Roman', serif";
  ctx.fillText('TABACO', ancho / 2, 74);
  ctx.fillStyle = '#8a6a2a';
  ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
  ctx.fillText('EXPENDURÍA · LOTERÍAS · SELLOS', ancho / 2, 130);

  // Ornamento lateral
  ctx.fillStyle = '#c9a24a';
  [70, ancho - 70].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 44);
    ctx.lineTo(x + 16, 80);
    ctx.lineTo(x, 116);
    ctx.lineTo(x - 16, 80);
    ctx.closePath();
    ctx.fill();
  });

  const textura = new THREE.CanvasTexture(lienzo);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 4;
  cacheTexturas.set(clave, textura);
  return textura;
}

function crearTexturaRielPrecios() {
  if (typeof document === 'undefined') return null;
  const clave = 'rieles_precio';
  if (cacheTexturas.has(clave)) return cacheTexturas.get(clave);

  const ancho = 768;
  const alto = 48;
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#2b2a30';
  ctx.fillRect(0, 0, ancho, alto);

  const precios = ['4,80 €', '5,20 €', '5,60 €', '6,10 €', '6,50 €', '7,00 €'];
  const celda = ancho / precios.length;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  precios.forEach((precio, indice) => {
    const x = indice * celda;
    ctx.fillStyle = '#f7f0dd';
    ctx.fillRect(x + 5, 6, celda - 10, alto - 12);
    ctx.strokeStyle = '#b9a26a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 5, 6, celda - 10, alto - 12);
    ctx.fillStyle = '#2a221a';
    ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
    ctx.fillText(precio, x + celda / 2, alto / 2 + 1);
  });

  const textura = new THREE.CanvasTexture(lienzo);
  textura.colorSpace = THREE.SRGBColorSpace;
  textura.anisotropy = 4;
  cacheTexturas.set(clave, textura);
  return textura;
}

export function crearMaquinaTabaco() {
  const grupo = new THREE.Group();
  grupo.name = 'MaquinaTabaco';

  const matGranate = new THREE.MeshStandardMaterial({
    color: 0x6f1d1d,
    roughness: 0.48,
    metalness: 0.22,
    emissive: 0x210808,
    emissiveIntensity: 0.22,
  });
  const matOscuro = new THREE.MeshStandardMaterial({
    color: 0x1d1d21,
    roughness: 0.48,
    metalness: 0.34,
  });
  const matEstante = new THREE.MeshStandardMaterial({
    color: 0x3b3a42,
    roughness: 0.4,
    metalness: 0.4,
  });
  const matRotulo = new THREE.MeshStandardMaterial({
    color: 0xefe3c4,
    roughness: 0.72,
    metalness: 0.04,
    emissive: 0x4a3b1f,
    emissiveIntensity: 0.22,
  });
  const texturaLetrero = crearTexturaLetreroTabaco();
  const matLetrero = new THREE.MeshStandardMaterial({
    color: texturaLetrero ? 0xffffff : 0xefe3c4,
    map: texturaLetrero || null,
    roughness: 0.68,
    metalness: 0.04,
    emissive: 0x5a4522,
    emissiveIntensity: texturaLetrero ? 0.26 : 0.2,
  });
  const matCristal = new THREE.MeshStandardMaterial({
    color: 0xcfe9f7,
    roughness: 0.05,
    metalness: 0.05,
    transparent: true,
    opacity: 0.15,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const matMetal = new THREE.MeshStandardMaterial({
    color: 0xb6b9bd,
    roughness: 0.28,
    metalness: 0.8,
  });
  const matMetalOscuro = new THREE.MeshStandardMaterial({
    color: 0x5c5e66,
    roughness: 0.36,
    metalness: 0.68,
  });
  const matDorado = new THREE.MeshStandardMaterial({
    color: 0xc9a24a,
    roughness: 0.3,
    metalness: 0.74,
  });
  const matRanura = new THREE.MeshStandardMaterial({
    color: 0x070709,
    roughness: 0.5,
    metalness: 0.2,
  });
  const matExpositorFondo = new THREE.MeshStandardMaterial({
    color: 0xf5ecd8,
    roughness: 0.88,
    metalness: 0,
    emissive: 0xffe2a8,
    emissiveIntensity: 0.5,
  });
  const matLuz = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    roughness: 0.4,
    metalness: 0,
    emissive: 0xfff1c9,
    emissiveIntensity: 1.25,
  });
  const matDisplay = new THREE.MeshStandardMaterial({
    color: 0x0f2b24,
    roughness: 0.35,
    metalness: 0.1,
    emissive: 0x43e6a0,
    emissiveIntensity: 0.85,
  });
  const matBotonRojo = new THREE.MeshStandardMaterial({
    color: 0xd23a2e,
    roughness: 0.34,
    metalness: 0.2,
    emissive: 0x5a0d08,
    emissiveIntensity: 0.3,
  });
  const texturaPrecios = crearTexturaRielPrecios();
  const matPrecios = new THREE.MeshStandardMaterial({
    color: texturaPrecios ? 0xffffff : 0xefe6d0,
    map: texturaPrecios || null,
    roughness: 0.6,
    metalness: 0.05,
    emissive: 0x3a3222,
    emissiveIntensity: 0.16,
  });

  const coloresCajetillas = [0xf2ead8, 0xc42b2b, 0x285f9e, 0xd9b23c, 0x2f7a52, 0x6f3b8f];
  const matsCajetillas = coloresCajetillas.map((color) => {
    const c = new THREE.Color(color);
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.55,
      metalness: 0.08,
      emissive: c.clone().multiplyScalar(0.22),
      emissiveIntensity: 0.22,
    });
  });
  const matCajetillaBanda = new THREE.MeshStandardMaterial({
    color: 0xf6edd6,
    roughness: 0.6,
    metalness: 0.06,
    emissive: 0x3a2f1a,
    emissiveIntensity: 0.22,
  });
  const matCajetillaSello = new THREE.MeshStandardMaterial({
    color: 0x1b1a1e,
    roughness: 0.55,
    metalness: 0.15,
    emissive: 0x0a0a0c,
    emissiveIntensity: 0.15,
  });

  // --- Estructura principal (mismas dimensiones y origen que la versión previa)
  agregarMalla(grupo, new THREE.BoxGeometry(0.86, 0.12, 0.26), matOscuro, 'maquina_zocalo', [0, 0.06, -0.03]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.9, 0.025, 0.29), matMetalOscuro, 'maquina_zocalo_moldura', [0, 0.1325, -0.015]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.9, 1.73, 0.27), matGranate, 'maquina_cuerpo', [0, 0.985, -0.025]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.92, 0.034, 0.305), matOscuro, 'maquina_techo', [0, 1.867, -0.018]);

  // Filetes dorados verticales en el frontal del cuerpo
  agregarMalla(grupo, new THREE.BoxGeometry(0.012, 1.7, 0.008), matDorado, 'maquina_filete_izquierdo', [-0.432, 0.985, 0.112]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.012, 1.7, 0.008), matDorado, 'maquina_filete_derecho', [0.432, 0.985, 0.112]);

  // --- Rótulo superior
  agregarMalla(grupo, new THREE.BoxGeometry(0.82, 0.14, 0.04), matRotulo, 'maquina_franja_rotulo', [0, 1.755, 0.13]);
  if (texturaLetrero) {
    agregarMalla(grupo, new THREE.PlaneGeometry(0.8, 0.122), matLetrero, 'maquina_rotulo_texto', [0, 1.755, 0.1508]);
  }
  agregarMalla(grupo, new THREE.BoxGeometry(0.72, 0.008, 0.006), matDorado, 'maquina_rotulo_acento', [0, 1.689, 0.151]);

  // --- Escaparate: marco, trasera iluminada, luces, estantes y cristal
  agregarMalla(grupo, new THREE.BoxGeometry(0.66, 0.04, 0.048), matOscuro, 'maquina_marco_superior', [-0.08, 1.64, 0.134]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.66, 0.04, 0.048), matOscuro, 'maquina_marco_inferior', [-0.08, 0.56, 0.134]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.04, 1.12, 0.048), matOscuro, 'maquina_marco_izquierdo', [-0.39, 1.1, 0.134]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.04, 1.12, 0.048), matOscuro, 'maquina_marco_derecho', [0.23, 1.1, 0.134]);

  agregarMalla(grupo, new THREE.BoxGeometry(0.59, 0.006, 0.008), matDorado, 'maquina_filete_escaparate_superior', [-0.08, 1.617, 0.156]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.59, 0.006, 0.008), matDorado, 'maquina_filete_escaparate_inferior', [-0.08, 0.583, 0.156]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.006, 1.04, 0.008), matDorado, 'maquina_filete_escaparate_izquierdo', [-0.367, 1.1, 0.156]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.006, 1.04, 0.008), matDorado, 'maquina_filete_escaparate_derecho', [0.207, 1.1, 0.156]);

  agregarMalla(grupo, new THREE.BoxGeometry(0.58, 1.04, 0.012), matExpositorFondo, 'maquina_expositor_fondo', [-0.08, 1.1, 0.12]);

  agregarMalla(grupo, new THREE.BoxGeometry(0.54, 0.008, 0.008), matLuz, 'maquina_luz_superior', [-0.08, 1.601, 0.148]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.008, 0.98, 0.008), matLuz, 'maquina_luz_izquierda', [-0.363, 1.1, 0.133]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.008, 0.98, 0.008), matLuz, 'maquina_luz_derecha', [0.203, 1.1, 0.133]);

  agregarMalla(grupo, new THREE.BoxGeometry(0.58, 1.04, 0.006), matCristal, 'maquina_cristal_escaparate', [-0.08, 1.1, 0.161]);

  const alturasEstantes = [0.7, 1.06, 1.42];
  const geometriaEstante = new THREE.BoxGeometry(0.56, 0.012, 0.034);
  const geometriaRiel = new THREE.BoxGeometry(0.56, 0.02, 0.006);
  alturasEstantes.forEach((y, indice) => {
    agregarMalla(grupo, geometriaEstante, matEstante, `maquina_estante_${indice + 1}`, [-0.08, y, 0.133]);
    agregarMalla(grupo, geometriaRiel, matPrecios, `maquina_riel_precios_${indice + 1}`, [-0.08, y + 0.002, 0.151]);
  });

  // 3 filas x 6 columnas de cajetillas (caja + banda + sello)
  const geometriaCajetilla = new THREE.BoxGeometry(0.07, 0.09, 0.02);
  const geometriaBandaCajetilla = new THREE.BoxGeometry(0.07, 0.015, 0.003);
  const geometriaSelloCajetilla = new THREE.BoxGeometry(0.036, 0.026, 0.003);
  const desplazamientosX = [-0.25, -0.15, -0.05, 0.05, 0.15, 0.25];
  for (let fila = 0; fila < 3; fila++) {
    for (let columna = 0; columna < 6; columna++) {
      const x = -0.08 + desplazamientosX[columna];
      const y = alturasEstantes[fila] + 0.051;
      const material = matsCajetillas[(fila * 2 + columna) % matsCajetillas.length];
      const id = `f${fila + 1}_c${columna + 1}`;
      agregarMalla(grupo, geometriaCajetilla, material, `maquina_cajetilla_${id}`, [x, y, 0.139]);
      agregarMalla(grupo, geometriaBandaCajetilla, matCajetillaBanda, `maquina_cajetilla_banda_${id}`, [x, y + 0.028, 0.150]);
      agregarMalla(grupo, geometriaSelloCajetilla, matCajetillaSello, `maquina_cajetilla_sello_${id}`, [x, y - 0.012, 0.150]);
    }
  }

  // --- Panel de control (lateral derecho)
  agregarMalla(grupo, new THREE.BoxGeometry(0.14, 0.92, 0.034), matOscuro, 'maquina_panel_control', [0.345, 1.22, 0.125]);

  // Monedero
  agregarMalla(grupo, new THREE.BoxGeometry(0.105, 0.2, 0.012), matMetal, 'maquina_monedero_placa', [0.345, 1.52, 0.146]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.034, 0.07, 0.006), matMetalOscuro, 'maquina_monedero_marco_ranura', [0.345, 1.548, 0.153]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.01, 0.05, 0.008), matRanura, 'maquina_monedero_ranura', [0.345, 1.548, 0.154]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.036, 0.012, 0.006), matDisplay, 'maquina_monedero_indicador', [0.345, 1.455, 0.153]);

  // Visor de precio / crédito
  agregarMalla(grupo, new THREE.BoxGeometry(0.1, 0.055, 0.008), matMetalOscuro, 'maquina_display_marco', [0.345, 1.365, 0.143]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.082, 0.038, 0.006), matDisplay, 'maquina_display_lcd', [0.345, 1.365, 0.146]);

  // Botones de selección (6)
  agregarMalla(grupo, new THREE.BoxGeometry(0.1, 0.25, 0.006), matMetalOscuro, 'maquina_botones_placa', [0.345, 1.16, 0.143]);
  const geometriaBoton = new THREE.CylinderGeometry(0.014, 0.014, 0.014, 14);
  const posicionesBotones = [
    [0.315, 1.255],
    [0.375, 1.255],
    [0.315, 1.16],
    [0.375, 1.16],
    [0.315, 1.065],
    [0.375, 1.065],
  ];
  posicionesBotones.forEach(([x, y], indice) => {
    const boton = agregarMalla(
      grupo,
      geometriaBoton,
      indice % 2 === 0 ? matDorado : matBotonRojo,
      `maquina_boton_${indice + 1}`,
      [x, y, 0.15]
    );
    boton.rotation.x = Math.PI / 2;
  });

  // Devolución de monedas y cerradura
  agregarMalla(grupo, new THREE.BoxGeometry(0.09, 0.085, 0.01), matMetal, 'maquina_devolucion_marco', [0.345, 0.9, 0.146]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.06, 0.035, 0.01), matRanura, 'maquina_devolucion_boca', [0.345, 0.905, 0.151]);
  const cerradura = agregarMalla(grupo, new THREE.CylinderGeometry(0.012, 0.012, 0.012, 14), matMetal, 'maquina_cerradura', [0.345, 0.805, 0.146]);
  cerradura.rotation.x = Math.PI / 2;
  agregarMalla(grupo, new THREE.BoxGeometry(0.005, 0.016, 0.006), matRanura, 'maquina_cerradura_ranura', [0.345, 0.805, 0.1515]);

  // Bandeja de recogida inferior
  agregarMalla(grupo, new THREE.BoxGeometry(0.46, 0.19, 0.028), matMetalOscuro, 'maquina_bandeja_marco', [-0.08, 0.315, 0.123]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.38, 0.105, 0.014), matRanura, 'maquina_bandeja_boca', [-0.08, 0.292, 0.135]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.24, 0.018, 0.022), matMetal, 'maquina_bandeja_tirador', [-0.08, 0.385, 0.144]);
  agregarMalla(grupo, new THREE.BoxGeometry(0.4, 0.014, 0.028), matMetal, 'maquina_bandeja_labio', [-0.08, 0.232, 0.142]);

  // Rejilla de ventilación inferior derecha
  for (let i = 0; i < 5; i++) {
    agregarMalla(
      grupo,
      new THREE.BoxGeometry(0.1, 0.012, 0.008),
      matRanura,
      `maquina_ventilacion_${i + 1}`,
      [0.345, 0.25 + i * 0.032, 0.1135]
    );
  }

  return grupo;
}

// ---------------------------------------------------------------------------
// Jarra de cerveza (pinta de cristal con asa en +X, ~0.21 de alto)
// ---------------------------------------------------------------------------

export function crearJarraCerveza(opciones = {}) {
  const llena = opciones.llena !== false;
  const grupo = new THREE.Group();
  grupo.name = 'JarraCerveza';

  const matCristal = crearMaterialCristal(0.24, 0xe4f5ff);
  const matAsa = new THREE.MeshStandardMaterial({
    color: 0xd8efff,
    roughness: 0.06,
    metalness: 0.05,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x22323d,
    emissiveIntensity: 0.18,
  });

  // Cuerpo de cristal: base gruesa, pared troncocónica, labio redondeado
  agregarMalla(
    grupo,
    lathe(
      [
        [0.000, 0.000],
        [0.040, 0.000],
        [0.0475, 0.0015],
        [0.0498, 0.006],
        [0.0500, 0.012],
        [0.0510, 0.040],
        [0.0525, 0.080],
        [0.0540, 0.120],
        [0.0555, 0.160],
        [0.0570, 0.198],
        [0.0575, 0.206],
        [0.0575, 0.2095],
        [0.0565, 0.2105],
        [0.0542, 0.2095],
        [0.0540, 0.206],
        [0.0538, 0.198],
        [0.0523, 0.160],
        [0.0507, 0.120],
        [0.0492, 0.080],
        [0.0477, 0.040],
        [0.0472, 0.031],
        [0.0430, 0.0285],
        [0.0280, 0.0275],
        [0.000, 0.028],
      ],
      30
    ),
    matCristal,
    'jarra_vidrio',
    [0, 0, 0]
  );

  // Asa robusta en el lateral +X
  const arcoAsa = Math.PI * 1.25;
  const asa = agregarMalla(
    grupo,
    new THREE.TorusGeometry(0.043, 0.0095, 12, 30, arcoAsa),
    matAsa,
    'jarra_asa',
    [0.059, 0.115, 0]
  );
  asa.rotation.z = -arcoAsa / 2;

  if (llena) {
    // Cerveza ámbar con degradado y brillo propio
    const matCerveza = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.2,
      metalness: 0.03,
      emissive: 0x9a5200,
      emissiveIntensity: 0.32,
    });
    const geoCerveza = lathe(
      [
        [0.000, 0.0285],
        [0.020, 0.028],
        [0.038, 0.0288],
        [0.0445, 0.0315],
        [0.0466, 0.040],
        [0.0481, 0.080],
        [0.0496, 0.120],
        [0.0511, 0.160],
        [0.0517, 0.172],
        [0.0450, 0.1732],
        [0.0250, 0.1728],
        [0.000, 0.173],
      ],
      28
    );
    aplicarDegradadoAltura(geoCerveza, 0.028, 0.173, 0xb5650c, 0xe39a17, 0xf6c03c);
    agregarMalla(grupo, geoCerveza, matCerveza, 'jarra_cerveza', [0, 0, 0]);

    const matEspuma = crearMaterialEspuma();
    const matBurbuja = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      roughness: 0.82,
      metalness: 0,
      emissive: 0xfff0d0,
      emissiveIntensity: 0.22,
    });
    const geoEsfera = new THREE.SphereGeometry(1, 14, 10);

    // Corona de espuma
    const corona = agregarMalla(grupo, geoEsfera, matEspuma, 'jarra_espuma_corona', [0, 0.197, 0]);
    corona.scale.set(0.055, 0.026, 0.055);

    // Espuma desbordando el borde
    const desbordes = [
      { x: 0.029, y: 0.2085, z: 0.039, r: 0.015 },
      { x: -0.03, y: 0.207, z: 0.036, r: 0.0135 },
      { x: -0.049, y: 0.205, z: -0.008, r: 0.0125 },
      { x: 0.032, y: 0.207, z: -0.036, r: 0.013 },
      { x: 0.004, y: 0.209, z: 0.049, r: 0.012 },
    ];
    desbordes.forEach((b, indice) => {
      const malla = agregarMalla(grupo, geoEsfera, matEspuma, `jarra_espuma_desborde_${indice + 1}`, [b.x, b.y, b.z]);
      malla.scale.set(b.r, b.r * 0.88, b.r);
    });

    // Gota de espuma escurriendo por el frontal
    const gotaDesborde = agregarMalla(grupo, geoEsfera, matEspuma, 'jarra_espuma_escurre', [0.0329, 0.194, 0.047]);
    gotaDesborde.scale.set(0.0075, 0.016, 0.006);
    gotaDesborde.rotation.y = 0.61;

    // Burbujas sobre la espuma
    const burbujas = [
      { x: 0.026, y: 0.2185, z: 0.024, r: 0.0068 },
      { x: -0.014, y: 0.2205, z: 0.026, r: 0.006 },
      { x: 0.002, y: 0.22, z: -0.03, r: 0.0065 },
    ];
    burbujas.forEach((b, indice) => {
      const malla = agregarMalla(grupo, geoEsfera, matBurbuja, `jarra_espuma_burbuja_${indice + 1}`, [b.x, b.y, b.z]);
      malla.scale.setScalar(b.r);
    });

    // Gotas de condensación sobre el cristal
    const matGota = new THREE.MeshStandardMaterial({
      color: 0xffe2a0,
      roughness: 0.05,
      metalness: 0.08,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      emissive: 0xd28a1e,
      emissiveIntensity: 0.35,
    });
    const gotas = [
      { angulo: -0.38, y: 0.15, radio: 0.0551, sx: 0.0042, sy: 0.0072, sz: 0.0026 },
      { angulo: 0.3, y: 0.108, radio: 0.0535, sx: 0.0038, sy: 0.0065, sz: 0.0024 },
      { angulo: 0.95, y: 0.176, radio: 0.0561, sx: 0.004, sy: 0.0068, sz: 0.0024 },
    ];
    gotas.forEach((g, indice) => {
      const dist = g.radio + 0.0006;
      const x = Math.sin(g.angulo) * dist;
      const z = Math.cos(g.angulo) * dist;
      const malla = agregarMalla(grupo, geoEsfera, matGota, `jarra_gota_${indice + 1}`, [x, g.y, z]);
      malla.scale.set(g.sx, g.sy, g.sz);
      malla.rotation.y = g.angulo;
    });
  }

  return grupo;
}

// ---------------------------------------------------------------------------
// Copa de vino (~0.18 de alto, boca Ø 0.075)
// ---------------------------------------------------------------------------

export function crearCopaVino(opciones = {}) {
  const llena = opciones.llena !== false;
  const tinto = opciones.tinto !== undefined ? opciones.tinto : 0x6b1020;
  const grupo = new THREE.Group();
  grupo.name = 'CopaVino';

  const matCristal = crearMaterialCristal(0.26, 0xe8f4ff);

  // Copa completa: pie, tallo, cáliz exterior e interior
  agregarMalla(
    grupo,
    lathe(
      [
        [0.000, 0.000],
        [0.028, 0.000],
        [0.033, 0.0025],
        [0.034, 0.005],
        [0.025, 0.0075],
        [0.011, 0.010],
        [0.005, 0.014],
        [0.0042, 0.022],
        [0.0038, 0.040],
        [0.0038, 0.060],
        [0.0045, 0.074],
        [0.009, 0.084],
        [0.018, 0.093],
        [0.028, 0.105],
        [0.0355, 0.120],
        [0.0395, 0.136],
        [0.0398, 0.148],
        [0.038, 0.163],
        [0.037, 0.175],
        [0.0375, 0.180],
        [0.0362, 0.180],
        [0.0357, 0.175],
        [0.0367, 0.163],
        [0.0384, 0.148],
        [0.0381, 0.137],
        [0.0342, 0.122],
        [0.0268, 0.108],
        [0.0172, 0.097],
        [0.008, 0.091],
        [0.000, 0.0915],
      ],
      30
    ),
    matCristal,
    'copa_vino_cristal',
    [0, 0, 0]
  );

  // Brillo del borde
  const borde = agregarMalla(
    grupo,
    new THREE.TorusGeometry(0.0376, 0.0009, 6, 30),
    matBordeCristal(),
    'copa_vino_borde',
    [0, 0.1802, 0]
  );
  borde.rotation.x = Math.PI / 2;

  if (llena) {
    const cTinto = new THREE.Color(tinto);
    const cOscuro = cTinto.clone().multiplyScalar(0.45);
    const cClaro = cTinto.clone().lerp(new THREE.Color(0xffffff), 0.25);
    const geoCopa = lathe(
      [
        [0.000, 0.0918],
        [0.0075, 0.0915],
        [0.016, 0.0968],
        [0.0255, 0.1075],
        [0.0328, 0.122],
        [0.0358, 0.133],
        [0.036, 0.134],
        [0.028, 0.1338],
        [0.014, 0.1339],
        [0.000, 0.134],
      ],
      26
    );
    aplicarDegradadoAltura(geoCopa, 0.0915, 0.134, cOscuro, cTinto, cClaro);
    const matVino = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.07,
      metalness: 0.06,
      emissive: cTinto.clone().multiplyScalar(0.5),
      emissiveIntensity: 0.35,
    });
    agregarMalla(grupo, geoCopa, matVino, 'copa_vino_tinto', [0, 0, 0]);
  }

  return grupo;
}

function matBordeCristal() {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.05,
    metalness: 0.1,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
    emissive: 0x8fa8b8,
    emissiveIntensity: 0.22,
  });
}

// ---------------------------------------------------------------------------
// Botellín de cerveza de 0.33 l (~0.24 de alto, Ø 0.062)
// ---------------------------------------------------------------------------

export function crearBotellin() {
  const grupo = new THREE.Group();
  grupo.name = 'Botellin';

  const matVidrio = new THREE.MeshStandardMaterial({
    color: 0x5a3410,
    roughness: 0.08,
    metalness: 0.15,
    emissive: 0x5a3410,
    emissiveIntensity: 0.16,
  });

  // Vidrio: base, cuerpo, hombro estilizado, cuello largo y labio
  agregarMalla(
    grupo,
    lathe(
      [
        [0.000, 0.000],
        [0.022, 0.000],
        [0.029, 0.002],
        [0.031, 0.007],
        [0.031, 0.122],
        [0.0305, 0.132],
        [0.029, 0.143],
        [0.0255, 0.155],
        [0.021, 0.166],
        [0.017, 0.176],
        [0.014, 0.186],
        [0.0128, 0.198],
        [0.0123, 0.218],
        [0.0128, 0.226],
        [0.0148, 0.2295],
        [0.015, 0.233],
        [0.014, 0.2345],
        [0.0118, 0.233],
        [0.0105, 0.226],
        [0.000, 0.226],
      ],
      24
    ),
    matVidrio,
    'botellin_vidrio',
    [0, 0, 0]
  );

  // Reflejo longitudinal
  agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0323, 0.0323, 0.114, 8, 1, true, -0.95, 0.42),
    crearMaterialBrillo(0.15),
    'botellin_brillo',
    [0, 0.064, 0]
  );

  // Etiqueta clara con textura procedural
  const etiquetaHex = 0xf1e3c2;
  const bandaHex = mezclarHex(etiquetaHex, 0x241408, 0.72);
  const textura = crearTexturaEtiqueta({
    fondo: etiquetaHex,
    banda: bandaHex,
    acento: 0xc9a24a,
    titulo: 'BORDATXO',
    subtitulo: 'CERVEZA ARTESANA',
    pie: 'BOTELLÍN · 33 cl',
    inicial: 'B',
    ancho: 512,
    alto: 308,
  });
  const matEtiqueta = new THREE.MeshStandardMaterial({
    color: textura ? 0xffffff : etiquetaHex,
    map: textura || null,
    roughness: 0.82,
    metalness: 0.03,
    emissive: 0x2a2118,
    emissiveIntensity: 0.08,
  });
  const etiqueta = agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0316, 0.0316, 0.062, 24, 1, true),
    matEtiqueta,
    'botellin_etiqueta',
    [0, 0.075, 0]
  );
  etiqueta.rotation.y = Math.PI;
  if (textura) {
    textura.repeat.set(2, 1);
    textura.offset.x = -0.5;
  }

  const matBanda = new THREE.MeshStandardMaterial({
    color: 0xd2ab55,
    roughness: 0.34,
    metalness: 0.55,
  });
  agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0321, 0.0321, 0.005, 24, 1, true),
    matBanda,
    'botellin_banda_superior',
    [0, 0.1035, 0]
  );
  agregarMalla(
    grupo,
    new THREE.CylinderGeometry(0.0321, 0.0321, 0.005, 24, 1, true),
    matBanda,
    'botellin_banda_inferior',
    [0, 0.0465, 0]
  );

  // Cápsula y aro corona
  const matTapon = new THREE.MeshStandardMaterial({
    color: 0xc9a24a,
    roughness: 0.28,
    metalness: 0.72,
    emissive: 0x2a1c08,
    emissiveIntensity: 0.15,
  });
  agregarMalla(
    grupo,
    lathe(
      [
        [0.0158, 0.2265],
        [0.0162, 0.23],
        [0.016, 0.234],
        [0.0152, 0.2375],
        [0.0128, 0.2396],
        [0.007, 0.2402],
        [0.000, 0.2402],
      ],
      20
    ),
    matTapon,
    'botellin_capsula',
    [0, 0, 0]
  );
  const aro = agregarMalla(
    grupo,
    new THREE.TorusGeometry(0.0159, 0.0012, 8, 20),
    matTapon,
    'botellin_capsula_aro',
    [0, 0.2285, 0]
  );
  aro.rotation.x = Math.PI / 2;

  return grupo;
}

// ---------------------------------------------------------------------------
// Copa de cerveza tipo tulipa (~0.19 de alto, boca Ø 0.08)
// ---------------------------------------------------------------------------

export function crearCopaCerveza(opciones = {}) {
  const llena = opciones.llena !== false;
  const grupo = new THREE.Group();
  grupo.name = 'CopaCerveza';

  const matCristal = crearMaterialCristal(0.24, 0xe6f4ff);

  // Copa tulipa: pie, tallo, cáliz redondeado y boca ligeramente cerrada
  agregarMalla(
    grupo,
    lathe(
      [
        [0.000, 0.000],
        [0.028, 0.000],
        [0.0335, 0.0025],
        [0.0345, 0.005],
        [0.026, 0.008],
        [0.012, 0.011],
        [0.0055, 0.016],
        [0.0045, 0.028],
        [0.0042, 0.045],
        [0.0045, 0.056],
        [0.0075, 0.064],
        [0.015, 0.072],
        [0.026, 0.082],
        [0.036, 0.096],
        [0.042, 0.114],
        [0.0442, 0.132],
        [0.0438, 0.15],
        [0.0418, 0.17],
        [0.0402, 0.185],
        [0.04, 0.19],
        [0.0386, 0.19],
        [0.0388, 0.185],
        [0.0403, 0.17],
        [0.0422, 0.152],
        [0.0426, 0.133],
        [0.0405, 0.116],
        [0.0347, 0.099],
        [0.025, 0.086],
        [0.014, 0.078],
        [0.005, 0.07],
        [0.000, 0.066],
      ],
      30
    ),
    matCristal,
    'copa_cerveza_cristal',
    [0, 0, 0]
  );

  const borde = agregarMalla(
    grupo,
    new THREE.TorusGeometry(0.0393, 0.0009, 6, 30),
    matBordeCristal(),
    'copa_cerveza_borde',
    [0, 0.1901, 0]
  );
  borde.rotation.x = Math.PI / 2;

  if (llena) {
    // Cerveza dorada con degradado
    const matCerveza = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.2,
      metalness: 0.03,
      emissive: 0x9a5c00,
      emissiveIntensity: 0.22,
    });
    const geoCerveza = lathe(
      [
        [0.000, 0.0665],
        [0.0045, 0.0702],
        [0.0135, 0.0782],
        [0.0243, 0.0867],
        [0.034, 0.0995],
        [0.0397, 0.1165],
        [0.0418, 0.134],
        [0.0414, 0.149],
        [0.0408, 0.158],
        [0.036, 0.1586],
        [0.02, 0.1582],
        [0.000, 0.1586],
      ],
      28
    );
    aplicarDegradadoAltura(geoCerveza, 0.066, 0.158, 0xc47a0e, 0xeaa81e, 0xf7c94a);
    agregarMalla(grupo, geoCerveza, matCerveza, 'copa_cerveza_cerveza', [0, 0, 0]);

    const matEspuma = crearMaterialEspuma();
    const geoEsfera = new THREE.SphereGeometry(1, 14, 10);

    const baseEspuma = agregarMalla(grupo, geoEsfera, matEspuma, 'copa_cerveza_espuma_base', [0, 0.1625, 0]);
    baseEspuma.scale.set(0.041, 0.024, 0.041);

    const burbujas = [
      { x: 0.008, y: 0.183, z: 0.022, r: 0.011 },
      { x: -0.018, y: 0.181, z: 0.016, r: 0.0105 },
      { x: -0.016, y: 0.181, z: -0.02, r: 0.0105 },
      { x: 0.019, y: 0.181, z: -0.014, r: 0.0105 },
    ];
    burbujas.forEach((b, indice) => {
      const malla = agregarMalla(grupo, geoEsfera, matEspuma, `copa_cerveza_espuma_${indice + 1}`, [b.x, b.y, b.z]);
      malla.scale.set(b.r, b.r * 0.9, b.r);
    });
  }

  return grupo;
}



