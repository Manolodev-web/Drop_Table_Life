/**
 * Banco Nexus · fx.js
 * Audio 100 % sintetizado con Web Audio API (0 KB de audio externo) y
 * animaciones sincronizadas con Web Animations API.
 *
 * API global:  window.fx = { play, animar, volumen, silenciar, ambiente }
 *   fx.play(nombre, opts?)          -> boolean (true si sonó)
 *   fx.animar(nombre, el, opts?)    -> Promise (se resuelve al terminar)
 *   fx.volumen(v?)                  -> number (0..1). Sin argumento: lee.
 *   fx.silenciar(bool?)             -> boolean. Sin argumento: alterna.
 *   fx.ambiente(escenario, nivel?)  -> 'aula' | 'lluvia' | null
 * Extras: fx.estado(), fx.duraciones
 *
 * Sonidos: tecla, notificacion, ring, pagina, exito, error, zoom, sello, logro
 * Animaciones: sello, logro, shake (cada una dispara su sonido en el instante
 * exacto del impacto visual, programado con el reloj de audio).
 *
 * Eventos que escucha (docs/CONTRATOS.md):
 *   nexus:monitor-click    -> zoom  (usa detail.duracion en ms = duración del lerp)
 *   nexus:mision-iniciada  -> pagina
 *   nexus:mision-resuelta  -> exito (+ sello si hay [data-fx="sello"] o detail.elemento)
 *   nexus:logro            -> logro (animado si hay [data-fx="logro"] o detail.elemento)
 *
 * Emite: nexus:fx-silencio  { detail: { silenciado } }
 */

// ───────────── Ajustes: toca aquí para afinar a oído ─────────────
const MEZCLA = {
  tecla: 1, notificacion: 1.6, ring: 2.2, pagina: 1.1, exito: 1.2,
  error: 1.1, zoom: 1, sello: 1.1, logro: 1.2, ambiente: 0.6,
  congelar: 1.2, escudo: 1.2,
};
const LS_CLAVE = 'nexus:fx';
const VENTANA_DEDUPE = 0.15;   // s: ignora el mismo sonido repetido dentro de esta ventana
const COALESCENCIA_ANIM = 700; // ms: evita doble animación/sonido si evento y componente coinciden

const BROWSER = typeof window !== 'undefined';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, Number.isFinite(v) ? v : a));
const rnd = (a, b) => a + Math.random() * (b - a);

// ───────────── Estado persistente ─────────────
const estado = { volumen: 0.7, silenciado: false, ambiente: null, ambNivel: 1 };
try {
  const g = JSON.parse(localStorage.getItem(LS_CLAVE) || 'null');
  if (g) { estado.volumen = clamp(g.volumen ?? estado.volumen); estado.silenciado = !!g.silenciado; }
} catch { /* sin localStorage */ }
const guardar = () => {
  try { localStorage.setItem(LS_CLAVE, JSON.stringify({ volumen: estado.volumen, silenciado: estado.silenciado })); } catch { /* ignorar */ }
};

// ───────────── Contexto de audio ─────────────
let ctx = null, master = null, comp = null, salida = null, ruidos = null;
const ganancia = () => (estado.silenciado ? 0 : Math.pow(estado.volumen, 1.6) * 0.8);
const listo = () => !!ctx && ctx.state === 'running';

function asegurarCtx() {
  if (ctx) return ctx;
  const AC = BROWSER && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { ctx = new AC({ latencyHint: 'interactive' }); } catch { return null; }
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 24; comp.ratio.value = 3;
  comp.attack.value = 0.005; comp.release.value = 0.2;
  master = ctx.createGain();
  master.gain.value = ganancia();
  master.connect(comp); comp.connect(ctx.destination);
  return ctx;
}

function aplicarGanancia() {
  if (!master) return;
  const t = ctx.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setTargetAtTime(ganancia(), t, 0.03);
}

