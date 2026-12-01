import { useState, useEffect, useRef, useMemo, useCallback } from 'preact/hooks';
import { hablarFemenino } from '../../tutor/vozFemenina.js';

/* ─────────────────────────────────────────────────────────────────────
 * Byte · Tutor Duolingo
 * Personaje SVG flotante, interactivo, con personalidad propia.
 * ─ Estados visuales: idle · pensando · hablando · celebrando · pista · ejemplo · plantilla
 * ─ Se mantiene en una esquina flotante del área de práctica.
 * ─ Al hacer clic, despliega su burbuja con acciones: 🔊 🐢 💡 🎬 📌
 * ─ Proactivo: a los 25 s sin mensaje nuevo, da un saltito y sugiere ayuda.
 * ─ Sin librerías nuevas, 0 assets externos.
 * ───────────────────────────────────────────────────────────────────── */

const EXPRESIONES = {
  idle: {
    eyeShape: 'normal',
    brow: 'neutral',
    mouth: 'smile-small',
    headTilt: 0,
    armL: -18,
    armR: 18,
    bg: '#e8f2ff',
    accent: '#0a84ff',
  },
  pensando: {
    eyeShape: 'focused',
    brow: 'raised',
    mouth: 'line',
    headTilt: -4,
    armL: -32,
    armR: 32,
    bg: '#e8f2ff',
    accent: '#0a84ff',
  },
  hablando: {
    eyeShape: 'normal',
    brow: 'neutral',
    mouth: 'talk',
    headTilt: 0,
    armL: -22,
    armR: 22,
    bg: '#e8f2ff',
    accent: '#0a84ff',
  },
  celebrando: {
    eyeShape: 'happy',
    brow: 'neutral',
    mouth: 'smile-big',
    headTilt: 0,
    armL: -75,
    armR: 75,
    bg: '#e5f7ec',
    accent: '#167a3a',
  },
  pista: {
    eyeShape: 'curious',
    brow: 'raised',
    mouth: 'oh',
    headTilt: -6,
    armL: -35,
    armR: 12,
    bg: '#fff6d8',
    accent: '#f0a800',
  },
  ejemplo: {
    eyeShape: 'normal',
    brow: 'neutral',
    mouth: 'talk',
    headTilt: 4,
    armL: -10,
    armR: -55,
    bg: '#ffe7c9',
    accent: '#d97706',
  },
  plantilla: {
    eyeShape: 'focused',
    brow: 'neutral',
    mouth: 'line',
    headTilt: 0,
    armL: -30,
    armR: 30,
    bg: '#fff6d8',
    accent: '#d97706',
  },
};

/* Mapear los valores que ya emite `tutorRL.js` a los estados de Byte */
function normalizarEstado(v) {
  const s = String(v || '').toLowerCase();
  if (s === 'exito' || s === 'celebrating' || s === 'celebrando') return 'celebrando';
  if (s === 'pista' || s === 'hint') return 'pista';
  if (s === 'ejemplo' || s === 'example') return 'ejemplo';
  if (s === 'plantilla' || s === 'template') return 'plantilla';
  if (s === 'esperando' || s === 'idle' || s === '') return 'idle';
  return 'idle';
}

