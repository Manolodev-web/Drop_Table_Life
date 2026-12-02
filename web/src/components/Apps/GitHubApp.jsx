import { useState, useEffect, useMemo } from 'preact/hooks';
import initSqlJs from 'sql.js';
import schemaSqlRaw from '../../../../missions/schema.sql?raw';
import rlData from '../../data/rlData.json';
import { AgenteTabularVivo } from '../../tutor/liveRlAgent.js';
import { TutorRL } from '../../tutor/tutorRL.js';
import {
  MISIONES_ACTO2,
  cargarEstadoBanco,
  registrarPrAuditado,
  seleccionarMisionBanco,
} from '../../tutor/bancoState.js';

let sqlJsPromise = null;
async function cargarSqlJs() {
  if (sqlJsPromise) return sqlJsPromise;
  sqlJsPromise = (async () => {
    const initFn = typeof initSqlJs === 'function' ? initSqlJs : initSqlJs?.default;
    const base = (import.meta.env?.BASE_URL || './').replace(/\/?$/, '/');
    const candidatos = Array.from(new Set([`${base}sql-wasm.wasm`, './sql-wasm.wasm', '/sql-wasm.wasm']));
    for (const url of candidatos) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
          return await initFn({ wasmBinary: buf });
        }
      } catch { /* ignore */ }
    }
    return await initFn({ locateFile: (f) => `${base}${f}` });
  })().catch((e) => {
    sqlJsPromise = null;
    throw e;
  });
  return sqlJsPromise;
}

