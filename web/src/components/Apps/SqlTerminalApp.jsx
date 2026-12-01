import { useState, useEffect, useRef } from 'preact/hooks';
import initSqlJs from 'sql.js';
import schemaSqlRaw from '../../../../missions/schema.sql?raw';
import rlData from '../../data/rlData.json';
import { validarConsulta } from '../../tutor/tutorRL.js';
import { AgenteTabularVivo } from '../../tutor/liveRlAgent.js';
import {
  MISIONES_BANCO,
  DIFICULTADES_AGENTE,
  cargarEstadoBanco,
  seleccionarMisionBanco,
  registrarMisionBancoResuelta,
  configurarRivalBanco,
} from '../../tutor/bancoState.js';

let sqlJsPromise = null;

async function cargarSqlJs() {
  if (sqlJsPromise) return sqlJsPromise;
  sqlJsPromise = (async () => {
    const initFn = typeof initSqlJs === 'function' ? initSqlJs : initSqlJs?.default;
    if (typeof initFn !== 'function') {
      throw new Error('No se pudo resolver initSqlJs desde el paquete sql.js.');
    }
    const base = (import.meta.env?.BASE_URL || './').replace(/\/?$/, '/');
    const candidatos = Array.from(new Set([`${base}sql-wasm.wasm`, './sql-wasm.wasm', '/sql-wasm.wasm']));
    let wasmBinary = null;
    for (const url of candidatos) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
          wasmBinary = buf;
          break;
        }
      } catch { /* ignore */ }
    }
    if (wasmBinary) return await initFn({ wasmBinary });
    return await initFn({ locateFile: (file) => `${base}${file}` });
  })().catch((err) => {
    sqlJsPromise = null;
    throw err;
  });
  return sqlJsPromise;
}

const PISTAS_MISION = {
  m1_saldos_negativos: [
    'Une clientes con sucursales usando: JOIN sucursales s ON c.sucursal_id = s.id',
    "Filtra con WHERE c.saldo < 0 AND s.ciudad = 'La Paz' y ordena con ORDER BY c.saldo ASC.",
  ],
  m2_mayores_ahorradores: [
    'Solo necesitas la tabla clientes: selecciona nombre y saldo.',
    'Usa WHERE saldo > 3000 ORDER BY saldo DESC.',
  ],
  m3_clientes_por_ciudad: [
    'Une clientes con sucursales y agrupa por s.ciudad usando COUNT(*) AS total.',
    'No olvides ordenar por total DESC al final.',
  ],
  m4_total_depositos: [
    'Encadena dos JOIN: clientes → cuentas (cu.cliente_id = c.id) → transacciones (t.cuenta_id = cu.id).',
    "Filtra WHERE t.tipo = 'deposito', suma con SUM(t.monto) AS total, agrupa por c.nombre y ordena DESC.",
  ],
  m5_creditos_vencidos: [
    'Une clientes c con creditos cr ON cr.cliente_id = c.id.',
    "Filtra WHERE cr.estado = 'vencido' AND cr.monto_aprobado > 5000 ORDER BY cr.monto_aprobado DESC.",
  ],
};