/* ─────────── Sub-render del rostro ─────────── */
function Ojos({ expr, blink, talking }) {
  // Si está hablando, un ojo normal y ligero cambio cada 300 ms lo hace "vivo".
  if (expr.eyeShape === 'happy') {
    return (
      <g>
        <path d="M 26 40 Q 30 36 34 40" stroke="#1d1d1f" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M 46 40 Q 50 36 54 40" stroke="#1d1d1f" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      </g>
    );
  }
  if (expr.eyeShape === 'focused') {
    return (
      <g>
        <ellipse cx="30" cy="42" rx="3.2" ry="2.4" fill="#1d1d1f" />
        <ellipse cx="50" cy="42" rx="3.2" ry="2.4" fill="#1d1d1f" />
      </g>
    );
  }
  if (expr.eyeShape === 'curious') {
    return (
      <g>
        <circle cx="30" cy="41" r="4.5" fill="#fff" stroke="#1d1d1f" strokeWidth="1.6" />
        <circle cx="30" cy="41" r="2.2" fill="#1d1d1f" />
        <circle cx="50" cy="41" r="4" fill="#fff" stroke="#1d1d1f" strokeWidth="1.6" />
        <circle cx="50" cy="41" r="2" fill="#1d1d1f" />
      </g>
    );
  }
  // normal · con parpadeo cada 4 s
  const scaleY = blink ? 0.08 : 1;
  return (
    <g>
      <g transform={`translate(0, ${41 - 4}) scale(1, ${scaleY}) translate(0, ${-(41 - 4)})`}>
        <circle cx="30" cy="41" r="4" fill="#fff" stroke="#1d1d1f" strokeWidth="1.6" />
        <circle cx="30" cy="41" r="2" fill="#1d1d1f" />
        <circle cx="50" cy="41" r="4" fill="#fff" stroke="#1d1d1f" strokeWidth="1.6" />
        <circle cx="50" cy="41" r="2" fill="#1d1d1f" />
      </g>
      {!blink && (
        <>
          <circle cx="31.5" cy="39.5" r="0.9" fill="#fff" />
          <circle cx="51.5" cy="39.5" r="0.9" fill="#fff" />
        </>
      )}
      {talking && <circle cx="30" cy="41" r="0.5" fill="#fff" opacity="0.8" />}
    </g>
  );
}

function Ceja({ expr }) {
  if (expr.brow === 'raised') {
    return (
      <g>
        <path d="M 24 32 Q 30 29 36 31" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" fill="none" />
        <path d="M 44 33 Q 50 32 56 34" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      </g>
    );
  }
  return (
    <g>
      <path d="M 24 33 Q 30 31 36 33" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M 44 33 Q 50 31 56 33" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </g>
  );
}

function Boca({ expr, talkingMouth }) {
  // talkingMouth = alterna 0/1 mientras se habla (sync con speech)
  if (expr.mouth === 'talk') {
    const open = talkingMouth ? 1 : 0;
    return open ? (
      <ellipse cx="40" cy="53" rx="4" ry="3.6" fill="#1d1d1f" />
    ) : (
      <ellipse cx="40" cy="53" rx="4" ry="1.6" fill="#1d1d1f" />
    );
  }
  if (expr.mouth === 'smile-big') {
    return <path d="M 33 52 Q 40 58 47 52" stroke="#1d1d1f" strokeWidth="2.2" strokeLinecap="round" fill="#ff9fa8" />;
  }
  if (expr.mouth === 'oh') {
    return <ellipse cx="40" cy="53" rx="3" ry="3.8" fill="#1d1d1f" />;
  }
  if (expr.mouth === 'line') {
    return <path d="M 35 53 Q 40 53 45 53" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" fill="none" />;
  }
  return <path d="M 35 52 Q 40 55 45 52" stroke="#1d1d1f" strokeWidth="1.8" strokeLinecap="round" fill="none" />;
}

