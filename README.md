# Banco Nexus / CampusOS (`DROP TABLE Life;`)

Juego educativo de SQL ambientado en una universidad (`CampusOS` · Nivel 1) y un banco (`Banco Nexus` · Niveles 2 y 3), donde agentes reales de **aprendizaje por refuerzo** (**Q-Learning** y **SARSA** tabulares) y un **Tutor RL con bandit UCB1** aprenden y compiten sobre el mismo dominio SQL.

## Stack Oficial (Despliegue 100 % estático en Vercel Free)

Diseñado para ejecutarse completamente en el navegador sin servidores persistentes ni WebSockets:
- **Escena 3D (escritorio atmosférico):** Three.js (`DeskScene.jsx`).
- **Interfaz 2D (OS simulado):** Vite + Preact + Tailwind CSS.
- **Motor SQL en navegador:** `sql.js` (SQLite en WebAssembly con validación real por resultado de filas/columnas).
- **Motor RL offline (Python 3):** `rl/env.py` + `rl/train.py` (Q-Learning, SARSA, evaluación *greedy* periódica $\varepsilon = 0$, IC 95 % sobre 20 semillas, *Cliff Walking* SQL y estudio de ablación), exportando a `web/src/data/rlData.json` (empaquetado por Vite en el build de producción) y `web/data.js`.
- **Motor RL en vivo (navegador):**
  - `web/src/tutor/icpcRlEngine.js`: rivales Diego (Q-Learning) y Valeria (SARSA) ejecutando actualizaciones de Bellman reales sobre los MDP SQL de 256 estados.
  - `web/src/tutor/tutorRL.js`: Tutor adaptativo con política **Multi-Armed Bandit UCB1** y escalera pedagógica de 3 niveles.
  - `web/src/components/Apps/RlPanelApp.jsx`: panel interactivo con curvas *greedy* + bandas IC 95 %, política ordenada SQL, escenario *Cliff Walking* y tabla de ablación.

## Formulación MDP (ver `rl/env.py`)

- **Estado ($s$):** máscara de 8 bits con las piezas SQL seleccionadas ($2^8 = 256$ estados).
- **Acciones ($a$):** 8 piezas SQL (cláusulas `SELECT`, `FROM`, `JOIN`, `WHERE`, `GROUP BY`, `ORDER BY`, o cláusulas destructivas como `DELETE`) + acción terminal `EJECUTAR`.
- **Recompensa ($r$):** `-0.01` por paso; al ejecutar: `+1.0` si el resultado SQL es exacto, parcial según similitud de filas, `-0.5` si es inválida; en el escenario *Cliff Walking*, elegir una cláusula destructiva (`DELETE`/`DROP`) termina el episodio inmediatamente con `-5.0`.
- **Orden lógico SQL:** `ordenar_piezas_sql()` formatea la política aprendida en el orden canónico `SELECT → FROM → JOIN → WHERE → GROUP BY → HAVING → ORDER BY → EJECUTAR`.

## Resultados Experimentales (20 semillas, evaluación greedy $\varepsilon = 0$, IC 95 % de Wilson)

| Misión | Q-Learning (IC 95 % Wilson) | SARSA (IC 95 % Wilson) | Azar |
|---|---|---|---|
| `m1_saldos_negativos` | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 5.04 % |
| `m2_mayores_ahorradores` | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 95.0 % `[76.4 %, 99.1 %]` (19/20) | 1.83 % |
| `m3_clientes_por_ciudad` | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 1.52 % |
| `m4_total_depositos` | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 100.0 % `[83.9 %, 100.0 %]` (20/20) | 3.84 % |
| `m_cliff_delete` *(Cliff Walking 4×8, `DELETE = -10.0`, $\varepsilon = 0.15$)* | Retorno online `-2.523 ± 0.397` · `444.1` caídas · Greedy `+0.560` | **Retorno online `-0.460 ± 0.307`** · `105.4` caídas · Greedy `-0.030` | 1.18 % |

Además, `rl/train.py` genera un estudio de ablación sobre $\alpha \in \{0.1, 0.2, 0.4\}$ y $\gamma \in \{0.85, 0.95\}$ midiendo **AUC** y **episodio de convergencia ($\ge 90\%$)**, y exporta únicamente `web/src/data/rlData.json` (sin duplicar `web/data.js`).

## Cómo ejecutarlo en local

```bash
# 1. (Opcional) Re-entrenar los agentes RL en Python y regenerar web/src/data/rlData.json
python rl/train.py

# 2. Instalar dependencias del frontend y levantar Vite en desarrollo
cd web
npm install
npm run dev

# 3. Generar el build estático de producción (web/dist/)
npm run build
```

## Pruebas automatizadas (CI)

```bash
# Pruebas de contratos, entorno MDP y datos RL (Python)
pytest -v

# Pruebas unitarias del Tutor RL (UCB1), validador SQL y motor RL tabular (Node.js >= 20)
node tests/test_js_logic.mjs
```

## Despliegue en Vercel Free (Hobby)

Configuración recomendada al importar el repositorio en Vercel:
- **Framework Preset:** `Vite`
- **Root Directory:** `web`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`

## Estructura del repositorio

```text
rl/        Entorno MDP (env.py) y entrenamiento con IC 95%, Cliff Walking y ablación (train.py)
web/       App Vite + Preact + Three.js + sql.js (src/, public/, rl.js, data.js)
missions/  Catálogo de misiones bancarias y esquema SQL
content/   Lecciones y 3 variantes de BD del Nivel 1 (nivel1_variantes.json)
tests/     Pruebas Python (test_contratos.py) y Node JS (test_js_logic.mjs)
docs/      Guion, contratos y arquitectura
```
