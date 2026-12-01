import { useState, useEffect, useRef, useMemo, useCallback } from 'preact/hooks';
import initSqlJs from 'sql.js';
import nivel1 from '../../../../content/nivel1.json';
import nivel1Variantes from '../../../../content/nivel1_variantes.json';
import { TutorRL, validarConsulta } from '../../tutor/tutorRL.js';
import { icpcEngine } from '../../tutor/icpcRlEngine.js';
import SqlExplainerModal from './SqlExplainerModal.jsx';
import TutorDuolingo from './TutorDuolingo.jsx';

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
    const errores = [];
    for (const url of candidatos) {
      try {
        const res = await fetch(url);
        if (!res.ok) { errores.push(`${url} (HTTP ${res.status})`); continue; }
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (bytes.length >= 4 && bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
          wasmBinary = buf; break;
        }
        errores.push(`${url} (respuesta no WASM)`);
      } catch (e) { errores.push(`${url} (${e.message})`); }
    }
    if (wasmBinary) return await initFn({ wasmBinary });
    try { return await initFn({ locateFile: (f) => `${base}${f}` }); }
    catch (e) {
      throw new Error(`No se pudo cargar sql-wasm.wasm (${errores.join(', ') || e.message}). Verifica que exista en web/public/sql-wasm.wasm.`);
    }
  })().catch((err) => { sqlJsPromise = null; throw err; });
  return sqlJsPromise;
}

const PARCIAL_SEGUNDOS = 300;
const CHAT_EXTRAS_KEY = 'campusos_chat_extras_v1';
const MAX_XP_PARCIAL = 820;
const XP_BONUS_RACHA = 15;

const REACCIONES_BLOQUE = {
  1: { de: 'Diego', texto: '¡Buena! Ya dominaste el SELECT. ¿Me pasas un tip para la siguiente? 😅' },
  2: { de: 'Docente — Aula virtual', texto: 'Correcto. Filtrar con WHERE evita traer filas innecesarias de la tabla.' },
  3: { de: 'Diego', texto: '¡Ese combo de BETWEEN, LIKE e IN estuvo brutal! Ya casi llegamos al parcial 🔥' },
  4: { de: 'Docente — Aula virtual', texto: 'Excelente uso de DISTINCT y ORDER BY. Estás listo para el reto del parcial.' },
  5: { de: 'Diego', texto: '¡Sobreviviste al parcial! Revisa el chat y el correo de Banco Nexus 🎓' },
};

const FRASES_EXITO = [
  '¡Brutal!',
  '¡Así se piensa en SQL!',
  '¡Impecable!',
  '¡Eso es!',
  '¡Perfecto!',
  '¡Vas muy bien!',
  '¡Sin pestañear!',
  '¡Dominando la consulta!',
];

function fraseExito(racha) {
  if (racha >= 3) return `¡Imparable! 🔥 x${racha}`;
  if (racha >= 2) return `¡En racha! 🔥 x${racha}`;
  return FRASES_EXITO[Math.floor(Math.random() * FRASES_EXITO.length)];
}

function formatTiempoMMSS(segundos) {
  const s = Math.max(0, Math.floor(segundos));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function generarChipsSql(bloque, bdActual) {
  if (!bloque || (bloque.numero !== 1 && bloque.numero !== 2)) return [];
  const esperada = bloque.consulta_esperada || '';
  const tokensEsperados = esperada.match(/'[^']*'|>=|<=|!=|<>|[=><,;*]|\b[a-zA-Z_][a-zA-Z0-9_]*\b|\b\d+(?:\.\d+)?\b/g) || [];
  const tablas = bdActual?.esquema_er?.tablas || [];
  const fromMatch = esperada.match(/\bFROM\s+([a-zA-Z_][a-zA-Z0-9_]*)/i);
  const tablaObjetivo = fromMatch ? tablas.find((t) => t.nombre.toLowerCase() === fromMatch[1].toLowerCase()) : null;
  const keywordsBase = bloque.numero === 1 ? ['SELECT', '*', 'FROM'] : ['SELECT', '*', 'FROM', 'WHERE', 'AND', 'OR'];
  const kwSet = new Set(['SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'AS', 'NOT', 'IN', 'IS', 'NULL']);
  const seen = new Set();
  const chips = [];
  const pushChip = (token, tipo) => {
    const clean = String(token).trim();
    if (!clean) return;
    const key = clean.toUpperCase();
    if (seen.has(key)) return;
    seen.add(key);
    chips.push({ token: clean, tipo });
  };
  keywordsBase.forEach((kw) => pushChip(kw, 'kw'));
  if (tablaObjetivo) pushChip(tablaObjetivo.nombre, 'table');
  for (const t of tablas) if (!tablaObjetivo || t.nombre !== tablaObjetivo.nombre) pushChip(t.nombre, 'table');
  for (const tk of tokensEsperados) if (kwSet.has(tk.toUpperCase())) pushChip(tk.toUpperCase(), 'kw');
  const colNamesTabla = new Set((tablaObjetivo?.columnas || []).map((c) => c.nombre.toLowerCase()));
  for (const tk of tokensEsperados) if (colNamesTabla.has(tk.toLowerCase())) pushChip(tk, 'col');
  for (const c of tablaObjetivo?.columnas || []) pushChip(c.nombre, 'col');
  for (const tk of tokensEsperados) if (/^(>=|<=|!=|<>|=|>|<)$/.test(tk)) pushChip(tk, 'op');
  if (bloque.numero === 2) ['=', '>', '<', '>=', '<='].forEach((op) => pushChip(op, 'op'));
  for (const tk of tokensEsperados) if (/^'[^']*'$/.test(tk) || /^\d+(?:\.\d+)?$/.test(tk)) pushChip(tk, 'lit');
  [',', ';'].forEach((p) => pushChip(p, 'punct'));
  return chips;
}

function calcularFiltroStats(db, sqlUsuario, bdActual, filasResultado) {
  if (!db || !sqlUsuario) return null;
  const sqlSinLiterales = sqlUsuario.replace(/\/\*[\s\S]*?\*\/|--[^\n]*|'(?:''|[^'])*'/g, ' ');
  const match = sqlSinLiterales.match(/\bFROM\s+["'`]?([a-zA-Z_][a-zA-Z0-9_]*)["'`]?/i);
  if (!match) return null;
  const tablas = bdActual?.esquema_er?.tablas || [];
  const tablaObj = tablas.find((t) => t.nombre.toLowerCase() === match[1].toLowerCase());
  if (!tablaObj) return null;
  try {
    const res = db.exec(`SELECT COUNT(*) FROM "${tablaObj.nombre}";`);
    const total = Number(res?.[0]?.values?.[0]?.[0] ?? 0);
    return { tabla: tablaObj.nombre, total, filtradas: Number(filasResultado || 0) };
  } catch { return null; }
}

function pushChatReaction(bloque, reaccion) {
  try {
    const raw = localStorage.getItem(CHAT_EXTRAS_KEY);
    const prev = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(prev) ? prev : [];
    const yaExiste = list.some((m) => m.bloqueId === bloque.id);
    const hora = new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
    const msg = { id: `${bloque.id}_${Date.now()}`, bloqueId: bloque.id, bloque: bloque.numero, de: reaccion.de, texto: reaccion.texto, hora };
    const next = yaExiste ? list.map((m) => (m.bloqueId === bloque.id ? msg : m)) : [...list, msg];
    localStorage.setItem(CHAT_EXTRAS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('nexus:campus-chat-msg', { detail: msg }));
    window.dispatchEvent(new CustomEvent('nexus:chat-nuevo'));
  } catch { /* ignore */ }
}

function crearVariantesIniciales(bloques) {
  const mapa = {};
  for (const b of bloques) {
    mapa[b.id] = 0;
  }
  return mapa;
}

/* ─────────── Confeti CSS puro (10–14 partículas) ─────────── */
function Confetti() {
  const colors = ['#10b981', '#0ea5e9', '#f59e0b', '#f43f5e', '#8b5cf6', '#84cc16'];
  const particles = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        id: i,
        dx: (Math.random() - 0.5) * 220,
        dy: 200 + Math.random() * 80,
        delay: Math.random() * 220,
        rot: (Math.random() - 0.5) * 720,
        color: colors[Math.floor(Math.random() * colors.length)],
      })),
    []
  );
  return (
    <div class="absolute inset-0 pointer-events-none overflow-hidden">
      {particles.map((p) => (
        <span
          key={p.id}
          class="duo-confetti"
          style={{
            left: '50%',
            top: '10%',
            backgroundColor: p.color,
            '--dx': `${p.dx}px`,
            '--dy': `${p.dy}px`,
            '--rot': `${p.rot}deg`,
            '--delay': `${p.delay}ms`,
          }}
        />
      ))}
    </div>
  );
}

