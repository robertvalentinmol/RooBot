"""La regla del veredicto (vgclab/veredicto.py): escala, veredicto prudente y ajuste con la experiencia."""
import math

import pytest

from vgclab import veredicto as V


def nunca():
    raise AssertionError("no debía preguntar al motor si la jugada es de plan")


@pytest.mark.parametrize("loss,eq,tono,texto", [
    (0.0, 0.0, "good", V.BUENA),
    (0.029, 0.0, "good", V.BUENA),            # < 0,03: buena
    (0.5, 0.10, "good", V.BUENA),             # forma parte del equilibrio (≥ 10 %): buena aunque pierda
    (0.03, 0.0, "ok", V.ACEPTABLE),
    (0.199, 0.09, "ok", V.ACEPTABLE),
])
def test_escala_sin_errores(loss, eq, tono, texto):
    verdict, tone, pts, prudent = V.veredicto(loss, eq, nunca)
    assert (verdict, tone, prudent) == (texto, tono, False)


@pytest.mark.parametrize("loss,texto", [(0.20, "Error"), (0.349, "Error"), (0.35, "Error grave"), (1.2, "Error grave")])
def test_errores(loss, texto):
    assert V.veredicto(loss, 0.0, lambda: False)[:2] == (texto, "bad")


def test_puntos():
    assert V.puntos(0.0) == 100 and V.puntos(0.05) == 100
    assert V.puntos(0.275) == 50
    assert V.puntos(0.5) == 0 and V.puntos(2.0) == 0
    assert V.veredicto(0.0, 0.0, nunca)[2] == 100
    assert V.veredicto(0.02, 0.5, nunca)[2] == 100
    assert V.veredicto(0.3, 0.5, nunca)[2] == 90             # buena por el equilibrio: al menos 90


def test_prudente_solo_en_errores_y_con_jugada_de_plan():
    verdict, tone, pts, prudent = V.veredicto(0.4, 0.0, lambda: True)
    assert (verdict, tone, prudent) == (V.VEREDICTO_PRUDENTE, "ok", True)
    assert pts == 70                                          # al menos 70 puntos
    assert V.veredicto(0.4, 0.0, lambda: False)[3] is False
    assert V.veredicto(0.1, 0.0, nunca)[3] is False           # una aceptable no pregunta


def test_sin_prudente_por_entorno(monkeypatch):
    monkeypatch.setenv("ROOBOT_SIN_PRUDENTE", "1")
    assert V.veredicto(0.4, 0.0, lambda: True)[:2] == ("Error grave", "bad")


def test_texto_de_analizar_partida():
    assert V.veredicto(0.1, 0.0, nunca, V.IMPRECISION)[0] == V.IMPRECISION


def test_tipos_por_ranura():
    estado = {"protect", "tailwind"}
    t = lambda c: V.tipos_por_ranura(c, lambda m: m in estado, {"icywind"})
    assert t("move protect, move flareblitz 1") == ["plan", "ataque"]
    assert t("switch Incineroar, move icywind") == ["plan", "plan"]
    assert t("pass, default") == ["nada", "nada"]
    assert t("move tailwind mega, move closecombat 2") == ["plan", "ataque"]


def lp_de(probs):
    return [math.log(p) for p in probs]


def test_experiencia_inactiva_no_cambia_nada():
    qm = {0: 0.3, 1: 0.1}
    assert V.ajuste_experiencia(qm, 1, 0, 0.2, 0.0, lp_de([0.5, 0.5]), {"activo": False}) == (0, 0.2)
    assert V.ajuste_experiencia(qm, 1, 0, 0.2, 0.0, None, {"activo": True, "rescate": {"perdida": 0.3, "p": 0.1}}) == (0, 0.2)


def test_rescate_de_jugada_habitual():
    qm = {0: 0.3, 1: 0.2}
    cfg = {"activo": True, "beta": 0, "rescate": {"perdida": 0.1, "p": 0.3}}
    # pierde 0,1 (no < 0,1): no se rescata
    assert V.ajuste_experiencia(qm, 1, 0, 0.1, 0.0, lp_de([0.4, 0.6]), cfg) == (0, 0.1)
    # pierde 0,08 y los fuertes la juegan el 60 %: pérdida 0
    assert V.ajuste_experiencia(qm, 1, 0, 0.08, 0.0, lp_de([0.4, 0.6]), cfg) == (0, 0.0)
    # poco habitual (20 %): se queda igual
    assert V.ajuste_experiencia(qm, 1, 0, 0.08, 0.0, lp_de([0.8, 0.2]), cfg) == (0, 0.08)
    # ya era buena: no hace falta rescatarla
    assert V.ajuste_experiencia(qm, 1, 0, 0.02, 0.0, lp_de([0.4, 0.6]), cfg) == (0, 0.02)


def test_beta_suma_la_experiencia_al_valor():
    qm = {0: 0.30, 1: 0.28}
    best, loss = V.ajuste_experiencia(qm, 1, 0, 0.02, 0.0, lp_de([0.1, 0.9]), {"activo": True, "beta": 0.05})
    assert best == 1 and loss == 0.0
