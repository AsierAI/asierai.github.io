import * as THREE from 'three';

// Crea una malla con nombre y sombras activadas.
function crearMalla(nombre, geometria, material) {
  const malla = new THREE.Mesh(geometria, material);
  malla.name = nombre;
  malla.castShadow = true;
  malla.receiveShadow = true;
  return malla;
}

// Atajo para cilindros con un número de segmentos dentro del rango 12-24.
function cilindro(radioSuperior, radioInferior, altura, segmentos = 16) {
  return new THREE.CylinderGeometry(radioSuperior, radioInferior, altura, segmentos);
}

// Garantiza las sombras en todas las mallas del grupo antes de devolverlo.
function finalizarGrupo(grupo) {
  grupo.traverse((objeto) => {
    if (objeto.isMesh) {
      objeto.castShadow = true;
      objeto.receiveShadow = true;
    }
  });
  return grupo;
}

// ---------------------------------------------------------------------------
// Cañero de cerveza de 2 grifos.
// Huella de la placa base: 0.34 (X) x 0.16 (Z). Altura total: ~0.45.
// Origen en el centro de la placa, a ras de suelo (y = 0). Frente hacia +Z.
// 50 mallas.
// ---------------------------------------------------------------------------
export function crearCanero() {
  const grupo = new THREE.Group();
  grupo.name = 'CaneroCerveza';

  const cromado = new THREE.MeshStandardMaterial({
    color: 0xdfe5ea,
    metalness: 0.96,
    roughness: 0.14,
  });
  const acero = new THREE.MeshStandardMaterial({
    color: 0xb6bec5,
    metalness: 0.86,
    roughness: 0.32,
  });
  const bandeja = new THREE.MeshStandardMaterial({
    color: 0x252b31,
    metalness: 0.72,
    roughness: 0.42,
  });
  const laton = new THREE.MeshStandardMaterial({
    color: 0xc7a04a,
    metalness: 0.9,
    roughness: 0.28,
  });
  const goma = new THREE.MeshStandardMaterial({
    color: 0x121416,
    metalness: 0.15,
    roughness: 0.72,
  });

  // Placa base de acero inoxidable con placa superior y 4 tornillos.
  const anchoPlaca = 0.34;
  const fondoPlaca = 0.16;
  const altoPlaca = 0.026;
  const placaBase = crearMalla(
    'canero_placa_base',
    new THREE.BoxGeometry(anchoPlaca, altoPlaca, fondoPlaca),
    acero
  );
  placaBase.position.set(0, altoPlaca / 2, 0);
  grupo.add(placaBase);

  const ySueloPlaca = altoPlaca;
  const placaSuperior = crearMalla(
    'canero_placa_superior',
    new THREE.BoxGeometry(anchoPlaca - 0.012, 0.006, fondoPlaca - 0.012),
    cromado
  );
  placaSuperior.position.set(0, ySueloPlaca + 0.003, 0);
  grupo.add(placaSuperior);
  const yTope = ySueloPlaca + 0.006;

  const geoTornillo = cilindro(0.006, 0.006, 0.004, 12);
  const esquinas = [
    [-0.148, -0.062],
    [0.148, -0.062],
    [-0.148, 0.062],
    [0.148, 0.062],
  ];
  esquinas.forEach(([x, z], indice) => {
    const tornillo = crearMalla(
      `canero_placa_tornillo_${indice + 1}`,
      geoTornillo,
      bandeja
    );
    tornillo.position.set(x, yTope + 0.001, z);
    grupo.add(tornillo);
  });

  // Bandeja de goteo con lamas y rebordes cromados.
  const anchoBandeja = 0.212;
  const fondoBandeja = 0.068;
  const centroZBandeja = 0.043;
  const altoBandeja = 0.006;
  const bandejaGoteo = crearMalla(
    'canero_rejilla_bandeja',
    new THREE.BoxGeometry(anchoBandeja, altoBandeja, fondoBandeja),
    bandeja
  );
  bandejaGoteo.position.set(0, yTope + altoBandeja / 2, centroZBandeja);
  grupo.add(bandejaGoteo);
  const yBandeja = yTope + altoBandeja;

  const frenteBandejaZ = centroZBandeja + fondoBandeja / 2;
  const labioDelantero = crearMalla(
    'canero_rejilla_labio_delantero',
    new THREE.BoxGeometry(anchoBandeja, 0.012, 0.006),
    cromado
  );
  labioDelantero.position.set(0, yBandeja + 0.003, frenteBandejaZ - 0.003);
  grupo.add(labioDelantero);

  const lateralesBandeja = [
    ['izq', -anchoBandeja / 2 + 0.003],
    ['der', anchoBandeja / 2 - 0.003],
  ];
  lateralesBandeja.forEach(([lado, x]) => {
    const lateral = crearMalla(
      `canero_rejilla_lateral_${lado}`,
      new THREE.BoxGeometry(0.006, 0.010, fondoBandeja),
      cromado
    );
    lateral.position.set(x, yBandeja + 0.003, centroZBandeja);
    grupo.add(lateral);
  });

  const numeroLamas = 6;
  const anchoLama = anchoBandeja - 0.024;
  const fondoLama = 0.007;
  const separacionLamas = (fondoBandeja - 0.022) / (numeroLamas - 1);
  for (let i = 0; i < numeroLamas; i += 1) {
    const lama = crearMalla(
      `canero_rejilla_lamina_${i + 1}`,
      new THREE.BoxGeometry(anchoLama, 0.005, fondoLama),
      cromado
    );
    lama.position.set(
      0,
      yBandeja + 0.0025,
      centroZBandeja - fondoBandeja / 2 + 0.011 + i * separacionLamas
    );
    grupo.add(lama);
  }

  // Torres cromadas con bridas, collarines, anillos y remate abovedado.
  const xColumnas = [-0.095, 0.095];
  const lados = ['izq', 'der'];
  const zColumna = -0.036;
  const radioColumna = 0.032;
  const alturaColumna = 0.292;
  const yBaseColumna = yTope;
  const yFinColumna = yBaseColumna + 0.034 + alturaColumna;
  const yFinCollarSuperior = yFinColumna + 0.022;

  xColumnas.forEach((x, indice) => {
    const lado = lados[indice];

    const brida = crearMalla(
      `canero_torre_${lado}_brida`,
      cilindro(0.041, 0.043, 0.014, 20),
      cromado
    );
    brida.position.set(x, yBaseColumna + 0.007, zColumna);
    grupo.add(brida);

    const collarInferior = crearMalla(
      `canero_torre_${lado}_collar_inferior`,
      cilindro(0.036, 0.038, 0.020, 20),
      acero
    );
    collarInferior.position.set(x, yBaseColumna + 0.024, zColumna);
    grupo.add(collarInferior);

    const columna = crearMalla(
      `canero_torre_${lado}_columna`,
      cilindro(radioColumna - 0.003, radioColumna + 0.001, alturaColumna, 20),
      cromado
    );
    columna.position.set(x, yBaseColumna + 0.034 + alturaColumna / 2, zColumna);
    grupo.add(columna);

    const anilloInferior = crearMalla(
      `canero_torre_${lado}_anillo_inferior`,
      cilindro(0.0345, 0.035, 0.008, 20),
      cromado
    );
    anilloInferior.position.set(x, yBaseColumna + 0.09, zColumna);
    grupo.add(anilloInferior);

    const anilloSuperior = crearMalla(
      `canero_torre_${lado}_anillo_superior`,
      cilindro(0.0335, 0.034, 0.008, 20),
      cromado
    );
    anilloSuperior.position.set(x, yBaseColumna + 0.304, zColumna);
    grupo.add(anilloSuperior);

    const collarSuperior = crearMalla(
      `canero_torre_${lado}_collar_superior`,
      cilindro(0.036, 0.036, 0.022, 20),
      acero
    );
    const yCollarSuperior = yFinColumna + 0.011;
    collarSuperior.position.set(x, yCollarSuperior, zColumna);
    grupo.add(collarSuperior);

    const cuello = crearMalla(
      `canero_torre_${lado}_cuello`,
      cilindro(0.028, 0.031, 0.032, 20),
      cromado
    );
    const yCuello = yFinCollarSuperior + 0.016;
    cuello.position.set(x, yCuello, zColumna);
    grupo.add(cuello);

    const remate = crearMalla(
      `canero_torre_${lado}_remate`,
      new THREE.SphereGeometry(0.036, 20, 14),
      cromado
    );
    remate.position.set(x, yFinCollarSuperior + 0.032, zColumna);
    grupo.add(remate);

    const medallon = crearMalla(
      `canero_torre_${lado}_medallon`,
      cilindro(0.012, 0.012, 0.004, 16),
      laton
    );
    medallon.rotation.x = Math.PI / 2;
    medallon.position.set(x, yCollarSuperior, zColumna + 0.037);
    grupo.add(medallon);
  });

  // Dos grifos cromados: embellecedor, cuerpo, collar, boquilla, palanca y pomo.
  const yGrifo = 0.252;
  const zFrenteColumna = zColumna + 0.031;
  const anguloPalanca = 0.27;
  const largoPalanca = 0.105;
  const dirPalancaY = Math.cos(anguloPalanca);
  const dirPalancaZ = Math.sin(anguloPalanca);

  xColumnas.forEach((x, indice) => {
    const lado = lados[indice];

    const embellecedor = crearMalla(
      `canero_grifo_${lado}_embellecedor`,
      cilindro(0.026, 0.028, 0.014, 20),
      acero
    );
    embellecedor.rotation.x = Math.PI / 2;
    embellecedor.position.set(x, yGrifo, zFrenteColumna + 0.006);
    grupo.add(embellecedor);

    const cuerpo = crearMalla(
      `canero_grifo_${lado}_cuerpo`,
      cilindro(0.020, 0.020, 0.048, 16),
      cromado
    );
    cuerpo.rotation.x = Math.PI / 2;
    cuerpo.position.set(x, yGrifo, zFrenteColumna + 0.037);
    grupo.add(cuerpo);

    const collar = crearMalla(
      `canero_grifo_${lado}_collar`,
      cilindro(0.023, 0.023, 0.010, 18),
      cromado
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(x, yGrifo, zFrenteColumna + 0.058);
    grupo.add(collar);

    const boquilla = crearMalla(
      `canero_grifo_${lado}_boquilla`,
      cilindro(0.016, 0.012, 0.038, 16),
      cromado
    );
    boquilla.position.set(x, yGrifo - 0.032, zFrenteColumna + 0.055);
    grupo.add(boquilla);

    const punta = crearMalla(
      `canero_grifo_${lado}_punta`,
      cilindro(0.0125, 0.0125, 0.010, 16),
      goma
    );
    punta.position.set(x, yGrifo - 0.055, zFrenteColumna + 0.055);
    grupo.add(punta);

    const pivoteY = yGrifo + 0.020;
    const pivoteZ = zFrenteColumna + 0.039;
    const pivote = crearMalla(
      `canero_grifo_${lado}_pivote`,
      new THREE.SphereGeometry(0.0135, 14, 10),
      cromado
    );
    pivote.position.set(x, pivoteY, pivoteZ);
    grupo.add(pivote);

    const palanca = crearMalla(
      `canero_grifo_${lado}_palanca`,
      cilindro(0.0075, 0.009, largoPalanca, 14),
      cromado
    );
    palanca.rotation.x = anguloPalanca;
    palanca.position.set(
      x,
      pivoteY + dirPalancaY * (largoPalanca / 2),
      pivoteZ + dirPalancaZ * (largoPalanca / 2)
    );
    grupo.add(palanca);

    const pomo = crearMalla(
      `canero_grifo_${lado}_pomo`,
      new THREE.SphereGeometry(0.014, 16, 12),
      cromado
    );
    pomo.position.set(
      x,
      pivoteY + dirPalancaY * largoPalanca,
      pivoteZ + dirPalancaZ * largoPalanca
    );
    grupo.add(pomo);
  });

  return finalizarGrupo(grupo);
}

// ---------------------------------------------------------------------------
// Barril de cerveza de madera con duelas, flejes remachados, tapa y grifo.
// Diámetro máximo: 0.56. Altura total: 0.82. Origen en el suelo (y = 0).
// Frente (grifo) hacia +Z. 53 mallas.
// ---------------------------------------------------------------------------
export function crearBarril() {
  const grupo = new THREE.Group();
  grupo.name = 'BarrilCerveza';

  const RADIO_MAX = 0.28;
  const RADIO_EXTREMO = 0.204;
  const Y_CUERPO_INF = 0.02;
  const Y_CUERPO_SUP = 0.8;
  const NUM_DUELAS = 16;

  // Radio del cuerpo abombado en función de la altura.
  const radioCuerpo = (y) => {
    const t = Math.min(
      1,
      Math.max(0, (y - Y_CUERPO_INF) / (Y_CUERPO_SUP - Y_CUERPO_INF))
    );
    return RADIO_EXTREMO + (RADIO_MAX - RADIO_EXTREMO) * Math.pow(Math.sin(Math.PI * t), 1.05);
  };

  // Textura procedural de veta de madera (sin recursos externos).
  function crearTexturaVeta(horizontal) {
    if (typeof document === 'undefined') return null;
    const lienzo = document.createElement('canvas');
    lienzo.width = 128;
    lienzo.height = 256;
    const ctx = lienzo.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#f0e6da';
    ctx.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 54; i += 1) {
      const x = ((i * 37) % 128) + 0.5;
      const claro = i % 3 === 0;
      const alfa = claro ? 0.1 : 0.05 + (i % 5) * 0.015;
      ctx.strokeStyle = claro
        ? `rgba(255,248,238,${alfa})`
        : `rgba(60,32,12,${alfa})`;
      ctx.lineWidth = 0.6 + (i % 4) * 0.4;
      ctx.beginPath();
      for (let y = 0; y <= 256; y += 16) {
        const dx =
          Math.sin(y * 0.045 + i * 1.7) * 2.1 + Math.sin(y * 0.12 + i) * 0.8;
        if (y === 0) ctx.moveTo(x + dx, y);
        else ctx.lineTo(x + dx, y);
      }
      ctx.stroke();
    }
    for (let k = 0; k < 2; k += 1) {
      const cx = 30 + k * 56 + (k % 2) * 10;
      const cy = 70 + k * 110;
      for (let r = 0; r < 3; r += 1) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, 5 + r * 4, 14 + r * 9, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(55,30,10,${0.13 - r * 0.03})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
    const textura = new THREE.CanvasTexture(lienzo);
    textura.wrapS = THREE.RepeatWrapping;
    textura.wrapT = THREE.RepeatWrapping;
    textura.colorSpace = THREE.SRGBColorSpace;
    if (horizontal) {
      textura.center.set(0.5, 0.5);
      textura.rotation = Math.PI / 2;
    }
    return textura;
  }

  const vetaVertical = crearTexturaVeta(false);
  const vetaHorizontal = crearTexturaVeta(true);

  // Cuatro tonos de madera para variar ligeramente las duelas.
  const tonosMadera = [0x9b663c, 0x8f5c36, 0xa36d42, 0x96623a];
  const maderasDuela = tonosMadera.map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color,
        map: vetaVertical,
        metalness: 0.02,
        roughness: 0.74,
      })
  );
  const maderaTapa = new THREE.MeshStandardMaterial({
    color: 0x8e5b37,
    map: vetaHorizontal,
    metalness: 0.02,
    roughness: 0.7,
  });
  const maderaOscura = new THREE.MeshStandardMaterial({
    color: 0x5d3c25,
    map: vetaHorizontal,
    metalness: 0.02,
    roughness: 0.78,
  });
  const flejeMetal = new THREE.MeshStandardMaterial({
    color: 0x2d2e33,
    metalness: 0.86,
    roughness: 0.38,
  });
  const remacheMetal = new THREE.MeshStandardMaterial({
    color: 0x4c5158,
    metalness: 0.85,
    roughness: 0.32,
  });
  const cromado = new THREE.MeshStandardMaterial({
    color: 0xe0e5e9,
    metalness: 0.95,
    roughness: 0.15,
  });
  const goma = new THREE.MeshStandardMaterial({
    color: 0x131518,
    metalness: 0.15,
    roughness: 0.7,
  });

  // Duelas individuales mediante sectores de LatheGeometry.
  const pasosPerfil = 14;
  const puntosPerfil = [];
  for (let i = 0; i <= pasosPerfil; i += 1) {
    const t = i / pasosPerfil;
    const y = Y_CUERPO_INF + (Y_CUERPO_SUP - Y_CUERPO_INF) * t;
    puntosPerfil.push(new THREE.Vector2(radioCuerpo(y), y));
  }

  const anguloDuela = (Math.PI * 2) / NUM_DUELAS;
  const huecoDuela = 0.006;
  for (let i = 0; i < NUM_DUELAS; i += 1) {
    const duela = crearMalla(
      `barril_duela_${i + 1}`,
      new THREE.LatheGeometry(
        puntosPerfil,
        2,
        i * anguloDuela + huecoDuela / 2,
        anguloDuela - huecoDuela
      ),
      maderasDuela[i % maderasDuela.length]
    );
    grupo.add(duela);
  }

  // Base de madera que cierra el barril por abajo.
  const base = crearMalla(
    'barril_base',
    cilindro(0.202, 0.202, 0.026, 24),
    maderaOscura
  );
  base.position.y = 0.013;
  grupo.add(base);

  // Tapa de madera en dos niveles, aro metálico y tapón.
  const tapa = crearMalla(
    'barril_tapa',
    cilindro(0.202, 0.202, 0.016, 24),
    maderaTapa
  );
  tapa.position.y = 0.804;
  grupo.add(tapa);

  const tapaPanel = crearMalla(
    'barril_tapa_panel',
    cilindro(0.178, 0.178, 0.006, 24),
    maderaTapa
  );
  tapaPanel.position.y = 0.812;
  grupo.add(tapaPanel);

  const tapon = crearMalla(
    'barril_tapon',
    cilindro(0.02, 0.022, 0.01, 16),
    maderaOscura
  );
  tapon.position.set(0.07, 0.815, -0.02);
  grupo.add(tapon);

  // Flejes metálicos con remaches (4 en el cuerpo + aro de la tapa).
  const flejes = [
    ['cuerpo_inferior', 0.075, 0.011],
    ['cuerpo_medio_bajo', 0.19, 0.011],
    ['cuerpo_medio_alto', 0.63, 0.011],
    ['cuerpo_superior', 0.745, 0.011],
    ['tapa_aro', 0.807, 0.009],
  ];
  const angulosRemache = [
    Math.PI / 4,
    (Math.PI * 3) / 4,
    (Math.PI * 5) / 4,
    (Math.PI * 7) / 4,
  ];
  const geoRemache = new THREE.SphereGeometry(0.0075, 10, 8);
  flejes.forEach(([nombre, y, tubo], indiceFleje) => {
    const radioFleje = radioCuerpo(y) + 0.003;
    const fleje = crearMalla(
      `barril_fleje_${nombre}`,
      new THREE.TorusGeometry(radioFleje, tubo, 12, 28),
      flejeMetal
    );
    fleje.rotation.x = Math.PI / 2;
    fleje.position.y = y;
    grupo.add(fleje);

    angulosRemache.forEach((angulo, indiceRemache) => {
      const radioRemache = radioFleje + tubo - 0.002;
      const remache = crearMalla(
        `barril_fleje_${nombre}_remache_${indiceRemache + 1}`,
        geoRemache,
        remacheMetal
      );
      remache.position.set(
        Math.cos(angulo) * radioRemache,
        y,
        Math.sin(angulo) * radioRemache
      );
      grupo.add(remache);
    });
  });

  // Grifo cromado con manilla en la cara +Z, a 0.28 de altura.
  const yGrifo = 0.28;
  const zCara = radioCuerpo(yGrifo);

  const brida = crearMalla(
    'barril_grifo_brida',
    cilindro(0.05, 0.052, 0.018, 20),
    cromado
  );
  brida.rotation.x = Math.PI / 2;
  brida.position.set(0, yGrifo, zCara + 0.006);
  grupo.add(brida);

  const cuello = crearMalla(
    'barril_grifo_cuello',
    cilindro(0.031, 0.034, 0.028, 18),
    cromado
  );
  cuello.rotation.x = Math.PI / 2;
  cuello.position.set(0, yGrifo, zCara + 0.025);
  grupo.add(cuello);

  const cuerpoGrifo = crearMalla(
    'barril_grifo_cuerpo',
    cilindro(0.028, 0.03, 0.062, 18),
    cromado
  );
  cuerpoGrifo.rotation.x = Math.PI / 2;
  cuerpoGrifo.position.set(0, yGrifo, zCara + 0.062);
  grupo.add(cuerpoGrifo);

  const boquilla = crearMalla(
    'barril_grifo_boquilla',
    cilindro(0.016, 0.013, 0.06, 16),
    cromado
  );
  boquilla.position.set(0, yGrifo - 0.035, zCara + 0.084);
  grupo.add(boquilla);

  const puntaGrifo = crearMalla(
    'barril_grifo_punta',
    cilindro(0.014, 0.014, 0.01, 16),
    goma
  );
  puntaGrifo.position.set(0, yGrifo - 0.068, zCara + 0.084);
  grupo.add(puntaGrifo);

  const anguloPalanca = 0.42;
  const largoPalanca = 0.115;
  const dirPalancaY = Math.cos(anguloPalanca);
  const dirPalancaZ = Math.sin(anguloPalanca);
  const pivoteY = yGrifo + 0.028;
  const pivoteZ = zCara + 0.048;

  const pivote = crearMalla(
    'barril_grifo_pivote',
    new THREE.SphereGeometry(0.018, 16, 12),
    cromado
  );
  pivote.position.set(0, pivoteY, pivoteZ);
  grupo.add(pivote);

  const palanca = crearMalla(
    'barril_grifo_palanca',
    cilindro(0.008, 0.01, largoPalanca, 14),
    cromado
  );
  palanca.rotation.x = anguloPalanca;
  palanca.position.set(
    0,
    pivoteY + dirPalancaY * (largoPalanca / 2),
    pivoteZ + dirPalancaZ * (largoPalanca / 2)
  );
  grupo.add(palanca);

  const pomo = crearMalla(
    'barril_grifo_pomo',
    new THREE.SphereGeometry(0.021, 16, 12),
    cromado
  );
  pomo.position.set(
    0,
    pivoteY + dirPalancaY * largoPalanca,
    pivoteZ + dirPalancaZ * largoPalanca
  );
  grupo.add(pomo);

  return finalizarGrupo(grupo);
}

