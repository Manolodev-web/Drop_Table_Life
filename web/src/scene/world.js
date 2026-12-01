// world.js · Geometría procedural low-poly. Sin assets externos.
import * as THREE from 'three';

export const SCENARIOS = [
  null,
  { id: 1, nombre: 'Estudiante', lugar: 'Aula · Día', desc: 'Clase de bases de datos. Aprende SQL desde cero.' },
  { id: 2, nombre: 'Pasante', lugar: 'Oficina · Día', desc: 'Tu primer día en el banco. Tickets y reportes.' },
  { id: 3, nombre: 'Senior DBA', lugar: 'Guardia · Noche', desc: 'Producción arde. Solo tú, el café y los logs.' },
];

// ---------- helpers ----------
const M = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...extra });

const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Sombra falsa barata (sin shadow maps, según presupuesto de DISENO_REFERENCIA)
let _blobTex = null;
function blob(radius, opacity = 0.3) {
  if (!_blobTex) {
    _blobTex = canvasTex(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
    _blobTex.userData.shared = true;
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({ map: _blobTex, transparent: true, opacity, depthWrite: false, toneMapped: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.002;
  m.renderOrder = 1;
  return m;
}

export function disposeSharedTextures() {
  if (_blobTex) { _blobTex.dispose(); _blobTex = null; }
  if (_glowTex) { _glowTex.dispose(); _glowTex = null; }
  if (_dotTex) { _dotTex.dispose(); _dotTex = null; }
}

// Texturas compartidas (no se liberan al cambiar de escenario, solo en dispose final)
let _glowTex = null, _dotTex = null;
function glowTex() {
  if (!_glowTex) {
    _glowTex = canvasTex(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.32)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
    _glowTex.userData.shared = true;
  }
  return _glowTex;
}
function dotTex() {
  if (!_dotTex) {
    _dotTex = canvasTex(32, 32, (ctx) => {
      const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 32, 32);
    });
    _dotTex.userData.shared = true;
  }
  return _dotTex;
}

// Halo aditivo plano: luz "falsa" sin coste de iluminación real
function glowPlane(w, d, color, opacity) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({
      map: glowTex(), color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 2;
  return m;
}

// Rectángulo redondeado extruido, tumbado sobre XZ (la extrusión crece hacia +Y)
function roundedSlab(w, d, r, h) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r); s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d); s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// Trazo de rectángulo redondeado para canvas 2D (compatible con todos los navegadores)
function rrPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}


export function disposeObject(root) {
  root.traverse((o) => {
    if (o.isInstancedMesh) o.dispose();
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      if (m.map && !m.map.userData?.shared) m.map.dispose();
      m.dispose();
    });
  });
}

// Compañero low-poly sentado (mirando hacia +z). Hombros, pelo y mochila para una silueta legible.
function seatedPerson(shirt, skin = 0xd9b38c, hair = 0x2b2118) {
  const g = new THREE.Group();
  const chair = M(0x2b303b), steel = M(0x1c202a), shirtM = M(shirt), skinM = M(skin), hairM = M(hair);
  const seat = box(0.36, 0.05, 0.36, chair); seat.position.y = 0.44;
  const back = box(0.36, 0.38, 0.05, chair); back.position.set(0, 0.68, -0.18);
  const ped = box(0.05, 0.42, 0.05, steel); ped.position.y = 0.21;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 8), steel); base.position.y = 0.01;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.26, 2, 8), shirtM); torso.position.y = 0.72;
  const shoulders = box(0.4, 0.09, 0.2, shirtM); shoulders.position.y = 0.9;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), skinM); head.position.y = 1.0;
  // pelo: casquete superior + melena trasera (la cara, hacia +z, queda libre)
  const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.112, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.33), hairM);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.113, 10, 7, Math.PI, Math.PI, 0, Math.PI * 0.72), hairM);
  head.add(hairTop, hairBack);
  const armL = box(0.05, 0.2, 0.05, shirtM); armL.position.set(-0.18, 0.72, 0.08); armL.rotation.x = -0.7;
  const armR = armL.clone(); armR.position.x = 0.18;
  const pack = box(0.26, 0.28, 0.09, M(new THREE.Color(shirt).multiplyScalar(0.5).getHex()));
  pack.position.set(0, 0.66, -0.25);
  g.add(seat, back, ped, base, torso, shoulders, head, armL, armR, pack, blob(0.35, 0.25));
  g.userData.head = head;
  return g;
}

