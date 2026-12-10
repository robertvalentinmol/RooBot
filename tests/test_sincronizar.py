"""Sincronizar PC ↔ Thor: juntar el progreso de los dos sin perder ni repetir nada."""
import json
import threading
import time

from vgclab import sincronizar as S


def _d(ej, rating=None, repaso=None, borr=None, ident="a"):
    d = {"id": ident, "csv": {"ejercicios.csv": "fecha,tipo,puntos\r\n" + "".join(f"{f},{t},{p}\r\n" for f, t, p in ej)},
         "json": {}, "fichas": {}, "teams": {}}
    if rating is not None:
        d["json"]["rating.json"] = rating
    if repaso is not None:
        d["json"]["repaso.json"] = repaso
    if borr is not None:
        d["json"]["sync_borrados.json"] = borr
    return d


def test_csv_une_sin_repetir_y_en_orden():
    a = _d([("2026-12-01 10:00", "lead", 80), ("2026-12-03 10:00", "medio", 50)])
    b = _d([("2026-12-02 09:00", "final", 90), ("2026-12-01 10:00", "lead", 80)])
    j = S.juntar(a, b)
    filas = j["csv"]["ejercicios.csv"].strip().splitlines()
    assert filas[0] == "fecha,tipo,puntos" and len(filas) == 4
    assert [f[:10] for f in filas[1:]] == ["2026-12-01", "2026-12-02", "2026-12-03"]
    assert S.juntar(b, a)["csv"]["ejercicios.csv"] == j["csv"]["ejercicios.csv"]


def test_rating_se_recalcula_con_todos_los_ejercicios():
    ra = {"tactico": {"r": 1520, "n": 1, "hist": [["2026-12-01 10:00", 1520.0, 1500, 100, 1500.0]]}}
    rb = {"tactico": {"r": 1480, "n": 1, "hist": [["2026-12-02 10:00", 1480.0, 1500, 0, 1500.0]]}}
    j = S.rating_juntar(ra, rb)["tactico"]
    assert j["n"] == 2 and len(j["hist"]) == 2
    assert j["hist"][0][1] == 1520.0                      # el primero, igual
    assert j["hist"][1][4] == 1520.0 and j["r"] < 1500   # el segundo parte del rating tras el primero
    assert S.rating_juntar(rb, ra)["tactico"]["r"] == j["r"]
    assert S.rating_juntar(j and {"tactico": j}, rb)["tactico"]["n"] == 2   # sincronizar otra vez no duplica


def test_repaso_se_queda_el_mas_avanzado_y_respeta_los_dominados():
    a = _d([], repaso=[{"id": "x", "repasos": 2, "nivel": 2}, {"id": "y", "repasos": 0, "nivel": 0}])
    b = _d([], repaso=[{"id": "x", "repasos": 1, "nivel": 1}, {"id": "z", "repasos": 0, "nivel": 0}], borr={"repaso": ["y"]})
    j = S.juntar(a, b)["json"]
    assert {x["id"]: x["repasos"] for x in j["repaso.json"]} == {"x": 2, "z": 0}
    assert j["sync_borrados.json"]["repaso"] == ["y"]


def test_contadores_por_dispositivo_no_se_suman_dos_veces():
    a = {"id": "pc", "json": {"repaso_contador.json": {"dispositivos": {"pc": {"dominados": 3}, "thor": {"dominados": 1}}}}}
    b = {"id": "thor", "json": {"repaso_contador.json": {"dispositivos": {"thor": {"dominados": 2}}}}}
    j = S.juntar(a, b)["json"]["repaso_contador.json"]["dispositivos"]
    assert j == {"pc": {"dominados": 3}, "thor": {"dominados": 2}}


def test_recoger_y_aplicar_ida_y_vuelta(tmp_path):
    pc, thor = tmp_path / "pc", tmp_path / "thor"
    for d, filas in ((pc, "2026-12-01 10:00,lead,80\n"), (thor, "2026-12-02 10:00,medio,40\n")):
        d.mkdir()
        (d / "ejercicios.csv").write_text("fecha,tipo,puntos\n" + filas, encoding="utf-8")
    j = S.juntar(S.recoger(pc), S.recoger(thor))
    S.aplicar(pc, None, j)
    S.aplicar(thor, None, j)
    assert (pc / "ejercicios.csv").read_text(encoding="utf-8") == (thor / "ejercicios.csv").read_text(encoding="utf-8")
    assert len((pc / "ejercicios.csv").read_text(encoding="utf-8").strip().splitlines()) == 3