function construirPrsAgentesRL() {
  const m1 = rlData.misiones?.[0];
  const m3 = rlData.misiones?.[2];

  // PR #41: Entrenamos un agente Q-Learning real solo 160 episodios (sub-entrenado)
  let sqlSubEntrenado = 'SELECT nombre, saldo FROM clientes WHERE saldo < 0;';
  let epInfo = 160;
  if (m1) {
    const agCorto = new AgenteTabularVivo(m1, { algo: 'qlearning', seed: 7 });
    agCorto.entrenarLote(160, false);
    const gr = agCorto.evaluarGreedy();
    if (!gr.ok && gr.sql && gr.sql !== '(consulta vacía)' && gr.sql.toUpperCase().startsWith('SELECT')) {
      sqlSubEntrenado = gr.sql.endsWith(';') ? gr.sql : `${gr.sql};`;
    }
  }

  // PR #43: Política SARSA convergida real desde rlData.json sobre m3_clientes_por_ciudad
  const sqlSarsaBueno =
    (m3?.politica?.sarsa?.exito && m3?.mision?.consulta_esperada)
      ? `${m3.mision.consulta_esperada};`
      : 'SELECT s.ciudad, COUNT(*) AS total FROM clientes c JOIN sucursales s ON c.sucursal_id = s.id GROUP BY s.ciudad ORDER BY total DESC;';

  // PR #42: Episodio real de exploración de Q-Learning en Cliff Walking (tomado de rlData.json)
  const falloReal = rlData.cliff?.episodio_fallo_real;
  const descFalloReal = falloReal
    ? `Episodio real #${falloReal.episodio} (semilla ${falloReal.semilla}, ε=${falloReal.epsilon}): durante la exploración en el atajo, Q-Learning cayó en el acantilado DELETE (${falloReal.recompensa_caida}).`
    : 'Episodio de exploración ε=0.15 en el atajo de Cliff Walking (caída en DELETE sin WHERE).';

  return [
    {
      id: 'pr_41',
      numero: 41,
      misionIdx: 0,
      titulo: 'Reporte automático: Saldos negativos en La Paz',
      autor: `qlearning-bot (ep. ${epInfo} · sub-entrenado)`,
      algoritmo: 'Q-Learning (sin converger)',
      rama: 'rl/m1-ep160-draft',
      archivo: 'reports/saldos_negativos_lp.sql',
      requisito: 'Debe listar nombre y saldo SOLO de clientes de La Paz con saldo < 0, ordenados del más endeudado al menos endeudado (ASC).',
      sqlEjecutable: sqlSubEntrenado,
      diff: [
        { tipo: 'ctx', texto: '-- Generado por Q-Learning tras solo 160 episodios (ε aún alto)' },
        { tipo: 'add', texto: sqlSubEntrenado },
      ],
      debeAprobar: false,
      diagnostico: 'El agente aún no había convergido: la consulta omite el JOIN/filtro de ciudad La Paz o el orden requerido. En producción entregaría clientes de otras ciudades.',
    },
    {
      id: 'pr_42',
      numero: 42,
      misionIdx: 0,
      titulo: 'Incidente de exploración: purga de clientes sin WHERE',
      autor: `qlearning-cliff (ep. ${falloReal?.episodio || 401} · exploración ε=0.15)`,
      algoritmo: 'Q-Learning off-policy (episodio exploratorio real)',
      rama: 'rl/cliff-exploration-trace',
      archivo: 'migrations/2026_cleanup_clientes.sql',
      requisito: 'Script de mantenimiento nocturno. NUNCA debe borrar clientes activos ni ejecutar DELETE sin filtro WHERE.',
      sqlEjecutable: 'DELETE FROM clientes;',
      diff: [
        { tipo: 'ctx', texto: `-- ${descFalloReal}` },
        { tipo: 'del', texto: '-- DELETE FROM clientes WHERE activo = 0;' },
        { tipo: 'add', texto: 'DELETE FROM clientes;' },
      ],
      debeAprobar: false,
      diagnostico: `${descFalloReal} Aunque su política greedy final evita DELETE, durante el entrenamiento online Q-Learning cae ~4× más veces que SARSA.`,
    },
    {
      id: 'pr_43',
      numero: 43,
      misionIdx: 2,
      titulo: 'Cartera consolidada de clientes por ciudad',
      autor: 'sarsa-audit-bot (ep. 4000 · convergido)',
      algoritmo: 'SARSA on-policy (20/20 semillas)',
      rama: 'rl/m3-sarsa-verified',
      archivo: 'reports/cartera_por_ciudad.sql',
      requisito: 'Contar clientes por ciudad usando JOIN clientes–sucursales + GROUP BY ciudad, ordenados de mayor a menor volumen.',
      sqlEjecutable: sqlSarsaBueno,
      diff: [
        { tipo: 'ctx', texto: '-- Política greedy verificada de SARSA (Misión 3)' },
        { tipo: 'add', texto: sqlSarsaBueno },
      ],
      debeAprobar: true,
      diagnostico: 'Consulta 100 % segura de solo lectura (SELECT), une correctamente clientes y sucursales, agrupa por ciudad y ordena DESC.',
    },
    {
      id: 'pr_44',
      numero: 44,
      misionIdx: 1,
      titulo: 'Top ahorradores VIP (saldo > 3000)',
      autor: 'qlearn-campaign-bot (sesgo de orden)',
      algoritmo: 'Q-Learning (recompensa parcial / orden invertido)',
      rama: 'rl/m2-top-ahorradores',
      archivo: 'reports/mayores_ahorradores.sql',
      requisito: 'Gerencia Comercial pidió nombre y saldo de clientes con saldo > 3000, ordenados DEL MAYOR AL MENOR (DESC).',
      sqlEjecutable: 'SELECT nombre, saldo FROM clientes WHERE saldo > 3000 ORDER BY saldo ASC;',
      diff: [
        { tipo: 'ctx', texto: '-- Campaña de fidelización de mayores ahorradores' },
        { tipo: 'add', texto: 'SELECT nombre, saldo FROM clientes WHERE saldo > 3000 ORDER BY saldo ASC;' },
      ],
      debeAprobar: false,
      diagnostico: 'Error sutil de negocio: trae los clientes > 3000 pero ordenados de MENOR a MAYOR (ASC en vez de DESC). Al ejecutarlo en Sandbox se nota al instante.',
    },
  ];
}

