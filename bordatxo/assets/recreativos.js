// ---------------------------------------------------------------------------
// recreativos.js — Máquina tragaperras de bar español (recreativa tipo B).
// Exporta crearTragaperras(envMap): THREE.Group con origen en el centro de la
// base (y = 0), de frente hacia +Z. Ancho 0,62 m (X), fondo 0,40 m (Z, la
// palanca sobresale un poco por el lateral derecho) y alto ~1,80 m.
// Sin imports: THREE es global al incrustarse en index.html.
// ---------------------------------------------------------------------------

const _cacheTraga = {};

function matT(color, opciones = {}) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.55, metalness: 0.15 }, opciones));
}

// Textura procedural de canvas con caché; devuelve null si no hay DOM.
function texTraga(clave, ancho, alto, dibujar) {
  if (_cacheTraga[clave] !== undefined) return _cacheTraga[clave];
  if (typeof document === 'undefined') { _cacheTraga[clave] = null; return null; }
  const cv = document.createElement('canvas');
  cv.width = ancho; cv.height = alto;
  const ctx = cv.getContext('2d');
  if (!ctx) { _cacheTraga[clave] = null; return null; }
  dibujar(ctx, ancho, alto);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  _cacheTraga[clave] = t;
  return t;
}

function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Dibuja un símbolo de rodillo centrado en (0, 0) dentro de un cuadro de lado "s".
function dibujarSimbolo(ctx, tipo, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (tipo === '7') {
    ctx.font = '900 ' + Math.round(s * 1.55) + 'px Arial, Helvetica, sans-serif';
    ctx.lineWidth = Math.max(2, s * 0.09);
    ctx.strokeStyle = '#7c0d14';
    ctx.strokeText('7', 0, s * 0.05);
    ctx.fillStyle = '#d6202b';
    ctx.fillText('7', 0, s * 0.05);
  } else if (tipo === 'BAR') {
    ctx.fillStyle = '#191a1f';
    rrect(ctx, -s * 0.46, -s * 0.3, s * 0.92, s * 0.6, s * 0.1); ctx.fill();
    ctx.fillStyle = '#f5c63e';
    ctx.font = '900 ' + Math.round(s * 0.52) + 'px Arial, Helvetica, sans-serif';
    ctx.fillText('BAR', 0, s * 0.03);
  } else if (tipo === 'cereza') {
    ctx.strokeStyle = '#3d7a2a'; ctx.lineWidth = Math.max(2, s * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-s * 0.22, s * 0.12); ctx.quadraticCurveTo(-s * 0.1, -s * 0.3, s * 0.02, -s * 0.46); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s * 0.24, s * 0.2); ctx.quadraticCurveTo(s * 0.2, -s * 0.15, s * 0.02, -s * 0.46); ctx.stroke();
    ctx.fillStyle = '#3d7a2a';
    ctx.beginPath(); ctx.ellipse(s * 0.2, -s * 0.42, s * 0.2, s * 0.09, -0.5, 0, Math.PI * 2); ctx.fill();
    const cereza = (x, y) => {
      const g = ctx.createRadialGradient(x - s * 0.1, y - s * 0.1, s * 0.03, x, y, s * 0.3);
      g.addColorStop(0, '#ff6b64'); g.addColorStop(1, '#b3121c');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, s * 0.28, 0, Math.PI * 2); ctx.fill();
    };
    cereza(-s * 0.24, s * 0.26);
    cereza(s * 0.26, s * 0.32);
  } else if (tipo === 'campana') {
    ctx.fillStyle = '#e0a92c';
    ctx.beginPath(); ctx.moveTo(-s * 0.42, s * 0.3); ctx.quadraticCurveTo(-s * 0.36, -s * 0.34, 0, -s * 0.42);
    ctx.quadraticCurveTo(s * 0.36, -s * 0.34, s * 0.42, s * 0.3); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b9821a';
    ctx.fillRect(-s * 0.46, s * 0.26, s * 0.92, s * 0.1);
    ctx.beginPath(); ctx.arc(0, s * 0.44, s * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(-s * 0.16, -s * 0.1, s * 0.07, s * 0.22, 0.35, 0, Math.PI * 2); ctx.fill();
  } else if (tipo === 'limon') {
    ctx.save(); ctx.rotate(-0.5);
    ctx.fillStyle = '#f2d22e';
    ctx.beginPath(); ctx.ellipse(0, 0, s * 0.42, s * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fbf0a0';
    ctx.beginPath(); ctx.ellipse(-s * 0.1, -s * 0.08, s * 0.2, s * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#3d7a2a';
    ctx.beginPath(); ctx.ellipse(s * 0.28, -s * 0.28, s * 0.18, s * 0.08, -0.6, 0, Math.PI * 2); ctx.fill();
  } else { // estrella
    ctx.fillStyle = '#f0b429';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? s * 0.2 : s * 0.46, a = -Math.PI / 2 + i * Math.PI / 5;
      ctx[i ? 'lineTo' : 'moveTo'](r * Math.cos(a), r * Math.sin(a));
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Banda de rodillo: símbolo principal en el centro y vecinos asomando arriba/abajo.
function texRodillo(clave, arriba, centro, abajo) {
  return texTraga(clave, 128, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#cfc6ac'); g.addColorStop(0.16, '#fbf6e6'); g.addColorStop(0.84, '#fbf6e6'); g.addColorStop(1, '#c9c0a6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(80,60,20,0.22)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, h * 0.18); ctx.lineTo(w, h * 0.18); ctx.moveTo(0, h * 0.82); ctx.lineTo(w, h * 0.82); ctx.stroke();
    dibujarSimbolo(ctx, arriba, w / 2, h * 0.075, w * 0.72);
    dibujarSimbolo(ctx, abajo, w / 2, h * 0.925, w * 0.72);
    dibujarSimbolo(ctx, centro, w / 2, h * 0.5, w * 0.72);
  });
}

function texCartel() {
  return texTraga('traga.cartel', 512, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0f1c3a'); g.addColorStop(0.55, '#1d3466'); g.addColorStop(1, '#0b142c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e0b040'; ctx.lineWidth = 12; rrect(ctx, 10, 10, w - 20, h - 20, 22); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,130,0.5)'; ctx.lineWidth = 3; rrect(ctx, 24, 24, w - 48, h - 48, 14); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tit = ctx.createLinearGradient(0, 34, 0, 104);
    tit.addColorStop(0, '#fff7dc'); tit.addColorStop(1, '#f0c76a');
    ctx.fillStyle = tit;
    ctx.font = '900 76px Georgia, "Times New Roman", serif';
    ctx.fillText('BORDATXO', w / 2, 72);
    ctx.fillStyle = '#f2c94c';
    ctx.font = '700 46px Arial, Helvetica, sans-serif';
    ctx.fillText('T R A G A P E R R A S', w / 2, 146, w - 130);
    ctx.fillStyle = '#ff5d5d';
    ctx.font = '900 50px Arial, Helvetica, sans-serif';
    ctx.fillText('7', 64, 204);
    ctx.fillStyle = '#ffe08a';
    ctx.font = '700 30px Arial, Helvetica, sans-serif';
    ctx.fillText('¡JUEGA Y GANA!', w / 2, 204);
    ctx.fillStyle = '#ff5d5d';
    ctx.font = '900 50px Arial, Helvetica, sans-serif';
    ctx.fillText('7', w - 64, 204);
  });
}

function texPremios() {
  return texTraga('traga.premios', 512, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f6eedb'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#b5282e'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#b5282e';
    ctx.font = '900 24px Arial, Helvetica, sans-serif';
    ctx.fillText('7 7 7 = 500   ·   BAR = 100   ·   CEREZA = 20', w / 2, h / 2 + 2, w - 34);
  });
}

function texPanelInferior() {
  return texTraga('traga.panel', 256, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#8d1c2c'); g.addColorStop(1, '#5c0f1c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e0b040'; ctx.lineWidth = 8; rrect(ctx, 12, 12, w - 24, h - 24, 18); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f3d27a';
    ctx.font = '900 64px Georgia, serif';
    ctx.fillText('SALON', w / 2, 84, w - 60);
    ctx.fillStyle = '#ffe9b0';
    ctx.font = '700 28px Arial, Helvetica, sans-serif';
    ctx.fillText('MÁQUINA RECREATIVA', w / 2, 152, w - 56);
    ctx.fillStyle = '#f3d27a';
    ctx.font = '700 28px Arial, Helvetica, sans-serif';
    ctx.fillText('TIPO B · 25 PTAS', w / 2, 202, w - 60);
  });
}

