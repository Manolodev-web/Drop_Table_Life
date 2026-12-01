import { useState, useEffect } from 'preact/hooks';
import { STORY, getActo, getActoActual, setActoActual } from './story';
import { cargarEstadoBanco, getObjetivoActual } from '../tutor/bancoState.js';
import nivel1 from '../../../content/nivel1.json';

function getMenus(scenario) {
  if (scenario === 1) {
    return {
      Archivo: [
        'Abrir Práctica SQL',
        'Abrir Visor E-R',
        'Abrir Apuntes',
        '—',
        'Cerrar ventana activa',
        'Bloquear pantalla',
        'Volver a la mesa',
      ],
      Edición: ['Copiar', 'Pegar', 'Seleccionar todo'],
      Ver: ['Cambiar a mesa 3D', 'Ajustes de sonido'],
      Esquema: null,
      Ventana: ['Minimizar', 'Cerrar ventana activa'],
      Ayuda: ['Guía rápida SQL', 'Atajos de teclado', 'Acerca de CampusOS'],
    };
  }
  return {
    Archivo: ['Nueva misión', 'Abrir terminal SQL', 'Cerrar ventana activa', '—', 'Salir del OS'],
    Edición: ['Copiar', 'Pegar', 'Seleccionar todo'],
    Ver: ['Cambiar a mesa 3D', 'Ajustes de sonido', 'Alternar tema'],
    Esquema: null,
    Ventana: ['Minimizar', 'Cerrar ventana activa'],
    Ayuda: ['Atajos de teclado', 'Documentación SQL', 'Acerca de Banco Nexus'],
  };
}

function getInitialCampusEsquema() {
  if (typeof window !== 'undefined' && window.__campusOsActiveBd?.esquema_er) {
    return {
      nombre: window.__campusOsActiveBd.nombre || 'Universidad',
      tablas: window.__campusOsActiveBd.esquema_er.tablas || [],
    };
  }
  return {
    nombre: 'Universidad',
    tablas: nivel1.esquema_er.tablas || [],
  };
}

