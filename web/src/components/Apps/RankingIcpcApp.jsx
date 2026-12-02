import { useState, useEffect } from 'preact/hooks';
import { icpcEngine } from '../../tutor/icpcRlEngine.js';

function fmtTiempo(seg) {
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function RankingIcpcApp({ scenario = 1 }) {
  const [estado, setEstado] = useState(() => icpcEngine.getEstado());
  const isLight = scenario === 1;

  useEffect(() => {
    const onUpdate = (e) => setEstado(e.detail);
    window.addEventListener('nexus:icpc-update', onUpdate);
    setEstado(icpcEngine.getEstado());
    return () => window.removeEventListener('nexus:icpc-update', onUpdate);
  }, []);

  // Paleta según tema
  const textPrimary = isLight ? 'text-neutral-900' : 'text-white';
  const textSecondary = isLight ? 'text-neutral-500' : 'text-slate-400';
  const textBody = isLight ? 'text-neutral-700' : 'text-slate-200';
  const borderColor = isLight ? 'border-black/[0.08]' : 'border-white/10';

  const cardBase = isLight
    ? 'bg-white/90 border border-black/10 text-neutral-900'
    : 'bg-slate-900/60 border border-white/10 text-slate-200';
  const tableWrap = isLight
    ? 'bg-white border border-black/10'
    : 'bg-slate-950/70 border border-white/10';

  return (
    <div class={`p-4 h-full flex flex-col gap-3 text-xs overflow-y-auto ${textBody}`}>
      {/* Cabecera */}
      <div class={`flex items-center justify-between border-b pb-2 gap-2 ${borderColor}`}>
        <div class="min-w-0">
          <h2 class={`text-sm font-semibold truncate ${textPrimary}`}>
            🏆 Ranking ICPC en Vivo — Nivel 1
          </h2>
          <p class={`text-[11px] truncate ${textSecondary}`}>
            Carrera de ritmo en paralelo: tus 5 bloques SQL vs. Diego (Q-Learning) y Valeria (SARSA) en MDP de 256 estados.
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <span
            class={`px-2 py-0.5 rounded font-mono text-[11px] border font-semibold ${
              estado.congeladoSeg > 0
                ? 'bg-sky-100 border-sky-400 text-sky-800 animate-pulse'
                : estado.pausadoPorExplicacion
                ? isLight
                  ? 'bg-amber-100 border-amber-400/60 text-amber-800'
                  : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                : isLight
                  ? 'bg-emerald-100 border-emerald-400/60 text-emerald-800'
                  : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
            }`}
          >
            {estado.congeladoSeg > 0
              ? `❄️ Congelados (${estado.congeladoSeg}s)`
              : estado.pausadoPorExplicacion
              ? '⏸ Pausado (Explicación)'
              : `▶ En vivo · ${fmtTiempo(estado.tiempoSeg)}`}
          </span>
          {!estado.activo ? (
            <button
              onClick={() => {
                window.fx?.play?.('exito');
                icpcEngine.iniciar();
              }}
              class="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold shadow-sm"
            >
              ▶ Iniciar Duelo ICPC
            </button>
          ) : (
            <button
              onClick={() => {
                window.fx?.play?.('tecla');
                icpcEngine.reiniciar();
              }}
              class={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors border ${
                isLight
                  ? 'bg-neutral-200/80 hover:bg-neutral-300/90 text-neutral-800 border-black/10'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-white/10'
              }`}
            >
              🔄 Nueva partida
            </button>
          )}
        </div>
      </div>

      {/* Tabla estilo ICPC */}
      <div class={`rounded-xl overflow-hidden ${tableWrap}`}>
        <table class="w-full text-left border-collapse">
          <thead>
            <tr
              class={`text-[11px] border-b ${
                isLight
                  ? 'bg-neutral-50 text-neutral-600 border-neutral-200'
                  : 'bg-slate-900/90 text-slate-400 border-white/10'
              }`}
            >
              <th class="px-2.5 py-2">#</th>
              <th class="px-2.5 py-2">Competidor</th>
              <th class="px-2 py-2">Modelo</th>
              <th class="px-2 py-2 text-center">B1</th>
              <th class="px-2 py-2 text-center">B2</th>
              <th class="px-2 py-2 text-center">B3</th>
              <th class="px-2 py-2 text-center">B4</th>
              <th class="px-2 py-2 text-center">B5</th>
              <th class="px-2.5 py-2 text-right">Pts / Pen.</th>
            </tr>
          </thead>
          <tbody>
            {estado.ranking.map((r, idx) => {
              const esJugador = r.id === 'jugador';
              return (
                <tr
                  key={r.id}
                  class={`border-b ${
                    isLight
                      ? esJugador
                        ? 'bg-blue-50 text-blue-900 font-semibold border-blue-100'
                        : 'text-neutral-700 border-neutral-100'
                      : esJugador
                        ? 'bg-blue-500/15 text-white font-semibold border-white/5'
                        : 'text-slate-200 border-white/5'
                  }`}
                >
                  <td
                    class={`px-2.5 py-2 font-mono font-semibold ${
                      isLight ? 'text-amber-700' : 'text-amber-300'
                    }`}
                  >
                    {idx + 1}
                  </td>
                  <td class="px-2.5 py-2">
                    <div class="truncate">{r.nombre}</div>
                    <div
                      class={`text-[10px] font-normal truncate ${
                        isLight ? 'text-neutral-500' : 'text-slate-400'
                      }`}
                    >
                      {r.ultimaAccion}
                    </div>
                  </td>
                  <td
                    class={`px-2 py-2 font-mono text-[10px] ${
                      isLight ? 'text-neutral-500' : 'text-slate-400'
                    }`}
                  >
                    {r.algo}
                  </td>
                  {r.bloques.map((b, bi) => (
                    <td key={bi} class="px-1.5 py-2 text-center font-mono text-[10px]">
                      {b.resuelto ? (
                        <span
                          class={`inline-block px-1.5 py-0.5 rounded border ${
                            isLight
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                              : 'bg-emerald-500/25 text-emerald-300 border-emerald-400/30'
                          }`}
                        >
                          ✓{b.errores > 0 ? `(-${b.errores})` : ''}
                        </span>
                      ) : b.errores > 0 ? (
                        <span
                          class={`inline-block px-1.5 py-0.5 rounded border ${
                            isLight
                              ? 'bg-red-100 text-red-700 border-red-300'
                              : 'bg-red-500/20 text-red-300 border-red-400/30'
                          }`}
                        >
                          -{b.errores}
                        </span>
                      ) : (
                        <span class={isLight ? 'text-neutral-300' : 'text-slate-600'}>·</span>
                      )}
                    </td>
                  ))}
                  <td class="px-2.5 py-2 text-right font-mono">
                    <span class={isLight ? 'text-emerald-700 font-semibold' : 'text-emerald-300'}>
                      {r.resueltos}/5
                    </span>
                    <span
                      class={`text-[10px] ml-1.5 ${
                        isLight ? 'text-neutral-400' : 'text-slate-500'
                      }`}
                    >
                      ({r.penalizacion}s)
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Feed de eventos RL en vivo */}
      <div class={`flex-1 rounded-xl p-3 space-y-1.5 overflow-y-auto ${cardBase}`}>
        <p class={`text-[11px] font-semibold ${isLight ? 'text-neutral-700' : 'text-slate-300'}`}>
          Actividad reciente de la competencia
        </p>
        {estado.feed.length ? (
          estado.feed.map((ev) => (
            <div
              key={ev.id}
              class={`flex justify-between text-[11px] pb-1 border-b ${
                isLight
                  ? 'text-neutral-700 border-neutral-100'
                  : 'text-slate-300 border-white/5'
              }`}
            >
              <span class="truncate pr-2">{ev.texto}</span>
              <span
                class={`font-mono shrink-0 ${
                  isLight ? 'text-neutral-400' : 'text-slate-500'
                }`}
              >
                {fmtTiempo(ev.t)}
              </span>
            </div>
          ))
        ) : (
          <p class={`text-[11px] ${isLight ? 'text-neutral-500' : 'text-slate-500'}`}>
            Diego y Valeria están empezando a explorar consultas… ¡resuelve el Bloque 1 para tomar la delantera!
          </p>
        )}
      </div>
    </div>
  );
}