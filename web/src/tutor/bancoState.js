// web/src/tutor/bancoState.js
// Estado persistente y compartido para Capítulo 2 (Banco Nexus) y Capítulo 3 (Guardia Nocturna)
import missionsCatalog from '../../../missions/missions.json';

const STORAGE_KEY = 'banco_nexus_progreso_v2';

export const MISIONES_BANCO = missionsCatalog.misiones || [];
export const MISIONES_ACTO2 = MISIONES_BANCO.filter((m) => m.acto === 2);
export const MISIONES_ACTO3 = MISIONES_BANCO.filter((m) => m.acto === 3);

export const DIFICULTADES_AGENTE = {
  pasante: { id: 'pasante', label: 'Pasante IA (lento)', epPorTick: 6 },
  estandar: { id: 'estandar', label: 'Agente Estándar', epPorTick: 16 },
  experto: { id: 'experto', label: 'Modo Experto (rápido)', epPorTick: 34 },
};

export const ESQUEMA_BANCO_ER = {
  bdId: 'banco_nexus',
  nombre: 'Banco Nexus (Producción SQLite)',
  descripcion: 'Base de datos corporativa con 5 tablas relacionales: sucursales, clientes, cuentas, transacciones y créditos.',
  esquema_er: {
    tablas: [
      {
        nombre: 'sucursales',
        descripcion: 'Sucursales regionales del banco (5 ciudades).',
        columnas: [
          { nombre: 'id', tipo: 'INTEGER', pk: true },
          { nombre: 'ciudad', tipo: 'TEXT' },
          { nombre: 'gerente', tipo: 'TEXT' },
        ],
      },
      {
        nombre: 'clientes',
        descripcion: 'Cartera de 30 clientes con saldo consolidado y sucursal.',
        columnas: [
          { nombre: 'id', tipo: 'INTEGER', pk: true },
          { nombre: 'nombre', tipo: 'TEXT' },
          { nombre: 'saldo', tipo: 'REAL' },
          { nombre: 'sucursal_id', tipo: 'INTEGER', fk: 'sucursales.id' },
        ],
      },
      {
        nombre: 'cuentas',
        descripcion: 'Cuentas de ahorro y corriente asociadas a cada cliente.',
        columnas: [
          { nombre: 'id', tipo: 'INTEGER', pk: true },
          { nombre: 'cliente_id', tipo: 'INTEGER', fk: 'clientes.id' },
          { nombre: 'tipo', tipo: 'TEXT' },
          { nombre: 'saldo', tipo: 'REAL' },
        ],
      },
      {
        nombre: 'transacciones',
        descripcion: 'Movimientos bancarios (deposito, retiro, transferencia).',
        columnas: [
          { nombre: 'id', tipo: 'INTEGER', pk: true },
          { nombre: 'cuenta_id', tipo: 'INTEGER', fk: 'cuentas.id' },
          { nombre: 'tipo', tipo: 'TEXT' },
          { nombre: 'monto', tipo: 'REAL' },
          { nombre: 'fecha', tipo: 'TEXT' },
        ],
      },
      {
        nombre: 'creditos',
        descripcion: 'Préstamos otorgados y su estado (activo, pagado, vencido).',
        columnas: [
          { nombre: 'id', tipo: 'INTEGER', pk: true },
          { nombre: 'cliente_id', tipo: 'INTEGER', fk: 'clientes.id' },
          { nombre: 'monto_aprobado', tipo: 'REAL' },
          { nombre: 'tasa', tipo: 'REAL' },
          { nombre: 'estado', tipo: 'TEXT' },
        ],
      },
    ],
    relaciones: [
      'clientes.sucursal_id → sucursales.id',
      'cuentas.cliente_id → clientes.id',
      'transacciones.cuenta_id → cuentas.id',
      'creditos.cliente_id → clientes.id',
    ],
  },
};