// ───────────── Ruido (blanco, rosa, marrón) ─────────────
function ruido(tipo) {
  ruidos = ruidos || {};
  if (ruidos[tipo]) return ruidos[tipo];
  const n = Math.floor(ctx.sampleRate * 3);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  if (tipo === 'rosa') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;    b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;    b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (tipo === 'marron') {
    let last = 0;
    for (let i = 0; i < n; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  } else {
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  const F = 512; // fundido en los bordes para evitar clics al repetir el bucle
  for (let i = 0; i < F; i++) { d[i] *= i / F; d[n - 1 - i] *= i / F; }
  return (ruidos[tipo] = buf);
}

// ───────────── Bloques de síntesis ─────────────
function adsr(param, t, a, pico, d) {
  param.cancelScheduledValues(t);
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(Math.max(pico, 0.0002), t + a);
  param.exponentialRampToValueAtTime(0.0001, t + a + d);
}

function tono({ tipo = 'sine', f, f2 = null, t, a = 0.005, d = 0.2, v = 0.2, filtro = null, destino = salida }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + d);
  adsr(g.gain, t, a, v, d);
  o.connect(g);
  if (filtro) {
    const fl = ctx.createBiquadFilter();
    fl.type = filtro.tipo; fl.frequency.value = filtro.f; fl.Q.value = filtro.q ?? 0.7;
    g.connect(fl); fl.connect(destino);
  } else {
    g.connect(destino);
  }
  o.start(t); o.stop(t + a + d + 0.05);
}

function rafaga({ tipo = 'blanco', t, dur = 0.03, v = 0.3, filtro = 'bandpass', f = 3000, f2 = null, q = 1, a = 0.002, destino = salida }) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruido(tipo);
  fl.type = filtro; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  adsr(g.gain, t, a, v, Math.max(0.005, dur - a));
  s.connect(fl); fl.connect(g); g.connect(destino);
  s.start(t, rnd(0, 2.4)); s.stop(t + dur + 0.05);
}