// ---------------------------------------------------------------------------
// Cámara frigorífica / botellero profesional de puerta acristalada.
// Cabe dentro de ancho (X) x alto (Y) x fondo (Z). Origen en el centro de la
// huella a ras de suelo (y = 0); puerta y tirador hacia +Z. 76 mallas.
// ---------------------------------------------------------------------------
export function crearCamaraFrigorifica(ancho = 0.92, alto = 2.04, fondo = 0.72) {
  const grupo = new THREE.Group();
  grupo.name = 'CamaraFrigorifica';

  const anchoNum = Number(ancho);
  const altoNum = Number(alto);
  const fondoNum = Number(fondo);
  const W = Math.max(0.5, Number.isFinite(anchoNum) ? anchoNum : 0.92);
  const H = Math.max(1.2, Number.isFinite(altoNum) ? altoNum : 2.04);
  const D = Math.max(0.45, Number.isFinite(fondoNum) ? fondoNum : 0.72);

  // Materiales (compartidos por toda la cámara).
  const matGris = new THREE.MeshStandardMaterial({
    color: 0xd7dadc,
    metalness: 0.35,
    roughness: 0.4,
  });
  const matInterior = new THREE.MeshStandardMaterial({
    color: 0x151a1f,
    metalness: 0.12,
    roughness: 0.8,
  });
  const matMarco = new THREE.MeshStandardMaterial({
    color: 0x23282e,
    metalness: 0.42,
    roughness: 0.4,
  });
  const matGoma = new THREE.MeshStandardMaterial({
    color: 0x101316,
    metalness: 0.05,
    roughness: 0.9,
  });
  const matCristal = new THREE.MeshStandardMaterial({
    color: 0xbfe6f2,
    metalness: 0.0,
    roughness: 0.06,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const matReflejo = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.08,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
  });
  const matTirador = new THREE.MeshStandardMaterial({
    color: 0xd9dfe4,
    metalness: 0.94,
    roughness: 0.14,
  });
  const matHerraje = new THREE.MeshStandardMaterial({
    color: 0x4a5057,
    metalness: 0.82,
    roughness: 0.3,
  });
  const matLuz = new THREE.MeshStandardMaterial({
    color: 0xfff8e8,
    emissive: 0xfff0c8,
    emissiveIntensity: 1.5,
    metalness: 0.0,
    roughness: 0.3,
  });
  const matLuzFria = new THREE.MeshStandardMaterial({
    color: 0xe6f6ff,
    emissive: 0xa9dcff,
    emissiveIntensity: 1.3,
    metalness: 0.0,
    roughness: 0.3,
  });
  const matZocalo = new THREE.MeshStandardMaterial({
    color: 0x20252a,
    metalness: 0.5,
    roughness: 0.48,
  });
  const matRejilla = new THREE.MeshStandardMaterial({
    color: 0xaeb6bd,
    metalness: 0.68,
    roughness: 0.3,
  });
  const matPatas = new THREE.MeshStandardMaterial({
    color: 0x1d2125,
    metalness: 0.55,
    roughness: 0.45,
  });
  const matEstante = new THREE.MeshStandardMaterial({
    color: 0x7e8890,
    metalness: 0.58,
    roughness: 0.34,
  });
  const matPilotoVerde = new THREE.MeshStandardMaterial({
    color: 0x39e06a,
    emissive: 0x2bd85f,
    emissiveIntensity: 2.2,
    metalness: 0.1,
    roughness: 0.25,
  });
  const matPilotoAmbar = new THREE.MeshStandardMaterial({
    color: 0xffb02e,
    emissive: 0xff9d1a,
    emissiveIntensity: 2.0,
    metalness: 0.1,
    roughness: 0.25,
  });

  // Dimensiones derivadas.
  const mitadAncho = W / 2;
  const mitadFondo = D / 2;
  const zFondo = -mitadFondo;
  const fondoCuerpo = 0.82 * D;
  const zFrenteCuerpo = zFondo + fondoCuerpo; // 0.32 * D

  const espesorLateral = Math.min(0.04, W * 0.06);
  const espesorFondo = Math.min(0.035, D * 0.06);
  const espesorTecho = Math.min(0.045, H * 0.03);
  const espesorBase = espesorTecho;
  const anchoInterior = W - 2 * espesorLateral;

  const alturaPatas = Math.min(0.06, H * 0.03);
  const alturaZocalo = H * 0.052;
  const yCarcasa = alturaPatas + alturaZocalo;
  const alturaCarcasa = H - yCarcasa;
  const centroYCarcasa = yCarcasa + alturaCarcasa / 2;

  // --- Carcasa (5 paneles). Caras interiores con material oscuro. ---
  const paredIzquierda = crearMalla(
    'camara_pared_izquierda',
    new THREE.BoxGeometry(espesorLateral, alturaCarcasa, fondoCuerpo),
    [matInterior, matGris, matGris, matGris, matGris, matGris]
  );
  paredIzquierda.position.set(
    -mitadAncho + espesorLateral / 2,
    centroYCarcasa,
    zFondo + fondoCuerpo / 2
  );
  grupo.add(paredIzquierda);

  const paredDerecha = crearMalla(
    'camara_pared_derecha',
    new THREE.BoxGeometry(espesorLateral, alturaCarcasa, fondoCuerpo),
    [matGris, matInterior, matGris, matGris, matGris, matGris]
  );
  paredDerecha.position.set(
    mitadAncho - espesorLateral / 2,
    centroYCarcasa,
    zFondo + fondoCuerpo / 2
  );
  grupo.add(paredDerecha);

  const panelTrasero = crearMalla(
    'camara_panel_trasero',
    new THREE.BoxGeometry(anchoInterior, alturaCarcasa, espesorFondo),
    [matGris, matGris, matGris, matGris, matInterior, matGris]
  );
  panelTrasero.position.set(0, centroYCarcasa, zFondo + espesorFondo / 2);
  grupo.add(panelTrasero);

  const fondoPanelesHorizontales = fondoCuerpo - espesorFondo;
  const centroZPanelesHorizontales = zFondo + espesorFondo + fondoPanelesHorizontales / 2;

  const panelSuperior = crearMalla(
    'camara_panel_superior',
    new THREE.BoxGeometry(anchoInterior, espesorTecho, fondoPanelesHorizontales),
    [matGris, matGris, matGris, matInterior, matGris, matGris]
  );
  panelSuperior.position.set(0, H - espesorTecho / 2, centroZPanelesHorizontales);
  grupo.add(panelSuperior);

  const panelInferior = crearMalla(
    'camara_panel_inferior',
    new THREE.BoxGeometry(anchoInterior, espesorBase, fondoPanelesHorizontales),
    [matGris, matGris, matInterior, matGris, matGris, matGris]
  );
  panelInferior.position.set(0, yCarcasa + espesorBase / 2, centroZPanelesHorizontales);
  grupo.add(panelInferior);

  // --- Patas (4 cilindros) ---
  const radioPata = Math.min(0.022, W * 0.024, D * 0.035);
  const xPata = mitadAncho - radioPata - 0.005;
  const zPataDelantera = zFrenteCuerpo - Math.min(0.07, fondoCuerpo * 0.14) - radioPata;
  const zPataTrasera = zFondo + espesorFondo + radioPata + Math.min(0.025, D * 0.03);
  const patas = [
    ['delantera_izq', -xPata, zPataDelantera],
    ['delantera_der', xPata, zPataDelantera],
    ['trasera_izq', -xPata, zPataTrasera],
    ['trasera_der', xPata, zPataTrasera],
  ];
  patas.forEach(([nombre, x, z]) => {
    const pata = crearMalla(
      `camara_pata_${nombre}`,
      cilindro(radioPata, radioPata, alturaPatas, 12),
      matPatas
    );
    pata.position.set(x, alturaPatas / 2, z);
    grupo.add(pata);
  });

  // --- Zócalo con rejilla de ventilación (5 lamas) ---
  const margenLateral = Math.min(0.028, W * 0.03);
  const anchoPuerta = W - 2 * margenLateral;
  const anchoZocalo = anchoPuerta;
  const fondoCajaZocalo = fondoCuerpo * 0.88;
  const zFrenteZocalo = zFrenteCuerpo - D * 0.02;
  const centroZZocalo = zFrenteZocalo - fondoCajaZocalo / 2;
  const yCentroZocalo = alturaPatas + alturaZocalo / 2;

  const cajaZocalo = crearMalla(
    'camara_zocalo_rejilla_fondo',
    new THREE.BoxGeometry(anchoZocalo, alturaZocalo, fondoCajaZocalo),
    matZocalo
  );
  cajaZocalo.position.set(0, yCentroZocalo, centroZZocalo);
  grupo.add(cajaZocalo);

  const numeroLamas = 5;
  const anchoLamas = anchoZocalo * 0.86;
  const altoLama = Math.max(0.006, alturaZocalo * 0.075);
  const fondoLama = Math.min(0.016, D * 0.025);
  for (let i = 0; i < numeroLamas; i += 1) {
    const factor = (i - (numeroLamas - 1) / 2) / ((numeroLamas - 1) / 2);
    const lama = crearMalla(
      `camara_rejilla_lamina_${i + 1}`,
      new THREE.BoxGeometry(anchoLamas, altoLama, fondoLama),
      matRejilla
    );
    lama.position.set(
      0,
      yCentroZocalo + factor * alturaZocalo * 0.3,
      zFrenteZocalo + fondoLama / 2 - 0.001
    );
    grupo.add(lama);
  }

  // --- Cabezal superior con franja luminosa y pilotos LED ---
  const yPanelCabezalSuperior = H - espesorTecho + 0.002;
  const altoPanelCabezal = H * 0.058;
  const centroYPanelCabezal = yPanelCabezalSuperior - altoPanelCabezal / 2;
  const fondoPanelCabezal = Math.min(0.024, D * 0.035);
  const zFrentePanelCabezal = zFrenteCuerpo - 0.004 + fondoPanelCabezal;

  const panelCabezal = crearMalla(
    'camara_cabezal_panel',
    new THREE.BoxGeometry(anchoPuerta, altoPanelCabezal, fondoPanelCabezal),
    matMarco
  );
  panelCabezal.position.set(
    0,
    centroYPanelCabezal,
    zFrenteCuerpo - 0.004 + fondoPanelCabezal / 2
  );
  grupo.add(panelCabezal);

  const anchoFranja = anchoPuerta * 0.74;
  const altoFranja = altoPanelCabezal * 0.3;
  const fondoFranja = Math.min(0.01, D * 0.018);
  const franjaLuminosa = crearMalla(
    'camara_cabezal_franja_luminosa',
    new THREE.BoxGeometry(anchoFranja, altoFranja, fondoFranja),
    matLuz
  );
  franjaLuminosa.position.set(
    -anchoPuerta * 0.075,
    centroYPanelCabezal,
    zFrentePanelCabezal + fondoFranja / 2 - 0.001
  );
  grupo.add(franjaLuminosa);

  const radioPiloto = Math.min(0.012, anchoPuerta * 0.016);
  const pilotos = [
    ['verde', 0.35, matPilotoVerde],
    ['ambar', 0.425, matPilotoAmbar],
  ];
  pilotos.forEach(([nombre, factorX, material]) => {
    const piloto = crearMalla(
      `camara_cabezal_piloto_${nombre}`,
      cilindro(radioPiloto, radioPiloto, 0.008, 16),
      material
    );
    piloto.rotation.x = Math.PI / 2;
    piloto.position.set(
      anchoPuerta * factorX,
      centroYPanelCabezal,
      zFrentePanelCabezal + 0.003
    );
    grupo.add(piloto);
  });

  // --- Puerta: marco de 4 piezas, junta de goma, cristal y reflejos ---
  const yPuertaInferior = yCarcasa + H * 0.02;
  const yPuertaSuperior = yPanelCabezalSuperior - altoPanelCabezal - H * 0.003;
  const altoPuerta = yPuertaSuperior - yPuertaInferior;
  const centroYPuerta = (yPuertaSuperior + yPuertaInferior) / 2;
  const anchoMarco = Math.min(0.06, anchoPuerta * 0.062);
  const altoMarco = Math.min(0.065, altoPuerta * 0.04);

  const fondoPuerta = 0.045 * D;
  const zPuertaFondo = zFrenteCuerpo + 0.002;
  const zPuertaFrente = zPuertaFondo + fondoPuerta;
  const zPuertaCentro = zPuertaFondo + fondoPuerta / 2;

  const marcoIzquierdo = crearMalla(
    'camara_puerta_marco_izquierdo',
    new THREE.BoxGeometry(anchoMarco, altoPuerta, fondoPuerta),
    matMarco
  );
  marcoIzquierdo.position.set(
    -anchoPuerta / 2 + anchoMarco / 2,
    centroYPuerta,
    zPuertaCentro
  );
  grupo.add(marcoIzquierdo);

  const marcoDerecho = crearMalla(
    'camara_puerta_marco_derecho',
    new THREE.BoxGeometry(anchoMarco, altoPuerta, fondoPuerta),
    matMarco
  );
  marcoDerecho.position.set(
    anchoPuerta / 2 - anchoMarco / 2,
    centroYPuerta,
    zPuertaCentro
  );
  grupo.add(marcoDerecho);

  const anchoMarcoHorizontal = anchoPuerta - 2 * anchoMarco;

  const marcoSuperior = crearMalla(
    'camara_puerta_marco_superior',
    new THREE.BoxGeometry(anchoMarcoHorizontal, altoMarco, fondoPuerta),
    matMarco
  );
  marcoSuperior.position.set(0, yPuertaSuperior - altoMarco / 2, zPuertaCentro);
  grupo.add(marcoSuperior);

  const marcoInferior = crearMalla(
    'camara_puerta_marco_inferior',
    new THREE.BoxGeometry(anchoMarcoHorizontal, altoMarco, fondoPuerta),
    matMarco
  );
  marcoInferior.position.set(0, yPuertaInferior + altoMarco / 2, zPuertaCentro);
  grupo.add(marcoInferior);

  const anchoCristal = anchoMarcoHorizontal;
  const altoCristal = altoPuerta - 2 * altoMarco;
  const fondoCristal = Math.max(0.003, Math.min(0.006, fondoPuerta * 0.2));
  const zCristal = zPuertaCentro - fondoPuerta * 0.05;
  const cristal = crearMalla(
    'camara_puerta_cristal',
    new THREE.BoxGeometry(anchoCristal, altoCristal, fondoCristal),
    matCristal
  );
  cristal.position.set(0, centroYPuerta, zCristal);
  grupo.add(cristal);

  // Junta de goma perimetral entre marco y cristal.
  const grosorGoma = Math.max(0.006, Math.min(0.014, anchoMarco * 0.28));
  const fondoGoma = Math.min(0.014, fondoPuerta * 0.45);
  const zGoma = zPuertaCentro + fondoPuerta * 0.2;

  const juntasVerticales = [
    ['izquierda', -(anchoCristal / 2 - grosorGoma / 2)],
    ['derecha', anchoCristal / 2 - grosorGoma / 2],
  ];
  juntasVerticales.forEach(([nombre, x]) => {
    const junta = crearMalla(
      `camara_puerta_junta_${nombre}`,
      new THREE.BoxGeometry(grosorGoma, altoCristal, fondoGoma),
      matGoma
    );
    junta.position.set(x, centroYPuerta, zGoma);
    grupo.add(junta);
  });

  const juntasHorizontales = [
    ['superior', centroYPuerta + (altoCristal / 2 - grosorGoma / 2)],
    ['inferior', centroYPuerta - (altoCristal / 2 - grosorGoma / 2)],
  ];
  juntasHorizontales.forEach(([nombre, y]) => {
    const junta = crearMalla(
      `camara_puerta_junta_${nombre}`,
      new THREE.BoxGeometry(anchoCristal - 2 * grosorGoma, grosorGoma, fondoGoma),
      matGoma
    );
    junta.position.set(0, y, zGoma);
    grupo.add(junta);
  });

  // Reflejos diagonales sutiles sobre el cristal.
  const zReflejo = zCristal + fondoCristal / 2 + 0.0015;
  const largoReflejo = Math.min(altoCristal * 0.52, anchoCristal * 1.1);
  const anchoReflejo = Math.max(0.012, Math.min(0.03, anchoCristal * 0.05));
  const anguloReflejo = 0.52;
  const reflejos = [
    ['principal', -anchoCristal * 0.12, centroYPuerta + altoCristal * 0.05, largoReflejo, anchoReflejo],
    ['secundario', anchoCristal * 0.1, centroYPuerta - altoCristal * 0.04, largoReflejo * 0.58, anchoReflejo * 0.5],
  ];
  reflejos.forEach(([nombre, x, y, largo, ancho]) => {
    const reflejo = crearMalla(
      `camara_puerta_reflejo_${nombre}`,
      new THREE.BoxGeometry(ancho, largo, 0.0015),
      matReflejo
    );
    reflejo.rotation.z = anguloReflejo;
    reflejo.position.set(x, y, zReflejo);
    grupo.add(reflejo);
  });

  // Tirador vertical cromado con dos soportes; queda dentro de fondo / 2.
  const radioTirador = Math.max(0.011, Math.min(0.02, 0.018 * D));
  const largoSeparador = Math.min(0.05, D * 0.06);
  const largoTirador = Math.min(0.62, altoCristal * 0.46);
  const xTirador = anchoPuerta / 2 - anchoMarco / 2;
  const yTirador = centroYPuerta;
  const zTirador = zPuertaFrente + largoSeparador + radioTirador;

  const tirador = crearMalla(
    'camara_puerta_tirador',
    cilindro(radioTirador, radioTirador, largoTirador, 16),
    matTirador
  );
  tirador.position.set(xTirador, yTirador, zTirador);
  grupo.add(tirador);

  const radioSeparador = radioTirador * 0.62;
  const soportesTirador = [
    ['inferior', -1],
    ['superior', 1],
  ];
  soportesTirador.forEach(([nombre, signo]) => {
    const soporte = crearMalla(
      `camara_puerta_tirador_soporte_${nombre}`,
      cilindro(radioSeparador, radioSeparador, largoSeparador, 12),
      matTirador
    );
    soporte.rotation.x = Math.PI / 2;
    soporte.position.set(
      xTirador,
      yTirador + signo * largoTirador * 0.32,
      zPuertaFrente + largoSeparador / 2
    );
    grupo.add(soporte);
  });

  // Bisagras en el lateral izquierdo (3 conjuntos: pin + pala).
  const radioPin = Math.max(0.006, Math.min(0.014, D * 0.018, margenLateral * 0.4));
  const altoPin = Math.min(0.1, altoPuerta * 0.065);
  const xPin = -anchoPuerta / 2 - radioPin * 0.2;
  const zPin = zPuertaCentro + fondoPuerta * 0.22;
  const yBisagras = [
    ['inferior', yPuertaInferior + altoPuerta * 0.12],
    ['central', centroYPuerta],
    ['superior', yPuertaSuperior - altoPuerta * 0.12],
  ];
  yBisagras.forEach(([nombre, y]) => {
    const pin = crearMalla(
      `camara_bisagra_${nombre}_pin`,
      cilindro(radioPin, radioPin, altoPin, 12),
      matTirador
    );
    pin.position.set(xPin, y, zPin);
    grupo.add(pin);

    const pala = crearMalla(
      `camara_bisagra_${nombre}_pala`,
      new THREE.BoxGeometry(anchoMarco * 1.1, altoPin * 0.95, fondoPuerta * 0.3),
      matHerraje
    );
    pala.position.set(
      -anchoPuerta / 2 + anchoMarco * 0.52,
      y,
      zPuertaFrente - fondoPuerta * 0.08
    );
    grupo.add(pala);
  });

  // --- Interior: baldas con botellas sugeridas (silueta low-poly) ---
  const numeroBaldas = 5;
  const columnasBotellas = 6;
  const anchoEstante = anchoInterior - 0.016;
  const zFondoEstante = zFondo + espesorFondo + 0.012;
  const zFrenteEstante = zFrenteCuerpo - Math.min(0.045, D * 0.06);
  const fondoEstante = zFrenteEstante - zFondoEstante;
  const centroZEstante = (zFrenteEstante + zFondoEstante) / 2;
  const grosorEstante = Math.min(0.018, D * 0.03);

  const yCristalInferior = yPuertaInferior + altoMarco;
  const yCristalSuperior = yPuertaSuperior - altoMarco;
  const altoCristalUtil = yCristalSuperior - yCristalInferior;

  const radioBotella = Math.min(
    0.034,
    anchoInterior / (columnasBotellas * 3.2),
    fondoEstante * 0.14
  );
  const alturaBotella = Math.min(0.222, altoCristalUtil * 0.145, fondoEstante * 0.9);

  const yPrimeraBalda = yCristalInferior + altoCristalUtil * 0.014;
  const yUltimaBalda = yCristalSuperior - alturaBotella - altoCristalUtil * 0.016;
  const pasoBaldas = (yUltimaBalda - yPrimeraBalda) / (numeroBaldas - 1);

  const separacionBotellas = Math.min(
    (anchoEstante * 0.9) / columnasBotellas,
    radioBotella * 3.7
  );
  const zBotellas = zFrenteEstante - fondoEstante * 0.3;

  // Silueta de botella en un solo LatheGeometry.
  const perfilBotella = [
    [0.001, 0.0],
    [0.9, 0.0],
    [1.0, 0.025],
    [1.0, 0.5],
    [0.92, 0.58],
    [0.68, 0.68],
    [0.38, 0.77],
    [0.34, 0.93],
    [0.44, 0.97],
    [0.4, 1.0],
    [0.001, 1.0],
  ].map(
    ([factorRadio, factorAltura]) =>
      new THREE.Vector2(radioBotella * factorRadio, alturaBotella * factorAltura)
  );
  const geoBotella = new THREE.LatheGeometry(perfilBotella, 8);
  const coloresBotella = [0x2e7d3f, 0x7a4a24, 0x2c62a3, 0xa63232, 0xcf9c2f, 0x86c4d8];
  const materialesBotella = coloresBotella.map(
    (color) =>
      new THREE.MeshStandardMaterial({
        color,
        metalness: 0.15,
        roughness: 0.2,
      })
  );

  for (let balda = 0; balda < numeroBaldas; balda += 1) {
    const yBalda = yPrimeraBalda + balda * pasoBaldas;

    const estante = crearMalla(
      `camara_balda_${balda + 1}`,
      new THREE.BoxGeometry(anchoEstante, grosorEstante, fondoEstante),
      matEstante
    );
    estante.position.set(0, yBalda - grosorEstante / 2, centroZEstante);
    grupo.add(estante);

    for (let columna = 0; columna < columnasBotellas; columna += 1) {
      const xBotella = (columna - (columnasBotellas - 1) / 2) * separacionBotellas;
      const materialBotella =
        materialesBotella[(columna + balda * 2) % materialesBotella.length];
      const botella = crearMalla(
        `camara_botella_b${balda + 1}_c${columna + 1}`,
        geoBotella,
        materialBotella
      );
      botella.position.set(xBotella, yBalda, zBotellas);
      grupo.add(botella);
    }
  }

  // Tiras LED interiores en los laterales, visibles a través del cristal.
  const anchoLuz = Math.max(0.006, Math.min(0.012, 0.016 * D));
  const zLuz = Math.min(zFrenteCuerpo - 0.006, zFrenteEstante + 0.012);
  const altoLuz = altoCristalUtil * 0.8;
  const tirasLuz = [
    ['izq', -(anchoInterior / 2 - anchoLuz / 2 - 0.002)],
    ['der', anchoInterior / 2 - anchoLuz / 2 - 0.002],
  ];
  tirasLuz.forEach(([lado, x]) => {
    const tira = crearMalla(
      `camara_luz_interior_${lado}`,
      new THREE.BoxGeometry(anchoLuz, altoLuz, anchoLuz),
      matLuzFria
    );
    tira.position.set(x, centroYPuerta, zLuz);
    grupo.add(tira);
  });

  return finalizarGrupo(grupo);
}