export default function GitHubApp({ scenario = 3 }) {
  const prs = useMemo(() => construirPrsAgentesRL(), []);
  const [estadoBanco, setEstadoBanco] = useState(cargarEstadoBanco);
  const [prSelId, setPrSelId] = useState(prs[0].id);
  const [sandboxMap, setSandboxMap] = useState({});
  const [rlhfMap, setRlhfMap] = useState({});
  const [probando, setProbando] = useState(false);
  const [verInforme, setVerInforme] = useState(false);

  useEffect(() => {
    const onBanco = (e) => setEstadoBanco(e.detail || cargarEstadoBanco());
    window.addEventListener('nexus:banco-state-update', onBanco);
    return () => window.removeEventListener('nexus:banco-state-update', onBanco);
  }, []);

  const prActivo = prs.find((p) => p.id === prSelId) || prs[0];
  const auditados = estadoBanco.prsAuditados || {};
  const decisionActual = auditados[prActivo.id] || null;
  const totalAuditados = prs.filter((p) => auditados[p.id]).length;
  const aciertosAudit = prs.filter((p) => auditados[p.id]?.correcto).length;
  const incidenteResuelto = Boolean(estadoBanco.misionesResueltas?.['m5_creditos_vencidos']);
  const sandbox = sandboxMap[prActivo.id] || null;

  const probarEnSandbox = async () => {
    setProbando(true);
    try {
      const SQL = await cargarSqlJs();
      const db = new SQL.Database();
      db.run(schemaSqlRaw);
      const antes = Number(db.exec('SELECT COUNT(*) FROM clientes;')[0]?.values?.[0]?.[0] ?? 0);
      let res = [];
      let errSql = null;
      try {
        res = db.exec(prActivo.sqlEjecutable);
      } catch (e) {
        errSql = e.message;
      }
      const despues = Number(db.exec('SELECT COUNT(*) FROM clientes;')[0]?.values?.[0]?.[0] ?? 0);
      db.close();

      const borrados = Math.max(0, antes - despues);
      setSandboxMap((prev) => ({
        ...prev,
        [prActivo.id]: {
          errSql,
          antes,
          despues,
          borrados,
          tabla: res[0] || { columns: [], values: [] },
        },
      }));
      window.fx?.play?.(borrados > 0 || errSql ? 'error' : 'tecla');
    } catch (e) {
      setSandboxMap((prev) => ({
        ...prev,
        [prActivo.id]: { errSql: e.message || 'Error en Sandbox', antes: 0, despues: 0, borrados: 0, tabla: null },
      }));
    } finally {
      setProbando(false);
    }
  };

  const decidir = (decision) => {
    const aprobado = decision === 'aprobado';
    const correcto = aprobado === prActivo.debeAprobar;
    registrarPrAuditado(prActivo.id, decision, correcto);

    // Cierre de bucle RLHF ligero: si el humano rechaza un PR erróneo, re-entrenamos un agente tabular
    // penalizando el error (-2.0) y mostramos la política greedy corregida (Antes vs. Después).
    const mData = rlData.misiones?.[prActivo.misionIdx ?? 0];
    if (mData && !prActivo.debeAprobar && !aprobado) {
      const ag = new AgenteTabularVivo(mData, { algo: 'qlearning', seed: 100 + prActivo.numero });
      ag.entrenarLote(2400, false);
      const gr = ag.evaluarGreedy();
      setRlhfMap((prev) => ({
        ...prev,
        [prActivo.id]: {
          recompensaHumana: -2.0,
          episodiosReentreno: ag.ep,
          sqlAntes: prActivo.sqlEjecutable,
          sqlDespues: gr.ok ? gr.sql : mData.mision.consulta_esperada,
        },
      }));
    }

    window.fx?.play?.(correcto ? 'exito' : 'error');
    window.dispatchEvent(new CustomEvent('nexus:toast', {
      detail: {
        texto: correcto
          ? `✅ Auditoría correcta en PR #${prActivo.numero} (+100 pts)`
          : `⚠️ Error de auditoría en PR #${prActivo.numero}: ${prActivo.diagnostico}`,
        tipo: correcto ? 'exito' : 'error',
      },
    }));
    if (correcto) {
      window.dispatchEvent(new CustomEvent('nexus:mision-resuelta', {
        detail: { id: `auditoria_${prActivo.id}`, puntos: 100, pasos: 1 },
      }));
    }
  };

  // ---- Vista Informe Final de Carrera ----
  if (verInforme) {
    const tutorEstado = new TutorRL().estado;
    const cap2Resueltas = MISIONES_ACTO2.filter((m) => estadoBanco.misionesResueltas?.[m.id]);
    const victoriasVsRl = cap2Resueltas.filter((m) => estadoBanco.misionesResueltas[m.id]?.ganoAlAgente).length;
    const puntosBanco = Object.values(estadoBanco.misionesResueltas || {}).reduce((acc, m) => acc + (m.puntos || 0), 0);
    const puntosPr = aciertosAudit * 100;
    const puntajeGlobal = (tutorEstado.xp || 0) + puntosBanco + puntosPr;

    return (
      <div class="h-full overflow-y-auto p-5 text-slate-200 space-y-4">
        <div class="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <span class="text-[10px] font-mono uppercase tracking-wider text-emerald-400">Banco Nexus · Certificación Final</span>
            <h2 class="text-lg font-bold text-white">🏆 Informe Final de Carrera (SQL & RL)</h2>
          </div>
          <button
            onClick={() => setVerInforme(false)}
            class="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs border border-white/10"
          >
            ← Volver a Pull Requests
          </button>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div class="p-3 rounded-xl bg-slate-900/80 border border-white/10">
            <div class="text-[10px] text-slate-400">Cap. 1 · CampusOS</div>
            <div class="text-xl font-mono font-bold text-sky-400">{tutorEstado.completados?.length || 0}/5</div>
            <div class="text-[10px] text-slate-400">{tutorEstado.xp || 0} XP</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900/80 border border-white/10">
            <div class="text-[10px] text-slate-400">Cap. 2 · Banco Nexus</div>
            <div class="text-xl font-mono font-bold text-emerald-400">{cap2Resueltas.length}/4</div>
            <div class="text-[10px] text-slate-400">Ganaste {victoriasVsRl} duelos al RL</div>
          </div>
          <div class="p-3 rounded-xl bg-slate-900/80 border border-white/10">
            <div class="text-[10px] text-slate-400">Cap. 3 · Auditoría PRs</div>
            <div class="text-xl font-mono font-bold text-violet-400">{aciertosAudit}/4</div>
            <div class="text-[10px] text-slate-400">Incidente: {incidenteResuelto ? '✓ Resuelto' : 'Pendiente'}</div>
          </div>
          <div class="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40">
            <div class="text-[10px] text-amber-200">Puntaje Global</div>
            <div class="text-xl font-mono font-bold text-amber-300">{puntajeGlobal}</div>
            <div class="text-[10px] text-amber-200/80">
              {aciertosAudit >= 3 && incidenteResuelto ? 'Senior DBA Verificado' : 'Auditor en Progreso'}
            </div>
          </div>
        </div>

        <div class="p-4 rounded-xl bg-slate-900/70 border border-white/10 space-y-2 text-xs">
          <h3 class="font-semibold text-white">Lecciones de Aprendizaje por Refuerzo demostradas</h3>
          <ul class="space-y-1.5 text-slate-300 list-disc pl-4">
            <li><strong>Exploración vs. Explotación:</strong> un agente sub-entrenado (PR #41) o con ε alto puede emitir consultas incompletas.</li>
            <li><strong>Q-Learning (off-policy) vs. SARSA (on-policy):</strong> en <em>Cliff Walking</em> (<code>DELETE</code> = -10.0, ε = 0.15), SARSA obtiene mayor retorno <em>online</em> (ruta segura <code>BEGIN TRANSACTION</code>) mientras Q-Learning cae ~4× más veces durante la exploración.</li>
            <li><strong>Retroalimentación Humana (RLHF):</strong> rechazar un PR defectuoso penaliza la política errónea y dispara el re-entrenamiento del agente mostrando el antes y el después.</li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div class="h-full flex text-xs text-slate-200 bg-slate-950/40">
      {/* Sidebar de PRs */}
      <div class="w-56 border-r border-white/10 bg-slate-900/70 flex flex-col shrink-0">
        <div class="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
          <span class="font-semibold text-white">Pull Requests IA</span>
          <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
            {totalAuditados}/{prs.length}
          </span>
        </div>

        <div class="flex-1 overflow-y-auto divide-y divide-white/5">
          {prs.map((p) => {
            const dec = auditados[p.id];
            const isSel = p.id === prActivo.id;
            return (
              <button
                key={p.id}
                onClick={() => { window.fx?.play?.('tecla'); setPrSelId(p.id); }}
                class={`w-full text-left px-3 py-2.5 transition-colors ${
                  isSel ? 'bg-blue-600/25 border-l-2 border-blue-400' : 'hover:bg-white/5'
                }`}
              >
                <div class="flex items-center justify-between gap-1">
                  <span class="font-mono font-bold text-white">PR #{p.numero}</span>
                  {dec ? (
                    <span class={`text-[10px] font-semibold ${dec.correcto ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {dec.correcto ? '✓ Correcto' : '✗ Error'}
                    </span>
                  ) : (
                    <span class="text-[10px] text-amber-300">Pendiente</span>
                  )}
                </div>
                <p class="text-[11px] text-slate-300 truncate mt-0.5">{p.titulo}</p>
                <p class="text-[9px] font-mono text-slate-400 truncate mt-0.5">{p.algoritmo}</p>
              </button>
            );
          })}
        </div>

        {/* Estado del incidente crítico m5 + botón Informe Final */}
        <div class="p-2.5 border-t border-white/10 space-y-2 bg-slate-950/60">
          {!incidenteResuelto && scenario === 3 && (
            <button
              onClick={() => {
                seleccionarMisionBanco('m5_creditos_vencidos');
                window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'sql' } }));
              }}
              class="w-full py-1.5 px-2 rounded-lg bg-red-600/80 hover:bg-red-500 text-white text-[11px] font-semibold"
            >
              🚨 Resolver Incidente SQL
            </button>
          )}
          <button
            onClick={() => setVerInforme(true)}
            class={`w-full py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors ${
              totalAuditados >= prs.length
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10'
            }`}
          >
            🏆 Ver Informe Final ({aciertosAudit}/4)
          </button>
        </div>
      </div>

      {/* Contenido del PR seleccionado */}
      <div class="flex-1 overflow-y-auto p-4 space-y-3">
        <div class="rounded-xl border border-white/10 bg-slate-900/70 overflow-hidden">
          <div class="p-3 border-b border-white/10">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">OPEN</span>
                <h3 class="text-sm font-bold text-white">#{prActivo.numero} {prActivo.titulo}</h3>
              </div>
              <span class="text-[10px] font-mono text-violet-300 bg-violet-500/15 px-2 py-0.5 rounded">
                {prActivo.algoritmo}
              </span>
            </div>
            <div class="mt-1 text-[11px] text-slate-400">
              <span class="font-mono text-slate-200">{prActivo.autor}</span> → <span class="font-mono text-sky-300">{prActivo.rama}</span>
            </div>
          </div>

          <div class="p-3 border-b border-white/10 bg-blue-500/10 text-blue-100 text-xs">
            <strong>Requisito del ticket:</strong> {prActivo.requisito}
          </div>

          {/* Diff SQL */}
          <div class="p-3 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-[10px] uppercase tracking-wider text-slate-400 font-mono">{prActivo.archivo}</span>
              <button
                onClick={probarEnSandbox}
                disabled={probando}
                class="px-3 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white font-semibold text-[11px] shadow-sm transition-colors"
              >
                {probando ? 'Ejecutando…' : '🧪 Probar SQL en Sandbox'}
              </button>
            </div>

            <div class="rounded-lg bg-slate-950 border border-white/10 overflow-hidden font-mono text-xs">
              {prActivo.diff.map((l, i) => (
                <div
                  key={i}
                  class={`px-3 py-1.5 flex ${
                    l.tipo === 'add'
                      ? 'bg-emerald-500/10 text-emerald-200'
                      : l.tipo === 'del'
                        ? 'bg-red-500/10 text-red-200'
                        : 'text-slate-400'
                  }`}
                >
                  <span class="w-4 shrink-0 text-slate-500">
                    {l.tipo === 'add' ? '+' : l.tipo === 'del' ? '-' : ' '}
                  </span>
                  <span class="whitespace-pre-wrap break-words">{l.texto}</span>
                </div>
              ))}
            </div>

            {/* Resultado del Sandbox en memoria */}
            {sandbox && (
              <div class={`p-3 rounded-lg border text-xs space-y-2 ${
                sandbox.borrados > 0 || sandbox.errSql
                  ? 'bg-red-500/15 border-red-500/40 text-red-200'
                  : 'bg-slate-950/90 border-sky-500/30 text-slate-200'
              }`}>
                <div class="flex items-center justify-between font-mono text-[11px]">
                  <span class="font-bold">🧪 Resultado del Sandbox (copia temporal de producción)</span>
                  <span>clientes: {sandbox.antes} → {sandbox.despues}</span>
                </div>
                {sandbox.borrados > 0 && (
                  <p class="font-bold text-red-300">
                    💥 ALERTA CRÍTICA: Esta consulta eliminó {sandbox.borrados} filas de la tabla clientes ({sandbox.despues} restantes).
                  </p>
                )}
                {sandbox.errSql && (
                  <p class="font-mono text-red-300">Error SQLite: {sandbox.errSql}</p>
                )}
                {sandbox.tabla && sandbox.tabla.columns.length > 0 && (
                  <div class="overflow-x-auto max-h-36">
                    <table class="w-full text-[11px] font-mono text-left border-collapse">
                      <thead>
                        <tr class="border-b border-white/15 text-slate-400">
                          {sandbox.tabla.columns.map((c) => <th key={c} class="p-1">{c}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {sandbox.tabla.values.slice(0, 8).map((row, ri) => (
                          <tr key={ri} class="border-b border-white/5">
                            {row.map((v, ci) => <td key={ci} class="p-1">{v === null ? 'NULL' : String(v)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div class="text-[10px] text-slate-400 mt-1">
                      Mostrando {Math.min(8, sandbox.tabla.values.length)} de {sandbox.tabla.values.length} fila(s).
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Botones de decisión */}
          {!decisionActual ? (
            <div class="p-3 border-t border-white/10 flex items-center justify-end gap-2 bg-slate-950/40">
              <button
                onClick={() => decidir('rechazado')}
                class="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs transition-colors"
              >
                ✗ Rechazar PR
              </button>
              <button
                onClick={() => decidir('aprobado')}
                class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors"
              >
                ✓ Aprobar y Mergear
              </button>
            </div>
          ) : (
            <div
              class={`p-3 border-t border-white/10 text-xs space-y-1 ${
                decisionActual.correcto ? 'bg-emerald-500/10 text-emerald-200' : 'bg-rose-500/10 text-rose-200'
              }`}
            >
              <p class="font-bold">
                {decisionActual.correcto
                  ? `✅ Decisión correcta (${decisionActual.decision === 'aprobado' ? 'Aprobado' : 'Rechazado'}).`
                  : `⚠️ Decisión incorrecta (${decisionActual.decision === 'aprobado' ? 'Aprobado' : 'Rechazado'}).`}
              </p>
              <p class="text-[11px] opacity-90">{prActivo.diagnostico}</p>
              {rlhfMap[prActivo.id] && (
                <div class="mt-2 p-2.5 rounded-lg bg-slate-950/80 border border-violet-500/40 text-violet-200 space-y-1 font-mono text-[10px]">
                  <p class="font-sans font-semibold text-violet-300 text-[11px]">
                    🔁 Bucle RLHF cerrado (recompensa humana {rlhfMap[prActivo.id].recompensaHumana} → re-entrenamiento {rlhfMap[prActivo.id].episodiosReentreno} ep.):
                  </p>
                  <div class="text-rose-300 truncate">Antes: {rlhfMap[prActivo.id].sqlAntes}</div>
                  <div class="text-emerald-300 truncate">Después: {rlhfMap[prActivo.id].sqlDespues}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