/* ─────────── Banner de ÉXITO estilo Duolingo ─────────── */
function SuccessBanner({ detalle, onContinue, isLight, showConfetti }) {
  return (
    <div
      class={`relative rounded-xl p-3.5 shadow-2xl overflow-hidden ${
        isLight ? 'bg-emerald-50 border-2 border-emerald-400' : 'bg-emerald-500/15 border-2 border-emerald-500/60'
      }`}
    >
      {showConfetti && <Confetti />}
      <div class="flex items-center gap-3 relative z-10">
        <div class="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center shrink-0 shadow-lg shadow-emerald-500/40">
          <svg class="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </div>
        <div class="flex-1 min-w-0">
          <p class={`text-base font-bold leading-tight ${isLight ? 'text-emerald-800' : 'text-emerald-200'}`}>
            {detalle.titulo}
          </p>
          <div class="flex flex-wrap gap-1.5 mt-1">
            <span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-800 border border-amber-400/40 duo-xp-pulse">
              +{detalle.xp} XP
            </span>
            {detalle.bonusRacha > 0 && (
              <span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-800 border border-orange-400/40 duo-xp-pulse">
                🔥 +{detalle.bonusRacha} XP bonus
              </span>
            )}
            {detalle.insignia && (
              <span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-400 duo-xp-pulse">
                🏅 {detalle.insignia}
              </span>
            )}
            {detalle.completoBloque && (
              <span class="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-400 duo-xp-pulse">
                ✓ Bloque completo
              </span>
            )}
          </div>
        </div>
        <button
          onClick={onContinue}
          class="shrink-0 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-sm uppercase tracking-wide shadow-lg shadow-emerald-600/40 duo-btn-3d border-b-4 border-emerald-700"
        >
          Continuar →
        </button>
      </div>
    </div>
  );
}

