"""Veredicto con comprobación (v47): sólo es error si al repetir el cálculo también lo es."""
from vgclab.veredicto import DUDOSA, confirmar


def test_error_confirmado():
    assert confirmar(("Error grave", "bad", 10, False), ("Error", "bad", 30, False)) == ("Error grave", "bad", 20, False)


def test_error_no_confirmado_es_dudosa():
    v = confirmar(("Error", "bad", 40, False), ("Aceptable", "ok", 85, False))
    assert v == (DUDOSA, "ok", 70, True)
    assert confirmar(("Error", "bad", 40, False), ("Correcta", "good", 95, False))[3] is True
    assert confirmar(("Error", "bad", 40, False), ("Discutible", "ok", 70, True))[3] is True   # la 2.ª la ve «de plan»


def test_lo_que_no_es_error_no_cambia():
    assert confirmar(("Aceptable", "ok", 80, False), ("Error", "bad", 10, False)) == ("Aceptable", "ok", 80, False)