// ───────────── Sonidos (musicales y suaves) ─────────────
const SONIDOS = {
  // Clic seco de tecla mecánica / madera: "tock" redondo, sin siseo agudo
  tecla(t) {
    const p = 1 + (Math.random() - 0.5) * 0.08;
    // Cuerpo grave (madera/plástico)
    tono({ f: 220 * p, f2: 140 * p, t, a: 0.001, d: 0.035, v: 0.20, filtro: { tipo: 'lowpass', f: 700 } });
    // Ataque medio (roce de tecla, sin agudos chirriantes)
    rafaga({ tipo: 'marron', t, dur: 0.018, v: 0.11, filtro: 'bandpass', f: 1200 * p, q: 3, a: 0.001 });
  },

  // Doble tono cristalino (iMessage / WhatsApp): senos limpios con armónico suave
  notificacion(t) {
    [[987.77, 0], [1318.51, 0.14]].forEach(([f, dt]) => {
      const t0 = t + dt;
      // Fundamental limpia
      tono({ f, t: t0, a: 0.004, d: 0.42, v: 0.13 });
      // Octava abajo para dar cuerpo cálido
      tono({ f: f / 2, t: t0, a: 0.006, d: 0.30, v: 0.045 });
      // Armónico cristalino tenue (no chillón)
      tono({ f: f * 2, t: t0, a: 0.004, d: 0.22, v: 0.028 });
    });
  },

  // Doble vibración audible en parlantes de laptop + tono corto de mensaje
  ring(t) {
    for (let k = 0; k < 2; k++) {
      const t0 = t + k * 0.30, dur = 0.24;
      // Frecuencias audibles en cualquier laptop (195 Hz + armónicos 390 Hz y 585 Hz)
      tono({ f: 195, t: t0, a: 0.015, d: dur - 0.015, v: 0.32, tipo: 'triangle', filtro: { tipo: 'lowpass', f: 900 } });
      tono({ f: 390, t: t0, a: 0.015, d: dur - 0.015, v: 0.16, tipo: 'sine', filtro: { tipo: 'lowpass', f: 1200 } });
      tono({ f: 585, t: t0, a: 0.01, d: dur * 0.7, v: 0.08, tipo: 'sine' });
      rafaga({ tipo: 'marron', t: t0, dur: 0.03, v: 0.12, filtro: 'bandpass', f: 650, q: 1.2, a: 0.002 });
    }
    // Doble ding cristalino de mensaje entrante justo al terminar la vibración
    tono({ f: 987.77, t: t + 0.58, a: 0.004, d: 0.28, v: 0.18 });
    tono({ f: 1318.51, t: t + 0.70, a: 0.004, d: 0.36, v: 0.18 });
  },

  // Papel pasando de página: sedoso, sin agudos ásperos
  pagina(t) {
    rafaga({ tipo: 'rosa', t, dur: 0.22, v: 0.10, filtro: 'bandpass', f: 1400, f2: 3800, q: 0.6, a: 0.04 });
    rafaga({ t: t + 0.10, dur: 0.09, v: 0.035, filtro: 'bandpass', f: 2200, q: 1.5, a: 0.015 });
    for (let j = 0; j < 2; j++) {
      rafaga({
        t: t + 0.04 + j * 0.07 + Math.random() * 0.02,
        dur: 0.010, v: 0.035, f: 2400 + Math.random() * 700, q: 2.5,
      });
    }
  },

  // Acorde ascendente limpio (sube de tono con cada racha consecutiva)
  exito(t, opts = {}) {
    const semitonos = Math.min(Math.max((opts.racha || 1) - 1, 0), 6);
    const mult = Math.pow(2, semitonos / 12);
    const notas = [523.25, 659.25, 783.99, 1046.5].map((f) => f * mult);
    notas.forEach((f, i) => {
      const t0 = t + i * 0.08;
      tono({ f, t: t0, a: 0.008, d: 0.90 - i * 0.08, v: 0.13 });
      tono({ f: f * 2, t: t0, a: 0.006, d: 0.40 - i * 0.04, v: 0.040 });
      rafaga({ t: t0, dur: 0.014, v: 0.018, filtro: 'bandpass', f: 1800, q: 3 });
    });
    [523.25 * mult, 659.25 * mult, 783.99 * mult].forEach((f) => {
      tono({ f, t: t + 0.32, a: 0.03, d: 1.05, v: 0.045 });
    });
  },

  // Efecto cristalino de hielo (Tiempo Muerto)
  congelar(t) {
    [1567.98, 1318.51, 1046.5, 1760].forEach((f, i) => {
      tono({ f, t: t + i * 0.06, a: 0.005, d: 0.45, v: 0.14 });
    });
  },

  // Escudo de sintaxis absorbiendo un error
  escudo(t) {
    tono({ tipo: 'triangle', f: 440, f2: 660, t, a: 0.005, d: 0.25, v: 0.18 });
    tono({ f: 880, t: t + 0.08, a: 0.005, d: 0.30, v: 0.12 });
  },

  // Dos notas descendentes suaves (G4 → E4), amables y no estridentes
  error(t) {
    const notas = [392.00, 329.63];
    notas.forEach((f, i) => {
      const t0 = t + i * 0.16;
      // Fundamental triangular (suave, redondeada)
      tono({ tipo: 'triangle', f, t: t0, a: 0.008, d: 0.34, v: 0.16, filtro: { tipo: 'lowpass', f: 1800 } });
      // Cuerpo seno para calidez
      tono({ f, t: t0, a: 0.006, d: 0.30, v: 0.07 });
    });
  },

  // Whoosh ligero; dura lo mismo que el movimiento de cámara (opts.duracion en ms)
  zoom(t, o = {}) {
    const dur = clamp((o.duracion ?? 1000) / 1000, 0.35, 3, 1);
    rafaga({ tipo: 'rosa', t, dur, v: 0.14, filtro: 'bandpass', f: 220, f2: 1800, q: 0.8, a: dur * 0.55 });
    tono({ f: 65, f2: 150, t, a: dur * 0.35, d: dur * 0.65, v: 0.07, filtro: { tipo: 'lowpass', f: 420 } });
    tono({ f: 130, f2: 85, t: t + dur * 0.93, a: 0.008, d: 0.15, v: 0.05 });
  },

  // Golpe de sello sobre papel: "pon" grave y seco, sin agudos
  sello(t) {
    tono({ f: 110, f2: 48, t, a: 0.002, d: 0.14, v: 0.26, filtro: { tipo: 'lowpass', f: 500 } });
    rafaga({ tipo: 'marron', t, dur: 0.05, v: 0.13, filtro: 'lowpass', f: 600, q: 0.8 });
  },

  // Destello de logro: brillo cristalino pero suave (no perfora el oído)
  logro(t) {
    [[1046.5, 0], [1318.51, 0.08], [1567.98, 0.16], [2093.0, 0.24]].forEach(([f, dt]) => {
      const t0 = t + dt;
      tono({ f, t: t0, a: 0.005, d: 0.52, v: 0.085 });
      tono({ tipo: 'triangle', f: f / 2, t: t0, a: 0.006, d: 0.32, v: 0.030 });
    });
  },
};

