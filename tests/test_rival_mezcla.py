"""v69: lo que se espera del rival en las posiciones es mitad «juega bien» y mitad «lo que suelen hacer los jugadores»."""
import math
from vgclab.engine_client import mezclar_col


def test_mitad_y_mitad():
    col = [1.0, 0.0, 0.0]
    lp = [math.log(0.2), math.log(0.6), math.log(0.2)]
    mix, h = mezclar_col(col, lp, 0.5)
    assert [round(x, 3) for x in h] == [0.2, 0.6, 0.2]
    assert [round(x, 3) for x in mix] == [0.6, 0.3, 0.1]
    assert abs(sum(mix) - 1) < 1e-9


def test_sin_experiencia_como_antes():
    assert mezclar_col([0.3, 0.7], None, 0.5) == ([0.3, 0.7], None)
    assert mezclar_col([0.3, 0.7], [0.0, 0.0], 0.0) == ([0.3, 0.7], None)
    assert mezclar_col([0.3, 0.7], [0.0], 0.5) == ([0.3, 0.7], None)      # longitudes distintas: no se mezcla