// ---------------------------------------------------------------------------
// Caja registradora / TPV de bar.
// Huella: ~0.37 (X) x 0.33 (Z) x 0.33 (alto). Origen en el centro de la base
// a ras de suelo (y = 0). Frente hacia +Z. 35 mallas.
// ---------------------------------------------------------------------------
export function crearCajaRegistradora() {
  const grupo = new THREE.Group();
  grupo.name = 'CajaRegistradora';

  const matCaja = new THREE.MeshStandardMaterial({
    color: 0x30363d,
    metalness: 0.65,
    roughness: 0.38,
  });
  const matFrente = new THREE.MeshStandardMaterial({
    color: 0x48515b,
    metalness: 0.72,
    roughness: 0.3,
  });
  const matCromo = new THREE.MeshStandardMaterial({
    color: 0xd3d9df,
    metalness: 0.94,
    roughness: 0.16,
  });
  const matNegro = new THREE.MeshStandardMaterial({
    color: 0x191d22,
    metalness: 0.22,
    roughness: 0.52,
  });
  const matTeclaClara = new THREE.MeshStandardMaterial({
    color: 0xe6e2d8,
    metalness: 0.04,
    roughness: 0.48,
  });
  const matTeclaOscura = new THREE.MeshStandardMaterial({
    color: 0x353c45,
    metalness: 0.12,
    roughness: 0.46,
  });
  const matTeclaAcento = new THREE.MeshStandardMaterial({
    color: 0xdd7a2b,
    metalness: 0.08,
    roughness: 0.42,
  });
  const matLectorLuz = new THREE.MeshStandardMaterial({
    color: 0x1a5c4b,
    emissive: 0x38d69a,
    emissiveIntensity: 1.1,
    metalness: 0.0,
    roughness: 0.3,
  });
  const matTarjeta = new THREE.MeshStandardMaterial({
    color: 0x2f7fb8,
    metalness: 0.15,
    roughness: 0.45,
  });

  // Pantalla emisiva con interfaz TPV dibujada en canvas procedural.
  function crearTexturaPantalla() {
    if (typeof document === 'undefined') return null;
    const lienzo = document.createElement('canvas');
    lienzo.width = 256;
    lienzo.height = 160;
    const ctx = lienzo.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#071d2c';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#0e4d66';
    ctx.fillRect(0, 0, 256, 30);
    ctx.fillStyle = '#d9f6ff';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('BORDATXO', 12, 21);
    ctx.fillStyle = '#8fe0ff';
    ctx.font = '12px sans-serif';
    ctx.fillText('TPV 01', 194, 20);
    ctx.font = '13px monospace';
    ctx.fillStyle = '#a9dcef';
    const lineas = [
      '2 x ZURITO      5,60',
      '1 x RACON       4,20',
      '1 x TXAKOLI     3,50',
      '2 x CAFE        3,00',
    ];
    lineas.forEach((texto, indice) => {
      ctx.fillText(texto, 12, 54 + indice * 19);
    });
    ctx.strokeStyle = '#2a7d9c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(172, 40, 72, 70);
    ctx.fillStyle = '#1d5f7a';
    for (let fila = 0; fila < 3; fila += 1) {
      for (let columna = 0; columna < 3; columna += 1) {
        ctx.fillRect(178 + columna * 21, 47 + fila * 19, 16, 13);
      }
    }
    ctx.fillStyle = '#39e08a';
    ctx.fillRect(12, 124, 232, 26);
    ctx.fillStyle = '#04140b';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('TOTAL       16,30', 24, 143);
    const textura = new THREE.CanvasTexture(lienzo);
    textura.colorSpace = THREE.SRGBColorSpace;
    return textura;
  }

  const texturaPantalla = crearTexturaPantalla();
  const matPantalla = texturaPantalla
    ? new THREE.MeshStandardMaterial({
        map: texturaPantalla,
        emissive: 0xffffff,
        emissiveMap: texturaPantalla,
        emissiveIntensity: 0.85,
        metalness: 0.0,
        roughness: 0.28,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x0d3a52,
        emissive: 0x3fa9d6,
        emissiveIntensity: 1.1,
        metalness: 0.0,
        roughness: 0.3,
      });

  // --- Cajón metálico con frente, tirador y cerradura ---
  const cajon = crearMalla(
    'caja_cajon_metalico',
    new THREE.BoxGeometry(0.37, 0.085, 0.31),
    matCaja
  );
  cajon.position.set(0, 0.0425, -0.005);
  grupo.add(cajon);

  const frenteCajon = crearMalla(
    'caja_cajon_frente',
    new THREE.BoxGeometry(0.356, 0.072, 0.012),
    matFrente
  );
  frenteCajon.position.set(0, 0.043, 0.154);
  grupo.add(frenteCajon);

  const tiradorCajon = crearMalla(
    'caja_cajon_tirador',
    new THREE.BoxGeometry(0.27, 0.012, 0.014),
    matCromo
  );
  tiradorCajon.position.set(0, 0.083, 0.155);
  grupo.add(tiradorCajon);

  const cerradura = crearMalla(
    'caja_cajon_cerradura',
    cilindro(0.01, 0.01, 0.008, 16),
    matCromo
  );
  cerradura.rotation.x = Math.PI / 2;
  cerradura.position.set(0.142, 0.043, 0.162);
  grupo.add(cerradura);

  // --- Cuerpo superior / consola ---
  const consola = crearMalla(
    'caja_consola',
    new THREE.BoxGeometry(0.28, 0.06, 0.23),
    matNegro
  );
  consola.position.set(0, 0.115, -0.015);
  grupo.add(consola);

  // --- Teclado inclinado con 16 teclas ---
  const grupoTeclado = new THREE.Group();
  grupoTeclado.name = 'caja_teclado';
  grupoTeclado.position.set(-0.025, 0.142, 0.035);
  grupoTeclado.rotation.x = 0.26;
  grupo.add(grupoTeclado);

  const baseTeclado = crearMalla(
    'caja_teclado_base',
    new THREE.BoxGeometry(0.23, 0.024, 0.125),
    matNegro
  );
  grupoTeclado.add(baseTeclado);

  const geoTecla = new THREE.BoxGeometry(0.038, 0.012, 0.021);
  const filasTeclado = 4;
  const columnasTeclado = 4;
  for (let fila = 0; fila < filasTeclado; fila += 1) {
    for (let columna = 0; columna < columnasTeclado; columna += 1) {
      let materialTecla = matTeclaClara;
      if (columna === columnasTeclado - 1) {
        materialTecla = fila === filasTeclado - 1 ? matTeclaAcento : matTeclaOscura;
      }
      const tecla = crearMalla(
        `caja_teclado_tecla_f${fila + 1}_c${columna + 1}`,
        geoTecla,
        materialTecla
      );
      tecla.position.set(
        (columna - (columnasTeclado - 1) / 2) * 0.05,
        0.018,
        (fila - (filasTeclado - 1) / 2) * 0.026
      );
      grupoTeclado.add(tecla);
    }
  }

  // --- Pantalla inclinada emisiva sobre cuello de soporte ---
  const cuelloPantalla = crearMalla(
    'caja_pantalla_soporte',
    new THREE.BoxGeometry(0.085, 0.06, 0.05),
    matNegro
  );
  cuelloPantalla.position.set(0, 0.158, -0.055);
  grupo.add(cuelloPantalla);

  const grupoPantalla = new THREE.Group();
  grupoPantalla.name = 'caja_pantalla';
  grupoPantalla.position.set(0, 0.252, -0.045);
  grupoPantalla.rotation.x = -0.35;
  grupo.add(grupoPantalla);

  const carcasaPantalla = crearMalla(
    'caja_pantalla_carcasa',
    new THREE.BoxGeometry(0.26, 0.16, 0.026),
    matNegro
  );
  grupoPantalla.add(carcasaPantalla);

  const panelPantalla = crearMalla(
    'caja_pantalla_panel',
    new THREE.BoxGeometry(0.228, 0.128, 0.004),
    matPantalla
  );
  panelPantalla.position.set(0, 0.004, 0.014);
  grupoPantalla.add(panelPantalla);

  const ledPantalla = crearMalla(
    'caja_pantalla_led',
    new THREE.BoxGeometry(0.018, 0.004, 0.002),
    matLectorLuz
  );
  ledPantalla.position.set(0.098, -0.07, 0.014);
  grupoPantalla.add(ledPantalla);

  // --- Lector de tarjetas inclinado a la derecha ---
  const grupoLector = new THREE.Group();
  grupoLector.name = 'caja_lector';
  grupoLector.position.set(0.138, 0.16, -0.005);
  grupoLector.rotation.set(0.28, -0.28, 0);
  grupo.add(grupoLector);

  const cuerpoLector = crearMalla(
    'caja_lector_cuerpo',
    new THREE.BoxGeometry(0.064, 0.022, 0.105),
    matNegro
  );
  grupoLector.add(cuerpoLector);

  const pantallaLector = crearMalla(
    'caja_lector_pantalla',
    new THREE.BoxGeometry(0.05, 0.004, 0.034),
    matLectorLuz
  );
  pantallaLector.position.set(0, 0.012, -0.024);
  grupoLector.add(pantallaLector);

  const ranuraLector = crearMalla(
    'caja_lector_ranura',
    new THREE.BoxGeometry(0.054, 0.004, 0.007),
    matTeclaOscura
  );
  ranuraLector.position.set(0, 0.012, 0.034);
  grupoLector.add(ranuraLector);

  const tarjeta = crearMalla(
    'caja_lector_tarjeta',
    new THREE.BoxGeometry(0.046, 0.003, 0.032),
    matTarjeta
  );
  tarjeta.position.set(0, 0.017, 0.043);
  tarjeta.rotation.x = -0.18;
  grupoLector.add(tarjeta);

  const botonesLector = [
    ['rojo', -0.017, 0xcf3a34, 0x7a1c18],
    ['amarillo', 0, 0xe2b536, 0x8a6512],
    ['verde', 0.017, 0x3fbf66, 0x1a6b33],
  ];
  botonesLector.forEach(([nombre, x, color, emissive]) => {
    const materialBoton = new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: 0.35,
      metalness: 0.05,
      roughness: 0.45,
    });
    const boton = crearMalla(
      `caja_lector_boton_${nombre}`,
      new THREE.BoxGeometry(0.011, 0.005, 0.009),
      materialBoton
    );
    boton.position.set(x, 0.014, 0.018);
    grupoLector.add(boton);
  });

  // --- Cable enrollado sobre el lateral izquierdo del cajón ---
  const puntosCable = [];
  const pasosCable = 132;
  const radioEspiral = 0.0125;
  const centroXCable = -0.16;
  const centroYCable = 0.085 + radioEspiral + 0.0045;
  for (let i = 0; i <= pasosCable; i += 1) {
    const t = i / pasosCable;
    const angulo = t * Math.PI * 2 * 8.5;
    puntosCable.push(
      new THREE.Vector3(
        centroXCable + Math.cos(angulo) * radioEspiral,
        centroYCable + Math.sin(angulo) * radioEspiral,
        -0.105 + t * 0.2
      )
    );
  }
  const curvaCable = new THREE.CatmullRomCurve3(puntosCable);
  const cable = crearMalla(
    'caja_cable_enrollado',
    new THREE.TubeGeometry(curvaCable, 170, 0.0045, 8, false),
    matNegro
  );
  grupo.add(cable);

  const conectorCable = crearMalla(
    'caja_cable_conector',
    cilindro(0.0065, 0.0065, 0.024, 12),
    matCromo
  );
  conectorCable.rotation.x = Math.PI / 2;
  conectorCable.position.set(centroXCable, centroYCable, 0.108);
  grupo.add(conectorCable);

  return finalizarGrupo(grupo);
}

