import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Utilidades internas: todas las mallas reciben nombre y sombras.
// ---------------------------------------------------------------------------
const EJE_Y = new THREE.Vector3(0, 1, 0);

function crearMalla(geometria, material, nombre) {
  const malla = new THREE.Mesh(geometria, material);
  malla.name = nombre;
  malla.castShadow = true;
  malla.receiveShadow = true;
  return malla;
}

function agregarCaja(padre, nombre, ancho, alto, fondo, x, y, z, material) {
  const malla = crearMalla(new THREE.BoxGeometry(ancho, alto, fondo), material, nombre);
  malla.position.set(x, y, z);
  padre.add(malla);
  return malla;
}

function agregarCilindro(padre, nombre, radio, largo, x, y, z, material, eje = 'y', segmentos = 16) {
  const malla = crearMalla(new THREE.CylinderGeometry(radio, radio, largo, segmentos), material, nombre);
  malla.position.set(x, y, z);
  if (eje === 'x') malla.rotation.z = Math.PI / 2;
  else if (eje === 'z') malla.rotation.x = Math.PI / 2;
  padre.add(malla);
  return malla;
}

function agregarEsfera(padre, nombre, radio, x, y, z, material) {
  const malla = crearMalla(new THREE.SphereGeometry(radio, 12, 8), material, nombre);
  malla.position.set(x, y, z);
  padre.add(malla);
  return malla;
}

function agregarTubo(padre, nombre, desde, hasta, radio, material, segmentos = 14) {
  const direccion = new THREE.Vector3().subVectors(hasta, desde);
  const largo = direccion.length();
  const malla = crearMalla(new THREE.CylinderGeometry(radio, radio, largo, segmentos), material, nombre);
  malla.position.copy(desde).addScaledVector(direccion, 0.5);
  malla.quaternion.setFromUnitVectors(EJE_Y, direccion.normalize());
  padre.add(malla);
  return malla;
}

// Pata cilíndrica inclinada cuyo extremo inferior queda exactamente a y = 0.
function agregarPataCilindrica(padre, nombre, pieX, pieZ, radio, extremoSuperior, material, segmentos = 14) {
  const pie = new THREE.Vector3(pieX, 0, pieZ);
  const direccion = new THREE.Vector3();
  for (let i = 0; i < 4; i++) {
    direccion.subVectors(extremoSuperior, pie).normalize();
    const seno = Math.sqrt(Math.max(0, 1 - direccion.y * direccion.y));
    pie.set(pieX, radio * seno, pieZ);
  }
  return agregarTubo(padre, nombre, pie, extremoSuperior, radio, material, segmentos);
}

// Pata de sección rectangular inclinada; su arista inferior apoyada queda a y = 0.
function agregarPataCaja(padre, nombre, pieX, pieZ, ancho, fondo, extremoSuperior, material) {
  const pie = new THREE.Vector3(pieX, 0, pieZ);
  const direccion = new THREE.Vector3();
  const giro = new THREE.Quaternion();
  const ejeX = new THREE.Vector3();
  const ejeZ = new THREE.Vector3();
  for (let i = 0; i < 4; i++) {
    direccion.subVectors(extremoSuperior, pie).normalize();
    giro.setFromUnitVectors(EJE_Y, direccion);
    ejeX.set(1, 0, 0).applyQuaternion(giro);
    ejeZ.set(0, 0, 1).applyQuaternion(giro);
    const apoyo = (ancho / 2) * Math.abs(ejeX.y) + (fondo / 2) * Math.abs(ejeZ.y);
    pie.set(pieX, apoyo, pieZ);
  }
  direccion.subVectors(extremoSuperior, pie);
  const largo = direccion.length();
  const malla = crearMalla(new THREE.BoxGeometry(ancho, largo, fondo), material, nombre);
  malla.position.copy(pie).addScaledVector(direccion, 0.5);
  malla.quaternion.setFromUnitVectors(EJE_Y, direccion.normalize());
  padre.add(malla);
  return malla;
}

// ---------------------------------------------------------------------------
// Utilidades añadidas: perfiles torneados, barras, topes y materiales.
// ---------------------------------------------------------------------------
// Centro de la cara inferior de una pata cilíndrica inclinada (su arista toca y = 0).
function pieApoyadoCilindrico(pieX, pieZ, radio, extremoSuperior) {
  const pie = new THREE.Vector3(pieX, 0, pieZ);
  const direccion = new THREE.Vector3();
  for (let i = 0; i < 4; i++) {
    direccion.subVectors(extremoSuperior, pie).normalize();
    const seno = Math.sqrt(Math.max(0, 1 - direccion.y * direccion.y));
    pie.set(pieX, radio * seno, pieZ);
  }
  return pie;
}

// Regatón o casquillo que envuelve el extremo inferior de una pata.
function agregarRegaton(padre, nombre, pie, extremoSuperior, radio, largo, material) {
  const direccion = new THREE.Vector3().subVectors(extremoSuperior, pie).normalize();
  const inicio = pie.clone().addScaledVector(direccion, -0.0005);
  const fin = pie.clone().addScaledVector(direccion, largo);
  return agregarTubo(padre, nombre, inicio, fin, radio, material, 12);
}

// Barra prismática orientada entre dos puntos (el centro de la cara inferior en `desde`).
function agregarBarraEntre(padre, nombre, desde, hasta, ancho, fondo, material) {
  const direccion = new THREE.Vector3().subVectors(hasta, desde);
  const largo = direccion.length();
  const malla = crearMalla(new THREE.BoxGeometry(ancho, largo, fondo), material, nombre);
  malla.position.copy(desde).addScaledVector(direccion, 0.5);
  malla.quaternion.setFromUnitVectors(EJE_Y, direccion.clone().normalize());
  padre.add(malla);
  return malla;
}

function agregarLathe(padre, nombre, perfil, material, segmentos = 24, x = 0, y = 0, z = 0) {
  const puntos = perfil.map(([radio, altura]) => new THREE.Vector2(radio, altura));
  const malla = crearMalla(new THREE.LatheGeometry(puntos, segmentos), material, nombre);
  malla.position.set(x, y, z);
  padre.add(malla);
  return malla;
}

function agregarToro(padre, nombre, radio, radioTubo, x, y, z, material, eje = 'y', segTubo = 8, segRadiales = 24, arco = Math.PI * 2) {
  const malla = crearMalla(new THREE.TorusGeometry(radio, radioTubo, segTubo, segRadiales, arco), material, nombre);
  malla.position.set(x, y, z);
  if (eje === 'y') malla.rotation.x = Math.PI / 2;
  else if (eje === 'x') malla.rotation.y = Math.PI / 2;
  padre.add(malla);
  return malla;
}

function crearFormaRectangularRedondeada(ancho, fondo, radio) {
  const forma = new THREE.Shape();
  const x0 = -ancho / 2;
  const y0 = -fondo / 2;
  const r = Math.min(radio, ancho / 2, fondo / 2);
  forma.moveTo(x0 + r, y0);
  forma.lineTo(x0 + ancho - r, y0);
  forma.quadraticCurveTo(x0 + ancho, y0, x0 + ancho, y0 + r);
  forma.lineTo(x0 + ancho, y0 + fondo - r);
  forma.quadraticCurveTo(x0 + ancho, y0 + fondo, x0 + ancho - r, y0 + fondo);
  forma.lineTo(x0 + r, y0 + fondo);
  forma.quadraticCurveTo(x0, y0 + fondo, x0, y0 + fondo - r);
  forma.lineTo(x0, y0 + r);
  forma.quadraticCurveTo(x0, y0, x0 + r, y0);
  return forma;
}

