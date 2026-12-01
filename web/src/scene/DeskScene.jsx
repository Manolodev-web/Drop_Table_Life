import { useState, useEffect, useRef } from 'preact/hooks';
import { createEngine } from './engine.js';
import { SCENARIOS } from './world.js';
import nivel1 from '../../../content/nivel1.json';
import PhoneOverlay from '../components/PhoneOverlay.jsx';
import { chatDirector } from '../tutor/chatDirector.js';
import { TutorRL } from '../tutor/tutorRL.js';

// Claves de la partida guardada que se limpian al empezar una nueva
const CLAVES_CHAT_PARTIDA = ['campusos_chat_v1', 'campusos_chat_extras_v1'];

/**
 * Nueva partida: reinicia el progreso del Tutor RL (campusos_tutor_rl_v1) y el chat
 * (campusos_chat_v1 + las reacciones de bloque campusos_chat_extras_v1).
 * Se conservan los hallazgos secretos (campusos_secretos_v1) y la memoria pedagógica del tutor.
 */
function limpiarPartidaAnterior() {
  try { new TutorRL().resetearPartida(); } catch { /* ignore */ }
  CLAVES_CHAT_PARTIDA.forEach((k) => {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
  });
  try {
    // Las apps ya montadas (widget de progreso, chat del móvil) releen su estado al oír 'storage'
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('nexus:partida-reset'));
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

// Etiquetas de prompt (coinciden con engine.js)
const PROMPT_LABELS = {
  monitor: 'Usar ordenador',
  phone: 'Revisar móvil',
  notebook: 'Abrir cuaderno',
  mug: 'Girar taza',
  postit: 'Leer post-it',
};

const SENDER_COLORS = {
  Diego: 'text-sky-400',
  Valeria: 'text-emerald-400',
};

// Plan B obligatorio (DISENO_REFERENCIA): 2D oscuro con parallax + botón directo
function Fallback2D() {
  const [par, setPar] = useState({ x: 0, y: 0 });
  const enter = () => {
    window.fx?.play?.('exito');
    window.dispatchEvent(new CustomEvent('nexus:monitor-click', { detail: { scenario: 1, duracion: 600 } }));
  };
  return (
    <div
      class="absolute inset-0 overflow-hidden bg-gradient-to-b from-[#0b0e14] via-[#0f1115] to-[#05070c]"
      onMouseMove={(e) => setPar({
        x: (e.clientX / window.innerWidth - 0.5) * 2,
        y: (e.clientY / window.innerHeight - 0.5) * 2,
      })}
    >
      <div class="absolute inset-0 flex items-center justify-center"
        style={{ transform: `translate3d(${par.x * -12}px, ${par.y * -8}px, 0)` }}>
        <div class="relative flex flex-col items-center">
          <div class="w-72 h-44 rounded-lg border-4 border-[#1c1f26] bg-[#0f1115] shadow-[0_0_80px_rgba(59,130,246,0.25)] flex flex-col items-center justify-center gap-2">
            <div class="w-10 h-10 rounded-full bg-nexus-accent flex items-center justify-center font-bold text-white">BN</div>
            <p class="text-sm text-nexus-text font-semibold">Banco Nexus OS</p>
            <p class="text-[10px] font-mono text-nexus-muted">DROP TABLE Life;</p>
          </div>
          <div class="w-8 h-6 bg-[#1c1f26]" />
          <div class="w-96 h-3 rounded bg-[#2a2118] shadow-xl" />
          <span class="absolute -left-14 bottom-2 text-3xl"
            style={{ transform: `translate3d(${par.x * 18}px, ${par.y * 12}px, 0)` }}>☕</span>
        </div>
      </div>
      <div class="absolute inset-0 flex flex-col items-center justify-end pb-16 gap-3">
        <h1 class="font-mono text-3xl font-bold text-white">DROP TABLE <span class="text-amber-400">Life;</span></h1>
        <p class="text-nexus-muted text-xs">Modo compatibilidad 2D · WebGL no disponible o pantalla pequeña</p>
        <button onClick={enter}
          class="px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold transition-colors shadow-lg shadow-amber-900/30">
          Entrar al ordenador →
        </button>
      </div>
    </div>
  );
}

// Iconos SVG inline reutilizables
const SignalIcon = () => (
  <svg viewBox="0 0 20 12" class="w-4 h-3 fill-current" aria-hidden="true">
    <path d="M1 9h2v3H1zM5 7h2v5H5zM9 4h2v8H9zM13 1h2v11h-2z" />
  </svg>
);
const WifiIcon = () => (
  <svg viewBox="0 0 20 15" class="w-4 h-3 fill-current" aria-hidden="true">
    <path d="M10 3c-3 0-6 1-8 3l1 1c2-2 4-2.5 7-2.5s5 .5 7 2.5l1-1c-2-2-5-3-8-3zm0 4c-2 0-4 .7-5 2l1 1c1-1 2.5-1.5 4-1.5s3 .5 4 1.5l1-1c-1-1.3-3-2-5-2zm0 4c-1 0-1.8.3-2.5 1l1 1c.4-.4 1-.6 1.5-.6s1.1.2 1.5.6l1-1c-.7-.7-1.5-1-2.5-1z" />
  </svg>
);
const BatteryIcon = () => (
  <svg viewBox="0 0 28 12" class="w-6 h-3" aria-hidden="true">
    <rect x="0.5" y="0.5" width="23" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1" />
    <rect x="2" y="2" width="19" height="8" rx="1.5" fill="currentColor" />
    <rect x="25" y="4" width="2" height="4" rx="0.5" fill="currentColor" opacity="0.5" />
  </svg>
);
const FlashlightIcon = () => (
  <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current" aria-hidden="true">
    <path d="M7 2v8l3 3v9h4v-9l3-3V2H7zm7 8v4h-4v-4h4z" />
  </svg>
);
const CameraIcon = () => (
  <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current" aria-hidden="true">
    <path d="M9 2l-1.5 2H4v16h16V4h-3.5L15 2H9zm3 5a5 5 0 110 10 5 5 0 010-10zm0 2a3 3 0 100 6 3 3 0 000-6z" />
  </svg>
);
const ChevronLeft = () => (
  <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current" aria-hidden="true">
    <path d="M15.4 7.4L14 6l-6 6 6 6 1.4-1.4L10.8 12z" />
  </svg>
);
const VideoIcon = () => (
  <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current" aria-hidden="true">
    <path d="M17 10.5V7a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1v-3.5l4 4v-11l-4 4z" />
  </svg>
);

export default function DeskScene({ active }) {
  const mountRef = useRef(null);
  const ctrl = useRef(null);
  const [ready, setReady] = useState(false);
  const [webglOk, setWebglOk] = useState(true);
  const [menuOpen, setMenuOpen] = useState(true);
  const menuOpenRef = useRef(true);
  const [started, setStarted] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const scenarioRef = useRef(1);
  const [scenario, setScenario] = useState(1);
  const [promptTag, setPromptTag] = useState(null);
  const [transitioning, setTransitioning] = useState(false);
  const [toast, setToast] = useState(null);

  // Teléfono (2 pasos: lock screen → chat oscuro)
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [phoneUnlocked, setPhoneUnlocked] = useState(false);
  const [demoUnlock, setDemoUnlock] = useState(false);
  const [nivel1Aprobado, setNivel1Aprobado] = useState(() => {
    try {
      const raw = localStorage.getItem('campusos_tutor_rl_v1');
      return raw ? (JSON.parse(raw).completados?.length || 0) >= 5 : false;
    } catch { return false; }
  });
  const [phoneReply, setPhoneReply] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('campusos_chat_v1') || '{}');
      return nivel1.celular_inicio.opciones.find((o) => o.id === saved.elegida) || null;
    } catch { return null; }
  });
  const msgContainerRef = useRef(null);
  const hookFiredRef = useRef(false);
  const ringTimerRef = useRef(null);
  const mugAchievementRef = useRef(false);
  const mugLogroRef = useRef(null);
  const [mugLogroVisible, setMugLogroVisible] = useState(false);
  const [mugLogroPendiente, setMugLogroPendiente] = useState(false);

  // Cuaderno (5 temas SQL + paginación)
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [nbPage, setNbPage] = useState(0);

  // Fecha real para lock screen
  const [now] = useState(() => new Date());
  const lockDate = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

  const closePhone = () => {
    setPhoneOpen(false);
    setPhoneUnlocked(false);
  };

  useEffect(() => {
    const syncChat = () => {
      try {
        const saved = JSON.parse(localStorage.getItem('campusos_chat_v1') || '{}');
        setPhoneReply(nivel1.celular_inicio.opciones.find((o) => o.id === saved.elegida) || null);
      } catch { /* ignore */ }
    };
    const syncProgress = () => {
      try {
        const raw = localStorage.getItem('campusos_tutor_rl_v1');
        setNivel1Aprobado(raw ? (JSON.parse(raw).completados?.length || 0) >= 5 : false);
      } catch { /* ignore */ }
    };
    window.addEventListener('nexus:chat-sync', syncChat);
    window.addEventListener('nexus:mision-resuelta', syncProgress);
    return () => {
      window.removeEventListener('nexus:chat-sync', syncChat);
      window.removeEventListener('nexus:mision-resuelta', syncProgress);
    };
  }, []);

  useEffect(() => {
    if (msgContainerRef.current) {
      msgContainerRef.current.scrollTop = msgContainerRef.current.scrollHeight;
    }
  }, [phoneReply, phoneUnlocked]);

  useEffect(() => {
    if (!webglAvailable() || window.innerWidth < 640) { setWebglOk(false); return; }
    try {
      ctrl.current = createEngine(mountRef.current, {
        onPrompt: setPromptTag,
        onTransition: setTransitioning,
        onEscape: () => {
          menuOpenRef.current = true;
          setMenuOpen(true);
        },
        onHint: (text) => setToast({ text, id: Date.now() }),
        onOpenPhone: () => {
          if (ringTimerRef.current) {
            clearTimeout(ringTimerRef.current);
            ringTimerRef.current = null;
          }
          ctrl.current?.setPhoneAlert?.(false);
          setNotebookOpen(false);
          setPhoneOpen(true);
          setPhoneUnlocked(false);
          window.fx?.play?.('notificacion');
        },
        onOpenNotebook: () => {
          setPhoneOpen(false);
          setNotebookOpen(true);
          window.fx?.play?.('pagina');
        },
        onMugClick: (open, clicks, defaultHint) => {
          window.fx?.play?.('tecla');
          if (clicks === 3) {
            setToast({
              text: '☕ ¡3 vueltas al café! Broma del DBA: la cafeína no arregla un DELETE sin WHERE.',
              id: Date.now(),
            });
            if (!mugAchievementRef.current) {
              mugAchievementRef.current = true;
              try {
                const raw = localStorage.getItem('campusos_secretos_v1');
                const sec = raw ? JSON.parse(raw) : {};
                sec.curioso_cafe = true;
                localStorage.setItem('campusos_secretos_v1', JSON.stringify(sec));
              } catch { /* ignore */ }
              setMugLogroVisible(true);
              setMugLogroPendiente(true);
            }
            return;
          }
          if (clicks > 3 && clicks % 3 === 0) {
            setToast({
              text: `☕ Vuelta #${clicks}: ¡El café sigue caliente, pero el parcial no se resuelve solo!`,
              id: Date.now(),
            });
            return;
          }
          setToast({
            text: open
              ? (defaultHint || '☕ Nota bajo la taza: en CampusOS la clave está en tus apuntes (SELECTme). En Banco Nexus usa «nexus».')
              : '☕ La taza vuelve a su posición.',
            id: Date.now(),
          });
        },
        onEnterMonitor: (duracion = 1600) => {
          if (ringTimerRef.current) {
            clearTimeout(ringTimerRef.current);
            ringTimerRef.current = null;
          }
          setPhoneOpen(false);
          setNotebookOpen(false);
          window.fx?.play?.('exito');
          window.dispatchEvent(
            new CustomEvent('nexus:monitor-click', {
              detail: { scenario: scenarioRef.current, duracion },
            })
          );
        },
      });
      setReady(true);
    } catch (err) {
      console.warn('[Escena3D] WebGL falló, activando Plan B:', err);
      setWebglOk(false);
    }
    return () => {
      if (ringTimerRef.current) {
        clearTimeout(ringTimerRef.current);
        ringTimerRef.current = null;
      }
      window.fx?.ambiente?.(null);
      ctrl.current?.dispose();
    };
  }, []);

  useEffect(() => {
    scenarioRef.current = scenario;
    ctrl.current?.setScenario(scenario);
    window.dispatchEvent(new CustomEvent('nexus:scenario-change', { detail: { scenario } }));
  }, [scenario, ready]);
  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);
  useEffect(() => {
    if (!mugLogroPendiente || !mugLogroVisible || !active || !mugLogroRef.current) return;
    const rafId = requestAnimationFrame(() => {
      if (!mugLogroRef.current) return;
      window.dispatchEvent(
        new CustomEvent('nexus:logro', {
          detail: {
            id: 'curioso_cafe',
            nombre: 'Catador SQL',
            elemento: mugLogroRef.current,
          },
        })
      );
      setMugLogroPendiente(false);
    });
    return () => cancelAnimationFrame(rafId);
  }, [mugLogroPendiente, mugLogroVisible, active]);
  useEffect(() => {
    window.fx?.ambiente?.(menuOpen ? null : scenario);
  }, [scenario, menuOpen, ready]);
  useEffect(() => {
    const onOsCerrar = () => {
      window.fx?.ambiente?.(null);
      menuOpenRef.current = true;
      setMenuOpen(true);
    };
    window.addEventListener('nexus:os-cerrar', onOsCerrar);
    return () => window.removeEventListener('nexus:os-cerrar', onOsCerrar);
  }, []);
  useEffect(() => { ctrl.current?.setLookEnabled(started && !menuOpen); }, [started, menuOpen, ready]);
  useEffect(() => { ctrl.current?.setModalOpen?.(phoneOpen || notebookOpen); }, [phoneOpen, notebookOpen, ready]);
  useEffect(() => { ctrl.current?.setActive(active); }, [active, ready]);

  // Cerrar modales con Escape
  useEffect(() => {
    if (!phoneOpen && !notebookOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (phoneOpen) closePhone();
        if (notebookOpen) setNotebookOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phoneOpen, notebookOpen]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  if (!webglOk) return <Fallback2D />;

  const sc = SCENARIOS[scenario];
  const start = () => {
    // Una partida nueva siempre empieza desde cero (0/5 bloques). Si el menú se reabre
    // con Esc en plena partida, "Empezar juego" la reanuda sin borrar nada.
    if (!started) {
      limpiarPartidaAnterior();
      chatDirector.resetear();
      setNivel1Aprobado(false);
      setPhoneReply(null);
    }
    menuOpenRef.current = false;
    setStarted(true); setMenuOpen(false);
    window.fx?.play?.('tecla');
    setToast({ text: '🖱 Mueve el ratón para mirar. Haz clic en el monitor, móvil, cuaderno o taza del escritorio.', id: Date.now() });
    if (!hookFiredRef.current) {
      hookFiredRef.current = true;
      ringTimerRef.current = setTimeout(() => {
        ringTimerRef.current = null;
        if (menuOpenRef.current) {
          hookFiredRef.current = false;
          return;
        }
        ctrl.current?.setPhoneAlert?.(true);
        window.fx?.play?.('ring');
        setToast({
          text: '📱 Diego: "¿Alguien entendió lo que dejó el docente? Revisa tu móvil."',
          id: Date.now(),
        });
      }, 2000);
    }
  };

  // Datos del celular desde content/nivel1.json
  const celular = nivel1.celular_inicio;
  const horaCelular = celular.hora || '10:20';
  const primerMensaje = celular.mensajes_iniciales[0];
  const nombreGrupo = celular.grupo || 'BD — Supervivientes del parcial';
  const horasIniciales = ['10:18', '10:19', horaCelular];

  // Páginas del cuaderno (5 temas SQL + clave SELECTme)
  const paginasCuaderno = [
    ...nivel1.apuntes,
    {
      id: 'resumen_5',
      titulo: 'Tema 5 — Resumen para el Parcial (ORDER BY y DISTINCT)',
      resumen: 'DISTINCT elimina duplicados · ORDER BY ordena ASC (menor a mayor) o DESC (mayor a menor).',
      puntos: [
        'Orden de cláusulas: SELECT DISTINCT ... FROM ... WHERE ... ORDER BY ...',
        'BETWEEN incluye extremos · LIKE usa % · IN compara listas.',
      ],
      ejemplo: 'SELECT DISTINCT carrera FROM estudiantes ORDER BY carrera ASC;',
      regla: 'Revisa siempre el Visor E-R antes de escribir tu consulta.',
    },
  ];

  return (
    <div class="absolute inset-0 z-0">
      <div ref={mountRef} class="absolute inset-0" />

      {/* Viñeta cinematográfica */}
      <div class="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.5) 100%)' }} />

      {active && (
        <>
          {/* Menú inicial estilo The Last Deploy */}
          <div class={`absolute inset-y-0 left-0 z-20 w-[min(92vw,430px)] flex flex-col justify-center gap-5 px-10 bg-gradient-to-r from-black/90 via-black/65 to-transparent transition-all duration-500 ${menuOpen ? 'translate-x-0 opacity-100' : '-translate-x-10 opacity-0 pointer-events-none'}`}>
            <p class="font-mono text-[11px] tracking-[0.35em] text-amber-500/90">BANCO NEXUS · SIMULADOR SQL / RL</p>
            <h1 class="font-mono text-5xl font-bold text-white leading-[1.05]">
              DROP TABLE<br /><span class="text-amber-400 drop-shadow-[0_0_18px_rgba(245,158,11,0.45)]">Life;</span>
            </h1>
            <p class="text-nexus-muted text-sm max-w-xs">
              Aprende SQL. Sobrevive a los tickets del banco. Entrena al agente que hará tu trabajo.
            </p>

            <div class="flex flex-col gap-2 mt-2 max-w-xs">
              <button onClick={start}
                class="px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-left transition-colors shadow-lg shadow-amber-900/30">
                ▶ Empezar juego
              </button>
              <button onClick={() => setChaptersOpen(!chaptersOpen)}
                class="px-5 py-3 rounded-lg border border-nexus-border hover:border-amber-500/50 text-nexus-text text-left transition-colors bg-white/[0.03]">
                {chaptersOpen ? '▾' : '▸'} Capítulos / Escenarios
              </button>

              {chaptersOpen && (
                <div class="flex flex-col gap-1.5 mt-1">
                  {SCENARIOS.slice(1).map((s) => {
                    const locked = !demoUnlock && s.id > 1 && !nivel1Aprobado;
                    return (
                      <button
                        key={s.id}
                        disabled={locked}
                        onClick={() => {
                          if (locked) return;
                          setScenario(s.id);
                          window.fx?.play?.('tecla');
                        }}
                        class={`px-4 py-2.5 rounded-lg text-left border transition-colors ${
                          locked
                            ? 'border-white/5 bg-white/[0.01] opacity-50 cursor-not-allowed'
                            : scenario === s.id
                            ? 'border-amber-500/70 bg-amber-500/10'
                            : 'border-nexus-border bg-white/[0.02] hover:border-nexus-muted'
                        }`}
                      >
                        <div class="flex items-center gap-2">
                          <span class={`font-mono text-xs ${scenario === s.id ? 'text-amber-400' : 'text-nexus-muted'}`}>{s.id}.</span>
                          <span class="text-sm font-medium text-white">{s.nombre}</span>
                          <span class="ml-auto text-[10px] text-nexus-muted">
                            {locked ? '🔒 Próximamente (Aprueba Nivel 1)' : s.lugar}
                          </span>
                        </div>
                        <p class="text-[11px] text-nexus-muted mt-0.5">{s.desc}</p>
                      </button>
                    );
                  })}
                  <label class="flex items-center gap-2 text-[11px] text-slate-400 mt-1 px-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={demoUnlock}
                      onChange={(e) => setDemoUnlock(e.target.checked)}
                      class="accent-amber-500"
                    />
                    Modo Demo (desbloquear todos los niveles)
                  </label>
                </div>
              )}
            </div>

            <div class="text-[11px] text-nexus-muted/80 font-mono mt-3 space-y-1">
              <p>🖱 Ratón: mirar · Rueda: acercarse</p>
              <p>⌨ E / Clic en el monitor: entrar al OS</p>
              <p class="text-nexus-muted/50">Three.js procedural · 0 assets externos</p>
            </div>
          </div>

          {/* Botón discreto único en esquina superior izquierda: solo ☰ Menú */}
          {started && !menuOpen && !transitioning && (
            <button onClick={() => { menuOpenRef.current = true; setMenuOpen(true); }}
              class="absolute top-4 left-4 z-20 px-3 py-1.5 rounded-md bg-black/50 border border-nexus-border backdrop-blur text-xs text-nexus-muted hover:text-white transition-colors">
              ☰ Menú · <span class="text-amber-400/90">{sc.nombre} — {sc.lugar}</span>
            </button>
          )}

          {/* Badge de logro oculto de la taza (Catador SQL) */}
          {mugLogroVisible && !transitioning && (
            <div class="absolute top-4 right-4 z-20 pointer-events-none">
              <span
                data-fx="logro"
                ref={mugLogroRef}
                class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-400/60 bg-slate-950/85 backdrop-blur text-amber-200 text-xs font-semibold shadow-lg"
              >
                🏆 Logro oculto: Catador SQL
              </span>
            </div>
          )}

          {/* === MODAL CELULAR · iPhone (Lock Screen 10:20 → Chat oscuro WhatsApp/iMessage) === */}
          {phoneOpen && (
            <PhoneOverlay
              startUnlocked={false}
              onClose={closePhone}
              onGoToComputer={() => {
                window.fx?.play?.('exito');
                window.dispatchEvent(new CustomEvent('nexus:monitor-click', { detail: { scenario: scenarioRef.current, duracion: 1000 } }));
              }}
            />
          )}

          {/* === MODAL CUADERNO (Papel rayado limpio · 5 temas SQL + clave SELECTme) === */}
          {notebookOpen && (() => {
            const pg = paginasCuaderno[nbPage] || paginasCuaderno[0];
            return (
              <div
                class="fixed inset-0 z-40 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
                onClick={(e) => { if (e.target === e.currentTarget) setNotebookOpen(false); }}
              >
                <div class="w-full max-w-xl rounded-2xl border-2 border-amber-900/60 bg-[#fefcf3] text-slate-800 shadow-[0_25px_70px_rgba(0,0,0,0.65)] overflow-hidden window-enter">
                  {/* Encabezado del cuaderno */}
                  <div class="px-5 py-3 bg-gradient-to-r from-[#1e3a5f] to-[#1e293b] text-amber-50 flex items-center justify-between border-b border-amber-900/30">
                    <div class="flex items-center gap-2.5">
                      <span class="text-base">📒</span>
                      <div>
                        <p class="font-mono text-xs font-semibold tracking-wide">Cuaderno de Apuntes · SQL</p>
                        <p class="text-[10.5px] text-sky-200/80">
                          Tema {nbPage + 1} de {paginasCuaderno.length} · Clave CampusOS: <span class="font-mono font-bold text-amber-300">SELECTme</span>
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setNotebookOpen(false)}
                      class="text-xs px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors"
                    >
                      ✕ Cerrar
                    </button>
                  </div>

                  {/* Hoja rayada con margen rojo */}
                  <div
                    class="relative pl-12 pr-6 py-5 min-h-[320px] space-y-3.5"
                    style={{
                      backgroundColor: '#fefcf3',
                      backgroundImage: 'repeating-linear-gradient(transparent, transparent 27px, rgba(147,197,253,0.45) 28px)',
                    }}
                  >
                    {/* Línea vertical de margen */}
                    <div class="absolute inset-y-0 left-9 w-[2px] bg-rose-300/75 pointer-events-none" />
                    {/* Perforaciones de espiral */}
                    <div class="absolute inset-y-4 left-2.5 flex flex-col justify-between pointer-events-none">
                      {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                        <span key={h} class="w-3 h-3 rounded-full bg-slate-800/20 border border-slate-500/30" />
                      ))}
                    </div>

                    {pg.nota_clave && (
                      <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-yellow-200 border border-yellow-400/90 text-slate-900 font-mono text-xs font-semibold shadow-sm -rotate-1">
                        <span>📌</span>
                        <span>{pg.nota_clave}</span>
                      </div>
                    )}

                    <h3 class="text-base font-bold text-slate-900 leading-snug">{pg.titulo}</h3>
                    <p class="text-[13.5px] text-slate-700 leading-relaxed">{pg.resumen}</p>

                    <ul class="text-[12.5px] text-slate-700 space-y-1.5">
                      {pg.puntos.map((pt, i) => (
                        <li key={i} class="flex items-start gap-2">
                          <span class="text-blue-700 font-bold">•</span>
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>

                    <pre class="p-3 rounded-lg bg-slate-900 text-emerald-300 font-mono text-xs overflow-x-auto shadow-inner border border-slate-700">
                      {pg.ejemplo}
                    </pre>

                    <div class="px-3 py-2 rounded-lg bg-blue-50/90 border border-blue-200 text-xs font-medium text-blue-950">
                      <span class="font-bold text-blue-800">Regla clave:</span> {pg.regla}
                    </div>
                  </div>

                  {/* Paginación */}
                  <div class="px-5 py-3 bg-[#f5efe0] border-t border-amber-200/90 flex items-center justify-between gap-3">
                    <button
                      onClick={() => { setNbPage((p) => Math.max(0, p - 1)); window.fx?.play?.('pagina'); }}
                      disabled={nbPage === 0}
                      class="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium disabled:opacity-35 transition-colors"
                    >
                      ◀ Anterior
                    </button>

                    <div class="flex items-center gap-1.5">
                      {paginasCuaderno.map((p, idx) => (
                        <button
                          key={p.id}
                          onClick={() => {
                            if (idx !== nbPage) window.fx?.play?.('pagina');
                            setNbPage(idx);
                          }}
                          class={`w-6 h-6 rounded-full text-[11px] font-mono font-semibold transition-colors ${
                            nbPage === idx
                              ? 'bg-blue-700 text-white shadow'
                              : 'bg-amber-200/70 text-slate-700 hover:bg-amber-300/80'
                          }`}
                          aria-label={`Ir al tema ${idx + 1}`}
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>

                    <button
                      onClick={() => { setNbPage((p) => Math.min(paginasCuaderno.length - 1, p + 1)); window.fx?.play?.('pagina'); }}
                      disabled={nbPage === paginasCuaderno.length - 1}
                      class="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium disabled:opacity-35 transition-colors"
                    >
                      Siguiente ▶
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Prompt contextual (monitor / móvil / cuaderno / taza / post-it) */}
          {promptTag && started && !menuOpen && !transitioning && !phoneOpen && !notebookOpen && (
            <div class="prompt-pulse absolute bottom-24 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-lg bg-black/80 border border-amber-500/60 backdrop-blur text-sm text-white font-mono pointer-events-none whitespace-nowrap shadow-xl">
              <span class="text-amber-400">[Clic{promptTag === 'monitor' ? ' / E' : ''}]</span>{' '}
              {PROMPT_LABELS[promptTag] || 'Interactuar'}
            </div>
          )}

          {/* Toast de pistas */}
          {toast && !transitioning && (
            <div key={toast.id} class="window-enter absolute bottom-6 left-6 z-20 max-w-sm px-4 py-3 rounded-lg bg-nexus-panel/90 border border-nexus-border backdrop-blur text-sm text-nexus-text shadow-xl pointer-events-none">
              {toast.text}
            </div>
          )}
        </>
      )}
    </div>
  );
}