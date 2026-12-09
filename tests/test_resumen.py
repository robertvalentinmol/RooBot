"""Resumen corto de los ejercicios (v46): como mucho 3 líneas, sin la escala de valor."""
from vgclab.explicar import jugada_corta, resumen_posicion

OURS = [{"label": "Rillaboom: Wood Hammer → Raichu | Zangoose: Fake Out → Raichu"},
        {"label": "Rillaboom: Wood Hammer → Rillaboom | Zangoose: Close Combat → Rillaboom"}]


def _m(name, ko, end=0.5, active=True):
    return {"name": name, "start": 1.0, "end": end, "ko": ko, "active": active}


OM = {"mons": [[_m("Rillaboom", 0.0), _m("Zangoose", 1.0, 0)], [_m("Raichu", 0.93, 0), _m("Rillaboom", 0.0)]], "slots": {}}
OB = {"mons": [[_m("Rillaboom", 0.0), _m("Zangoose", 0.0)], [_m("Raichu", 0.0), _m("Rillaboom", 1.0, 0)]], "slots": {}}


def test_jugada_corta():
    assert jugada_corta(OURS[1]["label"]) == "Wood Hammer + Close Combat a Rillaboom"
    assert jugada_corta("Latios-Mega: Protect | Zangoose: Facade → Incineroar") == "Latios-Mega: Protect · Zangoose: Facade a Incineroar"


def test_error_en_final_tres_lineas_claras():
    la = {"q2": {0: 0.16, 1: 0.84}}
    r = resumen_posicion(OURS, {0: 0.17, 1: 0.83}, 0, 1, "bad", OM, OB, la=la)
    assert len(r) == 3
    assert r[0] == "Mejor: **Wood Hammer + Close Combat a Rillaboom**."
    assert "cae su **Rillaboom** (100 % frente a 0 %)" in r[1] and "tu **Zangoose** aguanta" in r[1]
    assert r[2] == "Ganas el **92 %** (con la tuya, el 58 %)."
    assert not any("escala" in l or "+0." in l for l in r)


def test_buena_jugada():
    r = resumen_posicion(OURS, {0: 0.5, 1: 0.4}, 0, 0, "good", OM, None)
    assert r[0].startswith("**Buena jugada**") and "Dejas KO a su **Raichu** el 93 %" in r[1] and "≈75 %" in r[2]