// ---------- Escritorio común (interactivo) ----------
export function buildDesk() {
  const g = new THREE.Group();
  const DY = 0.78; // altura de la superficie

  const woodTex = canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * h;
      ctx.strokeStyle = `rgba(${(40 + Math.random() * 40) | 0},${(25 + Math.random() * 25) | 0},12,${0.05 + Math.random() * 0.12})`;
      ctx.lineWidth = 0.6 + Math.random() * 1.6;
      ctx.beginPath(); ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 6, w * 0.6, y + (Math.random() - 0.5) * 6, w, y + (Math.random() - 0.5) * 4);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,230,190,0.05)'; ctx.fillRect(0, 0, w, h * 0.5);
  });
  const top = box(1.9, 0.05, 0.95, M(0xffffff, { map: woodTex, roughness: 0.55, metalness: 0.02 }));
  top.position.y = DY - 0.025;
  const lip = box(1.92, 0.012, 0.97, M(0x4f3925, { roughness: 0.6 }));
  lip.position.y = DY - 0.056;
  g.add(top, lip, blob(1.15, 0.32));
  [[-0.88, -0.4], [0.88, -0.4], [-0.88, 0.4], [0.88, 0.4]].forEach(([x, z]) => {
    const leg = box(0.07, 0.75, 0.07, M(0x3a2c1e));
    leg.position.set(x, 0.375, z);
    g.add(leg);
  });

  // --- Monitor con pantalla de bloqueo (CanvasTexture animada) ---
  const lockCanvas = document.createElement('canvas');
  lockCanvas.width = 512; lockCanvas.height = 320;
  const lockCtx = lockCanvas.getContext('2d');
  const lockTex = new THREE.CanvasTexture(lockCanvas);
  lockTex.colorSpace = THREE.SRGBColorSpace;
  let currentScenario = 1;

  function drawLock(blink) {
    const ctx = lockCtx, w = 512, h = 320;
    const isCampus = currentScenario === 1;
    ctx.fillStyle = '#0f1115'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#1a1d24'; ctx.fillRect(0, 0, w, 26);
    ctx.fillStyle = isCampus ? '#3b82f6' : '#10b981'; ctx.beginPath(); ctx.arc(18, 13, 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#e2e8f0'; ctx.font = '600 13px Inter, sans-serif';
    ctx.fillText(isCampus ? 'CampusOS' : 'Banco Nexus OS', 30, 17);
    const now = new Date();
    const hh = isCampus ? '10' : String(now.getHours()).padStart(2, '0');
    const mm = isCampus ? '20' : String(now.getMinutes()).padStart(2, '0');
    ctx.fillStyle = '#94a3b8'; ctx.font = '13px "Fira Code", monospace';
    ctx.fillText(`${hh}${blink ? ':' : ' '}${mm}`, w - 58, 17);
    // avatar
    ctx.fillStyle = isCampus ? '#3b82f6' : '#10b981'; ctx.beginPath(); ctx.arc(w / 2, 100, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 22px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(isCampus ? 'CO' : 'BN', w / 2, 108);
    ctx.fillStyle = '#e2e8f0'; ctx.font = '600 20px Inter, sans-serif';
    ctx.fillText(isCampus ? 'CampusOS · Estudiante' : 'Banco Nexus OS', w / 2, 160);
    ctx.fillStyle = '#94a3b8'; ctx.font = '12px Inter, sans-serif';
    ctx.fillText(isCampus ? 'Práctica de Bases de Datos · SQL' : 'Sistema de Entrenamiento SQL & RL', w / 2, 180);
    // campo contraseña
    ctx.fillStyle = '#000'; ctx.globalAlpha = 0.35;
    ctx.fillRect(w / 2 - 100, 200, 200, 30); ctx.globalAlpha = 1;
    ctx.strokeStyle = '#2d313a'; ctx.strokeRect(w / 2 - 100, 200, 200, 30);
    ctx.fillStyle = '#94a3b8'; ctx.font = '14px Inter, sans-serif';
    ctx.fillText(`Contraseña${blink ? ' ▏' : ''}`, w / 2, 220);
    // botón
    ctx.fillStyle = isCampus ? '#3b82f6' : '#10b981'; ctx.fillRect(w / 2 - 100, 242, 200, 30);
    ctx.fillStyle = '#fff'; ctx.font = '600 13px Inter, sans-serif';
    ctx.fillText('Entrar al Sistema', w / 2, 262);
    ctx.fillStyle = '#475569'; ctx.font = '11px "Fira Code", monospace';
    ctx.fillText('DROP TABLE Life;', w / 2, 300);
    ctx.textAlign = 'left';
    // scanlines sutiles
    ctx.fillStyle = 'rgba(255,255,255,0.02)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    lockTex.needsUpdate = true;
  }
  drawLock(true);

  const monitor = new THREE.Group();
  monitor.position.set(0, 0, -0.18);
  const alu = { roughness: 0.42, metalness: 0.45 };
  const mBase = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 0.014, 24), M(0x8a8f99, alu));
  mBase.position.y = DY + 0.007;
  const neck = box(0.05, 0.27, 0.022, M(0x7d828c, alu)); neck.position.set(0, DY + 0.15, -0.025);
  const hinge = box(0.13, 0.06, 0.05, M(0x6d727c, alu)); hinge.position.set(0, 1.085, -0.04);
  const shell = box(0.63, 0.4, 0.03, M(0x6d727c, alu)); shell.position.set(0, 1.27, -0.032);   // carcasa trasera
  const rim = box(0.692, 0.452, 0.026, M(0x9096a0, alu)); rim.position.set(0, 1.27, -0.004);   // canto metálico
  const bezel = box(0.68, 0.44, 0.035, M(0x0b0c10, { roughness: 0.3, metalness: 0.25 }));
  bezel.position.y = 1.27;
  const chin = box(0.68, 0.014, 0.037, M(0x8a8f99, alu)); chin.position.set(0, 1.27 - 0.22 + 0.007, 0.0005);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 8, 6), new THREE.MeshBasicMaterial({ color: 0x6dffb3, toneMapped: false }));
  led.position.set(0.31, 1.27 - 0.22 + 0.007, 0.0205);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.3875),
    new THREE.MeshBasicMaterial({ map: lockTex, toneMapped: false })
  );
  screen.position.set(0, 1.27, 0.0195);
  // reflejo diagonal sutil sobre el cristal
  const glareTex = canvasTex(256, 160, (ctx, w, h) => {
    const gr = ctx.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, 'rgba(255,255,255,0.20)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.05)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  });
  const glare = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.3875),
    new THREE.MeshBasicMaterial({ map: glareTex, transparent: true, depthWrite: false, toneMapped: false })
  );
  glare.position.set(0, 1.27, 0.0201); glare.renderOrder = 3;
  monitor.add(mBase, neck, hinge, shell, rim, bezel, chin, led, screen, glare);
  monitor.userData.tag = 'monitor';
  g.add(monitor);
  // luz de la pantalla proyectada sobre la mesa
  const screenGlow = glowPlane(0.95, 0.55, 0x6aa7ff, 0.1);
  screenGlow.position.set(0, DY + 0.0015, 0.08);
  g.add(screenGlow);
  const screenCenter = new THREE.Vector3(0, 1.27, -0.16);

  // --- Teclado: base metálica, teclas con holgura, color por tipo y leyendas ---
  const kb = new THREE.Group(); kb.position.set(0, 0, 0.3);
  const kbBase = box(0.46, 0.014, 0.17, M(0x8e939d, { roughness: 0.45, metalness: 0.4 })); kbBase.position.y = DY + 0.007;
  const kbPlate = box(0.44, 0.004, 0.153, M(0x0e1015, { emissive: 0x1d4ed8, emissiveIntensity: 0.18 }));
  kbPlate.position.set(0, DY + 0.0155, 0.0065);
  const keys = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0245, 0.011, 0.0245), M(0xffffff, { roughness: 0.55 }), 56);
  const m4 = new THREE.Matrix4(), keyCol = new THREE.Color();
  let ki = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) {
    m4.setPosition(-0.195 + c * 0.03, DY + 0.023, -0.052 + r * 0.03);
    keys.setMatrixAt(ki, m4);
    keys.setColorAt(ki, keyCol.set(c === 0 || c === 13 ? 0x1a1d25 : 0x2e3340));
    ki++;
  }
  keys.instanceColor.needsUpdate = true;
  const space = box(0.15, 0.011, 0.0245, M(0x2e3340)); space.position.set(0, DY + 0.023, 0.068);
  const legendTex = canvasTex(560, 160, (ctx, w, h) => {
    const rows = [
      ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', '⌫'],
      ['Tab', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'],
      ['Caps', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", '', 'Ent'],
      ['Shift', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', '↑', '', 'Fn'],
    ];
    ctx.fillStyle = 'rgba(226,232,240,0.88)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    rows.forEach((row, r) => row.forEach((k, c) => {
      ctx.font = `600 ${k.length > 1 ? 11 : 17}px Inter, sans-serif`;
      ctx.fillText(k, c * 40 + 20, r * 40 + 21);
    }));
  });
  const legends = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.12),
    new THREE.MeshBasicMaterial({ map: legendTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.85 })
  );
  legends.rotation.x = -Math.PI / 2; legends.position.set(0, DY + 0.0289, -0.007); legends.renderOrder = 2;
  kb.add(kbBase, kbPlate, keys, space, legends);
  g.add(kb);

  // --- Mouse + pad ---
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.19), M(0x11131a));
  pad.rotation.x = -Math.PI / 2; pad.position.set(0.34, DY + 0.001, 0.3);
  const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), M(0x2a2f3a));
  mouse.scale.set(1, 0.55, 1.45); mouse.position.set(0.34, DY + 0.018, 0.3);
  g.add(pad, mouse);

  // --- Taza con pista de contraseña (asa, plato y vapor; gira al hacer clic) ---
  const mugBaseY = DY;
  const mugMat = M(0xe8e2d4, { roughness: 0.32, metalness: 0.02, emissive: 0xf59e0b, emissiveIntensity: 0 });
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.062, 0.012, 22), M(0xf1ece0, { roughness: 0.3 }));
  saucer.position.set(-0.58, DY + 0.006, -0.04);
  const saucerWell = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.002, 22), M(0xd9d2c2, { roughness: 0.4 }));
  saucerWell.position.set(-0.58, DY + 0.0125, -0.04);
  const mugBlob = blob(0.13, 0.28); mugBlob.position.set(-0.58, DY + 0.002, -0.04);
  const mug = new THREE.Group(); mug.position.set(-0.58, mugBaseY, -0.04);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.039, 0.1, 18), mugMat);
  body.position.y = 0.063;
  const mugRim = new THREE.Mesh(new THREE.TorusGeometry(0.0455, 0.0032, 6, 20), mugMat);
  mugRim.rotation.x = Math.PI / 2; mugRim.position.y = 0.113;
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.0425, 18), M(0x2b1a10, { roughness: 0.12, metalness: 0.1 }));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.108;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0068, 8, 16, Math.PI), mugMat);
  handle.position.set(0.04, 0.063, 0); handle.rotation.z = -Math.PI / 2;
  const labelTex = canvasTex(128, 64, (ctx) => {
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = '#4a2f1d'; ctx.textAlign = 'center';
    ctx.font = '12px "Fira Code", monospace'; ctx.fillText('☕ pwd:', 64, 22);
    ctx.font = 'bold 24px "Fira Code", monospace'; ctx.fillText('nexus', 64, 50);
  });
  const label = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, 0.035),
    new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, toneMapped: false })
  );
  label.position.set(0, 0.063, -0.0455); label.rotation.y = Math.PI; // oculta al inicio
  mug.add(body, mugRim, coffee, handle, label);
  mug.userData.tag = 'mug';
  mug.userData.hint = '☕ Nota bajo la taza: en CampusOS la clave está en tus apuntes (SELECTme). En Banco Nexus usa «nexus».';
  g.add(saucer, saucerWell, mugBlob, mug);
  // vapor (3 halos aditivos que suben y se desvanecen; no giran con la taza)
  const steams = [];
  for (let i = 0; i < 3; i++) {
    const s = glowPlane(0.05, 0.05, 0xffffff, 0);
    s.rotation.set(0, 0, 0); s.material.side = THREE.DoubleSide;
    steams.push(s); g.add(s);
  }

  // --- Cuaderno abierto interactivo (lado izquierdo del escritorio) ---
  const nbBaseY = DY + 0.008;
  const notebook = new THREE.Group();
  notebook.position.set(-0.60, nbBaseY, 0.26);
  notebook.rotation.y = 0.14;
  const nbCoverMat = M(0x1e3a8a, { roughness: 0.7, emissive: 0x3b82f6, emissiveIntensity: 0 });
  const nbCover = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.012, 0.21),
    nbCoverMat
  );
  const nbTex = canvasTex(256, 192, (ctx) => {
    ctx.fillStyle = '#fefce8';
    ctx.fillRect(0, 0, 256, 192);
    ctx.strokeStyle = '#93c5fd';
    ctx.lineWidth = 1;
    for (let y = 26; y < 180; y += 18) {
      ctx.beginPath(); ctx.moveTo(10, y); ctx.lineTo(246, y); ctx.stroke();
    }
    ctx.strokeStyle = '#fca5a5';
    ctx.beginPath(); ctx.moveTo(128, 8); ctx.lineTo(128, 184); ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 13px Inter, sans-serif';
    ctx.fillText('Apuntes SQL', 18, 22);
    ctx.font = '11px monospace';
    ctx.fillText('SELECT * FROM ...', 18, 56);
    ctx.fillText('WHERE ... LIKE ...', 18, 74);
    ctx.fillText('Clave: SELECTme', 136, 56);
  });
  const nbPagesMat = M(0xffffff, { map: nbTex, roughness: 0.9, emissive: 0xfef3c7, emissiveIntensity: 0 });
  const nbPages = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.014, 0.19),
    nbPagesMat
  );
  nbPages.position.y = 0.004;
  const pen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.14, 8),
    M(0x0f172a, { roughness: 0.3, metalness: 0.6 })
  );
  pen.rotation.z = Math.PI / 2;
  pen.rotation.y = 0.4;
  pen.position.set(0.04, 0.015, 0.02);
  // Espiral metálica (14 anillas instanciadas) en el borde izquierdo
  const rings = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.0085, 0.0014, 5, 12), M(0xc0c6d0, { roughness: 0.3, metalness: 0.55 }), 14
  );
  for (let i = 0; i < 14; i++) { m4.makeTranslation(-0.13, 0.0045, -0.0925 + i * 0.0142); rings.setMatrixAt(i, m4); }
  notebook.add(nbCover, nbPages, rings, pen);
  notebook.userData.tag = 'notebook';
  notebook.userData.hint = '📒 Cuaderno de apuntes (5 temas SQL + clave SELECTme)';
  g.add(notebook);

  // --- Celular (estilo iPhone: marco metálico, cristal, isla dinámica y notificación luminosa) ---
  const phoneBaseY = DY;
  const phone = new THREE.Group(); phone.position.set(0.58, phoneBaseY, 0.08); phone.rotation.y = -0.32;
  const pBodyMat = M(0xb4bac4, { roughness: 0.3, metalness: 0.55, emissive: 0x3b82f6, emissiveIntensity: 0 });
  const pBody = new THREE.Mesh(roundedSlab(0.082, 0.165, 0.014, 0.0095), pBodyMat);
  const pGlass = new THREE.Mesh(roundedSlab(0.0785, 0.1615, 0.0125, 0.0036), M(0x05060a, { roughness: 0.12, metalness: 0.2 }));
  pGlass.position.y = 0.0095;
  const btnMat = M(0x9096a0, { roughness: 0.35, metalness: 0.55 });
  const bPower = box(0.0016, 0.0048, 0.02, btnMat); bPower.position.set(0.0418, 0.0048, -0.012);
  const bVolA = box(0.0016, 0.0044, 0.011, btnMat); bVolA.position.set(-0.0418, 0.0048, -0.03);
  const bVolB = bVolA.clone(); bVolB.position.z = -0.012;
  const phoneCanvas = document.createElement('canvas');
  phoneCanvas.width = 256; phoneCanvas.height = 512;
  const phoneCtx = phoneCanvas.getContext('2d');
  const phoneTex = new THREE.CanvasTexture(phoneCanvas);
  phoneTex.colorSpace = THREE.SRGBColorSpace;
  phoneTex.anisotropy = 4;

  function drawPhone(alertActive = false) {
    const ctx = phoneCtx;
    const isCampus = currentScenario === 1;
    ctx.setTransform(2, 0, 0, 2, 0, 0); // coordenadas lógicas 128 x 256
    const grad = ctx.createLinearGradient(0, 0, 128, 256);
    grad.addColorStop(0, '#1e1036');
    grad.addColorStop(0.55, '#0b0e18');
    grad.addColorStop(1, '#261420');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 256);
    // isla dinámica
    rrPath(ctx, 44, 8, 40, 11, 5.5); ctx.fillStyle = '#000'; ctx.fill();
    // hora
    ctx.fillStyle = '#ffffff'; ctx.font = '300 32px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(isCampus ? '10:20' : '23:47', 64, 68);
    const cy = 100, ch = 72;
    // halo de la notificación
    if (alertActive) {
      const hg = ctx.createRadialGradient(64, cy + ch / 2, 6, 64, cy + ch / 2, 84);
      hg.addColorStop(0, 'rgba(52,211,153,0.38)'); hg.addColorStop(1, 'rgba(52,211,153,0)');
      ctx.fillStyle = hg; ctx.fillRect(0, cy - 34, 128, ch + 68);
    }
    // tarjeta de notificación
    rrPath(ctx, 7, cy, 114, ch, 9);
    ctx.fillStyle = alertActive ? 'rgba(18,64,52,0.94)' : 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.lineWidth = alertActive ? 1.6 : 0.8;
    ctx.strokeStyle = alertActive ? 'rgba(110,255,200,0.95)' : 'rgba(255,255,255,0.25)'; ctx.stroke();
    rrPath(ctx, 13, cy + 8, 16, 16, 4); ctx.fillStyle = isCampus ? '#34d399' : '#f59e0b'; ctx.fill();
    ctx.fillStyle = '#04120d'; ctx.font = '700 10px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(isCampus ? 'B' : 'R', 21, cy + 20);
    ctx.textAlign = 'left';
    ctx.fillStyle = isCampus ? '#6ee7b7' : '#fbbf24'; ctx.font = 'bold 9px Inter, sans-serif';
    ctx.fillText(isCampus ? 'BD · Supervivientes' : 'Riesgos · ahora', 34, cy + 15);
    ctx.fillStyle = '#f1f5f9'; ctx.font = '9.5px Inter, sans-serif';
    ctx.fillText(isCampus ? 'Diego: ¿Alguien' : 'Saldos en rojo:', 14, cy + 40);
    ctx.fillText(isCampus ? 'entendió SQL?' : 'URGENTE ⚠', 14, cy + 54);
    if (alertActive) {
      ctx.fillStyle = '#34d399';
      ctx.beginPath(); ctx.arc(112, cy + 14, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    // segunda notificación, atenuada
    rrPath(ctx, 7, cy + ch + 8, 114, 26, 8); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
    ctx.fillStyle = 'rgba(226,232,240,0.55)'; ctx.font = '8px Inter, sans-serif';
    ctx.fillText(isCampus ? 'Campus · Nueva tarea de SQL' : 'Sistema · Backup completado', 14, cy + ch + 24);
    // barra de inicio
    rrPath(ctx, 40, 246, 48, 3, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fill();
    phoneTex.needsUpdate = true;
  }
  drawPhone(false);

  const pScreenMat = new THREE.MeshBasicMaterial({ map: phoneTex, toneMapped: false });
  const pScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.152), pScreenMat);
  pScreen.rotation.x = -Math.PI / 2; pScreen.position.y = 0.0135;
  phone.add(pBody, pGlass, pScreen, bPower, bVolA, bVolB);
  phone.userData.tag = 'phone';
  phone.userData.hint = '📱 Mensajes nuevos en el celular';
  g.add(phone);
  // halo verde que la notificación proyecta sobre la madera (no vibra con el móvil)
  const phoneGlow = glowPlane(0.3, 0.3, 0x34d399, 0);
  phoneGlow.position.set(0.58, DY + 0.002, 0.08);
  g.add(phoneGlow);

  // --- Post-its ---
  function postit(bg, lines, hint) {
    const tex = canvasTex(128, 128, (ctx) => {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.font = 'bold 15px "Fira Code", monospace';
      lines.forEach((l, i) => ctx.fillText(l, 10, 40 + i * 24));
    });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.075), M(0xffffff, { map: tex, roughness: 0.9 }));
    p.userData.tag = 'postit'; p.userData.hint = hint;
    return p;
  }
  const p1 = postit('#fde68a', ['pwd?', '☕ mira la', 'taza'], '📝 Post-it: «pwd? ☕ mira la taza». El café guarda secretos.');
  p1.position.set(0.24, 1.1, -0.158); p1.rotation.z = 0.06;
  const p2 = postit('#fbcfe8', ['SELECT', '≠ DELETE', '😱'], '📝 Post-it: «SELECT ≠ DELETE 😱». Regla de oro del DBA.');
  p2.rotation.x = -Math.PI / 2; p2.rotation.z = 0.3; p2.position.set(-0.30, DY + 0.002, 0.42);
  const p3 = postit('#bbf7d0', ['SLA 120s', '¡corre!'], '📝 Post-it: «SLA 120s ¡corre!». Los tickets no esperan.');
  p3.rotation.x = -Math.PI / 2; p3.rotation.z = -0.2; p3.position.set(-0.34, DY + 0.002, 0.20);
  g.add(p1, p2, p3);

  // ================= HITBOXES INVISIBLES =================
  // Agrandan el área raycastable de celular, cuaderno y taza sin alterar la geometría visible.
  const hitMat = () => new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0, depthWrite: false, depthTest: true,
  });

  const phoneHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.26), hitMat());
  phoneHitbox.position.set(0.58, DY + 0.05, 0.08);
  phoneHitbox.rotation.y = -0.32;
  phoneHitbox.userData.tag = 'phone';
  phoneHitbox.userData.hint = phone.userData.hint;
  g.add(phoneHitbox);

  const notebookHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.30), hitMat());
  notebookHitbox.position.set(-0.60, DY + 0.04, 0.26);
  notebookHitbox.rotation.y = 0.14;
  notebookHitbox.userData.tag = 'notebook';
  notebookHitbox.userData.hint = notebook.userData.hint;
  g.add(notebookHitbox);

  const mugHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), hitMat());
  mugHitbox.position.set(-0.58, DY + 0.07, -0.04);
  mugHitbox.userData.tag = 'mug';
  mugHitbox.userData.hint = mug.userData.hint;
  g.add(mugHitbox);

  // --- estado / API del escritorio ---
  let mugOpen = false, mugTarget = 0, mugClicks = 0, clockAcc = 0, blink = true;
  let phoneHover = 0, notebookHover = 0, mugHover = 0;
  let phoneAlert = false, alertTime = 0, alertPulse = 0;

  function applyPhoneVisuals() {
    phone.scale.setScalar(1 + phoneHover * 0.10);
    phone.position.y = phoneBaseY + phoneHover * 0.012;
    pBodyMat.emissiveIntensity = Math.max(phoneHover * 0.55, alertPulse * 0.85);
    pScreenMat.color.setScalar(1 + phoneHover * 0.28 + alertPulse * 0.55);
    phoneGlow.material.opacity = Math.min(0.5, alertPulse * 0.38 + phoneHover * 0.12);
  }

  return {
    group: g,
    interactives: [monitor, mug, mugHitbox, phone, phoneHitbox, notebook, notebookHitbox, p1, p2, p3],
    screenCenter,
    get mugOpen() { return mugOpen; },
    get mugClicks() { return mugClicks; },
    setScenario(id) {
      currentScenario = id;
      screenGlow.material.color.set(id === 1 ? 0x6aa7ff : 0x59d6a6);
      drawLock(blink);
      drawPhone(phoneAlert);
    },
    setPhoneAlert(v) {
      const next = !!v;
      if (phoneAlert === next) return;
      phoneAlert = next;
      alertTime = 0;
      if (!phoneAlert) {
        alertPulse = 0;
        phone.position.set(0.58, phoneBaseY + phoneHover * 0.012, 0.08);
        phone.rotation.set(0, -0.32, 0);
      }
      drawPhone(phoneAlert);
      applyPhoneVisuals();
    },
    toggleMug() {
      mugClicks += 1;
      mugOpen = mugClicks % 2 === 1;
      mugTarget = mugClicks * Math.PI;
      return mugOpen;
    },
    setScreenHover(h) { screen.material.color.setScalar(h ? 1.18 : 1); },
    setItemHover(tag) {
      // Feedback visual claro (elevación + escala + brillo emisivo) al pasar el cursor
      phoneHover += ((tag === 'phone' ? 1 : 0) - phoneHover) * 0.25;
      notebookHover += ((tag === 'notebook' ? 1 : 0) - notebookHover) * 0.25;
      mugHover += ((tag === 'mug' ? 1 : 0) - mugHover) * 0.25;

      applyPhoneVisuals();

      notebook.scale.setScalar(1 + notebookHover * 0.07);
      notebook.position.y = nbBaseY + notebookHover * 0.010;
      nbCoverMat.emissiveIntensity = notebookHover * 0.45;
      nbPagesMat.emissiveIntensity = notebookHover * 0.18;

      mug.scale.setScalar(1 + mugHover * 0.10);
      mug.position.y = mugBaseY + mugHover * 0.010;
      mugMat.emissiveIntensity = mugHover * 0.32;
    },
    update(t, dt) {
      mug.rotation.y += (mugTarget - mug.rotation.y) * Math.min(1, dt * 6);
      if (phoneAlert) {
        alertTime += dt;
        const burst = (alertTime % 2.0) < 0.55;
        alertPulse = 0.5 + 0.5 * Math.sin(alertTime * 10);
        if (burst) {
          phone.position.x = 0.58 + Math.sin(alertTime * 68) * 0.0045;
          phone.position.z = 0.08 + Math.cos(alertTime * 54) * 0.0035;
          phone.rotation.z = Math.sin(alertTime * 75) * 0.04;
        } else {
          phone.position.x = 0.58;
          phone.position.z = 0.08;
          phone.rotation.z = 0;
        }
        applyPhoneVisuals();
      }
      screenGlow.material.opacity = 0.10 + 0.025 * Math.sin(t * 0.9);
      steams.forEach((s, i) => {
        const ph = (t * 0.35 + i / 3) % 1;
        s.position.set(-0.58 + Math.sin(t * 1.3 + i * 2) * 0.006, DY + 0.125 + ph * 0.09, -0.04);
        s.scale.setScalar(0.8 + ph * 1.4);
        s.material.opacity = Math.sin(ph * Math.PI) * 0.16;
      });
      clockAcc += dt;
      if (clockAcc >= 1) { clockAcc = 0; blink = !blink; drawLock(blink); }
    },
  };
}

