import { useState, useEffect } from 'preact/hooks';
import { TutorRL } from '../../tutor/tutorRL.js';
import nivel1 from '../../../../content/nivel1.json';

const TAG_LABELS = {
  select: 'SELECT / FROM',
  where: 'WHERE / Operadores',
  like: 'BETWEEN / LIKE / IN',
  order_by: 'ORDER BY',
  distinct: 'DISTINCT / Parcial',
};

export default function RlPanelApp({ scenario = 1 }) {
  const [estado, setEstado] = useState(() => new TutorRL().estado);
  const isLight = scenario === 1;

  const recargar = () => {
    setEstado(new TutorRL().estado);
  };

  useEffect(() => {
    window.addEventListener('nexus:mision-resuelta', recargar);
    window.addEventListener('nexus:logro', recargar);
    window.addEventListener('storage', recargar);
    return () => {
      window.removeEventListener('nexus:mision-resuelta', recargar);
      window.removeEventListener('nexus:logro', recargar);
      window.removeEventListener('storage', recargar);
    };
  }, []);

  // Paleta según tema
  const textPrimary = isLight ? 'text-neutral-900' : 'text-white';
  const textSecondary = isLight ? 'text-neutral-500' : 'text-slate-400';
  const textBody = isLight ? 'text-neutral-700' : 'text-slate-200';
  const borderColor = isLight ? 'border-black/[0.08]' : 'border-white/10';

  const cardBase = isLight
    ? 'bg-white/90 border border-black/10 text-neutral-900'
    : 'bg-slate-900/60 border border-white/10 text-slate-200';
  const cardSoft = isLight
    ? 'bg-white/70 border border-black/10 text-neutral-900'
    : 'bg-slate-900/80 border border-white/10 text-slate-200';

  const btnDefault = isLight
    ? 'bg-neutral-200/80 hover:bg-neutral-300/90 text-neutral-800 border border-black/10'
    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10';
  const btnBlue = isLight
    ? 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500'
    : 'bg-blue-600 hover:bg-blue-500 text-white border border-blue-500';

  if (scenario === 1) {
    const tutor = new TutorRL();
    const recomendado = tutor.recomendarBloque(nivel1.bloques);
    const tags = Object.entries(estado.tags || {});
    const promedio = tags.length
      ? Math.round((tags.reduce((acc, [, v]) => acc + (v.dominio ?? 0.5), 0) / tags.length) * 100)
      : 50;

    return (
      <div class={`p-4 h-full flex flex-col gap-3 text-xs overflow-y-auto ${textBody}`}>
        {/* Cabecera */}
        <div class={`flex items-center justify-between border-b pb-2 gap-2 ${borderColor}`}>
          <div class="min-w-0">
            <h2 class={`text-sm font-semibold truncate ${textPrimary}`}>
              🤖 Tutor RL Adaptativo — Tu Progreso
            </h2>
            <p class={`text-[11px] truncate ${textSecondary}`}>
              El agente evalúa tus aciertos y errores en tiempo real para adaptar las pistas.
            </p>
          </div>
          <button
            onClick={recargar}
            class={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${btnDefault}`}
          >
            Actualizar
          </button>
        </div>

        {/* KPI Cards */}
        <div class="grid grid-cols-3 gap-2">
          <div class={`p-3 rounded-xl ${cardSoft}`}>
            <div class={`text-[10px] uppercase tracking-wider font-semibold ${textSecondary}`}>
              Dominio Global
            </div>
            <div class={`text-xl font-mono font-bold ${
              isLight ? 'text-emerald-700' : 'text-emerald-400'
            }`}>
              {promedio}%
            </div>
          </div>
          <div class={`p-3 rounded-xl ${cardSoft}`}>
            <div class={`text-[10px] uppercase tracking-wider font-semibold ${textSecondary}`}>
              Bloques Aprobados
            </div>
            <div class={`text-xl font-mono font-bold ${
              isLight ? 'text-blue-700' : 'text-blue-400'
            }`}>
              {estado.completados?.length || 0} / 5
            </div>
          </div>
          <div class={`p-3 rounded-xl ${cardSoft}`}>
            <div class={`text-[10px] uppercase tracking-wider font-semibold ${textSecondary}`}>
              XP Académico
            </div>
            <div class={`text-xl font-mono font-bold ${
              isLight ? 'text-amber-700' : 'text-amber-400'
            }`}>
              {estado.xp || 0}
            </div>
          </div>
        </div>

        {/* Barras de dominio por cláusula */}
        <div class={`p-3 rounded-xl space-y-2 ${cardBase}`}>
          <h3 class={`text-xs font-semibold ${textPrimary}`}>Dominio por cláusula SQL</h3>
          {tags.length === 0 && (
            <p class={`text-[11px] ${textSecondary}`}>
              Aún no hay datos. Completa ejercicios en Práctica SQL para ver tu dominio por cláusula.
            </p>
          )}
          {tags.map(([tag, info]) => {
            const pct = Math.round((info.dominio ?? 0.5) * 100);
            const barColor = pct >= 75
              ? 'bg-emerald-500'
              : pct >= 45
              ? 'bg-amber-500'
              : 'bg-red-500';
            return (
              <div key={tag} class="space-y-1">
                <div class="flex justify-between text-[11px]">
                  <span class={textBody}>{TAG_LABELS[tag] || tag}</span>
                  <span class={`font-mono ${textSecondary}`}>
                    {pct}% · ✓{info.aciertos || 0} / ✗{info.errores || 0}
                  </span>
                </div>
                <div
                  class={`h-1.5 rounded-full overflow-hidden ${
                    isLight ? 'bg-neutral-100' : 'bg-slate-800'
                  }`}
                >
                  <div
                    class={`h-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Recomendación del agente RL */}
        <div
          class={`p-3 rounded-xl flex items-center justify-between gap-3 border ${
            isLight
              ? 'bg-blue-50 border-blue-200'
              : 'bg-blue-950/35 border-blue-400/30'
          }`}
        >
          <div class="min-w-0">
            <p class={`text-[11px] font-semibold ${
              isLight ? 'text-blue-800' : 'text-blue-300'
            }`}>
              Recomendación del Agente RL
            </p>
            <p class={`text-xs mt-0.5 truncate ${textBody}`}>
              Siguiente foco sugerido:{' '}
              <strong>
                Bloque {recomendado.numero}: {recomendado.titulo}
              </strong>
            </p>
          </div>
          <button
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('nexus:open-app', { detail: { appId: 'academy' } })
              )
            }
            class={`px-3 py-1.5 rounded-md text-xs font-semibold shrink-0 transition-colors ${btnBlue}`}
          >
            Practicar →
          </button>
        </div>

        {/* Insignias */}
        <div class={`p-3 rounded-xl ${cardBase}`}>
          <p class={`text-xs font-semibold mb-1.5 ${textPrimary}`}>Insignias desbloqueadas</p>
          {estado.insignias?.length ? (
            <div class="flex flex-wrap gap-1.5">
              {estado.insignias.map((ins) => (
                <span
                  key={ins}
                  class={`px-2 py-0.5 rounded-full text-[11px] border ${
                    isLight
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  }`}
                >
                  🏅 {ins}
                </span>
              ))}
            </div>
          ) : (
            <p class={`text-[11px] ${textSecondary}`}>
              Completa bloques en Práctica SQL para ganar insignias.
            </p>
          )}
        </div>

        {/* Nota técnica: qué es este panel */}
        <div class={`p-3 rounded-xl text-[11px] leading-relaxed ${cardSoft}`}>
          <p class={`font-semibold mb-1 ${textPrimary}`}>¿Qué está mirando este panel?</p>
          <p class={textBody}>
            El Tutor RL mantiene un bandit adaptativo por cláusula SQL. Cuando aciertas
            sube el dominio; cuando fallas, refuerza con pistas guiadas. La recomendación
            de arriba es el bloque con mayor margen de mejora.
          </p>
        </div>
      </div>
    );
  }

  // Nivel 2 / 3: datos reales de window.DATA
  const misiones = window.DATA?.misiones || [];
  const m0 = misiones[0];
  const ultQ = m0?.curvas?.qlearning?.exito?.slice(-1)?.[0];
  const ultS = m0?.curvas?.sarsa?.exito?.slice(-1)?.[0];

  return (
    <div class="p-5 h-full flex flex-col gap-3 text-slate-200 overflow-y-auto">
      <h2 class="text-base font-semibold text-white">📊 Panel de Auditoría RL — Banco Nexus</h2>
      <div class="grid grid-cols-2 gap-3">
        <div class="p-3 bg-slate-900/80 border border-white/10 rounded-lg">
          <div class="text-[11px] text-slate-400">Q-Learning (Misión 1)</div>
          <div class="text-xl font-mono text-emerald-400">
            {ultQ != null ? `${(ultQ * 100).toFixed(1)}%` : 'Sin datos'}
          </div>
        </div>
        <div class="p-3 bg-slate-900/80 border border-white/10 rounded-lg">
          <div class="text-[11px] text-slate-400">SARSA (Misión 1)</div>
          <div class="text-xl font-mono text-blue-400">
            {ultS != null ? `${(ultS * 100).toFixed(1)}%` : 'Sin datos'}
          </div>
        </div>
      </div>
      <p class="text-xs text-slate-400">
        Misiones RL entrenadas en <code>web/data.js</code>: {misiones.length}.
      </p>
    </div>
  );
}