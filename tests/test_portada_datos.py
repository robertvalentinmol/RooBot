"""Datos de la portada: el punto débil sólo con datos suficientes (y con su margen) y la semana de entrenamiento."""
import csv
import time

import vgclab.app as A


def _cats(tmp_path, filas):
    d = A.Debilidades(tmp_path)
    for cat, ok in filas:
        d.record("ejercicio", "medio", [{"cat": cat, "ok": ok}])
    return d.stats()


def test_punto_debil_pide_al_menos_10_decisiones(tmp_path):
    s = _cats(tmp_path, [("fakeout", False)] * 5 + [("protect", True)] * 9)
    assert s["peor"] is None                       # 5 y 9 casos: aún es ruido


def test_punto_debil_con_margen(tmp_path):
    s = _cats(tmp_path, [("speedctrl", i % 2 == 0) for i in range(10)] + [("protect", True)] * 12)
    assert s["peor"]["cat"] == "speedctrl" and s["peor"]["pct"] == 50
    lo, hi = s["peor"]["rango"]
    assert 20 <= lo <= 30 and 70 <= hi <= 80          # 5 de 10: entre ~24 % y ~76 %
    assert s["minimo"] == A.Debilidades.MIN_N


def test_historial_cuenta_la_semana_y_los_ultimos_errores(tmp_path):
    app = A.App.__new__(A.App)
    app.logs = tmp_path
    app.repaso = A.Repaso(tmp_path / "repaso.json", reg="md")
    app.rating = A.Rating(tmp_path / "rating.json")
    hoy = time.strftime("%Y-%m-%d %H:%M")
    with open(tmp_path / "ejercicios.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["fecha", "tipo", "rival", "eleccion", "mejor", "puntos", "perdida", "segundos"])
        w.writerow(["2020-01-01 10:00", "lead", "R", "a", "b", 50, 0.2, 10])
        w.writerow([hoy, "medio", "R", "a", "b", 80, 0.1, 10])
        w.writerow([hoy, "final", "R", "a", "a", 100, 0.0, 10])
    for i in range(4):
        app.repaso.add({"tipo": "medio", "my_team": "t", "rival_file": "teams/md/X.txt", "rival": f"R{i}",
                        "eleccion": f"mia{i}", "mejor": f"buena{i}", "perdida": 0.3})
    h = app.history()
    assert h["hoy"] == 2 and h["semana"] == 2
    assert [e["eleccion"] for e in h["errores"]] == ["mia3", "mia2", "mia1"]   # los 3 últimos, del más nuevo