// ───────────── play ─────────────
const ultimo = {};
function play(nombre, opts = {}) {
  const gen = SONIDOS[nombre];
  if (!gen) { console.warn(`[fx] sonido desconocido: "${nombre}"`); return false; }
  if (!listo()) { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); return false; }
  if (estado.silenciado) return false;
  const t = ctx.currentTime + 0.005 + Math.max(0, (opts.retraso || 0) / 1000);
  const ventana = nombre === 'tecla' ? 0.03 : VENTANA_DEDUPE;
  if (ultimo[nombre] !== undefined && Math.abs(t - ultimo[nombre]) < ventana) return false;
  ultimo[nombre] = t;
  const bus = ctx.createGain();
  bus.gain.value = (MEZCLA[nombre] ?? 1) * (opts.vol ?? 1);
  bus.connect(master);
  salida = bus;
  try { gen(t, opts); } catch (e) { console.warn(`[fx] error al sintetizar "${nombre}"`, e); return false; }
  return true;
}

// ───────────── Volumen y silencio ─────────────
function volumen(v) {
  if (v === undefined) return estado.volumen;
  estado.volumen = clamp(Number(v));
  guardar(); aplicarGanancia();
  return estado.volumen;
}

function silenciar(v) {
  estado.silenciado = v === undefined ? !estado.silenciado : !!v;
  guardar(); aplicarGanancia();
  if (estado.silenciado) pararAmbiente(); else if (estado.ambiente) iniciarAmbiente(estado.ambiente);
  if (BROWSER) window.dispatchEvent(new CustomEvent('nexus:fx-silencio', { detail: { silenciado: estado.silenciado } }));
  return estado.silenciado;
}

// ───────────── Ambiente ─────────────
let amb = null;

function normalizar(e) {
  if (e == null || e === false) return null;
  const s = String(e).toLowerCase();
  if (/aula|(^|\D)1($|\D)/.test(s)) return 'aula';
  if (/lluvia|noche|(^|\D)3($|\D)/.test(s)) return 'lluvia';
  return null;
}

function capa(tipo, filtro, f, q, nivel, ag) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = ruido(tipo); s.loop = true;
  fl.type = filtro; fl.frequency.value = f; fl.Q.value = q;
  g.gain.value = nivel;
  s.connect(fl); fl.connect(g); g.connect(ag);
  s.start(0, rnd(0, 2));
  return s;
}

// AULA · sin ruido blanco: solo un pulso sub-bass casi imperceptible (~ -32 dB)
// más eventos esporádicos muy suaves (hojas, pasos lejanos).
function montarAula(ag, nodos, timers) {
  // Aire acondicionado distante (55 Hz, casi inaudible pero cálido)
  const hum = ctx.createOscillator(), hg = ctx.createGain();
  hum.type = 'sine'; hum.frequency.value = 55;
  hg.gain.value = 0.014;
  hum.connect(hg); hg.connect(ag); hum.start(); nodos.push(hum);

  // Segundo armónico (110 Hz) muy tenue para evitar sensación de "tono puro"
  const hum2 = ctx.createOscillator(), hg2 = ctx.createGain();
  hum2.type = 'sine'; hum2.frequency.value = 110;
  hg2.gain.value = 0.004;
  hum2.connect(hg2); hg2.connect(ag); hum2.start(); nodos.push(hum2);

  // Progresión cálida Lo-Fi Rhodes (Fmaj7 → Em7 → Dm7 → Cmaj7) muy suave para estudiar
  const acordes = [
    [174.61, 220.00, 261.63, 329.63], // Fmaj7
    [164.81, 196.00, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.00, 261.63], // Dm7
    [130.81, 164.81, 196.00, 246.94], // Cmaj7
  ];
  let idxAcorde = 0;
  const tocarAcordeLofi = () => {
    if (!amb || amb.ag !== ag) return;
    salida = ag;
    const t = ctx.currentTime + 0.05;
    const notas = acordes[idxAcorde % acordes.length];
    idxAcorde += 1;
    notas.forEach((f, i) => {
      tono({
        tipo: 'triangle',
        f,
        t: t + i * 0.04,
        a: 0.35,
        d: 3.4,
        v: 0.022,
        filtro: { tipo: 'lowpass', f: 950 },
      });
    });
  };
  tocarAcordeLofi();
  timers.push(setInterval(tocarAcordeLofi, 4200));
}