def test_receptor_pide_el_codigo(tmp_path, monkeypatch):
    monkeypatch.setattr(S, "PUERTO", 18766)
    monkeypatch.setattr(S, "PUERTO_UDP", 18767)
    recibido = {}

    def al_recibir(d):
        recibido.update(d)
        return {"csv": {}, "json": {}, "fichas": {}, "teams": {}}
    r = S.Receptor(tmp_path, al_recibir)
    r.arrancar()
    try:
        time.sleep(0.2)
        codigo = S.conf(tmp_path)["codigo"]
        try:
            S.enviar("127.0.0.1", "000000" if codigo != "000000" else "111111", {"x": 1}, puerto=18766, timeout=5)
            assert False, "debía rechazar un código malo"
        except ValueError as e:
            assert "Código" in str(e)
        out = S.enviar("127.0.0.1", codigo, {"x": 1, "nombre": "Thor"}, puerto=18766, timeout=5)
        assert out["ok"] and recibido["x"] == 1
    finally:
        r.parar()


def test_app_thor_sincroniza_con_app_pc(tmp_path, monkeypatch):
    """De punta a punta: la «Thor» envía, el «PC» recibe; los dos acaban con los ejercicios de los dos."""
    from vgclab import app as A
    monkeypatch.setattr(S, "PUERTO", 18866)
    monkeypatch.setattr(S, "PUERTO_UDP", 18867)
    monkeypatch.setattr(A, "ROOT", tmp_path)

    def mini(nombre, fila):
        d = tmp_path / nombre
        d.mkdir()
        (d / "ejercicios.csv").write_text("fecha,tipo,puntos\n" + fila, encoding="utf-8")
        a = A.App.__new__(A.App)
        a.logs, a.lock, a._sync_lock = d, threading.Lock(), threading.Lock()
        a.sync_ultima = a.sync_error = None
        a.recargar_datos = lambda: None
        a.receptor = S.Receptor(d, a._sync_recibido)
        return a
    pc, thor = mini("pc", "2026-12-01 10:00,lead,80\n"), mini("thor", "2026-12-02 10:00,medio,40\n")
    pc.sync_ajustes({"recibir": True})
    try:
        time.sleep(0.2)
        thor.sync_ajustes({"destino": "127.0.0.1", "codigo_destino": S.conf(pc.logs)["codigo"], "auto": False})
        est = thor.sync_ahora()
        assert est["ultima"]["ejercicios"] == 2
        for d in (pc.logs, thor.logs):
            assert len((d / "ejercicios.csv").read_text(encoding="utf-8").strip().splitlines()) == 3
    finally:
        pc.receptor.parar()


def test_imagenes_del_pc_con_codigo_y_sin_salirse(tmp_path, monkeypatch):
    """v61: la Thor copia del PC las imágenes que le faltan (sprites, tipos, medallas), sólo con el código."""
    monkeypatch.setattr(S, "PUERTO", 18966)
    monkeypatch.setattr(S, "PUERTO_UDP", 18967)
    web = tmp_path / "web"
    (web / "sprites" / "home").mkdir(parents=True)
    (web / "sprites" / "home" / "menu-gliscor.png").write_bytes(b"PNG1")
    (web / "img" / "medallas").mkdir(parents=True)
    (web / "img" / "medallas" / "roca.png").write_bytes(b"PNG2")
    (tmp_path / "secreto.txt").write_text("no")
    logs = tmp_path / "logs"
    logs.mkdir()
    codigo = S.conf(logs)["codigo"]
    rec = S.Receptor(logs, lambda d: d, web=web)
    rec.arrancar()
    try:
        lista = {x["p"] for x in S.imagenes_del_otro("127.0.0.1", codigo)}
        assert lista == {"sprites/home/menu-gliscor.png", "img/medallas/roca.png"}
        assert S.bajar_imagen("127.0.0.1", codigo, "sprites/home/menu-gliscor.png") == b"PNG1"
        import pytest, urllib.error
        with pytest.raises(ValueError):
            S.imagenes_del_otro("127.0.0.1", "000000")
        for malo in ("../secreto.txt", "sprites/../../secreto.txt", "logs/sync.json"):
            with pytest.raises(urllib.error.HTTPError):
                S.bajar_imagen("127.0.0.1", codigo, malo)
    finally:
        rec.parar()
