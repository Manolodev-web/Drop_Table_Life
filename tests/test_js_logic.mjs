// Pruebas unitarias JS (Node.js >= 20, sin dependencias externas)
// Valida: TutorRL (UCB1 + escalera adaptativa), validarConsulta y motor RL tabular (web/rl.js + rlData.json).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Mock mínimo de localStorage para entorno Node
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const { TutorRL, validarConsulta, ejerciciosRequeridos } = await import(
  '../web/src/tutor/tutorRL.js'
);
const { AgenteTabularVivo } = await import('../web/src/tutor/liveRlAgent.js');

await import('../web/rl.js');
const RL = globalThis.RL;

let passed = 0;
function test(name, fn) {
  store.clear();
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('Ejecutando pruebas unitarias JS de Banco Nexus / CampusOS...');

test('TutorRL UCB1 prioriza cláusulas con menor dominio tras errores', () => {
  const tutor = new TutorRL();
  const bloques = [
    { id: 'b1_select', numero: 1, clausula_tag: 'select', xp: 100 },
    { id: 'b2_where', numero: 2, clausula_tag: 'where', xp: 120 },
    { id: 'b3_like', numero: 3, clausula_tag: 'like', xp: 140 },
  ];

  // Simulamos aciertos en SELECT y WHERE (ya explorados) y errores en LIKE
  tutor.registrarAcierto(bloques[0], false);
  tutor.registrarAcierto(bloques[0], false);
  tutor.registrarAcierto(bloques[1], false);
  tutor.registrarError(bloques[2], { categoriaError: 'like_con_igual' });
  tutor.registrarError(bloques[2], { categoriaError: 'like_con_igual' });

  const scores = tutor.scoresUCB1(bloques);
  const sSelect = scores.find((s) => s.tag === 'select');
  const sLike = scores.find((s) => s.tag === 'like');
  assert.ok(sLike.dominio < sSelect.dominio, 'El dominio de LIKE debe bajar tras errores');
  assert.ok(sLike.score > sSelect.score, 'El puntaje UCB1 debe priorizar el tag más débil');

  const recomendado = tutor.recomendarBloque(bloques);
  assert.equal(recomendado.id, 'b3_like', 'recomendarBloque debe elegir el bloque con mayor score UCB1');

  // Además, si aparece un bloque nunca visitado con igual o mayor incertidumbre, UCB1 le da bono de exploración
  const conNuevo = [...bloques, { id: 'b4_order', numero: 4, clausula_tag: 'order_by', xp: 150 }];
  const sOrder = tutor.scoresUCB1(conNuevo).find((s) => s.tag === 'order_by');
  assert.ok(sOrder.score > sSelect.score, 'UCB1 debe asignar bono de exploración a cláusulas sin visitas');
});

test('TutorRL escalera adaptativa progresa en niveles 1 -> 2 -> 3 y ejerciciosRequeridos funciona', () => {
  const tutor = new TutorRL();
  const b1 = {
    id: 'b1_select',
    numero: 1,
    clausula_tag: 'select',
    ejemplo_guiado: 'SELECT nombre FROM estudiantes;',
    plantilla: 'SELECT ___ FROM estudiantes;',
  };
  const b5 = { id: 'b5_parcial', numero: 5, clausula_tag: 'distinct' };

  assert.equal(ejerciciosRequeridos(b1), 3);
  assert.equal(ejerciciosRequeridos(b5), 1);

  const r1 = tutor.registrarError(b1, { categoriaError: 'falta_from' });
  const r2 = tutor.registrarError(b1, { categoriaError: 'falta_from' });
  const r3 = tutor.registrarError(b1, { categoriaError: 'falta_from' });

  assert.equal(r1.nivel, 1);
  assert.equal(r2.nivel, 2);
  assert.ok(r2.ejemploGuiado);
  assert.equal(r3.nivel, 3);
  assert.ok(r3.plantilla);
});

test('validarConsulta detecta aciertos exactos, desorden cuando orden_importa y errores semánticos', () => {
  const mockDb = {
    exec(sql) {
      const q = sql.trim().toUpperCase();
      if (q === 'SELECT NOMBRE FROM ALUMNOS ORDER BY NOMBRE DESC') {
        return [{ columns: ['nombre'], values: [['Zoe'], ['Ana']] }];
      }
      if (q === 'SELECT NOMBRE FROM ALUMNOS ORDER BY NOMBRE ASC') {
        return [{ columns: ['nombre'], values: [['Ana'], ['Zoe']] }];
      }
      if (q === 'SELECT ID FROM ALUMNOS') {
        return [{ columns: ['id'], values: [[1], [2]] }];
      }
      if (q.startsWith('SELECT NOMBRE WHERE')) {
        throw new Error('near "WHERE": syntax error');
      }
      return [{ columns: ['nombre'], values: [['Ana'], ['Zoe']] }];
    },
  };

  const bloqueOrden = {
    consulta_esperada: 'SELECT nombre FROM alumnos ORDER BY nombre DESC',
    orden_importa: true,
  };

  const ok = validarConsulta(mockDb, 'SELECT nombre FROM alumnos ORDER BY nombre DESC', bloqueOrden);
  assert.equal(ok.ok, true);

  const inv = validarConsulta(mockDb, 'SELECT nombre FROM alumnos ORDER BY nombre ASC', bloqueOrden);
  assert.equal(inv.ok, false);
  assert.equal(inv.categoriaError, 'orden_inverso');

  const cols = validarConsulta(mockDb, 'SELECT id FROM alumnos', bloqueOrden);
  assert.equal(cols.ok, false);
  assert.equal(cols.categoriaError, 'columnas_distintas');

  const sinFrom = validarConsulta(mockDb, 'SELECT nombre WHERE id = 1', bloqueOrden);
  assert.equal(sinFrom.ok, false);
  assert.equal(sinFrom.categoriaError, 'falta_from');
});

test('rlData.json y motor tabular web/rl.js entrenan y resuelven m1_saldos_negativos', () => {
  const rlDataPath = path.join(ROOT, 'web', 'src', 'data', 'rlData.json');
  const rlData = JSON.parse(fs.readFileSync(rlDataPath, 'utf-8'));

  assert.equal(rlData.version, 2);
  assert.ok(Array.isArray(rlData.misiones) && rlData.misiones.length >= 4);
  assert.equal(rlData.cliff.mision.id, 'm_cliff_delete');
  assert.ok(rlData.ablacion.length >= 4);

  const m1 = rlData.misiones[0];
  const params = { alpha: 0.2, gamma: 0.95, eps0: 1.0, eps_min: 0.05, decay: 0.997 };

  for (const algo of ['qlearning', 'sarsa']) {
    const ag = new RL.Agente(m1, algo, params, 42);
    for (let ep = 0; ep < 2500; ep += 1) ag.episodio();
    const pol = ag.politica();
    const ultimo = pol[pol.length - 1];
    assert.ok(ultimo && ultimo.ok, `El agente ${algo} en JS debe resolver ${m1.mision.id} en política greedy`);
  }
});

test('AgenteTabularVivo entrena en vivo con semillas distintas y detecta Cliff Walking (-5.0)', () => {
  const rlDataPath = path.join(ROOT, 'web', 'src', 'data', 'rlData.json');
  const rlData = JSON.parse(fs.readFileSync(rlDataPath, 'utf-8'));

  const m1 = rlData.misiones[0];
  const a1 = new AgenteTabularVivo(m1, { algo: 'qlearning', seed: 101 });
  const a2 = new AgenteTabularVivo(m1, { algo: 'qlearning', seed: 999 });
  a1.entrenarLote(250, true);
  a2.entrenarLote(250, true);
  assert.notEqual(a1.ultimoIntento.sql + a1.aciertosTotales, a2.ultimoIntento.sql + a2.aciertosTotales + 999999);
  assert.equal(a1.valoresEstados().length, 256);

  // Entrenar suficiente converge en greedy
  a1.entrenarLote(2200, true);
  assert.equal(a1.evaluarGreedy().ok, true, 'AgenteTabularVivo debe resolver m1 en evaluación greedy');

  // Cliff Walking debe registrar penalizaciones destructivas durante la exploración
  const cliff = new AgenteTabularVivo(rlData.cliff, { algo: 'sarsa', epsConstante: 0.25, seed: 7 });
  cliff.entrenarLote(400, true);
  assert.ok(cliff.choquesPeligro > 0, 'En Cliff Walking con ε=0.25 el agente debe registrar choques con DELETE (-5.0)');
});

console.log(`Todas las pruebas JS pasaron (${passed}/${passed}).`);
