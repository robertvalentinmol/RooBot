from pathlib import Path

from vgclab.nombres import Nombres, mega_limpia, nombre_de_archivo, nombre_de_hoja, puesto_es


def test_megas_limpias():
    assert mega_limpia("Charizard-Mega-Y") == "Charizard-Y"
    assert mega_limpia("Floette-Eternal-Mega") == "Floette"
    assert mega_limpia("Garchomp-Mega-Z") == "Garchomp-Z"
    assert mega_limpia("Incineroar") == "Incineroar"


def test_puestos():
    assert puesto_es("Champion") == "campeón"
    assert puesto_es("Runner Up") == "subcampeón"
    assert puesto_es("12th") == "12.º"
    assert puesto_es("Peak 4th") == "pico 4.º"
    assert puesto_es("Top 8") == "Top 8"


def test_nombre_con_los_dos_pokemon_del_autor():
    meta = {"name": "Fairteew's Charizard-Y Regidrago Team", "usuario": "Fairteew", "evento": "-", "puesto": "",
            "pokemon": ["Charizard-Mega-Y", "Incineroar", "Basculegion", "Whimsicott", "Kingambit", "Regidrago"]}
    assert nombre_de_hoja(meta) == ("Charizard-Y + Regidrago", "otros")


def test_nombre_de_torneo_usa_las_megas():
    meta = {"name": "Wolfey's r/VGC Regulation M-D Kickoff Cup Runner Up Team", "usuario": "WolfeyGlick",
            "evento": "r/VGC Regulation M-D Kickoff Cup", "puesto": "Runner Up",
            "pokemon": ["Garchomp-Mega-Z", "Heatran-Mega", "Basculegion", "Rillaboom", "Regieleki", "Ninetales-Alola"]}
    assert nombre_de_hoja(meta) == ("Garchomp-Z + Heatran", "torneo")
    from vgclab.nombres import detalle_de_hoja
    assert detalle_de_hoja(meta) == "WolfeyGlick · Kickoff Cup, subcampeón"


def test_sin_datos_limpia_el_archivo():
    assert nombre_de_archivo(Path("MD10_Xenas_Charizard-Y_Terrakion_Team.txt")) == "Xenas Charizard-Y Terrakion"
    assert nombre_de_archivo(Path("floette_balance.txt")) == "Floette balance"


def test_nombres_de_md_son_dos_pokemon():
    carpeta = Path(__file__).resolve().parents[1] / "teams" / "md"
    if not (carpeta / "_equipos.json").exists():
        return
    n = Nombres()
    for f in carpeta.glob("*.txt"):
        nombre = n.de(f)[0]
        assert nombre.count(" + ") == 1 and "_" not in nombre and "·" not in nombre, nombre


def test_la_app_numera_los_nombres_repetidos():
    import types
    import vgclab.app as A
    nombres = [t["name"] for t in A.App.team_files(types.SimpleNamespace(rival_dirs=["teams/md"], nombres=Nombres()))]
    assert len(nombres) == len(set(nombres))


def test_nombre_por_pokemon_pone_las_megas_primero():
    from vgclab.nombres import nombre_por_pokemon
    txt = "Incineroar @ Sitrus Berry\nAbility: Intimidate\n- Fake Out\n\nCharizard @ Charizardite Y\nAbility: Blaze\n- Heat Wave\n"
    assert nombre_por_pokemon(txt) == "Charizard-Y + Incineroar"


def test_nombres_se_releen_si_cambia_el_json(tmp_path):
    """v73: equipos importados con la app abierta (mantenimiento.bat) salen con su nombre bonito sin reiniciar."""
    import json, os
    from vgclab.nombres import Nombres
    f = tmp_path / "MD9_x_Team.txt"
    f.write_text("", encoding="utf-8")
    N = Nombres()
    assert N.de(f)[0] == "X"                                   # aún sin datos de la hoja
    (tmp_path / "_equipos.json").write_text(json.dumps({"MD9": {"name": "Ana's Team",
                                            "pokemon": ["Charizard-Mega-Y", "Regidrago"]}}), encoding="utf-8")
    os.utime(tmp_path / "_equipos.json", (2e9, 2e9))
    assert N.de(f)[0] == "Charizard-Y + Regidrago"
