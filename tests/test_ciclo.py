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
    assert app.ajustes() == {"showdown": [], "reloj": True, "sprites": "animados"}
    a = app.set_ajustes({"showdown": "Ho-oh is good, xroob", "reloj": False})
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
    assert all("user=xroob" in u for u in pedidas)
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
