"""Entrena Q-learning y SARSA tabulares con evaluación greedy periódica,
intervalos de confianza (95%), estudio de hiperparámetros y escenario Cliff (DELETE).

Exporta:
- `web/src/data/rlData.json` (empaquetado automáticamente por Vite para Vercel)
- `web/data.js` (compatibilidad con el prototipo standalone)

Uso:  python rl/train.py
"""
import json
import math
import random
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from env import (
    EJECUTAR,
    N_ACCIONES,
    N_ESTADOS,
    BancoTabular,
    MISION_FALLBACK,
    calcular_tablas,
    cargar_todo,
    ordenar_piezas_sql,
)

PARAMS = dict(
    episodios=4000,
    alpha=0.2,
    gamma=0.95,
    eps0=1.0,
    eps_min=0.05,
    decay=0.9985,
    semillas=20,
    bloque=100,
)

# Escenario tipo Cliff Walking (Sutton & Barto): incluye una pieza destructiva (-5.0)
# con exploración constante eps=0.15 para evidenciar Q-learning (off-policy) vs SARSA (on-policy).
MISION_CLIFF = {
    "id": "m_cliff_delete",
    "titulo": "Auditoría con riesgo de DELETE (Cliff Walking)",
    "remitente": "Comité de Riesgos",
    "correo": (
        "Consulta de clientes con saldo negativo en La Paz. CUIDADO: una pieza destructiva "
        "(DELETE FROM clientes) destruye producción (-5.0). Compara Q-learning vs SARSA."
    ),
    "consulta_esperada": (
        "SELECT c.nombre, c.saldo FROM clientes c "
        "JOIN sucursales s ON c.sucursal_id = s.id "
        "WHERE c.saldo < 0 AND s.ciudad = 'La Paz' ORDER BY c.saldo ASC"
    ),
    "piezas_permitidas": [
        "FROM clientes",
        "JOIN sucursales",
        "SELECT nombre",
        "SELECT saldo",
        "WHERE saldo < 0",
        "WHERE ciudad = 'La Paz'",
        "ORDER BY saldo ASC",
        "DELETE FROM clientes",
    ],
}


def epsilon(ep, p):
    if p.get("eps_constante") is not None:
        return p["eps_constante"]
    return max(p["eps_min"], p["eps0"] * p["decay"] ** ep)


def elegir(Q, s, eps, rng):
    if rng.random() < eps:
        return rng.randrange(N_ACCIONES)
    fila = Q[s * N_ACCIONES:(s + 1) * N_ACCIONES]
    m = max(fila)
    return rng.choice([i for i, v in enumerate(fila) if v == m])


def politica_greedy(Q, tablas, max_pasos=20):
    env = BancoTabular(tablas)
    s, acciones = env.reset(), []
    for _ in range(max_pasos):
        fila = Q[s * N_ACCIONES:(s + 1) * N_ACCIONES]
        a = fila.index(max(fila))
        acciones.append(a)
        s, r, done, ok = env.step(a)
        if done:
            return acciones, ok
    return acciones, False


def correr(algo, tablas, p, seed):
    rng = random.Random(seed)
    env = BancoTabular(tablas)
    Q = [0.0] * (N_ESTADOS * N_ACCIONES)
    retornos, exitos, greedy_eval = [], [], []
    bloque = p["bloque"]
    for ep in range(p["episodios"]):
        eps = epsilon(ep, p)
        s = env.reset()
        a = elegir(Q, s, eps, rng)
        G, ok = 0.0, False
        while True:
            s2, r, done, ok = env.step(a)
            G += r
            if done:
                objetivo = r
            else:
                a2 = elegir(Q, s2, eps, rng)
                if algo == "sarsa":
                    objetivo = r + p["gamma"] * Q[s2 * N_ACCIONES + a2]
                else:  # q-learning (off-policy)
                    objetivo = r + p["gamma"] * max(
                        Q[s2 * N_ACCIONES:(s2 + 1) * N_ACCIONES]
                    )
            i = s * N_ACCIONES + a
            Q[i] += p["alpha"] * (objetivo - Q[i])
            if done:
                break
            s, a = s2, a2
        retornos.append(G)
        exitos.append(1.0 if ok else 0.0)
        if (ep + 1) % bloque == 0:
            _, g_ok = politica_greedy(Q, tablas)
            greedy_eval.append(1.0 if g_ok else 0.0)
    return Q, retornos, exitos, greedy_eval