// Losa de planta rectangular redondeada y canto biselado; la cara superior queda en y = ySuperior.
function agregarLosaRedondeada(padre, nombre, ancho, fondo, espesor, radioEsquina, ySuperior, material, bisel = 0.004, curva = 6) {
  const anchoForma = Math.max(0.002, ancho - 2 * bisel);
  const fondoForma = Math.max(0.002, fondo - 2 * bisel);
  const radioForma = Math.max(0.001, radioEsquina - bisel);
  const profundidad = Math.max(0.001, espesor - 2 * bisel);
  const forma = crearFormaRectangularRedondeada(anchoForma, fondoForma, radioForma);
  const geometria = new THREE.ExtrudeGeometry(forma, {
    depth: profundidad,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: bisel,
    bevelSize: bisel,
    bevelSegments: 2,
    curveSegments: curva,
  });
  geometria.rotateX(-Math.PI / 2);
  geometria.translate(0, ySuperior - (profundidad + bisel), 0);
  const malla = crearMalla(geometria, material, nombre);
  padre.add(malla);
  return malla;
}

// --- Materiales compartidos (una sola instancia por clave) y texturas procedurales ---
const CACHE_MATERIALES = new Map();
const CACHE_TEXTURAS = new Map();

function mat(clave, opciones) {
  if (!CACHE_MATERIALES.has(clave)) CACHE_MATERIALES.set(clave, new THREE.MeshStandardMaterial(opciones));
  return CACHE_MATERIALES.get(clave);
}