function fmtSeg(seg) {
  const s = Math.max(0, Math.floor(seg));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function SqlTerminalApp({ scenario = 2, onGoToNivel3 }) {
  const dbRef = useRef(null);
  const agenteRef = useRef(null);

  const [estadoBanco, setEstadoBanco] = useState(cargarEstadoBanco);
  const [dbReady, setDbReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [initError, setInitError] = useState(null);
  const [retryCount, setRetryCount] = useState(0);

  const misionesDisponibles = scenario === 3 ? MISIONES_BANCO : MISIONES_BANCO.filter((m) => m.acto === 2);
  const misionActiva =
    misionesDisponibles.find((m) => m.id === estadoBanco.misionActivaId) || misionesDisponibles[0];

  const [query, setQuery] = useState('SELECT * FROM clientes LIMIT 5;');
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [pistaNivel, setPistaNivel] = useState(0);
  const [slaRestante, setSlaRestante] = useState(misionActiva?.sla_segundos || 120);
  const [dueloActivo, setDueloActivo] = useState(false);
  const [agenteSnap, setAgenteSnap] = useState(null);

  const rlMisionData = (rlData.misiones || []).find((m) => m.mision?.id === misionActiva?.id) || null;
  const yaResuelta = Boolean(estadoBanco.misionesResueltas?.[misionActiva?.id]);
  const diffCfg = DIFICULTADES_AGENTE[estadoBanco.dificultadAgente] || DIFICULTADES_AGENTE.estandar;

  // Escuchar cambios de misión desde MailApp
  useEffect(() => {
    const onBanco = (e) => setEstadoBanco(e.detail || cargarEstadoBanco());
    window.addEventListener('nexus:banco-state-update', onBanco);
    return () => window.removeEventListener('nexus:banco-state-update', onBanco);
  }, []);

  // Cargar sql.js con el esquema REAL completo missions/schema.sql
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setInitError(null);
    cargarSqlJs()
      .then((SQL) => {
        if (!mounted) return;
        const database = new SQL.Database();
        database.run(schemaSqlRaw);
        dbRef.current?.close?.();
        dbRef.current = database;
        setDbReady(true);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setInitError(err?.message || 'Error cargando sql.js');
        setLoading(false);
      });
    return () => {
      mounted = false;
      dbRef.current?.close?.();
      dbRef.current = null;
    };
  }, [retryCount]);

  // Reiniciar cronómetro SLA y agente RL en vivo al cambiar de misión o configuración de rival
  useEffect(() => {
    if (!misionActiva) return;
    setSlaRestante(misionActiva.sla_segundos || 120);
    setFeedback(null);
    setError(null);
    setPistaNivel(0);

    if (rlMisionData) {
      const seed = Math.floor(Math.random() * 90000) + 10000;
      const ag = new AgenteTabularVivo(rlMisionData, {
        algo: estadoBanco.algoritmoRival || 'qlearning',
        seed,
      });
      agenteRef.current = ag;
      setAgenteSnap({
        algo: ag.algo,
        seed,
        ep: 0,
        eps: 1.0,
        resuelto: false,
        epResuelto: null,
        ultimoSql: 'Inicializando Q(s,a) = 0…',
      });
      setDueloActivo(!Boolean(estadoBanco.misionesResueltas?.[misionActiva.id]));
    } else {
      agenteRef.current = null;
      setAgenteSnap(null);
      setDueloActivo(!Boolean(estadoBanco.misionesResueltas?.[misionActiva.id]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [misionActiva?.id, estadoBanco.algoritmoRival, estadoBanco.dificultadAgente]);

  // Temporizador SLA + entrenamiento real episodio a episodio del agente RL rival
  useEffect(() => {
    if (!dbReady || !dueloActivo || yaResuelta) return undefined;
    const id = setInterval(() => {
      setSlaRestante((s) => (s > 0 ? s - 1 : 0));

      const ag = agenteRef.current;
      if (ag && ag.ep < 3500) {
        const prevResuelto = ag._yaResolvio;
        if (!prevResuelto) {
          const ult = ag.entrenarLote(diffCfg.epPorTick, false);
          const gr = ag.evaluarGreedy();
          if (gr.ok) {
            ag._yaResolvio = true;
            ag._epResuelto = ag.ep;
          }
          setAgenteSnap({
            algo: ag.algo,
            seed: ag.seed,
            ep: ag.ep,
            eps: ag.epsilon(),
            resuelto: Boolean(ag._yaResolvio),
            epResuelto: ag._epResuelto || null,
            ultimoSql: gr.ok ? gr.sql : (ult?.sql || '(explorando…)'),
          });
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [dbReady, dueloActivo, yaResuelta, diffCfg.epPorTick]);

  const ejecutarExploracion = () => {
    if (!dbRef.current) return;
    const limpia = (query || '').trim();
    if (!limpia) {
      setError('Escribe una consulta SQL antes de ejecutar.');
      return;
    }
    try {
      window.fx?.play?.('tecla');
      const res = dbRef.current.exec(limpia);
      setResults(res);
      setError(null);
    } catch (err) {
      setError(err.message);
      setResults(null);
      window.fx?.play?.('error');
    }
  };

  const entregarMision = () => {
    if (!dbRef.current || !misionActiva) return;
    const bloqueVal = {
      consulta_esperada: misionActiva.consulta_esperada,
      orden_importa: misionActiva.consulta_esperada.toUpperCase().includes('ORDER BY'),
    };
    const val = validarConsulta(dbRef.current, query, bloqueVal);
    if (val.errorSql) {
      setError(val.errorSql);
      setResults(null);
      setFeedback({ ok: false, texto: `Error SQL: ${val.errorSql}` });
      window.fx?.play?.('error');
      return;
    }

    setError(null);
    setResults([{ columns: val.columnas, values: val.filas }]);

    if (val.ok) {
      const tiempoUsado = Math.max(1, (misionActiva.sla_segundos || 120) - slaRestante);
      const cumplioSla = slaRestante > 0;
      const ganoAlAgente = agenteSnap ? !agenteSnap.resuelto : true;
      const puntos = 100 + (cumplioSla ? 50 : 0) + (ganoAlAgente ? 50 : 0);

      setDueloActivo(false);
      registrarMisionBancoResuelta(misionActiva.id, {
        puntos,
        tiempoUsado,
        ganoAlAgente,
        cumplioSla,
      });

      setFeedback({
        ok: true,
        texto: `✅ ¡Reporte validado! +${puntos} pts (${tiempoUsado}s${cumplioSla ? ' · SLA cumplido' : ' · fuera de SLA'}${agenteSnap ? (ganoAlAgente ? ' · 🏆 Venciste al agente RL' : ' · El agente RL terminó antes') : ''}).`,
      });
      window.fx?.play?.('exito');
      window.dispatchEvent(new CustomEvent('nexus:mision-resuelta', {
        detail: { id: misionActiva.id, puntos, pasos: 1 },
      }));
      if (misionActiva.logro) {
        window.dispatchEvent(new CustomEvent('nexus:logro', { detail: misionActiva.logro }));
      }
      window.dispatchEvent(new CustomEvent('nexus:toast', {
        detail: { texto: `✅ Misión "${misionActiva.titulo}" aprobada (+${puntos} pts)`, tipo: 'exito' },
      }));
    } else {
      window.fx?.play?.('error');
      setFeedback({
        ok: false,
        texto: val.detalle || 'El resultado no coincide exactamente con lo solicitado por el correo. Revisa columnas, filtros y orden.',
      });
    }
  };

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      ejecutarExploracion();
    }
  };

  if (loading) {
    return <div class="p-8 text-center text-slate-400">Cargando base de datos corporativa Banco Nexus (sql.js)...</div>;
  }
  if (initError && !dbReady) {
    return (
      <div class="p-6 text-center space-y-3">
        <div class="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded">{initError}</div>
        <button onClick={() => setRetryCount((c) => c + 1)} class="px-3 py-1.5 bg-blue-600 text-white rounded text-xs">
          Reintentar carga
        </button>
      </div>
    );
  }

  const pistas = PISTAS_MISION[misionActiva?.id] || [];
  const hechasActo2 = MISIONES_BANCO.filter((m) => m.acto === 2 && estadoBanco.misionesResueltas?.[m.id]).length;

  return (
    <div class="h-full flex flex-col text-xs text-slate-200">
      {/* Barra de misión activa + SLA + selector */}
      <div class="px-3 py-2 border-b border-white/10 bg-slate-900/90 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 min-w-0">
          <select
            value={misionActiva?.id}
            onChange={(e) => seleccionarMisionBanco(e.target.value)}
            class="px-2 py-1 rounded bg-slate-950 border border-white/15 text-xs text-white font-medium max-w-[230px]"
          >
            {misionesDisponibles.map((m) => (
              <option key={m.id} value={m.id}>
                {estadoBanco.misionesResueltas?.[m.id] ? '✓ ' : ''}{m.titulo}
              </option>
            ))}
          </select>
          <span
            class={`px-2 py-0.5 rounded font-mono font-bold border ${
              yaResuelta
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : slaRestante <= 25
                  ? 'bg-red-500/25 text-red-300 border-red-500/50 animate-pulse'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
            }`}
          >
            {yaResuelta ? '✓ APROBADA' : `⏱ SLA ${fmtSeg(slaRestante)}`}
          </span>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'er' } }))}
            class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px]"
          >
            🗄️ Esquema E-R
          </button>
          <button
            onClick={() => setPistaNivel((n) => Math.min(pistas.length, n + 1))}
            disabled={pistaNivel >= pistas.length}
            class="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 text-amber-200 border border-amber-400/30 text-[11px]"
          >
            💡 Pista ({pistaNivel}/{pistas.length})
          </button>
          {scenario === 2 && hechasActo2 >= 4 && onGoToNivel3 && (
            <button
              onClick={onGoToNivel3}
              class="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11px]"
            >
              🚨 Ir a Cap. 3 →
            </button>
          )}
        </div>
      </div>

      {/* Enunciado + Widget Duelo RL en vivo */}
      <div class="grid grid-cols-1 md:grid-cols-3 gap-2 p-2.5 border-b border-white/10 bg-slate-900/50">
        <div class="md:col-span-2 space-y-1.5">
          <div class="flex items-center gap-2">
            <span class="font-semibold text-white">{misionActiva?.remitente}:</span>
            <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-sky-300">{misionActiva?.tema}</span>
          </div>
          <p class="text-slate-300 leading-snug">{misionActiva?.correo}</p>
          {pistaNivel > 0 && (
            <div class="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] space-y-0.5">
              {pistas.slice(0, pistaNivel).map((p, i) => (
                <div key={i}>💡 {p}</div>
              ))}
            </div>
          )}
        </div>

        {/* Panel lateral: Duelo RL REAL en tiempo real */}
        {agenteSnap ? (
          <div class="p-2 rounded-lg bg-slate-950/80 border border-violet-500/30 flex flex-col justify-between gap-1.5">
            <div class="flex items-center justify-between gap-1">
              <span class="font-semibold text-violet-300 text-[11px]">⚡ Rival RL en vivo</span>
              <span class="font-mono text-[10px] text-slate-400">seed #{agenteSnap.seed}</span>
            </div>
            <div class="flex gap-1">
              <select
                value={estadoBanco.algoritmoRival}
                onChange={(e) => configurarRivalBanco({ algoritmoRival: e.target.value })}
                class="flex-1 bg-slate-900 border border-white/10 rounded px-1.5 py-0.5 text-[10px] font-mono"
              >
                <option value="qlearning">Q-Learning</option>
                <option value="sarsa">SARSA</option>
              </select>
              <select
                value={estadoBanco.dificultadAgente}
                onChange={(e) => configurarRivalBanco({ dificultadAgente: e.target.value })}
                class="flex-1 bg-slate-900 border border-white/10 rounded px-1.5 py-0.5 text-[10px] font-mono"
              >
                {Object.values(DIFICULTADES_AGENTE).map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
            </div>
            <div class="flex items-center justify-between font-mono text-[10px]">
              <span>Ep. <strong class="text-white">{agenteSnap.ep}</strong> · ε={agenteSnap.eps.toFixed(2)}</span>
              <span class={agenteSnap.resuelto ? 'text-rose-400 font-bold' : 'text-amber-300'}>
                {agenteSnap.resuelto ? `🏁 Resuelto (ep.${agenteSnap.epResuelto})` : 'Entrenando…'}
              </span>
            </div>
            <div class="px-1.5 py-1 rounded bg-black/50 font-mono text-[9px] text-slate-300 truncate" title={agenteSnap.ultimoSql}>
              {agenteSnap.ultimoSql}
            </div>
          </div>
        ) : (
          <div class="p-2 rounded-lg bg-rose-950/40 border border-rose-500/30 flex flex-col justify-center">
            <p class="font-semibold text-rose-300 text-[11px]">🚨 Misión Solo Humano (Auditoría)</p>
            <p class="text-[10px] text-rose-200/80 mt-1">
              Este incidente regulatorio no está automatizado por agentes RL. Tu criterio SQL es la única defensa.
            </p>
          </div>
        )}
      </div>

      {/* Editor SQL */}
      <div class="p-2.5 border-b border-white/10 bg-slate-950/60 flex gap-2">
        <textarea
          value={query}
          onInput={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          class="flex-1 bg-black/50 text-emerald-300 font-mono text-xs p-2.5 rounded-lg border border-white/15 focus:border-blue-500 focus:outline-none resize-none h-24"
          placeholder="Escribe tu consulta SQL sobre sucursales, clientes, cuentas, transacciones o creditos..."
        />
        <div class="flex flex-col justify-between gap-1.5 shrink-0">
          <button
            onClick={ejecutarExploracion}
            class="px-3 py-2 bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 rounded-lg font-medium transition-colors"
            title="Solo prueba la consulta sin enviarla (Ctrl+Enter)"
          >
            ▶ Probar SQL
          </button>
          <button
            onClick={entregarMision}
            class="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold shadow-md transition-colors"
            title="Valida tu resultado contra lo pedido en el correo"
          >
            📨 Enviar Reporte
          </button>
        </div>
      </div>

      {/* Feedback de validación */}
      {feedback && (
        <div
          class={`mx-3 mt-2 p-2.5 rounded-lg border text-xs font-medium ${
            feedback.ok
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          {feedback.texto}
        </div>
      )}

      {/* Resultados de tabla */}
      <div class="flex-1 overflow-auto p-3">
        {error && (
          <div class="mb-3 p-2.5 bg-red-500/15 border border-red-500/30 text-red-300 font-mono text-xs rounded-lg">
            Error SQLite: {error}
          </div>
        )}
        {!results && !error && (
          <div class="text-slate-400 italic">
            Usa <strong>▶ Probar SQL</strong> para inspeccionar tablas (ej. <code>SELECT * FROM sucursales;</code>) y pulsa <strong>📨 Enviar Reporte</strong> cuando tengas el resultado exacto.
          </div>
        )}
        {results && results.length > 0 && results.map((res, idx) => (
          <div key={idx} class="overflow-x-auto">
            <div class="text-[10px] font-mono text-slate-400 mb-1">{res.values.length} fila(s)</div>
            <table class="w-full text-xs text-left border-collapse">
              <thead>
                <tr class="border-b border-white/15 text-slate-400">
                  {res.columns.map((col) => <th key={col} class="p-1.5 font-mono">{col}</th>)}
                </tr>
              </thead>
              <tbody>
                {res.values.slice(0, 30).map((row, rIdx) => (
                  <tr key={rIdx} class="border-b border-white/5 hover:bg-white/5">
                    {row.map((val, cIdx) => (
                      <td key={cIdx} class="p-1.5 font-mono text-slate-100">
                        {val === null ? '<NULL>' : String(val)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
