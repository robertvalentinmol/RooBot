"""v71: «Mi equipo»: portadas, quitar equipos (a _a_borrar), perfiles de la hoja, leads explicados."""

import vgclab.app as A

TEAM = """Froslass @ Froslassite
Ability: Snow Cloak
- Protect

Latios (M) @ Latiosite
Ability: Levitate
- Tailwind

Nube (Rillaboom) @ Assault Vest
Ability: Grassy Surge
- Fake Out

Raichu @ Raichunite Y
Ability: Static
- Protect
"""


def test_especies_y_portada(tmp_path):
    f = tmp_path / "Froslass__Latios.txt"
    f.write_text(TEAM, encoding="utf-8")
    app = A.App.__new__(A.App)
    assert app._especies(TEAM) == ["Froslass", "Latios", "Rillaboom", "Raichu"]
    assert A.App._portada(f, "Froslass + Latios")["portada"] == ["Froslass-Mega", "Latios-Mega"]
    assert A.App._portada(f, "Raichu-Y + Rillaboom")["portada"] == ["Raichu-Mega-Y", "Rillaboom"]
    assert A.App._portada(f, "Mi equipo bonito")["portada"] == ["Froslass-Mega", "Latios-Mega"]   # sin nombres: las Mega


def test_quitar_equipo_lo_mueve_a_a_borrar(tmp_path, monkeypatch):
    (tmp_path / "teams").mkdir()
    (tmp_path / "logs" / "fichas").mkdir(parents=True)
    f = tmp_path / "teams" / "Froslass__Latios.txt"
    f.write_text(TEAM, encoding="utf-8")
    monkeypatch.setattr(A, "ROOT", tmp_path)
    app = A.App.__new__(A.App)
    app.logs = tmp_path / "logs"
    app._plan_dir = lambda: tmp_path / "logs" / "fichas"
    (tmp_path / "logs" / "fichas" / f"{app._ficha_key('teams/Froslass__Latios.txt')}.json").write_text('{"notes": "mi plan"}', encoding="utf-8")
    monkeypatch.setattr(A.App, "team_files", lambda self: [{"path": "teams/Froslass__Latios.txt", "name": "Froslass + Latios", "grupo": "mios"},
                                                           {"path": "teams/md/X.txt", "name": "X", "grupo": "torneo"}])
    monkeypatch.setattr(A, "Nombres", lambda: None)
    r = app.delete_team("teams/Froslass__Latios.txt")
    assert not f.exists()
    movidos = sorted(p.name for p in (tmp_path / "_a_borrar" / "equipos").iterdir())
    assert len(movidos) == 2 and any(m.endswith("Froslass__Latios.txt") for m in movidos)
    assert r["nombre"] == "Froslass + Latios"
    import pytest
    with pytest.raises(ValueError):
        app.delete_team("teams/md/X.txt")          # los del metajuego no se quitan


def test_perfiles_de_la_hoja(tmp_path):
    app = A.App.__new__(A.App)
    app.logs = tmp_path
    assert app.jugadores() == {"perfiles": [], "activo": None}
    d = app.jugadores_guardar({"perfiles": [{"id": "a", "nombre": "Yo", "pid": "123", "div": "Masters", "raro": "x"},
                                            {"id": "b", "nombre": "Hermano", "div": "Juniors"}], "activo": "b"})
    assert d["activo"] == "b" and len(d["perfiles"]) == 2 and "raro" not in d["perfiles"][0]
    assert app.jugadores()["perfiles"][0]["pid"] == "123"
    app.jugadores_guardar({"perfiles": [d["perfiles"][0]], "activo": "b"})       # quitas «Hermano»
    assert app.jugadores()["activo"] == "a"


def test_lead_explicado():
    app = A.App.__new__(A.App)
    # tú: 0 (Fake Out) y 1; rival: 0 y 1 de lead. 0 deja KO a su 0, tus dos son más rápidos que su 1
    T = {"off": [[1.2, 0.3], [0.4, 0.5]], "thr": [[0.2, 0.3], [0.2, 0.4]], "spd": [[-1, 1], [-1, 1]]}
    st = {"table": T, "theirs": [{"name": "Garchomp"}, {"name": "Incineroar"}], "rivalLeads": [{"pair": [0, 1], "p": 1.0}]}
    cards = [{"name": "Rillaboom", "ability": "Grassy Surge", "moves": [{"name": "Fake Out"}]}, {"name": "Latios", "ability": "Levitate", "moves": []}]
    vals = {(0, "0-1", "0-1"): 0.3, (1, "0-1", "0-1"): 0.2}
    r = app._explica_lead("0-1", [st, st], vals, cards)
    assert "Fake Out (Rillaboom)" in r["porQue"][0] and "Herbogénesis (Rillaboom)" in r["porQue"][0]
    assert "5 de cada 10" in r["porQue"][1] and "es más rápido que 5 de cada 10" in r["porQue"][1]
    assert r["bien"] == ["Garchomp", "Incineroar"] and r["mal"] == []
    # sólo los que se usan (5 % de los equipos o más)
    assert app._explica_lead("0-1", [st, st], vals, cards, {"Garchomp": 0.3, "Incineroar": 0.01})["bien"] == ["Garchomp"]


def test_equipo_predeterminado(tmp_path, monkeypatch):
    app = A.App.__new__(A.App)
    app.logs = tmp_path
    monkeypatch.setattr(A.App, "team_files", lambda self: [{"path": "teams/Mio.txt", "name": "Mio", "grupo": "mios"},
                                                           {"path": "teams/md/X.txt", "name": "X", "grupo": "torneo"}])
    assert app.set_ajustes({"equipoPred": "teams/Mio.txt"})["equipoPred"] == "teams/Mio.txt"
    assert app.set_ajustes({"equipoPred": "teams/md/X.txt"})["equipoPred"] == "teams/Mio.txt"   # sólo tus equipos
    assert app.set_ajustes({"equipoPred": ""})["equipoPred"] == ""
