// web/src/tutor/icpcRlEngine.js
// Motor de competencia estilo ICPC con agentes RL reales (Diego = Q-Learning, Valeria = SARSA).
// Desacoplado de la UI para facilitar escalarlo en el futuro.

const N_BLOQUES = 5;
const PENALIZACION_ERROR_SEG = 20;

function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mini agente RL tabular (4 estados por bloque, 3 acciones: 0=correcta, 1=distractor, 2=distractor).
 * Usa actualización real de Bellman: Q-Learning (off-policy) o SARSA (on-policy).
 */
class AgenteRivalRL {
  constructor({ id, nombre, algo, alpha, gamma, eps, seed }) {
    this.id = id;
    this.nombre = nombre;
    this.algo = algo; // 'qlearning' | 'sarsa'
    this.alpha = alpha;
    this.gamma = gamma;
    this.eps = eps;
    this.rng = mulberry32(seed);
    this.reset();
  }

  reset(newSeed) {
    if (newSeed !== undefined) this.rng = mulberry32(newSeed);
    this.bloqueActual = 0; // 0..4
    this.estado = 0; // 0..2 pasos por bloque (al llegar a 3 aprueba el bloque)
    this.Q = Array.from({ length: N_BLOQUES }, () =>
      Array.from({ length: 3 }, () => [0, 0, 0])
    );
    this.bloques = Array.from({ length: N_BLOQUES }, () => ({
      resuelto: false,
      errores: 0,
      tiempoSeg: 0,
    }));
    this.ultimaAccion = 'Listo para competir';
  }

  _elegir(qFila) {
    if (this.rng() < this.eps) return Math.floor(this.rng() * 3);
    let best = 0;
    for (let i = 1; i < 3; i++) {
      if (qFila[i] > qFila[best]) best = i;
    }
    return best;
  }

  /** Ejecuta 1 paso de entrenamiento/resolución RL. Devuelve evento si aprobó o falló. */
  step(tiempoTranscurridoSeg) {
    if (this.bloqueActual >= N_BLOQUES) return null;

    const b = this.bloqueActual;
    const s = this.estado;
    const qTable = this.Q[b];
    const a = this._elegir(qTable[s]);

    // Acción 0 = avanza al siguiente paso del bloque; 1 o 2 = error SQL (penalización ICPC)
    const acierto = a === 0;
    const s2 = acierto ? s + 1 : s;
    const done = s2 >= 3;
    const r = done ? 1.0 : acierto ? 0.2 : -0.35;

    let target = r;
    if (!done) {
      const nextQ = qTable[s2];
      if (this.algo === 'sarsa') {
        const a2 = this._elegir(nextQ);
        target = r + this.gamma * nextQ[a2];
      } else {
        target = r + this.gamma * Math.max(nextQ[0], nextQ[1], nextQ[2]);
      }
    }
    qTable[s][a] += this.alpha * (target - qTable[s][a]);

    if (acierto) {
      this.estado = s2;
      if (done) {
        this.bloques[b].resuelto = true;
        this.bloques[b].tiempoSeg = tiempoTranscurridoSeg;
        this.bloqueActual += 1;
        this.estado = 0;
        this.ultimaAccion = `Aprobó Bloque ${b + 1}`;
        return { tipo: 'ok', nombre: this.nombre, algo: this.algo, bloque: b + 1 };
      }
      this.ultimaAccion = `Avanzando en Bloque ${b + 1} (${this.estado}/3)`;
      return null;
    } else {
      this.bloques[b].errores += 1;
      this.ultimaAccion = `Error en Bloque ${b + 1} (+${PENALIZACION_ERROR_SEG}s)`;
      return { tipo: 'err', nombre: this.nombre, algo: this.algo, bloque: b + 1 };
    }
  }

