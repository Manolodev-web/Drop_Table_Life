import { useState, useEffect } from 'preact/hooks';
import { chatDirector } from '../../tutor/chatDirector.js';
import {
  MISIONES_ACTO2,
  MISIONES_ACTO3,
  cargarEstadoBanco,
  seleccionarMisionBanco,
} from '../../tutor/bancoState.js';

export default function MailApp({ scenario = 1, onGoToNivel3 }) {
  const [correos, setCorreos] = useState(() => chatDirector.getEstado().correos);
  const [selId, setSelId] = useState(() => chatDirector.getEstado().correos[0]?.id || null);
  const [estadoBanco, setEstadoBanco] = useState(cargarEstadoBanco);

  const misionesVisibles = scenario === 2 ? MISIONES_ACTO2 : [...MISIONES_ACTO3, ...MISIONES_ACTO2];
  const [misionSelId, setMisionSelId] = useState(() => misionesVisibles[0]?.id || 'm1_saldos_negativos');

  useEffect(() => {
    setMisionSelId(scenario === 3 ? (MISIONES_ACTO3[0]?.id || 'm5_creditos_vencidos') : (MISIONES_ACTO2[0]?.id || 'm1_saldos_negativos'));
  }, [scenario]);

  useEffect(() => {
    const onBanco = (e) => setEstadoBanco(e.detail || cargarEstadoBanco());
    const onUpd = (e) => {
      const list = e.detail?.correos || chatDirector.getEstado().correos;
      setCorreos(list);
      setSelId((prev) => prev || list[0]?.id || null);
    };
    window.addEventListener('nexus:banco-state-update', onBanco);
    window.addEventListener('nexus:chat-director-update', onUpd);
    return () => {
      window.removeEventListener('nexus:banco-state-update', onBanco);
      window.removeEventListener('nexus:chat-director-update', onUpd);
    };
  }, []);

  if (scenario === 1) {
    const activo = correos.find((c) => c.id === selId) || correos[0];
    return (
      <div class="h-full flex text-neutral-800 text-xs bg-white/60">
        <div class="w-56 border-r border-black/10 bg-black/[0.03] flex flex-col shrink-0">
          <div class="px-3 py-2.5 border-b border-black/10 flex items-center justify-between">
            <span class="font-semibold text-neutral-900">Recibidos</span>
            <span class="text-[10px] font-mono text-neutral-500">{correos.length}</span>
          </div>
          <div class="flex-1 overflow-y-auto divide-y divide-black/5">
            {correos.map((c) => {
              const isSel = c.id === activo?.id;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    setSelId(c.id);
                    chatDirector.marcarCorreoLeido(c.id);
                    window.fx?.play?.('tecla');
                  }}
                  class={`w-full text-left px-3 py-2.5 transition-colors ${
                    isSel ? 'bg-blue-600/12' : 'hover:bg-black/[0.04]'
                  }`}
                >
                  <div class="flex items-center justify-between gap-1">
                    <span class="font-semibold text-neutral-900 truncate flex items-center gap-1.5">
                      {!c.leido && <span class="w-2 h-2 rounded-full bg-blue-500 shrink-0" />}
                      {c.de}
                    </span>
                    <span class="text-[10px] text-neutral-400 shrink-0">{c.hora}</span>
                  </div>
                  <p class="text-[11px] font-medium text-neutral-700 truncate mt-0.5">{c.asunto}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div class="flex-1 p-5 overflow-y-auto flex flex-col gap-4">
          {activo ? (
            <>
              <div class="border-b border-black/10 pb-3">
                <h2 class="text-base font-bold text-neutral-900">{activo.asunto}</h2>
                <div class="flex items-center justify-between mt-1 text-[11px] text-neutral-500">
                  <span>De: <strong class="text-neutral-700">{activo.de}</strong></span>
                  <span>{activo.hora}</span>
                </div>
              </div>
              <div class="flex-1 text-sm text-neutral-800 leading-relaxed whitespace-pre-line">
                {activo.cuerpo}
              </div>
              {activo.accion && (
                <div class="pt-2 border-t border-black/10 flex justify-end">
                  <button
                    onClick={() => {
                      chatDirector.marcarCorreoLeido(activo.id);
                      window.fx?.play?.('tecla');
                      window.dispatchEvent(
                        new CustomEvent('nexus:open-app', { detail: { appId: activo.accion.appId } })
                      );
                    }}
                    class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition-colors"
                  >
                    {activo.accion.etiqueta}
                  </button>
                </div>
              )}
            </>
          ) : (
            <p class="text-neutral-500">No hay correos seleccionados.</p>
          )}
        </div>
      </div>
    );
  }

  // ===================== CAPÍTULO 2 & 3: BANDEJA CORPORATIVA REAL =====================
  const resueltas = estadoBanco.misionesResueltas || {};
  const hechasActo2 = MISIONES_ACTO2.filter((m) => resueltas[m.id]).length;
  const todoActo2Completo = hechasActo2 >= MISIONES_ACTO2.length;
  const mActiva = misionesVisibles.find((m) => m.id === misionSelId) || misionesVisibles[0];
  const infoResuelta = mActiva ? resueltas[mActiva.id] : null;

  const abrirEnTerminal = (mision) => {
    window.fx?.play?.('tecla');
    seleccionarMisionBanco(mision.id);
    window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'sql' } }));
  };

  return (
    <div class="h-full flex text-xs text-slate-200 bg-slate-950/40">
      {/* Lista de misiones corporativas */}
      <div class="w-60 border-r border-white/10 bg-slate-900/60 flex flex-col shrink-0">
        <div class="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
          <span class="font-semibold text-white">
            {scenario === 2 ? 'Misiones · Banco Nexus' : 'Guardia Nocturna'}
          </span>
          <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300">
            {scenario === 2 ? `${hechasActo2}/${MISIONES_ACTO2.length}` : 'Cap. 3'}
          </span>
        </div>

        <div class="flex-1 overflow-y-auto divide-y divide-white/5">
          {misionesVisibles.map((m) => {
            const done = Boolean(resueltas[m.id]);
            const isSel = m.id === mActiva?.id;
            const esUrgente = m.acto === 3;
            return (
              <button
                key={m.id}
                onClick={() => {
                  window.fx?.play?.('tecla');
                  setMisionSelId(m.id);
                }}
                class={`w-full text-left px-3 py-2.5 transition-colors ${
                  isSel ? 'bg-blue-600/25 border-l-2 border-blue-400' : 'hover:bg-white/5'
                }`}
              >
                <div class="flex items-center justify-between gap-1">
                  <span class="font-semibold text-white truncate flex items-center gap-1.5">
                    {done ? (
                      <span class="text-emerald-400">✓</span>
                    ) : esUrgente ? (
                      <span class="w-2 h-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                    ) : (
                      <span class="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    )}
                    {m.remitente}
                  </span>
                  <span class="text-[10px] font-mono text-slate-400 shrink-0">{m.sla_segundos}s</span>
                </div>
                <p class="text-[11px] font-medium text-slate-200 truncate mt-0.5">{m.titulo}</p>
                <div class="flex items-center gap-1.5 mt-1">
                  <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-slate-300">
                    {m.tema}
                  </span>
                  {m.tipo === 'rl' && (
                    <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-violet-500/20 text-violet-300">
                      ⚡ Duelo RL
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {scenario === 2 && todoActo2Completo && onGoToNivel3 && (
          <div class="p-2.5 border-t border-white/10 bg-emerald-500/10">
            <p class="text-[10px] text-emerald-300 font-semibold mb-1.5">
              ✅ ¡Todas las misiones de pasantía aprobadas!
            </p>
            <button
              onClick={() => {
                window.fx?.play?.('exito');
                onGoToNivel3();
              }}
              class="w-full py-1.5 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px] shadow-md transition-colors"
            >
              🚨 Pasar a Cap. 3: Guardia Nocturna →
            </button>
          </div>
        )}
      </div>

      {/* Detalle del correo seleccionado */}
      <div class="flex-1 p-5 overflow-y-auto flex flex-col gap-4">
        {mActiva ? (
          <>
            <div class="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <div class="flex items-center gap-2">
                  <span class={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${
                    mActiva.acto === 3
                      ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                      : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                  }`}>
                    {mActiva.acto === 3 ? 'INCIDENTE CRÍTICO' : `MISIÓN ACTO 2 · NIVEL ${mActiva.dificultad}`}
                  </span>
                  <span class="text-[10px] font-mono text-slate-400">{mActiva.tema}</span>
                </div>
                <h2 class="text-base font-bold text-white mt-1.5">{mActiva.titulo}</h2>
                <p class="text-[11px] text-slate-400 mt-0.5">De: <strong class="text-slate-200">{mActiva.remitente}</strong></p>
              </div>
              <span class="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 font-mono text-xs shrink-0">
                ⏱ SLA: {mActiva.sla_segundos}s
              </span>
            </div>

            <div class="p-4 rounded-xl bg-slate-900/70 border border-white/10 text-sm text-slate-100 leading-relaxed">
              {mActiva.correo}
            </div>

            {mActiva.tipo === 'rl' && (
              <div class="p-3 rounded-xl bg-violet-500/10 border border-violet-400/30 text-violet-200 text-xs flex items-center justify-between gap-3">
                <div>
                  <p class="font-semibold text-violet-100">⚡ Duelo RL en Tiempo Real</p>
                  <p class="text-[11px] text-violet-200/80 mt-0.5">
                    Al abrir la Terminal SQL, un agente tabular real (Q-Learning o SARSA) empezará a entrenar desde Q=0 sobre esta misma consulta. ¡Resuélvela antes que el agente y dentro del SLA!
                  </p>
                </div>
              </div>
            )}

            {infoResuelta && (
              <div class="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 text-xs flex items-center justify-between">
                <div>
                  <p class="font-bold text-emerald-300">✅ Misión resuelta y verificada en sql.js</p>
                  <p class="text-[11px] mt-0.5">
                    Puntos: <strong>+{infoResuelta.puntos}</strong> · Tiempo: <strong>{infoResuelta.tiempoUsado}s</strong>
                    {infoResuelta.ganoAlAgente ? ' · 🏆 Venciste al Agente RL' : ''}
                  </p>
                </div>
                {mActiva.logro?.nombre && (
                  <span class="px-2 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-semibold">
                    🏅 {mActiva.logro.nombre}
                  </span>
                )}
              </div>
            )}

            <div class="mt-auto pt-3 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap">
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'er' } }))}
                class="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 text-xs font-medium transition-colors"
              >
                🗄️ Ver Esquema E-R del Banco
              </button>
              <button
                onClick={() => abrirEnTerminal(mActiva)}
                class="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-lg shadow-blue-900/30 transition-colors"
              >
                {infoResuelta ? 'Reabrir en Terminal SQL →' : '▶ Aceptar y abrir en Terminal SQL →'}
              </button>
            </div>
          </>
        ) : (
          <p class="text-slate-400">Selecciona una misión de la bandeja.</p>
        )}
      </div>
    </div>
  );
}