// ---------- Cáscara de habitación ----------
function room(floorColor, wallColor, withCeiling = false, opts = {}) {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14),
    M(floorColor, { roughness: 0.95, map: opts.floorMap || null }));
  floor.rotation.x = -Math.PI / 2;
  const back = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.4),
    M(opts.backMap ? 0xffffff : wallColor, { map: opts.backMap || null }));
  back.position.set(0, 1.7, -4.2);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.4), M(wallColor));
  left.rotation.y = Math.PI / 2; left.position.set(-4.6, 1.7, -0.5);
  const right = left.clone(); right.rotation.y = -Math.PI / 2; right.position.x = 4.6;
  g.add(floor, back, left, right);
  if (opts.baseboard !== undefined) {
    const bm = M(opts.baseboard, { roughness: 0.7 });
    const bb = box(14, 0.12, 0.03, bm); bb.position.set(0, 0.06, -4.185);
    const bl = box(0.03, 0.12, 10, bm); bl.position.set(-4.585, 0.06, -0.5);
    const br = bl.clone(); br.position.x = 4.585;
    g.add(bb, bl, br);
  }
  if (withCeiling) {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), M(wallColor));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = 3.1;
    g.add(ceil);
  }
  return g;
}

// ---------- Escenario 1: Aula cálida de día ----------
function buildAula() {
  // Suelo de tablones, pared con degradado de luz y zócalos (profundidad barata, sin sombras reales)
  const floorTex = canvasTex(512, 512, (ctx, w, h) => {
    const rows = 8, bh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -((r * 97) % 150);
      while (x < w) {
        const bw = 150 + ((r * 53 + Math.abs(x)) % 70);
        const k = 0.88 + Math.random() * 0.24;
        ctx.fillStyle = `rgb(${Math.min(255, 158 * k) | 0},${Math.min(255, 122 * k) | 0},${Math.min(255, 80 * k) | 0})`;
        ctx.fillRect(x, r * bh, bw, bh);
        ctx.strokeStyle = 'rgba(38,22,8,0.5)'; ctx.lineWidth = 1.5;
        ctx.strokeRect(x, r * bh, bw, bh);
        ctx.strokeStyle = 'rgba(60,36,14,0.16)'; ctx.lineWidth = 1;
        for (let n = 0; n < 5; n++) {
          const gy = r * bh + 4 + Math.random() * (bh - 8);
          ctx.beginPath(); ctx.moveTo(x + 4, gy); ctx.lineTo(x + bw - 4, gy + (Math.random() - 0.5) * 3); ctx.stroke();
        }
        x += bw;
      }
    }
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(5, 5);

  const wallTex = canvasTex(256, 128, (ctx, w, h) => {
    const gx = ctx.createLinearGradient(0, 0, w, 0);
    gx.addColorStop(0, '#f2e4c4'); gx.addColorStop(0.5, '#dccfae'); gx.addColorStop(1, '#c9bc9c');
    ctx.fillStyle = gx; ctx.fillRect(0, 0, w, h);
    const gy = ctx.createLinearGradient(0, 0, 0, h);
    gy.addColorStop(0, 'rgba(60,40,15,0.18)'); gy.addColorStop(0.35, 'rgba(60,40,15,0)');
    gy.addColorStop(0.8, 'rgba(60,40,15,0)'); gy.addColorStop(1, 'rgba(60,40,15,0.22)');
    ctx.fillStyle = gy; ctx.fillRect(0, 0, w, h);
  });

  const g = room(0xffffff, 0xd8cdb4, false, { floorMap: floorTex, backMap: wallTex, baseboard: 0x7a5c3a });

  // Iluminación: sol cálido de ventana + relleno frío suave para dar contraste
  g.add(new THREE.HemisphereLight(0xfff2dd, 0x6b5a44, 0.8));
  const sun = new THREE.DirectionalLight(0xffd7a0, 2.4);
  sun.position.set(-3, 3.4, 1.5);
  g.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.35);
  fill.position.set(3, 2, 2);
  g.add(fill);

  // Pizarra con tiza: polvo de borrador, código con resaltado suave y esquema de tabla
  const chalkTex = canvasTex(1024, 448, (ctx, w, h) => {
    const mono = '"Fira Code", monospace';
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#32523f'); grad.addColorStop(1, '#233a2c');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.012 + Math.random() * 0.03})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * w, Math.random() * h, 60 + Math.random() * 140, 12 + Math.random() * 26, (Math.random() - 0.5) * 0.6, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = `600 30px ${mono}`;
    ctx.fillText('Clase 7 · SQL', 48, 70);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(48, 86); ctx.lineTo(330, 88); ctx.stroke();
    ctx.font = `26px ${mono}`;
    const lines = [
      [['SELECT', 1], [' nombre, saldo', 0]],
      [['FROM', 1], [' clientes', 0]],
      [['WHERE', 1], [' saldo < 0;', 0]],
    ];
    lines.forEach((tokens, i) => {
      let x = 48;
      tokens.forEach(([txt, kw]) => {
        ctx.fillStyle = kw ? 'rgba(253,230,138,0.9)' : 'rgba(255,255,255,0.8)';
        ctx.fillText(txt, x, 150 + i * 45);
        x += ctx.measureText(txt).width;
      });
    });
    // esquema de tabla
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.5;
    rrPath(ctx, 600, 118, 360, 190, 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(600, 168); ctx.lineTo(960, 168); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = `600 24px ${mono}`;
    ctx.fillText('clientes', 620, 152);
    ctx.font = `20px ${mono}`; ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('id | nombre | saldo', 620, 205);
    ctx.fillText('1  | Ana    |  120.5', 620, 240);
    ctx.fillText('2  | Luis   | -45.0', 620, 275);
    ctx.fillStyle = 'rgba(253,230,138,0.9)'; ctx.font = `24px ${mono}`;
    ctx.fillText('-- DROP TABLE Life;  /* jamás en prod */', 48, 380);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1.5),
    new THREE.MeshBasicMaterial({ map: chalkTex, toneMapped: false }));
  board.material.color.setScalar(0.95);
  board.position.set(0.4, 1.75, -4.15);
  const frame = box(3.56, 1.66, 0.05, M(0x7a5c3a)); frame.position.set(0.4, 1.75, -4.18);
  const tray = box(3.4, 0.035, 0.1, M(0x6b4f33)); tray.position.set(0.4, 0.995, -4.12);
  const chalkMat = M(0xf4f1e8, { roughness: 1 });
  const chalk1 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 6), chalkMat);
  chalk1.rotation.z = Math.PI / 2; chalk1.position.set(-0.3, 1.02, -4.12);
  const chalk2 = chalk1.clone(); chalk2.position.set(-0.18, 1.02, -4.11); chalk2.rotation.y = 0.5;
  const eraser = box(0.12, 0.04, 0.06, M(0x3a3a3a)); eraser.position.set(1.2, 1.03, -4.12);
  const clockTex = canvasTex(128, 128, (ctx) => {
    ctx.fillStyle = '#f5f1e6'; ctx.beginPath(); ctx.arc(64, 64, 60, 0, 7); ctx.fill();
    ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 5; ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      ctx.beginPath(); ctx.moveTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50);
      ctx.lineTo(64 + Math.sin(a) * 56, 64 - Math.cos(a) * 56); ctx.stroke();
    }
    ctx.lineWidth = 5; ctx.lineCap = 'round'; // 10:20, igual que el celular
    ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + Math.sin(5.411) * 28, 64 - Math.cos(5.411) * 28); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + Math.sin(2.094) * 42, 64 - Math.cos(2.094) * 42); ctx.stroke();
  });
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.17, 28),
    new THREE.MeshBasicMaterial({ map: clockTex, toneMapped: false }));
  clock.position.set(0.4, 2.85, -4.16);
  g.add(frame, board, tray, chalk1, chalk2, eraser, clock);

  // Ventana cálida izquierda con vista exterior, parteluces, alféizar y cortinas
  const viewTex = canvasTex(256, 256, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#bfe3ff'); sky.addColorStop(0.65, '#ffeccb'); sky.addColorStop(1, '#fff6e0');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    const sg = ctx.createRadialGradient(190, 60, 4, 190, 60, 90);
    sg.addColorStop(0, 'rgba(255,255,255,1)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#7fa66f';
    [[30, 210, 46], [95, 225, 54], [170, 215, 48], [235, 222, 44]].forEach(([x, y, r]) => {
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    });
    ctx.fillStyle = '#6a9460'; ctx.fillRect(0, 232, w, 24);
  });
  const win = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.6),
    new THREE.MeshBasicMaterial({ map: viewTex, toneMapped: false, fog: false }));
  win.rotation.y = Math.PI / 2; win.position.set(-4.55, 1.9, -0.5);
  const winFrame = box(0.06, 1.72, 2.12, M(0x8a6b4a)); winFrame.position.set(-4.58, 1.9, -0.5);
  const mullionMat = M(0x8a6b4a);
  const mullV = box(0.05, 1.6, 0.04, mullionMat); mullV.position.set(-4.535, 1.9, -0.5);
  const mullH = box(0.05, 0.04, 2.0, mullionMat); mullH.position.set(-4.535, 1.9, -0.5);
  const sill = box(0.2, 0.05, 2.3, M(0x7a5c3a)); sill.position.set(-4.5, 1.085, -0.5);
  const curtainMat = M(0xe0cfa8, { roughness: 1 });
  const curtainA = box(0.07, 1.9, 0.3, curtainMat); curtainA.position.set(-4.5, 1.9, -1.72);
  const curtainB = box(0.07, 1.9, 0.3, curtainMat); curtainB.position.set(-4.5, 1.9, 0.72);
  const rod = box(0.04, 0.04, 2.9, M(0x4a3a28)); rod.position.set(-4.5, 2.88, -0.5);
  g.add(winFrame, win, mullV, mullH, sill, curtainA, curtainB, rod);

  // Luz de ventana "falsa": mancha de sol en el suelo con parteluces y haces de luz aditivos
  const patchTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.shadowColor = '#fff'; ctx.shadowBlur = 10; ctx.fillStyle = '#fff';
    const gap = 12, pw = (w - 40 - gap) / 2, ph = (h - 40 - gap) / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      ctx.fillRect(20 + i * (pw + gap), 20 + j * (ph + gap), pw, ph);
    }
  });
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.0),
    new THREE.MeshBasicMaterial({ map: patchTex, color: 0xffc77a, transparent: true, opacity: 0.32,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  patch.rotation.set(-Math.PI / 2, 0, 0.35);
  patch.position.set(-2.85, 0.006, -1.3);
  patch.renderOrder = 2;
  g.add(patch);

  const D = new THREE.Vector3(3, -3.4, -1.5).normalize(); // dirección del sol
  const shaftTex = canvasTex(64, 256, (ctx, w, h) => {
    const gx = ctx.createLinearGradient(0, 0, w, 0);
    gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gx; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-in';
    const gy = ctx.createLinearGradient(0, 0, 0, h);
    gy.addColorStop(0, 'rgba(0,0,0,0.9)'); gy.addColorStop(0.6, 'rgba(0,0,0,0.5)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gy; ctx.fillRect(0, 0, w, h);
  });
  const shaftMats = [];
  [-1.0, 0.0].forEach((zc) => {
    for (let j = 0; j < 2; j++) { // dos planos cruzados por haz para que no desaparezcan de canto
      const mat = new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xffd9a0, transparent: true, opacity: 0.1,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.9), mat);
      m.position.set(-4.5, 1.9, zc).addScaledVector(D, 1.45);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().negate());
      if (j) m.rotateOnAxis(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      m.renderOrder = 2;
      shaftMats.push(mat);
      g.add(m);
    }
  });

  // Motas de polvo flotando en el haz
  const N = 36, dust = new Float32Array(N * 3), seeds = [];
  for (let i = 0; i < N; i++) {
    dust[i * 3] = -4.2 + Math.random() * 2.6;
    dust[i * 3 + 1] = 0.4 + Math.random() * 1.9;
    dust[i * 3 + 2] = -2.2 + Math.random() * 2.8;
    seeds.push(Math.random() * 6.28);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  const dustPts = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    map: dotTex(), size: 0.04, color: 0xfff1c9, transparent: true, opacity: 0.6,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
  }));
  dustPts.frustumCulled = false;
  g.add(dustPts);

  // Pupitres (patas instanciadas) y compañeros de espaldas, mirando a la pizarra
  const persons = [];
  const shirts = [0x7f8ea3, 0xa37f7f, 0x86a37f, 0x9b8ea3, 0xa39b7f, 0x7fa39b];
  const hairs = [0x2b2118, 0x5a3a22, 0x15151a, 0x8a5a2b, 0x3a2a20, 0x1f1a17];
  const skins = [0xd9b38c, 0xc68e63, 0xf0cba5, 0x9d6b45, 0xd9b38c, 0xb97f55];
  const bookColors = [0x3b82f6, 0xef4444, 0x10b981, 0xf59e0b, 0x8b5cf6, 0x14b8a6];
  const deskTopMat = M(0xa27c52, { roughness: 0.5 });
  const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.7, 0.035),
    M(0x2e3440, { metalness: 0.4, roughness: 0.45 }), 24);
  const books = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.025, 0.15), M(0xffffff, { roughness: 0.8 }), 6);
  const mm = new THREE.Matrix4(), bc = new THREE.Color();
  let pi = 0, li = 0;
  for (let r = 0; r < 2; r++) for (let c = -1; c <= 1; c++) {
    const x = c * 1.5 + (r ? 0.3 : 0), z = -1.9 - r * 1.15;
    const top = box(0.72, 0.04, 0.46, deskTopMat); top.position.set(x, 0.72, z);
    [[-0.32, -0.19], [0.32, -0.19], [-0.32, 0.19], [0.32, 0.19]].forEach(([dx, dz]) => {
      mm.makeTranslation(x + dx, 0.35, z + dz);
      legs.setMatrixAt(li++, mm);
    });
    mm.makeRotationY((Math.random() - 0.5) * 0.5).setPosition(x + 0.12, 0.7525, z + 0.02);
    books.setMatrixAt(pi, mm);
    books.setColorAt(pi, bc.set(bookColors[pi % 6]));
    const person = seatedPerson(shirts[pi % 6], skins[pi % 6], hairs[pi % 6]);
    person.position.set(x, 0, z + 0.5);
    person.rotation.y = Math.PI; // de espaldas a la cámara
    persons.push(person);
    g.add(top, person);
    pi++;
  }
  books.instanceColor.needsUpdate = true;
  g.add(legs, books);

  // Profesor junto a la pizarra
  const teacher = new THREE.Group(); teacher.position.set(-1.7, 0, -3.65);
  const tCloth = M(0x3b4a63);
  const tLegs = box(0.26, 0.82, 0.16, M(0x2a2f3a)); tLegs.position.y = 0.41;
  const tTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.34, 2, 8), tCloth); tTorso.position.y = 1.08;
  const tHead = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), M(0xd2a984)); tHead.position.y = 1.5;
  const tHair = new THREE.Mesh(new THREE.SphereGeometry(0.117, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), M(0x3a3a3f));
  tHair.position.y = 1.5;
  const tArm = box(0.06, 0.36, 0.06, tCloth); tArm.position.set(0.22, 1.2, 0.1); tArm.rotation.set(-1.2, 0, -0.3);
  teacher.add(tLegs, tTorso, tHead, tHair, tArm, blob(0.3, 0.25));
  g.add(teacher);

  return {
    group: g,
    background: new THREE.Color(0xcfc2a8),
    fog: new THREE.Fog(0xd8cdb4, 6, 16),
    exposure: 1.08,
    update(t, dt = 0.016) {
      persons.forEach((p, i) => {
        p.rotation.z = Math.sin(t * 0.8 + i * 1.7) * 0.02;
        p.userData.head.position.y = 1.0 + Math.sin(t * 1.1 + i) * 0.006;
        p.userData.head.rotation.y = Math.sin(t * 0.35 + i * 2.3) * 0.25;
      });
      teacher.rotation.y = Math.sin(t * 0.3) * 0.12;
      tArm.rotation.z = -0.3 + Math.sin(t * 0.9) * 0.12;
      shaftMats.forEach((m, i) => { m.opacity = 0.1 + 0.018 * Math.sin(t * 0.45 + i * 1.3); });
      for (let i = 0; i < N; i++) {
        dust[i * 3] += Math.sin(t * 0.3 + seeds[i]) * dt * 0.02;
        dust[i * 3 + 1] += dt * 0.02;
        if (dust[i * 3 + 1] > 2.4) dust[i * 3 + 1] = 0.4;
      }
      dustGeo.attributes.position.needsUpdate = true;
    },
  };
}

