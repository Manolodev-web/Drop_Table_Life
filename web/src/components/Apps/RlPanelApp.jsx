import { useState, useEffect, useRef } from 'preact/hooks';
import { TutorRL } from '../../tutor/tutorRL.js';
import { AgenteTabularVivo } from '../../tutor/liveRlAgent.js';
import nivel1 from '../../../../content/nivel1.json';
import rlData from '../../data/rlData.json';

const TAG_LABELS = {
  select: 'SELECT / FROM',
  where: 'WHERE / Operadores',
  like: 'BETWEEN / LIKE / IN',
  order_by: 'ORDER BY',
  distinct: 'DISTINCT / Parcial',
};

function GraficaSvg({ qVals, qCi, qLo, qHi, sVals, sCi, sLo, sHi, baseline, yMin = 0, yMax = 1, esPorcentaje = true, isLight, maxEp = 4000 }) {
  const W = 520;
  const H = 165;
  const P = { l: 38, r: 12, t: 12, b: 22 };
  const innerW = W - P.l - P.r;
  const innerH = H - P.t - P.b;
  const n = Math.max(qVals.length, sVals.length, 2);

  const xOf = (i) => P.l + (i / (n - 1)) * innerW;
  const yOf = (v) => {
    const clamped = Math.max(yMin, Math.min(yMax, v));
    return P.t + innerH - ((clamped - yMin) / (yMax - yMin || 1)) * innerH;
  };
  const linePath = (arr) =>
    arr.length ? arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ') : '';
  const bandPath = (vals, cis, loArr, hiArr) => {
    if (!vals?.length) return '';
    if (loArr?.length && hiArr?.length) {
      const top = hiArr.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
      const bot = loArr
        .map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`)
        .reverse()
        .map((pt) => `L${pt}`)
        .join(' ');
      return `${top} ${bot} Z`;
    }
    if (!cis?.length) return '';
    const top = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(v + cis[i]).toFixed(1)}`).join(' ');
    const bot = vals
      .map((v, i) => `${xOf(i).toFixed(1)},${yOf(v - cis[i]).toFixed(1)}`)
      .reverse()
      .map((pt) => `L${pt}`)
      .join(' ');
    return `${top} ${bot} Z`;
  };

  const gridStroke = isLight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';
  const labelFill = isLight ? '#6e6e73' : '#94a3b8';

  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="w-full h-40 select-none">
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const val = yMin + frac * (yMax - yMin);
        const y = yOf(val);
        return (
          <g key={frac}>
            <line x1={P.l} y1={y} x2={W - P.r} y2={y} stroke={gridStroke} stroke-width="1" />
            <text x={P.l - 5} y={y + 3} text-anchor="end" font-size="9" fill={labelFill} font-family="monospace">
              {esPorcentaje ? `${Math.round(val * 100)}%` : val.toFixed(1)}
            </text>
          </g>
        );
      })}

      {baseline != null && esPorcentaje && (
        <line
          x1={P.l}
          y1={yOf(baseline)}
          x2={W - P.r}
          y2={yOf(baseline)}
          stroke="#f59e0b"
          stroke-dasharray="4 3"
          stroke-width="1.2"
        />
      )}

      <path d={bandPath(qVals, qCi, qLo, qHi)} fill="rgba(37,99,235,0.16)" />
      <path d={bandPath(sVals, sCi, sLo, sHi)} fill="rgba(16,185,129,0.16)" />
      {qVals.length > 0 && <path d={linePath(qVals)} fill="none" stroke="#2563eb" stroke-width="2.1" />}
      {sVals.length > 0 && <path d={linePath(sVals)} fill="none" stroke="#10b981" stroke-width="2.1" />}

      <text x={P.l} y={H - 5} font-size="9" fill={labelFill} font-family="monospace">Ep. 0</text>
      <text x={W - P.r} y={H - 5} text-anchor="end" font-size="9" fill={labelFill} font-family="monospace">
        Ep. {maxEp}
      </text>
    </svg>
  );
}

