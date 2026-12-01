import { useState, useEffect } from 'preact/hooks';
import { chatDirector } from '../../tutor/chatDirector.js';

const MOCK_MISSION = {
  id: 'm1_saldos_negativos',
  remitente: 'Dirección de Riesgos',
  titulo: 'Saldos en rojo en La Paz',
  correo:
    'Necesitamos un reporte urgente de todos los clientes con saldo negativo en la sucursal de La Paz, ordenados de menor a mayor saldo. Usa JOIN con la tabla de sucursales.',
  consulta_esperada:
    "SELECT c.nombre, c.saldo FROM clientes c JOIN sucursales s ON c.sucursal_id = s.id WHERE c.saldo < 0 AND s.ciudad = 'La Paz' ORDER BY c.saldo ASC",
  sla_segundos: 120,
};

export default function MailApp({ scenario = 1 }) {
  const [correos, setCorreos] = useState(() => chatDirector.getEstado().correos);
  const [selId, setSelId] = useState(() => chatDirector.getEstado().correos[0]?.id || null);

  useEffect(() => {
    if (scenario >= 2) {
      window.dispatchEvent(new CustomEvent('nexus:mision-iniciada', { detail: { id: MOCK_MISSION.id } }));
      return;
    }
    const onUpd = (e) => {
      const list = e.detail?.correos || chatDirector.getEstado().correos;
      setCorreos(list);
      setSelId((prev) => prev || list[0]?.id || null);
    };
    window.addEventListener('nexus:chat-director-update', onUpd);
    return () => window.removeEventListener('nexus:chat-director-update', onUpd);
  }, [scenario]);

  if (scenario === 1) {
    const activo = correos.find((c) => c.id === selId) || correos[0];
    return (
      <div class="h-full flex text-neutral-800 text-xs bg-white/60">
        {/* Bandeja Recibidos (estilo Mail macOS / captura 3) */}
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

        {/* Lectura del correo */}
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

  // Nivel 2 / 3 (Banco Nexus)
  const handleResolver = () => {
    window.dispatchEvent(new CustomEvent('nexus:mision-resuelta', { detail: { id: MOCK_MISSION.id, puntos: 100, pasos: 3 } }));
    window.dispatchEvent(new CustomEvent('nexus:logro', { detail: { id: 'primer_join', nombre: 'Primer JOIN' } }));
  };

  return (
    <div class="p-4 h-full flex flex-col">
      <div class="flex items-center gap-3 mb-4 pb-4 border-b border-nexus-border">
        <div class="w-10 h-10 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center font-bold">DR</div>
        <div>
          <h3 class="font-semibold text-white">{MOCK_MISSION.titulo}</h3>
          <p class="text-xs text-nexus-muted">De: {MOCK_MISSION.remitente} • Hace 5 min</p>
        </div>
        <span class="ml-auto text-xs bg-red-500/20 text-red-400 px-2 py-1 rounded font-mono">
          SLA: {MOCK_MISSION.sla_segundos}s
        </span>
      </div>

      <div class="flex-1 bg-nexus-panel rounded-lg p-4 text-sm text-nexus-text leading-relaxed border border-nexus-border">
        {MOCK_MISSION.correo}
        <div class="mt-4 p-3 bg-black/30 rounded border border-nexus-border font-mono text-xs text-nexus-accent">
          Objetivo: {MOCK_MISSION.consulta_esperada}
        </div>
      </div>

      <div class="mt-4 flex justify-end gap-2">
        <button class="px-4 py-2 rounded bg-nexus-border hover:bg-nexus-border/80 text-sm transition-colors">Archivar</button>
        <button onClick={handleResolver} class="px-4 py-2 rounded bg-nexus-accent hover:bg-blue-600 text-white text-sm font-medium transition-colors shadow-lg shadow-blue-900/20">
          Marcar como Resuelta (Demo)
        </button>
      </div>
    </div>
  );
}
