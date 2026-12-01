import { useState, useEffect, useMemo } from 'preact/hooks';
import { STORY, getActo, getActoActual } from '../story';
import nivel1 from '../../../../content/nivel1.json';

/* ---------------------------------------------------------------------- */
/* Notas para Acto 2 / 3 (dark)                                           */
/* ---------------------------------------------------------------------- */
const NOTAS_POR_ACTO = {
  1: {
    titulo: 'Apuntes · Curso de SQL',
    items: [
      { t: 'SELECT', d: 'Elige columnas. Puedes usar funciones de agregación (COUNT, SUM, AVG).' },
      { t: 'WHERE', d: 'Filtra filas ANTES de agrupar. Se combina con AND / OR.' },
      { t: 'ORDER BY', d: 'Ordena el resultado. ASC por defecto, DESC para invertir.' },
      { t: 'LIMIT', d: 'Trae solo las primeras N filas (útil para "top N").' },
      { t: 'JOIN', d: 'Combina dos tablas por una clave (cliente.sucursal_id = sucursal.id).' },
    ],
    tips: [
      'Orden lógico: SELECT → FROM → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT.',
      'Pon ; al final para ejecutar la consulta.',
    ],
  },
  2: {
    titulo: 'Reglas del pasante',
    items: [
      { t: '1. Nunca DELETE sin WHERE', d: 'Podrías borrar toda la tabla. Revisa el WHERE antes de ejecutar.' },
      { t: '2. Datos sucios', d: 'Los campos pueden ser NULL o duplicados. Prueba con IS NULL.' },
      { t: '3. JOIN con ciudad', d: 'Para filtrar por ciudad de una sucursal debes hacer JOIN con `sucursales`.' },
      { t: '4. SLA', d: 'Las misiones tienen límite de tiempo. Prioriza lo urgente del correo.' },
      { t: '5. Respalda', d: 'Antes de tocar producción, verifica permisos y respaldos.' },
    ],
    tips: [
      'Usa LIMIT para "ver antes de ejecutar".',
      'Abre el esquema desde el menú para revisar columnas.',
    ],
  },
  3: {
    titulo: 'Guardia nocturna · Checklist',
    items: [
      { t: '[ ] Monitorear latencia', d: 'Consulta las vistas del panel RL / Auditoría.' },
      { t: '[ ] Revisar PRs pendientes', d: 'Abre GitHub y audita el PR #42 (¿tiene WHERE?).' },
      { t: '[ ] Snapshot de BD', d: 'Verifica el último respaldo (pg_dump) del turno.' },
      { t: '[ ] Cerrar incidentes', d: 'Marca como resueltos los tickets del correo y chat.' },
      { t: '[ ] Bitácora', d: 'Anota en #incidentes cualquier bloqueo o query lenta.' },
    ],
    tips: [
      'Un DELETE/UPDATE sin WHERE es un incidente crítico.',
      'Confirma con SRE antes de aprobar migraciones peligrosas.',
    ],
  },
};

/* ══════════════════════════════════════════════════════════════════════ */
/* Sub-componentes LIGHT (Finder-style, estilo imagen de referencia)     */
/* ══════════════════════════════════════════════════════════════════════ */

