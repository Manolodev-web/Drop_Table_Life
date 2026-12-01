import { useState, useEffect, useRef } from 'preact/hooks';
import { reproducirAudioExplicacion, detenerVoz } from '../../tutor/vozFemenina.js';

const MUESTRA = [
  { id: 1, nombre: 'Mateo', carrera: 'Sistemas', edad: 20 },
  { id: 2, nombre: 'María', carrera: 'Sistemas', edad: 22 },
  { id: 3, nombre: 'Marco', carrera: 'Industrial', edad: 19 },
  { id: 4, nombre: 'Ana', carrera: 'Civil', edad: 24 },
  { id: 5, nombre: 'Lucía', carrera: 'Sistemas', edad: 25 },
];

const EXPLICACIONES = {
  select: {
    titulo: 'Cómo funciona SELECT y FROM',
    pasos: [
      {
        sql: 'FROM estudiantes',
        texto: 'Paso 1: FROM le dice a SQL de qué tabla vamos a sacar los datos. Aquí abrimos la tabla estudiantes con sus 5 filas.',
        cols: ['id', 'nombre', 'carrera', 'edad'],
        filtro: () => true,
      },
      {
        sql: 'SELECT nombre, carrera FROM estudiantes;',
        texto: 'Paso 2: SELECT elige únicamente las columnas que pediste (nombre y carrera) y oculta las demás.',
        cols: ['nombre', 'carrera'],
        filtro: () => true,
      },
      {
        sql: 'SELECT * FROM estudiantes;',
        texto: 'Paso 3: Si usas el asterisco (*), SQL devuelve todas las columnas disponibles de la tabla.',
        cols: ['id', 'nombre', 'carrera', 'edad'],
        filtro: () => true,
      },
    ],
  },
  where: {
    titulo: 'Cómo funciona WHERE y AND / OR',
    pasos: [
      {
        sql: 'SELECT nombre, carrera, edad FROM estudiantes',
        texto: 'Paso 1: Empezamos con las 5 filas de la tabla estudiantes antes de aplicar cualquier filtro.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: () => true,
      },
      {
        sql: "WHERE carrera = 'Sistemas'",
        texto: 'Paso 2: WHERE evalúa fila por fila. Solo las filas donde carrera es Sistemas permanecen activas; las demás se descartan.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) => r.carrera === 'Sistemas',
      },
      {
        sql: "WHERE carrera = 'Sistemas' AND edad > 20",
        texto: 'Paso 3: Con AND deben cumplirse ambas condiciones al mismo tiempo. Mateo (20 años) queda fuera y solo pasan María y Lucía.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) => r.carrera === 'Sistemas' && r.edad > 20,
      },
    ],
  },
  like: {
    titulo: 'Cómo funcionan BETWEEN, LIKE e IN',
    pasos: [
      {
        sql: "WHERE carrera IN ('Sistemas', 'Industrial')",
        texto: 'Paso 1: IN comprueba si el valor está dentro de una lista. Así excluimos Civil sin escribir varios OR.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) => r.carrera === 'Sistemas' || r.carrera === 'Industrial',
      },
      {
        sql: 'AND edad BETWEEN 18 AND 22',
        texto: 'Paso 2: BETWEEN filtra un rango numérico incluyendo ambos extremos (18 y 22). Lucía (25) se descarta.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) => (r.carrera === 'Sistemas' || r.carrera === 'Industrial') && r.edad >= 18 && r.edad <= 22,
      },
      {
        sql: "AND nombre LIKE 'M%'",
        texto: 'Paso 3: LIKE busca patrones de texto. El símbolo porcentaje (%) significa cualquier texto después de la letra M.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) =>
          (r.carrera === 'Sistemas' || r.carrera === 'Industrial') &&
          r.edad >= 18 &&
          r.edad <= 22 &&
          r.nombre.startsWith('M'),
      },
    ],
  },
  order_by: {
    titulo: 'Cómo funcionan ORDER BY y DISTINCT',
    pasos: [
      {
        sql: 'SELECT carrera FROM estudiantes',
        texto: 'Paso 1: Sin DISTINCT, la columna carrera aparece repetida por cada estudiante (Sistemas sale 3 veces).',
        cols: ['carrera'],
        filtro: () => true,
      },
      {
        sql: 'SELECT DISTINCT carrera FROM estudiantes',
        texto: 'Paso 2: DISTINCT agrupa y elimina los valores duplicados, dejando solo una fila por cada carrera única.',
        cols: ['carrera'],
        filtro: () => true,
        distinct: 'carrera',
      },
      {
        sql: 'SELECT DISTINCT carrera FROM estudiantes ORDER BY carrera ASC;',
        texto: 'Paso 3: ORDER BY ASC ordena el resultado final alfabéticamente (de la A a la Z). Con DESC sería al revés.',
        cols: ['carrera'],
        filtro: () => true,
        distinct: 'carrera',
        ordenar: (a, b) => a.carrera.localeCompare(b.carrera),
      },
    ],
  },
  distinct: {
    titulo: 'Cómo se combinan todas las cláusulas (El Parcial)',
    pasos: [
      {
        sql: 'FROM estudiantes',
        texto: 'Paso 1: SQL siempre parte leyendo las filas de la tabla indicada en FROM.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: () => true,
      },
      {
        sql: "WHERE carrera IN ('Sistemas','Industrial') AND edad BETWEEN 18 AND 25 AND nombre LIKE 'M%'",
        texto: 'Paso 2: Luego WHERE aplica todos los filtros combinados con AND, reduciendo la tabla a los registros que cumplen todo.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) =>
          (r.carrera === 'Sistemas' || r.carrera === 'Industrial') &&
          r.edad >= 18 &&
          r.edad <= 25 &&
          r.nombre.startsWith('M'),
      },
      {
        sql: 'SELECT DISTINCT nombre, carrera, edad ... ORDER BY edad DESC;',
        texto: 'Paso 3: Finalmente SELECT DISTINCT quita duplicados y ORDER BY edad DESC ordena del mayor al menor.',
        cols: ['nombre', 'carrera', 'edad'],
        filtro: (r) =>
          (r.carrera === 'Sistemas' || r.carrera === 'Industrial') &&
          r.edad >= 18 &&
          r.edad <= 25 &&
          r.nombre.startsWith('M'),
        ordenar: (a, b) => b.edad - a.edad,
      },
    ],
  },
};

