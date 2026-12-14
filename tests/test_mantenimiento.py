"""v72: «Ajustes → Mantenimiento»: las opciones 1 a 7 de mantenimiento.bat desde la app."""
import time

import pytest

from vgclab import mantenimiento as M


def _espera(m, seg=60):
    t0 = time.time()
    while m.estado().get("corriendo") and time.time() - t0 < seg:
        time.sleep(0.2)
    return m.estado()


def test_las_siete_tareas_como_el_bat():
    assert list(M.TAREAS) == ["1", "2", "3", "4", "5", "6", "7"]
    assert M.TAREAS["1"]["pasos"][0] == "IMPORTAR" and M.TAREAS["2"]["pasos"] == ["IMPORTAR", M.SPRITES]
    assert M.TAREAS["3"]["pasos"] == [M.APRENDER, M.USO_RIVAL]
    for t in M.TAREAS.values():
        assert t["desc"] and t["dura"]


def test_correr_y_acabar(tmp_path, monkeypatch):
    monkeypatch.setitem(M.TAREAS, "5", {**M.TAREAS["5"], "pasos": [("Eco", ["timeit", "-n", "1", "pass"])]})
    acabadas = []
    m = M.Mantenimiento(tmp_path, al_acabar=acabadas.append)
    m.empezar("5")
    with pytest.raises(ValueError):
        m.empezar("5") if m.estado().get("corriendo") else (_ for _ in ()).throw(ValueError("ya acabó"))
    e = _espera(m)
    assert e["resultado"] == "hecho" and acabadas == ["5"]
    assert "Eco" in (tmp_path / "mantenimiento.log").read_text(encoding="utf-8")
    with pytest.raises(ValueError):
        m.empezar("9")


def test_parar(tmp_path, monkeypatch):
    monkeypatch.setitem(M.TAREAS, "6", {**M.TAREAS["6"], "pasos": [("Largo", ["timeit", "-n", "1", "import time; time.sleep(60)"])]})
    m = M.Mantenimiento(tmp_path)
    m.empezar("6")
    time.sleep(1.5)
    m.parar()
    e = _espera(m, 20)
    assert e["resultado"] == "parada" and e["segundos"] < 20


def test_un_error_se_explica(tmp_path, monkeypatch):
    monkeypatch.setitem(M.TAREAS, "5", {**M.TAREAS["5"], "pasos": [("Roto", ["vgclab.no_existe"])]})
    m = M.Mantenimiento(tmp_path)
    m.empezar("5")
    e = _espera(m)
    assert e["resultado"] == "error" and "Roto" in e["mensaje"]
