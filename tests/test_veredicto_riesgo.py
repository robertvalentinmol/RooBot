"""v65: veredicto por riesgo (la jugada más segura entre las que no pierden mucho valor)."""
from vgclab import veredicto as V

M = [[0.30, 0.25, 0.20],    # 0: la de más valor y segura a la vez
     [0.50, 0.40, -0.40],   # 1: más valor medio, peor caso malo
     [0.05, 0.05, 0.05]]    # 2: segura pero lejos en valor (pierde 0,23)
col = [0.4, 0.4, 0.2]
q = [sum(M[i][j] * col[j] for j in range(3)) for i in range(3)]


def test_segura_entre_las_cercanas():
    r = V.riesgo_tabla(M, q, [0, 1, 2], mine=1)
    assert r["segura"] == 0 and 2 not in r["cerca"]          # la 2 pierde ≥ 0,20 de valor: no compite
    assert r["peor"][1] == 2 and abs(r["riesgo"] - 0.60) < 1e-9


def test_franjas():
    assert V.veredicto_riesgo("good", False, 0.05, 95)[3] == "segura"
    assert V.veredicto_riesgo("good", False, 0.15, 95)[:2] == (V.ARRIESGADA, "ok")
    t = V.veredicto_riesgo("ok", False, 0.30, 80)          # v65: mucho riesgo sigue siendo sólo aviso
    assert t == (V.ARRIESGADA, "ok", 80, "arriesgada")


def test_no_toca_errores_ni_prudentes(monkeypatch):
    assert V.veredicto_riesgo("bad", False, 0.5, 20) is None
    assert V.veredicto_riesgo("ok", True, 0.5, 70) is None
    monkeypatch.setenv("ROOBOT_SIN_RIESGO", "1")
    assert V.veredicto_riesgo("good", False, 0.5, 95) is None


def test_casos_limite():
    r = V.riesgo_tabla([[0.2, 0.2]], [0.2], [0], mine=0)
    assert r["segura"] == 0 and r["riesgo"] == 0.0
    r = V.riesgo_tabla(M, q, [0, 2], mine=0)                  # la 1 es inválida (bad_rows): nunca es segura
    assert r["segura"] in (0, 2) and 1 not in r["peor"]
    r = V.riesgo_tabla(M, q, [0, 2], mine=1)                  # tu jugada fuera de las válidas: sin riesgo que medir
    assert r["riesgo"] == 0.0


def test_peor_caso_solo_respuestas_probables():
    # la respuesta 2 castiga la jugada 0, pero el rival casi nunca la hace (5 %): no cuenta como peor caso
    M = [[0.30, 0.25, -0.60], [0.28, 0.24, 0.10]]
    q = [0.27, 0.26]
    col = [0.55, 0.40, 0.05]
    R = V.riesgo_tabla(M, q, [0, 1], 0, col)
    assert R["peor"][0] == 1 and R["riesgo"] < V.RIESGO_AVISO
    R_sin = V.riesgo_tabla(M, q, [0, 1], 0)          # sin pesos: las 8 respuestas, como antes
    assert R_sin["peor"][0] == 2 and R_sin["riesgo"] > 0.5


def test_sin_respuesta_probable_usa_la_mas_probable():
    M = [[0.30, -0.50, 0.10], [0.20, 0.10, 0.15]]
    R = V.riesgo_tabla(M, [0.0, 0.0], [0, 1], 0, [0.15, 0.10, 0.12])
    assert R["peor"][0] == 0


def test_riesgo_alto_es_solo_aviso():
    t = V.veredicto_riesgo("good", False, 0.45, 100)
    assert t[3] == "arriesgada" and t[1] == "ok" and t[2] == 100
