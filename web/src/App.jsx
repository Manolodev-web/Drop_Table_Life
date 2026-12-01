// web/src/App.jsx
import { useState, useEffect, useRef } from 'preact/hooks';
import DeskScene from './scene/DeskScene.jsx';
import LockScreen from './components/LockScreen.jsx';
import TopBar from './components/TopBar.jsx';
import Dock from './components/Dock.jsx';
import Window from './components/Window.jsx';
import MailApp from './components/Apps/MailApp.jsx';
import SqlTerminalApp from './components/Apps/SqlTerminalApp.jsx';
import AcademyApp from './components/Apps/AcademyApp.jsx';
import RlPanelApp from './components/Apps/RlPanelApp.jsx';
import RankingIcpcApp from './components/Apps/RankingIcpcApp.jsx';
import PhoneOverlay from './components/PhoneOverlay.jsx';
import { icpcEngine } from './tutor/icpcRlEngine.js';
import { chatDirector } from './tutor/chatDirector.js';
import ChatApp from './components/Apps/ChatApp.jsx';
import PhoneChatApp from './components/Apps/PhoneChatApp.jsx';
import ErViewerApp from './components/Apps/ErViewerApp.jsx';
import NotesApp from './components/Apps/NotesApp.jsx';
import GitHubApp from './components/Apps/GitHubApp.jsx';

const TITLES = {
  mail: 'Correo / Misiones',
  chat: 'Mensajes',
  sql: 'Terminal SQL',
  academy: 'Práctica SQL · CampusOS',
  er: 'Visor E-R Universitario',
  notes: 'Apuntes de Base de Datos',
  rl: 'Progreso y Tutor RL',
  ranking: 'Ranking ICPC (En vivo)',
  github: 'GitHub / PRs',
  secret_file: 'NO_ABRIR.txt',
};

const SECRETOS_STORAGE_KEY = 'campusos_secretos_v1';