// ---------- Escenario 2: Oficina bancaria de día ----------
function buildOficina() {
  const g = room(0x545e6e, 0xb9c2cf, true);
  g.add(new THREE.HemisphereLight(0xf4f7ff, 0x39404d, 1.05));
  const day = new THREE.DirectionalLight(0xffffff, 1.6);
  day.position.set(2.5, 3.5, 2);
  g.add(day);

  [[-1.5, -1], [1.5, -1], [-1.5, -3], [1.5, -3]].forEach(([x, z]) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc, toneMapped: false, fog: false }));
    panel.rotation.x = Math.PI / 2; panel.position.set(x, 3.08, z);
    g.add(panel);
  });

  const win = new THREE.Mesh(new THREE.PlaneGeometry(4, 2),
    new THREE.MeshBasicMaterial({ color: 0xeaf2ff, toneMapped: false, fog: false }));
  win.rotation.y = -Math.PI / 2; win.position.set(4.55, 1.8, -1.5);
  g.add(win);

  const signTex = canvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3b82f6'; ctx.fillRect(30, 40, 48, 48);
    ctx.fillStyle = '#1e293b'; ctx.font = '700 52px Inter, sans-serif';
    ctx.fillText('BANCO NEXUS', 100, 82);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6),
    new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  sign.position.set(0, 2.4, -4.15);
  g.add(sign);

  const sheetTex = canvasTex(256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#f1f5f9'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#3b82f6'; ctx.fillRect(0, 0, w, 22);
    ctx.strokeStyle = '#cbd5e1';
    for (let y = 22; y < h; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (let x = 0; x < w; x += 42) { ctx.beginPath(); ctx.moveTo(x, 22); ctx.lineTo(x, h); ctx.stroke(); }
    ctx.font = '11px "Fira Code", monospace';
    for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) {
      ctx.fillStyle = Math.random() < 0.2 ? '#dc2626' : '#334155';
      ctx.fillText(String(Math.floor(Math.random() * 9000)), c * 42 + 6, 40 + r * 20);
    }
  });
  const persons = [];
  const shirts = [0x5b7fa6, 0xa65b5b, 0x5ba67f, 0x8a6bb0];
  let si = 0;
  [[-1.9, -1.3, 0.25], [1.9, -1.3, -0.25], [-1.9, -2.7, 0.25], [1.9, -2.7, -0.25]].forEach(([x, z, ry]) => {
    const st = new THREE.Group(); st.position.set(x, 0, z); st.rotation.y = ry;
    const pBack = box(1.5, 1.35, 0.05, M(0x8b95a5, { roughness: 1 })); pBack.position.set(0, 0.675, -0.55);
    const pSide = box(0.05, 1.35, 1.1, M(0x8b95a5, { roughness: 1 })); pSide.position.set(-0.75, 0.675, 0);
    const dTop = box(1.2, 0.04, 0.6, M(0xd7dbe2)); dTop.position.y = 0.74;
    const bez = box(0.4, 0.26, 0.03, M(0x14161c)); bez.position.set(0, 1.0, -0.25);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22),
      new THREE.MeshBasicMaterial({ map: sheetTex, toneMapped: false }));
    scr.position.set(0, 1.0, -0.233);
    const person = seatedPerson(shirts[si++ % shirts.length]);
    person.position.set(0, 0, -0.12);
    persons.push(person);
    st.add(pBack, pSide, dTop, bez, scr, person, blob(0.8, 0.22));
    g.add(st);
  });

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.24, 8), M(0x9a5b3c));
  pot.position.set(2.6, 0.12, -3.6);
  const leaf1 = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 5), M(0x3f7a4a));
  leaf1.position.set(2.6, 0.5, -3.6);
  const leaf2 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), M(0x4c8f57));
  leaf2.position.set(2.72, 0.68, -3.55);
  g.add(pot, leaf1, leaf2, blob(0.3, 0.25));

  return {
    group: g,
    background: new THREE.Color(0xaeb8c6),
    fog: new THREE.Fog(0xb9c2cf, 7, 18),
    exposure: 1.1,
    update(t) {
      persons.forEach((p, i) => {
        p.rotation.z = Math.sin(t * 0.9 + i * 2.1) * 0.018;
        p.userData.head.rotation.y = Math.sin(t * 0.5 + i) * 0.15;
      });
    },
  };
}

