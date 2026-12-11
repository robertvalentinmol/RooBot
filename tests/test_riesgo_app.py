"""v65: el veredicto por riesgo dentro de la corrección (sin arrancar Showdown)."""
import threading

import pytest

from vgclab import app as A


class MotorFalso:
    def __init__(self, respuesta):
        self.respuesta = respuesta
        self.llamadas = []

    def call(self, cmd, **kw):
        self.llamadas.append((cmd, kw))
        return self.respuesta


@pytest.fixture
def app_falsa():
    app = A.App.__new__(A.App)               # sin __init__: nada de motores ni sincronización
    app.lock = threading.Lock()
    app.pool = type("Pool", (), {})()
    app.pool.main = MotorFalso({"ok": False})
    app._policy_lp = lambda state, ours: None
    app._policy_cfg = lambda: {}
    app._plan_vs_attack = lambda a, b: False
    app._is_endgame = lambda state: False
    return app


def _res(M, col):
    n, k = len(M), len(M[0])
    return {"ours": [{"label": f"J{i}", "choice": f"c{i}", "prior": 0} for i in range(n)],
            "theirs": [{"label": f"R{j}", "choice": f"r{j}"} for j in range(k)],
            "matrix": M, "row": [1.0 if i == 0 else 0.0 for i in range(n)], "col": col, "bad_rows": []}


# un turno: J1 tiene más valor medio, pero su peor caso es malo; J0 es casi igual de buena y segura
M1 = [[0.30, 0.25, 0.20],
      [0.50, 0.40, -0.40],
      [0.05, 0.05, 0.05]]
COL = [0.4, 0.4, 0.2]


def test_arriesgada_en_un_turno(app_falsa):
    v = app_falsa._valorar({}, [{}], [], 8, _res(M1, COL), 1, A.V.ACEPTABLE)
    assert v["riesgo"]["segura"] == 0 and v["riesgo"]["franja"] == "arriesgada" and v["tone"] == "ok"
    assert v["verdict"] == A.V.ARRIESGADA


def test_valorar_usa_la_tabla_de_finales(app_falsa):      # Review Focus: finales
    # en el final (jugado hasta el final) la segura es J1, al revés que en la tabla de un turno
    sub = [[0.10, -0.60],
           [0.05, 0.00]]
    la = {"best": 0, "q2": {0: 0.10, 1: 0.03}, "row2": {0: 1.0, 1: 0.0}, "col2": {0: 0.7, 1: 0.3},
          "rows": [0, 1], "cols": [0, 1], "sub": sub, "value": 0.1}
    app_falsa._is_endgame = lambda state: True
    app_falsa._endgame = lambda *a, **k: la
    v = app_falsa._valorar({}, [{}], [], 8, _res(M1, COL), 0, A.V.ACEPTABLE)
    assert v["riesgo"]["segura"] == 1                         # sale de la tabla del final, no de la de un turno
    assert v["riesgo"]["peor"][0] == 1


def test_sin_riesgo_no_cambia_nada(app_falsa, monkeypatch):
    monkeypatch.setenv("ROOBOT_SIN_RIESGO", "1")
    v = app_falsa._valorar({}, [{}], [], 8, _res(M1, COL), 1, A.V.ACEPTABLE)
    assert v["riesgo"] is None and v["verdict"] != A.V.FALLO_RIESGO


def test_outcome_falla_sin_romper(app_falsa):             # Review Focus: modo realista
    res = _res(M1, COL)
    b = app_falsa._bloque_peor([{}], res, 1, {"peor": {1: 2}, "peor_valor": {1: -0.4}})
    assert b["caen"] == [] and b["respuesta"] == "R2" and b["label"] == "J1" and b["peor"] == -0.4


def test_bloque_peor_dice_quien_cae(app_falsa):
    app_falsa.pool.main = MotorFalso({"mons": [[{"name": "Latios", "ko": 0.9}, {"name": "Rillaboom", "ko": 0.1}],
                                               [{"name": "Absol", "ko": 0.5}]]})
    b = app_falsa._bloque_peor([{}], _res(M1, COL), 1, {"peor": {1: 2}, "peor_valor": {1: -0.4}})
    assert b["caen"] == [["Latios", 0.9, "tuyo"], ["Absol", 0.5, "suyo"]]


def test_arriesgada_no_baja_el_rating(tmp_path):
    r = A.Rating(tmp_path / "rating.json")
    antes = r.data["tactico"]["r"]
    out = r.update("tactico", difficulty=1100, points=60, sin_bajar=True)
    assert r.data["tactico"]["r"] >= antes and out["delta"] >= 0
    r2 = A.Rating(tmp_path / "r2.json")
    r2.update("tactico", difficulty=1100, points=60)
    assert r2.data["tactico"]["r"] < 1500                     # sin la protección sí bajaría
