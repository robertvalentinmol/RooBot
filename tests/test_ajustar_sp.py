"""v74: «Ajustar SP al meta» desde la app (el motor se simula: sus cálculos se prueban en tests/js/sp.test.js)."""

import pytest

import vgclab.app as A

TEXTO = """Froslass @ Froslassite
Ability: Cursed Body
Level: 50
EVs: 24 HP / 1 Def / 9 SpA / 32 Spe
Timid Nature
- Blizzard
- Protect
"""
NUEVO = TEXTO.replace("EVs: 24 HP / 1 Def / 9 SpA / 32 Spe", "EVs: 32 HP / 2 SpA / 32 Spe")


class Motor:
    """Hace de motor: apunta las llamadas y responde lo justo."""

    def __init__(self, valido=True):
        self.llamadas = []
        self.valido = valido

    def call(self, cmd, **kw):
        self.llamadas.append((cmd, kw))
        if cmd == "import":
            return [{"species": "Froslass", "evs": {"hp": 24, "def": 1, "spa": 9, "spe": 32}}]
        if cmd == "normalize":
            return kw["text"]
        if cmd == "validate":
            return {"ok": self.valido, "problems": [] if self.valido else ["Froslass no puede llevar eso"]}
        if cmd == "sp_optimo":
            return {"mons": [{"species": "Froslass", "igual": False}]}
        if cmd == "sp_aplicar":
            return {"text": NUEVO}
        raise AssertionError(cmd)


class Lock:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def acquire(self, timeout=None):
        return True

    def release(self):
        pass


def _app(tmp_path, monkeypatch, motor=None):
    (tmp_path / "teams").mkdir()
    (tmp_path / "logs" / "fichas").mkdir(parents=True)
    monkeypatch.setattr(A, "ROOT", tmp_path)
    app = A.App.__new__(A.App)
    app.logs = tmp_path / "logs"
    app.lock = Lock()
    app.pool = type("P", (), {"main": motor or Motor()})()
    app.nombres = A.Nombres()
    app._sets_meta = lambda: {"Garchomp": {"set": {"species": "Garchomp"}, "pct": 30},
                              "Primarina": {"set": {"species": "Primarina"}, "pct": 5},
                              "Talonflame": {"set": {"species": "Talonflame"}, "pct": 4}}
    return app


def _equipo(tmp_path, app):
    f = tmp_path / "teams" / "Froslass__Latios.txt"
    f.write_text(TEXTO, encoding="utf-8")
    app.team_files = lambda: [{"path": "teams/Froslass__Latios.txt", "name": "Froslass + Latios", "grupo": "mios"}]
    return f


def test_objetivos_del_meta(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch)
    _equipo(tmp_path, app)
    r = app.proponer_sp(path="teams/Froslass__Latios.txt")
    cmd, kw = [x for x in app.pool.main.llamadas if x[0] == "sp_optimo"][0]
    assert sorted(o["pct"] for o in kw["objetivos"]) == [5, 30]          # el 4 % se queda fuera
    assert kw["naturaleza"] is False
    assert r["objetivos"] == 2 and r["texto"].strip() == TEXTO.strip() and r["mons"][0]["species"] == "Froslass"


def test_aplicar_mueve_la_version_anterior(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch)
    f = _equipo(tmp_path, app)
    r = app.aplicar_sp(TEXTO, [{"i": 0, "evs": {"hp": 32, "spa": 2, "spe": 32}}], path="teams/Froslass__Latios.txt")
    assert f.read_text(encoding="utf-8") == NUEVO and r["texto"] == NUEVO
    viejos = list((tmp_path / "_a_borrar" / "equipos").glob("*_Froslass__Latios.txt"))
    assert len(viejos) == 1 and viejos[0].read_text(encoding="utf-8") == TEXTO