function leerSecretos() {
  try {
    const raw = localStorage.getItem(SECRETOS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

function guardarSecretos(secretos) {
  try { localStorage.setItem(SECRETOS_STORAGE_KEY, JSON.stringify(secretos)); } catch { /* ignore */ }
}

const PARCIAL_BLOQUES = [
  { num: 1, id: 'b1_select', label: 'Fundamentos y SELECT' },
  { num: 2, id: 'b2_where', label: 'WHERE y operadores' },
  { num: 3, id: 'b3_avanzada', label: 'BETWEEN · LIKE · IN' },
  { num: 4, id: 'b4_order_distinct', label: 'ORDER BY y DISTINCT' },
  { num: 5, id: 'b5_parcial', label: 'Reto del parcial' },
];

function leerCompletadosTutor() {
  try {
    const raw = localStorage.getItem('campusos_tutor_rl_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.completados) ? parsed.completados : [];
  } catch { return []; }
}

/* -------------------- Toasts -------------------- */
const TOAST_TONES = {
  error: { bg: 'bg-[#ff453a]', glyph: 'M12 7v6M12 17h.01' },
  exito: { bg: 'bg-[#30d158]', glyph: 'M5 12.5l4.5 4.5L19 7.5' },
  info: { bg: 'bg-[#0a84ff]', glyph: 'M12 11v6M12 7.5h.01' },
};

function Toasts({ toasts, appName = 'CampusOS', isLight = false }) {
  return (
    <div class="fixed top-9 right-3 z-[60] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => {
        const tone = TOAST_TONES[t.tipo] || TOAST_TONES.info;
        return (
          <div
            key={t.id}
            class={`notif-enter pointer-events-auto w-[340px] flex items-start gap-2.5 px-3 py-2.5 rounded-[16px] ${
              isLight
                ? 'bg-white/85 backdrop-blur-2xl backdrop-saturate-150 border border-black/[0.08] shadow-[0_12px_36px_rgba(0,0,0,0.25)] text-neutral-900'
                : 'bg-[#2a2a2c]/80 backdrop-blur-2xl backdrop-saturate-150 border border-white/[0.12] shadow-[0_12px_36px_rgba(0,0,0,0.5)] text-white'
            }`}
          >
            <div class={`w-8 h-8 rounded-[8px] shrink-0 flex items-center justify-center ${tone.bg}`}>
              <svg class="w-[18px] h-[18px] text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d={tone.glyph} />
              </svg>
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline justify-between gap-2">
                <p class={`text-[13px] font-semibold truncate ${isLight ? 'text-neutral-900' : 'text-white/90'}`}>{appName}</p>
                <span class={`text-[11px] shrink-0 ${isLight ? 'text-neutral-500' : 'text-white/40'}`}>ahora</span>
              </div>
              <p class={`text-[12.5px] leading-snug mt-px ${isLight ? 'text-neutral-700' : 'text-white/70'}`}>{t.texto}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------- Widget: reloj/fecha (Frosted Light Glass) -------------------- */
function ClockWidget() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  const hora = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dia = now.toLocaleDateString('es-ES', { weekday: 'long' });
  const fecha = now.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace(/\./g, '');

  return (
    <div class="rounded-[22px] light-glass-soft px-4 py-3 pointer-events-auto select-none min-w-[136px]">
      <p class="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#e0405b]">{dia}</p>
      <p class="text-[34px] font-light text-neutral-900 leading-none tracking-[-0.02em] tabular-nums mt-1">{hora}</p>
      <p class="text-[12px] text-neutral-500 mt-1.5 capitalize">{fecha}</p>
    </div>
  );
}

/* -------------------- Widget: progreso del parcial (Frosted Light Glass) -------------------- */
function ParcialProgressWidget({ completados, onOpenAcademy }) {
  const isDone = (b) =>
    completados.includes(b.id) || completados.includes(b.num) || completados.includes(String(b.num));
  const hechos = PARCIAL_BLOQUES.filter(isDone).length;
  const pct = Math.round((hechos / PARCIAL_BLOQUES.length) * 100);

  return (
    <div
      onClick={onOpenAcademy}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onOpenAcademy?.(); }}
      class="group rounded-[22px] light-glass-soft hover:shadow-[0_16px_44px_-10px_rgba(0,0,0,0.28)] p-3.5 pointer-events-auto select-none w-[224px] cursor-pointer transition-shadow"
      title="Abrir Práctica SQL"
    >
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-1.5">
          <span class="w-5 h-5 rounded-full bg-[#0a84ff] flex items-center justify-center shadow-sm">
            <svg class="w-3 h-3 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true">
              <path d="M8 7h11M8 12h11M8 17h11M4 7h.01M4 12h.01M4 17h.01" />
            </svg>
          </span>
          <p class="text-[12px] font-semibold text-[#0a84ff]">Progreso del Parcial</p>
        </div>
        <span class="text-[22px] leading-none font-light text-neutral-900 tabular-nums">{hechos}</span>
      </div>
      <p class="text-[11px] text-neutral-500 text-right -mt-0.5">de {PARCIAL_BLOQUES.length} bloques</p>

      <div class="mt-1.5 mb-2.5 h-1 w-full rounded-full bg-black/[0.08] overflow-hidden">
        <div
          class="h-full rounded-full bg-[#0a84ff] transition-all duration-500"
          style={{ width: `${Math.max(pct, hechos > 0 ? 12 : 0)}%` }}
        />
      </div>

      <ul class="space-y-1.5">
        {PARCIAL_BLOQUES.map((b) => {
          const done = isDone(b);
          return (
            <li key={b.id} class="flex items-center gap-2 text-[11.5px] leading-tight">
              <span
                class={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                  done ? 'bg-[#0a84ff] border-[#0a84ff] text-white' : 'border-neutral-400/60'
                }`}
              >
                {done && (
                  <svg class="w-2.5 h-2.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2.5 6.2 5 8.6 9.5 3.6" />
                  </svg>
                )}
              </span>
              <span class={done ? 'text-neutral-400 line-through' : 'text-neutral-800'}>
                {b.num}. {b.label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* -------------------- Widget: carpeta Apuntes_BD -------------------- */
function FolderIcon({ onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onDblClick={onOpen}
      class="flex flex-col items-center gap-1 group pointer-events-auto select-none p-1.5 rounded-[8px] hover:bg-white/10 focus:outline-none"
      title="Abrir Apuntes de Base de Datos"
    >
      <div class="relative w-14 h-12 transition-transform duration-150 group-active:scale-95 drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]">
        <svg viewBox="0 0 64 54" class="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="macFolderBack" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#52b4f5" />
              <stop offset="100%" stop-color="#2f8fe8" />
            </linearGradient>
            <linearGradient id="macFolderFront" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#7ccbfd" />
              <stop offset="22%" stop-color="#4fb0f8" />
              <stop offset="100%" stop-color="#2d86e4" />
            </linearGradient>
          </defs>
          <path
            d="M4 11 C4 7.7 6.7 5 10 5 H23.5 C25.6 5 27.5 6.1 28.6 7.8 L30.6 11 H54 C57.3 11 60 13.7 60 17 V45 C60 48.3 57.3 51 54 51 H10 C6.7 51 4 48.3 4 45 Z"
            fill="url(#macFolderBack)"
          />
          <rect x="4" y="15" width="56" height="36" rx="6" fill="url(#macFolderFront)" />
          <line x1="8" y1="16.2" x2="56" y2="16.2" stroke="rgba(255,255,255,0.4)" stroke-width="1" stroke-linecap="round" />
        </svg>
      </div>
      <span class="text-[12px] text-white font-medium px-1.5 py-px rounded-[4px] [text-shadow:0_1px_2px_rgba(0,0,0,0.55)] group-hover:bg-white/15 group-focus:bg-[#0a62e0]">
        Apuntes_BD
      </span>
    </button>
  );
}

/* -------------------- Widget: archivo secreto NO_ABRIR.txt -------------------- */
function SecretFileIcon({ onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      onDblClick={onOpen}
      class="flex flex-col items-center gap-1 group pointer-events-auto select-none p-1.5 rounded-[8px] hover:bg-white/10 focus:outline-none"
      title="Abrir NO_ABRIR.txt"
    >
      <div class="relative w-12 h-14 transition-transform duration-150 group-active:scale-95 drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]">
        <svg viewBox="0 0 48 58" class="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="macDocPage" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#fbfbfd" />
              <stop offset="100%" stop-color="#d6d6dc" />
            </linearGradient>
          </defs>
          <path
            d="M6 4 H32 L42 14 V52 C42 54.2 40.2 56 38 56 H10 C7.8 56 6 54.2 6 52 V4 Z"
            fill="url(#macDocPage)"
            stroke="rgba(0,0,0,0.25)"
            stroke-width="0.8"
          />
          <path d="M32 4 V14 H42 Z" fill="#c2c2c9" />
          <rect x="12" y="22" width="24" height="2.4" rx="1.2" fill="#9a9aa3" />
          <rect x="12" y="29" width="20" height="2.4" rx="1.2" fill="#b0b0b8" />
          <rect x="12" y="36" width="22" height="2.4" rx="1.2" fill="#b0b0b8" />
          <rect x="12" y="44" width="14" height="3.4" rx="1.7" fill="#ff9f0a" fill-opacity="0.9" />
        </svg>
      </div>
      <span class="text-[12px] text-white font-medium px-1.5 py-px rounded-[4px] [text-shadow:0_1px_2px_rgba(0,0,0,0.55)] group-hover:bg-white/15 group-focus:bg-[#0a62e0]">
        NO_ABRIR.txt
      </span>
    </button>
  );
}

/* -------------------- App -------------------- */
export default function App() {
  const [view, setView] = useState('mesa');
  const [scenario, setScenario] = useState(1);
  const [osMounted, setOsMounted] = useState(false);
  const [isLocked, setIsLocked] = useState(true);
  const [openWindows, setOpenWindows] = useState([]);
  const [activeWindow, setActiveWindow] = useState(null);
  const [minimizedWindows, setMinimizedWindows] = useState(() => new Set());
  const [zMap, setZMap] = useState({});
  const [toasts, setToasts] = useState([]);
  const [phoneOverlayOpen, setPhoneOverlayOpen] = useState(false);
  const [liveNotif, setLiveNotif] = useState(null);
  const [badges, setBadges] = useState(() => {
    const st = chatDirector.getEstado();
    return { chat: st.chat.noLeidos || 0, mail: st.correosNoLeidos || 0 };
  });

  useEffect(() => {
    const onDirector = (e) => {
      const st = e.detail || chatDirector.getEstado();
      setBadges((b) => ({
        ...b,
        chat: st.chat?.noLeidos || 0,
        mail: st.correosNoLeidos || 0,
      }));
      if (st.chat?.ultimaNotif) {
        setLiveNotif(st.chat.ultimaNotif);
      }
    };
    window.addEventListener('nexus:chat-director-update', onDirector);
    return () => window.removeEventListener('nexus:chat-director-update', onDirector);
  }, []);
  const [completadosParcial, setCompletadosParcial] = useState(leerCompletadosTutor);
  const [secretos, setSecretos] = useState(leerSecretos);
  const [curiosoPendienteFx, setCuriosoPendienteFx] = useState(false);
  const curiosoRef = useRef(null);

  const isLight = scenario === 1;

  // Contrato: Escena 3D → Interfaz
  useEffect(() => {
    const onMonitorClick = (e) => {
      if (e.detail?.scenario) setScenario(e.detail.scenario);
      setOsMounted(true);
      setView('os');
    };
    const onScenarioChange = (e) => {
      if (e.detail?.scenario) setScenario(e.detail.scenario);
    };
    window.addEventListener('nexus:monitor-click', onMonitorClick);
    window.addEventListener('nexus:scenario-change', onScenarioChange);
    return () => {
      window.removeEventListener('nexus:monitor-click', onMonitorClick);
      window.removeEventListener('nexus:scenario-change', onScenarioChange);
    };
  }, []);

  // Contrato: Interfaz → Escena 3D / FX + competencia ICPC en Nivel 1
  useEffect(() => {
    if (!isLocked) window.dispatchEvent(new CustomEvent('nexus:os-ready'));
    if (isLocked || view !== 'os' || scenario !== 1) icpcEngine.detener();
  }, [isLocked, view, scenario]);

  // Sincronizar progreso del parcial con localStorage
  useEffect(() => {
    const syncProgreso = () => setCompletadosParcial(leerCompletadosTutor());
    window.addEventListener('storage', syncProgreso);
    window.addEventListener('nexus:toast', syncProgreso);
    return () => {
      window.removeEventListener('storage', syncProgreso);
      window.removeEventListener('nexus:toast', syncProgreso);
    };
  }, []);

  // FX de logro oculto "Curioso"
  useEffect(() => {
    if (!curiosoPendienteFx) return;
    const rafId = requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent('nexus:logro', {
        detail: { id: 'curioso', nombre: 'Curioso', elemento: curiosoRef.current },
      }));
      window.dispatchEvent(new CustomEvent('nexus:toast', {
        detail: { texto: '🏆 Logro oculto desbloqueado: Curioso', tipo: 'exito' },
      }));
      setCuriosoPendienteFx(false);
    });
    return () => cancelAnimationFrame(rafId);
  }, [curiosoPendienteFx]);

  // Toasts + eventos de misión + chat + abrir app
  useEffect(() => {
    const addToast = (e) => {
      const id = Date.now() + Math.random();
      const texto = e.detail?.texto || 'Notificación';
      const tipo = e.detail?.tipo || 'info';
      setToasts((prev) => [...prev, { id, texto, tipo }]);
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
    };
    const onMisionIniciada = (e) => console.log('[OS] Misión iniciada:', e.detail.id);
    const onMisionResuelta = (e) => console.log('[OS] Misión resuelta:', e.detail.id, 'Puntos:', e.detail.puntos);
    const onChatNuevo = () => {
      if (activeWindow !== 'chat') setBadges((b) => ({ ...b, chat: (b.chat || 0) + 1 }));
    };
    const onMisionResueltaResetBadge = (e) => {
      if (e.detail?.id) setBadges((b) => ({ ...b, mail: Math.max(0, (b.mail || 0) - 1) }));
    };
    const onOpenApp = (e) => {
      const appId = e.detail?.appId;
      if (!appId) return;
      setOpenWindows((prev) => (prev.includes(appId) ? prev : [...prev, appId]));
      setMinimizedWindows((prev) => {
        const next = new Set(prev);
        next.delete(appId);
        return next;
      });
      setActiveWindow(appId);
      setZMap((prev) => {
        const maxZ = Math.max(10, ...Object.values(prev), 0);
        return { ...prev, [appId]: maxZ + 1 };
      });
    };

    window.addEventListener('nexus:toast', addToast);
    window.addEventListener('nexus:mision-iniciada', onMisionIniciada);
    window.addEventListener('nexus:mision-resuelta', onMisionResuelta);
    window.addEventListener('nexus:mision-resuelta', onMisionResueltaResetBadge);
    window.addEventListener('nexus:chat-nuevo', onChatNuevo);
    window.addEventListener('nexus:open-app', onOpenApp);
    return () => {
      window.removeEventListener('nexus:toast', addToast);
      window.removeEventListener('nexus:mision-iniciada', onMisionIniciada);
      window.removeEventListener('nexus:mision-resuelta', onMisionResuelta);
      window.removeEventListener('nexus:mision-resuelta', onMisionResueltaResetBadge);
      window.removeEventListener('nexus:chat-nuevo', onChatNuevo);
      window.removeEventListener('nexus:open-app', onOpenApp);
    };
  }, [activeWindow]);

  const bringToFront = (appId) => {
    if (minimizedWindows.has(appId)) return;
    setZMap((prev) => {
      const maxZ = Math.max(10, ...Object.values(prev), 0);
      return { ...prev, [appId]: maxZ + 1 };
    });
    setActiveWindow(appId);
  };

  const toggleWindow = (appId) => {
    if (openWindows.includes(appId) && activeWindow === appId && !minimizedWindows.has(appId)) {
      setActiveWindow(null);
      return;
    }
    if (openWindows.includes(appId) && minimizedWindows.has(appId)) {
      setMinimizedWindows((prev) => {
        const next = new Set(prev);
        next.delete(appId);
        return next;
      });
      bringToFront(appId);
      return;
    }
    if (openWindows.includes(appId)) { bringToFront(appId); return; }
    setOpenWindows((prev) => [...prev, appId]);
    setMinimizedWindows((prev) => {
      const next = new Set(prev);
      next.delete(appId);
      return next;
    });
    setZMap((prev) => {
      const maxZ = Math.max(10, ...Object.values(prev), 0);
      return { ...prev, [appId]: maxZ + 1 };
    });
    setActiveWindow(appId);
    if (badges[appId]) setBadges((b) => ({ ...b, [appId]: 0 }));
  };

  const closeWindow = (appId) => {
    setOpenWindows((prev) => prev.filter((id) => id !== appId));
    setMinimizedWindows((prev) => {
      const next = new Set(prev);
      next.delete(appId);
      return next;
    });
    setZMap((prev) => {
      const next = { ...prev };
      delete next[appId];
      return next;
    });
    if (activeWindow === appId) setActiveWindow(null);
  };

  const minimizeWindow = (appId) => {
    setMinimizedWindows((prev) => new Set([...prev, appId]));
    if (activeWindow === appId) setActiveWindow(null);
  };

  const cambiarEscenario = (nuevo) => {
    setScenario(nuevo);
    setMinimizedWindows(new Set());
    if (nuevo === 1) {
      setOpenWindows(['academy']);
      setActiveWindow('academy');
    } else if (nuevo === 2) {
      setOpenWindows(['mail']);
      setActiveWindow('mail');
    } else {
      setOpenWindows(['github']);
      setActiveWindow('github');
    }
    window.dispatchEvent(new CustomEvent('nexus:acto-cambio', { detail: { numero: nuevo } }));
  };

  const renderWindow = (appId) => {
    const isActive = activeWindow === appId;
    const isMinimized = minimizedWindows.has(appId);
    const z = isActive ? (zMap[appId] || 10) + 1 : zMap[appId] || 10;

    const commonProps = {
      appId,
      title: appId === 'er' && scenario >= 2 ? 'Visor E-R Banco Nexus' : (TITLES[appId] || appId),
      isActive,
      zIndex: z,
      scenario,
      onClose: () => closeWindow(appId),
      onFocus: () => bringToFront(appId),
      onMinimize: () => minimizeWindow(appId),
    };

    const wrapperStyle = isMinimized ? { display: 'none' } : undefined;

    switch (appId) {
      case 'mail':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 720, h: 480 }}>
              <MailApp scenario={scenario} onGoToNivel3={() => cambiarEscenario(3)} />
            </Window>
          </div>
        );
      case 'chat':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 660, h: 480 }}>
              {scenario === 1 ? <PhoneChatApp /> : <ChatApp />}
            </Window>
          </div>
        );
      case 'er':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 680, h: 480 }}>
              <ErViewerApp scenario={scenario} />
            </Window>
          </div>
        );
      case 'sql':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 840, h: 560 }}>
              <SqlTerminalApp scenario={scenario} onGoToNivel3={() => cambiarEscenario(3)} />
            </Window>
          </div>
        );
      case 'academy':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 860, h: 560 }}>
              <AcademyApp
                scenario={scenario}
                activo={view === 'os' && !isLocked}
                onGoToNivel2={() => { setScenario(2); setIsLocked(true); setOpenWindows([]); }}
              />
            </Window>
          </div>
        );
      case 'notes':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 820, h: 540 }}>
              <NotesApp scenario={scenario} />
            </Window>
          </div>
        );
      case 'rl':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 820, h: 560 }}>
              <RlPanelApp scenario={scenario} />
            </Window>
          </div>
        );
      case 'ranking':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 720, h: 480 }}><RankingIcpcApp /></Window>
          </div>
        );
      case 'github':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 820, h: 560 }}>
              <GitHubApp scenario={scenario} />
            </Window>
          </div>
        );
      case 'secret_file':
        return (
          <div style={wrapperStyle}>
            <Window {...commonProps} defaultSize={{ w: 500, h: 360 }}>
              <div class={`h-full p-4 flex flex-col gap-3 text-xs font-mono ${isLight ? 'text-neutral-800' : 'text-white/85'}`}>
                <div class={`flex items-center justify-between border-b pb-2 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
                  <span class="font-semibold">📄 NO_ABRIR.txt · Notas clasificadas</span>
                  {secretos.curioso && (
                    <span
                      data-fx="logro"
                      ref={curiosoRef}
                      class="px-2 py-0.5 rounded-full bg-[#ff9f0a]/15 border border-[#ff9f0a]/40 text-[#ffb340] text-[11px] font-sans font-semibold"
                    >
                      🏆 Logro oculto: Curioso
                    </span>
                  )}
                </div>
                <pre class={`flex-1 p-3 rounded-lg whitespace-pre-wrap leading-relaxed overflow-auto ${
                  isLight ? 'bg-black/[0.06] border border-black/10 text-neutral-800' : 'bg-black/30 border border-white/[0.1] text-white/80'
                }`}>{`-- ARCHIVO CONFIDENCIAL DE DIEGO (NO ABRIR) --

1. Si estás leyendo esto antes del parcial:
   SELECT * FROM respuestas_parcial;
   -- Buen intento 😄 No existe esa tabla.

2. Regla #1 de supervivencia DBA:
   Nunca ejecutes DELETE FROM sin WHERE un viernes a las 17:59.

3. Pista secreta del escritorio 3D:
   ¿Ya intentaste girar la taza de café 3 veces seguidas? ☕

-- Firmado: El que tampoco entendió WHERE al principio.`}</pre>
                <p class={`text-[11px] font-sans ${isLight ? 'text-neutral-500' : 'text-white/45'}`}>
                  Los secretos se guardan aparte y no alteran tu progreso del parcial (X/5).
                </p>
              </div>
            </Window>
          </div>
        );
      default:
        return null;
    }
  };

  const volverALaMesa = () => {
    window.fx?.play?.('tecla');
    setView('mesa');
  };

  const abrirApp = (appId) =>
    window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId } }));

  const abrirSecretFile = () => {
    window.fx?.play?.('pagina');
    abrirApp('secret_file');
    if (!leerSecretos().curioso) {
      const next = { ...leerSecretos(), curioso: true };
      guardarSecretos(next);
      setSecretos(next);
      setCuriosoPendienteFx(true);
    }
  };

  return (
    <div class="relative w-screen h-screen overflow-hidden bg-[#0b0b0d]">
      {/* Wallpaper */}
      {osMounted && (
        <div
          data-scenario={scenario}
          class={`absolute inset-0 z-20 pointer-events-none overflow-hidden mac-aurora ${
            view === 'os' ? 'os-fade-in' : 'hidden'
          }`}
        >
          {/* Ondas de seda: solo tema oscuro (Banco Nexus) */}
          {scenario !== 1 && (
            <>
              <svg class="absolute inset-0 w-full h-full" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <defs>
                  <linearGradient id="wpSilkA" x1="0" y1="0" x2="1" y2="0.6">
                    <stop offset="0" style="stop-color: rgb(var(--wp-a)); stop-opacity: 0.3" />
                    <stop offset="1" style="stop-color: rgb(var(--wp-b)); stop-opacity: 0" />
                  </linearGradient>
                  <linearGradient id="wpSilkB" x1="1" y1="0" x2="0" y2="1">
                    <stop offset="0" style="stop-color: rgb(var(--wp-b)); stop-opacity: 0.2" />
                    <stop offset="1" style="stop-color: rgb(var(--wp-a)); stop-opacity: 0" />
                  </linearGradient>
                  <linearGradient id="wpSilkC" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0" style="stop-color: #ffffff; stop-opacity: 0.06" />
                    <stop offset="1" style="stop-color: #ffffff; stop-opacity: 0" />
                  </linearGradient>
                </defs>
                <path d="M0 640 C280 520 540 760 880 650 S1400 430 1600 540 L1600 900 L0 900 Z" fill="url(#wpSilkA)" />
                <path d="M0 740 C360 650 700 870 1060 760 S1450 620 1600 700 L1600 900 L0 900 Z" fill="url(#wpSilkB)" />
                <path d="M0 250 C320 150 700 330 1010 200 S1420 60 1600 140 L1600 0 L0 0 Z" fill="url(#wpSilkC)" />
              </svg>
              <div class="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.38) 100%)' }} />
            </>
          )}
          {/* Viñeta clara para CampusOS */}
          {scenario === 1 && (
            <div class="absolute inset-0" style={{ background: 'radial-gradient(ellipse at center, transparent 40%, rgba(20,0,30,0.35) 100%)' }} />
          )}
        </div>
      )}

      <DeskScene active={view === 'mesa'} />

      {osMounted && (
        <div class={`absolute inset-0 z-30 ${view === 'os' ? 'os-fade-in' : 'hidden'}`}>
          {isLocked ? (
            <LockScreen
              scenario={scenario}
              onUnlock={() => {
                setIsLocked(false);
                if (openWindows.length === 0) {
                  const appInicial = scenario === 1 ? 'academy' : scenario === 2 ? 'mail' : 'github';
                  setOpenWindows([appInicial]);
                  setActiveWindow(appInicial);
                }
              }}
            />
          ) : (
            <div class={`relative w-full h-full overflow-hidden select-none ${isLight ? 'text-neutral-900' : 'text-white/90'}`}>
              <TopBar
                scenario={scenario}
                onChangeScenario={cambiarEscenario}
                onVolverMesa={volverALaMesa}
                onLock={() => setIsLocked(true)}
                onCloseActive={() => activeWindow && closeWindow(activeWindow)}
              />

              {/* Widgets del escritorio (solo CampusOS) */}
              {scenario === 1 && (
                <div class="absolute inset-0 top-7 bottom-20 pointer-events-none z-[1]">
                  <div class="absolute top-4 left-4 pointer-events-auto flex flex-col items-start gap-2">
                    <FolderIcon onOpen={() => abrirApp('notes')} />
                    <SecretFileIcon onOpen={abrirSecretFile} />
                  </div>
                  <div class="absolute top-4 right-4 pointer-events-auto">
                    <ParcialProgressWidget
                      completados={completadosParcial}
                      onOpenAcademy={() => abrirApp('academy')}
                    />
                  </div>
                  <div class="absolute bottom-2 right-4 pointer-events-auto">
                    <ClockWidget />
                  </div>
                </div>
              )}

              {/* Área de ventanas */}
              <div class="absolute inset-0 pt-7 pb-20 px-2 pointer-events-none z-[10]">
                {openWindows.map((id) => (
                  <div key={id} class="pointer-events-auto">{renderWindow(id)}</div>
                ))}
              </div>

              <Dock
                scenario={scenario}
                activeWindow={activeWindow}
                openWindows={openWindows}
                badges={badges}
                onToggle={(appId) => {
                  if (appId === 'chat' && scenario === 1) {
                    setLiveNotif(null);
                    setPhoneOverlayOpen(true);
                    window.fx?.play?.('tecla');
                    return;
                  }
                  toggleWindow(appId);
                }}
              />

              {/* Notificación flotante estilo macOS / halloween.dev arriba a la derecha */}
              {scenario === 1 && liveNotif && !phoneOverlayOpen && (
                <div class="fixed top-10 right-3 z-[65] w-80 rounded-2xl bg-[#1c1c1e]/92 backdrop-blur-2xl border border-white/15 shadow-2xl p-3 text-white window-enter">
                  <button
                    onClick={() => {
                      setLiveNotif(null);
                      chatDirector.descartarNotif();
                    }}
                    class="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-neutral-700 hover:bg-neutral-600 text-[11px] flex items-center justify-center text-white/90 shadow"
                    title="Cerrar notificación"
                  >
                    ×
                  </button>
                  <button
                    onClick={() => {
                      const tipo = liveNotif.tipo;
                      setLiveNotif(null);
                      chatDirector.descartarNotif();
                      if (tipo === 'mail') {
                        abrirApp('mail');
                      } else {
                        setPhoneOverlayOpen(true);
                      }
                    }}
                    class="w-full text-left flex items-start gap-2.5"
                  >
                    <div
                      class={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white font-bold text-xs shadow ${
                        liveNotif.tipo === 'mail' ? 'bg-blue-500' : 'bg-emerald-500'
                      }`}
                    >
                      {liveNotif.tipo === 'mail' ? '✉' : '💬'}
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-semibold text-white truncate">{liveNotif.de}</span>
                        <span class="text-[10px] text-neutral-400 shrink-0">{liveNotif.hora}</span>
                      </div>
                      <p class="text-xs text-neutral-200 line-clamp-2 mt-0.5 leading-snug">
                        {liveNotif.texto}
                      </p>
                    </div>
                  </button>
                </div>
              )}

              {/* iPhone unificado en primer plano sobre el escritorio (igual que en mesa 3D) */}
              {scenario === 1 && phoneOverlayOpen && (
                <PhoneOverlay
                  startUnlocked={true}
                  onClose={() => setPhoneOverlayOpen(false)}
                />
              )}

              <Toasts
                toasts={toasts}
                appName={scenario === 1 ? 'CampusOS' : 'Banco Nexus'}
                isLight={isLight}
              />
            </div>
          )}

          {/* Volver a la mesa */}
          <button
            type="button"
            onClick={volverALaMesa}
            class={`fixed bottom-3 left-3 z-[55] h-8 pl-2.5 pr-3.5 rounded-full backdrop-blur-2xl backdrop-saturate-150 text-[12px] transition-colors flex items-center gap-1.5 ${
              isLight
                ? 'bg-white/25 hover:bg-white/35 border border-white/40 text-white shadow-[0_6px_20px_rgba(0,0,0,0.25)]'
                : 'bg-[#2a2a2c]/70 hover:bg-[#3a3a3c]/80 border border-white/[0.12] text-white/80 hover:text-white shadow-[0_6px_20px_rgba(0,0,0,0.4)]'
            }`}
            title="Volver al escritorio 3D"
          >
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="12" rx="2" />
              <path d="M8 20h8M12 16v4" />
            </svg>
            <span class="font-medium tracking-[-0.01em]">Volver a la mesa</span>
          </button>
        </div>
      )}
    </div>
  );
}