"""v68: el resumen del team preview habla de agujeros (riesgo), no de partidas simuladas."""
import vgclab.app as A


def _rr(sin=(), suma=0.0):
    return {"total": suma, "w_lead": 2.0, "cuatro": {"sin": [{"j": j, "p": 1.0} for j in sin], "puede": [], "rapidos": [], "suma": suma},
            "lead": {"sin": [], "puede": [], "rapidos": [], "suma": 0.0}}


def test_resumen_con_la_recomendada_y_sin_partidas():
    app = A.App.__new__(A.App)
    O = [{"name": f"M{i}"} for i in range(6)]
    Th = [{"name": f"R{i}"} for i in range(6)]
    mine, best = {"rr": _rr([2], 1.0)}, {"rr": _rr()}
    out = app._resumen_preview("bad", mine, best, O, Th, "X")
    assert out[0] == "Menos arriesgada: **X**." and "R2" in out[1] and len(out) <= 3
    assert "partidas" not in " ".join(out)
    assert app._resumen_preview("good", mine, mine, O, Th, "X")[0].startswith("**Buena selección**")