// LLUVIA · cálida y lejana: sin highpass agudo, con más cuerpo grave
function montarLluvia(ag, nodos, timers) {
  // Cuerpo cálido principal (rosa con lowpass bajo = lluvia suave)
  nodos.push(capa('rosa', 'lowpass', 850, 0.5, 0.045, ag));
  // Retumbe grave (marron lowpass = trueno lejano)
  nodos.push(capa('marron', 'lowpass', 300, 0.6, 0.045, ag));
  // Textura media sutil (sin pasar de ~2 kHz para no silbar)
  nodos.push(capa('rosa', 'bandpass', 2200, 1.1, 0.010, ag));

  const gotas = () => {
    if (!amb || amb.ag !== ag) return;
    salida = ag;
    const n = Math.round(rnd(2, 5));
    for (let i = 0; i < n; i++) {
      rafaga({
        t: ctx.currentTime + rnd(0.05, 0.4),
        dur: 0.016, v: rnd(0.008, 0.020),
        filtro: 'bandpass', f: rnd(1800, 3200), q: 3, a: 0.002,
      });
    }
    if (Math.random() < 0.15) {
      // Gota gruesa en el cristal (más cálida, marrón, sin chirrido)
      rafaga({
        tipo: 'marron', t: ctx.currentTime + rnd(0.02, 0.3),
        dur: 0.045, v: 0.028,
        filtro: 'bandpass', f: rnd(600, 900), q: 3, a: 0.002,
      });
    }
  };
  timers.push(setInterval(gotas, 500));
}

function pararAmbiente() {
  if (!amb) return;
  const a = amb;
  amb = null;
  a.timers.forEach((id) => { clearTimeout(id); clearInterval(id); });
  try { a.ag.gain.cancelScheduledValues(ctx.currentTime); a.ag.gain.setTargetAtTime(0, ctx.currentTime, 0.25); } catch { /* ignorar */ }
  setTimeout(() => {
    a.nodos.forEach((n) => { try { n.stop(); } catch { /* ya parado */ } });
    try { a.ag.disconnect(); } catch { /* ignorar */ }
  }, 1500);
}

function iniciarAmbiente(nombre) {
  if (amb && amb.nombre === nombre) return;
  pararAmbiente();
  if (!nombre || !listo() || estado.silenciado) return;
  const ag = ctx.createGain();
  ag.gain.value = 0.0001;
  ag.connect(master);
  const nodos = [], timers = [];
  amb = { nombre, ag, nodos, timers };
  if (nombre === 'aula') montarAula(ag, nodos, timers); else montarLluvia(ag, nodos, timers);
  ag.gain.setTargetAtTime((MEZCLA.ambiente ?? 1) * estado.ambNivel, ctx.currentTime, 0.6);
}

/** ambiente(1|'aula') aula suave · ambiente(3|'lluvia') lluvia nocturna · ambiente(null) apagar */
function ambiente(escenario, nivel) {
  const nombre = normalizar(escenario);
  if (nivel !== undefined) estado.ambNivel = clamp(Number(nivel), 0, 2);
  estado.ambiente = nombre;
  if (nombre === null) pararAmbiente(); else iniciarAmbiente(nombre);
  return nombre;
}

// ───────────── Animaciones (Web Animations API) ─────────────
// Solo se animan propiedades individuales (scale, translate, opacity, filter) y el
// fotograma final es el estado natural del elemento: no pisan tu `transform` ni Tailwind.
const ANIM = {
  sello: {
    dur: 620, sonido: 'sello', impacto: 0.42,
    keyframes: [
      { opacity: 0, scale: 2.4, filter: 'blur(2px)', offset: 0, easing: 'cubic-bezier(.5,0,.85,.35)' },
      { opacity: 1, scale: 1, filter: 'brightness(1.5) blur(0px)', offset: 0.42, easing: 'ease-out' },
      { scale: 0.94, offset: 0.55 },
    ],
  },
  logro: {
    dur: 760, sonido: 'logro', impacto: 0.28,
    keyframes: [
      { opacity: 0, scale: 0.5, offset: 0, easing: 'cubic-bezier(.2,.9,.3,1.4)' },
      { opacity: 1, scale: 1.14, filter: 'drop-shadow(0 0 14px rgba(255,214,102,.95))', offset: 0.28, easing: 'ease-in-out' },
      { scale: 1, offset: 0.5 },
    ],
  },
  shake: {
    dur: 420, sonido: 'error', impacto: 0.03,
    keyframes: [
      { translate: '0px 0px', offset: 0 },
      { translate: '-7px 0px', offset: 0.1 },
      { translate: '6px 0px', offset: 0.25 },
      { translate: '-5px 0px', offset: 0.4 },
      { translate: '4px 0px', offset: 0.55 },
      { translate: '-2px 0px', offset: 0.75 },
    ],
  },
};
const duraciones = { sello: ANIM.sello.dur, logro: ANIM.logro.dur, shake: ANIM.shake.dur };