// ---------- Escenario 3: Guardia nocturna (clima halloween.dev) ----------
function buildNoche() {
  const g = room(0x11151f, 0x0d1119, true);
  g.add(new THREE.HemisphereLight(0x2a3550, 0x05070c, 0.22));
  const moon = new THREE.DirectionalLight(0x7fa8ff, 0.5);
  moon.position.set(0, 3, -3);
  g.add(moon);

  const cityTex = canvasTex(1024, 512, (ctx, w, h) => {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#05070f'); sky.addColorStop(1, '#0b1226');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.5})`;
      ctx.fillRect(Math.random() * w, Math.random() * h * 0.5, 1.5, 1.5);
    }
    ctx.fillStyle = '#e8ecf5'; ctx.beginPath(); ctx.arc(830, 85, 34, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(232,236,245,0.12)'; ctx.beginPath(); ctx.arc(830, 85, 52, 0, 7); ctx.fill();
    const winColors = ['#ffd27f', '#9fd8ff', '#fff2cc', '#ff9f6e'];
    let x = 0;
    while (x < w) {
      const bw = 40 + Math.random() * 60, bh = 120 + Math.random() * 230;
      ctx.fillStyle = '#0a0f1c'; ctx.fillRect(x, h - bh, bw, bh);
      for (let wy = h - bh + 10; wy < h - 12; wy += 14) {
        for (let wx = x + 6; wx < x + bw - 8; wx += 12) {
          if (Math.random() < 0.28) {
            ctx.fillStyle = winColors[Math.floor(Math.random() * winColors.length)];
            ctx.globalAlpha = 0.5 + Math.random() * 0.5;
            ctx.fillRect(wx, wy, 6, 8);
            ctx.globalAlpha = 1;
          }
        }
      }
      if (Math.random() < 0.4) {
        ctx.fillStyle = '#ff3344'; ctx.fillRect(x + bw / 2, h - bh - 4, 3, 3);
      }
      x += bw + 4;
    }
  });
  const city = new THREE.Mesh(new THREE.PlaneGeometry(10, 5),
    new THREE.MeshBasicMaterial({ map: cityTex, toneMapped: false, fog: false }));
  city.position.set(0, 1.9, -6.5);
  g.add(city);

  const wallMat = M(0x0d1119);
  const wL = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3.4), wallMat); wL.position.set(-4.75, 1.7, -4.2);
  const wR = wL.clone(); wR.position.x = 4.75;
  const wB = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.65), wallMat); wB.position.set(0, 0.325, -4.2);
  const wT = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.55), wallMat); wT.position.set(0, 3.125, -4.2);
  const frameMat = M(0x1c2230, { metalness: 0.4, roughness: 0.4 });
  const fH1 = box(5.1, 0.07, 0.08, frameMat); fH1.position.set(0, 0.66, -4.19);
  const fH2 = fH1.clone(); fH2.position.y = 2.85;
  const fV1 = box(0.07, 2.26, 0.08, frameMat); fV1.position.set(-2.5, 1.75, -4.19);
  const fV2 = fV1.clone(); fV2.position.x = 2.5;
  const fV3 = fV1.clone(); fV3.position.x = 0;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.2),
    new THREE.MeshBasicMaterial({ color: 0x9fc0ff, transparent: true, opacity: 0.07, depthWrite: false }));
  glass.position.set(0, 1.75, -4.18);
  g.add(wL, wR, wB, wT, fH1, fH2, fV1, fV2, fV3, glass);

  const lamp = new THREE.Group(); lamp.position.set(-0.78, 0.78, -0.28);
  const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.02, 10), M(0x1c202a, { metalness: 0.5 }));
  lBase.position.y = 0.01;
  const arm1 = box(0.02, 0.3, 0.02, M(0x1c202a, { metalness: 0.5 }));
  arm1.position.set(0.05, 0.16, 0); arm1.rotation.z = -0.35;
  const arm2 = box(0.02, 0.26, 0.02, M(0x1c202a, { metalness: 0.5 }));
  arm2.position.set(0.16, 0.36, 0); arm2.rotation.z = 1.1;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 10, 1, true), M(0x22262f, { metalness: 0.5, side: THREE.DoubleSide }));
  head.position.set(0.28, 0.4, 0); head.rotation.z = 2.4;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe9c4, toneMapped: false }));
  bulb.position.set(0.3, 0.37, 0);
  const spot = new THREE.SpotLight(0xffd9a3, 15, 5, 0.6, 0.7, 1.5);
  spot.position.set(0.3, 0.37, 0);
  spot.target.position.set(0.9, 0, 0.4);
  lamp.add(lBase, arm1, arm2, head, bulb, spot, spot.target);
  g.add(lamp);

  const cab = box(0.6, 0.9, 0.5, M(0x161b26)); cab.position.set(2.2, 0.45, -2.6);
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x330a0e, emissive: 0xff2233, emissiveIntensity: 1.5 });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10), beaconMat);
  beacon.position.set(2.2, 0.95, -2.6);
  const alert = new THREE.PointLight(0xff3344, 2, 5, 1.6);
  alert.position.set(2.2, 1.15, -2.6);
  g.add(cab, beacon, alert, blob(0.45, 0.3));

  return {
    group: g,
    background: new THREE.Color(0x05070c),
    fog: new THREE.Fog(0x05070c, 4.5, 13),
    exposure: 1.0,
    update(t) {
      const pulse = (Math.sin(t * 2.2) + 1) / 2;
      alert.intensity = 1.2 + 3 * pulse;
      beaconMat.emissiveIntensity = 0.6 + 2.4 * pulse;
      spot.intensity = 15 * (0.96 + 0.04 * Math.sin(t * 13.7) * Math.sin(t * 7.3));
    },
  };
}

export function buildEnvironment(id) {
  if (id === 1) return buildAula();
  if (id === 2) return buildOficina();
  return buildNoche();
}