function HeatmapBellman({ valores, isLight }) {
  const colorDeValor = (v) => {
    if (v === 0) return isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.06)';
    if (v < 0) {
      const intensidad = Math.min(1, Math.abs(v) / 1.5);
      return `rgba(239, 68, 68, ${(0.18 + intensidad * 0.72).toFixed(2)})`;
    }
    const intensidad = Math.min(1, v / 1.0);
    return `rgba(16, 185, 129, ${(0.22 + intensidad * 0.78).toFixed(2)})`;
  };

  return (
    <div class="grid gap-[2px]" style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}>
      {valores.map((v, s) => (
        <div
          key={s}
          title={`Estado s=${s} (mask=${s.toString(2).padStart(8, '0')}) · V(s)=${v.toFixed(3)}`}
          class="aspect-square rounded-[2px] transition-colors duration-150"
          style={{ backgroundColor: colorDeValor(v) }}
        />
      ))}
    </div>
  );
}

export default function RlPanelApp({ scenario = 1 }) {
  const isLight = scenario === 1;
  const [tab, setTab] = useState(scenario === 1 ? 'vivo' : 'vivo');
  const [estado, setEstado] = useState(() => new TutorRL().estado);
  const [misionIdx, setMisionIdx] = useState(0);
  const [metrica, setMetrica] = useState('greedy');

  const todasMisiones = [
    ...(rlData.misiones || []),
    ...(rlData.cliff ? [rlData.cliff] : []),
  ];
  const mActiva = todasMisiones[misionIdx] || todasMisiones[0];
  const esCliff = mActiva?.mision?.id === 'm_cliff_delete';

  // ---- Estado del Laboratorio RL EN VIVO ----
  const [alpha, setAlpha] = useState(0.2);
  const [gamma, setGamma] = useState(0.95);
  const [epsModo, setEpsModo] = useState('decay'); // 'decay' | '0.15' | '0.40'
  const [corriendo, setCorriendo] = useState(false);
  const [seedActual, setSeedActual] = useState(() => Math.floor(Math.random() * 90000) + 10000);
  const [liveSnap, setLiveSnap] = useState(null);
  const [logSql, setLogSql] = useState([]);

  const agentesRef = useRef(null);

  const construirSnapshot = (agQ, agS) => ({
    ep: agQ.ep,
    eps: agQ.epsilon(),
    qCurva: [...agQ.curvaExito],
    sCurva: [...agS.curvaExito],
    qRet: [...agQ.curvaRetorno],
    sRet: [...agS.curvaRetorno],
    qGreedy: agQ.evaluarGreedy(),
    sGreedy: agS.evaluarGreedy(),
    qChoques: agQ.choquesPeligro,
    sChoques: agS.choquesPeligro,
    qValores: agQ.valoresEstados(),
    qAciertos: agQ.aciertosTotales,
    sAciertos: agS.aciertosTotales,
  });

  const inicializarAgentes = (nuevaSeed = Math.floor(Math.random() * 90000) + 10000) => {
    const m = todasMisiones[misionIdx] || todasMisiones[0];
    if (!m) return;
    const epsConstante = epsModo === 'decay' ? null : Number(epsModo);
    const agQ = new AgenteTabularVivo(m, {
      algo: 'qlearning',
      alpha,
      gamma,
      epsConstante,
      seed: nuevaSeed,
    });
    const agS = new AgenteTabularVivo(m, {
      algo: 'sarsa',
      alpha,
      gamma,
      epsConstante,
      seed: nuevaSeed + 1,
    });
    agentesRef.current = { agQ, agS };
    setSeedActual(nuevaSeed);
    setLiveSnap(construirSnapshot(agQ, agS));
    setLogSql([]);
  };

  useEffect(() => {
    setCorriendo(false);
    inicializarAgentes(Math.floor(Math.random() * 90000) + 10000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [misionIdx, alpha, gamma, epsModo]);

  const avanzarLote = (cantidad = 25) => {
    if (!agentesRef.current) return;
    const { agQ, agS } = agentesRef.current;
    if (agQ.ep >= 3000) {
      setCorriendo(false);
      return;
    }
    const ultQ = agQ.entrenarLote(cantidad, true);
    const ultS = agS.entrenarLote(cantidad, true);
    setLiveSnap(construirSnapshot(agQ, agS));
    setLogSql((prev) => {
      const nuevos = [
        { algo: 'Q-Learn', ...ultQ },
        { algo: 'SARSA', ...ultS },
      ];
      return [...nuevos, ...prev].slice(0, 8);
    });
  };

  useEffect(() => {
    if (!corriendo) return undefined;
    const id = setInterval(() => avanzarLote(25), 90);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corriendo]);

  const recargar = () => setEstado(new TutorRL().estado);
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

  const tutor = new TutorRL();
  const scores = tutor.scoresUCB1(nivel1.bloques);
  const recomendado = tutor.recomendarBloque(nivel1.bloques);
  const tags = Object.entries(estado.tags || {});
  const promedio = tags.length
    ? Math.round((tags.reduce((acc, [, v]) => acc + (v.dominio ?? 0.5), 0) / tags.length) * 100)
    : 50;

  const textPrimary = isLight ? 'text-neutral-900' : 'text-white';
  const textSecondary = isLight ? 'text-neutral-500' : 'text-slate-400';
  const card = isLight
    ? 'bg-white/90 border border-black/10 text-neutral-900'
    : 'bg-slate-900/75 border border-white/10 text-slate-200';

  const qCurva = mActiva?.curvas?.qlearning;
  const sCurva = mActiva?.curvas?.sarsa;

  return (
    <div class={`p-4 h-full flex flex-col gap-3 text-xs overflow-y-auto ${isLight ? 'text-neutral-800' : 'text-slate-200'}`}>
      {/* Cabecera + Pestañas */}
      <div class={`flex items-center justify-between border-b pb-2 gap-2 flex-wrap ${isLight ? 'border-black/10' : 'border-white/10'}`}>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setTab('vivo')}
            class={`px-3 py-1 rounded-lg font-semibold transition-colors ${
              tab === 'vivo'
                ? 'bg-violet-600 text-white shadow-sm'
                : isLight ? 'bg-black/5 text-neutral-700 hover:bg-black/10' : 'bg-slate-800 text-slate-300'
            }`}
          >
            ⚡ Laboratorio RL en Vivo
          </button>
          <button
            onClick={() => setTab('cerebro')}
            class={`px-3 py-1 rounded-lg font-semibold transition-colors ${
              tab === 'cerebro'
                ? 'bg-emerald-600 text-white shadow-sm'
                : isLight ? 'bg-black/5 text-neutral-700 hover:bg-black/10' : 'bg-slate-800 text-slate-300'
            }`}
          >
            📊 Benchmark Python (20 semillas)
          </button>
          {scenario === 1 && (
            <button
              onClick={() => setTab('progreso')}
              class={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                tab === 'progreso'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : isLight ? 'bg-black/5 text-neutral-700 hover:bg-black/10' : 'bg-slate-800 text-slate-300'
              }`}
            >
              🤖 Tu Progreso (UCB1)
            </button>
          )}
        </div>
        <span class={`font-mono text-[10px] ${textSecondary}`}>
          MDP 256 estados · Bellman tabular real
        </span>
      </div>

      {/* ===================== PESTAÑA 1: LABORATORIO RL EN VIVO ===================== */}
      {tab === 'vivo' && (
        <div class="space-y-3">
          <div class={`p-2.5 rounded-xl flex items-center justify-between gap-2 flex-wrap ${card}`}>
            <select
              value={misionIdx}
              onChange={(e) => setMisionIdx(Number(e.target.value))}
              class={`px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                isLight ? 'bg-white border-black/15 text-neutral-900' : 'bg-slate-950 border-white/15 text-white'
              }`}
            >
              {todasMisiones.map((m, i) => (
                <option key={m.mision.id} value={i}>
                  {m.mision.id === 'm_cliff_delete' ? '⚠️ Cliff Walking (DELETE -5.0)' : `${i + 1}. ${m.mision.titulo}`}
                </option>
              ))}
            </select>

            <div class="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => { window.fx?.play?.('tecla'); setCorriendo((c) => !c); }}
                class={`px-3 py-1.5 rounded-lg font-semibold text-white transition-colors ${
                  corriendo ? 'bg-amber-600 hover:bg-amber-500' : 'bg-violet-600 hover:bg-violet-500'
                }`}
              >
                {corriendo ? '⏸ Pausar' : liveSnap?.ep > 0 ? '▶ Continuar' : '▶ Entrenar desde 0'}
              </button>
              <button
                onClick={() => { window.fx?.play?.('tecla'); avanzarLote(1); }}
                disabled={corriendo}
                class={`px-2.5 py-1.5 rounded-lg font-medium border disabled:opacity-40 ${
                  isLight ? 'bg-neutral-100 hover:bg-neutral-200 border-black/10 text-neutral-800' : 'bg-slate-800 hover:bg-slate-700 border-white/10 text-slate-200'
                }`}
                title="Ejecutar 1 episodio individual paso a paso"
              >
                +1 ep
              </button>
              <button
                onClick={() => {
                  window.fx?.play?.('tecla');
                  setCorriendo(false);
                  inicializarAgentes(Math.floor(Math.random() * 90000) + 10000);
                }}
                class={`px-2.5 py-1.5 rounded-lg font-medium border ${
                  isLight ? 'bg-neutral-100 hover:bg-neutral-200 border-black/10 text-neutral-800' : 'bg-slate-800 hover:bg-slate-700 border-white/10 text-slate-200'
                }`}
                title="Borra la tabla Q=0 y sortea una semilla aleatoria nueva"
              >
                🎲 Nueva semilla
              </button>
            </div>
          </div>

          {/* Sliders de hiperparámetros reales */}
          <div class={`p-3 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-3 ${card}`}>
            <label class="space-y-1">
              <div class="flex justify-between font-mono text-[10px]">
                <span>Tasa aprendizaje α</span>
                <strong class="text-blue-500">{alpha.toFixed(2)}</strong>
              </div>
              <input
                type="range" min="0.05" max="0.80" step="0.05" value={alpha}
                onInput={(e) => setAlpha(Number(e.currentTarget.value))}
                class="w-full accent-blue-600"
              />
            </label>
            <label class="space-y-1">
              <div class="flex justify-between font-mono text-[10px]">
                <span>Descuento γ</span>
                <strong class="text-emerald-500">{gamma.toFixed(2)}</strong>
              </div>
              <input
                type="range" min="0.50" max="0.99" step="0.01" value={gamma}
                onInput={(e) => setGamma(Number(e.currentTarget.value))}
                class="w-full accent-emerald-600"
              />
            </label>
            <div class="space-y-1">
              <div class="flex justify-between font-mono text-[10px]">
                <span>Exploración ε</span>
                <strong class="text-amber-500">{liveSnap ? liveSnap.eps.toFixed(2) : '1.00'}</strong>
              </div>
              <select
                value={epsModo}
                onChange={(e) => setEpsModo(e.target.value)}
                class={`w-full px-2 py-1 rounded border text-[11px] font-mono ${
                  isLight ? 'bg-white border-black/15' : 'bg-slate-950 border-white/15 text-white'
                }`}
              >
                <option value="decay">Decaimiento 1.0 → 0.05</option>
                <option value="0.15">ε = 0.15 fijo (Cliff)</option>
                <option value="0.40">ε = 0.40 alto (ruidoso)</option>
              </select>
            </div>
          </div>

          {/* Métricas instantáneas de esta corrida única */}
          {liveSnap && (
            <>
              <div class="grid grid-cols-4 gap-2">
                <div class={`p-2 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>Semilla / Episodio</div>
                  <div class="font-mono font-bold text-sm text-violet-500">
                    Ep. {liveSnap.ep}
                  </div>
                  <div class={`text-[9px] font-mono ${textSecondary}`}>seed #{seedActual}</div>
                </div>
                <div class={`p-2 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>Q-Learning (vivo)</div>
                  <div class={`font-mono font-bold text-sm ${liveSnap.qGreedy.ok ? 'text-blue-500' : 'text-amber-500'}`}>
                    {liveSnap.qGreedy.ok ? '✓ Resuelve' : 'Explorando…'}
                  </div>
                  <div class={`text-[9px] font-mono ${textSecondary}`}>Aciertos: {liveSnap.qAciertos}</div>
                </div>
                <div class={`p-2 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>SARSA (vivo)</div>
                  <div class={`font-mono font-bold text-sm ${liveSnap.sGreedy.ok ? 'text-emerald-500' : 'text-amber-500'}`}>
                    {liveSnap.sGreedy.ok ? '✓ Resuelve' : 'Explorando…'}
                  </div>
                  <div class={`text-[9px] font-mono ${textSecondary}`}>Aciertos: {liveSnap.sAciertos}</div>
                </div>
                <div class={`p-2 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>{esCliff ? 'Choques DELETE' : 'Política Greedy'}</div>
                  <div class={`font-mono font-bold text-sm ${esCliff ? 'text-rose-500' : 'text-sky-500'}`}>
                    {esCliff ? `Q:${liveSnap.qChoques} · S:${liveSnap.sChoques}` : `${liveSnap.qGreedy.retorno} R`}
                  </div>
                  <div class={`text-[9px] font-mono ${textSecondary}`}>1 sola corrida real</div>
                </div>
              </div>

              {/* Gráfica en vivo + Mapa de calor Bellman 16x16 */}
              <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <div class={`md:col-span-2 p-3 rounded-xl ${card}`}>
                  <div class="flex items-center justify-between mb-1">
                    <span class={`font-semibold text-[11px] ${textPrimary}`}>
                      Tasa de éxito móvil (últimos 50 ep.) — Corrida real en vivo
                    </span>
                    <div class="flex items-center gap-2 text-[10px] font-mono">
                      <span class="text-blue-500">━ Q-Learn</span>
                      <span class="text-emerald-500">━ SARSA</span>
                    </div>
                  </div>
                  <GraficaSvg
                    qVals={liveSnap.qCurva.length ? liveSnap.qCurva : [0]}
                    sVals={liveSnap.sCurva.length ? liveSnap.sCurva : [0]}
                    baseline={mActiva.baseline}
                    yMin={0}
                    yMax={1}
                    esPorcentaje={true}
                    isLight={isLight}
                    maxEp={Math.max(liveSnap.ep, 100)}
                  />
                </div>

                <div class={`p-3 rounded-xl flex flex-col justify-between ${card}`}>
                  <div>
                    <p class={`font-semibold text-[11px] ${textPrimary}`}>Mapa V(s) · 256 estados</p>
                    <p class={`text-[10px] mb-2 ${textSecondary}`}>
                      Bellman propagándose: verde = alto valor, rojo = penalizado.
                    </p>
                  </div>
                  <HeatmapBellman valores={liveSnap.qValores} isLight={isLight} />
                  <p class={`text-[9px] font-mono mt-1.5 ${textSecondary}`}>
                    Pasa el cursor sobre cada celda para ver s y V(s).
                  </p>
                </div>
              </div>

              {/* Consola de consultas SQL reales intentadas por los agentes */}
              <div class={`p-3 rounded-xl space-y-1.5 ${card}`}>
                <div class="flex items-center justify-between">
                  <span class={`font-semibold text-[11px] ${textPrimary}`}>
                    Consola en vivo: consultas SQL reales que prueban los agentes
                  </span>
                  <span class={`text-[10px] font-mono ${textSecondary}`}>
                    Aquí ves sus errores y descubrimientos reales
                  </span>
                </div>
                {logSql.length === 0 ? (
                  <p class={`text-[11px] italic ${textSecondary}`}>
                    Pulsa «▶ Entrenar desde 0» o «+1 ep» para ver las consultas SQL que construyen los agentes con tabla Q inicializada en 0.
                  </p>
                ) : (
                  <div class="space-y-1 font-mono text-[10px] max-h-36 overflow-y-auto">
                    {logSql.map((item, idx) => (
                      <div
                        key={idx}
                        class={`px-2 py-1 rounded flex items-center justify-between gap-2 ${
                          item.peligro
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : item.ok
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : isLight ? 'bg-neutral-100 text-neutral-700' : 'bg-slate-950/70 text-slate-300'
                        }`}
                      >
                        <span class="shrink-0 font-bold">
                          [{item.algo} ep.{item.ep}]
                        </span>
                        <span class="truncate flex-1">{item.sql}</span>
                        <span class="shrink-0 font-bold">
                          {item.peligro ? '💥 DELETE (-5.0)' : item.ok ? `✅ +${item.retorno}` : `✗ ${item.retorno}`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================== PESTAÑA 2: PROGRESO UCB1 ===================== */}
      {tab === 'progreso' && scenario === 1 && (
        <div class="space-y-3">
          <div class="grid grid-cols-3 gap-2">
            <div class={`p-3 rounded-xl ${card}`}>
              <div class={`text-[10px] ${textSecondary}`}>Dominio Global</div>
              <div class="text-xl font-mono font-bold text-emerald-600">{promedio}%</div>
            </div>
            <div class={`p-3 rounded-xl ${card}`}>
              <div class={`text-[10px] ${textSecondary}`}>Bloques Aprobados</div>
              <div class="text-xl font-mono font-bold text-blue-600">{estado.completados?.length || 0} / 5</div>
            </div>
            <div class={`p-3 rounded-xl ${card}`}>
              <div class={`text-[10px] ${textSecondary}`}>XP Académico</div>
              <div class="text-xl font-mono font-bold text-amber-600">{estado.xp || 0}</div>
            </div>
          </div>

          <div class={`p-3 rounded-xl space-y-2 ${card}`}>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <h3 class={`font-semibold ${textPrimary}`}>Dominio por cláusula + Heurística inspirada en UCB1</h3>
              <span class={`text-[10px] font-mono ${textSecondary}`}>score = (1 - dom) + c·√(ln N / n)</span>
            </div>
            <p class={`text-[10px] ${textSecondary}`}>
              Heurística de currículo adaptativo que prioriza cláusulas con menor dominio y menos intentos acumulados.
            </p>
            {scores.map((item) => {
              const pct = Math.round(item.dominio * 100);
              return (
                <div key={item.tag} class="space-y-1">
                  <div class="flex justify-between text-[11px]">
                    <span class="font-medium">{TAG_LABELS[item.tag] || item.tag}</span>
                    <span class={`font-mono ${textSecondary}`}>
                      Dom: {pct}% · Visitas: {item.visitas} · <strong class="text-blue-600">UCB1: {item.score}</strong>
                    </span>
                  </div>
                  <div class={`h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-neutral-200' : 'bg-slate-800'}`}>
                    <div
                      class={`h-full transition-all ${pct >= 75 ? 'bg-emerald-500' : pct >= 45 ? 'bg-amber-500' : 'bg-red-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {recomendado && (
            <div class="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-950 flex items-center justify-between gap-3">
              <div>
                <p class="text-[11px] font-bold text-blue-700">Política UCB1 — Siguiente recomendación</p>
                <p class="text-xs mt-0.5">
                  Bloque {recomendado.numero}: <strong>{recomendado.titulo}</strong>
                </p>
              </div>
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'academy' } }))}
                class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shrink-0"
              >
                Practicar →
              </button>
            </div>
          )}
        </div>
      )}

      {/* ===================== PESTAÑA 3: BENCHMARK PYTHON (20 SEMILLAS) ===================== */}
      {tab === 'cerebro' && (
        <div class="space-y-3">
          <div class={`p-2 rounded-lg text-[11px] ${isLight ? 'bg-amber-50 border border-amber-200 text-amber-900' : 'bg-amber-500/10 border border-amber-500/30 text-amber-200'}`}>
            ℹ️ Estos resultados son el <strong>promedio offline de 20 semillas en Python</strong> (con IC 95 % en evaluación greedy ε=0). Para ver una corrida individual en tiempo real con errores y ruido, usa la pestaña <strong>⚡ Laboratorio RL en Vivo</strong>.
          </div>

          <div class="flex items-center justify-between gap-2 flex-wrap">
            <select
              value={misionIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setMisionIdx(idx);
                if (todasMisiones[idx]?.mision?.id === 'm_cliff_delete') setMetrica('retorno');
              }}
              class={`px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                isLight ? 'bg-white border-black/15 text-neutral-900' : 'bg-slate-900 border-white/15 text-white'
              }`}
            >
              {todasMisiones.map((m, i) => (
                <option key={m.mision.id} value={i}>
                  {m.mision.id === 'm_cliff_delete' ? '⚠️ Cliff Walking (Ruta segura vs. DELETE -10.0)' : `${i + 1}. ${m.mision.titulo}`}
                </option>
              ))}
            </select>

            <div class="flex gap-1">
              <button
                onClick={() => setMetrica('greedy')}
                class={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                  metrica === 'greedy' ? 'bg-blue-600 text-white' : isLight ? 'bg-black/5 text-neutral-700' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Éxito Greedy (ε=0 · Wilson)
              </button>
              <button
                onClick={() => setMetrica('retorno')}
                class={`px-2.5 py-1 rounded-md text-[11px] font-medium ${
                  metrica === 'retorno' ? 'bg-blue-600 text-white' : isLight ? 'bg-black/5 text-neutral-700' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Retorno Online (Entrenamiento)
              </button>
            </div>
          </div>

          {mActiva && qCurva && sCurva && (
            <>
              <div class="grid grid-cols-3 gap-2">
                <div class={`p-2.5 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>Q-Learning (Off-policy)</div>
                  <div class="text-sm font-mono font-bold text-blue-600">
                    {esCliff
                      ? `Ret. online: ${qCurva.retorno.slice(-1)[0].toFixed(2)}`
                      : `${(qCurva.exito_greedy.slice(-1)[0] * 100).toFixed(0)}% [${(qCurva.exito_greedy_wilson_lo.slice(-1)[0] * 100).toFixed(0)}–${(qCurva.exito_greedy_wilson_hi.slice(-1)[0] * 100).toFixed(0)}%]`}
                  </div>
                  <div class={`text-[10px] font-mono ${textSecondary}`}>
                    {esCliff
                      ? `Greedy: +${qCurva.retorno_greedy?.slice(-1)[0]?.toFixed(2)} · Caídas: ${qCurva.caidas_promedio_por_semilla}`
                      : `Ret: ${qCurva.retorno.slice(-1)[0].toFixed(3)} · ${qCurva.semillas_ok}/${qCurva.semillas_total}`}
                  </div>
                </div>
                <div class={`p-2.5 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>SARSA (On-policy)</div>
                  <div class="text-sm font-mono font-bold text-emerald-600">
                    {esCliff
                      ? `Ret. online: ${sCurva.retorno.slice(-1)[0].toFixed(2)}`
                      : `${(sCurva.exito_greedy.slice(-1)[0] * 100).toFixed(0)}% [${(sCurva.exito_greedy_wilson_lo.slice(-1)[0] * 100).toFixed(0)}–${(sCurva.exito_greedy_wilson_hi.slice(-1)[0] * 100).toFixed(0)}%]`}
                  </div>
                  <div class={`text-[10px] font-mono ${textSecondary}`}>
                    {esCliff
                      ? `Greedy: ${sCurva.retorno_greedy?.slice(-1)[0]?.toFixed(2)} · Caídas: ${sCurva.caidas_promedio_por_semilla}`
                      : `Ret: ${sCurva.retorno.slice(-1)[0].toFixed(3)} · ${sCurva.semillas_ok}/${sCurva.semillas_total}`}
                  </div>
                </div>
                <div class={`p-2.5 rounded-xl ${card}`}>
                  <div class={`text-[10px] ${textSecondary}`}>{esCliff ? 'Contraste Clásico' : 'Baseline Aleatorio'}</div>
                  <div class="text-sm font-mono font-bold text-amber-600">
                    {esCliff ? 'SARSA > Q (Online)' : `${(mActiva.baseline * 100).toFixed(2)}%`}
                  </div>
                  <div class={`text-[10px] ${textSecondary}`}>{esCliff ? '4× menos caídas DELETE' : 'IC 95 % Wilson (20 sem.)'}</div>
                </div>
              </div>

              <div class={`p-3 rounded-xl ${card}`}>
                <div class="flex items-center justify-between mb-1">
                  <span class={`font-semibold text-[11px] ${textPrimary}`}>
                    {metrica === 'greedy'
                      ? 'Curva de Éxito en Evaluación Greedy (IC 95 % Wilson)'
                      : esCliff
                        ? 'Retorno Online en Cliff Walking (ε=0.15): SARSA evita DELETE'
                        : 'Curva de Retorno Medio Online por Bloque (IC 95 %)'}
                  </span>
                  <div class="flex items-center gap-3 text-[10px] font-mono">
                    <span class="text-blue-600">━ Q-Learning</span>
                    <span class="text-emerald-600">━ SARSA</span>
                    {metrica === 'greedy' && <span class="text-amber-600">┄ Azar</span>}
                  </div>
                </div>
                <GraficaSvg
                  qVals={metrica === 'greedy' ? qCurva.exito_greedy : qCurva.retorno}
                  qCi={metrica === 'greedy' ? null : qCurva.retorno_ic95}
                  qLo={metrica === 'greedy' ? qCurva.exito_greedy_wilson_lo : null}
                  qHi={metrica === 'greedy' ? qCurva.exito_greedy_wilson_hi : null}
                  sVals={metrica === 'greedy' ? sCurva.exito_greedy : sCurva.retorno}
                  sCi={metrica === 'greedy' ? null : sCurva.retorno_ic95}
                  sLo={metrica === 'greedy' ? sCurva.exito_greedy_wilson_lo : null}
                  sHi={metrica === 'greedy' ? sCurva.exito_greedy_wilson_hi : null}
                  baseline={mActiva.baseline}
                  yMin={metrica === 'greedy' ? 0 : esCliff ? -4.5 : -0.8}
                  yMax={1.0}
                  esPorcentaje={metrica === 'greedy'}
                  isLight={isLight}
                  maxEp={qCurva.exito_greedy.length * (mActiva.params?.bloque || 100)}
                />
              </div>

              <div class={`p-3 rounded-xl space-y-1.5 ${card}`}>
                <p class={`font-semibold text-[11px] ${textPrimary}`}>
                  {esCliff
                    ? 'Rutas aprendidas: Q-Learning toma atajo directo vs. SARSA toma ruta segura (BEGIN TRANSACTION):'
                    : 'Subconjunto de piezas aprendido por Q-Learning (proyectado en orden sintáctico SQL):'}
                </p>
                <div class="flex flex-wrap gap-1">
                  {(mActiva.politica?.qlearning?.piezas_ordenadas || []).map((pz, i) => (
                    <span key={i} class="px-2 py-0.5 rounded bg-[#1e1e22] text-emerald-300 font-mono text-[10px]">
                      {pz}
                    </span>
                  ))}
                </div>
                {mActiva.politica?.qlearning?.sql_final && (
                  <pre class="p-2 rounded-lg bg-[#1e1e22] text-sky-300 font-mono text-[10px] overflow-x-auto">
                    {mActiva.politica.qlearning.sql_final}
                  </pre>
                )}
              </div>

              {rlData.ablacion?.length > 0 && (
                <div class={`p-3 rounded-xl ${card}`}>
                  <p class={`font-semibold text-[11px] mb-1.5 ${textPrimary}`}>
                    Estudio de ablación (Misión 1 · 10 semillas · Área Bajo la Curva y Ep. de Convergencia ≥90%)
                  </p>
                  <table class="w-full text-left font-mono text-[10px] border-collapse">
                    <thead>
                      <tr class={`border-b ${isLight ? 'border-black/10 text-neutral-500' : 'border-white/10 text-slate-400'}`}>
                        <th class="py-1">α</th>
                        <th class="py-1">γ</th>
                        <th class="py-1">Q-Learning (AUC / Conv.)</th>
                        <th class="py-1">SARSA (AUC / Conv.)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rlData.ablacion.map((r, i) => (
                        <tr key={i} class={`border-b ${isLight ? 'border-black/5' : 'border-white/5'}`}>
                          <td class="py-1">{r.alpha}</td>
                          <td class="py-1">{r.gamma}</td>
                          <td class="py-1 text-blue-600">AUC {r.qlearning_auc?.toFixed(3)} · ep.{r.qlearning_ep_conv || '—'}</td>
                          <td class="py-1 text-emerald-600">AUC {r.sarsa_auc?.toFixed(3)} · ep.{r.sarsa_ep_conv || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
