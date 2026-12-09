"""Sprites estáticos de HOME (v46): el nombre de Showdown se traduce al número de PokeAPI."""
import vgclab.sprites as S


def test_numero_de_pokeapi():
    assert S.pokeapi_id("froslass-mega.png") == 10285
    assert S.pokeapi_id("raichu-megay.png") == 10305
    assert S.pokeapi_id("charizard-megax.png") == 10034
    assert S.pokeapi_id("indeedee.png") == 876          # forma por defecto: el de la especie
    assert S.pokeapi_id("noexiste.png") is None


def test_home_es_una_carpeta_valida():
    assert S._split("home/froslass-mega.png") == ("home", "froslass-mega.png")


def test_formas_abreviadas_de_showdown():
    assert S.pokeapi_id("meowstic-fmega.png") == S.pokeapi_id("meowstic-female-mega.png") != S.pokeapi_id("meowstic.png")
    assert S.pokeapi_id("indeedee-f.png") == S.pokeapi_id("indeedee-female.png")
    assert S.pokeapi_id("sinistcha-masterpiece.png") == S.pokeapi_id("sinistcha.png")   # forma sólo estética: la base


def test_los_de_los_menus_son_los_mismos_pokemon():
    assert S.pokeapi_id("menu-rayquaza-mega.png") == S.pokeapi_id("rayquaza-mega.png") == 10079
    assert S.pokeapi_id("menu-ninetales-alola.png") == 10104


def test_fondos_oficiales_solo_los_conocidos():
    from vgclab import sprites
    assert "bg-meadow.jpg" in sprites.FONDOS and len(sprites.FONDOS) >= 15
    assert sprites._split("fondos/bg-meadow.jpg") == ("fondos", "bg-meadow.jpg")
    assert sprites.TYPES[".jpg"] == "image/jpeg"


def test_ajuste_de_fondo(tmp_path, monkeypatch):
    from vgclab import app as A
    import inspect
    src = inspect.getsource(A)
    assert 'a.setdefault("fondo", "bg-elite4drake.jpg")' in src and "sprites.FONDOS" in src