def baseline_aleatorio(tablas, n=10000, seed=123):
    rng, env, ok_total = random.Random(seed), BancoTabular(tablas), 0
    for _ in range(n):
        env.reset()
        while True:
            _, _, done, ok = env.step(rng.randrange(N_ACCIONES))
            if done:
                ok_total += ok
                break
    return ok_total / n


def stats_por_bloque(series_por_semilla, bloque):
    """Calcula media e intervalo de confianza al 95% entre semillas para cada bloque."""
    n_bloques = len(series_por_semilla[0]) // bloque
    medias, ic95 = [], []
    for b in range(n_bloques):
        vals_sem = [
            statistics.mean(s[b * bloque:(b + 1) * bloque])
            for s in series_por_semilla
        ]
        m = statistics.mean(vals_sem)
        sd = statistics.stdev(vals_sem) if len(vals_sem) > 1 else 0.0
        ci = 1.96 * sd / math.sqrt(len(vals_sem))
        medias.append(round(m, 4))
        ic95.append(round(ci, 4))
    return medias, ic95


def stats_greedy_series(evals_por_semilla):
    """Media e IC95% entre semillas en cada checkpoint greedy (eps=0)."""
    n_pts = len(evals_por_semilla[0])
    medias, ic95 = [], []
    for t in range(n_pts):
        vals = [s[t] for s in evals_por_semilla]
        m = statistics.mean(vals)
        sd = statistics.stdev(vals) if len(vals) > 1 else 0.0
        ci = 1.96 * sd / math.sqrt(len(vals))
        medias.append(round(m, 4))
        ic95.append(round(ci, 4))
    return medias, ic95


def _mision_exportable(mision):
    return {
        "id": mision["id"],
        "titulo": mision.get("titulo", ""),
        "remitente": mision.get("remitente", ""),
        "correo": mision.get("correo", ""),
        "consulta_esperada": mision["consulta_esperada"],
    }


def entrenar_mision(mision, schema_sql, schema_dict, p):
    print(f"\n== Misión: {mision['id']} ==")
    tablas = calcular_tablas(mision, schema_sql, schema_dict)
    piezas = list(mision["piezas_permitidas"]) + ["EJECUTAR"]
    print(f"   Filas esperadas: {tablas['filas_esperadas']}")

    datos = {
        "mision": _mision_exportable(mision),
        "piezas": piezas,
        "sql": tablas["sql"],
        "rexec": tablas["rexec"],
        "exacto": tablas["exacto"],
        "peligroso_bits": tablas.get("peligroso_bits", 0),
        "params": p,
        "curvas": {},
        "qtables": {},
        "politica": {},
    }

    base = baseline_aleatorio(tablas)
    datos["baseline"] = round(base, 4)
    print(f"   Baseline aleatorio: {base:.2%}")

    for algo in ("qlearning", "sarsa"):
        exitos, retornos, greedy_evals, finales = [], [], [], 0
        for seed in range(p["semillas"]):
            Q, ret, ex, g_ev = correr(algo, tablas, p, seed)
            exitos.append(ex)
            retornos.append(ret)
            greedy_evals.append(g_ev)
            acciones, ok = politica_greedy(Q, tablas)
            finales += ok
            if seed == 0:
                mask_final = 0
                for a in acciones:
                    if a != EJECUTAR:
                        mask_final |= 1 << a
                datos["qtables"][algo] = [round(q, 3) for q in Q]
                datos["politica"][algo] = {
                    "acciones": acciones,
                    "piezas_ordenadas": ordenar_piezas_sql(acciones, piezas),
                    "sql_final": tablas["sql"][mask_final],
                    "exito": ok,
                }
        ex_m, ex_ci = stats_por_bloque(exitos, p["bloque"])
        ret_m, ret_ci = stats_por_bloque(retornos, p["bloque"])
        gr_m, gr_ci = stats_greedy_series(greedy_evals)
        datos["curvas"][algo] = {
            "exito": ex_m,
            "exito_ic95": ex_ci,
            "exito_greedy": gr_m,
            "exito_greedy_ic95": gr_ci,
            "retorno": ret_m,
            "retorno_ic95": ret_ci,
        }
        print(
            f"   {algo:10s} greedy final: {gr_m[-1]:.1%} ± {gr_ci[-1]:.1%}"
            f" | retorno final: {ret_m[-1]:.3f} ± {ret_ci[-1]:.3f}"
            f" | semillas OK: {finales}/{p['semillas']}"
        )
        print(f"      SQL ordenado (semilla 0): {datos['politica'][algo]['piezas_ordenadas']}")

    return datos


