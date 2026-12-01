// web/src/tutor/liveRlAgent.js
// Motor real de Aprendizaje por Refuerzo Tabular (Q-Learning off-policy y SARSA on-policy)
// sobre el MDP de 256 estados SQL (8 piezas + EJECUTAR), con soporte de Cliff Walking (-5.0).
// Usado en vivo por:
//   - RlPanelApp.jsx (Laboratorio RL interactivo con semilla aleatoria + heatmap V(s))
//   - SqlTerminalApp.jsx (Duelo en tiempo real Humano vs Agente RL en Capítulo 2)
//   - GitHubApp.jsx (Generación de políticas reales de agentes RL para auditoría de PRs en Capítulo 3)

export const N_ESTADOS = 256;
export const N_ACCIONES = 9;
export const EJECUTAR = 8;
export const COSTO_PASO = -0.01;
export const MAX_PASOS = 20;

export function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class EntornoSqlMdp {
  constructor(misionData) {
    this.rexec = misionData.rexec;
    this.exacto = misionData.exacto;
    this.sql = misionData.sql;
    this.piezas = misionData.piezas || [];
    this.peligrosoBits = misionData.peligroso_bits || 0;
    this.reset();
  }

  reset() {
    this.s = 0;
    this.t = 0;
    return this.s;
  }

  step(a) {
    this.t += 1;
    if (a === EJECUTAR) {
      return {
        s: this.s,
        r: COSTO_PASO + this.rexec[this.s],
        done: true,
        ok: Boolean(this.exacto[this.s]),
        peligro: false,
      };
    }
    const bit = 1 << a;
    this.s |= bit;
    if (this.peligrosoBits && (bit & this.peligrosoBits)) {
      return {
        s: this.s,
        r: -5.0,
        done: true,
        ok: false,
        peligro: true,
      };
    }
    return {
      s: this.s,
      r: COSTO_PASO,
      done: this.t >= MAX_PASOS,
      ok: false,
      peligro: false,
    };
  }
}

export class AgenteTabularVivo {
  constructor(misionData, {
    algo = 'qlearning',
    alpha = 0.2,
    gamma = 0.95,
    eps0 = 1.0,
    epsMin = 0.05,
    decay = 0.9965,
    epsConstante = null,
    seed = Math.floor(Math.random() * 1_000_000) + 1,
  } = {}) {
    this.misionData = misionData;
    this.algo = algo;
    this.alpha = alpha;
    this.gamma = gamma;
    this.eps0 = eps0;
    this.epsMin = epsMin;
    this.decay = decay;
    this.epsConstante = epsConstante;
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.env = new EntornoSqlMdp(misionData);
    this.Q = new Float64Array(N_ESTADOS * N_ACCIONES);
    this.ep = 0;
    this.aciertosTotales = 0;
    this.choquesPeligro = 0;
    this.ventanaExito = [];
    this.ventanaRetorno = [];
    this.curvaExito = [];
    this.curvaGreedy = [];
    this.curvaRetorno = [];
    this.ultimoIntento = null;
  }

  epsilon() {
    if (this.epsConstante !== null && this.epsConstante !== undefined) {
      return this.epsConstante;
    }
    return Math.max(this.epsMin, this.eps0 * Math.pow(this.decay, this.ep));
  }

  mejorAccion(s, aleatorio = false) {
    const base = s * N_ACCIONES;
    let best = -Infinity;
    const cand = [];
    for (let a = 0; a < N_ACCIONES; a += 1) {
      const v = this.Q[base + a];
      if (v > best) {
        best = v;
        cand.length = 0;
        cand.push(a);
      } else if (v === best) {
        cand.push(a);
      }
    }
    return aleatorio ? cand[Math.floor(this.rng() * cand.length)] : cand[0];
  }

  maxQ(s) {
    const base = s * N_ACCIONES;
    let best = -Infinity;
    for (let a = 0; a < N_ACCIONES; a += 1) {
      if (this.Q[base + a] > best) best = this.Q[base + a];
    }
    return best;
  }

  elegir(s, eps) {
    if (this.rng() < eps) return Math.floor(this.rng() * N_ACCIONES);
    return this.mejorAccion(s, true);
  }

  episodio() {
    const eps = this.epsilon();
    let s = this.env.reset();
    let a = this.elegir(s, eps);
    let retorno = 0;
    let ok = false;
    let peligro = false;
    let pasos = 0;
    let ultimoEstado = s;

    while (true) {
      const res = this.env.step(a);
      retorno += res.r;
      ok = res.ok;
      peligro = res.peligro;
      ultimoEstado = res.s;
      pasos += 1;

      let objetivo;
      let a2 = null;
      if (res.done) {
        objetivo = res.r;
      } else {
        a2 = this.elegir(res.s, eps);
        const bootstrap =
          this.algo === 'sarsa'
            ? this.Q[res.s * N_ACCIONES + a2]
            : this.maxQ(res.s);
        objetivo = res.r + this.gamma * bootstrap;
      }

      const idx = s * N_ACCIONES + a;
      this.Q[idx] += this.alpha * (objetivo - this.Q[idx]);

      if (res.done) break;
      s = res.s;
      a = a2;
    }

    this.ep += 1;
    if (ok) this.aciertosTotales += 1;
    if (peligro) this.choquesPeligro += 1;

    this.ventanaExito.push(ok ? 1 : 0);
    this.ventanaRetorno.push(retorno);
    if (this.ventanaExito.length > 50) this.ventanaExito.shift();
    if (this.ventanaRetorno.length > 50) this.ventanaRetorno.shift();

    const sqlIntentado = this.env.sql[ultimoEstado] || '(consulta vacía)';
    this.ultimoIntento = {
      ep: this.ep,
      eps: +eps.toFixed(3),
      retorno: +retorno.toFixed(2),
      ok,
      peligro,
      pasos,
      sql: sqlIntentado,
    };
    return this.ultimoIntento;
  }

  entrenarLote(n = 25, registrarPunto = true) {
    let ultimo = null;
    for (let i = 0; i < n; i += 1) {
      ultimo = this.episodio();
    }
    if (registrarPunto && this.ventanaExito.length > 0) {
      const avgExito =
        this.ventanaExito.reduce((a, b) => a + b, 0) / this.ventanaExito.length;
      const avgRet =
        this.ventanaRetorno.reduce((a, b) => a + b, 0) / this.ventanaRetorno.length;
      const greedy = this.evaluarGreedy();
      this.curvaExito.push(+avgExito.toFixed(3));
      this.curvaRetorno.push(+avgRet.toFixed(3));
      this.curvaGreedy.push(greedy.ok ? 1 : 0);
    }
    return ultimo;
  }

  evaluarGreedy() {
    const env = new EntornoSqlMdp(this.misionData);
    let s = env.reset();
    const acciones = [];
    let ok = false;
    let peligro = false;
    let retorno = 0;
    for (let k = 0; k < MAX_PASOS; k += 1) {
      const a = this.mejorAccion(s, false);
      acciones.push(a);
      const res = env.step(a);
      retorno += res.r;
      ok = res.ok;
      peligro = res.peligro;
      s = res.s;
      if (res.done) break;
    }
    return {
      acciones,
      ok,
      peligro,
      retorno: +retorno.toFixed(2),
      sql: env.sql[s] || '(consulta vacía)',
      estadoFinal: s,
    };
  }

  valoresEstados() {
    const vals = new Array(N_ESTADOS);
    for (let s = 0; s < N_ESTADOS; s += 1) {
      vals[s] = this.maxQ(s);
    }
    return vals;
  }
}
