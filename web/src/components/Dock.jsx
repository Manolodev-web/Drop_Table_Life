import { Fragment } from 'preact';
import { useState, useRef, useEffect } from 'preact/hooks';

const ICON = 44; // px
const MAX_SCALE = 1.35;
const INFLUENCE = 110;

// Paleta limpia y vibrante (estilo macOS moderno)
const COLORS = {
  academy: { from: '#5ac8fa', to: '#0a84ff' },   // azul cielo
  sql:     { from: '#4a4a4d', to: '#1c1c1e' },   // grafito
  er:      { from: '#5e5ce6', to: '#3a37b0' },   // índigo
  notes:   { from: '#ffb340', to: '#ff8a00' },   // naranja cuaderno
  chat:    { from: '#62e37a', to: '#1fb844' },   // verde iMessage
  mail:    { from: '#4aa8ff', to: '#0a67f0' },   // azul correo
  ranking: { from: '#ffd25a', to: '#ff9f0a' },   // dorado trofeo
  rl:      { from: '#c680f6', to: '#8a45d6' },   // violeta Tutor RL
  github:  { from: '#59595c', to: '#232325' },   // grafito GitHub
};

function Glyph({ id }) {
  switch (id) {
    case 'academy':
      return (
        <>
          <polyline points="4 16 9 11 4 6" />
          <line x1="12" y1="18" x2="20" y2="18" />
          <circle cx="17.5" cy="7.5" r="2" fill="currentColor" stroke="none" />
        </>
      );
    case 'sql':
      return (
        <>
          <polyline points="4 17 10 11 4 5" />
          <line x1="12" y1="19" x2="20" y2="19" />
        </>
      );
    case 'er':
      return (
        <>
          <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" />
          <path d="M4.5 5.5v6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6" />
          <path d="M4.5 11.5v6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-6" />
        </>
      );
    case 'notes':
      return (
        <>
          <path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H20" />
          <path d="M7.5 2H20v20H7.5A2.5 2.5 0 0 1 5 19.5v-15A2.5 2.5 0 0 1 7.5 2z" />
          <line x1="9.5" y1="7.5" x2="16" y2="7.5" />
          <line x1="9.5" y1="11.5" x2="14.5" y2="11.5" />
        </>
      );
    case 'chat':
      return <path d="M21 14.5a2 2 0 0 1-2 2H8l-4 3.5V5.5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2z" />;
    case 'mail':
      return (
        <>
          <rect x="2.5" y="4.5" width="19" height="15" rx="2.2" />
          <path d="m21.5 7-8.4 5.4a2 2 0 0 1-2.2 0L2.5 7" />
        </>
      );
    case 'ranking':
      return (
        <>
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </>
      );
    case 'rl':
      return (
        <>
          <path d="M3.5 3.5v17h17" />
          <path d="m19 9-4.8 4.8-3.4-3.4-3.3 3.3" />
        </>
      );
    case 'github':
    default:
      return (
        <>
          <circle cx="18" cy="18" r="3" />
          <circle cx="6" cy="6" r="3" />
          <path d="M13 6h3a2 2 0 0 1 2 2v7" />
          <line x1="6" y1="9" x2="6" y2="21" />
        </>
      );
  }
}

function MacIcon({ id }) {
  const c = COLORS[id] || COLORS.github;
  return (
    <div
      class="w-11 h-11 rounded-full flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.35),inset_0_0_0_0.5px_rgba(0,0,0,0.25),0_2px_8px_rgba(0,0,0,0.4)]"
      style={{ background: `linear-gradient(to bottom, ${c.from}, ${c.to})` }}
    >
      <svg
        class="w-[22px] h-[22px] text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <Glyph id={id} />
      </svg>
    </div>
  );
}

const APPS_CAMPUS = [
  { id: 'academy', label: 'Práctica SQL', g: 1 },
  { id: 'er', label: 'Visor E-R', g: 1 },
  { id: 'notes', label: 'Apuntes de clase', g: 1 },
  { id: 'mail', label: 'Correo del Docente', g: 2 },
  { id: 'chat', label: 'Mensajes', g: 1 },
  { id: 'ranking', label: 'Ranking ICPC', g: 2 },
  { id: 'rl', label: 'Progreso / Tutor RL', g: 2 },
];

