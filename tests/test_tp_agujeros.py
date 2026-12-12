"""v66: agujeros de la selección (explicar.agujeros). Desde la v68 la recomendada sale del riesgo (test_tp_riesgo)."""
import vgclab.app as A
from vgclab.explicar import agujeros

GANA, PIERDE = (1.0, 0.3), (0.3, 1.0)          # (daño que haces, daño que recibes) en fracción de PS


def tabla(celdas, spd=None, holders=None, base=None):
    """celdas[i][j] = GANA / PIERDE; spd[i][j] = +1 si el tuyo es más rápido."""
    n, k = len(celdas), len(celdas[0])
    t = {"off": [[c[0] for c in f] for f in celdas], "thr": [[c[1] for c in f] for f in celdas],
         "spd": spd or [[1] * k for _ in range(n)]}
    if holders:
        t["holders"], t["base"] = holders, base
    return t


def test_rival_sin_respuesta_y_que_puede_con_tres():
    c = [[GANA, PIERDE, PIERDE], [GANA, PIERDE, PIERDE], [GANA, PIERDE, PIERDE], [GANA, PIERDE, GANA]]
    a = agujeros(tabla(c), [0, 1, 2, 3], [1.0, 0.6, 0.5])
    assert a["sin"] == [1]                                   # nadie gana al rival 1
    assert [x["j"] for x in a["puede"]] == [1, 2] and a["puede"][1]["beats"] == [0, 1, 2]
    assert abs(a["peso"] - (0.6 + 0.6 + 0.5)) < 1e-9


def test_rival_poco_probable_no_cuenta():
    c = [[GANA, PIERDE]] * 4
    a = agujeros(tabla(c), [0, 1, 2, 3], [1.0, 0.1])
    assert a["sin"] == [] and a["puede"] == [] and a["peso"] == 0


def test_rapidos():
    c = [[GANA]] * 4
    spd = [[-1], [-1], [-1], [1]]
    a = agujeros(tabla(c, spd), [0, 1, 2, 3], [1.0])
    assert a["rapidos"] == [{"j": 0, "lentos": [0, 1, 2]}]


def test_dos_megas_usa_la_que_menos_deja():
    # con Mega, 0 y 1 ganan al rival 0; sin Mega, ninguno: con una sola Mega, uno de los dos le gana
    mega = [[GANA], [GANA], [PIERDE], [PIERDE]]
    sin_mega = [[PIERDE], [PIERDE], [PIERDE], [PIERDE]]
    tb = tabla(mega, holders=[True, True, False, False],
               base={"off": [[c[0][0]] for c in sin_mega], "thr": [[c[0][1]] for c in sin_mega], "spd": [[1]] * 4})
    a = agujeros(tb, [0, 1, 2, 3], [1.0])
    assert a["sin"] == [] and a["puede"][0]["beats"] == [1, 2, 3]       # Mega de 0: 1 pierde en su forma base