def test_aplicar_deja_la_ficha_para_rehacer(tmp_path, monkeypatch):
    import json
    app = _app(tmp_path, monkeypatch)
    _equipo(tmp_path, app)
    ficha = app._plan_dir() / f"{app._ficha_key('teams/Froslass__Latios.txt')}.json"
    ficha.write_text(json.dumps({"v": app.FICHA_V, "notes": "mis notas"}), encoding="utf-8")
    app.aplicar_sp(TEXTO, [{"i": 0, "evs": {"hp": 32}}], path="teams/Froslass__Latios.txt")
    d = json.loads(ficha.read_text(encoding="utf-8"))
    assert d["v"] < app.FICHA_V and d["notes"] == "mis notas"


def test_aplicar_sin_cambios_no_mueve_nada(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch)
    f = _equipo(tmp_path, app)
    r = app.aplicar_sp(TEXTO, [], path="teams/Froslass__Latios.txt")
    assert f.read_text(encoding="utf-8") == TEXTO and r["texto"] == TEXTO
    assert not (tmp_path / "_a_borrar").exists()


def test_aplicar_invalido(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch, Motor(valido=False))
    f = _equipo(tmp_path, app)
    with pytest.raises(ValueError):
        app.aplicar_sp(TEXTO, [{"i": 0, "evs": {"hp": 32}}], path="teams/Froslass__Latios.txt")
    assert f.read_text(encoding="utf-8") == TEXTO


def test_proponer_paste_sin_internet(tmp_path, monkeypatch):
    import vgclab.importar as I
    app = _app(tmp_path, monkeypatch)

    def falla(*a, **k):
        raise OSError("sin red")
    monkeypatch.setattr(I, "fetch_paste", falla)
    with pytest.raises(ValueError, match="No he podido descargar el paste"):
        app.proponer_sp(source="https://pokepast.es/0123456789abcdef")


def test_proponer_paste_en_texto(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch)
    r = app.proponer_sp(source=TEXTO, naturaleza=True)
    kw = [x for x in app.pool.main.llamadas if x[0] == "sp_optimo"][0][1]
    assert kw["naturaleza"] is True and "Froslass" in r["texto"]


def test_add_team_igual_que_antes(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch)
    r = app.add_team(TEXTO, "Mi Froslass")
    assert r == {"path": "teams/Mi_Froslass.txt", "name": "Mi Froslass", "grupo": "mios", "notas": []}
    # (la adaptación a Champions quita «Level: 50», como siempre)
    assert (tmp_path / "teams" / "Mi_Froslass.txt").read_text(encoding="utf-8").strip() == TEXTO.replace("Level: 50\n", "").strip()


def test_proponer_reparte_entre_procesos(tmp_path, monkeypatch):
    """Revisión v74: el cálculo se reparte entre los procesos del motor (cada uno unos Pokémon) y no bloquea el principal."""
    class MotorSolo(Motor):
        def call(self, cmd, **kw):
            if cmd == "import":
                self.llamadas.append((cmd, kw))
                return [{"species": n} for n in ("A", "B", "C", "D", "E", "F")]
            if cmd == "sp_optimo":
                self.llamadas.append((cmd, kw))
                return {"mons": [{"i": i, "species": "ABCDEF"[i]} for i in kw["solo"]]}
            return super().call(cmd, **kw)
    e1, e2, e3 = MotorSolo(), MotorSolo(), MotorSolo()
    app = _app(tmp_path, monkeypatch, e1)
    app.pool = type("P", (), {"main": e1, "engines": [e1, e2, e3], "exec": None})()
    _equipo(tmp_path, app)
    r = app.proponer_sp(path="teams/Froslass__Latios.txt")
    assert [m["species"] for m in r["mons"]] == list("ABCDEF")
    solos = [kw["solo"] for e in (e2, e3) for c, kw in e.llamadas if c == "sp_optimo"]
    assert sorted(i for s in solos for i in s) == list(range(6)) and all(solos)
    assert not [c for c, kw in e1.llamadas if c == "sp_optimo"]      # el principal queda libre si hay más procesos
