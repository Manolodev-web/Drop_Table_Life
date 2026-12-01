// web/src/components/PhoneOverlay.jsx
// Único componente iPhone (Lock Screen opcional → Chat oscuro estilo iMessage/WhatsApp de halloween.dev).
// Usado tanto desde la mesa 3D (DeskScene) como desde CampusOS (notificación o Dock).

import { useState, useEffect, useRef } from 'preact/hooks';
import { chatDirector } from '../tutor/chatDirector.js';

const SENDER_COLORS = {
  Diego: 'text-sky-400',
  Valeria: 'text-pink-400',
};

export default function PhoneOverlay({
  startUnlocked = false,
  onClose,
  onGoToComputer = null,
}) {
  const [unlocked, setUnlocked] = useState(startUnlocked);
  const [estado, setEstado] = useState(() => chatDirector.getEstado().chat);
  const [vibrando, setVibrando] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const onUpd = (e) => {
      const next = e.detail?.chat || chatDirector.getEstado().chat;
      setEstado(next);
      setVibrando(true);
      setTimeout(() => setVibrando(false), 450);
    };
    window.addEventListener('nexus:chat-director-update', onUpd);
    if (startUnlocked) chatDirector.marcarLeido();
    return () => window.removeEventListener('nexus:chat-director-update', onUpd);
  }, [startUnlocked]);

  useEffect(() => {
    if (unlocked) {
      chatDirector.marcarLeido();
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    }
  }, [unlocked, estado.mensajes.length, estado.opcionesPendientes.length]);

  const ultimoMsg = estado.mensajes[estado.mensajes.length - 1];
  const ahora = new Date();
  const horaStr = ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const fechaStr = ahora.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div
      class="fixed inset-0 z-[75] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      {/* Botón superior izquierdo estilo halloween.dev */}
      <button
        onClick={onClose}
        class="fixed top-4 left-4 z-[80] px-3.5 py-1.5 rounded-full bg-black/70 hover:bg-black/90 border border-white/15 text-xs text-slate-200 backdrop-blur flex items-center gap-1.5 transition-colors"
      >
        ← Volver
      </button>

      {/* Carcasa iPhone realista */}
      <div
        class={`relative w-full max-w-[340px] h-[min(86vh,680px)] rounded-[2.75rem] border-[6px] border-[#262629] bg-[#0a0a0c] shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col text-white select-none window-enter ${
          vibrando ? 'shake' : ''
        }`}
      >
        {/* Dynamic Island + barra de estado */}
        <div class="relative z-30 flex items-center justify-between px-6 pt-3 pb-1 text-[11px] font-semibold text-white/90">
          <span>{horaStr}</span>
          <div class="w-24 h-6 bg-black rounded-full border border-white/10" />
          <div class="flex items-center gap-1.5 text-[10px]">
            <span>5G</span>
            <span>▮▮▮</span>
          </div>
        </div>

        {!unlocked ? (
          /* PANTALLA DE BLOQUEO IPHONE (fiel a captura 1) */
          <div
            class="flex-1 flex flex-col items-center justify-between px-5 pt-8 pb-6 relative"
            style={{
              background:
                'radial-gradient(circle at 25% 20%, rgba(88,28,135,0.55), transparent 55%), radial-gradient(circle at 75% 85%, rgba(194,65,12,0.45), transparent 55%), linear-gradient(180deg, #120c1c 0%, #09090b 100%)',
            }}
          >
            <div class="text-center">
              <p class="text-xs text-white/75 capitalize">{fechaStr}</p>
              <p class="text-6xl font-bold tracking-tight text-white mt-1">{horaStr}</p>
            </div>

            {/* Notificación entrante clicable */}
            <div class="w-full space-y-2">
              <p class="text-[11px] text-white/60 px-1 font-medium">Centro de notificaciones</p>
              <button
                onClick={() => {
                  window.fx?.play?.('tecla');
                  setUnlocked(true);
                }}
                class="w-full text-left p-3 rounded-2xl bg-white/15 hover:bg-white/20 backdrop-blur-xl border border-white/15 transition-all flex items-start gap-2.5 shadow-lg"
              >
                <div class="w-9 h-9 rounded-full bg-emerald-500 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  BD
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between">
                    <span class="text-xs font-semibold text-white">
                      {ultimoMsg?.de || 'Diego'} · Grupo BD
                    </span>
                    <span class="text-[10px] text-white/60">ahora</span>
                  </div>
                  <p class="text-xs text-white/85 truncate mt-0.5">
                    {ultimoMsg?.texto || '¿Alguien entendió la práctica?'}
                  </p>
                </div>
              </button>
            </div>

            <button
              onClick={() => {
                window.fx?.play?.('tecla');
                setUnlocked(true);
              }}
              class="text-[11px] text-white/70 hover:text-white flex flex-col items-center gap-1.5"
            >
              <span>Desliza o toca para abrir</span>
              <span class="w-28 h-1 rounded-full bg-white/50" />
            </button>
          </div>
        ) : (
          /* CHAT OSCURO ESTILO IMESSAGE / WHATSAPP (fiel a captura 2) */
          <div class="flex-1 flex flex-col min-h-0 bg-[#050507]">
            {/* Cabecera del contacto/grupo */}
            <div class="px-4 py-2.5 bg-[#121216]/95 border-b border-white/10 flex items-center justify-between">
              <button
                onClick={onClose}
                class="text-sky-400 text-xs font-medium hover:text-sky-300"
              >
                ‹ Salir
              </button>
              <div class="flex flex-col items-center">
                <div class="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center text-[11px] font-bold">
                  BD
                </div>
                <span class="text-[11px] font-semibold text-white mt-0.5">
                  Supervivientes del parcial ›
                </span>
              </div>
              <span class="text-[10px] text-emerald-400 font-mono">En vivo</span>
            </div>

            {/* Mensajes */}
            <div ref={scrollRef} class="flex-1 overflow-y-auto px-3 py-3 space-y-2 text-[12.5px]">
              <p class="text-center text-[10px] text-neutral-500 mb-2">Hoy {horaStr}</p>
              {estado.mensajes.map((m) => (
                <div
                  key={m.id}
                  class={`flex ${m.propio ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    class={`max-w-[82%] px-3 py-2 rounded-2xl leading-snug ${
                      m.propio
                        ? 'bg-[#0a84ff] text-white rounded-br-sm'
                        : 'bg-[#262629] text-neutral-100 rounded-bl-sm'
                    }`}
                  >
                    {!m.propio && (
                      <p class={`text-[10px] font-semibold mb-0.5 ${SENDER_COLORS[m.de] || 'text-emerald-400'}`}>
                        {m.de}
                      </p>
                    )}
                    <p>{m.texto}</p>
                    <p class={`text-[9px] text-right mt-0.5 ${m.propio ? 'text-blue-100/80' : 'text-neutral-400'}`}>
                      {m.hora}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Opciones de respuesta elegibles estilo iMessage de captura 2 */}
            <div class="px-3 pt-2 pb-4 bg-[#0d0d10] border-t border-white/10 space-y-1.5">
              {estado.opcionesPendientes?.length > 0 ? (
                estado.opcionesPendientes.map((op) => (
                  <button
                    key={op.id}
                    onClick={() => chatDirector.responder(op)}
                    class="w-full text-left px-3.5 py-2 rounded-2xl bg-transparent hover:bg-[#0a84ff]/20 border border-[#0a84ff]/70 text-xs text-white transition-colors"
                  >
                    {op.texto}
                  </button>
                ))
              ) : (
                <div class="flex items-center justify-between gap-2">
                  <div class="flex-1 px-3 py-1.5 rounded-full bg-[#1c1c1e] border border-white/10 text-[11px] text-neutral-500">
                    iMessage · Esperando actividad...
                  </div>
                  {onGoToComputer && (
                    <button
                      onClick={() => {
                        onClose?.();
                        onGoToComputer();
                      }}
                      class="px-3 py-1.5 rounded-full bg-[#0a84ff] hover:bg-sky-500 text-white text-[11px] font-semibold shrink-0"
                    >
                      Ir a la PC →
                    </button>
                  )}
                </div>
              )}
              <div class="flex justify-center pt-1">
                <span class="w-28 h-1 rounded-full bg-white/30" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