const APPS_NEXUS = [
  { id: 'mail', label: 'Correo / Misiones', g: 1 },
  { id: 'chat', label: 'Chat del banco', g: 1 },
  { id: 'sql', label: 'Terminal SQL', g: 1 },
  { id: 'academy', label: 'Academia SQL', g: 1 },
  { id: 'notes', label: 'Notas', g: 1 },
  { id: 'rl', label: 'Panel RL / Auditoría', g: 2 },
  { id: 'github', label: 'GitHub / PRs', g: 2 },
];

export default function Dock({
  scenario = 1,
  activeWindow,
  openWindows = [],
  badges = {},
  onToggle,
}) {
  const apps = scenario === 1 ? APPS_CAMPUS : APPS_NEXUS;
  const [scales, setScales] = useState({});
  const [hovered, setHovered] = useState(null);
  const [bounce, setBounce] = useState(null);
  const itemRefs = useRef({});
  const prevOpen = useRef(openWindows);
  const bounceTimer = useRef(null);

  useEffect(() => {
    const nuevo = openWindows.find((id) => !prevOpen.current.includes(id));
    prevOpen.current = openWindows;
    if (!nuevo) return;
    setBounce(nuevo);
    clearTimeout(bounceTimer.current);
    bounceTimer.current = setTimeout(() => setBounce(null), 950);
  }, [openWindows]);
  useEffect(() => () => clearTimeout(bounceTimer.current), []);

  const handleMove = (e) => {
    const next = {};
    apps.forEach((a) => {
      const el = itemRefs.current[a.id];
      if (!el) return;
      const r = el.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.left + r.width / 2));
      const t = Math.max(0, 1 - d / INFLUENCE);
      next[a.id] = 1 + (MAX_SCALE - 1) * (t * t * (3 - 2 * t));
    });
    setScales(next);
  };
  const handleLeave = () => {
    setScales({});
    setHovered(null);
  };

  return (
    <div class="absolute bottom-3 left-1/2 -translate-x-1/2 z-40">
      <div
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        class="flex items-end gap-2 px-3 py-2 bg-white/15 backdrop-blur-xl backdrop-saturate-150 border border-white/25 rounded-full shadow-[0_12px_36px_rgba(0,0,0,0.45),inset_0_0.5px_0_rgba(255,255,255,0.25)]"
      >
        {apps.map((app, i) => {
          const isActive = activeWindow === app.id;
          const isOpen = openWindows.includes(app.id);
          const badge = badges[app.id] || 0;
          const scale = scales[app.id] || 1;
          const separator = i > 0 && apps[i - 1].g !== app.g;

          return (
            <Fragment key={app.id}>
              {separator && <div class="w-px h-7 self-center mx-1 bg-white/20 rounded-full" />}

              <button
                ref={(el) => { itemRefs.current[app.id] = el; }}
                type="button"
                onClick={() => onToggle(app.id)}
                onMouseEnter={() => setHovered(app.id)}
                class="relative flex flex-col items-center gap-0.5 pt-0.5 pb-0.5 focus:outline-none"
                aria-label={app.label}
              >
                {/* Etiqueta flotante */}
                <span
                  class={`pointer-events-none absolute left-1/2 -top-10 px-2.5 py-0.5 rounded-md bg-[#1e1e20]/90 backdrop-blur-xl text-white/95 text-[12px] font-medium border border-white/[0.12] shadow-lg whitespace-nowrap transition-opacity duration-100 ${
                    hovered === app.id ? 'opacity-100' : 'opacity-0'
                  }`}
                  style={{ transform: `translate(-50%, ${-(scale - 1) * ICON}px)` }}
                >
                  {app.label}
                </span>

                {/* Icono con magnificación + rebote */}
                <div
                  class="dock-icon-wrap relative"
                  style={{ transform: `scale(${scale})`, transformOrigin: 'bottom center' }}
                >
                  <div class={bounce === app.id ? 'dock-bounce' : ''}>
                    <MacIcon id={app.id} />
                    {badge > 0 && (
                      <span class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff453a] text-white text-[11px] font-medium leading-none flex items-center justify-center shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
                        {badge > 9 ? '9+' : badge}
                      </span>
                    )}
                  </div>
                </div>

                {/* Indicador de app abierta */}
                <span
                  class={`w-1 h-1 rounded-full transition-opacity ${
                    isOpen ? (isActive ? 'bg-white opacity-100' : 'bg-white/60 opacity-100') : 'opacity-0'
                  }`}
                />
              </button>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}