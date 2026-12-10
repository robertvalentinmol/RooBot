"""v58: consejo del día, «la última vez» del team preview y su sincronización (sin motor)."""
import csv
import json

import vgclab.app as A
from vgclab import consejos
from vgclab import sincronizar as sinc


def _app(tmp_path):
    app = A.App.__new__(A.App)
    app.logs = tmp_path
    app.nombre_equipo = lambda f: "Rival " + str(f)
    return app


def test_consejo_del_dia_cambia_y_sale_de_tu_punto_debil():
    peor = {"cat": "protect", "label": "Cuándo proteger", "pct": 55}
    a, b = consejos.del_dia(peor, 1), consejos.del_dia(peor, 2)
    assert a["cat"] == "protect" and a["tema"] == "Cuándo proteger" and a["pct"] == 55
    assert a["texto"] in consejos.CONSEJOS["protect"] and a["texto"] != b["texto"]
    g = consejos.del_dia(None, 3)
    assert g["cat"] is None and g["texto"] in consejos.GENERALES
    assert consejos.principal("fakeout").startswith("Fake Out sólo funciona")
    assert all(consejos.CONSEJOS[c] for c in A.CATEGORIAS)        # un consejo para cada tipo de decisión


def _ours(*n):
    return [{"name": x} for x in n]


def test_tp_ultima_busca_equipo_parecido_con_tu_equipo(tmp_path):
    app = _app(tmp_path)
    mios = _ours("Froslass", "Latios", "Rillaboom", "Primarina", "Zangoose", "Heatran")
    h = [
        {"fecha": "2026-12-01 10:00", "rival": "X", "rival6": ["A", "B", "C", "D", "E", "F"],
         "sel": ["Froslass", "Latios", "Heatran", "Zangoose"], "best": ["Froslass", "Latios", "Heatran", "Zangoose"],
         "winMine": .6, "winBest": .6, "pts": 95, "tone": "good"},
        {"fecha": "2026-12-05 10:00", "rival": "Y", "rival6": ["A", "B", "C", "D", "Q", "R"],
         "sel": ["Latios", "Rillaboom", "Froslass", "Heatran"], "best": ["Froslass", "Rillaboom", "Latios", "Primarina"],
         "winMine": .48, "winBest": .61, "pts": 62, "tone": "ok"},
        {"fecha": "2026-12-09 10:00", "rival": "Z", "rival6": ["A", "B", "C", "D", "E", "F"],       # otro equipo tuyo
         "sel": ["Garchomp", "Latios", "Heatran", "Zangoose"], "best": [], "pts": 10, "tone": "bad"},
    ]
    (tmp_path / "tp_historial.json").write_text(json.dumps(h), encoding="utf-8")
    theirs = [{"name": n} for n in ("A", "B", "C", "D", "E-Mega", "G")]
    u = app.tp_ultima("teams/mio.txt", "teams/md/NUEVO.txt", mios, theirs)
    assert u["fecha"] == "2026-12-01 10:00" and u["iguales"] == 5 and not u["mismo"]   # 5 iguales gana a 4
    theirs = [{"name": n} for n in ("A", "B", "C", "D", "Q", "Z9")]
    u = app.tp_ultima("teams/mio.txt", "teams/md/Y.txt", mios, theirs)
    assert u["mismo"] and u["iguales"] == 6 and u["sel"][0] == "Latios" and u["winBest"] == .61
    assert app.tp_ultima("teams/mio.txt", "teams/md/OTRO.txt", mios, [{"name": n} for n in "STUVWX"]) is None


def test_tp_ultima_de_antes_sale_de_ejercicios_csv(tmp_path):
    app = _app(tmp_path)
    with open(tmp_path / "ejercicios.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["fecha", "tipo", "rival", "eleccion", "mejor", "puntos", "perdida", "segundos"])
        w.writerow(["2026-11-20 20:00", "preview", "MD100_x", "Froslass + Latios · atrás Heatran, Zangoose",
                    "Latios + Rillaboom · atrás Froslass, Heatran", 71, 0.08, 40])
    mios = _ours("Froslass", "Latios", "Rillaboom", "Primarina", "Zangoose", "Heatran")
    u = app.tp_ultima("teams/mio.txt", "teams/md/MD100_x.txt", mios, [{"name": "A"}])
    assert u["sel"] == ["Froslass", "Latios", "Heatran", "Zangoose"]
    assert u["best"] == ["Latios", "Rillaboom", "Froslass", "Heatran"] and u["pts"] == 71 and u["tone"] == "ok"


def test_tp_historial_se_junta_al_sincronizar():
    e1 = {"fecha": "2026-12-01 10:00", "rival": "X", "sel": ["a", "b", "c", "d"]}
    e2 = {"fecha": "2026-12-02 10:00", "rival": "Y", "sel": ["a", "b", "c", "d"]}
    a = {"json": {"tp_historial.json": [e1]}}
    b = {"json": {"tp_historial.json": [e2, e1]}}
    out = sinc.juntar(a, b)["json"]["tp_historial.json"]
    assert out == [e1, e2]
