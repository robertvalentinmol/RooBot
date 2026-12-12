"""v67: frecuencias reales de lo que trae cada Pokémon al team preview (para predecir al rival)."""
from vgclab import uso_rival as U

LOG = """|player|p1|Ana|
|player|p2|Bea|
|poke|p1|Incineroar, L50|
|poke|p1|Rillaboom, L50|
|poke|p1|Charizard, L50|
|poke|p1|Garchomp, L50|
|poke|p1|Gengar, L50|
|poke|p1|Sinistcha, L50|
|poke|p2|A, L50|
|poke|p2|B, L50|
|poke|p2|C, L50|
|poke|p2|D, L50|
|poke|p2|E, L50|
|start
|switch|p1a: Inci|Incineroar, L50|100/100
|switch|p1b: Zard|Charizard, L50|100/100
|switch|p2a: A|A, L50|100/100
|switch|p2b: B|B, L50|100/100
|turn|1
|detailschange|p1b: Zard|Charizard-Mega-Y, L50
|switch|p1a: Grass|Rillaboom, L50|100/100
|turn|2
|switch|p1b: Chomp|Garchomp, L50|100/100
"""


def test_lee_equipo_leads_y_cuatro():
    eq = U.equipos(LOG)
    p1 = next(e for e in eq if e["lado"] == "p1")
    assert p1["seis"] == ["incineroar", "rillaboom", "charizard", "garchomp", "gengar", "sinistcha"]
    assert p1["lead"] == [0, 2] and p1["cuatro"] == [0, 1, 2, 3]
    assert all(e["lado"] != "p2" for e in eq)            # p2 sólo enseña 5: no cuenta


def test_cuenta_con_peso_por_regulacion():
    uso = U.cuenta([("x-regmd-1", LOG), ("x-regmc-2", LOG)], peso={"regmd": 3})
    inci = uso["sp"]["incineroar"]
    assert inci == [4, 4, 4, 4]                          # 3 (M-D) + 1 (M-C) equipos, leads, con 4 vistos, traído
    assert uso["sp"]["gengar"] == [4, 0, 4, 0]
    assert uso["par"]["charizard|incineroar"] == [4, 4]
    assert uso["meta"]["equipos"] == 2


def test_normaliza_megas_y_formas():
    assert U.clave("Charizard-Mega-Y") == "charizard" and U.clave("Gourgeist-*") == "gourgeist"
    assert U.clave("Floette-Eternal") == "floette-eternal"
