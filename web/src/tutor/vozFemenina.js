// web/src/tutor/vozFemenina.js
// Reproduce locuciones neuronales reales (.mp3 en public/audio/) generadas con Edge-TTS (es-MX-DaliaNeural)
// y usa un tono musical amigable para avisos cortos del bot (cero voz robótica de Windows).

let audioActual = null;

export function detenerVoz() {
  if (audioActual) {
    try {
      audioActual.pause();
      audioActual.currentTime = 0;
    } catch { /* ignore */ }
    audioActual = null;
  }
  try {
    window.speechSynthesis?.cancel?.();
  } catch { /* ignore */ }
}

export function reproducirAudioExplicacion(tag, { onStart, onEnd } = {}) {
  detenerVoz();
  const base = (import.meta.env?.BASE_URL || './').replace(/\/?$/, '/');
  const archivo = `${base}audio/exp_${tag || 'select'}.mp3`;
  try {
    const audio = new Audio(archivo);
    audio.volume = 0.9;
    audioActual = audio;
    audio.onplay = () => onStart?.();
    audio.onended = () => {
      audioActual = null;
      onEnd?.();
    };
    audio.onerror = () => {
      audioActual = null;
      onEnd?.();
    };
    audio.play().catch(() => {
      audioActual = null;
      onEnd?.();
    });
  } catch {
    onEnd?.();
  }
}

// Para pistas cortas de Byte (TutorDuolingo): sonido cálido estilo juego indie (sin sintetizador robótico)
export function hablarFemenino(_texto, { lento = false, onStart, onEnd } = {}) {
  detenerVoz();
  onStart?.();
  if (typeof window !== 'undefined' && window.fx?.play) {
    window.fx.play(lento ? 'pagina' : 'notificacion');
  }
  setTimeout(() => onEnd?.(), lento ? 900 : 650);
}
