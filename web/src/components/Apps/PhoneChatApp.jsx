import { useState, useEffect, useRef, useMemo } from 'preact/hooks';
import nivel1 from '../../../../content/nivel1.json';

const CHAT_SYNC_KEY = 'campusos_chat_v1';

/* Iconos SVG inline del iPhone */
const SignalIcon = () => (
  <svg viewBox="0 0 20 12" class="w-4 h-3 fill-current" aria-hidden="true">
    <path d="M1 9h2v3H1zM5 7h2v5H5zM9 4h2v8H9zM13 1h2v11h-2z" />
  </svg>
);
const WifiIcon = () => (
  <svg viewBox="0 0 20 15" class="w-4 h-3 fill-current" aria-hidden="true">
    <path d="M10 3c-3 0-6 1-8 3l1 1c2-2 4-2.5 7-2.5s5 .5 7 2.5l1-1c-2-2-5-3-8-3zm0 4c-2 0-4 .7-5 2l1 1c1-1 2.5-1.5 4-1.5s3 .5 4 1.5l1-1c-1-1.3-3-2-5-2zm0 4c-1 0-1.8.3-2.5 1l1 1c.4-.4 1-.6 1.5-.6s1.1.2 1.5.6l1-1c-.7-.7-1.5-1-2.5-1z" />
  </svg>
);
const BatteryIcon = () => (
  <svg viewBox="0 0 28 12" class="w-6 h-3" aria-hidden="true">
    <rect x="0.5" y="0.5" width="23" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1" />
    <rect x="2" y="2" width="19" height="8" rx="1.5" fill="currentColor" />
    <rect x="25" y="4" width="2" height="4" rx="0.5" fill="currentColor" opacity="0.5" />
  </svg>
);

function leerChatSync() {
  try { return JSON.parse(localStorage.getItem(CHAT_SYNC_KEY) || '{}'); } catch { return {}; }
}
function guardarChatSync(patch) {
  try {
    const prev = leerChatSync();
    localStorage.setItem(CHAT_SYNC_KEY, JSON.stringify({ ...prev, ...patch }));
    window.dispatchEvent(new CustomEvent('nexus:chat-sync'));
  } catch { /* ignore */ }
}

function leerProgresoGuardado() {
  try {
    const raw = localStorage.getItem('campusos_tutor_rl_v1');
    if (!raw) return 0;
    return JSON.parse(raw).completados?.length || 0;
  } catch { return 0; }
}