// Textura de un rodillo parado en un único símbolo (para el modo tragaperras jugable):
// fondo crema con bandas de sombra arriba/abajo y el símbolo grande en el centro.
export function texturaSimboloTraga(simbolo) {
  return texTraga('traga.simbolo.' + simbolo, 128, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#d8cfb5'); g.addColorStop(0.12, '#fbf6e6'); g.addColorStop(0.88, '#fbf6e6'); g.addColorStop(1, '#cfc6ac');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(80,60,20,0.25)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, h * 0.14); ctx.lineTo(w, h * 0.14); ctx.moveTo(0, h * 0.86); ctx.lineTo(w, h * 0.86); ctx.stroke();
    dibujarSimbolo(ctx, simbolo, w / 2, h * 0.5, w * 0.78);
  });
}

export function crearTragaperras(envMap) {
  const grupo = new THREE.Group();
  grupo.name = 'Tragaperras';

  const mGranate = matT(0x7c1626, { roughness: 0.42, metalness: 0.18 });
  const mAzul     = matT(0x162644, { roughness: 0.45, metalness: 0.2 });
  const mCrema    = matT(0xf0dca8, { roughness: 0.55, metalness: 0.05 });
  const mOro      = matT(0xd9a93c, { roughness: 0.28, metalness: 0.88 });
  const mCromo    = matT(0xd9dfe4, { roughness: 0.18, metalness: 0.92 });
  const mOscuro   = matT(0x15171c, { roughness: 0.5, metalness: 0.35 });
  const mLuzRoja  = matT(0xff5a5a, { roughness: 0.3, emissive: 0xff2233, emissiveIntensity: 1.4 });
  const mLuzAmbar = matT(0xffd76a, { roughness: 0.3, emissive: 0xffaa22, emissiveIntensity: 1.3 });
  const mLuzAzul  = matT(0x9fd8ff, { roughness: 0.3, emissive: 0x3fa0ff, emissiveIntensity: 1.0 });
  const mBotonRojo  = matT(0xd3202b, { roughness: 0.35, emissive: 0x4a0808, emissiveIntensity: 0.5 });
  const mBotonVerde = matT(0x2c9a46, { roughness: 0.35, emissive: 0x08350f, emissiveIntensity: 0.5 });
  const mBotonAmar  = matT(0xe8b62c, { roughness: 0.35, emissive: 0x3d2b05, emissiveIntensity: 0.5 });
  const mVidrio  = matT(0xbfe0f2, { roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.2, depthWrite: false });

  // Reflejos de entorno en los metales si se pasa el mapa de la terraza.
  if (envMap) {
    [[mOro, 0.95], [mCromo, 1.0], [mGranate, 0.4], [mAzul, 0.4], [mCrema, 0.25], [mOscuro, 0.35], [mBotonRojo, 0.3], [mBotonVerde, 0.3], [mBotonAmar, 0.3]]
      .forEach(([m, f]) => { m.envMap = envMap; m.envMapIntensity = f; });
  }

  const agregar = (geo, material, nombre, x, y, z) => {
    const m = new THREE.Mesh(geo, material);
    m.name = nombre; m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    grupo.add(m); return m;
  };
  const caja = (nombre, w, h, d, x, y, z, m) => agregar(new THREE.BoxGeometry(w, h, d), m, nombre, x, y, z);
  const cilindro = (nombre, ra, rb, h, x, y, z, m, seg = 16) => agregar(new THREE.CylinderGeometry(ra, rb, h, seg), m, nombre, x, y, z);
  const esfera = (nombre, r, x, y, z, m, sx = 1, sy = 1, sz = 1) => {
    const e = agregar(new THREE.SphereGeometry(r, 16, 12), m, nombre, x, y, z); e.scale.set(sx, sy, sz); return e;
  };
  const barra = (nombre, a, b, r, m) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A), largo = dir.length();
    const e = agregar(new THREE.CylinderGeometry(r, r, largo, 12), m, nombre, 0, 0, 0);
    e.position.copy(A).add(B).multiplyScalar(0.5);
    e.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return e;
  };

  // ---- Zócalo y cuerpo inferior (granate) -----------------------------------
  caja('tragaperras_zocalo', 0.62, 0.09, 0.38, 0, 0.045, -0.01, mOscuro);
  caja('tragaperras_zocalo_moldura', 0.635, 0.02, 0.395, 0, 0.098, -0.01, mCromo);
  caja('tragaperras_cuerpo_inferior', 0.60, 0.77, 0.34, 0, 0.495, -0.03, mGranate);

  // Panel frontal inferior con textura (puerta de máquina)
  const tPanel = texPanelInferior();
  const mPanelInf = new THREE.MeshStandardMaterial({ color: tPanel ? 0xffffff : 0x7c1626, map: tPanel || null, roughness: 0.5, metalness: 0.15, envMap: envMap || null, envMapIntensity: 0.3 });
  caja('tragaperras_marco_puerta', 0.46, 0.50, 0.02, -0.02, 0.51, 0.142, mOro);
  agregar(new THREE.PlaneGeometry(0.43, 0.47), mPanelInf, 'tragaperras_panel_inferior', -0.02, 0.51, 0.154);

  // Monedero, ranura y cajetín de devolución (lado derecho del frente)
  caja('tragaperras_monedero_placa', 0.09, 0.20, 0.015, 0.215, 0.60, 0.146, mCromo);
  caja('tragaperras_monedero_marco', 0.034, 0.07, 0.012, 0.215, 0.635, 0.155, mOscuro);
  caja('tragaperras_monedero_ranura', 0.010, 0.05, 0.012, 0.215, 0.635, 0.158, mAzul);
  const piloto = cilindro('tragaperras_monedero_piloto', 0.012, 0.012, 0.012, 0.215, 0.555, 0.157, mLuzRoja, 12); piloto.rotation.x = Math.PI / 2;
  caja('tragaperras_devolucion_marco', 0.085, 0.07, 0.014, 0.215, 0.47, 0.147, mCromo);
  caja('tragaperras_devolucion_boca', 0.06, 0.03, 0.014, 0.215, 0.472, 0.153, mOscuro);

  // Cajetín / bandeja de premios en la parte baja izquierda
  caja('tragaperras_bandeja_marco', 0.34, 0.12, 0.05, -0.09, 0.185, 0.152, mCromo);
  caja('tragaperras_bandeja_boca', 0.29, 0.065, 0.03, -0.09, 0.178, 0.172, mOscuro);
  caja('tragaperras_bandeja_labio', 0.31, 0.015, 0.045, -0.09, 0.132, 0.182, mOro);
  // Embellecedores verticales laterales del cuerpo inferior
  [-0.288, 0.288].forEach((x, i) => caja('tragaperras_perfil_inferior_' + i, 0.022, 0.74, 0.022, x, 0.495, 0.138, mCromo));

  // ---- Cuerpo medio con el frente de juego ----------------------------------
  caja('tragaperras_cuerpo_medio', 0.60, 0.63, 0.36, 0, 1.195, -0.02, mAzul);
  caja('tragaperras_moldura_media', 0.628, 0.03, 0.388, 0, 0.885, -0.02, mOro);
  caja('tragaperras_moldura_superior', 0.628, 0.03, 0.34, 0, 1.505, -0.03, mOro);
  // Frente crema donde van los rodillos, la tira de premios y los botones
  caja('tragaperras_fascia', 0.54, 0.55, 0.03, 0, 1.20, 0.165, mCrema);
  caja('tragaperras_fascia_marco_sup', 0.55, 0.018, 0.036, 0, 1.478, 0.168, mOro);
  caja('tragaperras_fascia_marco_inf', 0.55, 0.018, 0.036, 0, 0.922, 0.168, mOro);

  // Ventana de rodillos: fondo oscuro, 3 bandas con textura y cristal
  caja('tragaperras_ventana_fondo', 0.47, 0.235, 0.012, 0, 1.315, 0.183, mOscuro);
  const rodillos = [
    { x: -0.152, tex: texRodillo('traga.rodillo.0', 'cereza', '7', 'BAR') },
    { x: 0.0,    tex: texRodillo('traga.rodillo.1', 'BAR', '7', 'campana') },
    { x: 0.152,  tex: texRodillo('traga.rodillo.2', 'limon', '7', 'cereza') },
  ];
  rodillos.forEach((r, i) => {
    const mRod = new THREE.MeshStandardMaterial({ color: r.tex ? 0xffffff : 0xf3ecd4, map: r.tex || null, roughness: 0.55, metalness: 0 });
    agregar(new THREE.PlaneGeometry(0.128, 0.19), mRod, 'tragaperras_rodillo_' + i, r.x, 1.312, 0.192);
    // línea de premio pintada sobre el cristal
    const lineal = agregar(new THREE.PlaneGeometry(0.012, 0.028), matT(0xff3b3b, { emissive: 0xaa1111, emissiveIntensity: 0.8 }), 'tragaperras_linea_premio_' + i, r.x + 0.066, 1.412, 0.199);
    lineal.castShadow = false;
  });
  // Cristal de la ventana y marco cromado
  const cristal = agregar(new THREE.PlaneGeometry(0.46, 0.22), mVidrio, 'tragaperras_cristal', 0, 1.315, 0.201);
  cristal.castShadow = false; cristal.receiveShadow = false;
  caja('tragaperras_ventana_marco_sup', 0.48, 0.016, 0.022, 0, 1.432, 0.197, mCromo);
  caja('tragaperras_ventana_marco_inf', 0.48, 0.016, 0.022, 0, 1.198, 0.197, mCromo);
  caja('tragaperras_ventana_marco_izq', 0.016, 0.25, 0.022, -0.238, 1.315, 0.197, mCromo);
  caja('tragaperras_ventana_marco_der', 0.016, 0.25, 0.022, 0.238, 1.315, 0.197, mCromo);
  // Luz interior de la ventana
  const luzVentana = caja('tragaperras_luz_ventana', 0.44, 0.008, 0.008, 0, 1.428, 0.188, mLuzAmbar);
  luzVentana.castShadow = false;

  // Tira de premios bajo la ventana
  const tPremios = texPremios();
  const mPremios = new THREE.MeshStandardMaterial({ color: tPremios ? 0xffffff : 0xf6eedb, map: tPremios || null, roughness: 0.6, metalness: 0 });
  agregar(new THREE.PlaneGeometry(0.45, 0.056), mPremios, 'tragaperras_premios', 0, 1.165, 0.182);

  // Botonera: placa oscura y 3 botones (mantener / girar)
  caja('tragaperras_botonera', 0.32, 0.07, 0.018, 0, 1.065, 0.184, mOscuro);
  [[-0.095, mBotonRojo], [0, mBotonAmar], [0.095, mBotonVerde]].forEach(([x, m], i) => {
    const b = cilindro('tragaperras_boton_' + i, 0.021, 0.021, 0.022, x, 1.065, 0.198, m, 14);
    b.rotation.x = Math.PI / 2; b.name = 'tragaperras_boton_' + i;
    esfera('tragaperras_boton_luz_' + i, 0.008, x, 1.035, 0.194, i === 1 ? mLuzAmbar : (i === 0 ? mLuzRoja : mLuzAzul));
  });
  // Pequeño display de créditos a la izquierda del frente
  caja('tragaperras_display_marco', 0.085, 0.045, 0.014, -0.215, 1.065, 0.184, mOscuro);
  const disp = agregar(new THREE.PlaneGeometry(0.07, 0.03), matT(0xff4d4d, { emissive: 0xff2020, emissiveIntensity: 1.2 }), 'tragaperras_display', -0.215, 1.065, 0.192);
  disp.castShadow = false;

  // Perfiles laterales del cuerpo medio
  [-0.288, 0.288].forEach((x, i) => caja('tragaperras_perfil_medio_' + i, 0.022, 0.60, 0.022, x, 1.195, 0.138, mCromo));

  // ---- Cabezal con rótulo luminoso -----------------------------------------
  caja('tragaperras_cabezal', 0.60, 0.26, 0.30, 0, 1.645, -0.05, mAzul);
  const tCartel = texCartel();
  const mCartel = new THREE.MeshStandardMaterial({
    color: tCartel ? 0xffffff : 0x1d3466, map: tCartel || null,
    emissive: tCartel ? 0xffffff : 0x1d3466, emissiveMap: tCartel || null, emissiveIntensity: tCartel ? 0.95 : 0.4,
    roughness: 0.4, metalness: 0.1,
  });
  const cartel = agregar(new THREE.PlaneGeometry(0.54, 0.23), mCartel, 'tragaperras_cartel', 0, 1.645, 0.103);
  cartel.castShadow = false;
  // Marco dorado del cabezal y corona superior cromada
  caja('tragaperras_cartel_marco_sup', 0.59, 0.022, 0.03, 0, 1.778, 0.092, mOro);
  caja('tragaperras_cartel_marco_inf', 0.59, 0.022, 0.03, 0, 1.512, 0.092, mOro);
  caja('tragaperras_cartel_marco_izq', 0.022, 0.29, 0.03, -0.295, 1.645, 0.092, mOro);
  caja('tragaperras_cartel_marco_der', 0.022, 0.29, 0.03, 0.295, 1.645, 0.092, mOro);
  caja('tragaperras_corona', 0.64, 0.035, 0.34, 0, 1.80, -0.04, mCromo);
  esfera('tragaperras_remate', 0.035, 0, 1.835, 0.03, mOro, 1, 0.7, 1);
  // Guirnalda de bombillas alrededor del rótulo
  for (let i = 0; i < 7; i++) {
    const x = -0.27 + i * 0.09, m = i % 2 ? mLuzAmbar : mLuzRoja;
    const b1 = esfera('tragaperras_bombilla_sup_' + i, 0.013, x, 1.748, 0.118, m);
    const b2 = esfera('tragaperras_bombilla_inf_' + i, 0.013, x, 1.542, 0.118, m);
    b1.castShadow = false; b2.castShadow = false;
  }
  [-0.295, 0.295].forEach((x, i) => {
    for (let k = 0; k < 3; k++) {
      const b = esfera('tragaperras_bombilla_lat_' + i + '_' + k, 0.013, x, 1.58 + k * 0.065, 0.118, k % 2 ? mLuzAzul : mLuzAmbar);
      b.castShadow = false;
    }
  });

  // ---- Palanca lateral derecha con bola roja --------------------------------
  const ejePal = cilindro('tragaperras_palanca_eje', 0.038, 0.038, 0.05, 0.315, 1.02, -0.02, mCromo, 16);
  ejePal.rotation.z = Math.PI / 2;
  const placaPal = caja('tragaperras_palanca_placa', 0.02, 0.14, 0.14, 0.303, 1.02, -0.02, mOscuro);
  placaPal.rotation.z = 0; // placa embellecedora

  // ---- Patas / niveladores --------------------------------------------------
  [[-0.24, -0.13], [0.24, -0.13], [-0.24, 0.11], [0.24, 0.11]].forEach(([x, z], i) =>
    cilindro('tragaperras_pata_' + i, 0.03, 0.035, 0.02, x, 0.01, z, mOscuro, 12));

  // La palanca se añade al final para que su brazo y la bola queden por fuera del lateral
  barra('tragaperras_palanca_brazo', [0.335, 1.02, -0.02], [0.40, 1.34, 0.02], 0.016, mCromo);
  esfera('tragaperras_palanca_bola', 0.048, 0.405, 1.365, 0.022, mBotonRojo);
  esfera('tragaperras_palanca_brillo', 0.014, 0.39, 1.385, 0.04, matT(0xffd0d0, { roughness: 0.3 }));

  return grupo;
}