function aleatorioSemilla(semilla) {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

function texturaProcedural(clave, ancho, alto, dibujar, repeticionesU = 1, repeticionesV = 1) {
  if (CACHE_TEXTURAS.has(clave)) return CACHE_TEXTURAS.get(clave);
  let textura = null;
  try {
    if (typeof document !== 'undefined') {
      const lienzo = document.createElement('canvas');
      lienzo.width = ancho;
      lienzo.height = alto;
      const ctx = lienzo.getContext('2d');
      if (ctx) {
        dibujar(ctx, ancho, alto);
        textura = new THREE.CanvasTexture(lienzo);
        textura.colorSpace = THREE.SRGBColorSpace;
        textura.wrapS = THREE.RepeatWrapping;
        textura.wrapT = THREE.RepeatWrapping;
        textura.repeat.set(repeticionesU, repeticionesV);
        textura.anisotropy = 4;
        textura.needsUpdate = true;
      }
    }
  } catch (error) {
    textura = null;
  }
  CACHE_TEXTURAS.set(clave, textura);
  return textura;
}

function texturaMaderaProcedural(clave, colorBase, colorVeta, repeticionesU = 2, repeticionesV = 2) {
  return texturaProcedural(clave, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = colorBase;
    ctx.fillRect(0, 0, w, h);
    const rnd = aleatorioSemilla(7919 + clave.length * 131);
    for (let i = 0; i < 44; i++) {
      const y = rnd() * h;
      const fase = rnd() * Math.PI * 2;
      const amplitud = 0.8 + rnd() * 2.6;
      ctx.strokeStyle = colorVeta;
      ctx.globalAlpha = 0.08 + rnd() * 0.20;
      ctx.lineWidth = 0.6 + rnd() * 1.8;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const yy = y + Math.sin(x * 0.045 + fase) * amplitud;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = 0.10 + rnd() * 0.12;
      ctx.strokeStyle = colorVeta;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 4, 1.2 + rnd() * 1.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, repeticionesU, repeticionesV);
}

function texturaMoteadaProcedural(clave, colorBase, colorMancha, manchas = 90, opacidad = 0.12) {
  return texturaProcedural(clave, 128, 128, (ctx, w, h) => {
    ctx.fillStyle = colorBase;
    ctx.fillRect(0, 0, w, h);
    const rnd = aleatorioSemilla(104729 + clave.length * 53);
    for (let i = 0; i < manchas; i++) {
      ctx.globalAlpha = opacidad * (0.4 + rnd() * 0.9);
      ctx.fillStyle = colorMancha;
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, 3 + rnd() * 20, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 240; i++) {
      ctx.globalAlpha = 0.05 + rnd() * 0.08;
      ctx.fillStyle = rnd() > 0.5 ? '#ffffff' : '#000000';
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
  }, 1, 1);
}

function matBarro() {
  const tex = texturaMoteadaProcedural('barro.moteado', '#b4673f', '#8f4a2a', 90, 0.14);
  return mat('terracota.barro', { color: tex ? 0xffffff : 0xb4673f, map: tex, roughness: 0.88, metalness: 0.0 });
}
function matTierra() {
  return mat('terracota.tierra', { color: 0x3a2a1e, roughness: 0.96, metalness: 0.0 });
}
function matHoja(nombre) {
  if (nombre === 'oscura') return mat('follaje.oscuro', { color: 0x2f5a33, roughness: 0.82, metalness: 0.0, flatShading: true });
  if (nombre === 'clara') return mat('follaje.claro', { color: 0x5c9647, roughness: 0.78, metalness: 0.0, flatShading: true });
  return mat('follaje.medio', { color: 0x3f7a3f, roughness: 0.80, metalness: 0.0, flatShading: true });
}

// ---------------------------------------------------------------------------
// 1. Silla apilable de terraza (0.50 ancho x 0.52 fondo x 0.80 alto)
//    Tubo de aluminio + asiento y respaldo de plástico negro.
//    Frente hacia +Z; asiento a y = 0.45.
// ---------------------------------------------------------------------------
export function crearSillaTerraza() {
  const silla = new THREE.Group();
  silla.name = 'silla_terraza';

  const aluminio = mat('silla.aluminio', { color: 0xc9ced4, metalness: 0.62, roughness: 0.30 });
  const aluminioSatinado = mat('silla.aluminioSatinado', { color: 0xb3bbc4, metalness: 0.58, roughness: 0.38 });
  const plasticoNegro = mat('silla.plasticoNegro', { color: 0x1b1d20, metalness: 0.06, roughness: 0.54 });
  const plasticoLaminas = mat('silla.plasticoLaminas', { color: 0x24272b, metalness: 0.05, roughness: 0.46 });
  const goma = mat('silla.goma', { color: 0x141517, metalness: 0.0, roughness: 0.92 });
  const acero = mat('silla.acero', { color: 0x7a828a, metalness: 0.82, roughness: 0.34 });

  const rTubo = 0.015;
  const rCodo = 0.0155;
  const xBrazo = 0.234;
  const yBrazo = 0.64;
  const zFrente = 0.246;
  const zAtras = -0.218;

  const lados = [
    { signo: -1, sufijo: 'izq' },
    { signo: 1, sufijo: 'der' },
  ];

  for (const { signo, sufijo } of lados) {
    const extremoDelantero = new THREE.Vector3(signo * xBrazo, yBrazo, zFrente);
    const extremoTrasero = new THREE.Vector3(signo * xBrazo, yBrazo, zAtras);

    // Patas de tubo de aluminio, ligeramente abiertas, con regatón de goma en el apoyo.
    const pieDelantero = pieApoyadoCilindrico(signo * 0.214, 0.213, rTubo, extremoDelantero);
    agregarTubo(silla, `silla_pata_delantera_${sufijo}`, pieDelantero, extremoDelantero, rTubo, aluminio, 14);
    agregarRegaton(silla, `silla_regaton_delantero_${sufijo}`, pieDelantero, extremoDelantero, 0.0185, 0.037, goma);

    const pieTrasero = pieApoyadoCilindrico(signo * 0.212, -0.226, rTubo, extremoTrasero);
    agregarTubo(silla, `silla_pata_trasera_${sufijo}`, pieTrasero, extremoTrasero, rTubo, aluminio, 14);
    agregarRegaton(silla, `silla_regaton_trasero_${sufijo}`, pieTrasero, extremoTrasero, 0.0185, 0.037, goma);

    // Brazo horizontal con codos redondeados y remaches exteriores.
    agregarCilindro(silla, `silla_brazo_${sufijo}`, rTubo, zFrente - zAtras, signo * xBrazo, yBrazo, (zFrente + zAtras) / 2, aluminio, 'z', 16);
    agregarEsfera(silla, `silla_brazo_codo_delantero_${sufijo}`, rCodo, extremoDelantero.x, extremoDelantero.y, extremoDelantero.z, aluminio);
    agregarEsfera(silla, `silla_brazo_codo_trasero_${sufijo}`, rCodo, extremoTrasero.x, extremoTrasero.y, extremoTrasero.z, aluminio);
    agregarCilindro(silla, `silla_tornillo_brazo_delantero_${sufijo}`, 0.0065, 0.009, signo * (xBrazo + rCodo - 0.001), yBrazo, zFrente, acero, 'x', 8);
    agregarCilindro(silla, `silla_tornillo_brazo_trasero_${sufijo}`, 0.0065, 0.009, signo * (xBrazo + rCodo - 0.001), yBrazo, zAtras, acero, 'x', 8);

    // Montante que prolonga el tubo trasero por encima del brazo para sujetar el respaldo.
    const remate = new THREE.Vector3(signo * xBrazo, 0.784, -0.246);
    agregarTubo(silla, `silla_respaldo_montante_${sufijo}`, extremoTrasero, remate, rTubo, aluminio, 14);
    agregarEsfera(silla, `silla_respaldo_remate_${sufijo}`, rCodo, remate.x, remate.y, remate.z, aluminio);
    agregarCilindro(silla, `silla_tornillo_montante_${sufijo}`, 0.006, 0.008, signo * (xBrazo + rTubo - 0.001), 0.746, -0.2386, acero, 'x', 8);
  }

  // Bastidor de aluminio bajo el asiento.
  agregarCilindro(silla, 'silla_bastidor_travesano_delantero', 0.011, 0.46, 0, 0.395, 0.2334, aluminioSatinado, 'x', 14);
  agregarCilindro(silla, 'silla_bastidor_travesano_trasero', 0.011, 0.46, 0, 0.395, -0.2211, aluminioSatinado, 'x', 14);
  agregarCilindro(silla, 'silla_bastidor_larguero_izq', 0.011, 0.441, -0.18, 0.407, 0.0065, aluminioSatinado, 'z', 14);
  agregarCilindro(silla, 'silla_bastidor_larguero_der', 0.011, 0.441, 0.18, 0.407, 0.0065, aluminioSatinado, 'z', 14);
  agregarCilindro(silla, 'silla_refuerzo_izq', 0.008, 0.44, -0.10, 0.399, 0.006, aluminioSatinado, 'z', 10);
  agregarCilindro(silla, 'silla_refuerzo_der', 0.008, 0.44, 0.10, 0.399, 0.006, aluminioSatinado, 'z', 10);

  // Asiento: bandeja estructural + 3 láminas con ligera concavidad; cara superior a y = 0.45.
  agregarCaja(silla, 'silla_asiento_base', 0.432, 0.020, 0.392, 0, 0.428, -0.004, plasticoNegro);
  const laminas = [
    { nombre: 'delantera', z: 0.133, y: 0.444, giro: -0.055 },
    { nombre: 'central', z: 0.0, y: 0.444, giro: 0 },
    { nombre: 'trasera', z: -0.133, y: 0.444, giro: 0.055 },
  ];
  for (const { nombre, z, y, giro } of laminas) {
    const lamina = agregarCaja(silla, `silla_asiento_lamina_${nombre}`, 0.436, 0.012, 0.118, 0, y, z, plasticoLaminas);
    lamina.rotation.x = giro;
  }
  agregarCilindro(silla, 'silla_asiento_borde_delantero', 0.0165, 0.436, 0, 0.4335, 0.194, plasticoLaminas, 'x', 16);

  // Respaldo de plástico negro, ligeramente reclinado, con borde superior redondeado.
  const respaldo = new THREE.Group();
  respaldo.name = 'silla_respaldo_grupo';
  respaldo.position.set(0, 0.6349, -0.226);
  respaldo.rotation.x = -0.13;
  silla.add(respaldo);
  agregarCaja(respaldo, 'silla_respaldo', 0.43, 0.30, 0.032, 0, 0, 0, plasticoNegro);
  agregarCilindro(respaldo, 'silla_respaldo_borde_superior', 0.016, 0.43, 0, 0.15, 0, plasticoLaminas, 'x', 16);
  agregarCilindro(respaldo, 'silla_respaldo_tornillo_izq', 0.007, 0.008, -0.15, -0.10, -0.017, acero, 'z', 8);
  agregarCilindro(respaldo, 'silla_respaldo_tornillo_der', 0.007, 0.008, 0.15, -0.10, -0.017, acero, 'z', 8);

  return silla;
}

// ---------------------------------------------------------------------------
// 2. Mesa cuadrada de terraza (tablero 0.72 x 0.72, altura 0.73)
//    Tablero gris grafito con canto redondeado + bastidor y patas de metal oscuro.
// ---------------------------------------------------------------------------
export function crearMesaTerraza() {
  const mesa = new THREE.Group();
  mesa.name = 'mesa_terraza';

  const tablero = mat('mesa.tablero', { color: 0x383b40, metalness: 0.28, roughness: 0.48 });
  const metalOscuro = mat('mesa.metalOscuro', { color: 0x202327, metalness: 0.55, roughness: 0.42 });
  const metalMarco = mat('mesa.metalMarco', { color: 0x2b2f35, metalness: 0.50, roughness: 0.46 });
  const casquillo = mat('mesa.casquillo', { color: 0x4a5058, metalness: 0.72, roughness: 0.34 });
  const tuerca = mat('mesa.tuerca', { color: 0x7b838b, metalness: 0.85, roughness: 0.28 });
  const goma = mat('mesa.goma', { color: 0x111214, metalness: 0.0, roughness: 0.90 });

  // Tablero de 0.72 x 0.72 con esquinas y canto redondeados; cara superior a y = 0.73.
  agregarLosaRedondeada(mesa, 'mesa_tablero', 0.72, 0.72, 0.03, 0.045, 0.73, tablero, 0.005, 6);

  // Bastidor perimetral bajo el tablero (cara superior a y = 0.70).
  agregarCaja(mesa, 'mesa_bastidor_delantero', 0.62, 0.042, 0.02, 0, 0.679, 0.30, metalOscuro);
  agregarCaja(mesa, 'mesa_bastidor_trasero', 0.62, 0.042, 0.02, 0, 0.679, -0.30, metalOscuro);
  agregarCaja(mesa, 'mesa_bastidor_izquierdo', 0.02, 0.042, 0.62, -0.30, 0.679, 0, metalOscuro);
  agregarCaja(mesa, 'mesa_bastidor_derecho', 0.02, 0.042, 0.62, 0.30, 0.679, 0, metalOscuro);
  agregarCaja(mesa, 'mesa_bastidor_travesano_central', 0.58, 0.036, 0.02, 0, 0.682, 0, metalMarco);

  // Refuerzos longitudinales bajo el tablero.
  agregarCaja(mesa, 'mesa_refuerzo_longitudinal_izq', 0.02, 0.018, 0.60, -0.11, 0.691, 0, metalMarco);
  agregarCaja(mesa, 'mesa_refuerzo_longitudinal_der', 0.02, 0.018, 0.60, 0.11, 0.691, 0, metalMarco);

  const esquinas = [
    { sx: -1, sz: 1, nombre: 'delantera_izq' },
    { sx: 1, sz: 1, nombre: 'delantera_der' },
    { sx: -1, sz: -1, nombre: 'trasera_izq' },
    { sx: 1, sz: -1, nombre: 'trasera_der' },
  ];
  const alturaPata = 0.668;

  for (const { sx, sz, nombre } of esquinas) {
    // Patas de metal oscuro, de y = 0.032 a y = 0.70.
    agregarCaja(mesa, `mesa_pata_${nombre}`, 0.034, alturaPata, 0.034, sx * 0.30, 0.032 + alturaPata / 2, sz * 0.30, metalOscuro);
    // Casquillo metálico y taco nivelador de goma en el apoyo.
    agregarCilindro(mesa, `mesa_casquillo_${nombre}`, 0.0215, 0.024, sx * 0.30, 0.022, sz * 0.30, casquillo, 'y', 14);
    agregarCilindro(mesa, `mesa_taco_${nombre}`, 0.0245, 0.012, sx * 0.30, 0.006, sz * 0.30, goma, 'y', 14);
    // Tuercas hexagonales en el bastidor, sobre cada pata.
    agregarCilindro(mesa, `mesa_tuerca_frontal_${nombre}`, 0.014, 0.009, sx * 0.30, 0.679, sz * 0.314, tuerca, 'z', 6);
    agregarCilindro(mesa, `mesa_tuerca_lateral_${nombre}`, 0.014, 0.009, sx * 0.314, 0.679, sz * 0.30, tuerca, 'x', 6);
  }

  return mesa;
}

// ---------------------------------------------------------------------------
// 3. Taburete alto de madera (asiento 0.36 x 0.36 a y = 0.72)
//    Cuatro patas oscuras ligeramente abiertas, travesaños y reposapiés.
// ---------------------------------------------------------------------------
export function crearTabureteAlto() {
  const taburete = new THREE.Group();
  taburete.name = 'taburete_alto';

  const texAsiento = texturaMaderaProcedural('madera.asiento', '#6a4527', '#3d2412', 2.4, 2.4);
  const texOscura = texturaMaderaProcedural('madera.oscura', '#3c2819', '#1f120a', 2.2, 2.2);
  const maderaAsiento = mat('taburete.maderaAsiento', { color: texAsiento ? 0xffffff : 0x5b3a23, map: texAsiento, roughness: 0.58, metalness: 0.0 });
  const maderaOscura = mat('taburete.maderaOscura', { color: texOscura ? 0xffffff : 0x38251a, map: texOscura, roughness: 0.68, metalness: 0.0 });
  const maderaClara = mat('taburete.maderaClara', { color: 0x7a5333, roughness: 0.62, metalness: 0.0 });
  const goma = mat('taburete.goma', { color: 0x121213, roughness: 0.92, metalness: 0.0 });
  const banda = mat('taburete.banda', { color: 0x7d7a74, roughness: 0.38, metalness: 0.72 });
  const tornillo = mat('taburete.tornillo', { color: 0x4d4a45, roughness: 0.40, metalness: 0.80 });

  // Asiento de 0.36 x 0.36 con cantos y esquinas redondeados; cara superior a y = 0.72.
  agregarLosaRedondeada(taburete, 'taburete_asiento', 0.36, 0.36, 0.06, 0.035, 0.72, maderaAsiento, 0.006, 6);

  // Bastidor de madera oscura bajo el asiento.
  agregarCaja(taburete, 'taburete_bastidor_delantero', 0.30, 0.045, 0.028, 0, 0.6375, 0.132, maderaOscura);
  agregarCaja(taburete, 'taburete_bastidor_trasero', 0.30, 0.045, 0.028, 0, 0.6375, -0.132, maderaOscura);
  agregarCaja(taburete, 'taburete_bastidor_izquierdo', 0.028, 0.045, 0.30, -0.132, 0.6375, 0, maderaOscura);
  agregarCaja(taburete, 'taburete_bastidor_derecho', 0.028, 0.045, 0.30, 0.132, 0.6375, 0, maderaOscura);

  const esquinas = [
    { sx: -1, sz: 1, nombre: 'delantera_izq' },
    { sx: 1, sz: 1, nombre: 'delantera_der' },
    { sx: -1, sz: -1, nombre: 'trasera_izq' },
    { sx: 1, sz: -1, nombre: 'trasera_der' },
  ];

  for (const { sx, sz, nombre } of esquinas) {
    // Tope de goma en el apoyo y pata de sección cuadrada que nace dentro del tope.
    agregarCilindro(taburete, `taburete_tope_${nombre}`, 0.028, 0.016, sx * 0.176, 0.008, sz * 0.176, goma, 'y', 14);
    agregarBarraEntre(
      taburete, `taburete_pata_${nombre}`,
      new THREE.Vector3(sx * 0.176, 0.012, sz * 0.176),
      new THREE.Vector3(sx * 0.132, 0.655, sz * 0.132),
      0.042, 0.042, maderaOscura
    );
  }

  // Clavijas de ensamble en los faldones (dos por cara).
  for (const sx of [-1, 1]) {
    for (const x of [-0.105, 0.105]) {
      agregarCilindro(taburete, `taburete_clavija_faldon_${sx > 0 ? 'delantero' : 'trasero'}_${x > 0 ? 'der' : 'izq'}`, 0.0065, 0.008, x, 0.6375, sx * 0.149, maderaClara, 'z', 8);
    }
    for (const z of [-0.105, 0.105]) {
      agregarCilindro(taburete, `taburete_clavija_faldon_${sx > 0 ? 'derecho' : 'izquierdo'}_${z > 0 ? 'delantero' : 'trasero'}`, 0.0065, 0.008, sx * 0.149, 0.6375, z, maderaClara, 'x', 8);
    }
  }

  // Travesaños a media altura (y = 0.30), formando un reposapiés cuadrado.
  const yTravesano = 0.30;
  const xTravesano = 0.156;
  agregarCaja(taburete, 'taburete_travesano_delantero', 0.31, 0.035, 0.03, 0, yTravesano, xTravesano, maderaOscura);
  agregarCaja(taburete, 'taburete_travesano_trasero', 0.31, 0.035, 0.03, 0, yTravesano, -xTravesano, maderaOscura);
  agregarCaja(taburete, 'taburete_travesano_izquierdo', 0.03, 0.035, 0.31, -xTravesano, yTravesano, 0, maderaOscura);
  agregarCaja(taburete, 'taburete_travesano_derecho', 0.03, 0.035, 0.31, xTravesano, yTravesano, 0, maderaOscura);

  // Banda metálica antidesgaste y tornillos sobre el travesaño delantero.
  agregarCaja(taburete, 'taburete_banda_reposapies', 0.24, 0.006, 0.034, 0, 0.3225, xTravesano, banda);
  agregarCilindro(taburete, 'taburete_tornillo_banda_izq', 0.005, 0.006, -0.095, 0.326, xTravesano, tornillo, 'y', 8);
  agregarCilindro(taburete, 'taburete_tornillo_banda_der', 0.005, 0.006, 0.095, 0.326, xTravesano, tornillo, 'y', 8);

  // Clavijas de los travesaños delantero y trasero.
  for (const sz of [-1, 1]) {
    for (const x of [-0.10, 0.10]) {
      agregarCilindro(taburete, `taburete_clavija_travesano_${sz > 0 ? 'del' : 'tra'}_${x > 0 ? 'der' : 'izq'}`, 0.006, 0.008, x, yTravesano, sz * 0.174, maderaClara, 'z', 8);
    }
  }

  return taburete;
}

// ---------------------------------------------------------------------------
// 4. Sombrilla de terraza (base Ø 0.45, mástil 2.36, toldo Ø 2.20)
//    Toldo cónico de 8 paños alternos crema/terracota; apta sobre mesa.
// ---------------------------------------------------------------------------
function crearGeometriaPanoToldo(a0, a1, radio, yApex, yBorde, caida = 0.028) {
  const anillos = [0.22, 0.45, 0.68, 0.86, 1.0];
  const columnas = 4;
  const posiciones = [0, yApex, 0];
  const indices = [];
  for (let i = 0; i < anillos.length; i++) {
    const v = anillos[i];
    const r = radio * v;
    const yLinea = yApex + (yBorde - yApex) * v;
    for (let j = 0; j <= columnas; j++) {
      const u = j / columnas;
      const angulo = a0 + (a1 - a0) * u;
      const caidaLocal = caida * Math.sin(Math.PI * u) * Math.pow(v, 1.15);
      posiciones.push(Math.cos(angulo) * r, yLinea - caidaLocal, Math.sin(angulo) * r);
    }
  }
  const idx = (i, j) => 1 + i * (columnas + 1) + j;
  for (let j = 0; j < columnas; j++) indices.push(0, idx(0, j + 1), idx(0, j));
  for (let i = 0; i < anillos.length - 1; i++) {
    for (let j = 0; j < columnas; j++) {
      const a = idx(i, j);
      const b = idx(i, j + 1);
      const c = idx(i + 1, j);
      const d = idx(i + 1, j + 1);
      indices.push(a, b, c, b, d, c);
    }
  }
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute('position', new THREE.Float32BufferAttribute(posiciones, 3));
  geometria.setIndex(indices);
  geometria.computeVertexNormals();
  return geometria;
}

export function crearSombrilla() {
  const sombrilla = new THREE.Group();
  sombrilla.name = 'sombrilla';

  const texHormigon = texturaMoteadaProcedural('hormigon.moteado', '#8e908d', '#6f736f', 110, 0.16);
  const hormigon = mat('sombrilla.hormigon', { color: texHormigon ? 0xffffff : 0x8d8f8c, map: texHormigon, roughness: 0.92, metalness: 0.0 });
  const aceroOscuro = mat('sombrilla.aceroOscuro', { color: 0x262a2f, roughness: 0.45, metalness: 0.65 });
  const varilla = mat('sombrilla.varilla', { color: 0x3a4048, roughness: 0.40, metalness: 0.70 });
  const mastil = mat('sombrilla.mastil', { color: 0xb9c0c7, roughness: 0.32, metalness: 0.65 });
  const lonaCrema = mat('sombrilla.lonaCrema', { color: 0xefe2c6, roughness: 0.86, metalness: 0.0, side: THREE.DoubleSide });
  const lonaTerracota = mat('sombrilla.lonaTerracota', { color: 0xb85c3c, roughness: 0.84, metalness: 0.0, side: THREE.DoubleSide });
  const remate = mat('sombrilla.remate', { color: 0x6e4a2c, roughness: 0.60, metalness: 0.10 });

  // Base lastrada de hormigón Ø 0.45 y 0.08 de alto.
  agregarLathe(sombrilla, 'sombrilla_base_lastrada', [
    [0.0, 0.0], [0.21, 0.0], [0.225, 0.012], [0.225, 0.058], [0.212, 0.075], [0.19, 0.08], [0.0, 0.08],
  ], hormigon, 24);

  // Brida y casquillo metálico con dos palancas de apriete.
  agregarCilindro(sombrilla, 'sombrilla_brida_base', 0.095, 0.012, 0, 0.086, 0, aceroOscuro, 'y', 20);
  agregarCilindro(sombrilla, 'sombrilla_casquillo_base', 0.062, 0.075, 0, 0.118, 0, aceroOscuro, 'y', 18);
  agregarCilindro(sombrilla, 'sombrilla_palanca_izq', 0.01, 0.045, -0.07, 0.128, 0, aceroOscuro, 'x', 10);
  agregarCilindro(sombrilla, 'sombrilla_palanca_der', 0.01, 0.045, 0.07, 0.128, 0, aceroOscuro, 'x', 10);

  // Mástil hasta y = 2.36, con abrazadera de unión.
  agregarCilindro(sombrilla, 'sombrilla_mastil', 0.022, 2.27, 0, 1.225, 0, mastil, 'y', 16);
  agregarCilindro(sombrilla, 'sombrilla_abrazadera_mastil', 0.027, 0.05, 0, 1.2, 0, aceroOscuro, 'y', 14);

  // Cabezal superior y corredera de las varillas.
  agregarCilindro(sombrilla, 'sombrilla_cabezal', 0.05, 0.06, 0, 2.35, 0, aceroOscuro, 'y', 18);
  agregarCilindro(sombrilla, 'sombrilla_corredera', 0.052, 0.08, 0, 1.62, 0, aceroOscuro, 'y', 18);

  // Varillas radiales y varillas de apertura, 8 cada una.
  const yCabezal = 2.35;
  const yBorde = 2.046;
  for (let k = 0; k < 8; k++) {
    const angulo = (k * Math.PI) / 4;
    const cos = Math.cos(angulo);
    const sen = Math.sin(angulo);
    agregarTubo(
      sombrilla, `sombrilla_varilla_${k + 1}`,
      new THREE.Vector3(cos * 0.048, yCabezal, sen * 0.048),
      new THREE.Vector3(cos * 1.098, yBorde, sen * 1.098),
      0.009, varilla, 8
    );
    agregarTubo(
      sombrilla, `sombrilla_tirante_${k + 1}`,
      new THREE.Vector3(cos * 0.05, 1.62, sen * 0.05),
      new THREE.Vector3(cos * 0.573, 2.196, sen * 0.573),
      0.007, varilla, 8
    );
  }

  // Toldo de 8 paños alternos, punta a y = 2.40 y borde a y ≈ 2.05.
  for (let k = 0; k < 8; k++) {
    const a0 = (k * Math.PI) / 4;
    const a1 = ((k + 1) * Math.PI) / 4;
    const geometria = crearGeometriaPanoToldo(a0, a1, 1.1, 2.4, 2.05, 0.028);
    const pano = crearMalla(geometria, k % 2 === 0 ? lonaCrema : lonaTerracota, `sombrilla_pano_${k + 1}`);
    sombrilla.add(pano);
  }

  // Remate torneado sobre la punta del toldo.
  agregarLathe(sombrilla, 'sombrilla_remate', [
    [0.0, 2.352], [0.03, 2.36], [0.045, 2.385], [0.04, 2.398], [0.024, 2.41],
    [0.022, 2.425], [0.034, 2.44], [0.03, 2.455], [0.0, 2.46],
  ], remate, 16);

  return sombrilla;
}

// ---------------------------------------------------------------------------
// 5. Maceta de terracota (Ø 0.40, alto 0.42) con arbusto low-poly hasta y ≈ 0.95
// ---------------------------------------------------------------------------
export function crearMaceta() {
  const maceta = new THREE.Group();
  maceta.name = 'maceta';

  const barro = matBarro();
  const barroOscuro = mat('terracota.barroOscuro', { color: 0x8a4a2b, roughness: 0.92, metalness: 0.0 });
  const tierra = matTierra();
  const tallo = mat('maceta.tallo', { color: 0x4d5a2c, roughness: 0.80, metalness: 0.0 });
  const hojaOscura = matHoja('oscura');
  const hojaMedia = matHoja('media');
  const hojaClara = matHoja('clara');

  // Cuerpo troncocónico de terracota con labio reforzado; borde superior a y = 0.42.
  agregarLathe(maceta, 'maceta_cuerpo', [
    [0.0, 0.0], [0.128, 0.0], [0.142, 0.012], [0.155, 0.04], [0.181, 0.30], [0.188, 0.335],
    [0.196, 0.352], [0.2, 0.362], [0.2, 0.42], [0.188, 0.42], [0.181, 0.408],
  ], barro, 24);
  agregarToro(maceta, 'maceta_moldura', 0.186, 0.007, 0, 0.338, 0, barroOscuro, 'y', 6, 24);
  agregarCilindro(maceta, 'maceta_tierra', 0.188, 0.026, 0, 0.394, 0, tierra, 'y', 20);

  // Tallos que sostienen el follaje.
  const destinosTallos = [
    [0.0, 0.70, 0.0],
    [0.055, 0.66, 0.045],
    [-0.06, 0.65, -0.035],
  ];
  destinosTallos.forEach(([x, y, z], i) => {
    agregarTubo(
      maceta, `maceta_tallo_${i + 1}`,
      new THREE.Vector3(x * 0.3, 0.39, z * 0.3),
      new THREE.Vector3(x, y, z),
      0.011, tallo, 8
    );
  });

  // Mata de follaje: esferas icosaédricas facetadas superpuestas.
  const mata = [
    { x: 0.0, y: 0.785, z: 0.0, r: 0.165, sx: 1.05, sy: 1.0, sz: 1.05, m: hojaMedia },
    { x: -0.105, y: 0.665, z: 0.035, r: 0.135, sx: 1.0, sy: 0.95, sz: 1.0, m: hojaOscura },
    { x: 0.115, y: 0.675, z: -0.02, r: 0.14, sx: 1.0, sy: 1.0, sz: 0.95, m: hojaMedia },
    { x: 0.02, y: 0.645, z: 0.105, r: 0.125, sx: 1.0, sy: 0.92, sz: 1.0, m: hojaClara },
    { x: -0.035, y: 0.655, z: -0.11, r: 0.13, sx: 1.0, sy: 0.95, sz: 0.95, m: hojaMedia },
    { x: -0.075, y: 0.755, z: -0.03, r: 0.115, sx: 1.0, sy: 1.0, sz: 1.0, m: hojaClara },
    { x: 0.07, y: 0.765, z: 0.055, r: 0.11, sx: 0.95, sy: 1.0, sz: 1.0, m: hojaOscura },
  ];
  mata.forEach(({ x, y, z, r, sx, sy, sz, m }, i) => {
    const malla = crearMalla(new THREE.IcosahedronGeometry(r, 1), m, `maceta_follaje_${i + 1}`);
    malla.position.set(x, y, z);
    malla.scale.set(sx, sy, sz);
    malla.rotation.set(0.3 * i, 0.7 * i, 0.2 * i);
    maceta.add(malla);
  });

  // Hojas sueltas en el contorno para romper la silueta redondeada.
  const hojas = [
    [0.25, 0.66, 1.0], [0.92, 0.74, 0.95], [1.55, 0.62, 1.05], [2.2, 0.78, 0.9],
    [2.85, 0.68, 1.0], [3.5, 0.83, 0.95], [4.2, 0.7, 1.05], [5.0, 0.76, 0.92],
  ];
  hojas.forEach(([angulo, y, escala], i) => {
    const geometria = new THREE.OctahedronGeometry(1, 0);
    geometria.scale(0.052, 0.014, 0.115);
    const hoja = crearMalla(geometria, i % 2 === 0 ? hojaMedia : hojaClara, `maceta_hoja_${i + 1}`);
    hoja.position.set(Math.cos(angulo) * 0.235, y, Math.sin(angulo) * 0.235);
    hoja.rotation.order = 'YXZ';
    hoja.rotation.y = Math.PI / 2 - angulo;
    hoja.rotation.x = -0.42 - (i % 2) * 0.12;
    hoja.scale.setScalar(escala);
    maceta.add(hoja);
  });

  return maceta;
}

// ---------------------------------------------------------------------------
// 6. Jardinera rectangular (0.90 x 0.32 x 0.45) de terracota con seto recortado
// ---------------------------------------------------------------------------
export function crearMacetaRectangular() {
  const jardinera = new THREE.Group();
  jardinera.name = 'maceta_rectangular';

  const barro = matBarro();
  const barroOscuro = mat('terracota.barroOscuro', { color: 0x8a4a2b, roughness: 0.92, metalness: 0.0 });
  const tierra = matTierra();
  const hojaOscura = matHoja('oscura');
  const hojaMedia = matHoja('media');
  const hojaClara = matHoja('clara');

  // Zócalo rehundido y cuerpo de la jardinera.
  agregarCaja(jardinera, 'jardinera_zocalo', 0.84, 0.03, 0.26, 0, 0.015, 0, barroOscuro);
  agregarCaja(jardinera, 'jardinera_cuerpo', 0.88, 0.39, 0.30, 0, 0.225, 0, barro);

  // Molduras y nervios decorativos en las caras largas.
  for (const sz of [-1, 1]) {
    const cara = sz > 0 ? 'delantera' : 'trasera';
    agregarCaja(jardinera, `jardinera_moldura_${cara}`, 0.895, 0.028, 0.012, 0, 0.39, sz * 0.152, barro);
    for (const x of [-0.24, 0, 0.24]) {
      const pos = x < 0 ? 'izq' : x > 0 ? 'der' : 'centro';
      agregarCaja(jardinera, `jardinera_nervio_${cara}_${pos}`, 0.028, 0.32, 0.014, x, 0.20, sz * 0.153, barro);
    }
  }

  // Boca: marco del labio superior (de y = 0.42 a y = 0.45) y tierra.
  agregarCaja(jardinera, 'jardinera_labio_delantero', 0.90, 0.03, 0.05, 0, 0.435, 0.135, barro);
  agregarCaja(jardinera, 'jardinera_labio_trasero', 0.90, 0.03, 0.05, 0, 0.435, -0.135, barro);
  agregarCaja(jardinera, 'jardinera_labio_izquierdo', 0.05, 0.03, 0.22, -0.425, 0.435, 0, barro);
  agregarCaja(jardinera, 'jardinera_labio_derecho', 0.05, 0.03, 0.22, 0.425, 0.435, 0, barro);
  agregarCaja(jardinera, 'jardinera_tierra', 0.80, 0.03, 0.22, 0, 0.417, 0, tierra);

  // Seto recortado: 5 volumétricas principales + 4 bultos superiores.
  const seto = [
    { x: -0.32, y: 0.62, z: 0.0, sx: 0.118, sy: 0.21, sz: 0.128, m: hojaMedia },
    { x: -0.16, y: 0.63, z: 0.005, sx: 0.12, sy: 0.215, sz: 0.13, m: hojaOscura },
    { x: 0.0, y: 0.64, z: 0.0, sx: 0.12, sy: 0.215, sz: 0.13, m: hojaMedia },
    { x: 0.16, y: 0.63, z: -0.005, sx: 0.12, sy: 0.21, sz: 0.128, m: hojaClara },
    { x: 0.32, y: 0.62, z: 0.0, sx: 0.118, sy: 0.205, sz: 0.126, m: hojaMedia },
    { x: -0.24, y: 0.72, z: 0.035, sx: 0.105, sy: 0.115, sz: 0.11, m: hojaClara },
    { x: -0.08, y: 0.74, z: -0.03, sx: 0.105, sy: 0.115, sz: 0.115, m: hojaOscura },
    { x: 0.08, y: 0.735, z: 0.03, sx: 0.105, sy: 0.12, sz: 0.115, m: hojaMedia },
    { x: 0.24, y: 0.72, z: -0.03, sx: 0.105, sy: 0.115, sz: 0.11, m: hojaClara },
  ];
  seto.forEach(({ x, y, z, sx, sy, sz, m }, i) => {
    const malla = crearMalla(new THREE.IcosahedronGeometry(1, 1), m, `jardinera_seto_${i + 1}`);
    malla.position.set(x, y, z);
    malla.scale.set(sx, sy, sz);
    malla.rotation.set(0.2 * i, 0.6 * i, 0.15 * i);
    jardinera.add(malla);
  });

  // Hojas sueltas que sobresalen del seto.
  const geometriaHoja = new THREE.OctahedronGeometry(1, 0);
  geometriaHoja.scale(0.05, 0.013, 0.105);
  const hojas = [
    [-0.36, 0.80, 0.04, Math.PI, 1.0],
    [-0.26, 0.80, 0.11, 2.2, 0.95],
    [0.0, 0.86, 0.08, 1.35, 1.0],
    [0.22, 0.81, 0.10, 0.9, 0.95],
    [0.36, 0.79, 0.0, 0.1, 1.0],
    [-0.14, 0.83, -0.10, -1.4, 0.92],
  ];
  hojas.forEach(([x, y, z, angulo, escala], i) => {
    const hoja = crearMalla(geometriaHoja, i % 2 === 0 ? hojaMedia : hojaClara, `jardinera_hoja_${i + 1}`);
    hoja.position.set(x, y, z);
    hoja.rotation.order = 'YXZ';
    hoja.rotation.y = Math.PI / 2 - angulo;
    hoja.rotation.x = -0.5;
    hoja.scale.setScalar(escala);
    jardinera.add(hoja);
  });

  return jardinera;
}

// ---------------------------------------------------------------------------
// 7. Banco de plaza (1.50 ancho, asiento a y = 0.45, respaldo hasta y ≈ 0.88)
//    Listones de madera + estructura de hierro fundido oscuro; frente hacia +Z.
// ---------------------------------------------------------------------------
export function crearBancoPlaza() {
  const banco = new THREE.Group();
  banco.name = 'banco_plaza';

  const texAsiento = texturaMaderaProcedural('banco.maderaAsiento', '#8a5a33', '#55321a', 3, 1.2);
  const texRespaldo = texturaMaderaProcedural('banco.maderaRespaldo', '#7b4f2d', '#472912', 3, 1.2);
  const maderaAsiento = mat('banco.maderaAsiento', { color: texAsiento ? 0xffffff : 0x8a5a33, map: texAsiento, roughness: 0.66, metalness: 0.0 });
  const maderaRespaldo = mat('banco.maderaRespaldo', { color: texRespaldo ? 0xffffff : 0x7b4f2d, map: texRespaldo, roughness: 0.70, metalness: 0.0 });
  const hierro = mat('banco.hierro', { color: 0x1e2124, metalness: 0.58, roughness: 0.56 });
  const hierroPulido = mat('banco.hierroPulido', { color: 0x2c3136, metalness: 0.62, roughness: 0.42 });
  const tornillo = mat('banco.tornillo', { color: 0x555a5f, metalness: 0.82, roughness: 0.34 });
  const goma = mat('banco.goma', { color: 0x121315, roughness: 0.92, metalness: 0.0 });

  const anchoTabla = 1.5;
  const inclinacionRespaldo = 0.19;

  // Asiento: 5 listones de 1.50 m; cara superior a y = 0.45.
  const zListones = [-0.196, -0.098, 0, 0.098, 0.196];
  zListones.forEach((z, i) => {
    agregarCaja(banco, `banco_asiento_liston_${i + 1}`, anchoTabla, 0.034, 0.086, 0, 0.433, z, maderaAsiento);
  });

  // Respaldo: 3 listones inclinados hacia atrás.
  const yRespaldo = 0.49;
  const zRespaldo = -0.2;
  const respaldo = new THREE.Group();
  respaldo.name = 'banco_respaldo_grupo';
  respaldo.position.set(0, yRespaldo, zRespaldo);
  respaldo.rotation.x = -inclinacionRespaldo;
  banco.add(respaldo);
  const alturasRespaldo = [0.085, 0.215, 0.345];
  alturasRespaldo.forEach((ly, i) => {
    agregarCaja(respaldo, `banco_respaldo_liston_${i + 1}`, anchoTabla, 0.094, 0.032, 0, ly, 0, maderaRespaldo);
  });

  // Bastidores laterales de hierro fundido (pata delantera, trasera, montante y brazo).
  const xLados = [
    { x: -0.64, sufijo: 'izq', signo: -1 },
    { x: 0.64, sufijo: 'der', signo: 1 },
  ];
  for (const { x, sufijo, signo } of xLados) {
    agregarTubo(banco, `banco_pata_delantera_${sufijo}`, new THREE.Vector3(x, 0.018, 0.238), new THREE.Vector3(x, 0.642, 0.222), 0.021, hierro, 12);
    agregarTubo(banco, `banco_pata_trasera_${sufijo}`, new THREE.Vector3(x, 0.018, -0.218), new THREE.Vector3(x, 0.44, -0.228), 0.022, hierro, 12);
    agregarTubo(banco, `banco_montante_respaldo_${sufijo}`, new THREE.Vector3(x, 0.44, -0.228), new THREE.Vector3(x, 0.858, -0.3084), 0.022, hierro, 12);

    agregarCilindro(banco, `banco_brazo_${sufijo}`, 0.023, 0.512, x, 0.655, -0.016, hierroPulido, 'z', 14);
    agregarEsfera(banco, `banco_brazo_remate_delantero_${sufijo}`, 0.032, x, 0.655, 0.238, hierroPulido);
    agregarEsfera(banco, `banco_brazo_union_trasera_${sufijo}`, 0.026, x, 0.655, -0.2693, hierro);
    agregarEsfera(banco, `banco_montante_remate_${sufijo}`, 0.024, x, 0.858, -0.3084, hierroPulido);

    agregarCaja(banco, `banco_larguero_${sufijo}`, 0.036, 0.028, 0.465, x, 0.402, -0.0175, hierro);
    agregarCilindro(banco, `banco_tope_delantero_${sufijo}`, 0.034, 0.022, x, 0.011, 0.238, goma, 'y', 14);
    agregarCilindro(banco, `banco_tope_trasero_${sufijo}`, 0.034, 0.022, x, 0.011, -0.218, goma, 'y', 14);

    // Pernos de los listones del respaldo sobre el montante.
    alturasRespaldo.forEach((ly, i) => {
      const yMundo = yRespaldo + ly * Math.cos(inclinacionRespaldo);
      const zMundo = -0.228 - Math.tan(inclinacionRespaldo) * (yMundo - 0.44);
      agregarCilindro(banco, `banco_tornillo_respaldo_${i + 1}_${sufijo}`, 0.008, 0.01, x + signo * 0.024, yMundo, zMundo, tornillo, 'x', 6);
    });
  }

  // Soporte central bajo el asiento.
  agregarCaja(banco, 'banco_larguero_central', 0.04, 0.028, 0.465, 0, 0.402, -0.0175, hierro);
  agregarTubo(banco, 'banco_pata_central', new THREE.Vector3(0, 0.018, -0.03), new THREE.Vector3(0, 0.398, -0.0175), 0.022, hierro, 12);
  agregarCilindro(banco, 'banco_tope_central', 0.034, 0.022, 0, 0.011, -0.03, goma, 'y', 14);

  return banco;
}

// ---------------------------------------------------------------------------
// 8. Farolillo de mesa (Ø 0.07, alto ≈ 0.12): cuerpo de cristal cálido emisivo
//    con base y tapa metálicas, llama interior y asa en arco.
// ---------------------------------------------------------------------------
export function crearFarolillo() {
  const farolillo = new THREE.Group();
  farolillo.name = 'farolillo';

  const laton = mat('farolillo.laton', { color: 0x4a3a26, metalness: 0.78, roughness: 0.38 });
  const latonClaro = mat('farolillo.latonClaro', { color: 0x8a6c3e, metalness: 0.80, roughness: 0.32 });
  const cristal = mat('farolillo.cristal', {
    color: 0xffd99a, emissive: 0xff9d3c, emissiveIntensity: 0.85, roughness: 0.22, metalness: 0.0,
    transparent: true, opacity: 0.62, depthWrite: false,
  });
  const llama = mat('farolillo.llama', { color: 0xfff2c0, emissive: 0xffc04d, emissiveIntensity: 2.4, roughness: 0.40, metalness: 0.0 });

  // Base metálica de 0.018 de alto (Ø 0.070).
  agregarLathe(farolillo, 'farolillo_base', [
    [0.0, 0.0], [0.032, 0.0], [0.035, 0.003], [0.035, 0.009], [0.031, 0.014], [0.03, 0.018], [0.0, 0.018],
  ], laton, 20);

  // Cuerpo de cristal cálido, ligeramente abombado (y = 0.018 a 0.090).
  agregarLathe(farolillo, 'farolillo_cristal', [
    [0.026, 0.018], [0.031, 0.028], [0.034, 0.048], [0.033, 0.068], [0.027, 0.084], [0.024, 0.09],
  ], cristal, 20);
  agregarToro(farolillo, 'farolillo_aro_inferior', 0.029, 0.0026, 0, 0.019, 0, latonClaro, 'y', 6, 20);

  // Llama interior emisiva.
  agregarLathe(farolillo, 'farolillo_llama', [
    [0.0, 0.032], [0.008, 0.04], [0.011, 0.052], [0.007, 0.064], [0.0, 0.076],
  ], llama, 10);

  // Tapa metálica superior (y = 0.090 a 0.101) y asa en arco hasta y ≈ 0.118.
  agregarLathe(farolillo, 'farolillo_tapa', [
    [0.024, 0.09], [0.032, 0.092], [0.034, 0.096], [0.028, 0.099], [0.014, 0.101], [0.0, 0.101],
  ], laton, 20);
  const asa = crearMalla(new THREE.TorusGeometry(0.014, 0.003, 8, 16, Math.PI), latonClaro, 'farolillo_asa');
  asa.position.set(0, 0.1, 0);
  farolillo.add(asa);

  return farolillo;
}

// ---------------------------------------------------------------------------
// 9. Mesa larga rústica de madera maciza (1.70 x 0.72, tablero a y = 0.76)
//    Tablero de 3 tablas gruesas con canto suavizado y juntas visibles, faldón
//    y patas con travesaños en los extremos, retranqueados ~0.12 m.
//    Eje largo en X; origen en el centro de la base (y = 0).
// ---------------------------------------------------------------------------
function matMaderaMesa(clave, colorBase, colorVeta, repeticiones, colorPlano, rugosidad) {
  const tex = texturaMaderaProcedural(clave, colorBase, colorVeta, repeticiones, 1);
  return mat(`${clave}.mat`, {
    color: tex ? 0xffffff : colorPlano,
    map: tex,
    roughness: rugosidad,
    metalness: 0.0,
  });
}

function maderaMesaClara() {
  return matMaderaMesa('terraza.mesa.vetaClara', '#a9723c', '#6b3d18', 3, 0x9c6534, 0.56);
}
function maderaMesaOscura() {
  return matMaderaMesa('terraza.mesa.vetaOscura', '#8a5526', '#4a270e', 3, 0x7d4c22, 0.62);
}
function maderaBancoClara() {
  return matMaderaMesa('terraza.banco.vetaClara', '#ab7440', '#6d3e19', 4, 0x9e6735, 0.55);
}
function maderaBancoOscura() {
  return matMaderaMesa('terraza.banco.vetaOscura', '#8a5526', '#4a270e', 4, 0x7d4c22, 0.62);
}

export function crearMesaLarga(ancho = 0.95) {
  const mesa = new THREE.Group();
  mesa.name = 'mesa_larga';

  const madera = maderaMesaClara();
  const maderaOscura = maderaMesaOscura();
  const clavo = mat('terraza.mesa.clavo', { color: 0x3a2a1b, roughness: 0.48, metalness: 0.55 });

  const largo = 1.70;
  ancho = Math.max(0.60, Math.min(1.30, ancho)); // ancho del tablero (eje Z local); por defecto 0.95 m
  const yTablero = 0.76;
  const espesorTablero = 0.065;
  const yBajoTablero = yTablero - espesorTablero; // 0.695
  const xPata = largo / 2 - 0.12; // 0.73, retranqueo de 0.12 m
  const zPata = ancho / 2 - 0.10; // patas retranqueadas 0.10 m de los cantos largos

  // Tablero de tablas de ~0.236 m con junta de 0.006 m; cara superior a y = 0.76.
  const nTablas = Math.max(3, Math.round((ancho + 0.006) / 0.242));
  const anchoTabla = (ancho - 0.006 * (nTablas - 1)) / nTablas;
  const paso = anchoTabla + 0.006;
  for (let i = 0; i < nTablas; i++) {
    const z = (i - (nTablas - 1) / 2) * paso;
    agregarLosaRedondeada(
      mesa, `mesa_larga_tabla_${i + 1}`, largo, anchoTabla, espesorTablero,
      0.012, yTablero, madera, 0.0035, 4
    ).position.z = z;
  }

  // Faldón perimetral bajo el tablero (de y = 0.613 a y = 0.693).
  const alturaFaldon = 0.08;
  const yFaldon = yBajoTablero - 0.002 - alturaFaldon / 2;
  const zFaldon = ancho / 2 - 0.05;
  agregarCaja(mesa, 'mesa_larga_faldon_delantero', 1.46, alturaFaldon, 0.03, 0, yFaldon, zFaldon, maderaOscura);
  agregarCaja(mesa, 'mesa_larga_faldon_trasero', 1.46, alturaFaldon, 0.03, 0, yFaldon, -zFaldon, maderaOscura);
  agregarCaja(mesa, 'mesa_larga_faldon_izquierdo', 0.03, alturaFaldon, ancho - 0.10, -xPata, yFaldon, 0, maderaOscura);
  agregarCaja(mesa, 'mesa_larga_faldon_derecho', 0.03, alturaFaldon, ancho - 0.10, xPata, yFaldon, 0, maderaOscura);

  // Patas robustas de sección rectangular en los extremos, de y = 0 a y = 0.693.
  const alturaPata = yBajoTablero - 0.002;
  const lados = [
    { sx: -1, sufijo: 'izq' },
    { sx: 1, sufijo: 'der' },
  ];
  for (const { sx, sufijo } of lados) {
    for (const sz of [-1, 1]) {
      agregarCaja(
        mesa, `mesa_larga_pata_${sufijo}_${sz > 0 ? 'delantera' : 'trasera'}`,
        0.095, alturaPata, 0.095, sx * xPata, alturaPata / 2, sz * zPata, maderaOscura
      );
    }
    // Travesaño transversal (tren) que arriostra las dos patas del extremo.
    agregarCaja(mesa, `mesa_larga_tren_${sufijo}`, 0.09, 0.09, zPata * 2, sx * xPata, 0.17, 0, maderaOscura);
  }

  // Larguero inferior que une ambos extremos.
  agregarCaja(mesa, 'mesa_larga_travesano_inferior', 1.46, 0.075, 0.07, 0, 0.17, 0, maderaOscura);

  // Clavijas de ensamble visibles en los faldones largos.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      agregarCilindro(
        mesa, `mesa_larga_clavija_${sx > 0 ? 'der' : 'izq'}_${sz > 0 ? 'delantera' : 'trasera'}`,
        0.011, 0.008, sx * 0.60, yFaldon, sz * (zFaldon + 0.016), clavo, 'z', 10
      );
    }
  }

  return mesa;
}

