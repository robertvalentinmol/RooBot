"""v75: el meta pesado por fecha y puesto, varios sets por Pokémon y 30 rivales en la ficha (motor simulado)."""

import json

import vgclab.app as A


class Motor:
    def __init__(self, calc=None):
        self.llamadas = []
        self.calc = calc

    def call(self, cmd, **kw):
        self.llamadas.append((cmd, kw))
        if cmd == "import":
            return json.loads(kw["text"])
        if cmd == "calc_rango":
            return self.calc(kw)
        raise AssertionError(cmd)


class Lock:
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _set(especie, item="", nature="Jolly", ability="X"):
    return {"species": especie, "item": item, "ability": ability, "nature": nature}


def _app(tmp_path, monkeypatch, equipos, metas, motor=None, mios=None):
    """equipos: {archivo: [sets]} en teams/md; metas: {id: meta de la hoja}; mios: {archivo: [sets]} en teams/."""
    md = tmp_path / "teams" / "md"
    md.mkdir(parents=True)
    (tmp_path / "logs" / "fichas").mkdir(parents=True)
    files = []
    for nombre, sets in equipos.items():
        (md / nombre).write_text(json.dumps(sets), encoding="utf-8")
        files.append({"path": f"teams/md/{nombre}", "name": nombre.split("_")[1] if "_" in nombre else nombre,
                      "grupo": "torneo"})
    for nombre, sets in (mios or {}).items():
        (tmp_path / "teams" / nombre).write_text(json.dumps(sets), encoding="utf-8")
        files.append({"path": f"teams/{nombre}", "name": nombre, "grupo": "mios"})
    (md / "_equipos.json").write_text(json.dumps(metas), encoding="utf-8")
    monkeypatch.setattr(A, "ROOT", tmp_path)
    app = A.App.__new__(A.App)
    app.logs = tmp_path / "logs"
    app.lock = Lock()
    app.pool = type("P", (), {"main": motor or Motor()})()
    app.nombres = A.Nombres()
    app._meta_cache = None
    app._pesos_cache = None
    app.team_files = lambda: files
    return app


def test_frecuencia_ponderada(tmp_path, monkeypatch):
    app = _app(tmp_path, monkeypatch,
               {"MD1_a.txt": [_set("Garchomp")], "MD2_b.txt": [_set("Primarina")]},
               {"MD1": {"pokemon": ["Garchomp"], "puesto": "Champion", "fecha": "2026-12-10"},
                "MD2": {"pokemon": ["Primarina"], "fecha": "2026-12-10"}})
    f = app._frecuencias_meta()
    assert abs(f["Garchomp"] - 2 / 3) < 1e-9 and abs(f["Primarina"] - 1 / 3) < 1e-9
    assert app._sets_meta()["Garchomp"]["pct"] == 67


def test_variantes(tmp_path, monkeypatch):
    items = ["Choice Scarf", "Choice Scarf", "Life Orb", "Sitrus Berry"]
    app = _app(tmp_path, monkeypatch, {f"MD{i}_x.txt": [_set("Garchomp", it)] for i, it in enumerate(items, 1)}, {})
    v = app._sets_meta()["Garchomp"]["variantes"]
    assert [(x["set"]["item"], round(x["parte"], 2)) for x in v] == [("Choice Scarf", 0.5), ("Life Orb", 0.25), ("Sitrus Berry", 0.25)]
    items.append("Choice Scarf")       # 5 equipos: Sitrus y Life Orb al 20 % se quedan fuera
    app2 = _app(tmp_path / "b", monkeypatch, {f"MD{i}_x.txt": [_set("Garchomp", it)] for i, it in enumerate(items, 1)}, {})
    assert [x["set"]["item"] for x in app2._sets_meta()["Garchomp"]["variantes"]] == ["Choice Scarf"]