/* ─────────── Banner de FALLO estilo Duolingo ─────────── */
function FailBanner({ detalle, onRetry, onHint, isLight }) {
  return (
    <div
      class={`rounded-xl p-3.5 shadow-2xl ${
        isLight ? 'bg-rose-50 border-2 border-rose-300' : 'bg-rose-500/15 border-2 border-rose-500/60'
      }`}
    >
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-full bg-rose-400 flex items-center justify-center shrink-0 shadow-lg shadow-rose-500/40">
          <svg class="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
            <path d="M6 6l12 12M18 6l-12 12" />
          </svg>
        </div>
        <div class="flex-1 min-w-0">
          <p class={`text-base font-bold leading-tight ${isLight ? 'text-rose-800' : 'text-rose-200'}`}>
            {detalle.titulo}
          </p>
          <p class={`text-[12px] mt-0.5 leading-snug ${isLight ? 'text-rose-700' : 'text-rose-300'}`}>
            {detalle.mensaje}
          </p>
        </div>
        <div class="flex gap-1.5 shrink-0">
          <button
            onClick={onHint}
            class={`px-3 py-2 rounded-xl text-xs font-semibold duo-btn-3d border-b-4 ${
              isLight
                ? 'bg-amber-100 hover:bg-amber-200 text-amber-800 border-amber-400'
                : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/60'
            }`}
          >
            💡 Pista
          </button>
          <button
            onClick={onRetry}
            class="px-3 py-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-semibold duo-btn-3d border-b-4 border-blue-700"
          >
            Corregir
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────── Boleta Oficial del Parcial ─────────── */
function BoletaParcial({ nota, xp, insignias, bdNombre, onGoToNivel2 }) {
  const icpc = useMemo(() => {
    try { return icpcEngine?.getEstado?.() || { ranking: [] }; } catch { return { ranking: [] }; }
  }, []);
  const ranking = icpc.ranking || [];
  const miIdx = ranking.findIndex((r) => r.id === 'jugador');
  const miPuesto = miIdx >= 0 ? miIdx + 1 : null;
  const medalla = (pos) => (pos === 1 ? '🥇' : pos === 2 ? '🥈' : pos === 3 ? '🥉' : `#${pos}`);

  return (
    <div class="relative rounded-2xl bg-white border border-emerald-400/50 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.25)] p-4 space-y-3 overflow-hidden">
      <div class="absolute top-3 right-3 rotate-[-8deg] px-2.5 py-1 rounded-md border-2 border-emerald-500 text-emerald-600 text-[11px] font-extrabold uppercase tracking-wider bg-emerald-50/90">
        Aprobado
      </div>
      <header>
        <p class="text-[10px] uppercase tracking-[0.16em] text-emerald-700 font-semibold">
          CampusOS · Aula 204 · Semestre 2026
        </p>
        <h3 class="text-base font-bold text-neutral-900 leading-tight mt-0.5">
          Boleta Oficial del Parcial
        </h3>
        <p class="text-[11.5px] text-neutral-500 mt-0.5">Base de datos: {bdNombre}</p>
      </header>
      <div class="grid grid-cols-3 gap-2">
        <div class="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200">
          <p class="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Nota</p>
          <p class="text-xl font-bold text-emerald-700 tabular-nums leading-tight mt-0.5">
            {nota}<span class="text-[11px] text-neutral-500 font-normal">/100</span>
          </p>
        </div>
        <div class="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200">
          <p class="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">XP Total</p>
          <p class="text-xl font-bold text-blue-700 tabular-nums leading-tight mt-0.5">{xp}</p>
        </div>
        <div class="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200">
          <p class="text-[10px] uppercase tracking-wider text-neutral-500 font-semibold">Puesto ICPC</p>
          <p class="text-xl font-bold text-amber-700 tabular-nums leading-tight mt-0.5">
            {miPuesto ? `#${miPuesto}` : '—'}
          </p>
        </div>
      </div>
      {ranking.length > 0 && (
        <div>
          <p class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-1.5">
            Ranking de la competencia
          </p>
          <ol class="space-y-1">
            {ranking.map((r, idx) => {
              const esJugador = r.id === 'jugador';
              return (
                <li
                  key={r.id}
                  class={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-[12px] ${
                    esJugador ? 'bg-blue-50 border border-blue-200 text-blue-900 font-semibold' : 'bg-neutral-50 border border-neutral-200 text-neutral-700'
                  }`}
                >
                  <span class="flex items-center gap-2 min-w-0">
                    <span class="shrink-0 font-mono text-[11px] text-neutral-500 w-6">{medalla(idx + 1)}</span>
                    <span class="truncate">{r.nombre}</span>
                    <span class="text-[10px] font-normal text-neutral-500 truncate">· {r.algo}</span>
                  </span>
                  <span class="shrink-0 font-mono text-[11px]">
                    {r.resueltos}/5<span class="text-neutral-400 ml-1">({r.penalizacion}s)</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      {insignias && insignias.length > 0 && (
        <div>
          <p class="text-[10.5px] uppercase tracking-wider text-neutral-500 font-semibold mb-1.5">
            Insignias ganadas ({insignias.length})
          </p>
          <div class="flex flex-wrap gap-1.5">
            {insignias.map((ins) => (
              <span key={ins} class="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-medium">
                🏅 {ins}
              </span>
            ))}
          </div>
        </div>
      )}
      {onGoToNivel2 && (
        <button
          onClick={() => { window.fx?.play?.('exito'); onGoToNivel2(); }}
          class="w-full px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[13px] shadow-sm transition-colors"
        >
          Pasar al Nivel 2 (Banco Nexus) →
        </button>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
 * AcademyApp
 * ───────────────────────────────────────────────────────────── */
export default function AcademyApp({ scenario = 1, activo = true, onGoToNivel2 }) {
  const basesDatos = nivel1Variantes.bases_datos;
  const tutorRef = useRef(new TutorRL());
  const dbRef = useRef(null);
  const editorRef = useRef(null);
  const selloRef = useRef(null);
  const logroRef = useRef(null);
  const tiempoAgotadoRef = useRef(false);
  const prevPctRef = useRef(0);
  const isLight = scenario === 1;

  const [bdIdx, setBdIdx] = useState(0);
  const [variantesPorBloque, setVariantesPorBloque] = useState(() => crearVariantesIniciales(basesDatos[0].bloques));
  const [variantesResueltas, setVariantesResueltas] = useState(() => new Set());
  const [dbReady, setDbReady] = useState(false);
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [dbError, setDbError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [bloqueIdx, setBloqueIdx] = useState(0);
  const [sql, setSql] = useState(() => {
    const primeraTabla = basesDatos[0].esquema_er.tablas[0]?.nombre || 'estudiantes';
    return `SELECT * FROM ${primeraTabla};`;
  });
  const [quizSel, setQuizSel] = useState(null);
  const [quizOk, setQuizOk] = useState(false);
  const [tabDerecha, setTabDerecha] = useState('resultados');
  const [tablaPreview, setTablaPreview] = useState(() => basesDatos[0].esquema_er.tablas[0]?.nombre || 'estudiantes');
  const [previewData, setPreviewData] = useState({ columns: [], values: [] });
  const [resultado, setResultado] = useState(null);
  const [tutorMsg, setTutorMsg] = useState({
    estadoVisual: 'idle',
    mensaje: '¡Hola! Soy Byte, tu tutor. Click en mí si quieres pistas, un ejemplo más sencillo o una plantilla. Prometo no resolverte la práctica 😉',
    ejemploGuiado: null,
    plantilla: null,
  });
  const [usoPista, setUsoPista] = useState(false);
  const [completados, setCompletados] = useState(() => tutorRef.current.estado.completados);
  const [xp, setXp] = useState(() => tutorRef.current.estado.xp);
  const [insignias, setInsignias] = useState(() => tutorRef.current.estado.insignias || []);
  const [racha, setRacha] = useState(0);
  const [guiaPaso, setGuiaPaso] = useState(1);
  const cerrarGuia = () => {
    setGuiaPaso(0);
  };
  const [escudoActivo, setEscudoActivo] = useState(false);
  const [tiempoMuertoDisp, setTiempoMuertoDisp] = useState(false);
  const [xpFloat, setXpFloat] = useState(null);
  const [bonusRachaTotal, setBonusRachaTotal] = useState(0);
  const [erroresConsecutivos, setErroresConsecutivos] = useState(0);
  const [bannerFeedback, setBannerFeedback] = useState(null);
  const [flashProgreso, setFlashProgreso] = useState(false);
  const [selloInfo, setSelloInfo] = useState(null);
  const [logroInfo, setLogroInfo] = useState(null);
  const [filtroStats, setFiltroStats] = useState(null);
  const [tiempoParcial, setTiempoParcial] = useState(PARCIAL_SEGUNDOS);
  const [fxSilenciado, setFxSilenciado] = useState(() => Boolean(window.fx?.estado?.().silenciado));

  const bdActual = basesDatos[bdIdx] || basesDatos[0];
  const bloques = bdActual.bloques;
  const bloqueBase = bloques[bloqueIdx] || bloques[0];
  const variantesDisponibles = bloqueBase.variantes || [];
  const varianteIdx =
    variantesDisponibles.length > 0 ? (variantesPorBloque[bloqueBase.id] ?? 0) % variantesDisponibles.length : 0;
  const varianteActual = variantesDisponibles[varianteIdx] || {};

  const bloque = {
    ...bloqueBase,
    ...varianteActual,
    id: bloqueBase.id,
    varianteId: varianteActual.id || `${bloqueBase.id}_v${varianteIdx + 1}`,
  };

  const todoCompletado = completados.length >= bloques.length;
  const esBloqueParcial = bloque.id === 'b5_parcial' || bloque.numero === 5;
  const parcialCompletado = completados.includes('b5_parcial');
  const chipsSql = generarChipsSql(bloque, bdActual);

  const varianteResuelta = variantesResueltas.has(bloque.varianteId);
  const esUltimoBloque = bloqueIdx === bloques.length - 1;
  const esUltimaVariante = varianteIdx >= variantesDisponibles.length - 1;
  const mostrarBoleta = parcialCompletado && esUltimoBloque;

  // Progreso del bloque actual
  const variantesBloqueResueltas = variantesDisponibles.filter((v) => variantesResueltas.has(v.id)).length;
  const pctBloque = variantesDisponibles.length > 0 ? (variantesBloqueResueltas / variantesDisponibles.length) * 100 : 0;

  const xpTotalMostrado = xp + bonusRachaTotal;
  const notaParcial = Math.min(100, Math.round((xpTotalMostrado / MAX_XP_PARCIAL) * 100));

  // Flash de progreso
  useEffect(() => {
    if (pctBloque > prevPctRef.current) {
      setFlashProgreso(true);
      const id = setTimeout(() => setFlashProgreso(false), 700);
      prevPctRef.current = pctBloque;
      return () => clearTimeout(id);
    }
    prevPctRef.current = pctBloque;
  }, [pctBloque]);

  const cargarPreview = (db, nombreTabla) => {
    if (!db || !nombreTabla) return;
    try {
      const res = db.exec(`SELECT * FROM ${nombreTabla} LIMIT 8;`);
      setPreviewData(res[0] || { columns: [], values: [] });
    } catch { setPreviewData({ columns: [], values: [] }); }
  };

  useEffect(() => {
    let mounted = true;
    const primeraTabla = bdActual.esquema_er.tablas[0]?.nombre || '';
    const payload = { bdId: bdActual.id, nombre: bdActual.nombre, descripcion: bdActual.descripcion, esquema_er: bdActual.esquema_er };
    window.__campusOsActiveBd = payload;
    window.dispatchEvent(new CustomEvent('nexus:bd-cambio', { detail: payload }));
    setTablaPreview(primeraTabla);
    setDbReady(false);
    setDbError(null);
    cargarSqlJs()
      .then((SQL) => {
        if (!mounted) return;
        const db = new SQL.Database();
        db.run(bdActual.schema_sql);
        dbRef.current?.close?.();
        dbRef.current = db;
        setDbReady(true);
        setDbError(null);
        cargarPreview(db, primeraTabla);
      })
      .catch((err) => {
        console.error('[AcademyApp] Error sql.js:', err);
        if (!mounted) return;
        setDbError(err?.message || 'Error al inicializar sql.js (sql-wasm.wasm).');
        setDbReady(false);
      });
    return () => { mounted = false; };
  }, [bdActual, reloadTick]);

  useEffect(() => () => { dbRef.current?.close?.(); dbRef.current = null; }, []);
  useEffect(() => { if (dbReady && dbRef.current) cargarPreview(dbRef.current, tablaPreview); }, [tablaPreview, dbReady]);
  useEffect(() => {
    const onSilencio = (e) => setFxSilenciado(Boolean(e.detail?.silenciado));
    window.addEventListener('nexus:fx-silencio', onSilencio);
    return () => window.removeEventListener('nexus:fx-silencio', onSilencio);
  }, []);

  useEffect(() => {
    if (!selloInfo) return;
    const rafId = requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent('nexus:mision-resuelta', {
        detail: { id: selloInfo.bloqueId, puntos: selloInfo.puntos, pasos: 1, elemento: selloRef.current },
      }));
    });
    return () => cancelAnimationFrame(rafId);
  }, [selloInfo]);

  useEffect(() => {
    if (!logroInfo) return;
    const rafId = requestAnimationFrame(() => {
      window.dispatchEvent(new CustomEvent('nexus:logro', {
        detail: { id: logroInfo.id, nombre: logroInfo.nombre, elemento: logroRef.current },
      }));
    });
    return () => cancelAnimationFrame(rafId);
  }, [logroInfo]);

  useEffect(() => {
    if (esBloqueParcial && !parcialCompletado) {
      setTiempoParcial(PARCIAL_SEGUNDOS);
      tiempoAgotadoRef.current = false;
    }
  }, [esBloqueParcial, parcialCompletado, bdIdx]);

  useEffect(() => {
    if (!activo || scenario !== 1 || !esBloqueParcial || parcialCompletado || !dbReady) return;
    const id = setInterval(() => setTiempoParcial((prev) => (prev > 0 ? prev - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [activo, scenario, esBloqueParcial, parcialCompletado, dbReady]);

  useEffect(() => {
    if (tiempoParcial !== 0) { tiempoAgotadoRef.current = false; return; }
    if (!activo || scenario !== 1 || !esBloqueParcial || parcialCompletado) return;
    if (tiempoAgotadoRef.current) return;
    tiempoAgotadoRef.current = true;
    setSql('');
    setResultado(null);
    setFiltroStats(null);
    setUsoPista(false);
    setRacha(0);
    setSelloInfo(null);
    setBannerFeedback(null);
    tutorRef.current.resetearBloque('b5_parcial');
    setTutorMsg({
      estadoVisual: 'idle',
      mensaje: '⏱️ Tiempo agotado (00:00). Reinicié tu intento del Parcial. Respira y vuelve a intentarlo.',
      ejemploGuiado: null,
      plantilla: null,
    });
    window.fx?.play?.('error');
    window.dispatchEvent(new CustomEvent('nexus:toast', {
      detail: { texto: '⏱️ Tiempo del parcial agotado (00:00). Intento reiniciado.', tipo: 'error' },
    }));
    setTiempoParcial(PARCIAL_SEGUNDOS);
  }, [activo, scenario, esBloqueParcial, parcialCompletado, tiempoParcial]);

  const seleccionarBd = (nuevoIdx) => {
    const idxValido = ((nuevoIdx % basesDatos.length) + basesDatos.length) % basesDatos.length;
    const nuevaBd = basesDatos[idxValido];
    const primeraTabla = nuevaBd.esquema_er.tablas[0]?.nombre || '';
    setBdIdx(idxValido);
    setVariantesPorBloque(crearVariantesIniciales(nuevaBd.bloques));
    setVariantesResueltas(new Set());
    setQuizSel(null);
    setQuizOk(false);
    setUsoPista(false);
    setResultado(null);
    setFiltroStats(null);
    setSelloInfo(null);
    setLogroInfo(null);
    setBannerFeedback(null);
    setErroresConsecutivos(0);
    setSql(primeraTabla ? `SELECT * FROM ${primeraTabla} LIMIT 5;` : '');
    setTutorMsg({
      estadoVisual: 'idle',
      mensaje: `Caso cambiado a "${nuevaBd.nombre}". El esquema SQL y el Visor E-R se actualizaron al instante.`,
      ejemploGuiado: null,
      plantilla: null,
    });
    window.fx?.play?.('tecla');
    window.dispatchEvent(new CustomEvent('nexus:toast', {
      detail: { texto: `🗄️ Base de datos activa: ${nuevaBd.nombre}`, tipo: 'info' },
    }));
  };

  const nuevoCaso = () => seleccionarBd(bdIdx + 1);

  const cambiarVariante = (targetIdx) => {
    if (variantesDisponibles.length <= 1) return;
    const siguiente =
      typeof targetIdx === 'number'
        ? ((targetIdx % variantesDisponibles.length) + variantesDisponibles.length) % variantesDisponibles.length
        : (varianteIdx + 1) % variantesDisponibles.length;
    setVariantesPorBloque((prev) => ({ ...prev, [bloqueBase.id]: siguiente }));
    setUsoPista(false);
    setResultado(null);
    setFiltroStats(null);
    setSelloInfo(null);
    setErroresConsecutivos(0);
    setTutorMsg({
      estadoVisual: 'idle',
      mensaje: `Variante ${siguiente + 1}/${variantesDisponibles.length} activada para el Bloque ${bloqueBase.numero}.`,
      ejemploGuiado: null,
      plantilla: null,
    });
    window.fx?.play?.('tecla');
  };

  const cambiarBloque = (idx) => {
    if (idx < 0 || idx >= bloques.length) return;
    setBloqueIdx(idx);
    setQuizSel(null);
    setQuizOk(false);
    setUsoPista(false);
    setResultado(null);
    setFiltroStats(null);
    setSelloInfo(null);
    setLogroInfo(null);
    setBannerFeedback(null);
    setErroresConsecutivos(0);
    setSql('');
    if (bloques[idx]?.id === 'b5_parcial' || bloques[idx]?.numero === 5) {
      setTiempoParcial(PARCIAL_SEGUNDOS);
      tiempoAgotadoRef.current = false;
    }
    setTutorMsg({
      estadoVisual: 'idle',
      mensaje: `Bloque ${bloques[idx].numero}: ${bloques[idx].titulo}. Revisa el enunciado y prueba tu consulta.`,
      ejemploGuiado: null,
      plantilla: null,
    });
  };

  const siguienteEjercicio = () => {
    setBannerFeedback(null);
    if (!esUltimaVariante) cambiarVariante();
    else if (!esUltimoBloque) cambiarBloque(bloqueIdx + 1);
  };

  const responderQuiz = (idx) => {
    if (!bloque.quiz) return;
    setQuizSel(idx);
    if (idx === bloque.quiz.correcta) { setQuizOk(true); window.fx?.play?.('exito'); }
    else window.fx?.play?.('error');
  };

  const ejecutar = () => {
    if (!dbRef.current || !dbReady) {
      setResultado({ ok: false, errorSql: dbError || 'El motor SQL todavía está cargando. Espera un instante o pulsa Reintentar.', columnas: [], filas: [] });
      setFiltroStats(null);
      if (window.fx?.animar) window.fx.animar('shake', editorRef);
      else window.fx?.play?.('error');
      return;
    }
    try {
      window.fx?.play?.('tecla');
      const val = validarConsulta(dbRef.current, sql, bloque);
      setResultado(val);
      setTabDerecha('resultados');

      if (!val.errorSql) {
        setFiltroStats(calcularFiltroStats(dbRef.current, sql, bdActual, val.filas?.length || 0));
      } else setFiltroStats(null);

      if (val.ok) {
        const yaEstaba = tutorRef.current.estado.completados.includes(bloque.id);
        const resTutor = tutorRef.current.registrarAcierto(bloque, usoPista);
        setCompletados([...tutorRef.current.estado.completados]);
        setXp(tutorRef.current.estado.xp);
        setInsignias([...(tutorRef.current.estado.insignias || [])]);
        setVariantesResueltas((prev) => new Set([...prev, bloque.varianteId]));
        setErroresConsecutivos(0);

        let nextRacha = racha;
        if (!yaEstaba) { nextRacha = racha + 1; setRacha(nextRacha); }
        if (nextRacha >= 2) setEscudoActivo(true);
        if (nextRacha >= 3 && nextRacha % 3 === 0) setTiempoMuertoDisp(true);

        const bonus = nextRacha >= 2 ? XP_BONUS_RACHA : 0;
        if (bonus > 0) setBonusRachaTotal((prev) => prev + bonus);

        const xpTotalHit = (resTutor.xpGanado || bloque.xp || 100) + bonus;
        setXpFloat({ key: Date.now(), texto: `+${xpTotalHit} XP${nextRacha >= 2 ? ' 🔥' : ''}` });
        window.fx?.play?.('exito', { racha: nextRacha });

        const nowKey = Date.now();
        setSelloInfo({ key: nowKey, bloqueId: bloque.id, puntos: resTutor.xpGanado || bloque.xp || 100 });

        let insigniaNueva = null;
        if (!yaEstaba && bloque.insignia) {
          insigniaNueva = bloque.insignia;
          setLogroInfo({ key: nowKey + 1, id: bloque.id, nombre: bloque.insignia });
        }

        // ¿Este acierto completa el bloque entero?
        const nuevasResueltas = new Set([...variantesResueltas, bloque.varianteId]);
        const completoBloque = variantesDisponibles.every((v) => nuevasResueltas.has(v.id));

        setTutorMsg({
          estadoVisual: 'celebrando',
          mensaje: resTutor.mensaje || '¡Excelente consulta! Sigamos con la siguiente.',
          ejemploGuiado: null,
          plantilla: null,
        });

        // Banner de éxito estilo Duolingo
        setBannerFeedback({
          tipo: 'exito',
          titulo: fraseExito(nextRacha),
          xp: resTutor.xpGanado || bloque.xp || 100,
          bonusRacha: bonus,
          insignia: insigniaNueva,
          completoBloque,
        });

        const reaccion = REACCIONES_BLOQUE[bloque.numero] || { de: 'Diego', texto: '¡Excelente consulta! Seguimos avanzando.' };
        const comboTexto = nextRacha >= 2 ? ` · 🔥 Combo x${nextRacha}` : '';
        window.dispatchEvent(new CustomEvent('nexus:toast', {
          detail: { texto: `✅ Bloque ${bloque.numero}${comboTexto} · ${reaccion.de}: "${reaccion.texto}"`, tipo: 'exito' },
        }));
        pushChatReaction(bloque, reaccion);
      } else {
        setRacha(0);
        setSelloInfo(null);
        setErroresConsecutivos((prev) => prev + 1);
        const ayuda = tutorRef.current.registrarError(bloque, val);
        setTutorMsg(ayuda);

        if (escudoActivo) {
          setEscudoActivo(false);
          window.fx?.play?.('escudo');
          window.dispatchEvent(new CustomEvent('nexus:toast', {
            detail: { texto: '🛡️ Escudo de Sintaxis: error absorbido sin penalización (+0s)', tipo: 'info' },
          }));
        } else {
          if (window.fx?.animar) window.fx.animar('shake', editorRef);
          else window.fx?.play?.('error');
          window.dispatchEvent(new CustomEvent('nexus:mision-error', { detail: { id: bloque.id } }));
        }

        const detalleError = val.errorSql || val.detalle || 'La consulta no coincide con lo esperado. Revisa columnas, filtros u orden.';
        setBannerFeedback({
          tipo: 'error',
          titulo: '¡Casi! Revisa un detalle',
          mensaje: detalleError.length > 140 ? `${detalleError.slice(0, 140)}…` : detalleError,
        });
      }
    } catch (err) {
      console.error('[AcademyApp] Error al ejecutar consulta:', err);
      setRacha(0);
      setSelloInfo(null);
      setFiltroStats(null);
      setErroresConsecutivos((prev) => prev + 1);
      if (window.fx?.animar) window.fx.animar('shake', editorRef);
      else window.fx?.play?.('error');
      setResultado({ ok: false, errorSql: err?.message || 'Error inesperado al ejecutar la consulta SQL.', columnas: [], filas: [] });
      setBannerFeedback({
        tipo: 'error',
        titulo: 'Algo salió mal',
        mensaje: err?.message || 'Error inesperado al ejecutar la consulta SQL.',
      });
    }
  };

  const onEditorKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); ejecutar(); return; }
    const ignorar = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab', 'Escape'];
    if (!ignorar.includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) window.fx?.play?.('tecla');
  };

  const onEditorChange = (val) => {
    setSql(val);
    if (bannerFeedback?.tipo === 'error') setBannerFeedback(null);
  };

  const insertarChipSql = (token) => {
    window.fx?.play?.('tecla');
    setSql((prev) => {
      const sinEspaciosFinal = (prev || '').replace(/\s+$/, '');
      if (!sinEspaciosFinal) return token;
      if (token === ',' || token === ';') return `${sinEspaciosFinal}${token} `;
      if (sinEspaciosFinal.endsWith('(')) return `${sinEspaciosFinal}${token}`;
      return `${sinEspaciosFinal} ${token}`;
    });
    editorRef.current?.focus?.();
    if (bannerFeedback?.tipo === 'error') setBannerFeedback(null);
  };

  const pedirPista = useCallback(() => {
    setUsoPista(true);
    setTutorMsg({
      estadoVisual: 'pista',
      mensaje: 'Aquí tienes una pista con un ejemplo relacionado. Míralo con calma y adáptalo a tu consulta.',
      ejemploGuiado: bloque.ejemplo_guiado || bloque.ejemplo,
      plantilla: bloque.plantilla,
    });
    setBannerFeedback(null);
  }, [bloque]);

  const verExplicacion = useCallback(() => {
    window.fx?.play?.('tecla');
    setExplainerOpen(true);
  }, []);

  const abrirApp = (appId) => window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId } }));

  // Paleta según tema
  const textPrimary = isLight ? 'text-neutral-900' : 'text-white';
  const textSecondary = isLight ? 'text-neutral-500' : 'text-slate-400';
  const textBody = isLight ? 'text-neutral-700' : 'text-slate-300';
  const codeBlock = isLight ? 'bg-[#1e1e22] text-emerald-300 border border-black/40' : 'bg-slate-950 text-emerald-300 border border-white/10';
  const cardBase = isLight ? 'bg-white/90 border border-black/10 text-neutral-900' : 'bg-slate-800/60 border border-white/10 text-slate-200';
  const cardSoft = isLight ? 'bg-white/70 border border-black/10 text-neutral-900' : 'bg-slate-800/40 border border-white/10 text-slate-200';
  const btnDefault = isLight ? 'bg-neutral-200/80 hover:bg-neutral-300/90 text-neutral-800 border border-black/10' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10';
  const btnEmerald = 'bg-emerald-600 hover:bg-emerald-500 text-white';
  const btnBlue = 'bg-blue-600 hover:bg-blue-500 text-white';

  if (scenario >= 2) {
    return (
      <div class="p-4 text-sm text-slate-300 space-y-2">
        <h3 class="font-semibold text-white">Academia SQL — Repaso Acto 1</h3>
        <p class="text-xs text-slate-400">
          Ya completaste el módulo universitario y estás en Banco Nexus (Escenario {scenario}). Puedes usar la Terminal SQL y el Correo para resolver las misiones corporativas.
        </p>
      </div>
    );
  }

  return (
    <div class="flex flex-col h-full gap-2 text-xs relative">
      {/* ────── Top bar: bloques + selectores ────── */}
      <div class={`flex items-center justify-between gap-2 border-b pb-2 flex-wrap ${isLight ? 'border-black/[0.08]' : 'border-white/10'}`}>
        <div class="flex items-center gap-1 overflow-x-auto">
          {bloques.map((b, i) => {
            const done = completados.includes(b.id);
            const active = i === bloqueIdx;
            const vars = b.variantes || [];
            const total = vars.length || 1;
            const solved = vars.filter((v) => variantesResueltas.has(v.id)).length;
            return (
              <button
                key={b.id}
                onClick={() => cambiarBloque(i)}
                class={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors border ${
                  active ? btnBlue : done ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500' : btnDefault
                }`}
              >
                {done ? '✓ ' : ''}{b.numero}. {b.titulo.split(' ')[0]}
                {!done && solved > 0 && <span class="ml-1.5 text-[10px] opacity-70">{solved}/{total}</span>}
              </button>
            );
          })}
        </div>
        <div class="flex items-center gap-1.5 shrink-0 flex-wrap">
          <select
            value={bdIdx}
            onChange={(e) => seleccionarBd(Number(e.target.value))}
            title="Cambiar base de datos activa"
            class={`text-[11px] rounded px-2 py-1 ${isLight ? 'bg-white border border-black/10 text-neutral-800' : 'bg-slate-800 text-slate-200 border border-white/10'}`}
          >
            {basesDatos.map((bd, i) => <option key={bd.id} value={i}>BD: {bd.nombre}</option>)}
          </select>
          <button
            onClick={nuevoCaso}
            class={`px-2 py-1 rounded text-[11px] font-medium border ${isLight ? 'bg-indigo-100 hover:bg-indigo-200 text-indigo-800 border-indigo-400/60' : 'bg-indigo-500/25 hover:bg-indigo-500/40 text-indigo-200 border-indigo-400/30'}`}
            title="Cambia a otra base de datos y reinicia desde el Ejercicio 1"
          >
            🔄 Nuevo caso
          </button>
          <button
            onClick={() => { window.fx?.play?.('tecla'); setGuiaPaso(1); }}
            class={`px-2 py-1 rounded text-[11px] font-medium border ${isLight ? 'bg-sky-100 hover:bg-sky-200 text-sky-800 border-sky-300' : 'bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 border-sky-400/30'}`}
            title="Mostrar guía interactiva de dónde está cada herramienta"
          >
            🧭 Guía
          </button>
          <span class={`px-2 py-0.5 rounded font-mono border ${isLight ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-400/30'}`}>
            {completados.length}/{bloques.length} · {xpTotalMostrado} XP
          </span>
          {racha >= 1 && (
            <span
              class={`px-2 py-0.5 rounded font-mono font-semibold border inline-flex items-center gap-1 ${
                racha >= 3 ? 'bg-orange-500/30 text-orange-600 border-orange-400/60'
                  : racha >= 2 ? 'bg-orange-500/25 text-orange-700 border-orange-400/50'
                    : isLight ? 'bg-neutral-100 text-neutral-700 border-neutral-300' : 'bg-slate-800 text-slate-300 border-white/10'
              }`}
            >
              <span class={`duo-flame ${racha >= 3 ? 'duo-flame-x3' : racha >= 2 ? 'duo-flame-x2' : ''}`}>🔥</span>
              x{racha}
            </span>
          )}
          {escudoActivo && (
            <span
              class="px-2 py-0.5 rounded font-mono text-[11px] bg-sky-100 text-sky-800 border border-sky-300"
              title="Escudo activo: tu próximo error SQL no suma +20s en el Ranking ICPC"
            >
              🛡️ Escudo
            </span>
          )}
          {tiempoMuertoDisp && (
            <button
              onClick={() => {
                setTiempoMuertoDisp(false);
                icpcEngine.congelarRivales(30);
                window.dispatchEvent(new CustomEvent('nexus:toast', {
                  detail: { texto: '❄️ ¡Tiempo Muerto activado! Diego y Valeria congelados 30s', tipo: 'info' },
                }));
              }}
              class="px-2.5 py-0.5 rounded font-semibold text-[11px] bg-sky-600 hover:bg-sky-500 text-white border border-sky-400 shadow-sm animate-pulse"
              title="Congela a Diego y Valeria durante 30 segundos en el Ranking ICPC"
            >
              ❄️ Congelar 30s
            </button>
          )}
          {xpFloat && (
            <span
              key={xpFloat.key}
              class="xp-float fixed top-16 right-8 z-[80] px-3 py-1 rounded-full bg-emerald-600 text-white font-mono text-xs font-bold shadow-lg pointer-events-none"
            >
              {xpFloat.texto}
            </span>
          )}
          {esBloqueParcial && !parcialCompletado && (
            <span
              class={`px-2 py-0.5 rounded font-mono font-bold border ${
                tiempoParcial <= 15 ? 'bg-red-500/25 text-red-700 border-red-400/60 animate-pulse'
                  : tiempoParcial <= 60 ? 'bg-amber-500/25 text-amber-700 border-amber-400/50'
                    : isLight ? 'bg-rose-100 text-rose-800 border-rose-400/50' : 'bg-rose-950/60 text-rose-200 border-rose-400/40'
              }`}
              title="Tiempo restante del Parcial (al llegar a 00:00 se reinicia el intento)"
            >
              ⏱️ {formatTiempoMMSS(tiempoParcial)}
            </span>
          )}
        </div>
      </div>

      {/* ────── Guía interactiva inicial de 3 pasos (Byte te enseña el entorno) ────── */}
      {guiaPaso > 0 && (
        <div class="px-3 py-2 rounded-xl bg-blue-600 text-white shadow-md flex items-center justify-between gap-3 flex-wrap window-enter">
          <div class="flex items-center gap-2 text-xs">
            <span class="px-2 py-0.5 rounded-full bg-white/20 font-mono text-[10px] font-bold">
              Guía {guiaPaso}/3
            </span>
            {guiaPaso === 1 && (
              <span>
                <strong>Paso 1:</strong> Abre el <strong>Visor E-R</strong> para inspeccionar las tablas del caso antes de escribir SQL.
              </span>
            )}
            {guiaPaso === 2 && (
              <span>
                <strong>Paso 2:</strong> Abre tus <strong>Apuntes</strong> (o pulsa <strong>🎬 Ver explicación</strong>) para estudiar con calma. Los rivales RL no arrancan hasta que tú inicies el Duelo ICPC.
              </span>
            )}
            {guiaPaso === 3 && (
              <span>
                <strong>Paso 3:</strong> ¡Listo! Usa las fichas clicables o el <strong>Editor SQL</strong> y pulsa <strong>▶ Ejecutar</strong> para resolver la primera pista del caso.
              </span>
            )}
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            {guiaPaso === 1 && (
              <button
                onClick={() => { abrirApp('er'); setGuiaPaso(2); }}
                class="px-2.5 py-1 rounded-lg bg-white text-blue-700 font-semibold text-[11px] hover:bg-blue-50"
              >
                Abrir Visor E-R →
              </button>
            )}
            {guiaPaso === 2 && (
              <button
                onClick={() => { abrirApp('notes'); setGuiaPaso(3); }}
                class="px-2.5 py-1 rounded-lg bg-white text-blue-700 font-semibold text-[11px] hover:bg-blue-50"
              >
                Ver Apuntes →
              </button>
            )}
            {guiaPaso === 3 && (
              <button
                onClick={cerrarGuia}
                class="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 font-semibold text-[11px] hover:bg-emerald-300"
              >
                ¡Entendido, a investigar!
              </button>
            )}
            <button
              onClick={cerrarGuia}
              class="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[11px]"
            >
              Saltar
            </button>
          </div>
        </div>
      )}

      {/* ────── Barra de progreso del bloque (gamificada) ────── */}
      <div class="px-0.5 -mb-0.5">
        <div class="flex items-center justify-between mb-1">
          <span class={`text-[10px] uppercase tracking-wider font-semibold ${textSecondary}`}>
            Progreso Bloque {bloqueBase.numero}
          </span>
          <span class={`text-[10px] font-mono ${textSecondary}`}>
            {variantesBloqueResueltas}/{variantesDisponibles.length || 1}
          </span>
        </div>
        <div class={`h-3 rounded-full overflow-hidden relative ${isLight ? 'bg-neutral-200/70' : 'bg-slate-800'}`}>
          <div
            class={`h-full rounded-full transition-all duration-500 bg-gradient-to-r from-emerald-400 to-emerald-500 ${
              flashProgreso ? 'duo-progress-flash' : ''
            }`}
            style={{ width: `${Math.max(4, pctBloque)}%` }}
          />
        </div>
      </div>

      {dbError && (
        <div class="p-2.5 rounded-lg bg-red-50 border border-red-300 text-red-800 flex items-center justify-between gap-2">
          <span class="text-xs">⚠️ {dbError}</span>
          <button onClick={() => setReloadTick((t) => t + 1)} class="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold shrink-0">
            Reintentar
          </button>
        </div>
      )}

      {/* ────── Layout 2 columnas ────── */}
      <div class="flex-1 grid grid-cols-1 md:grid-cols-12 gap-3 min-h-0">
        {/* ─── Columna izquierda ─── */}
        <div class="md:col-span-5 flex flex-col gap-2.5 overflow-auto pr-1">
          <div class={`p-3 rounded-xl space-y-2 ${cardBase}`}>
            <div class="flex items-center justify-between gap-2">
              <h3 class={`text-sm font-semibold ${textPrimary}`}>Bloque {bloque.numero}: {bloque.titulo}</h3>
              <span class={`text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 ${isLight ? 'bg-neutral-100 text-neutral-600 border border-neutral-200' : 'bg-slate-900 text-slate-300'}`}>
                {bdActual.nombre}
              </span>
            </div>
            <p class={`leading-relaxed ${textBody}`}>{bloque.teoria}</p>
            <pre class={`p-2 rounded-lg font-mono text-[11px] overflow-x-auto ${codeBlock}`}>{bloque.ejemplo}</pre>
          </div>

          {bloque.quiz && (
            <div class={`p-3 rounded-xl space-y-2 ${cardSoft}`}>
              <p class={`font-semibold ${isLight ? 'text-blue-800' : 'text-blue-200'}`}>{bloque.quiz.pregunta}</p>
              <div class="grid grid-cols-1 gap-1">
                {bloque.quiz.opciones.map((op, i) => {
                  const isSel = quizSel === i;
                  const isCorrect = i === bloque.quiz.correcta;
                  const cls = isSel
                    ? isCorrect ? 'bg-emerald-100 border-emerald-400 text-emerald-800' : 'bg-red-100 border-red-400 text-red-800'
                    : isLight ? 'bg-neutral-50 border-neutral-200 text-neutral-800 hover:border-neutral-300' : 'bg-slate-900/60 border-white/10 hover:border-white/25';
                  return (
                    <button key={i} onClick={() => responderQuiz(i)} class={`text-left px-2.5 py-1.5 rounded-md border text-[11.5px] transition-colors ${cls}`}>
                      {op}
                    </button>
                  );
                })}
              </div>
              {quizOk && <p class={`text-[11px] font-medium ${isLight ? 'text-emerald-700' : 'text-emerald-300'}`}>✓ Concepto claro. ¡Ahora al ejercicio!</p>}
            </div>
          )}

          <div class={`p-3 rounded-xl space-y-2 ${isLight ? 'bg-blue-50 border border-blue-200' : 'bg-blue-950/30 border border-blue-400/30'}`}>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-blue-700' : 'text-blue-300'}`}>
                Ejercicio · Bloque {bloque.numero}
              </span>
              {variantesDisponibles.length > 1 && (
                <div class="flex items-center gap-1">
                  {variantesDisponibles.map((v, i) => {
                    const solved = variantesResueltas.has(v.id);
                    const active = i === varianteIdx;
                    return (
                      <button
                        key={v.id || i}
                        onClick={() => cambiarVariante(i)}
                        title={`Variante ${i + 1}/${variantesDisponibles.length}${solved ? ' · resuelta' : ''}`}
                        class={`w-7 h-6 rounded-md text-[10px] font-mono font-bold border transition-colors ${
                          active ? 'bg-blue-600 text-white border-blue-500'
                            : solved ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
                              : isLight ? 'bg-white text-neutral-500 border-neutral-300 hover:border-neutral-400' : 'bg-slate-900/80 text-slate-400 border-white/10 hover:border-white/25'
                        }`}
                      >
                        {solved && !active ? '✓' : `${i + 1}`}
                      </button>
                    );
                  })}
                  <span class={`text-[10px] font-mono ml-1 ${isLight ? 'text-blue-700' : 'text-blue-300'}`}>
                    {varianteIdx + 1}/{variantesDisponibles.length}
                  </span>
                </div>
              )}
            </div>
            <p class={`font-medium ${textPrimary}`}>{bloque.enunciado}</p>
          </div>

          {mostrarBoleta && (
            <BoletaParcial
              nota={notaParcial}
              xp={xpTotalMostrado}
              insignias={insignias}
              bdNombre={bdActual.nombre}
              onGoToNivel2={onGoToNivel2}
            />
          )}
        </div>

        {/* ─── Columna derecha ─── */}
        <div class="md:col-span-7 flex flex-col gap-2 min-h-0">
          <div class="flex flex-col rounded-xl bg-[#1e1e22] border border-black/40 p-2 gap-2 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.4)]">
            <div class="flex items-center justify-between flex-wrap gap-1">
              <span class="font-mono text-[11px] text-slate-400">
                Editor SQL ({bdActual.id}) ·{' '}
                {dbReady ? <span class="text-emerald-400">sql.js listo</span> : dbError ? <span class="text-red-400">error sql.js</span> : 'cargando BD...'}
              </span>
              <div class="flex items-center gap-1.5 flex-wrap">
                <button onClick={ejecutar} disabled={!dbReady} title="Ejecutar consulta (Ctrl+Enter)" class={`px-3 py-1 rounded text-[11px] font-semibold transition-colors disabled:opacity-50 ${btnEmerald}`}>▶ Ejecutar</button>
                <button onClick={() => abrirApp('er')} class="px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[11px] text-slate-200 border border-white/10">Ver E-R</button>
                <button onClick={() => abrirApp('notes')} class="px-2 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[11px] text-slate-200 border border-white/10">Apuntes</button>
              </div>
            </div>

            <textarea
              ref={editorRef}
              value={sql}
              onInput={(e) => onEditorChange(e.target.value)}
              onKeyDown={onEditorKeyDown}
              placeholder="Escribe tu consulta SQL aquí... (Ctrl+Enter para ejecutar)"
              rows={5}
              class="w-full p-2.5 rounded-lg bg-black/60 border border-white/10 font-mono text-xs text-emerald-300 focus:outline-none focus:border-blue-400 resize-none"
            />

            {chipsSql.length > 0 && (
              <div class={`p-2 rounded-lg border ${isLight ? 'bg-slate-100 border-black/10' : 'bg-slate-900/75 border-white/10'}`}>
                <span class={`text-[10px] uppercase tracking-wider font-semibold ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Fichas SQL (clic para insertar)
                </span>
                <div class="flex flex-wrap gap-1.5 mt-1.5">
                  {chipsSql.map((chip) => {
                    const cls =
                      chip.tipo === 'kw' ? (isLight ? 'bg-blue-100 hover:bg-blue-200 border-blue-400/60 text-blue-800' : 'bg-blue-500/20 hover:bg-blue-500/35 border-blue-400/40 text-blue-200')
                        : chip.tipo === 'table' ? (isLight ? 'bg-amber-100 hover:bg-amber-200 border-amber-400/60 text-amber-800' : 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/40 text-amber-200')
                          : chip.tipo === 'col' ? (isLight ? 'bg-emerald-100 hover:bg-emerald-200 border-emerald-400/60 text-emerald-800' : 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/40 text-emerald-200')
                            : chip.tipo === 'op' ? (isLight ? 'bg-purple-100 hover:bg-purple-200 border-purple-400/60 text-purple-800' : 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/40 text-purple-200')
                              : (isLight ? 'bg-white hover:bg-neutral-100 border-neutral-300 text-neutral-700' : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-slate-200');
                    return (
                      <button
                        key={chip.token}
                        type="button"
                        onClick={() => insertarChipSql(chip.token)}
                        class={`px-2 py-1 rounded border font-mono text-[11px] duo-btn-3d ${cls}`}
                      >
                        {chip.token}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div class="flex items-center gap-2 flex-wrap">
              <button onClick={ejecutar} disabled={!dbReady} class={`px-3 py-1.5 rounded-md text-white font-semibold transition-colors disabled:opacity-50 ${btnBlue}`}>▶ Ejecutar (Ctrl+Enter)</button>
              <button onClick={() => { setSql(''); setFiltroStats(null); setBannerFeedback(null); }} class="px-2.5 py-1.5 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-slate-300 text-[11px] border border-white/10">Limpiar</button>
              {selloInfo && (
                <span key={selloInfo.key} data-fx="sello" ref={selloRef} class="px-2.5 py-0.5 rounded border-2 border-emerald-400 bg-emerald-500/25 text-emerald-200 font-mono font-extrabold text-[11px] tracking-wider uppercase -rotate-2 shadow">APROBADO</span>
              )}
              {logroInfo && (
                <span key={logroInfo.key} data-fx="logro" ref={logroRef} class="px-2.5 py-0.5 rounded-full border border-amber-400/60 bg-amber-500/20 text-amber-200 font-semibold text-[11px]">🏆 {logroInfo.nombre}</span>
              )}
              {resultado && (
                <span class={`text-xs font-medium ${resultado.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                  {resultado.errorSql ? `Error: ${resultado.errorSql}` : resultado.detalle}
                </span>
              )}
            </div>
          </div>

          <div class={`flex-1 flex flex-col min-h-0 rounded-xl overflow-hidden ${isLight ? 'bg-white border border-black/10' : 'bg-slate-950/60 border border-white/10'}`}>
            <div class={`flex items-center justify-between px-2 pt-1.5 border-b ${isLight ? 'border-black/[0.08] bg-neutral-50' : 'border-white/10 bg-slate-900/50'}`}>
              <div class="flex gap-1">
                <button onClick={() => setTabDerecha('resultados')} class={`px-3 py-1 rounded-t text-xs font-medium ${tabDerecha === 'resultados' ? (isLight ? 'bg-white text-neutral-900 border border-black/10 border-b-transparent' : 'bg-slate-800 text-white') : (isLight ? 'text-neutral-500' : 'text-slate-400')}`}>Resultados</button>
                <button onClick={() => setTabDerecha('bd')} class={`px-3 py-1 rounded-t text-xs font-medium ${tabDerecha === 'bd' ? (isLight ? 'bg-white text-neutral-900 border border-black/10 border-b-transparent' : 'bg-slate-800 text-white') : (isLight ? 'text-neutral-500' : 'text-slate-400')}`}>Base de datos</button>
              </div>
              {tabDerecha === 'resultados' && filtroStats && (
                <div class={`flex items-center gap-2 mb-1 px-2 py-0.5 rounded text-[11px] font-mono border ${isLight ? 'bg-sky-50 border-sky-200' : 'bg-slate-800/80 border-white/10'}`}>
                  <span class={`font-semibold ${isLight ? 'text-sky-700' : 'text-sky-300'}`}>{filtroStats.tabla}: {filtroStats.total} → {filtroStats.filtradas}</span>
                  <div class={`w-16 h-1.5 rounded-full overflow-hidden ${isLight ? 'bg-sky-100' : 'bg-slate-950'}`}>
                    <div class="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-300" style={{ width: `${Math.min(100, Math.round((filtroStats.filtradas / Math.max(1, filtroStats.total)) * 100))}%` }} />
                  </div>
                </div>
              )}
              {tabDerecha === 'bd' && (
                <select value={tablaPreview} onChange={(e) => setTablaPreview(e.target.value)} class={`text-[11px] rounded px-2 py-0.5 mb-1 border ${isLight ? 'bg-white border-black/10 text-neutral-800' : 'bg-slate-800 text-slate-200 border-white/10'}`}>
                  {bdActual.esquema_er.tablas.map((t) => <option key={t.nombre} value={t.nombre}>{t.nombre}</option>)}
                </select>
              )}
            </div>

            <div class="flex-1 overflow-auto p-2">
              {tabDerecha === 'resultados' ? (
                resultado?.columnas?.length ? (
                  <table class="w-full text-left border-collapse font-mono text-[11px]">
                    <thead>
                      <tr class={`border-b ${isLight ? 'border-neutral-200 text-neutral-500' : 'border-white/15 text-slate-400'}`}>
                        {resultado.columnas.map((c) => <th key={c} class="py-1 pr-3">{c}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {resultado.filas.map((row, idx) => (
                        <tr key={idx} class={`border-b ${isLight ? 'border-neutral-100 hover:bg-neutral-50' : 'border-white/5 hover:bg-white/5'}`}>
                          {row.map((val, j) => (
                            <td key={j} class={`py-1 pr-3 ${isLight ? 'text-neutral-700' : 'text-slate-200'}`}>
                              {val === null ? <span class={isLight ? 'text-neutral-400' : 'text-slate-500'}>{'<NULL>'}</span> : String(val)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : <p class={`text-xs ${textSecondary}`}>Ejecuta una consulta para ver los resultados aquí.</p>
              ) : (
                <table class="w-full text-left border-collapse font-mono text-[11px]">
                  <thead>
                    <tr class={`border-b ${isLight ? 'border-neutral-200 text-neutral-500' : 'border-white/15 text-slate-400'}`}>
                      {previewData.columns.map((c) => <th key={c} class="py-1 pr-3">{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {previewData.values.map((row, idx) => (
                      <tr key={idx} class={`border-b ${isLight ? 'border-neutral-100' : 'border-white/5'}`}>
                        {row.map((val, j) => (
                          <td key={j} class={`py-1 pr-3 ${isLight ? 'text-neutral-700' : 'text-slate-300'}`}>
                            {val === null ? <span class={isLight ? 'text-neutral-400' : 'text-slate-500'}>{'<NULL>'}</span> : String(val)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ────── TutorDuolingo flotante ────── */}
      <TutorDuolingo
        estadoVisual={tutorMsg.estadoVisual}
        mensaje={tutorMsg.mensaje}
        ejemploGuiado={tutorMsg.ejemploGuiado}
        plantilla={tutorMsg.plantilla}
        onPedirPista={pedirPista}
        onVerExplicacion={verExplicacion}
        onUsarPlantilla={(pl) => {
          setSql(pl);
          editorRef.current?.focus?.();
          setBannerFeedback(null);
        }}
        puedePlantilla={erroresConsecutivos >= 2 && !!bloque.plantilla}
        scenario={scenario}
        posicion="bottom-right"
        idleMs={25000}
      />

      {/* ────── Banner inferior de feedback estilo Duolingo ────── */}
      {bannerFeedback && (
        <div class="fixed inset-x-0 bottom-0 z-[55] px-3 pb-3 pointer-events-none duo-banner-in">
          <div class="max-w-2xl mx-auto pointer-events-auto">
            {bannerFeedback.tipo === 'exito' ? (
              <SuccessBanner
                detalle={bannerFeedback}
                onContinue={siguienteEjercicio}
                isLight={isLight}
                showConfetti={bannerFeedback.completoBloque}
              />
            ) : (
              <FailBanner
                detalle={bannerFeedback}
                onRetry={() => {
                  setBannerFeedback(null);
                  editorRef.current?.focus?.();
                }}
                onHint={pedirPista}
                isLight={isLight}
              />
            )}
          </div>
        </div>
      )}

      {explainerOpen && (
        <SqlExplainerModal tag={bloque.clausula_tag} onClose={() => setExplainerOpen(false)} />
      )}
    </div>
  );
}