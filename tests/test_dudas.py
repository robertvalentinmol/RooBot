"""v64: «No me convence» y «Mis dudas»: guardar, juzgar, quitar de «Repasar errores» y sincronizar."""
from vgclab import sincronizar as S
from vgclab.app import Dudas, Repaso


def _duda(**k):
    return dict({"tipo": "medio", "eleccion": "A: Protect", "choice": "move 1", "mejor": "A: Tackle",
                 "veredicto": "Error", "tone": "bad", "perdida": 0.4, "pos": {"state": {}}}, **k)


def test_guardar_y_juzgar(tmp_path):
    d = Dudas(tmp_path / "dudas.json", reg="md")
    a = d.add(_duda())
    b = d.add(_duda(eleccion="B"))
    assert [x["id"] for x in d.pendientes()] == [a["id"], b["id"]]
    d.juzgar(a["id"], "yo", "el Protect gana tiempo", {"verdict": "Dudosa"})
    st = d.stats()
    assert st == {"total": 2, "pendientes": 1, "juicios": {"yo": 1, "app": 0, "ambas": 0, "nose": 0}}
    # se guarda en disco: otra instancia lo lee igual
    d2 = Dudas(tmp_path / "dudas.json", reg="md")
    x = d2.get(a["id"])
    assert x["juicio"] == "yo" and x["nota_juicio"] == "el Protect gana tiempo" and x["fondo"]["verdict"] == "Dudosa"


def test_solo_las_de_la_regulacion_activa(tmp_path):
    d = Dudas(tmp_path / "dudas.json", reg="md")
    d.add(_duda())
    otra = Dudas(tmp_path / "dudas.json", reg="me")
    assert otra.pendientes() == [] and otra.stats()["total"] == 0


def test_tope_olvida_antes_las_juzgadas(tmp_path, monkeypatch):
    monkeypatch.setattr(Dudas, "TOPE", 3)
    d = Dudas(tmp_path / "dudas.json", reg="md")
    a = d.add(_duda())
    d.juzgar(a["id"], "app", "", None)
    ids = [d.add(_duda())["id"] for _ in range(3)]
    assert [x["id"] for x in d.items] == ids          # se fue la juzgada, no una pendiente


def test_repaso_devuelve_id_y_se_puede_quitar(tmp_path):
    r = Repaso(tmp_path / "repaso.json", reg="md")
    rid = r.add({"tipo": "medio", "eleccion": "A", "mejor": "B", "perdida": 0.3})
    assert isinstance(rid, str) and r.stats()["total"] == 1
    assert r.quitar(rid) is True and r.stats()["total"] == 0
    assert r.quitar(rid) is False
    # y se apunta como borrado, para que al sincronizar tampoco vuelva desde la Thor
    import json
    assert rid in json.loads((tmp_path / "sync_borrados.json").read_text(encoding="utf-8"))["repaso"]


def test_sincronizar_gana_la_juzgada():
    a = {"json": {"dudas.json": [{"id": "x", "juicio": None}, {"id": "y", "juicio": None}]}}
    b = {"json": {"dudas.json": [{"id": "x", "juicio": "yo", "juzgada": "2026-12-10 18:00"}, {"id": "z", "juicio": None}]}}
    for j in (S.juntar(a, b)["json"], S.juntar(b, a)["json"]):
        got = {x["id"]: x["juicio"] for x in j["dudas.json"]}
        assert got == {"x": "yo", "y": None, "z": None}


def test_recoger_incluye_las_dudas(tmp_path):
    (tmp_path / "dudas.json").write_text('[{"id": "x", "juicio": null}]', encoding="utf-8")
    assert S.recoger(tmp_path)["json"]["dudas.json"] == [{"id": "x", "juicio": None}]