def test_rivales_30_y_tope_por_pareja(tmp_path, monkeypatch):
    equipos = {f"MD{i}_Pareja{i % 10}.txt": [_set("Garchomp")] for i in range(1, 41)}
    metas = {f"MD{i}": {"pokemon": ["Garchomp"], "fecha": f"2026-12-{10 + i % 5:02d}"} for i in range(1, 41)}
    app = _app(tmp_path, monkeypatch, equipos, metas)
    r = app._ficha_rivales("teams/Mio.txt")
    assert len(r) == 20
    parejas = [p.split("_")[1] for p in r]
    assert max(parejas.count(p) for p in set(parejas)) == 2
    pesos = app._pesos_meta()
    assert [pesos[p] for p in r] == sorted((pesos[p] for p in r), reverse=True)
    app3 = _app(tmp_path / "c", monkeypatch, {f"MD{i}_P{i}.txt": [_set("Garchomp")] for i in range(1, 4)}, {})
    assert len(app3._ficha_rivales("teams/Mio.txt")) == 3
    assert A.App.FICHA_RIVALES == 30 and A.App.FICHA_V >= 75


def test_objetivos_sp_por_variante(tmp_path, monkeypatch):
    sets = [_set("Garchomp", "Choice Scarf")] * 3 + [_set("Garchomp", "Life Orb")] * 2
    equipos = {f"MD{i}_x.txt": [s, _set("Primarina", "Throat Spray")] for i, s in enumerate(sets, 1)}
    app = _app(tmp_path, monkeypatch, equipos, {}, mios={"Mio.txt": [_set("Froslass")]})

    class M2(Motor):
        def call(self, cmd, **kw):
            if cmd == "sp_optimo":
                self.llamadas.append((cmd, kw))
                return {"mons": []}
            return super().call(cmd, **kw)
    app.pool = type("P", (), {"main": M2()})()
    r = app.proponer_sp(path="teams/Mio.txt")
    assert r["objetivos"] == 2           # se cuentan Pokémon (la cabecera dice «Contra los 2 Pokémon…»), no sets
    objs = [kw for c, kw in app.pool.main.llamadas if c == "sp_optimo"][0]["objetivos"]
    por = {o["nombre"]: o["pct"] for o in objs}
    assert por == {"Garchomp (Choice Scarf)": 60, "Garchomp (Life Orb)": 40, "Primarina": 100}


def test_amenaza_elige_la_variante_mas_peligrosa(tmp_path, monkeypatch):
    sets = [_set("Garchomp", "Choice Scarf")] * 3 + [_set("Garchomp", "Life Orb")] * 2

    def calc(kw):
        a, d = kw["attacker"], kw["defender"]
        if a["species"] == "Garchomp":
            mx = 90 if a["item"] == "Life Orb" else 40
            return {"moves": [{"name": "Earthquake", "min": mx - 10, "max": mx, "ko1": "no", "acc": 100}]}
        return {"moves": [{"name": "Moonblast", "min": 30, "max": 35, "ko1": "no", "acc": 100}]}
    app = _app(tmp_path, monkeypatch, {f"MD{i}_x.txt": [s] for i, s in enumerate(sets, 1)}, {},
               motor=Motor(calc), mios={"Mio.txt": [_set("Froslass"), _set("Latios")]})
    r = app.amenaza_de("teams/Mio.txt", "Garchomp")
    assert r["variante"] == "Life Orb" and r["hits"] == 2 and r["max6"] == [90, 90]


def test_consulta_con_la_variante(tmp_path, monkeypatch):
    """Al pulsar una casilla de «Cuidado con», el detalle usa la misma variante que la tabla."""
    sets = [_set("Garchomp", "Choice Scarf")] * 3 + [_set("Garchomp", "Life Orb")] * 2
    vistos = []

    def calc(kw):
        vistos.append(kw["attacker"]["item"])
        return {"moves": []}
    app = _app(tmp_path, monkeypatch, {f"MD{i}_x.txt": [s] for i, s in enumerate(sets, 1)}, {},
               motor=Motor(calc), mios={"Mio.txt": [_set("Froslass")]})
    app.consulta_calc({"team": "teams/Mio.txt", "atk": {"lado": "meta", "especie": "Garchomp", "item": "Life Orb"}, "def": {"lado": "mio", "i": 0}})
    app.consulta_calc({"team": "teams/Mio.txt", "atk": {"lado": "meta", "especie": "Garchomp"}, "def": {"lado": "mio", "i": 0}})
    assert vistos == ["Life Orb", "Choice Scarf"]