export default function SqlExplainerModal({ tag = 'select', onClose }) {
  const exp = EXPLICACIONES[tag] || EXPLICACIONES.select;
  const [pasoIdx, setPasoIdx] = useState(0);
  const [vozActiva, setVozActiva] = useState(true);
  const [hablando, setHablando] = useState(false);
  const mountedRef = useRef(true);

  const paso = exp.pasos[pasoIdx] || exp.pasos[0];

  // Avisa al juego que el modal está abierto (para pausar futuros rivales RL)
  useEffect(() => {
    mountedRef.current = true;
    window.dispatchEvent(new CustomEvent('nexus:explainer-toggle', { detail: { open: true } }));
    return () => {
      mountedRef.current = false;
      window.speechSynthesis?.cancel?.();
      window.dispatchEvent(new CustomEvent('nexus:explainer-toggle', { detail: { open: false } }));
    };
  }, []);

  const hablar = () => {
    if (!vozActiva) return;
    reproducirAudioExplicacion(tag, {
      onStart: () => { if (mountedRef.current) setHablando(true); },
      onEnd: () => { if (mountedRef.current) setHablando(false); },
    });
  };

  useEffect(() => {
    if (vozActiva) hablar();
    else detenerVoz();
    return () => detenerVoz();
  }, [tag, vozActiva]);

  // Calcular filas visuales
  let filas = MUESTRA.map((r) => ({ ...r, pasa: paso.filtro(r) }));
  if (paso.distinct) {
    const vistos = new Set();
    filas = filas.map((r) => {
      const k = r[paso.distinct];
      if (!r.pasa || vistos.has(k)) return { ...r, pasa: false };
      vistos.add(k);
      return r;
    });
  }
  if (paso.ordenar) {
    const ok = filas.filter((r) => r.pasa).sort(paso.ordenar);
    const no = filas.filter((r) => !r.pasa);
    filas = [...ok, ...no];
  }

  return (
    <div class="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div class="w-full max-w-xl rounded-2xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden text-slate-200 window-enter">
        {/* Cabecera */}
        <div class="px-4 py-3 bg-slate-950/80 border-b border-white/10 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <span class={`w-2.5 h-2.5 rounded-full ${hablando ? 'bg-emerald-400 animate-pulse' : 'bg-blue-400'}`} />
            <h3 class="text-sm font-semibold text-white">🎬 {exp.titulo}</h3>
          </div>
          <div class="flex items-center gap-2">
            <button
              onClick={() => {
                if (vozActiva) window.speechSynthesis?.cancel?.();
                setVozActiva((v) => !v);
              }}
              class={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                vozActiva
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-slate-800 border-white/10 text-slate-400'
              }`}
            >
              {vozActiva ? '🔊 Voz ON' : '🔇 Voz OFF'}
            </button>
            <button
              onClick={() => {
                window.speechSynthesis?.cancel?.();
                onClose();
              }}
              class="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs text-white"
            >
              Cerrar
            </button>
          </div>
        </div>

        {/* Cuerpo animado */}
        <div class="p-4 space-y-3">
          <div class="p-2.5 rounded-lg bg-black/60 border border-blue-400/30 font-mono text-xs text-emerald-300">
            {paso.sql}
          </div>

          <div class="p-3 rounded-lg bg-blue-950/40 border border-blue-400/20 text-xs text-blue-100 leading-relaxed flex items-start gap-2.5">
            <span class="text-base shrink-0">🤖</span>
            <p>{paso.texto}</p>
          </div>

          {/* Tabla visual animada */}
          <div class="rounded-lg border border-white/10 overflow-hidden bg-slate-950/60">
            <table class="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr class="border-b border-white/10 text-slate-400 bg-slate-900/80">
                  {paso.cols.map((c) => (
                    <th key={c} class="px-3 py-2 text-blue-300">{c}</th>
                  ))}
                  <th class="px-3 py-2 text-right">Estado</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((r) => (
                  <tr
                    key={r.id}
                    class={`border-b border-white/5 transition-all duration-500 ${
                      r.pasa
                        ? 'bg-emerald-500/10 text-slate-100'
                        : 'opacity-25 line-through text-slate-500'
                    }`}
                  >
                    {paso.cols.map((c) => (
                      <td key={c} class="px-3 py-1.5">{String(r[c])}</td>
                    ))}
                    <td class="px-3 py-1.5 text-right text-[10px]">
                      {r.pasa ? <span class="text-emerald-400">✓ Pasa</span> : <span class="text-slate-500">Descartada</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Controles de paso */}
        <div class="px-4 py-3 bg-slate-950/60 border-t border-white/10 flex items-center justify-between">
          <button
            onClick={() => setPasoIdx((i) => Math.max(0, i - 1))}
            disabled={pasoIdx === 0}
            class="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs"
          >
            ◀ Anterior
          </button>
          <span class="text-xs font-mono text-slate-400">
            Paso {pasoIdx + 1} / {exp.pasos.length}
          </span>
          {pasoIdx < exp.pasos.length - 1 ? (
            <button
              onClick={() => setPasoIdx((i) => i + 1)}
              class="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
            >
              Siguiente ▶
            </button>
          ) : (
            <button
              onClick={() => {
                window.speechSynthesis?.cancel?.();
                onClose();
              }}
              class="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
            >
              ¡Entendido, a practicar!
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
