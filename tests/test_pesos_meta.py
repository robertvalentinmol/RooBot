"""v75: peso de cada equipo del meta (reciente y bien clasificado pesa más)."""

import pytest

from vgclab.pesos_meta import factor_puesto, fecha_mas_nueva, peso_equipo


@pytest.mark.parametrize("puesto,f", [("Champion", 2), ("1st", 2), ("Runner Up", 1.7), ("2nd", 1.7), ("Top 4", 1.5),
                                      ("3rd", 1.5), ("4th", 1.5), ("Top 8", 1.3), ("5th", 1.3), ("8th", 1.3),
                                      ("Top 16", 1.15), ("12th", 1.15), ("Peak 4th", 1.2), ("Peak 1st", 1.2),
                                      ("", 1), ("-", 1), (None, 1), ("33rd", 1)])
def test_factor_puesto(puesto, f):
    assert factor_puesto(puesto) == pytest.approx(f)


def test_peso_equipo():
    assert peso_equipo({"fecha": "2026-11-14", "puesto": "Champion"}, "2026-12-14") == pytest.approx(1.0)
    assert peso_equipo({"fecha": "2026-12-14"}, "2026-12-14") == pytest.approx(1.0)
    assert peso_equipo({"fecha": "2026-11-14"}, "2026-12-14") == pytest.approx(0.5)
    assert peso_equipo(None, "2026-12-14") == 1
    assert peso_equipo({"fecha": "x"}, "2026-12-14") == 1
    assert peso_equipo({"fecha": "2026-12-01", "puesto": "Top 8"}, None) == pytest.approx(1.3)


def test_fecha_mas_nueva():
    assert fecha_mas_nueva([None, {"fecha": "2026-12-01"}, {"fecha": "2026-12-04"}, {"fecha": "mal"}]) == "2026-12-04"
    assert fecha_mas_nueva([None, {}]) is None