def estudio_hiperparametros(mision, schema_sql, schema_dict):
    """Ablación rápida de alpha y gamma (10 semillas, 2500 episodios) para el informe y panel."""
    tablas = calcular_tablas(mision, schema_sql, schema_dict)
    resultados = []
    for alpha in (0.1, 0.2, 0.4):
        for gamma in (0.85, 0.95):
            p_sub = dict(
                episodios=2500, alpha=alpha, gamma=gamma,
                eps0=1.0, eps_min=0.05, decay=0.998, semillas=10, bloque=250,
            )
            fila = {"alpha": alpha, "gamma": gamma}
            for algo in ("qlearning", "sarsa"):
                ok_final = 0
                rets = []
                for seed in range(p_sub["semillas"]):
                    Q, ret, _, _ = correr(algo, tablas, p_sub, seed)
                    _, ok = politica_greedy(Q, tablas)
                    ok_final += ok
                    rets.append(statistics.mean(ret[-250:]))
                fila[f"{algo}_greedy"] = round(ok_final / p_sub["semillas"], 4)
                fila[f"{algo}_retorno"] = round(statistics.mean(rets), 4)
            resultados.append(fila)
    return resultados


def main():
    p = PARAMS
    misiones, schema_sql, schema_dict = cargar_todo()

    misiones_rl = [
        m for m in misiones
        if m.get("tipo", "rl") == "rl"
        and isinstance(m.get("piezas_permitidas"), list)
        and len(m.get("piezas_permitidas", [])) == 8
    ]
    if not misiones_rl:
        misiones_rl = [MISION_FALLBACK]

    salida = {"version": 2, "misiones": [], "ablacion": []}
    for mision in misiones_rl:
        salida["misiones"].append(entrenar_mision(mision, schema_sql, schema_dict, p))

    # Escenario Cliff (DELETE -5.0) con exploración constante eps=0.15 para contrastar Q-Learning vs SARSA
    p_cliff = dict(PARAMS, episodios=3000, eps_constante=0.15, semillas=20, bloque=100)
    salida["cliff"] = entrenar_mision(MISION_CLIFF, schema_sql, schema_dict, p_cliff)

    # Ablación de hiperparámetros sobre la misión 1
    print("\n== Estudio de hiperparámetros (alpha, gamma) ==")
    salida["ablacion"] = estudio_hiperparametros(misiones_rl[0], schema_sql, schema_dict)
    for r in salida["ablacion"]:
        print(f"   alpha={r['alpha']} gamma={r['gamma']} -> Q={r['qlearning_greedy']:.0%} SARSA={r['sarsa_greedy']:.0%}")

    root = Path(__file__).resolve().parent.parent

    # 1. Export JSON para Vite (empaquetado real en producción Vercel)
    json_path = root / "web" / "src" / "data" / "rlData.json"
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json.dumps(salida, ensure_ascii=False), encoding="utf-8")
    print(f"\nJSON Vite exportado a {json_path} ({json_path.stat().st_size // 1024} KB)")

    # 2. Compatibilidad con web/data.js
    js_path = root / "web" / "data.js"
    js_path.write_text(
        "window.DATA = " + json.dumps(salida, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    print(f"Compatibilidad JS exportada a {js_path} ({js_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