  resumen() {
    const resueltos = this.bloques.filter((b) => b.resuelto).length;
    const penalizacion = this.bloques.reduce(
      (acc, b) => acc + (b.resuelto ? b.tiempoSeg + b.errores * PENALIZACION_ERROR_SEG : 0),
      0
    );
    return {
      id: this.id,
      nombre: this.nombre,
      algo: this.algo === 'qlearning' ? 'Q-Learning' : 'SARSA',
      bloques: this.bloques.map((b) => ({ ...b })),
      resueltos,
      penalizacion,
      ultimaAccion: this.ultimaAccion,
    };
  }
}

class IcpcCompetencia {
  constructor() {
    this.tiempoSeg = 0;
    this.congeladoSeg = 0;
    this.pausadoPorExplicacion = false;
    this.activo = false;
    this.timer = null;
    this.feed = [];
    this.jugadorBloques = Array.from({ length: N_BLOQUES }, () => ({
      resuelto: false,
      errores: 0,
      tiempoSeg: 0,
    }));

    const seedBase = Date.now() & 0xffff;
    this.diego = new AgenteRivalRL({
      id: 'diego',
      nombre: 'Diego (IA)',
      algo: 'qlearning',
      alpha: 0.28,
      gamma: 0.9,
      eps: 0.32, // más explorador / arriesgado
      seed: seedBase + 17,
    });
    this.valeria = new AgenteRivalRL({
      id: 'valeria',
      nombre: 'Valeria (IA)',
      algo: 'sarsa',
      alpha: 0.22,
      gamma: 0.95,
      eps: 0.2, // más constante / conservadora
      seed: seedBase + 91,
    });

    this._sincronizarJugadorDesdeStorage();
    this._bindEvents();
  }

  _bindEvents() {
    if (typeof window === 'undefined') return;
    window.addEventListener('nexus:explainer-toggle', (e) => {
      this.pausadoPorExplicacion = !!e.detail?.open;
      this._emitir();
    });
    window.addEventListener('nexus:mision-resuelta', (e) => {
      const num = this._bloqueNumDesdeId(e.detail?.id);
      if (num >= 1 && num <= N_BLOQUES && !this.jugadorBloques[num - 1].resuelto) {
        this.jugadorBloques[num - 1].resuelto = true;
        this.jugadorBloques[num - 1].tiempoSeg = Math.max(1, this.tiempoSeg);
        this._pushFeed(`✅ Tú aprobaste el Bloque ${num}`);
        this._emitir();
      }
    });
    window.addEventListener('nexus:mision-error', (e) => {
      const num = this._bloqueNumDesdeId(e.detail?.id);
      if (num >= 1 && num <= N_BLOQUES && !this.jugadorBloques[num - 1].resuelto) {
        this.jugadorBloques[num - 1].errores += 1;
        this._pushFeed(`⚠️ Error tuyo en Bloque ${num} (+${PENALIZACION_ERROR_SEG}s)`);
        this._emitir();
      }
    });
    window.addEventListener('nexus:diego-picado', () => {
      if (!this.activo || this.pausadoPorExplicacion) return;
      const ev = this.diego.step(this.tiempoSeg);
      this._pushFeed(
        ev?.tipo === 'ok'
          ? `⚡ Diego se picó y aprobó Bloque ${ev.bloque}`
          : '⚡ Diego se picó y aceleró su ritmo'
      );
      this._emitir();
    });
  }

  _bloqueNumDesdeId(id) {
    if (!id) return 0;
    const m = String(id).match(/b(\d)/i);
    return m ? parseInt(m[1], 10) : 0;
  }

  _sincronizarJugadorDesdeStorage() {
    try {
      const raw = localStorage.getItem('campusos_tutor_rl_v1');
      if (!raw) return;
      const st = JSON.parse(raw);
      const comp = st.completados || [];
      comp.forEach((id) => {
        const n = this._bloqueNumDesdeId(id);
        if (n >= 1 && n <= N_BLOQUES) {
          this.jugadorBloques[n - 1].resuelto = true;
        }
      });
    } catch { /* ignore */ }
  }

  _pushFeed(texto) {
    this.feed = [{ id: Date.now() + Math.random(), texto, t: this.tiempoSeg }, ...this.feed].slice(0, 8);
  }