// ---------------------------------------------------------------------------
// 10. Banco largo rústico sin respaldo (1.70 x 0.30, asiento a y = 0.46)
//     Tablero grueso de 2 tablas con canto suavizado, faldón y patas con
//     travesaños en los extremos, retranqueados ~0.12 m.
//     Eje largo en X; origen en el centro de la base (y = 0).
// ---------------------------------------------------------------------------
export function crearBancoLargo() {
  const banco = new THREE.Group();
  banco.name = 'banco_largo';

  const madera = maderaBancoClara();
  const maderaOscura = maderaBancoOscura();

  const largo = 1.70;
  const fondo = 0.30;
  const yAsiento = 0.46;
  const espesorTablero = 0.055;
  const yBajoTablero = yAsiento - espesorTablero; // 0.405
  const xPata = largo / 2 - 0.12; // 0.73

  // Asiento: 2 tablas de 0.147 m con junta de 0.006 m; cara superior a y = 0.46.
  const anchoTabla = 0.147;
  const paso = anchoTabla + 0.006;
  [-paso / 2, paso / 2].forEach((z, i) => {
    agregarLosaRedondeada(
      banco, `banco_largo_tabla_${i + 1}`, largo, anchoTabla, espesorTablero,
      0.012, yAsiento, madera, 0.0035, 4
    );
  });

  // Faldón perimetral bajo el asiento (de y = 0.343 a y = 0.403).
  const alturaFaldon = 0.06;
  const yFaldon = yBajoTablero - 0.002 - alturaFaldon / 2;
  agregarCaja(banco, 'banco_largo_faldon_delantero', 1.44, alturaFaldon, 0.025, 0, yFaldon, 0.12, maderaOscura);
  agregarCaja(banco, 'banco_largo_faldon_trasero', 1.44, alturaFaldon, 0.025, 0, yFaldon, -0.12, maderaOscura);
  agregarCaja(banco, 'banco_largo_faldon_izquierdo', 0.025, alturaFaldon, 0.22, -xPata, yFaldon, 0, maderaOscura);
  agregarCaja(banco, 'banco_largo_faldon_derecho', 0.025, alturaFaldon, 0.22, xPata, yFaldon, 0, maderaOscura);

  // Patas de sección cuadrada en los extremos, de y = 0 a y = 0.403.
  const alturaPata = yBajoTablero - 0.002;
  for (const sx of [-1, 1]) {
    const sufijo = sx > 0 ? 'der' : 'izq';
    for (const sz of [-1, 1]) {
      agregarCaja(
        banco, `banco_largo_pata_${sufijo}_${sz > 0 ? 'delantera' : 'trasera'}`,
        0.075, alturaPata, 0.075, sx * xPata, alturaPata / 2, sz * 0.10, maderaOscura
      );
    }
    // Travesaño transversal (tren) que arriostra las dos patas del extremo.
    agregarCaja(banco, `banco_largo_tren_${sufijo}`, 0.07, 0.07, 0.26, sx * xPata, 0.13, 0, maderaOscura);
  }

  // Larguero inferior que une ambos extremos.
  agregarCaja(banco, 'banco_largo_travesano_inferior', 1.44, 0.06, 0.06, 0, 0.13, 0, maderaOscura);

  return banco;
}
