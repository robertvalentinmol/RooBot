"""v68: la nota del team preview sale sólo del riesgo de la selección (tus 4 y tu lead)."""
import vgclab.app as A
from vgclab.explicar import riesgo, explicar_riesgo

GANA, PIERDE = (1.0, 0.3), (0.3, 1.0)          # (daño que haces, daño que recibes) en fracción de PS


def tabla(celdas, spd=None, holders=None, base=None):
    n, k = len(celdas), len(celdas[0])
    t = {"off": [[c[0] for c in f] for f in celdas], "thr": [[c[1] for c in f] for f in celdas],
         "spd": spd or [[1] * k for _ in range(n)]}
    if holders:
        t["holders"], t["base"] = holders, base
    return t


def test_sin_respuesta_y_debilidad_compartida_pesan_su_presencia():
    # rival 1: nadie le gana y puede con los 4; rival 0: todos le ganan
    c = [[GANA, PIERDE]] * 4
    leads = [{"pair": [0, 1], "p": 1.0}]
    r = riesgo(tabla(c), [0, 1, 2, 3], [0, 1], [1.0, 0.5], leads)
    assert [x["j"] for x in r["cuatro"]["sin"]] == [1] and r["cuatro"]["sin"][0]["p"] == 0.5
    assert [x["j"] for x in r["cuatro"]["puede"]] == [1]
    assert abs(r["cuatro"]["suma"] - 1.0) < 1e-9                 # 0,5 + 0,5
    # el lead: su 1 sale siempre; tus dos no le ganan y él puede con los dos → (1 + 1) × peso del lead
    assert abs(r["w_lead"] - 1.5 / 2) < 1e-9                     # masa de los 4 (1,5) / masa del lead (2)
    assert abs(r["lead"]["suma"] - 2 * 0.75) < 1e-9
    assert abs(r["total"] - (1.0 + 1.5)) < 1e-9


def test_velocidad_cuenta_la_mitad():
    c = [[GANA]] * 4
    spd = [[-1], [-1], [-1], [1]]
    r = riesgo(tabla(c, spd), [0, 1, 2, 3], [3, 0], [1.0], [{"pair": [0], "p": 1.0}])
    assert r["cuatro"]["rapidos"][0]["lentos"] == [0, 1, 2] and abs(r["cuatro"]["suma"] - 0.5) < 1e-9
    assert r["lead"]["rapidos"] == []                             # tu 3 de lead es más rápido
    r2 = riesgo(tabla(c, spd), [0, 1, 2, 3], [0, 1], [1.0], [{"pair": [0], "p": 1.0}])
    assert abs(r2["lead"]["suma"] - 0.5 * 1.0) < 1e-9             # peso del lead 1 (masa 1 / 1)


def test_cada_lead_pesa_lo_que_sale():
    c = [[GANA, GANA, PIERDE]] * 4
    leads = [{"pair": [0, 1], "p": 0.7}, {"pair": [0, 2], "p": 0.3}]
    r = riesgo(tabla(c), [0, 1, 2, 3], [0, 1], [1.0, 0.7, 0.3], leads)
    assert r["lead"]["sin"] == [{"j": 2, "p": 0.3}]


def test_dos_megas_usa_la_que_menos_riesgo_deja():
    mega = [[GANA], [GANA], [PIERDE], [PIERDE]]
    sin_mega = [[PIERDE]] * 4
    tb = tabla(mega, holders=[True, True, False, False],
               base={"off": [[c[0][0]] for c in sin_mega], "thr": [[c[0][1]] for c in sin_mega], "spd": [[1]] * 4})
    r = riesgo(tb, [0, 1, 2, 3], [2, 1], [1.0], [{"pair": [0], "p": 1.0}])
    assert r["mega"] == 1                     # con la Mega de 1, tu lead (2 y 1) responde a su lead
    assert r["cuatro"]["sin"] == [] and r["lead"]["sin"] == []


def test_franjas_y_puntos():
    v, tono, pts, perdida = A.App._franja_tp(0.0)
    assert tono == "good" and pts == 100
    assert A.App._franja_tp(0.49)[1] == "good" and A.App._franja_tp(0.49)[2] == 90
    assert A.App._franja_tp(0.5)[1:3] == ("ok", 80)
    assert A.App._franja_tp(0.99)[1] == "ok"
    assert A.App._franja_tp(1.0)[1:3] == ("bad", 60)
    assert A.App._franja_tp(3.0)[2] == 0 and A.App._franja_tp(-0.2)[2] == 100


def _opciones():
    """Dos selecciones con el mismo riesgo: gana la de mejor cobertura; luego el turno 1."""
    a = {"sk": "a", "lk": "x", "riesgo": 1.0}
    b = {"sk": "b", "lk": "y", "riesgo": 1.0}
    c = {"sk": "c", "lk": "z", "riesgo": 0.6}
    return a, b, c


def test_orden_por_riesgo_y_empates():
    a, b, c = _opciones()
    cover, leadv = {"a": 0.2, "b": 0.5, "c": 0.0}, {"x": 0.9, "y": 0.1, "z": 0.0}
    assert sorted([a, b, c], key=A.App._clave_riesgo(cover, leadv)) == [c, b, a]
    cover["a"] = 0.5
    assert sorted([a, b], key=A.App._clave_riesgo(cover, leadv)) == [a, b]


def test_dificultad_por_opciones_correctas():
    assert A.App._dificultad_tp([0.0] + [2.0] * 89) == 2000
    assert A.App._dificultad_tp([0.0] * 11 + [2.0] * 79) == 1500
    assert A.App._dificultad_tp([0.1] * 30 + [2.0] * 60) == 1000


def test_explicar_la_diferencia_principal():
    O = [{"name": f"M{i}"} for i in range(6)]
    Th = [{"name": f"R{i}"} for i in range(6)]
    mine = {"total": 2.0, "w_lead": 2.0,
            "cuatro": {"sin": [{"j": 3, "p": 0.75}], "puede": [{"j": 3, "p": 0.75, "beats": [0, 1, 2]}], "rapidos": [], "suma": 1.5},
            "lead": {"sin": [{"j": 4, "p": 0.25}], "puede": [], "rapidos": [], "suma": 0.5}}
    best = {"total": 0.3, "w_lead": 2.0, "cuatro": {"sin": [], "puede": [], "rapidos": [{"j": 1, "p": 0.6, "lentos": [0, 1, 2]}], "suma": 0.3},
            "lead": {"sin": [], "puede": [], "rapidos": [], "suma": 0.0}}
    out = explicar_riesgo(mine, best, O, Th, "bad")
    assert "R3" in out[0] and "75 %" in out[0] and "3 de tus 4" in out[0]       # sin respuesta y puede con 3: una frase
    assert "R4" in out[1] and "lead" in out[1]
    assert len(out) <= 2
    assert "Buena" in explicar_riesgo(best, best, O, Th, "good")[0]
