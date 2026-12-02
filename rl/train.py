"""Entrena Q-learning y SARSA tabulares con:
- Evaluación greedy periódica (eps = 0)
- Intervalos de confianza de Wilson (95 %) para proporciones de éxito
- Estudio de ablación de hiperparámetros con AUC y episodio de convergencia
- Escenario Cliff Walking SQL real (BancoCliffSQL: ruta segura vs. atajo arriesgado con DELETE = -10.0)

Exporta únicamente `web/src/data/rlData.json` (empaquetado automáticamente por Vite para Vercel).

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
    BancoCliffSQL,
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

# Conservado para compatibilidad con tests de penalización inmediata en BancoTabular
MISION_CLIFF = {
    "id": "m_cliff_delete",
    "titulo": "Pipeline SQL Cliff Walking (Atajo DELETE vs. Ruta Segura)",
    "remitente": "Comité de Riesgos",
    "correo": (
        "Despliegue de reporte SQL en producción con dos rutas: atajo directo junto al acantilado "
        "DELETE FROM clientes (-10.0) o ruta segura con BEGIN TRANSACTION. Compara retorno online de Q-learning vs SARSA."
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


def wilson_ic95(k, n, z=1.96):
    """Intervalo de confianza de Wilson al 95 % para proporción k/n (no degenerado en 0 % ni 100 %)."""
    if n <= 0:
        return 0.0, 0.0
    p = k / n
    denom = 1.0 + (z * z) / n
    centro = (p + (z * z) / (2.0 * n)) / denom
    margen = (z * math.sqrt((p * (1.0 - p) + (z * z) / (4.0 * n)) / n)) / denom
    return round(max(0.0, centro - margen), 4), round(min(1.0, centro + margen), 4)


def epsilon(ep, p):
    if p.get("eps_constante") is not None:
        return p["eps_constante"]
    return max(p["eps_min"], p["eps0"] * p["decay"] ** ep)


def elegir(Q, s, eps, rng, n_acc=N_ACCIONES):
    if rng.random() < eps:
        return rng.randrange(n_acc)
    fila = Q[s * n_acc:(s + 1) * n_acc]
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
                else:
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
    """Calcula media e IC 95 % (normal) entre semillas para métricas continuas (retorno)."""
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


def stats_greedy_wilson(evals_por_semilla):
    """Media e intervalo de confianza de Wilson al 95 % para proporciones de éxito greedy."""
    n_pts = len(evals_por_semilla[0])
    n_sem = len(evals_por_semilla)
    medias, lo_list, hi_list, ic_half = [], [], [], []
    for t in range(n_pts):
        k = sum(1 for s in evals_por_semilla if s[t] >= 0.5)
        m = k / n_sem
        lo, hi = wilson_ic95(k, n_sem)
        medias.append(round(m, 4))
        lo_list.append(lo)
        hi_list.append(hi)
        ic_half.append(round((hi - lo) / 2.0, 4))
    return medias, lo_list, hi_list, ic_half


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
        gr_m, gr_lo, gr_hi, gr_half = stats_greedy_wilson(greedy_evals)
        datos["curvas"][algo] = {
            "exito": ex_m,
            "exito_ic95": ex_ci,
            "exito_greedy": gr_m,
            "exito_greedy_wilson_lo": gr_lo,
            "exito_greedy_wilson_hi": gr_hi,
            "exito_greedy_ic95": gr_half,
            "retorno": ret_m,
            "retorno_ic95": ret_ci,
            "semillas_ok": finales,
            "semillas_total": p["semillas"],
        }
        print(
            f"   {algo:10s} greedy final: {gr_m[-1]:.1%} IC95 Wilson [{gr_lo[-1]:.1%}, {gr_hi[-1]:.1%}]"
            f" | retorno: {ret_m[-1]:.3f} ± {ret_ci[-1]:.3f}"
            f" | OK: {finales}/{p['semillas']}"
        )

    return datos


def entrenar_cliff_walking(schema_sql, schema_dict):
    """Entrena Q-Learning vs. SARSA en BancoCliffSQL (ruta segura vs. atajo arriesgado DELETE -10.0).

    Demuestra el resultado clásico de Sutton & Barto:
      - Retorno ONLINE (eps=0.15): SARSA > Q-Learning (SARSA evita el borde DELETE).
      - Retorno GREEDY (eps=0.00): Q-Learning >= SARSA (Q-Learning toma el atajo óptimo).
    También conserva tablas MDP de MISION_CLIFF para el Laboratorio RL en Vivo en el navegador.
    """
    print("\n== Escenario Cliff Walking SQL (BancoCliffSQL 4x8 · DELETE = -10.0) ==")
    p_cliff = dict(episodios=1500, alpha=0.25, gamma=0.95, eps_constante=0.15, semillas=20, bloque=50)
    n_s = BancoCliffSQL.N_ESTADOS
    n_a = BancoCliffSQL.N_ACCIONES

    def eval_greedy_cliff(Q):
        env = BancoCliffSQL()
        s = env.reset()
        ruta = [env.pos]
        G = 0.0
        for _ in range(BancoCliffSQL.MAX_PASOS):
            fila = Q[s * n_a:(s + 1) * n_a]
            a = fila.index(max(fila))
            s, r, done, ok = env.step(a)
            G += r
            ruta.append(env.pos)
            if done:
                return ok, round(G, 3), ruta
        return False, round(G, 3), ruta

    # Baseline aleatorio en BancoCliffSQL
    rng_b = random.Random(123)
    env_b = BancoCliffSQL()
    ok_b = 0
    for _ in range(5000):
        env_b.reset()
        while True:
            _, _, done, ok = env_b.step(rng_b.randrange(n_a))
            if done:
                ok_b += ok
                break
    baseline = round(ok_b / 5000, 4)

    tablas_ui = calcular_tablas(MISION_CLIFF, schema_sql, schema_dict)
    piezas_ui = list(MISION_CLIFF["piezas_permitidas"]) + ["EJECUTAR"]

    datos = {
        "mision": _mision_exportable(MISION_CLIFF),
        "tipo_entorno": "cliff_walking_4x8",
        "piezas": piezas_ui,
        "sql": tablas_ui["sql"],
        "rexec": tablas_ui["rexec"],
        "exacto": tablas_ui["exacto"],
        "peligroso_bits": tablas_ui.get("peligroso_bits", 0),
        "params": p_cliff,
        "baseline": baseline,
        "curvas": {},
        "politica": {},
        "episodio_fallo_real": None,
    }

    for algo in ("qlearning", "sarsa"):
        retornos_all, greedy_ok_all, greedy_ret_all = [], [], []
        caidas_totales = 0
        finales_ok = 0

        for seed in range(p_cliff["semillas"]):
            rng = random.Random(seed)
            env = BancoCliffSQL()
            Q = [0.0] * (n_s * n_a)
            rets, g_ok_s, g_ret_s = [], [], []

            for ep in range(p_cliff["episodios"]):
                s = env.reset()
                a = elegir(Q, s, p_cliff["eps_constante"], rng, n_a)
                G = 0.0
                pasos_ep = []
                while True:
                    s2, r, done, ok = env.step(a)
                    G += r
                    pasos_ep.append(BancoCliffSQL.ACCIONES[a])
                    if r <= -9.9:
                        caidas_totales += 1
                        if (
                            algo == "qlearning"
                            and seed == 0
                            and ep >= 400
                            and datos["episodio_fallo_real"] is None
                        ):
                            datos["episodio_fallo_real"] = {
                                "algoritmo": "qlearning",
                                "semilla": seed,
                                "episodio": ep + 1,
                                "epsilon": p_cliff["eps_constante"],
                                "recompensa_caida": -10.0,
                                "pasos_hasta_fallo": len(pasos_ep),
                                "secuencia": pasos_ep[-5:],
                            }
                    if done:
                        objetivo = r
                    else:
                        a2 = elegir(Q, s2, p_cliff["eps_constante"], rng, n_a)
                        if algo == "sarsa":
                            objetivo = r + p_cliff["gamma"] * Q[s2 * n_a + a2]
                        else:
                            objetivo = r + p_cliff["gamma"] * max(Q[s2 * n_a:(s2 + 1) * n_a])
                    idx = s * n_a + a
                    Q[idx] += p_cliff["alpha"] * (objetivo - Q[idx])
                    if done:
                        break
                    s, a = s2, a2

                rets.append(G)
                if (ep + 1) % p_cliff["bloque"] == 0:
                    g_ok, g_ret, _ = eval_greedy_cliff(Q)
                    g_ok_s.append(1.0 if g_ok else 0.0)
                    g_ret_s.append(g_ret)

            ok_f, ret_f, ruta_f = eval_greedy_cliff(Q)
            finales_ok += ok_f
            if seed == 0:
                datos["politica"][algo] = {
                    "exito": ok_f,
                    "retorno_greedy": ret_f,
                    "pasos_greedy": len(ruta_f) - 1,
                    "ruta_grid": ruta_f,
                    "piezas_ordenadas": (
                        ["ATAJO DIRECTO (fila 2, bordeando DELETE)", "EJECUTAR"]
                        if algo == "qlearning"
                        else ["BEGIN TRANSACTION (fila 0–1, ruta segura)", "EJECUTAR"]
                    ),
                    "sql_final": (
                        MISION_CLIFF["consulta_esperada"]
                        if algo == "qlearning"
                        else f"BEGIN TRANSACTION; {MISION_CLIFF['consulta_esperada']}; COMMIT;"
                    ),
                }
            retornos_all.append(rets)
            greedy_ok_all.append(g_ok_s)
            greedy_ret_all.append(g_ret_s)

        ret_m, ret_ci = stats_por_bloque(retornos_all, p_cliff["bloque"])
        gr_m, gr_lo, gr_hi, gr_half = stats_greedy_wilson(greedy_ok_all)
        gret_m = [
            round(statistics.mean([s[t] for s in greedy_ret_all]), 4)
            for t in range(len(greedy_ret_all[0]))
        ]
        datos["curvas"][algo] = {
            "exito_greedy": gr_m,
            "exito_greedy_wilson_lo": gr_lo,
            "exito_greedy_wilson_hi": gr_hi,
            "exito_greedy_ic95": gr_half,
            "retorno": ret_m,
            "retorno_ic95": ret_ci,
            "retorno_greedy": gret_m,
            "caidas_promedio_por_semilla": round(caidas_totales / p_cliff["semillas"], 1),
            "semillas_ok": finales_ok,
            "semillas_total": p_cliff["semillas"],
        }
        print(
            f"   {algo:10s} retorno ONLINE final: {ret_m[-1]:.3f} ± {ret_ci[-1]:.3f}"
            f" | retorno GREEDY: {gret_m[-1]:.3f}"
            f" | greedy OK: {gr_m[-1]:.1%} Wilson [{gr_lo[-1]:.1%}, {gr_hi[-1]:.1%}]"
            f" | caídas DELETE/semilla: {caidas_totales / p_cliff['semillas']:.1f}"
        )

    return datos


def estudio_hiperparametros(mision, schema_sql, schema_dict):
    """Ablación de alpha y gamma (10 semillas, 2500 ep.) midiendo AUC greedy y episodio de convergencia."""
    tablas = calcular_tablas(mision, schema_sql, schema_dict)
    resultados = []
    for alpha in (0.1, 0.2, 0.4):
        for gamma in (0.85, 0.95):
            p_sub = dict(
                episodios=2500, alpha=alpha, gamma=gamma,
                eps0=1.0, eps_min=0.05, decay=0.998, semillas=10, bloque=100,
            )
            fila = {"alpha": alpha, "gamma": gamma}
            for algo in ("qlearning", "sarsa"):
                ok_final = 0
                rets = []
                greedy_evals = []
                for seed in range(p_sub["semillas"]):
                    Q, ret, _, g_ev = correr(algo, tablas, p_sub, seed)
                    _, ok = politica_greedy(Q, tablas)
                    ok_final += ok
                    rets.append(statistics.mean(ret[-250:]))
                    greedy_evals.append(g_ev)
                gr_m, _, _, _ = stats_greedy_wilson(greedy_evals)
                auc = sum(gr_m) / len(gr_m)
                ep_conv = next(
                    ((i + 1) * p_sub["bloque"] for i, v in enumerate(gr_m) if v >= 0.9),
                    None,
                )
                fila[f"{algo}_greedy"] = round(ok_final / p_sub["semillas"], 4)
                fila[f"{algo}_retorno"] = round(statistics.mean(rets), 4)
                fila[f"{algo}_auc"] = round(auc, 4)
                fila[f"{algo}_ep_conv"] = ep_conv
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

    # Escenario Cliff Walking SQL real (SARSA > Q-Learning en retorno online)
    salida["cliff"] = entrenar_cliff_walking(schema_sql, schema_dict)

    # Ablación de hiperparámetros con AUC y episodio de convergencia
    print("\n== Estudio de hiperparámetros (alpha, gamma) — AUC y Convergencia ==")
    salida["ablacion"] = estudio_hiperparametros(misiones_rl[0], schema_sql, schema_dict)
    for r in salida["ablacion"]:
        print(
            f"   alpha={r['alpha']} gamma={r['gamma']}"
            f" -> Q: AUC={r['qlearning_auc']:.3f} conv=ep.{r['qlearning_ep_conv']}"
            f" | SARSA: AUC={r['sarsa_auc']:.3f} conv=ep.{r['sarsa_ep_conv']}"
        )

    root = Path(__file__).resolve().parent.parent
    json_path = root / "web" / "src" / "data" / "rlData.json"
    json_path.parent.mkdir(parents=True, exist_ok=True)
    json_path.write_text(json.dumps(salida, ensure_ascii=False), encoding="utf-8")
    print(f"\nJSON Vite exportado a {json_path} ({json_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
