import { useState, useEffect } from 'preact/hooks';
import nivel1Variantes from '../../../../content/nivel1_variantes.json';
import { ESQUEMA_BANCO_ER } from '../../tutor/bancoState.js';

function getInitialBd(scenario) {
  if (scenario >= 2) return ESQUEMA_BANCO_ER;
  if (typeof window !== 'undefined' && window.__campusOsActiveBd?.esquema_er) {
    return window.__campusOsActiveBd;
  }
  const primera = nivel1Variantes.bases_datos[0];
  return {
    bdId: primera.id,
    nombre: primera.nombre,
    descripcion: primera.descripcion,
    esquema_er: primera.esquema_er,
  };
}

export default function ErViewerApp({ scenario = 1 }) {
  const [bdActiva, setBdActiva] = useState(() => getInitialBd(scenario));
  const { tablas, relaciones } = bdActiva.esquema_er;
  const [selected, setSelected] = useState(() => tablas[0]?.nombre || '');
  const isLight = scenario === 1;

  useEffect(() => {
    const next = getInitialBd(scenario);
    setBdActiva(next);
    setSelected(next.esquema_er.tablas[0]?.nombre || '');
  }, [scenario]);

  useEffect(() => {
    if (scenario >= 2) return undefined;
    const onBdCambio = (e) => {
      const detail = e?.detail;
      if (!detail?.esquema_er?.tablas?.length) return;
      setBdActiva({
        bdId: detail.bdId || 'desconocida',
        nombre: detail.nombre || detail.bdId || 'Base de Datos',
        descripcion: detail.descripcion || '',
        esquema_er: detail.esquema_er,
      });
      setSelected(detail.esquema_er.tablas[0].nombre);
    };

    window.addEventListener('nexus:bd-cambio', onBdCambio);
    // Sincronizar si AcademyApp emitió antes de montar este listener
    if (window.__campusOsActiveBd?.esquema_er?.tablas?.length) {
      const cur = window.__campusOsActiveBd;
      setBdActiva((prev) => (prev.bdId === cur.bdId ? prev : cur));
    }
    return () => window.removeEventListener('nexus:bd-cambio', onBdCambio);
  }, [scenario]);

  const tablaActual = tablas.find((t) => t.nombre === selected) || tablas[0];
  const relacionesActivas = relaciones.filter((r) => r.includes(`${tablaActual?.nombre}.`));

  // Paleta según tema
  const textPrimary = isLight ? 'text-neutral-900' : 'text-white';
  const textSecondary = isLight ? 'text-neutral-500' : 'text-slate-400';
  const textBody = isLight ? 'text-neutral-700' : 'text-slate-200';
  const borderColor = isLight ? 'border-black/[0.08]' : 'border-white/10';

  const cardBase = isLight
    ? 'bg-white/90 border border-black/10 text-neutral-900'
    : 'bg-slate-800/60 border border-white/10 text-slate-200';
  const cardSoft = isLight
    ? 'bg-white/70 border border-black/10 text-neutral-900'
    : 'bg-slate-950/60 border border-white/10 text-slate-200';

  const tablaCardBase = (isSel, isRel) => {
    if (isSel) {
      return isLight
        ? 'bg-blue-100 border-blue-500 shadow-md shadow-blue-200/50'
        : 'bg-blue-600/25 border-blue-400 shadow-lg shadow-blue-900/20';
    }
    if (isRel) {
      return isLight
        ? 'bg-emerald-50 border-emerald-400'
        : 'bg-emerald-500/10 border-emerald-400/50';
    }
    return isLight
      ? 'bg-white/90 border-black/10 hover:border-neutral-300'
      : 'bg-slate-800/60 border-white/10 hover:border-white/25';
  };

  return (
    <div class={`flex flex-col h-full gap-3 ${textBody}`}>
      {/* Cabecera */}
      <div class={`flex items-center justify-between border-b pb-2 gap-2 ${borderColor}`}>
        <div class="min-w-0">
          <h2 class={`text-sm font-semibold truncate ${textPrimary}`}>
            Visor E-R — {bdActiva.nombre}
          </h2>
          <p class={`text-xs truncate ${textSecondary}`}>
            Haz clic en una tabla para inspeccionar sus atributos, PK y FK.
          </p>
        </div>
        <span class={`px-2 py-0.5 rounded text-[11px] font-mono shrink-0 border ${
          isLight
            ? 'bg-blue-100 text-blue-800 border-blue-300'
            : 'bg-blue-500/20 text-blue-300 border-blue-400/30'
        }`}>
          {tablas.length} tablas
        </span>
      </div>

      {/* Mapa de tablas */}
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {tablas.map((t) => {
          const isSel = t.nombre === tablaActual?.nombre;
          const isRel = !isSel && relacionesActivas.some((r) => r.includes(`${t.nombre}.`));
          return (
            <button
              key={t.nombre}
              onClick={() => {
                window.fx?.play?.('tecla');
                setSelected(t.nombre);
              }}
              class={`text-left p-2.5 rounded-xl border transition-all ${tablaCardBase(isSel, isRel)}`}
            >
              <div class="flex items-center justify-between gap-2">
                <span class={`font-mono text-xs font-bold truncate ${isSel && isLight ? 'text-blue-800' : textPrimary}`}>
                  {t.nombre}
                </span>
                {isRel && (
                  <span class={`text-[10px] font-medium shrink-0 ${
                    isLight ? 'text-emerald-700' : 'text-emerald-300'
                  }`}>
                    conectada
                  </span>
                )}
              </div>
              <p class={`text-[11px] mt-0.5 line-clamp-1 ${textSecondary}`}>
                {t.descripcion}
              </p>
            </button>
          );
        })}
      </div>

      {/* Detalle de la tabla seleccionada */}
      {tablaActual && (
        <div class={`flex-1 overflow-auto rounded-xl p-3 ${cardSoft}`}>
          <div class="flex items-center justify-between mb-2 gap-2">
            <span class={`font-mono text-sm font-bold ${
              isLight ? 'text-blue-700' : 'text-blue-300'
            }`}>
              Tabla: {tablaActual.nombre}
            </span>
            <span class={`text-xs truncate ${textSecondary}`}>{tablaActual.descripcion}</span>
          </div>

          <table class="w-full text-xs border-collapse">
            <thead>
              <tr class={`text-left border-b ${isLight ? 'text-neutral-500 border-neutral-200' : 'text-slate-400 border-white/10'}`}>
                <th class="py-1.5 pr-2">Atributo</th>
                <th class="py-1.5 pr-2">Tipo</th>
                <th class="py-1.5">Llave / Relación</th>
              </tr>
            </thead>
            <tbody>
              {tablaActual.columnas.map((col) => (
                <tr key={col.nombre} class={`border-b ${isLight ? 'border-neutral-100' : 'border-white/5'}`}>
                  <td class={`py-1.5 pr-2 font-mono ${isLight ? 'text-neutral-900' : 'text-slate-100'}`}>
                    {col.nombre}
                  </td>
                  <td class={`py-1.5 pr-2 font-mono ${textSecondary}`}>{col.tipo}</td>
                  <td class="py-1.5">
                    {col.pk && (
                      <span class={`px-1.5 py-0.5 rounded font-mono text-[10px] mr-1 border ${
                        isLight
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-amber-500/20 text-amber-300 border-amber-400/30'
                      }`}>
                        PK
                      </span>
                    )}
                    {col.fk && (
                      <span class={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${
                        isLight
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                      }`}>
                        FK → {col.fk}
                      </span>
                    )}
                    {!col.pk && !col.fk && (
                      <span class={isLight ? 'text-neutral-400' : 'text-slate-500'}>—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div class={`mt-3 pt-2 border-t ${isLight ? 'border-neutral-200' : 'border-white/10'}`}>
            <p class={`text-[11px] font-semibold mb-1 ${isLight ? 'text-neutral-700' : 'text-slate-300'}`}>
              Relaciones en el esquema:
            </p>
            <ul class={`text-[11px] font-mono space-y-0.5 ${textSecondary}`}>
              {relaciones.map((r) => (
                <li
                  key={r}
                  class={r.includes(`${tablaActual.nombre}.`) ? isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-300 font-semibold' : ''}
                >
                  • {r}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}