def test_objetivos_sp_las_partes_suman_el_pokemon(tmp_path, monkeypatch):
    """Si sólo una variante llega al 25 %, representa al Pokémon entero (su peso no se pierde)."""
    sets = [_set("Garchomp", "Choice Scarf")] * 3 + [_set("Garchomp", it) for it in ("Life Orb", "Sitrus Berry")]
    app = _app(tmp_path, monkeypatch, {f"MD{i}_x.txt": [s] for i, s in enumerate(sets, 1)}, {}, mios={"Mio.txt": [_set("Froslass")]})

    class M2(Motor):
        def call(self, cmd, **kw):
            if cmd == "sp_optimo":
                self.llamadas.append((cmd, kw))
                return {"mons": []}
            return super().call(cmd, **kw)
    app.pool = type("P", (), {"main": M2()})()
    app.proponer_sp(path="teams/Mio.txt")
    objs = [kw for c, kw in app.pool.main.llamadas if c == "sp_optimo"][0]["objetivos"]
    assert objs == [{"set": _set("Garchomp", "Choice Scarf"), "pct": 100, "nombre": "Garchomp"}]


def test_variantes_con_el_mismo_objeto_se_distinguen(tmp_path, monkeypatch):
    """Revisión v75: Metagross Adamant y Jolly con la misma Mega piedra son dos sets distintos, con nombre distinto,
    y «Cuidado con» y su detalle usan el mismo."""
    sets = [_set("Metagross", "Metagrossite", "Adamant")] * 3 + [_set("Metagross", "Metagrossite", "Jolly")] * 2
    vistos = []

    def calc(kw):
        a = kw["attacker"]
        vistos.append(a.get("nature"))
        if a["species"] == "Metagross":
            mx = 90 if a["nature"] == "Jolly" else 40
            return {"moves": [{"name": "Iron Head", "min": mx - 10, "max": mx, "ko1": "no", "acc": 100}]}
        return {"moves": []}
    app = _app(tmp_path, monkeypatch, {f"MD{i}_x.txt": [s] for i, s in enumerate(sets, 1)}, {},
               motor=Motor(calc), mios={"Mio.txt": [_set("Froslass")]})
    etiquetas = [v["etiqueta"] for v in app._sets_meta()["Metagross"]["variantes"]]
    assert etiquetas == ["Metagrossite, Adamant", "Metagrossite, Jolly"]
    r = app.amenaza_de("teams/Mio.txt", "Metagross")
    assert r["variante"] == "Metagrossite, Jolly"
    vistos.clear()
    app.consulta_calc({"team": "teams/Mio.txt", "atk": {"lado": "meta", "especie": "Metagross", "item": r["variante"]}, "def": {"lado": "mio", "i": 0}})
    assert vistos == ["Jolly"]

    class M2(Motor):
        def call(self, cmd, **kw):
            if cmd == "sp_optimo":
                self.llamadas.append((cmd, kw))
                return {"mons": []}
            return super().call(cmd, **kw)
    app.pool = type("P", (), {"main": M2(calc)})()
    app.proponer_sp(path="teams/Mio.txt")
    nombres = [o["nombre"] for o in [kw for c, kw in app.pool.main.llamadas if c == "sp_optimo"][0]["objetivos"]]
    assert nombres == ["Metagross (Metagrossite, Adamant)", "Metagross (Metagrossite, Jolly)"]
