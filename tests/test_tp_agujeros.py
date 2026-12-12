"""v66: agujeros de la selección (informativos) y la recomendada (la de menos agujeros entre las cercanas)."""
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


def test_recomendada_la_de_menos_agujeros_entre_las_cercanas():
    top = {"total": 0.50, "id": "top"}
    cerca = {"total": 0.50 - 0.2, "id": "cerca"}            # 0,2 → 1,4 puntos reales: cercana
    lejos = {"total": 0.50 - 0.4, "id": "lejos"}            # 2,9 puntos reales: no cuenta
    peso = {"top": 1.0, "cerca": 0.2, "lejos": 0.0}
    assert A.App._recomendada([top, cerca, lejos], top, lambda o: peso[o["id"]]) is cerca
    assert A.App._recomendada([top, lejos], top, lambda o: peso[o["id"]]) is top
    assert A.App._recomendada([top, cerca], top, lambda o: {"top": 0.2, "cerca": 0.2}[o["id"]]) is top
