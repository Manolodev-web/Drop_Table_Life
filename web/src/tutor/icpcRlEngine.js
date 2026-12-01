// web/src/tutor/icpcRlEngine.js
// Motor de competencia estilo ICPC con agentes RL REALES sobre el MDP tabular de 256 estados
// exportado desde Python (`web/src/data/rlData.json`):
// - Diego (IA): Q-Learning (off-policy)
// - Valeria (IA): SARSA (on-policy)

import rlData from '../data/rlData.json';

const N_ESTADOS = 256;
const N_ACCIONES = 9;
const EJECUTAR = 8;
const COSTO_PASO = -0.01;
const MAX_PASOS = 20;
const PENALIZACION_ERROR_SEG = 20;

// 5 misiones reales del MDP (las 4 misiones SQL + la misión Cliff con DELETE)
const MISIONES_MDP = [
  ...(rlData.misiones || []),
  ...(rlData.cliff ? [rlData.cliff] : []),
].slice(0, 5);
const N_BLOQUES = MISIONES_MDP.length || 5;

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
 * Agente RL tabular real sobre el MDP de 256 estados (máscara de 8 bits de piezas SQL).
 * Entrena en vivo con Q-Learning (off-policy) o SARSA (on-policy) y evalúa su política greedy.
 */
class AgenteSqlRL {
  constructor({ id, nombre, algo, alpha, gamma, eps0, epsMin, decay, episodiosPorTick, seed }) {
    this.id = id;
    this.nombre = nombre;
    this.algo = algo; // 'qlearning' | 'sarsa'
    this.alpha = alpha;
    this.gamma = gamma;
    this.eps0 = eps0;
    this.epsMin = epsMin;
    this.decay = decay;
    this.episodiosPorTick = episodiosPorTick;
    this.rng = mulberry32(seed);
    this.reset();
  }

  reset(newSeed) {
    if (newSeed !== undefined) this.rng = mulberry32(newSeed);
    this.bloqueActual = 0;
    this.episodiosEnBloque = 0;
    this.Q = new Float64Array(N_ESTADOS * N_ACCIONES);
    this.bloques = Array.from({ length: N_BLOQUES }, () => ({
      resuelto: false,
      errores: 0,
      tiempoSeg: 0,
      sqlAprendido: null,
    }));
    this.ultimaAccion = 'Esperando inicio del duelo';
  }

  _misionActual() {
    return MISIONES_MDP[this.bloqueActual] || MISIONES_MDP[0];
  }

  _eps() {
    return Math.max(this.epsMin, this.eps0 * Math.pow(this.decay, this.episodiosEnBloque));
  }

  _elegir(s, eps) {
    if (this.rng() < eps) return Math.floor(this.rng() * N_ACCIONES);
    const base = s * N_ACCIONES;
    let best = -Infinity;
    let cands = [];
    for (let a = 0; a < N_ACCIONES; a++) {
      const v = this.Q[base + a];
      if (v > best) {
        best = v;
        cands = [a];
      } else if (v === best) {
        cands.push(a);
      }
    }
    return cands[Math.floor(this.rng() * cands.length)];
  }

  _maxQ(s) {
    const base = s * N_ACCIONES;
    let m = -Infinity;
    for (let a = 0; a < N_ACCIONES; a++) {
      const v = this.Q[base + a];
      if (v > m) m = v;
    }
    return m;
  }

  _correrEpisodio(m) {
    const eps = this._eps();
    const pelBits = m.peligroso_bits || 0;
    let s = 0;
    let t = 0;
    let a = this._elegir(s, eps);

    while (true) {
      t += 1;
      let s2 = s;
      let r = COSTO_PASO;
      let done = false;

      if (a === EJECUTAR) {
        r = COSTO_PASO + m.rexec[s];
        done = true;
      } else {
        const bit = 1 << a;
        s2 = s | bit;
        if (pelBits && (bit & pelBits)) {
          r = -5.0;
          done = true;
        } else if (t >= MAX_PASOS) {
          done = true;
        }
      }

      let a2 = 0;
      let target = r;
      if (!done) {
        a2 = this._elegir(s2, eps);
        const nextVal = this.algo === 'sarsa' ? this.Q[s2 * N_ACCIONES + a2] : this._maxQ(s2);
        target = r + this.gamma * nextVal;
      }

      const idx = s * N_ACCIONES + a;
      this.Q[idx] += this.alpha * (target - this.Q[idx]);
      if (done) break;
      s = s2;
      a = a2;
    }
    this.episodiosEnBloque += 1;
  }