  iniciar() {
    if (this.activo) return;
    this.activo = true;
    this._subTick = 0;
    // Reloj de 1s para el marcador, pero los agentes RL deciden cada 14s (ritmo humano real)
    this.timer = setInterval(() => this._tick(), 1000);
    this._emitir();
  }

  detener() {
    this.activo = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  congelarRivales(segundos = 30) {
    this.congeladoSeg = Math.max(this.congeladoSeg, segundos);
    this._pushFeed(`❄️ ¡Tiempo Muerto! Diego y Valeria congelados ${segundos}s`);
    window.fx?.play?.('congelar');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexus:tiempo-muerto', { detail: { segundos } }));
    }
    this._emitir();
  }

  reiniciar() {
    this.tiempoSeg = 0;
    this.congeladoSeg = 0;
    this.feed = [];
    const seedBase = (Date.now() ^ Math.floor(Math.random() * 99999)) & 0xffff;
    this.diego.reset(seedBase + 13);
    this.valeria.reset(seedBase + 77);
    this.jugadorBloques = Array.from({ length: N_BLOQUES }, () => ({
      resuelto: false,
      errores: 0,
      tiempoSeg: 0,
    }));
    this._sincronizarJugadorDesdeStorage();
    this._pushFeed('🏁 Nueva competencia ICPC iniciada (nuevas semillas RL)');
    this._emitir();
  }

  _tick() {
    // Regla justa: si el jugador está viendo una explicación animada, los rivales RL se pausan.
    if (this.pausadoPorExplicacion) return;

    this.tiempoSeg += 1;
    if (this.congeladoSeg > 0) {
      this.congeladoSeg -= 1;
      this._emitir();
      return;
    }
    this._subTick = (this._subTick || 0) + 1;
    if (this._subTick < 14) {
      if (this._subTick % 5 === 0) this._emitir();
      return;
    }
    this._subTick = 0;

    const evD = this.diego.step(this.tiempoSeg);
    const evV = this.valeria.step(this.tiempoSeg);

    if (evD) {
      this._pushFeed(
        evD.tipo === 'ok'
          ? `🤖 ${evD.nombre} (Q-Learning) aprobó Bloque ${evD.bloque}`
          : `⚠️ ${evD.nombre} falló Bloque ${evD.bloque} (+${PENALIZACION_ERROR_SEG}s)`
      );
    }
    if (evV) {
      this._pushFeed(
        evV.tipo === 'ok'
          ? `🤖 ${evV.nombre} (SARSA) aprobó Bloque ${evV.bloque}`
          : `⚠️ ${evV.nombre} falló Bloque ${evV.bloque} (+${PENALIZACION_ERROR_SEG}s)`
      );
    }
    this._emitir();
  }

  getEstado() {
    const jugResueltos = this.jugadorBloques.filter((b) => b.resuelto).length;
    const jugPen = this.jugadorBloques.reduce(
      (acc, b) => acc + (b.resuelto ? b.tiempoSeg + b.errores * PENALIZACION_ERROR_SEG : 0),
      0
    );
    const filas = [
      {
        id: 'jugador',
        nombre: 'Tú (Estudiante)',
        algo: 'Humano',
        bloques: this.jugadorBloques.map((b) => ({ ...b })),
        resueltos: jugResueltos,
        penalizacion: jugPen,
        ultimaAccion: 'En práctica SQL',
      },
      this.diego.resumen(),
      this.valeria.resumen(),
    ].sort((a, b) => b.resueltos - a.resueltos || a.penalizacion - b.penalizacion);

    return {
      activo: this.activo,
      tiempoSeg: this.tiempoSeg,
      congeladoSeg: this.congeladoSeg,
      pausadoPorExplicacion: this.pausadoPorExplicacion,
      ranking: filas,
      feed: this.feed,
    };
  }

  _emitir() {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('nexus:icpc-update', { detail: this.getEstado() }));
  }
}

export const icpcEngine = new IcpcCompetencia();