// ---------------------------------------------------------------------------
// Cafetera espresso de bar.
// Huella: 0.46 (X) x 0.40 (Z). Altura total: ~0.42. Origen en el centro de la
// base a ras de suelo (y = 0). Frente hacia +Z. 44 mallas.
// ---------------------------------------------------------------------------
export function crearCafetera() {
  const grupo = new THREE.Group();
  grupo.name = 'CafeteraEspresso';

  const matCromo = new THREE.MeshStandardMaterial({
    color: 0xc6ccd2,
    metalness: 0.9,
    roughness: 0.22,
  });
  const matCromoBrillante = new THREE.MeshStandardMaterial({
    color: 0xe0e5e9,
    metalness: 0.95,
    roughness: 0.13,
  });
  const matNegro = new THREE.MeshStandardMaterial({
    color: 0x16191d,
    metalness: 0.3,
    roughness: 0.5,
  });
  const matBandeja = new THREE.MeshStandardMaterial({
    color: 0x24292f,
    metalness: 0.7,
    roughness: 0.42,
  });
  const matLoza = new THREE.MeshStandardMaterial({
    color: 0xf4f0e7,
    metalness: 0.02,
    roughness: 0.24,
  });
  const matEsfera = new THREE.MeshStandardMaterial({
    color: 0xf2eddf,
    metalness: 0.0,
    roughness: 0.82,
  });
  const matAguja = new THREE.MeshStandardMaterial({
    color: 0xb83a30,
    metalness: 0.25,
    roughness: 0.4,
  });
  const matCristal = new THREE.MeshStandardMaterial({
    color: 0xd8efff,
    metalness: 0.0,
    roughness: 0.05,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
  });
  const matLaton = new THREE.MeshStandardMaterial({
    color: 0xc7a04a,
    metalness: 0.9,
    roughness: 0.28,
  });
  const matPilotoVerde = new THREE.MeshStandardMaterial({
    color: 0x39e06a,
    emissive: 0x2bd85f,
    emissiveIntensity: 2.0,
    metalness: 0.1,
    roughness: 0.25,
  });
  const matPilotoAmbar = new THREE.MeshStandardMaterial({
    color: 0xffb02e,
    emissive: 0xff9d1a,
    emissiveIntensity: 1.8,
    metalness: 0.1,
    roughness: 0.25,
  });

  // --- Chasis inferior y bandeja de goteo con rejilla ---
  const chasis = crearMalla(
    'cafetera_chasis',
    new THREE.BoxGeometry(0.44, 0.055, 0.22),
    matNegro
  );
  chasis.position.set(0, 0.0275, -0.085);
  grupo.add(chasis);

  const bandejaBase = crearMalla(
    'cafetera_bandeja_base',
    new THREE.BoxGeometry(0.43, 0.03, 0.17),
    matBandeja
  );
  bandejaBase.position.set(0, 0.015, 0.105);
  grupo.add(bandejaBase);

  const bandejaLabio = crearMalla(
    'cafetera_bandeja_labio',
    new THREE.BoxGeometry(0.43, 0.014, 0.01),
    matCromoBrillante
  );
  bandejaLabio.position.set(0, 0.037, 0.19);
  grupo.add(bandejaLabio);

  const numeroLamas = 6;
  const geoLama = new THREE.BoxGeometry(0.38, 0.006, 0.013);
  for (let i = 0; i < numeroLamas; i += 1) {
    const lama = crearMalla(
      `cafetera_bandeja_lamina_${i + 1}`,
      geoLama,
      matCromoBrillante
    );
    lama.position.set(0, 0.036, 0.04 + i * 0.026);
    grupo.add(lama);
  }

  // --- Cuerpo principal, paneles laterales, frontal y cubierta superior ---
  const cuerpo = crearMalla(
    'cafetera_cuerpo',
    new THREE.BoxGeometry(0.44, 0.304, 0.25),
    matCromo
  );
  cuerpo.position.set(0, 0.207, -0.07);
  grupo.add(cuerpo);

  const laterales = [
    ['izq', -0.222],
    ['der', 0.222],
  ];
  laterales.forEach(([lado, x]) => {
    const panel = crearMalla(
      `cafetera_panel_lateral_${lado}`,
      new THREE.BoxGeometry(0.008, 0.235, 0.19),
      matNegro
    );
    panel.position.set(x, 0.212, -0.075);
    grupo.add(panel);
  });

  const frontal = crearMalla(
    'cafetera_frontal',
    new THREE.BoxGeometry(0.405, 0.175, 0.016),
    matNegro
  );
  frontal.position.set(0, 0.255, 0.056);
  grupo.add(frontal);

  const moldura = crearMalla(
    'cafetera_moldura_cromada',
    new THREE.BoxGeometry(0.405, 0.012, 0.018),
    matCromoBrillante
  );
  moldura.position.set(0, 0.16, 0.058);
  grupo.add(moldura);

  const placaMarca = crearMalla(
    'cafetera_placa_marca',
    new THREE.BoxGeometry(0.075, 0.016, 0.004),
    matLaton
  );
  placaMarca.position.set(0, 0.322, 0.0655);
  grupo.add(placaMarca);

  const bandejaSuperior = crearMalla(
    'cafetera_bandeja_superior',
    new THREE.BoxGeometry(0.44, 0.02, 0.25),
    matCromoBrillante
  );
  bandejaSuperior.position.set(0, 0.369, -0.07);
  grupo.add(bandejaSuperior);

  const barraTrasera = crearMalla(
    'cafetera_barra_trasera',
    new THREE.BoxGeometry(0.44, 0.02, 0.008),
    matCromoBrillante
  );
  barraTrasera.position.set(0, 0.392, -0.191);
  grupo.add(barraTrasera);

  // --- Tres tazas de espresso sobre la bandeja superior ---
  const geoPlatillo = cilindro(0.05, 0.04, 0.005, 16);
  const geoTaza = cilindro(0.039, 0.027, 0.034, 16);
  const geoAsa = new THREE.TorusGeometry(0.013, 0.0045, 8, 14);
  const posicionesTazas = [
    [-0.135, -0.09],
    [0, -0.055],
    [0.135, -0.09],
  ];
  posicionesTazas.forEach(([x, z], indice) => {
    const platillo = crearMalla(
      `cafetera_taza_${indice + 1}_platillo`,
      geoPlatillo,
      matLoza
    );
    platillo.position.set(x, 0.3815, z);
    grupo.add(platillo);

    const taza = crearMalla(
      `cafetera_taza_${indice + 1}_cuerpo`,
      geoTaza,
      matLoza
    );
    taza.position.set(x, 0.401, z);
    grupo.add(taza);

    const asa = crearMalla(
      `cafetera_taza_${indice + 1}_asa`,
      geoAsa,
      matLoza
    );
    asa.position.set(x + 0.045, 0.402, z);
    grupo.add(asa);
  });

  // --- Grupo de extracción y portafiltros con mango ---
  const cuerpoGrupo = crearMalla(
    'cafetera_grupo_cuerpo',
    cilindro(0.05, 0.058, 0.08, 20),
    matCromoBrillante
  );
  cuerpoGrupo.position.set(0, 0.212, 0.056);
  grupo.add(cuerpoGrupo);

  const collarGrupo = crearMalla(
    'cafetera_grupo_collar',
    cilindro(0.062, 0.062, 0.016, 20),
    matCromoBrillante
  );
  collarGrupo.position.set(0, 0.174, 0.056);
  grupo.add(collarGrupo);

  const grupoPortafiltros = new THREE.Group();
  grupoPortafiltros.name = 'cafetera_portafiltros';
  grupoPortafiltros.position.set(0, 0.155, 0.056);
  grupo.add(grupoPortafiltros);

  const cesta = crearMalla(
    'cafetera_portafiltros_cesta',
    cilindro(0.055, 0.049, 0.036, 20),
    matCromoBrillante
  );
  grupoPortafiltros.add(cesta);

  const puente = crearMalla(
    'cafetera_portafiltros_puente',
    new THREE.BoxGeometry(0.052, 0.014, 0.032),
    matCromoBrillante
  );
  puente.position.set(0, -0.026, 0);
  grupoPortafiltros.add(puente);

  const boquillas = [
    ['izq', -0.02],
    ['der', 0.02],
  ];
  boquillas.forEach(([lado, x]) => {
    const boquilla = crearMalla(
      `cafetera_portafiltros_boquilla_${lado}`,
      cilindro(0.008, 0.006, 0.036, 12),
      matCromoBrillante
    );
    boquilla.position.set(x, -0.047, 0);
    grupoPortafiltros.add(boquilla);
  });

  const casquillo = crearMalla(
    'cafetera_portafiltros_casquillo',
    cilindro(0.019, 0.019, 0.016, 16),
    matCromoBrillante
  );
  casquillo.rotation.x = Math.PI / 2;
  casquillo.position.set(0, 0.002, 0.05);
  grupoPortafiltros.add(casquillo);

  const mango = crearMalla(
    'cafetera_portafiltros_mango',
    cilindro(0.015, 0.013, 0.065, 16),
    matNegro
  );
  mango.rotation.x = Math.PI / 2;
  mango.position.set(0, 0.002, 0.0905);
  grupoPortafiltros.add(mango);

  const pomoMango = crearMalla(
    'cafetera_portafiltros_pomo',
    new THREE.SphereGeometry(0.014, 14, 10),
    matCromoBrillante
  );
  pomoMango.position.set(0, 0.002, 0.124);
  grupoPortafiltros.add(pomoMango);

  // --- Manómetro en el frontal izquierdo ---
  const xManometro = -0.125;
  const yManometro = 0.275;
  const aroManometro = crearMalla(
    'cafetera_manometro_aro',
    cilindro(0.036, 0.038, 0.012, 20),
    matCromoBrillante
  );
  aroManometro.rotation.x = Math.PI / 2;
  aroManometro.position.set(xManometro, yManometro, 0.068);
  grupo.add(aroManometro);

  const esferaManometro = crearMalla(
    'cafetera_manometro_esfera',
    cilindro(0.03, 0.03, 0.004, 20),
    matEsfera
  );
  esferaManometro.rotation.x = Math.PI / 2;
  esferaManometro.position.set(xManometro, yManometro, 0.0735);
  grupo.add(esferaManometro);

  const grupoAguja = new THREE.Group();
  grupoAguja.name = 'cafetera_manometro_aguja';
  grupoAguja.position.set(xManometro, yManometro, 0.076);
  grupoAguja.rotation.z = 0.65;
  grupo.add(grupoAguja);

  const aguja = crearMalla(
    'cafetera_manometro_aguja_indicador',
    new THREE.BoxGeometry(0.0035, 0.023, 0.0018),
    matAguja
  );
  aguja.position.set(0, 0.007, 0);
  grupoAguja.add(aguja);

  const cristalManometro = crearMalla(
    'cafetera_manometro_cristal',
    cilindro(0.031, 0.031, 0.002, 20),
    matCristal
  );
  cristalManometro.rotation.x = Math.PI / 2;
  cristalManometro.position.set(xManometro, yManometro, 0.078);
  grupo.add(cristalManometro);

  // --- Varilla de vapor en el lateral derecho ---
  const puntosVapor = [
    new THREE.Vector3(0.175, 0.19, 0.065),
    new THREE.Vector3(0.19, 0.175, 0.085),
    new THREE.Vector3(0.195, 0.15, 0.11),
    new THREE.Vector3(0.19, 0.12, 0.125),
    new THREE.Vector3(0.175, 0.09, 0.14),
    new THREE.Vector3(0.165, 0.07, 0.15),
  ];
  const curvaVapor = new THREE.CatmullRomCurve3(puntosVapor);
  const varillaVapor = crearMalla(
    'cafetera_varilla_vapor',
    new THREE.TubeGeometry(curvaVapor, 22, 0.0065, 8, false),
    matCromoBrillante
  );
  grupo.add(varillaVapor);

  const puntaVapor = crearMalla(
    'cafetera_varilla_vapor_punta',
    cilindro(0.0085, 0.0075, 0.018, 12),
    matCromoBrillante
  );
  puntaVapor.position.set(0.163, 0.06, 0.152);
  grupo.add(puntaVapor);

  const mandoVapor = crearMalla(
    'cafetera_varilla_vapor_mando',
    cilindro(0.018, 0.02, 0.022, 16),
    matNegro
  );
  mandoVapor.rotation.x = Math.PI / 2;
  mandoVapor.position.set(0.178, 0.202, 0.07);
  grupo.add(mandoVapor);

  // --- Pilotos LED en el frontal derecho ---
  const pilotos = [
    ['verde', 0.112, matPilotoVerde],
    ['ambar', 0.14, matPilotoAmbar],
  ];
  pilotos.forEach(([nombre, x, material]) => {
    const piloto = crearMalla(
      `cafetera_piloto_${nombre}`,
      cilindro(0.0075, 0.0075, 0.006, 12),
      material
    );
    piloto.rotation.x = Math.PI / 2;
    piloto.position.set(x, 0.3, 0.066);
    grupo.add(piloto);
  });

  return finalizarGrupo(grupo);
}