export default function TopBar({ scenario = 1, onChangeScenario, onVolverMesa, onLock, onCloseActive }) {
  const [clockText, setClockText] = useState('');
  const [muted, setMuted] = useState(() => Boolean(window.fx?.estado?.().silenciado));
  const [openMenu, setOpenMenu] = useState(null);
  const [acto, setActoState] = useState(getActoActual());
  const [campusEsquema, setCampusEsquema] = useState(getInitialCampusEsquema);
  const [estadoBanco, setEstadoBanco] = useState(cargarEstadoBanco);

  const isLight = scenario === 1;

  useEffect(() => {
    const update = () => {
      const now = new Date();
      const fecha = now
        .toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })
        .replace(/\./g, '');
      const hora = now.toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      setClockText(`${fecha}  ${hora}`);
    };
    update();
    const id = setInterval(update, 10000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onActo = (e) => setActoState(e.detail.numero);
    const onBdCambio = (e) => {
      if (e.detail?.esquema_er?.tablas) {
        setCampusEsquema({
          nombre: e.detail.nombre || e.detail.bdId || 'Base activa',
          tablas: e.detail.esquema_er.tablas,
        });
      }
    };
    const onFxSilencio = (e) => setMuted(Boolean(e.detail?.silenciado));
    const onBanco = (e) => setEstadoBanco(e.detail || cargarEstadoBanco());
    window.addEventListener('nexus:acto-cambio', onActo);
    window.addEventListener('nexus:bd-cambio', onBdCambio);
    window.addEventListener('nexus:fx-silencio', onFxSilencio);
    window.addEventListener('nexus:banco-state-update', onBanco);
    return () => {
      window.removeEventListener('nexus:acto-cambio', onActo);
      window.removeEventListener('nexus:bd-cambio', onBdCambio);
      window.removeEventListener('nexus:fx-silencio', onFxSilencio);
      window.removeEventListener('nexus:banco-state-update', onBanco);
    };
  }, []);

  const cambiarActo = (n) => {
    setActoActual(n);
    setActoState(n);
    setOpenMenu(null);
    onChangeScenario?.(n);
  };

  const toggleMute = () => {
    const next = window.fx?.silenciar ? window.fx.silenciar() : !muted;
    setMuted(Boolean(next));
  };

  const openApp = (appId) =>
    window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId } }));

  const showToast = (texto, tipo = 'info') =>
    window.dispatchEvent(new CustomEvent('nexus:toast', { detail: { texto, tipo } }));

  const handleMenuAction = (menu, item) => {
    setOpenMenu(null);
    if (item === 'Cambiar a mesa 3D' || item === 'Volver a la mesa') return onVolverMesa?.();
    if (item === 'Salir del OS') {
      window.dispatchEvent(new CustomEvent('nexus:os-cerrar'));
      return onVolverMesa?.();
    }
    if (item === 'Bloquear pantalla') return onLock?.();
    if (item === 'Cerrar ventana activa') return onCloseActive?.();
    if (item === 'Abrir Práctica SQL') return openApp('academy');
    if (item === 'Abrir Visor E-R') return openApp('er');
    if (item === 'Abrir Apuntes' || item === 'Guía rápida SQL') return openApp('notes');
    if (item === 'Abrir terminal SQL') return openApp('sql');
    if (item === 'Nueva misión') return openApp('mail');
    if (item === 'Ajustes de sonido') return toggleMute();
    if (item === 'Minimizar') {
      showToast('Usa el botón amarillo de la ventana para minimizar.');
      return;
    }
    if (item === 'Atajos de teclado') {
      showToast('Ctrl+Enter ejecuta tu consulta SQL · Doble clic en la barra maximiza la ventana.');
      return;
    }
    if (item === 'Acerca de CampusOS') {
      showToast('CampusOS · Entorno de práctica SQL universitario (Aula 204)');
      return;
    }
    if (item === 'Acerca de Banco Nexus') {
      showToast('Banco Nexus OS · Estación de entrenamiento SQL & RL');
    }
  };

  const menus = getMenus(scenario);
  const actoInfo = getActo(acto);

  // Estilos por tema
  const barClass = isLight
    ? 'absolute top-0 left-0 right-0 h-7 flex items-center justify-between px-2 z-40 text-[13px] font-medium text-white select-none'
    : 'absolute top-0 left-0 right-0 h-7 bg-[#1e1e1e]/55 backdrop-blur-2xl backdrop-saturate-150 border-b border-white/[0.06] flex items-center justify-between px-1.5 z-40 text-[13px] text-white/90 select-none';

  const barStyle = isLight
    ? {
        background: 'linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.12) 60%, transparent 100%)',
        textShadow: '0 1px 2px rgba(0,0,0,0.45)',
      }
    : undefined;

  const menuBtnHoverClass = isLight
    ? 'hover:bg-white/15'
    : 'hover:bg-white/[0.12]';
  const menuBtnActiveClass = isLight
    ? 'bg-white/20'
    : 'bg-white/[0.2]';

  const dropdownClass = isLight
    ? 'mac-menu-enter absolute top-full left-0 mt-0.5 min-w-[220px] py-1 px-1.5 rounded-xl bg-white/85 backdrop-blur-2xl backdrop-saturate-150 border border-black/10 shadow-[0_14px_44px_rgba(0,0,0,0.35)] z-50 text-neutral-800'
    : 'mac-menu-enter absolute top-full left-0 mt-0.5 min-w-[220px] py-1 px-1.5 rounded-[10px] bg-[#28282a]/85 backdrop-blur-2xl backdrop-saturate-150 border border-white/[0.12] shadow-[0_14px_44px_rgba(0,0,0,0.6),0_0_0_0.5px_rgba(0,0,0,0.6)] z-50';

  const itemHoverClass = isLight
    ? 'hover:bg-[#0a62e0] hover:text-white'
    : 'hover:bg-[#0a62e0] hover:text-white';

  const itemTextClass = isLight ? 'text-neutral-800' : 'text-white/90';
  const separatorClass = isLight ? 'bg-black/10' : 'bg-white/[0.12]';
  const tableColor = isLight ? 'text-[#0a62e0]' : 'text-[#30d158]';
  const subTextClass = isLight ? 'text-neutral-500' : 'text-white/45';

  return (
    <div
      class={barClass}
      style={barStyle}
      onMouseLeave={() => setOpenMenu(null)}
    >
      {/* Izquierda: logo + menús */}
      <div class="flex items-center gap-0.5">
        <span class="px-2.5 flex items-center" aria-hidden="true">
          {isLight ? (
            <svg class="w-[13px] h-[13px] text-white" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2.5 3.5 7v10L12 21.5 20.5 17V7L12 2.5zm0 2.3L18.2 8 12 11.2 5.8 8 12 4.8zm-6.5 5 5.5 2.9v6.2l-5.5-2.9V9.8zm13 0v6.2L13 18.9v-6.2l5.5-2.9z" />
            </svg>
          ) : (
            <svg class="w-[14px] h-[14px] text-white" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2.5 3.5 7v10L12 21.5 20.5 17V7L12 2.5zm0 2.3L18.2 8 12 11.2 5.8 8 12 4.8zm-6.5 5 5.5 2.9v6.2l-5.5-2.9V9.8zm13 0v6.2L13 18.9v-6.2l5.5-2.9z" />
            </svg>
          )}
        </span>
        <span class={`px-2 font-semibold tracking-[-0.01em] ${isLight ? 'text-white' : 'text-white'}`}>
          {isLight ? 'CampusOS' : 'Banco Nexus'}
        </span>

        {Object.keys(menus).map((menu) => (
          <div key={menu} class="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === menu ? null : menu)}
              onMouseEnter={() => openMenu && setOpenMenu(menu)}
              class={`px-2.5 h-[22px] rounded-[4px] transition-colors ${menuBtnHoverClass} ${
                openMenu === menu ? menuBtnActiveClass : ''
              } ${isLight ? 'text-white/95' : 'text-white/90'}`}
            >
              {menu}
            </button>

            {openMenu === menu && (
              <div class={dropdownClass}>
                {menu === 'Esquema' ? (
                  <div class="text-xs max-h-72 overflow-y-auto light-scroll">
                    <div class={`px-2.5 py-1 text-[11px] font-semibold flex items-center justify-between ${isLight ? 'text-neutral-500' : 'text-white/40'}`}>
                      <span>Tablas</span>
                      {isLight && (
                        <span class={subTextClass}>{campusEsquema.nombre}</span>
                      )}
                    </div>
                    {(isLight
                      ? campusEsquema.tablas.map((t) => ({
                          nombre: t.nombre,
                          columnas: t.columnas.map(
                            (c) => `${c.nombre} ${c.tipo}${c.pk ? ' PK' : c.fk ? ' FK' : ''}`
                          ),
                        }))
                      : STORY.esquema.tablas
                    ).map((t) => (
                      <div key={t.nombre} class={`px-2.5 py-1.5 rounded-[5px] cursor-default ${isLight ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]'}`}>
                        <div class={`font-mono text-[11.5px] ${tableColor}`}>{t.nombre}</div>
                        <div class={`text-[10.5px] mt-0.5 leading-snug ${subTextClass}`}>
                          {t.columnas.join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  menus[menu].map((item, i) =>
                    item === '—' ? (
                      <div key={i} class={`my-1 mx-2.5 h-px ${separatorClass}`} />
                    ) : (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleMenuAction(menu, item)}
                        class={`w-full text-left px-2.5 h-[22px] rounded-[5px] text-[13px] transition-colors ${itemTextClass} ${itemHoverClass}`}
                      >
                        {item}
                      </button>
                    )
                  )
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Derecha: objetivo siempre visible + selector de capítulos */}
      <div class={`flex items-center gap-1.5 text-[13px] ${isLight ? 'text-white/95' : 'text-white/85'}`}>
        <span
          class={`hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium max-w-[300px] truncate ${
            isLight
              ? 'bg-black/25 text-white border border-white/20'
              : 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/30'
          }`}
          title={getObjetivoActual(scenario, estadoBanco)}
        >
          🎯 {getObjetivoActual(scenario, estadoBanco)}
        </span>

        <div class="flex items-center gap-1 px-1">
          <span class="text-white/60 text-[11px] hidden sm:inline">Cap.</span>
          <div class="flex items-center gap-0.5 p-0.5 rounded-[6px] bg-white/[0.12]">
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => cambiarActo(n)}
                class={`h-[18px] min-w-[22px] px-1.5 rounded-[4px] text-[11px] font-semibold transition-colors ${
                  scenario === n
                    ? 'bg-white/[0.28] text-white shadow-[0_0.5px_1px_rgba(0,0,0,0.35)]'
                    : 'text-white/65 hover:text-white'
                }`}
                title={n === 1 ? 'Cap. 1: CampusOS (Universidad)' : n === 2 ? 'Cap. 2: Banco Nexus (Pasante)' : 'Cap. 3: Guardia Nocturna (Auditoría RL)'}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* Wi-Fi */}
        <span class="px-1.5 hidden sm:inline-flex" title="Conectado">
          <svg class="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 12.55a11 11 0 0 1 14.08 0" />
            <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
            <line x1="12" y1="20" x2="12.01" y2="20" />
          </svg>
        </span>

        {/* Sonido */}
        <button
          type="button"
          onClick={toggleMute}
          class={`px-1.5 h-[22px] flex items-center rounded-[4px] transition-colors ${menuBtnHoverClass}`}
          title={muted ? 'Activar sonido' : 'Silenciar'}
          aria-label={muted ? 'Activar sonido' : 'Silenciar'}
        >
          {muted ? (
            <svg class={`w-[15px] h-[15px] ${isLight ? 'text-white/60' : 'text-white/50'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <line x1="22" y1="9" x2="16" y2="15" />
              <line x1="16" y1="9" x2="22" y2="15" />
            </svg>
          ) : (
            <svg class="w-[15px] h-[15px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>

        {/* Fecha y hora */}
        <span class={`px-2 font-medium tracking-[-0.01em] tabular-nums capitalize ${isLight ? 'text-white' : 'text-white/90'}`}>
          {clockText}
        </span>
      </div>
    </div>
  );
}