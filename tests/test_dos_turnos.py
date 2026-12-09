"""Segunda opinión mirando dos turnos (v47): usa lo calculado mientras pensabas y sólo simula lo que falte."""
import vgclab.app as A


def _app():
    app = A.App.__new__(A.App)
    app._plan_vs_attack = lambda a, b: False
    return app


def _raw(nf, filas, vals):
    S = [[0.0, 0.0] for _ in range(nf)]
    N = [[0, 0] for _ in range(nf)]
    for i in filas:
        S[i], N[i] = [vals[i] * 4, vals[i] * 4], [4, 4]
    return {"ours": [{"choice": f"c{i}"} for i in range(nf)], "S": S, "N": N}


RES = {"ours": [{"choice": f"c{i}"} for i in range(5)], "col": [0.5, 0.5], "bad_rows": []}
Q = [0.9, 0.8, 0.7, 0.1, 0.0]          # una turno: la 4 es un error claro


def test_dos_turnos_quita_el_error_si_la_diferencia_desaparece():
    app = _app()
    pedidas = []
    vals = {0: 0.5, 1: 0.4, 2: 0.3, 4: 0.45}
    app._raw_2t = lambda w, ex, K, s, filas: pedidas.append(filas) or _raw(5, filas, vals)
    previo = _raw(5, [0, 1, 2], vals)
    o = app._opinion_2t([{}], RES, Q, 4, [], 8, 16, "Aceptable", previo=previo)
    assert pedidas == [[4]]                             # sólo tu fila: las 3 mejores ya estaban
    assert o["tone"] != "bad" and abs(o["loss"] - 0.05) < 1e-9


def test_dos_turnos_confirma_el_error():
    app = _app()
    vals = {0: 0.6, 1: 0.5, 2: 0.4, 4: -0.2}
    app._raw_2t = lambda w, ex, K, s, filas: _raw(5, filas, vals)
    o = app._opinion_2t([{}], RES, Q, 4, [], 8, 16, "Aceptable")
    assert o["tone"] == "bad" and o["best"] == 0