// Mini tabla entrada → salida (light, blanco suave)
function MiniTablaLight({ label, data, tono = 'slate' }) {
  if (!data || !Array.isArray(data.columnas) || !Array.isArray(data.filas)) return null;
  const tema =
    tono === 'blue'
      ? { bg: 'bg-[#eaf3ff]/80 border-[#cfe1ff]', head: 'bg-[#dbeaff] text-[#0a62e0]', text: 'text-neutral-800' }
      : tono === 'green'
      ? { bg: 'bg-[#e9f8ef]/80 border-[#c9ebd6]', head: 'bg-[#d6f2e1] text-[#167a3a]', text: 'text-neutral-800' }
      : { bg: 'bg-white/80 border-black/10', head: 'bg-neutral-100 text-neutral-600', text: 'text-neutral-800' };

  return (
    <div class={`rounded-xl border ${tema.bg} overflow-hidden shadow-sm`}>
      <div class={`px-3 py-1.5 text-[9.5px] uppercase tracking-wider font-semibold ${tema.head}`}>
        {label}
      </div>
      <div class="overflow-x-auto light-scroll">
        <table class="w-full text-[11px] font-mono">
          <thead>
            <tr class="border-b border-black/[0.06]">
              {data.columnas.map((c, i) => (
                <th key={i} class="px-3 py-1 text-left text-neutral-500 font-medium whitespace-nowrap">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.filas.map((fila, ri) => (
              <tr key={ri} class="border-b border-black/[0.04] last:border-b-0">
                {fila.map((v, ci) => (
                  <td key={ci} class={`px-3 py-1 whitespace-nowrap ${tema.text}`}>{String(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Tabla de patrones LIKE (light)
function TablaPatronesLight({ items }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  return (
    <div class="rounded-xl border border-black/10 bg-white/80 overflow-hidden shadow-sm">
      <div class="px-3 py-1.5 text-[9.5px] uppercase tracking-wider font-semibold bg-neutral-100 text-neutral-600">
        Patrones LIKE
      </div>
      <div class="overflow-x-auto light-scroll">
        <table class="w-full text-[11px] font-mono">
          <thead>
            <tr class="border-b border-black/[0.06]">
              <th class="px-3 py-1 text-left text-neutral-500 font-medium">Patrón</th>
              <th class="px-3 py-1 text-left text-neutral-500 font-medium">Significado</th>
              <th class="px-3 py-1 text-left text-neutral-500 font-medium">Ejemplo</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} class="border-b border-black/[0.04] last:border-b-0">
                <td class="px-3 py-1 text-[#0a62e0] font-semibold whitespace-nowrap">{it.patron}</td>
                <td class="px-3 py-1 text-neutral-800">{it.significado}</td>
                <td class="px-3 py-1 text-neutral-500 whitespace-nowrap">{it.ejemplo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Panel editorial de una ficha (light)
function FichaViewLight({ ficha, idx, total, onPrev, onNext }) {
  const [copiado, setCopiado] = useState(false);

  const copiarSql = async () => {
    if (!ficha?.ejemplo) return;
    try { await navigator.clipboard.writeText(ficha.ejemplo); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = ficha.ejemplo;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* noop */ }
      document.body.removeChild(ta);
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 1800);
  };

  return (
    <article class="flex-1 overflow-y-auto light-scroll bg-white/55">
      <div class="max-w-3xl mx-auto px-7 py-6 space-y-5">
        {ficha.nota_clave && (
          <div class="p-3 rounded-xl bg-[#fff4d8] border border-[#f4d898] font-mono text-[11.5px] text-[#7a4a00] leading-snug shadow-sm">
            📌 {ficha.nota_clave}
          </div>
        )}

        <header>
          <h1 class="text-2xl font-bold tracking-tight text-neutral-900 leading-tight">{ficha.titulo}</h1>
          <p class="text-[12px] text-neutral-500 mt-1">
            Ficha {idx + 1} de {total} · Material de estudio
          </p>
        </header>

        <p class="text-[14px] text-neutral-800 leading-relaxed">{ficha.resumen}</p>

        {Array.isArray(ficha.puntos) && ficha.puntos.length > 0 && (
          <section>
            <h3 class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">Puntos clave</h3>
            <ul class="space-y-1.5">
              {ficha.puntos.map((p, i) => (
                <li key={i} class="flex gap-2 text-[13px] text-neutral-800 leading-snug">
                  <span class="text-[#0a62e0] shrink-0 pt-0.5">•</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Bloque de código oscuro contrastante (referencia) */}
        {ficha.ejemplo && (
          <section>
            <h3 class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">Ejemplo SQL</h3>
            <div class="relative rounded-xl bg-[#1e1e22] overflow-hidden shadow-[0_8px_22px_rgba(0,0,0,0.18)] border border-black/40">
              <pre class="p-4 pr-32 text-emerald-300 font-mono text-[12.5px] leading-relaxed overflow-x-auto whitespace-pre-wrap break-words light-scroll">
{ficha.ejemplo}
              </pre>
              <button
                onClick={copiarSql}
                class={`absolute top-2.5 right-2.5 px-2.5 py-1 rounded-md text-[10.5px] font-medium transition-colors border ${
                  copiado
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/20 text-white/90'
                }`}
                title="Copiar SQL al portapapeles"
              >
                {copiado ? '✓ Copiado' : '📋 Copiar SQL'}
              </button>
            </div>
          </section>
        )}

        {/* Mini tabla entrada → salida */}
        {ficha.tabla_ejemplo && (
          <section>
            <h3 class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">
              {ficha.tabla_ejemplo.titulo || 'Mini tabla de ejemplo'}
            </h3>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <MiniTablaLight
                label={ficha.tabla_ejemplo.label_entrada || 'Entrada'}
                data={ficha.tabla_ejemplo.entrada}
                tono="slate"
              />
              <MiniTablaLight
                label={ficha.tabla_ejemplo.label_salida || 'Salida'}
                data={ficha.tabla_ejemplo.salida}
                tono="blue"
              />
            </div>
          </section>
        )}

        {/* Tabla de patrones LIKE */}
        {Array.isArray(ficha.tabla_patrones) && ficha.tabla_patrones.length > 0 && (
          <section>
            <h3 class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">Patrones de LIKE</h3>
            <TablaPatronesLight items={ficha.tabla_patrones} />
          </section>
        )}

        {/* Error común vs. correcto */}
        {ficha.error_comun && (
          <section>
            <h3 class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-2">
              Error común vs. forma correcta
            </h3>
            <div class="rounded-xl border border-black/10 overflow-hidden bg-white/70 shadow-sm">
              <div class="grid grid-cols-1 md:grid-cols-2">
                <div class="p-3 bg-[#fdeeee] border-b md:border-b-0 md:border-r border-black/[0.06]">
                  <div class="flex items-center gap-1.5 mb-1">
                    <span class="w-1.5 h-1.5 rounded-full bg-[#e0405b]" />
                    <p class="text-[10px] font-semibold text-[#a01e33] uppercase tracking-wider">Mal</p>
                  </div>
                  <code class="text-[12px] font-mono text-[#8a1626] break-words block leading-relaxed">
                    {ficha.error_comun.mal}
                  </code>
                </div>
                <div class="p-3 bg-[#e9f8ef]">
                  <div class="flex items-center gap-1.5 mb-1">
                    <span class="w-1.5 h-1.5 rounded-full bg-[#167a3a]" />
                    <p class="text-[10px] font-semibold text-[#167a3a] uppercase tracking-wider">Bien</p>
                  </div>
                  <code class="text-[12px] font-mono text-[#0f5c2c] break-words block leading-relaxed">
                    {ficha.error_comun.bien}
                  </code>
                </div>
              </div>
              {ficha.error_comun.explicacion && (
                <div class="px-3 py-2 bg-neutral-50 text-[11.5px] text-neutral-700 border-t border-black/[0.06] leading-snug">
                  💡 {ficha.error_comun.explicacion}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Regla */}
        {ficha.regla && (
          <div class="p-3.5 rounded-xl bg-[#eaf3ff] border border-[#cfe1ff] shadow-sm">
            <p class="text-[12.5px] text-neutral-800 leading-snug">
              <strong class="text-[#0a62e0]">Regla para recordar:</strong> {ficha.regla}
            </p>
          </div>
        )}

        {/* Navegación + breadcrumb */}
        <div class="flex items-center justify-between pt-4 border-t border-black/[0.08]">
          <button
            onClick={onPrev}
            disabled={idx === 0}
            class="px-3 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-[11.5px] text-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            ← Anterior
          </button>
          <span class="text-[10.5px] text-neutral-500 font-mono">{idx + 1} / {total}</span>
          <button
            onClick={onNext}
            disabled={idx === total - 1}
            class="px-3 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-[11.5px] text-neutral-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Siguiente →
          </button>
        </div>

        {/* Breadcrumb discreto abajo a la derecha */}
        <div class="flex justify-end pt-1">
          <p class="text-[10.5px] text-neutral-400 font-mono">
            CampusOS <span class="mx-1 opacity-50">›</span> Apuntes <span class="mx-1 opacity-50">›</span> Ficha {idx + 1}
          </p>
        </div>
      </div>
    </article>
  );
}

// Finder-style para Nivel 1
function ApuntesNivel1() {
  const fichas = useMemo(() => nivel1.apuntes || [], []);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [busqueda, setBusqueda] = useState('');

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return fichas.map((f, i) => ({ f, i }));
    return fichas
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => {
        const texto = [f.titulo || '', f.resumen || '', ...(Array.isArray(f.puntos) ? f.puntos : [])]
          .join(' ').toLowerCase();
        return texto.includes(q);
      });
  }, [fichas, busqueda]);

  const ficha = fichas[selectedIdx] || fichas[0];

  return (
    <div class="flex h-full text-neutral-900 text-sm">
      {/* Sidebar translúcida */}
      <aside class="w-60 shrink-0 bg-black/[0.04] border-r border-black/[0.06] flex flex-col min-h-0">
        <div class="px-3 pt-3.5 pb-2 border-b border-black/[0.06]">
          <div class="flex items-center justify-between mb-2.5">
            <h2 class="text-[13px] font-semibold text-neutral-900 flex items-center gap-1.5">
              <span aria-hidden="true">📒</span> Apuntes de clase
            </h2>
            <span class="text-[10px] text-neutral-500">{fichas.length} fichas</span>
          </div>
          <div class="relative">
            <span class="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400 text-[11px] pointer-events-none">🔍</span>
            <input
              value={busqueda}
              onInput={(e) => setBusqueda(e.currentTarget.value)}
              placeholder="Buscar en apuntes"
              class="w-full pl-7 pr-2.5 py-1.5 rounded-md bg-white/70 border border-black/10 text-[11.5px] text-neutral-800 placeholder-neutral-400 focus:outline-none focus:border-[#0a62e0]/60 focus:bg-white transition-colors"
            />
          </div>
        </div>

        <ul class="flex-1 overflow-y-auto py-1 min-h-0 light-scroll">
          {filtradas.length === 0 && (
            <li class="px-3 py-2 text-[11px] text-neutral-500">Sin resultados</li>
          )}
          {filtradas.map(({ f, i }) => {
            const isActive = i === selectedIdx;
            const tituloCorto = (f.titulo || '').replace(/^Ficha \d+ — /, '');
            return (
              <li key={f.id || i}>
                <button
                  onClick={() => setSelectedIdx(i)}
                  class={`w-full text-left px-3 py-2 border-l-[3px] transition-colors ${
                    isActive
                      ? 'bg-black/[0.08] border-[#0a62e0]'
                      : 'border-transparent hover:bg-black/[0.04]'
                  }`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <p class={`text-[11.5px] leading-tight ${isActive ? 'font-semibold text-neutral-900' : 'text-neutral-800'}`}>
                      {tituloCorto}
                    </p>
                    {f.nota_clave && (
                      <span class="text-[9px] text-[#c68a00] shrink-0" title="Contiene la clave">🔑</span>
                    )}
                  </div>
                  <p class="text-[10px] text-neutral-500 line-clamp-2 mt-0.5 leading-tight">{f.resumen}</p>
                </button>
              </li>
            );
          })}
        </ul>

        <div class="px-3 py-2.5 border-t border-black/[0.06]">
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'academy' } }))}
            class="w-full px-2.5 py-1.5 rounded-md bg-[#0a84ff] hover:bg-[#0a7ce0] text-white text-[11.5px] font-medium transition-colors shadow-sm"
          >
            Volver a practicar →
          </button>
        </div>
      </aside>

      {/* Lectura editorial */}
      {ficha ? (
        <FichaViewLight
          ficha={ficha}
          idx={selectedIdx}
          total={fichas.length}
          onPrev={() => setSelectedIdx((i) => Math.max(0, i - 1))}
          onNext={() => setSelectedIdx((i) => Math.min(fichas.length - 1, i + 1))}
        />
      ) : (
        <div class="flex-1 flex items-center justify-center text-neutral-500 text-sm">
          No hay apuntes disponibles.
        </div>
      )}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════ */
/* Componente principal                                                   */
/* ══════════════════════════════════════════════════════════════════════ */
export default function NotesApp({ scenario = 1 }) {
  const [acto, setActo] = useState(getActoActual());

  useEffect(() => {
    const onActo = (e) => setActo(e.detail.numero);
    window.addEventListener('nexus:acto-cambio', onActo);
    return () => window.removeEventListener('nexus:acto-cambio', onActo);
  }, []);

  // Nivel 1 → Finder-style (Frosted Light Glass)
  if (scenario === 1) return <ApuntesNivel1 />;

  // Actos 2 / 3 → dark, sin cambios
  const notas = NOTAS_POR_ACTO[acto] || NOTAS_POR_ACTO[2];
  const esquema = STORY.esquema;

  return (
    <div class="h-full flex">
      <div class="w-56 bg-slate-950/50 border-r border-white/10 p-3 overflow-y-auto shrink-0">
        <div class="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Esquema SQL</div>
        <div class="space-y-2">
          {esquema.tablas.map((t) => (
            <div key={t.nombre} class="rounded-md bg-slate-900/60 border border-white/5 p-2">
              <div class="font-mono text-xs text-emerald-300">{t.nombre}</div>
              <ul class="mt-1 space-y-0.5">
                {t.columnas.map((c, i) => (
                  <li key={i} class="text-[10px] text-slate-400 font-mono break-words">{c}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div class="flex-1 p-4 overflow-y-auto min-w-0">
        <h3 class="text-sm font-semibold text-white mb-1">{notas.titulo}</h3>
        <p class="text-[11px] text-slate-500 mb-3">Acto {acto} · {getActo(acto).nombre}</p>
        <div class="space-y-2">
          {notas.items.map((it, i) => (
            <div key={i} class="rounded-md bg-slate-900/60 border border-white/5 p-2.5">
              <div class="text-xs font-mono text-amber-300">{it.t}</div>
              <div class="text-xs text-slate-300 mt-1 leading-snug">{it.d}</div>
            </div>
          ))}
        </div>
        {notas.tips?.length > 0 && (
          <div class="mt-4 p-3 rounded-md bg-blue-500/10 border border-blue-500/20">
            <div class="text-[10px] uppercase tracking-wider text-blue-300 font-semibold mb-1">Tips</div>
            <ul class="space-y-1">
              {notas.tips.map((tip, i) => (
                <li key={i} className="text-xs text-blue-200/80">• {tip}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}