const recientes = new Map(); // nombre -> { t, el, promesa }
const activas = new WeakMap(); // el -> Animation

function resolverEl(x) {
  if (!x) return null;
  if (typeof x === 'string') return BROWSER ? document.querySelector(x) : null;
  if (typeof x === 'object' && 'current' in x) return x.current;
  return x;
}

/**
 * animar('sello'|'logro'|'shake', elemento|ref|selector, { duracion?, sonido? })
 * El sonido se programa en el reloj de audio para caer en el instante del impacto visual
 * (desfase máximo ≈ 1 fotograma). Con `el` nulo solo suena y devuelve una promesa que
 * dura lo mismo que la animación (útil para tweens propios de objetos 3D).
 */
function animar(nombre, elemento, opts = {}) {
  const cfg = ANIM[nombre];
  if (!cfg) { console.warn(`[fx] animación desconocida: "${nombre}"`); return Promise.resolve(); }
  const el = resolverEl(elemento);
  const dur = opts.duracion ?? cfg.dur;
  const ahora = BROWSER ? performance.now() : Date.now();

  let conSonido = opts.sonido !== false;
  const prev = recientes.get(nombre);
  if (prev && ahora - prev.t < COALESCENCIA_ANIM) {
    if (prev.el === el) return prev.promesa;
    conSonido = false;
  }
  if (conSonido) play(cfg.sonido, { retraso: dur * cfg.impacto });

  const reducir = BROWSER && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let promesa;
  if (el && typeof el.animate === 'function' && !reducir) {
    try { activas.get(el)?.cancel(); } catch { /* ignorar */ }
    const anim = el.animate(cfg.keyframes, { duration: dur, easing: 'linear' });
    activas.set(el, anim);
    promesa = anim.finished.then(() => undefined, () => undefined);
  } else {
    promesa = new Promise((r) => setTimeout(r, reducir ? 0 : dur));
  }
  recientes.set(nombre, { t: ahora, el, promesa });
  return promesa;
}

// ───────────── Eventos del contrato ─────────────
const escuchas = [];
function on(target, ev, fn, opts) {
  target.addEventListener(ev, fn, opts);
  escuchas.push([target, ev, fn, opts]);
}

function desbloquear() {
  if (listo()) return;
  if (!asegurarCtx()) return;
  ctx.resume().then(() => {
    aplicarGanancia();
    if (estado.ambiente) iniciarAmbiente(estado.ambiente);
  }).catch(() => {});
}

if (BROWSER) {
  window.__nexusFxLimpiar?.(); // recarga en caliente (Vite HMR): evita escuchas duplicadas

  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => on(window, ev, desbloquear, { capture: true, passive: true }));

  on(document, 'visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });

  on(window, 'nexus:monitor-click', (e) => { desbloquear(); play('zoom', { duracion: e.detail?.duracion }); });
  on(window, 'nexus:mision-iniciada', () => { play('pagina'); });
  on(window, 'nexus:mision-resuelta', (e) => {
    play('exito');
    const el = resolverEl(e.detail?.elemento) || document.querySelector('[data-fx="sello"]');
    if (el) animar('sello', el);
  });
  on(window, 'nexus:logro', (e) => {
    const el = resolverEl(e.detail?.elemento) || document.querySelector('[data-fx="logro"]');
    if (el) animar('logro', el); else play('logro');
  });

  window.__nexusFxLimpiar = () => {
    escuchas.forEach(([t, ev, fn, o]) => t.removeEventListener(ev, fn, o));
    pararAmbiente();
    try { ctx?.close(); } catch { /* ignorar */ }
  };
}

// ───────────── API pública ─────────────
const fx = {
  play, animar, volumen, silenciar, ambiente,
  estado: () => ({ volumen: estado.volumen, silenciado: estado.silenciado, ambiente: estado.ambiente }),
  duraciones,
};
if (BROWSER) window.fx = fx;

export { fx };
export default fx;