// ---------------------------------------------------------------------------
// Reloj de pared redondo.
// Diámetro: 0.36. Canto: 0.05. Origen en el centro del aro contra la pared
// (x = 0, y = 0 en el centro de la esfera; z = 0 en la trasera). La esfera mira
// hacia +Z y el reloj sobresale 0.05 hacia +Z. 23 mallas.
// ---------------------------------------------------------------------------
export function crearRelojPared() {
  const grupo = new THREE.Group();
  grupo.name = 'RelojPared';

  const matCarcasa = new THREE.MeshStandardMaterial({
    color: 0x1b1e22,
    metalness: 0.38,
    roughness: 0.5,
  });
  const matBisel = new THREE.MeshStandardMaterial({
    color: 0x2c3238,
    metalness: 0.8,
    roughness: 0.28,
  });
  const matLaton = new THREE.MeshStandardMaterial({
    color: 0xc8a24c,
    metalness: 0.9,
    roughness: 0.25,
  });
  const matEsfera = new THREE.MeshStandardMaterial({
    color: 0xf1ecdf,
    metalness: 0.0,
    roughness: 0.88,
  });
  const matIndices = new THREE.MeshStandardMaterial({
    color: 0x1b1d21,
    metalness: 0.15,
    roughness: 0.55,
  });
  const matAguja = new THREE.MeshStandardMaterial({
    color: 0x15171a,
    metalness: 0.55,
    roughness: 0.32,
  });
  const matSegundero = new THREE.MeshStandardMaterial({
    color: 0xc0392b,
    metalness: 0.3,
    roughness: 0.4,
  });
  const matCristal = new THREE.MeshStandardMaterial({
    color: 0xd8efff,
    metalness: 0.0,
    roughness: 0.06,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const matReflejo = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.08,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  // Carcasa trasera (z = 0..0.028) y bisel exterior (hasta z = 0.05, Ø 0.36).
  const carcasa = crearMalla(
    'reloj_carcasa_trasera',
    cilindro(0.174, 0.174, 0.028, 36),
    matCarcasa
  );
  carcasa.rotation.x = Math.PI / 2;
  carcasa.position.z = 0.014;
  grupo.add(carcasa);

  const bisel = crearMalla(
    'reloj_bisel',
    new THREE.TorusGeometry(0.164, 0.016, 16, 48),
    matBisel
  );
  bisel.position.z = 0.034;
  grupo.add(bisel);

  const aroInterior = crearMalla(
    'reloj_aro_interior',
    new THREE.TorusGeometry(0.146, 0.004, 10, 40),
    matLaton
  );
  aroInterior.position.z = 0.037;
  grupo.add(aroInterior);

  // Esfera clara.
  const esfera = crearMalla(
    'reloj_esfera',
    cilindro(0.152, 0.152, 0.006, 36),
    matEsfera
  );
  esfera.rotation.x = Math.PI / 2;
  esfera.position.z = 0.031;
  grupo.add(esfera);

  // 12 marcas horarias; las cardinales son algo más grandes.
  const geoMarca = new THREE.BoxGeometry(0.011, 0.028, 0.003);
  const radioMarcas = 0.121;
  for (let i = 0; i < 12; i += 1) {
    const angulo = (i * Math.PI) / 6;
    const marca = crearMalla(
      `reloj_marca_${i + 1}`,
      geoMarca,
      matIndices
    );
    marca.position.set(
      Math.sin(angulo) * radioMarcas,
      Math.cos(angulo) * radioMarcas,
      0.0355
    );
    marca.rotation.z = -angulo;
    if (i % 3 === 0) {
      marca.scale.set(1.35, 1.2, 1);
    }
    grupo.add(marca);
  }

  // Aguja horaria (10:09).
  const formaHora = new THREE.Shape();
  formaHora.moveTo(-0.007, -0.018);
  formaHora.lineTo(-0.0045, 0.05);
  formaHora.lineTo(0, 0.085);
  formaHora.lineTo(0.0045, 0.05);
  formaHora.lineTo(0.007, -0.018);
  formaHora.lineTo(0, -0.026);
  formaHora.closePath();
  const agujaHora = crearMalla(
    'reloj_aguja_horaria',
    new THREE.ExtrudeGeometry(formaHora, {
      depth: 0.0025,
      bevelEnabled: false,
      curveSegments: 1,
    }),
    matAguja
  );
  agujaHora.position.z = 0.0348;
  agujaHora.rotation.z = 0.969;
  grupo.add(agujaHora);

  // Aguja minutera.
  const formaMinuto = new THREE.Shape();
  formaMinuto.moveTo(-0.006, -0.02);
  formaMinuto.lineTo(-0.0035, 0.075);
  formaMinuto.lineTo(0, 0.12);
  formaMinuto.lineTo(0.0035, 0.075);
  formaMinuto.lineTo(0.006, -0.02);
  formaMinuto.lineTo(0, -0.03);
  formaMinuto.closePath();
  const agujaMinuto = crearMalla(
    'reloj_aguja_minutera',
    new THREE.ExtrudeGeometry(formaMinuto, {
      depth: 0.0025,
      bevelEnabled: false,
      curveSegments: 1,
    }),
    matAguja
  );
  agujaMinuto.position.z = 0.0376;
  agujaMinuto.rotation.z = -0.9425;
  grupo.add(agujaMinuto);

  // Segundero rojo con contrapeso (36 s).
  const grupoSegundero = new THREE.Group();
  grupoSegundero.name = 'reloj_segundero';
  grupoSegundero.position.z = 0.0408;
  grupoSegundero.rotation.z = -3.7699;
  grupo.add(grupoSegundero);

  const segundero = crearMalla(
    'reloj_aguja_segundero',
    new THREE.BoxGeometry(0.0035, 0.16, 0.0012),
    matSegundero
  );
  segundero.position.y = 0.043;
  grupoSegundero.add(segundero);

  const contrapeso = crearMalla(
    'reloj_segundero_contrapeso',
    cilindro(0.008, 0.008, 0.0014, 14),
    matSegundero
  );
  contrapeso.rotation.x = Math.PI / 2;
  contrapeso.position.y = -0.026;
  grupoSegundero.add(contrapeso);

  // Cristal y reflejo diagonal.
  const cristal = crearMalla(
    'reloj_cristal',
    cilindro(0.152, 0.152, 0.002, 36),
    matCristal
  );
  cristal.rotation.x = Math.PI / 2;
  cristal.position.z = 0.043;
  grupo.add(cristal);

  const reflejo = crearMalla(
    'reloj_cristal_reflejo',
    new THREE.BoxGeometry(0.03, 0.14, 0.001),
    matReflejo
  );
  reflejo.rotation.z = 0.65;
  reflejo.position.set(-0.055, 0.035, 0.0442);
  grupo.add(reflejo);

  // Tapa central cromada/dorada.
  const tapaCentral = crearMalla(
    'reloj_tapa_central',
    cilindro(0.011, 0.011, 0.005, 18),
    matLaton
  );
  tapaCentral.rotation.x = Math.PI / 2;
  tapaCentral.position.z = 0.0465;
  grupo.add(tapaCentral);

  return finalizarGrupo(grupo);
}
