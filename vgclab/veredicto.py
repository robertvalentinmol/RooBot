"""El veredicto de una decisión, en un solo sitio.

Lo usan los ejercicios, «Analizar partida», la calibración y la revisión. Todo está en la escala de valor de la
búsqueda (−1…+1): la «pérdida» es cuánto rinde menos tu jugada que la mejor contra la estrategia del rival.

Escala (validada con 160 partidas de 1500+: por debajo de ~0,20 la posición no empeora después; a partir de 0,20 sí,
y mucho a partir de 0,35):
    pérdida < 0,03, o tu jugada forma parte del equilibrio (≥ 10 %)  → buena
    pérdida < 0,20                                                 → aceptable
    pérdida < 0,35                                                 → error
    pérdida ≥ 0,35                                                 → error grave
Veredicto prudente (v33): un error en el que tú hiciste una jugada de plan (cambiar, estado, control de velocidad) y
la app prefería atacar pasa a «discutible»: en tu revisión de 1500+ la app sólo acertaba 1 de 28 de esos.
"""
from __future__ import annotations

import math
import os
from typing import Callable, Dict, List, Optional, Sequence, Tuple

LOSS_OK = 0.03
EQ_OK = 0.10
LOSS_ERROR = 0.20
LOSS_GRAVE = 0.35

BUENA = "Correcta: forma parte de la mejor estrategia"
ACEPTABLE = "Aceptable: el cálculo la ve algo peor, pero es una diferencia pequeña"
IMPRECISION = "Imprecisión: algo peor que la mejor, pero es una diferencia pequeña"     # en «Analizar partida»
VEREDICTO_PRUDENTE = "Discutible: jugada de plan que el cálculo de un turno infravalora"


def puntos(loss: float) -> int:
    """100 hasta 0,05 de pérdida y baja en línea recta hasta 0 a 0,50."""
    return round(100 * max(0.0, 1 - max(0.0, loss - 0.05) / 0.45))


def es_buena(loss: float, eq_mine: float) -> bool:
    return eq_mine >= EQ_OK or loss < LOSS_OK


def ajuste_experiencia(qm: Dict[int, float], mine: int, best: int, loss: float, eq_mine: float,
                       lp: Optional[Sequence[float]], cfg: Dict) -> Tuple[int, float]:
    """La «experiencia» (lo que juegan los fuertes) sobre la valoración del cálculo.

    qm: valor de cada jugada candidata. Con beta > 0 se suma beta · log-probabilidad (desactivado: empeoraba).
    Rescate: si tu jugada no es buena pero pierde poco (< rescate.perdida) y entre los fuertes es habitual
    (probabilidad ≥ rescate.p), no se cuenta como error (pérdida 0). Devuelve (mejor, pérdida)."""
    if not lp or not cfg.get("activo"):
        return best, loss
    if cfg.get("beta", 0) > 0 and mine in qm:
        mx = max(lp[i] for i in qm)
        qa = {i: qm[i] + cfg["beta"] * (lp[i] - mx) for i in qm}
        best = max(qa, key=qa.get)
        loss = max(0.0, qa[best] - qa[mine])
    resc = cfg.get("rescate")
    if resc and not es_buena(loss, eq_mine) and loss < resc["perdida"] and mine in qm:
        mx = max(lp[i] for i in qm)
        z = sum(math.exp(lp[i] - mx) for i in qm)
        if math.exp(lp[mine] - mx) / z >= resc["p"]:
            loss = 0.0
    return best, loss


def veredicto(loss: float, eq_mine: float, plan_vs_ataque: Callable[[], bool],
              aceptable: str = ACEPTABLE) -> Tuple[str, str, int, bool]:
    """(texto, tono, puntos, prudente). tono: good / ok / bad. plan_vs_ataque sólo se llama si hace falta
    (pide al motor el tipo de los movimientos). ROOBOT_SIN_PRUDENTE desactiva el veredicto prudente."""
    pts = puntos(loss)
    if es_buena(loss, eq_mine):
        return BUENA, "good", max(pts, 90), False
    if loss < LOSS_ERROR:
        return aceptable, "ok", pts, False
    verdict = "Error" if loss < LOSS_GRAVE else "Error grave"
    if not os.environ.get("ROOBOT_SIN_PRUDENTE") and plan_vs_ataque():
        return VEREDICTO_PRUDENTE, "ok", max(pts, 70), True
    return verdict, "bad", pts, False


def tipos_por_ranura(choice: str, es_estado: Callable[[str], bool], plan_dmg: Sequence[str]) -> List[str]:
    """Por ranura: 'plan' (cambiar, movimiento de estado o de control de velocidad), 'ataque' o 'nada'."""
    out = []
    for part in (choice or "").split(","):
        w = part.strip().split()
        if not w or w[0] in ("pass", "default"):
            out.append("nada")
        elif w[0] == "switch":
            out.append("plan")
        elif w[0] == "move" and len(w) > 1:
            out.append("plan" if (w[1] in plan_dmg or es_estado(w[1])) else "ataque")
        else:
            out.append("nada")
    return out


DUDOSA = "Dudosa: mirando dos turnos, no está claro que sea un error"


def confirmar(v1: Tuple[str, str, int, bool], v2: Tuple[str, str, int, bool]) -> Tuple[str, str, int, bool]:
    """Antes de llamar «error» a una jugada se mira otra vez, ahora dos turnos (v2: tu jugada y las 3 mejores, con
    otras tiradas). En tu revisión de 52 jugadas de 1500+ esto bajó los errores falsos de 15 a 10 sin perder aciertos.
    Sólo es error si las dos veces lo es (con los puntos de la media). Si la segunda no lo ve, es «dudosa»: no cuenta
    como fallo, no va a tus errores ni mueve el rating. Devuelve (texto, tono, puntos, dudosa)."""
    t1, tone1, p1, _ = v1
    _, tone2, p2, prud2 = v2
    if tone1 != "bad":
        return t1, tone1, p1, False
    if tone2 == "bad" and not prud2:
        return t1, "bad", round((p1 + p2) / 2), False
    return DUDOSA, "ok", max(70, round((p1 + p2) / 2)), True