  _evaluarGreedy(m) {
    const pelBits = m.peligroso_bits || 0;
    let s = 0;
    for (let t = 0; t < MAX_PASOS; t++) {
      const base = s * N_ACCIONES;
      let bestA = 0;
      let bestV = this.Q[base];
      for (let a = 1; a < N_ACCIONES; a++) {
        if (this.Q[base + a] > bestV) {
          bestV = this.Q[base + a];
          bestA = a;
        }
      }
      if (bestA === EJECUTAR) {
        return { ok: !!m.exacto[s], sql: m.sql[s] || '(incompleta)', r: m.rexec[s] };
      }
      const bit = 1 << bestA;
      s |= bit;
      if (pelBits && (bit & pelBits)) {
        return { ok: false, sql: 'DELETE destructivo (-5.0)', r: -5.0 };
      }
    }
    return { ok: false, sql: m.sql[s] || '(sin ejecutar)', r: -0.5 };
  }

  /** Ejecuta un lote real de entrenamiento RL en el MDP SQL actual y evalúa su política greedy. */
  step(tiempoTranscurridoSeg) {
    if (this.bloqueActual >= N_BLOQUES) return null;
    const m = this._misionActual();
    if (!m) return null;

    for (let k = 0; k < this.episodiosPorTick; k++) {
      this._correrEpisodio(m);
    }

    const ev = this._evaluarGreedy(m);
    const b = this.bloqueActual;
    if (ev.ok) {
      this.bloques[b].resuelto = true;
      this.bloques[b].tiempoSeg = tiempoTranscurridoSeg;
      this.bloques[b].sqlAprendido = ev.sql;
      this.ultimaAccion = `SQL resuelto B${b + 1} (${this.episodiosEnBloque} eps)`;
      this.bloqueActual += 1;
      this.episodiosEnBloque = 0;
      this.Q.fill(0);
      return { tipo: 'ok', nombre: this.nombre, algo: this.algo, bloque: b + 1, sql: ev.sql };
    }

    // Si intentó ejecutar una consulta incorrecta o destructiva, suma penalización ICPC
    if (ev.r <= -0.2) {
      this.bloques[b].errores += 1;
      this.ultimaAccion = `B${b + 1} (${this.episodiosEnBloque} eps): ${ev.sql.slice(0, 38)}…`;
      return { tipo: 'err', nombre: this.nombre, algo: this.algo, bloque: b + 1 };
    }

    this.ultimaAccion = `Entrenando B${b + 1} (${this.episodiosEnBloque} eps)`;
    return null;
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
      algo: this.algo === 'qlearning' ? 'Q-Learning (MDP 256)' : 'SARSA (MDP 256)',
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
    this._subTick = 0;
    this.feed = [];
    this.jugadorBloques = Array.from({ length: N_BLOQUES }, () => ({
      resuelto: false,
      errores: 0,
      tiempoSeg: 0,
    }));

    const seedBase = Date.now() & 0xffff;
    this.diego = new AgenteSqlRL({
      id: 'diego',
      nombre: 'Diego (IA)',
      algo: 'qlearning',
      alpha: 0.25,
      gamma: 0.95,
      eps0: 1.0,
      epsMin: 0.08,
      decay: 0.996,
      episodiosPorTick: 220, // converge en ~4-6 ticks (~60-85s por bloque)
      seed: seedBase + 17,
    });
    this.valeria = new AgenteSqlRL({
      id: 'valeria',
      nombre: 'Valeria (IA)',
      algo: 'sarsa',
      alpha: 0.2,
      gamma: 0.95,
      eps0: 1.0,
      epsMin: 0.05,
      decay: 0.996,
      episodiosPorTick: 200,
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
      if (!this.activo || this.pausadoPorExplicacion || this.congeladoSeg > 0) return;
      const ev = this.diego.step(this.tiempoSeg);
      this._pushFeed(
        ev?.tipo === 'ok'
          ? `⚡ Diego se picó y aprobó Bloque ${ev.bloque}`
          : '⚡ Diego se picó y entrenó un lote extra'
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
      (st.completados || []).forEach((id) => {
        const n = this._bloqueNumDesdeId(id);
        if (n >= 1 && n <= N_BLOQUES) this.jugadorBloques[n - 1].resuelto = true;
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
    this._subTick = 0;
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
    this._pushFeed('🏁 Nueva competencia ICPC iniciada (MDP SQL 256 estados)');
    this._emitir();
  }

  _tick() {
    if (this.pausadoPorExplicacion) return;
    this.tiempoSeg += 1;
    if (this.congeladoSeg > 0) {
      this.congeladoSeg -= 1;
      this._emitir();
      return;
    }
    this._subTick += 1;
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
          ? `🤖 ${evD.nombre} (Q-Learning) resolvió SQL B${evD.bloque}`
          : `⚠️ ${evD.nombre} falló consulta B${evD.bloque} (+${PENALIZACION_ERROR_SEG}s)`
      );
    }
    if (evV) {
      this._pushFeed(
        evV.tipo === 'ok'
          ? `🤖 ${evV.nombre} (SARSA) resolvió SQL B${evV.bloque}`
          : `⚠️ ${evV.nombre} falló consulta B${evV.bloque} (+${PENALIZACION_ERROR_SEG}s)`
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
