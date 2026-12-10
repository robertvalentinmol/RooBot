"""Tus partidas de Showdown (ajustes y búsqueda) y el rating único, sin motor ni internet."""
import io
import json
import urllib.request

import vgclab.app as A


class _R(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        pass


def _app(tmp_path):
    app = A.App.__new__(A.App)          # sin motores: sólo lo que no los necesita
    app.logs = tmp_path
    return app


def test_ajustes_guardan_nombres_con_espacios(tmp_path):
    app = _app(tmp_path)
    assert app.ajustes() == {"showdown": [], "reloj": True, "sprites": "animados", "animaciones": True, "letra": 1, "mandoAB": False, "tamPk": 1, "contraste": False, "daltonico": False, "legible": False, "foco": False, "subrayar": False, "fondo": "bg-elite4drake.jpg"}
    a = app.set_ajustes({"showdown": "Ho-oh is good, xroob", "reloj": False})
    assert app.set_ajustes({"contraste": 1, "daltonico": True, "raro": True})["contraste"] is True
    assert "raro" not in app.ajustes() and app.ajustes()["daltonico"] is True
    assert a["showdown"] == ["Ho-oh is good", "xroob"] and a["reloj"] is False
    assert app.ajustes()["showdown"] == ["Ho-oh is good", "xroob"]
    assert app.set_ajustes({"sprites": "home"})["sprites"] == "home"
    assert app.set_ajustes({"sprites": "otra cosa"})["sprites"] == "home"      # sólo valores conocidos


def test_mis_partidas_busca_tus_repeticiones_y_sabe_tu_lado(tmp_path, monkeypatch):
    app = _app(tmp_path)
    app.set_ajustes({"showdown": "xroob"})
    pedidas = []

    def falso(req, timeout=0):
        pedidas.append(req.full_url)
        if "bo3" in req.full_url:
            return _R(b"[]")
        return _R(json.dumps([
            {"id": "gen9championsvgc2026regmd-1", "uploadtime": 1800000000, "players": ["Rival", "xroob"], "rating": 1500},
            {"id": "gen9championsvgc2026regmd-2", "uploadtime": 1800000100, "players": ["XRoob", "Otro"], "rating": None},
            {"id": "gen9championsvgc2026regmd-3", "uploadtime": 1800000200, "players": ["xroob", "Z"], "private": 1}]).encode())
    monkeypatch.setattr(urllib.request, "urlopen", falso)
    (tmp_path / "partidas_analizadas.json").write_text(json.dumps(["gen9championsvgc2026regmd-1"]))
    r = app.mis_partidas()
    assert all("user=xroob" in u for u in pedidas if "search.json" in u)      # (las demás: el equipo rival, en segundo plano)
    assert [p["id"] for p in r["partidas"]] == ["gen9championsvgc2026regmd-2", "gen9championsvgc2026regmd-1"]   # la privada no
    assert r["partidas"][0]["lado"] == "p1" and r["partidas"][0]["rival"] == "Otro"
    assert r["partidas"][1]["lado"] == "p2" and r["partidas"][1]["analizada"]
    assert r["nuevas"] == 1


def test_rating_unico_pesa_por_decisiones(tmp_path):
    rt = A.Rating(tmp_path / "rating.json")
    rt.data = {"tactico": {"r": 1700, "n": 3, "hist": [["2026-12-01 10:00", 1600, 0, 0], ["2026-12-01 11:00", 1650, 0, 0], ["2026-12-01 12:00", 1700, 0, 0]]},
               "preview": {"r": 1500, "n": 1, "hist": [["2026-12-01 10:30", 1500, 0, 0]]}}
    g = rt.general()
    assert g["r"] == round((1700 * 3 + 1500 * 1) / 4)
    assert g["n"] == 4 and len(g["hist"]) == 4


def test_enlaces_pegados_varios_y_privados():
    from vgclab.app import App
    t = ("https://replay.pokemonshowdown.com/gen9championsvgc2026regmdbo3-2726786418-abc123pw\n"
         "replay.pokemonshowdown.com/gen9championsvgc2026regmdbo3-2726786419?p=zzz9 "
         "https://replay.pokemonshowdown.com/gen9championsvgc2026regmdbo3-2726786420 "
         "https://replay.pokemonshowdown.com/gen9championsvgc2026regmdbo3-2726786418-abc123pw")
    assert App.ids_de_texto(t) == ["gen9championsvgc2026regmdbo3-2726786418-abc123pw",
                                   "gen9championsvgc2026regmdbo3-2726786419-zzz9pw",
                                   "gen9championsvgc2026regmdbo3-2726786420"]
    log = "|j|☆xRoob\n|player|p1|Rival Uno|1\n|player|p2|xRoob|2\n|t:|1794600000\n"
    d = App._datos_log(log, ["xroob"])
    assert d["lado"] == "p2" and d["rival"] == "Rival Uno" and d["t"] == 1794600000
    assert App._datos_log(log, ["otro"])["lado"] is None


def test_info_de_log_equipo_rival_y_ganador():
    from vgclab.app import App
    log = "|player|p1|xroob|1\n|player|p2|Rival|2\n|poke|p1|Latios, L50|\n|poke|p2|Charizard, L50, F|\n|poke|p2|Whimsicott, L50|\n|win|xroob\n"
    assert App._info_de_log(log, "p1", "xroob") == {"equipo": ["Charizard", "Whimsicott"], "gano": True}
    assert App._info_de_log(log, "p2", "Rival") == {"equipo": ["Latios"], "gano": False}


def test_logros_y_semana(tmp_path):
    from vgclab import logros
    assert len(logros.LOGROS) == 42 and len({x["medalla"] for x in logros.LOGROS}) == 42
    app = _app(tmp_path)
    e = logros.estado(app)
    assert e["total"] == 42 and e["nuevos"] == []
    s = logros.resumen_semana(app)
    assert s["ejercicios"] == 0