function Mascota({ expr, blink, talkingMouth, showBulb, jumping, wiggling }) {
  const cls = ['w-16 h-20 shrink-0', 'duo-breathe'];
  if (jumping) cls.push('duo-bot-jump');
  if (wiggling) cls.push('duo-bot-wiggle');

  return (
    <svg viewBox="0 0 80 96" class={cls.join(' ')} aria-hidden="true">
      {/* Sombra */}
      <ellipse cx="40" cy="92" rx="20" ry="3" fill="rgba(0,0,0,0.08)" />

      {/* Bombilla si está en pista */}
      {showBulb && (
        <g class="duo-bulb-pop">
          <circle cx="70" cy="18" r="7" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.4" />
          <path d="M 67.5 22 Q 70 16 72.5 22" stroke="#f59e0b" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          <line x1="68.5" y1="24.5" x2="71.5" y2="24.5" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round" />
          <line x1="69.5" y1="26.4" x2="70.5" y2="26.4" stroke="#f59e0b" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="70" cy="14" r="1" fill="#fde68a" />
          <line x1="65" y1="12" x2="63" y2="10" stroke="#fbbf24" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="70" y1="11" x2="70" y2="8.5" stroke="#fbbf24" strokeWidth="1.4" strokeLinecap="round" />
          <line x1="75" y1="12" x2="77" y2="10" stroke="#fbbf24" strokeWidth="1.4" strokeLinecap="round" />
        </g>
      )}

      {/* Cuerpo */}
      <ellipse cx="40" cy="72" rx="18" ry="16" fill={expr.accent} opacity="0.16" />
      <ellipse cx="40" cy="72" rx="16" ry="14" fill={expr.accent} />
      <ellipse cx="32" cy="88" rx="4" ry="2.4" fill="#c46a00" />
      <ellipse cx="48" cy="88" rx="4" ry="2.4" fill="#c46a00" />

      {/* Cabeza */}
      <g transform={`rotate(${expr.headTilt}, 40, 50)`}>
        <circle cx="40" cy="42" r="22" fill={expr.bg} stroke={expr.accent} strokeWidth="1.6" />
        <ellipse cx="26" cy="48" rx="3" ry="2" fill={expr.accent} opacity="0.28" />
        <ellipse cx="54" cy="48" rx="3" ry="2" fill={expr.accent} opacity="0.28" />
        <path d="M 22 26 Q 26 20 30 26" stroke={expr.accent} strokeWidth="2" strokeLinecap="round" fill="none" />
        <path d="M 50 26 Q 54 20 58 26" stroke={expr.accent} strokeWidth="2" strokeLinecap="round" fill="none" />
        <Ceja expr={expr} />
        <Ojos expr={expr} blink={blink} talking={expr.mouth === 'talk'} />
        <Boca expr={expr} talkingMouth={talkingMouth} />
      </g>

      {/* Brazos */}
      <path
        d={`M 22 70 Q 16 ${70 + expr.armL * 0.3} 20 ${72 + expr.armL * 0.2}`}
        stroke={expr.accent}
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={`M 58 70 Q 64 ${70 + expr.armR * 0.3} 60 ${72 + expr.armR * 0.2}`}
        stroke={expr.accent}
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />

      {/* Mini teclado SQL en el pecho */}
      <rect x="34" y="72" width="12" height="6" rx="1.4" fill="#1d1d1f" opacity="0.75" />
      <text
        x="40"
        y="77.4"
        textAnchor="middle"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        fontSize="3.4"
        fill="#7ed957"
        fontWeight="700"
      >
        SQL
      </text>
    </svg>
  );
}

/* Chispas SVG que giran alrededor del bot */
function Sparkles({ items }) {
  return (
    <>
      {items.map((s) => (
        <svg
          key={s.id}
          class="duo-sparkle"
          viewBox="0 0 24 24"
          fill="currentColor"
          style={{
            left: '50%',
            top: '30%',
            '--dx': `${s.dx}px`,
            '--dy': `${s.dy}px`,
            '--delay': `${s.delay}ms`,
          }}
          aria-hidden="true"
        >
          <path d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z" />
        </svg>
      ))}
    </>
  );
}

/* ─────────── Web Speech API helpers ─────────── */
function hablar(texto, rate = 1.02, { onStart, onBoundary, onEnd } = {}) {
  if (!texto || typeof window === 'undefined' || !window.speechSynthesis) return null;
  hablarFemenino(texto, {
    lento: rate < 0.9,
    onStart: () => {
      onStart?.();
      onBoundary?.();
    },
    onEnd: () => onEnd?.(),
  });
  return true;
}

/* ─────────────────────────────────────────────────────────────────
 * Componente público
 * ───────────────────────────────────────────────────────────────── */