function leerChatExtras() {
  try {
    const raw = localStorage.getItem('campusos_chat_extras_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/* ─── Reacciones por bloque completado ──────────────────────
 * Se activan automáticamente cuando el jugador termina ese bloque
 * (progreso = completados.length). Los respuestas se guardan. */
const REACCIONES_BLOQUE = {
  1: {
    de: 'Diego',
    texto: 'Ya acabé Fundamentos, ¿cómo les va?',
    opciones: [
      {
        id: 'b1_ok',
        texto: '¡Ya lo pasé! Voy por WHERE',
        respuesta: [
          { de: 'Diego', texto: '¡Genial! A por el WHERE 🚀' },
          { de: 'Valeria', texto: 'Este va más rápido que yo 😅' },
        ],
      },
      {
        id: 'b1_hard',
        texto: 'Me costó un poco, no recuerdo bien la sintaxis',
        respuesta: [
          { de: 'Valeria', texto: 'Revisa tus Apuntes 📒 o abre 🎬 Ver explicación en la práctica' },
        ],
      },
    ],
  },
  2: {
    de: 'Valeria',
    texto: 'WHERE y sus operadores, ¿listos?',
    opciones: [
      {
        id: 'b2_ok',
        texto: 'Sí, fácil con los operadores',
        respuesta: [
          { de: 'Docente — Aula virtual', texto: 'Bien. Recuerden: = para textos, > < para números.' },
        ],
      },
      {
        id: 'b2_hard',
        texto: 'Se me confunde = con LIKE',
        respuesta: [
          { de: 'Valeria', texto: '= es exacto, LIKE usa % para patrones 🔍' },
        ],
      },
    ],
  },
  3: {
    de: 'Diego',
    texto: 'BETWEEN + LIKE + IN… eso sí estuvo peliagudo',
    opciones: [
      {
        id: 'b3_ok',
        texto: 'Le agarré la lógica, buen combo',
        respuesta: [{ de: 'Diego', texto: 'Ese combo enseña un montón 🔥' }],
      },
      {
        id: 'b3_hard',
        texto: 'Me enredé con paréntesis y comillas',
        respuesta: [{ de: 'Valeria', texto: 'Ojo: textos con comillas simples, listas con paréntesis' }],
      },
    ],
  },
  4: {
    de: 'Valeria',
    texto: 'DISTINCT y ORDER BY, ¿ya dominados?',
    opciones: [
      {
        id: 'b4_ok',
        texto: 'Sí, ya se siente automático',
        respuesta: [{ de: 'Docente — Aula virtual', texto: 'Listos para el reto integrador.' }],
      },
      {
        id: 'b4_hard',
        texto: 'Aún dudo si DISTINCT va con varias columnas',
        respuesta: [{ de: 'Valeria', texto: 'DISTINCT aplica a la combinación de todas las columnas elegidas 😉' }],
      },
    ],
  },
};

export default function PhoneChatApp({ scenario = 1 }) {
  const { celular_inicio, celular_cierre } = nivel1;

  const sync = useMemo(() => leerChatSync(), []);
  const [elegida, setElegida] = useState(() => sync.elegida || null);
  const [cierreElegida, setCierreElegida] = useState(() => sync.cierreElegida || null);
  const [respuestasBloque, setRespuestasBloque] = useState(() => sync.respuestasBloque || {});
  const [progreso, setProgreso] = useState(leerProgresoGuardado);
  const [extras, setExtras] = useState(leerChatExtras);
  const [vibrating, setVibrating] = useState(false);
  const [notifFlash, setNotifFlash] = useState(false);
  const [now, setNow] = useState(() => new Date());

  const prevFirmaRef = useRef(null);
  const vibTimerRef = useRef(null);
  const notifTimerRef = useRef(null);

  /* Reloj del status bar */
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  const hora = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', hour12: false });

  /* Sincronización externa */
  useEffect(() => {
    const onSync = () => {
      const s = leerChatSync();
      if (s.elegida !== undefined) setElegida(s.elegida);
      if (s.cierreElegida !== undefined) setCierreElegida(s.cierreElegida);
      if (s.respuestasBloque) setRespuestasBloque(s.respuestasBloque);
    };
    window.addEventListener('nexus:chat-sync', onSync);
    return () => window.removeEventListener('nexus:chat-sync', onSync);
  }, []);

  useEffect(() => {
    const syncProgreso = () => setProgreso(leerProgresoGuardado());
    const onCampusChatMsg = () => setExtras(leerChatExtras());
    const onStorage = (e) => {
      if (!e.key || e.key === 'campusos_tutor_rl_v1') syncProgreso();
      if (!e.key || e.key === 'campusos_chat_extras_v1') setExtras(leerChatExtras());
    };
    window.addEventListener('nexus:mision-resuelta', syncProgreso);
    window.addEventListener('nexus:campus-chat-msg', onCampusChatMsg);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('nexus:mision-resuelta', syncProgreso);
      window.removeEventListener('nexus:campus-chat-msg', onCampusChatMsg);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  /* Vibración + ring cuando aparece mensaje nuevo */
  const vibrar = () => {
    window.fx?.play?.('ring');
    setVibrating(true);
    setNotifFlash(true);
    if (vibTimerRef.current) clearTimeout(vibTimerRef.current);
    if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    vibTimerRef.current = setTimeout(() => setVibrating(false), 600);
    notifTimerRef.current = setTimeout(() => setNotifFlash(false), 1400);
  };

  /* Firma de "estado de mensajes" para detectar cuándo llega uno nuevo */
  const firmaMensajes = useMemo(() => {
    let s = '';
    if (elegida) s += `e:${elegida}|`;
    if (cierreElegida) s += `c:${cierreElegida}|`;
    Object.entries(respuestasBloque).forEach(([k, v]) => { s += `r${k}:${v}|`; });
    s += `x:${extras.length}|p:${progreso}`;
    return s;
  }, [elegida, cierreElegida, respuestasBloque, extras.length, progreso]);

  useEffect(() => {
    if (prevFirmaRef.current !== null && prevFirmaRef.current !== firmaMensajes) {
      vibrar();
    }
    prevFirmaRef.current = firmaMensajes;
  }, [firmaMensajes]);

  useEffect(() => {
    return () => {
      if (vibTimerRef.current) clearTimeout(vibTimerRef.current);
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    };
  }, []);

  /* Guardar elecciones */
  const guardarElegida = (id) => {
    setElegida(id);
    guardarChatSync({ elegida: id });
  };
  const guardarCierre = (id) => {
    setCierreElegida(id);
    guardarChatSync({ cierreElegida: id });
  };
  const guardarRespuestaBloque = (bloqueNum, opcionId) => {
    const next = { ...respuestasBloque, [bloqueNum]: opcionId };
    setRespuestasBloque(next);
    guardarChatSync({ respuestasBloque: next });
  };

  const opcionSeleccionada = celular_inicio.opciones.find((o) => o.id === elegida);
  const cierreSeleccionado = celular_cierre.opciones.find((o) => o.id === cierreElegida);

  /* Reacciones por bloque: mostramos si el bloque está completo (progreso >= N) */
  const reaccionesVisibles = useMemo(() => {
    const arr = [];
    for (let n = 1; n <= 4; n++) {
      if (progreso >= n && REACCIONES_BLOQUE[n]) {
        arr.push({ num: n, ...REACCIONES_BLOQUE[n] });
      }
    }
    return arr;
  }, [progreso]);

  /* ─── Burbuja estilo WhatsApp ─── */
  const BurbujaOtros = ({ autor, texto, hora: h, docente }) => (
    <div class="max-w-[85%] mb-1.5">
      <div
        class={`px-3 py-2 rounded-2xl rounded-tl-sm text-[13px] leading-snug relative ${
          docente
            ? 'bg-amber-500/15 border border-amber-500/35 text-amber-50'
            : 'bg-[#202c33] text-[#e9edef]'
        }`}
      >
        {docente && (
          <span class="absolute -top-2 left-2 text-[10px] font-semibold text-amber-300 bg-[#0b141a] px-1.5 rounded">
            🔔 Docente
          </span>
        )}
        <p class="text-[11px] font-semibold text-emerald-400 mb-0.5">{autor}</p>
        <p>{texto}</p>
        {h && <span class="block text-[10px] text-white/40 mt-0.5 text-right">{h}</span>}
      </div>
    </div>
  );

  const BurbujaPropia = ({ texto }) => (
    <div class="max-w-[85%] ml-auto mb-1.5">
      <div class="px-3 py-2 rounded-2xl rounded-tr-sm text-[13px] leading-snug bg-[#005c4b] text-white">
        {texto}
        <svg viewBox="0 0 16 11" class="inline-block w-3 h-2 ml-1 text-[#53bdeb]" fill="currentColor" aria-hidden="true">
          <path d="M11.071.653l.353.334-.707 1.207L8.09 4.86 6.383 3.152 3.62 5.914 2.707 5l3.676-3.676L8.09 3.03l1.207-1.207.353-.353 1.42.183z" />
        </svg>
      </div>
    </div>
  );

  const ChipOpcion = ({ onClick, children }) => (
    <button
      onClick={onClick}
      class="w-full text-left px-3 py-2 rounded-xl bg-[#005c4b]/70 hover:bg-[#005c4b] border border-emerald-500/40 text-[12px] text-white mb-1 duo-btn-3d border-b-4 border-[#00463a]"
    >
      {children}
    </button>
  );

  /* ─── Contador total de mensajes visibles (para mostrar badge) ─── */
  const totalMsgs =
    celular_inicio.mensajes_iniciales.length +
    (elegida ? 1 + (opcionSeleccionada?.respuesta.length || 0) : 0) +
    reaccionesVisibles.length +
    extras.length +
    (progreso >= 5 && cierreElegida ? 1 + (cierreSeleccionado?.respuestas.length || 0) : 0);

  return (
    <div class="w-full h-full flex items-center justify-center p-3 bg-gradient-to-b from-black/30 via-black/10 to-black/30">
      <div class={`relative w-full max-w-[340px] ${vibrating ? 'duo-phone-vibrate' : ''}`}>
        {/* Notificación flotante "arriba" del teléfono */}
        {notifFlash && (
          <div class="absolute -top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full bg-emerald-500 text-white text-[11px] font-semibold shadow-xl shadow-emerald-500/40">
            💬 Nuevo mensaje
          </div>
        )}

        {/* Marco iPhone */}
        <div
          class="relative rounded-[2.75rem] p-[10px] bg-gradient-to-b from-[#3a3a3e] via-[#1a1a1c] to-[#0a0a0c] shadow-[0_30px_70px_-15px_rgba(0,0,0,0.7),0_0_100px_rgba(52,211,153,0.08)]"
          style={{ height: 'min(660px, 82vh)' }}
        >
          {/* Botones laterales */}
          <div class="absolute -left-[3px] top-[96px] w-[3px] h-8 bg-[#2a2a2c] rounded-l" />
          <div class="absolute -left-[3px] top-[148px] w-[3px] h-14 bg-[#2a2a2c] rounded-l" />
          <div class="absolute -left-[3px] top-[220px] w-[3px] h-14 bg-[#2a2a2c] rounded-l" />
          <div class="absolute -right-[3px] top-[160px] w-[3px] h-20 bg-[#2a2a2c] rounded-r" />

          {/* Pantalla */}
          <div class="relative w-full h-full rounded-[2.3rem] overflow-hidden bg-[#0b141a]">
            {/* Dynamic Island */}
            <div class="absolute top-1.5 left-1/2 -translate-x-1/2 w-[110px] h-[28px] bg-black rounded-full z-30 pointer-events-none" />

            {/* Chat completo */}
            <div class="absolute inset-0 flex flex-col text-[#e9edef]">
              {/* Status bar iOS */}
              <div class="pt-3.5 px-7 pb-1 flex justify-between items-center text-[13px] font-semibold text-white z-20 shrink-0">
                <span class="tracking-tight">{hora}</span>
                <span class="flex items-center gap-1.5">
                  <SignalIcon />
                  <WifiIcon />
                  <BatteryIcon />
                </span>
              </div>

              {/* Header WhatsApp */}
              <div class="bg-[#1f2c34] px-2 py-2 border-b border-white/5 flex items-center gap-1 shrink-0">
                <button class="text-[#aebac1] w-8 h-8 flex items-center justify-center" tabIndex={-1} aria-hidden="true">
                  <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current"><path d="M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z" /></svg>
                </button>
                <div class="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 flex items-center justify-center text-base shrink-0">👥</div>
                <div class="flex-1 min-w-0">
                  <p class="text-[13px] font-semibold text-white truncate leading-tight">
                    {celular_inicio.grupo}
                  </p>
                  <p class="text-[10px] text-emerald-400 flex items-center gap-1 leading-tight">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    en línea · Diego, Valeria, Docente
                  </p>
                </div>
                <button class="text-[#aebac1] w-8 h-8 flex items-center justify-center" tabIndex={-1} aria-hidden="true">
                  <svg viewBox="0 0 24 24" class="w-5 h-5 fill-current"><path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z" /></svg>
                </button>
              </div>

              {/* Mensajes */}
              <div class="flex-1 overflow-y-auto light-scroll px-2.5 py-3 space-y-0.5 bg-[#0b141a]">
                <p class="text-center text-[10px] text-white/40 mb-2">
                  HOY · {celular_inicio.hora} a. m.
                </p>

                {celular_inicio.mensajes_iniciales.map((m, i) => (
                  <BurbujaOtros key={`init-${i}`} autor={m.de} texto={m.texto} />
                ))}

                {!elegida ? (
                  <div class="mt-3 space-y-1.5 pt-2 border-t border-white/5">
                    <p class="text-[10px] text-white/45 px-1 mb-1 uppercase tracking-wider font-semibold">
                      Responder
                    </p>
                    {celular_inicio.opciones.map((op) => (
                      <ChipOpcion
                        key={op.id}
                        onClick={() => { window.fx?.play?.('tecla'); guardarElegida(op.id); }}
                      >
                        <span class="opacity-60 mr-1">{op.id}.</span>{op.texto}
                      </ChipOpcion>
                    ))}
                  </div>
                ) : (
                  <>
                    <BurbujaPropia texto={opcionSeleccionada?.texto || ''} />
                    {opcionSeleccionada?.respuesta.map((r, i) => (
                      <BurbujaOtros key={`resp-${i}`} autor={r.de} texto={r.texto} />
                    ))}
                  </>
                )}

                {/* Aviso del docente + abrir práctica */}
                {elegida && (
                  <div class="mt-3 p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/40">
                    <p class="text-[10px] font-bold text-amber-300 uppercase tracking-wider mb-1">
                      🔔 {celular_inicio.aviso_docente.de}
                    </p>
                    <p class="text-[12px] text-amber-50 leading-snug">
                      {celular_inicio.aviso_docente.texto}
                    </p>
                    <button
                      onClick={() => {
                        window.fx?.play?.('tecla');
                        window.dispatchEvent(new CustomEvent('nexus:open-app', { detail: { appId: 'academy' } }));
                      }}
                      class="mt-2 w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-semibold duo-btn-3d border-b-4 border-amber-700"
                    >
                      Abrir Práctica SQL →
                    </button>
                  </div>
                )}

                {/* Reacciones dinámicas por bloque completado */}
                {reaccionesVisibles.map((rb) => {
                  const opcionElegidaId = respuestasBloque[rb.num];
                  const elegida = rb.opciones.find((o) => o.id === opcionElegidaId);
                  return (
                    <div key={`rb-${rb.num}`} class="mt-3 pt-2 border-t border-white/5">
                      <BurbujaOtros autor={rb.de} texto={rb.texto} />
                      {!elegida ? (
                        <div class="space-y-1">
                          {rb.opciones.map((op) => (
                            <ChipOpcion
                              key={op.id}
                              onClick={() => {
                                window.fx?.play?.('tecla');
                                guardarRespuestaBloque(rb.num, op.id);
                              }}
                            >
                              {op.texto}
                            </ChipOpcion>
                          ))}
                        </div>
                      ) : (
                        <>
                          <BurbujaPropia texto={elegida.texto} />
                          {elegida.respuesta.map((r, i) => (
                            <BurbujaOtros
                              key={`rb-${rb.num}-r-${i}`}
                              autor={r.de}
                              texto={r.texto}
                              docente={r.de.toLowerCase().includes('docente')}
                            />
                          ))}
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Extras ya inyectados por AcademyApp (reacciones de bloque) */}
                {extras.length > 0 && (
                  <div class="mt-2 pt-2 border-t border-white/5 space-y-0.5">
                    {extras.map((m, i) => (
                      <BurbujaOtros
                        key={m.id || `extra-${i}`}
                        autor={m.de}
                        texto={m.texto}
                        hora={m.hora}
                        docente={String(m.de || '').toLowerCase().includes('docente')}
                      />
                    ))}
                  </div>
                )}

                {/* Cierre al terminar los 5 bloques */}
                {progreso >= 5 && (
                  <div class="mt-3 pt-2 border-t border-white/5">
                    <BurbujaOtros autor={celular_cierre.de} texto={celular_cierre.pregunta} />
                    {!cierreElegida ? (
                      <div class="space-y-1">
                        {celular_cierre.opciones.map((op) => (
                          <ChipOpcion
                            key={op.id}
                            onClick={() => { window.fx?.play?.('tecla'); guardarCierre(op.id); }}
                          >
                            {op.texto}
                          </ChipOpcion>
                        ))}
                      </div>
                    ) : (
                      <>
                        <BurbujaPropia texto={cierreSeleccionado?.texto || ''} />
                        {cierreSeleccionado?.respuestas.map((r, i) => (
                          <BurbujaOtros
                            key={`cierre-${i}`}
                            autor={r.de}
                            texto={r.texto}
                            docente={r.de.toLowerCase().includes('docente')}
                          />
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Input simulado */}
              <div class="px-2 py-2 bg-[#1f2c34] border-t border-white/5 flex items-center gap-2 shrink-0">
                <div class="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#2a3942] text-[12px] text-white/45">
                  <span>😊</span>
                  <span class="flex-1">Mensaje</span>
                  <span>📎</span>
                  <span>📷</span>
                </div>
                <div class="w-8 h-8 rounded-full bg-[#00a884] flex items-center justify-center text-white shrink-0">
                  <svg viewBox="0 0 24 24" class="w-4 h-4 fill-current"><path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11h-2z" /></svg>
                </div>
              </div>

              {/* Home indicator */}
              <div class="flex justify-center py-1.5 bg-[#1f2c34]">
                <div class="w-28 h-1 rounded-full bg-white/60" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}