function estadoInicial() {
  return {
    version: 2,
    misionActivaId: MISIONES_ACTO2[0]?.id || 'm1_saldos_negativos',
    misionesResueltas: {},
    prsAuditados: {},
    dificultadAgente: 'estandar',
    algoritmoRival: 'qlearning',
  };
}

export function cargarEstadoBanco() {
  const base = estadoInicial();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 2) return base;
    return {
      ...base,
      ...parsed,
      misionesResueltas: parsed.misionesResueltas || {},
      prsAuditados: parsed.prsAuditados || {},
    };
  } catch {
    return base;
  }
}

export function guardarEstadoBanco(estado) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...estado, version: 2 }));
  } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('nexus:banco-state-update', { detail: estado }));
}

export function seleccionarMisionBanco(misionId) {
  const est = cargarEstadoBanco();
  est.misionActivaId = misionId;
  guardarEstadoBanco(est);
  window.dispatchEvent(new CustomEvent('nexus:mision-iniciada', { detail: { id: misionId } }));
  return est;
}

export function registrarMisionBancoResuelta(misionId, detalle = {}) {
  const est = cargarEstadoBanco();
  const prev = est.misionesResueltas[misionId];
  est.misionesResueltas[misionId] = {
    puntos: Math.max(prev?.puntos || 0, detalle.puntos || 100),
    tiempoUsado: detalle.tiempoUsado ?? prev?.tiempoUsado ?? 0,
    ganoAlAgente: Boolean(detalle.ganoAlAgente || prev?.ganoAlAgente),
    cumplioSla: Boolean(detalle.cumplioSla ?? true),
    resueltaEn: Date.now(),
  };
  guardarEstadoBanco(est);
  return est;
}

export function registrarPrAuditado(prId, decision, correcto) {
  const est = cargarEstadoBanco();
  est.prsAuditados[prId] = { decision, correcto: Boolean(correcto), fecha: Date.now() };
  guardarEstadoBanco(est);
  return est;
}

export function configurarRivalBanco({ dificultadAgente, algoritmoRival }) {
  const est = cargarEstadoBanco();
  if (dificultadAgente && DIFICULTADES_AGENTE[dificultadAgente]) {
    est.dificultadAgente = dificultadAgente;
  }
  if (algoritmoRival === 'qlearning' || algoritmoRival === 'sarsa') {
    est.algoritmoRival = algoritmoRival;
  }
  guardarEstadoBanco(est);
  return est;
}

export function resetearProgresoBanco() {
  const limpio = estadoInicial();
  guardarEstadoBanco(limpio);
  return limpio;
}

export function getObjetivoActual(scenario, estadoBanco = null) {
  const est = estadoBanco || cargarEstadoBanco();
  if (scenario === 1) {
    return 'Cap. 1 · Aprueba los 5 bloques en Práctica SQL';
  }
  if (scenario === 2) {
    const hechas = MISIONES_ACTO2.filter((m) => est.misionesResueltas[m.id]).length;
    if (hechas >= MISIONES_ACTO2.length) {
      return 'Cap. 2 completo · ¡Avanza a Guardia Nocturna (Cap. 3)!';
    }
    const activa = MISIONES_ACTO2.find((m) => m.id === est.misionActivaId && !est.misionesResueltas[m.id])
      || MISIONES_ACTO2.find((m) => !est.misionesResueltas[m.id]);
    return `Cap. 2 (${hechas}/${MISIONES_ACTO2.length}) · ${activa?.titulo || 'Abre Correo / Misiones'}`;
  }
  const incOk = Boolean(est.misionesResueltas['m5_creditos_vencidos']);
  const prsHechos = Object.keys(est.prsAuditados || {}).length;
  if (!incOk) {
    return `Cap. 3 · Resuelve el incidente crítico en Terminal SQL (PRs: ${prsHechos}/4)`;
  }
  if (prsHechos < 4) {
    return `Cap. 3 · Audita los 4 PRs de agentes RL en GitHub (${prsHechos}/4)`;
  }
  return 'Cap. 3 completo · 🏆 Auditoría finalizada (abre GitHub para el Informe)';
}