export default function TutorDuolingo({
  estadoVisual = 'idle',
  mensaje = '',
  ejemploGuiado = null,
  plantilla = null,
  // Acciones opcionales (la burbuja las muestra si existen)
  onPedirPista,
  onVerExplicacion,
  onUsarPlantilla,
  // Config
  scenario = 1,
  nombre = 'Byte',
  posicion = 'bottom-right', // 'bottom-right' | 'bottom-left'
  puedePlantilla = false,
  idleMs = 25000,
  compacto = false,
}) {
  const isLight = scenario === 1;
  const estadoNorm = normalizarEstado(estadoVisual);
  const expr = EXPRESIONES[estadoNorm] || EXPRESIONES.idle;

  const [abierto, setAbierto] = useState(false);
  const [hablando, setHablando] = useState(false);
  const [rateActual, setRateActual] = useState(1.02);
  const [talkingMouth, setTalkingMouth] = useState(false);
  const [blink, setBlink] = useState(false);
  const [sparkles, setSparkles] = useState([]);
  const [jumping, setJumping] = useState(false);
  const [proactivo, setProactivo] = useState(false);

  const utterRef = useRef(null);
  const idleTimerRef = useRef(null);
  const mouthTimerRef = useRef(null);
  const lastMensajeRef = useRef(mensaje);

  /* Parpadeo cada 4 s (salvo que esté hablando) */
  useEffect(() => {
    if (hablando) return;
    const id = setInterval(() => {
      setBlink(true);
      setTimeout(() => setBlink(false), 160);
    }, 4000 + Math.random() * 1500);
    return () => clearInterval(id);
  }, [hablando]);

  /* Boca animada mientras habla */
  useEffect(() => {
    if (!hablando) {
      if (mouthTimerRef.current) clearInterval(mouthTimerRef.current);
      setTalkingMouth(false);
      return;
    }
    mouthTimerRef.current = setInterval(() => setTalkingMouth((p) => !p), 130);
    return () => {
      if (mouthTimerRef.current) clearInterval(mouthTimerRef.current);
    };
  }, [hablando]);

  /* Celebración: salto + chispas */
  useEffect(() => {
    if (estadoNorm !== 'celebrando') return;
    setJumping(true);
    const jumpOff = setTimeout(() => setJumping(false), 600);

    const N = 8;
    const arr = [];
    for (let i = 0; i < N; i++) {
      const ang = (i / N) * Math.PI * 2 + Math.random() * 0.3;
      const dist = 22 + Math.random() * 20;
      arr.push({
        id: Date.now() + i,
        dx: Math.cos(ang) * dist,
        dy: Math.sin(ang) * dist - 10,
        delay: Math.random() * 120,
      });
    }
    setSparkles(arr);
    const cleanOff = setTimeout(() => setSparkles([]), 1200);
    return () => {
      clearTimeout(jumpOff);
      clearTimeout(cleanOff);
    };
  }, [estadoNorm]);

  /* Temporizador proactivo (25 s sin cambio de mensaje) */
  useEffect(() => {
    setProactivo(false);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);

    // Sólo si hay mensaje inicial o el bot está cerrado
    if (!abierto) {
      idleTimerRef.current = setTimeout(() => {
        setProactivo(true);
        // Saltito breve de "oye, estoy aquí"
        setJumping(true);
        setTimeout(() => setJumping(false), 500);
      }, idleMs);
    }
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [mensaje, abierto, idleMs]);

  /* Reset al cambiar el mensaje */
  useEffect(() => {
    if (mensaje !== lastMensajeRef.current) {
      lastMensajeRef.current = mensaje;
      setProactivo(false);
    }
  }, [mensaje]);

  /* Cancelar voz al desmontar */
  useEffect(() => {
    return () => {
      try { window.speechSynthesis?.cancel?.(); } catch { /* ignore */ }
      if (mouthTimerRef.current) clearInterval(mouthTimerRef.current);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, []);

  /* Texto que se lee en voz alta */
  const textoParaVoz = useMemo(() => {
    const partes = [mensaje];
    if (estadoNorm === 'ejemplo' && ejemploGuiado) partes.push(`Ejemplo: ${ejemploGuiado}`);
    if (estadoNorm === 'plantilla' && plantilla) partes.push(`Plantilla: ${plantilla}`);
    return partes.filter(Boolean).join('. ');
  }, [mensaje, ejemploGuiado, plantilla, estadoNorm]);

  const detenerVoz = useCallback(() => {
    try { window.speechSynthesis?.cancel?.(); } catch { /* ignore */ }
    setHablando(false);
    setTalkingMouth(false);
    utterRef.current = null;
  }, []);

  const decir = useCallback(
    (rate) => {
      if (hablando) {
        detenerVoz();
        return;
      }
      setRateActual(rate);
      utterRef.current = hablar(textoParaVoz, rate, {
        onStart: () => setHablando(true),
        onBoundary: () => setTalkingMouth((p) => !p),
        onEnd: () => {
          setHablando(false);
          setTalkingMouth(false);
        },
      });
      if (!utterRef.current) {
        // Fallback si no hay speechSynthesis: al menos mostrar "hablando" 1 s
        setHablando(true);
        setTimeout(() => setHablando(false), 1200);
      }
    },
    [textoParaVoz, hablando, detenerVoz]
  );

  const toggleAbierto = () => {
    window.fx?.play?.('tecla');
    setAbierto((v) => !v);
    setProactivo(false);
  };

  const acciones = [
    {
      id: 'escuchar',
      icon: hablando && rateActual === 1.02 ? '⏸' : '🔊',
      label: hablando && rateActual === 1.02 ? 'Detener' : 'Escuchar',
      onClick: () => decir(1.02),
      visible: true,
    },
    {
      id: 'lento',
      icon: '🐢',
      label: 'Lento',
      onClick: () => decir(0.72),
      visible: true,
    },
    {
      id: 'pista',
      icon: '💡',
      label: 'Dame una pista',
      onClick: () => {
        window.fx?.play?.('tecla');
        onPedirPista?.();
      },
      visible: !!onPedirPista,
    },
    {
      id: 'explicar',
      icon: '🎬',
      label: 'Ver explicación',
      onClick: () => {
        window.fx?.play?.('tecla');
        onVerExplicacion?.();
      },
      visible: !!onVerExplicacion,
    },
    {
      id: 'plantilla',
      icon: '📌',
      label: 'Usar plantilla',
      onClick: () => {
        if (!plantilla) return;
        window.fx?.play?.('tecla');
        onUsarPlantilla?.(plantilla);
        setAbierto(false);
      },
      visible: puedePlantilla && !!plantilla && !!onUsarPlantilla,
    },
  ].filter((a) => a.visible);

  /* Estilos por tema */
  const chipBtn = isLight
    ? 'bg-neutral-100 hover:bg-neutral-200 text-neutral-800 border border-neutral-200'
    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/90 border border-white/[0.14]';

  const bubbleCls = isLight
    ? 'bg-white border-2 border-neutral-200 text-neutral-800 shadow-[0_12px_32px_-10px_rgba(0,0,0,0.28)]'
    : 'bg-[#1e1e22] border border-white/[0.14] text-slate-100 shadow-[0_16px_40px_rgba(0,0,0,0.5)]';

  const nameCls = isLight ? 'text-neutral-500' : 'text-white/55';
  const msgCls = isLight ? 'text-neutral-800' : 'text-slate-200';
  const preCls = isLight
    ? 'bg-[#1e1e22] text-emerald-300 border border-black/40'
    : 'bg-black/50 text-amber-200 border border-white/[0.08]';

  /* ¿Alineamos a la izquierda o a la derecha? */
  const isRight = posicion !== 'bottom-left';
  const wrapperPos = isRight
    ? 'absolute bottom-3 right-3 z-30'
    : 'absolute bottom-3 left-3 z-30';
  const bubbleSide = isRight ? 'right-0' : 'left-0';
  const bubbleTailPos = isRight ? 'right-4' : 'left-4';

  return (
    <div class={`${wrapperPos} select-none`} aria-live="polite">
      {/* Burbuja principal */}
      {abierto && (
        <div
          class={`absolute bottom-[80px] ${bubbleSide} w-[300px] max-w-[86vw] rounded-2xl px-3.5 py-3 duo-bubble-pop ${bubbleCls}`}
          role="dialog"
          aria-label={`Burbuja del tutor ${nombre}`}
        >
          {/* Cola */}
          <span
            class={`absolute -bottom-1.5 ${bubbleTailPos} w-3 h-3 rotate-45 ${
              isLight ? 'bg-white border-r border-b border-neutral-200' : 'bg-[#1e1e22] border-r border-b border-white/[0.14]'
            }`}
            aria-hidden="true"
          />

          <div class="flex items-center justify-between gap-2 mb-1.5">
            <p class={`text-[11px] font-semibold uppercase tracking-wider ${nameCls}`}>
              {nombre} · Tutor
            </p>
            <button
              type="button"
              onClick={toggleAbierto}
              class={`w-6 h-6 rounded-full flex items-center justify-center text-[12px] transition-colors ${chipBtn}`}
              title="Cerrar burbuja"
              aria-label="Cerrar burbuja del tutor"
            >
              ✕
            </button>
          </div>

          <p class={`text-[13px] leading-relaxed ${msgCls}`}>{mensaje}</p>

          {estadoNorm === 'ejemplo' && ejemploGuiado && (
            <pre class={`mt-2 p-2.5 rounded-lg font-mono text-[11.5px] leading-relaxed overflow-x-auto ${preCls}`}>
{ejemploGuiado}
            </pre>
          )}
          {estadoNorm === 'plantilla' && plantilla && (
            <pre class={`mt-2 p-2.5 rounded-lg font-mono text-[11.5px] leading-relaxed overflow-x-auto ${preCls}`}>
{plantilla}
            </pre>
          )}

          {/* Botones de acción */}
          <div class="mt-2.5 grid grid-cols-2 gap-1.5">
            {acciones.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={a.onClick}
                class={`flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-[11.5px] font-medium transition-colors duo-btn-3d ${chipBtn} ${
                  a.id === 'plantilla' ? 'col-span-2' : ''
                }`}
              >
                <span class="text-sm leading-none">{a.icon}</span>
                <span class="truncate">{a.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Micro-burbuja proactiva */}
      {!abierto && proactivo && (
        <button
          type="button"
          onClick={toggleAbierto}
          class={`absolute bottom-[78px] ${bubbleSide} max-w-[240px] rounded-xl px-3 py-2 text-left text-[11.5px] font-medium leading-snug duo-bubble-nudge ${
            isLight
              ? 'bg-amber-50 border-2 border-amber-300 text-amber-900 shadow-[0_10px_24px_-8px_rgba(245,158,11,0.4)]'
              : 'bg-amber-500/15 border border-amber-400/40 text-amber-100 shadow-lg'
          }`}
        >
          ¿Te trabaste con esta cláusula? Hazme clic y te ayudo 👇
        </button>
      )}

      {/* Personaje */}
      <button
        type="button"
        onClick={toggleAbierto}
        class={`relative flex items-end justify-end rounded-full transition-transform focus:outline-none ${
          compacto ? 'p-0' : 'p-1'
        } ${abierto ? 'ring-2 ring-emerald-400/40' : ''}`}
        aria-label={abierto ? 'Cerrar ayuda del tutor' : 'Abrir ayuda del tutor'}
        title={`${nombre} · clic para ${abierto ? 'cerrar' : 'hablar'}`}
      >
        <Sparkles items={sparkles} />
        <Mascota
          expr={expr}
          blink={blink}
          talkingMouth={talkingMouth}
          showBulb={estadoNorm === 'pista'}
          jumping={jumping}
          wiggling={estadoNorm === 'pensando'}
        />
        {/* Puntito de "estoy aquí" cuando habla */}
        {hablando && (
          <span class="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        )}
        {!hablando && !abierto && proactivo && (
          <span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
        )}
      </button>
    </div>
  );
}