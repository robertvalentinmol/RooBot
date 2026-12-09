"""Preparar por adelantado: varias posiciones listas a la vez y la siguiente pregunta de velocidades."""
import threading

import vgclab.app as A


def _app(tmp_path):
    app = A.App.__new__(A.App)          # sin motores
    app.logs = tmp_path
    app._siguiente = {}
    app._gen_lock = threading.Lock()
    app._quiz_listas = {}
    return app


def test_guarda_varias_posiciones_preparadas_y_no_repite(tmp_path):
    app = _app(tmp_path)
    hechas = []
    app._generar = lambda team, rival, kind, fondo=False: hechas.append(kind) or ("pos", kind)
    app.preparar("teams/yo.txt", ["mixto", "lead"], _sync=True)
    app.preparar("teams/yo.txt", ["mixto"], _sync=True)                 # ya estaba: no se vuelve a calcular
    assert hechas == ["mixto", "lead"]
    assert app._tomar_preparada(("teams/yo.txt", "", "lead", True)) == ("pos", "lead")
    assert app._tomar_preparada(("teams/yo.txt", "", "lead", True)) is None   # se gasta al usarla
    assert app._tomar_preparada(("teams/yo.txt", "", "mixto", True)) == ("pos", "mixto")


def test_tope_de_posiciones_preparadas(tmp_path):
    app = _app(tmp_path)
    app._generar = lambda team, rival, kind, fondo=False: ("pos", kind)
    for k in ["mixto", "lead", "medio", "final", "mixto2"]:
        app._preparar_siguiente(("t", "", k, True))
    assert len(app._siguiente) == app.MAX_PREPARADAS
    assert ("t", "", "mixto", True) not in app._siguiente           # se olvida la más antigua


def test_fase_desconocida_no_se_prepara(tmp_path):
    app = _app(tmp_path)
    app._generar = lambda *a, **k: ("pos",)
    app.preparar("t", ["inventada", "focus"], _sync=True)
    assert app._siguiente == {}


def test_siguiente_pregunta_de_velocidades_ya_hecha(tmp_path):
    app = _app(tmp_path)
    app.quiz = A.Quiz(tmp_path, reg="md")
    app.quiz_pending = {}
    n = []

    def gen(team, rival, kind):
        n.append(1)
        return {"type": "speed", "key": f"k{len(n)}", "answer": "a", "explanation": "", "rival": "R"}, "R"
    app._quiz_generar = gen
    app._quiz_preparar = lambda clave: app._quiz_preparar_ya(clave)      # en el mismo hilo, para la prueba
    a = app.quiz_next("t", "", "mix")
    assert len(n) == 2                       # la que ves y la siguiente, ya preparada
    b = app.quiz_next("t", "", "mix")
    assert len(n) == 3 and a["id"] != b["id"]
    assert "answer" not in b


def test_preparar_con_rival_y_velocidades(tmp_path):
    app = _app(tmp_path)
    hechas, quiz = [], []
    app._generar = lambda team, rival, kind, fondo=False: hechas.append((rival, kind)) or ("pos",)
    app._quiz_preparar = lambda clave: quiz.append(clave)
    r = app.preparar("t", ["mixto", "quiz"], rival="teams/md/X.txt", _sync=True)
    assert hechas == [("teams/md/X.txt", "mixto")]
    assert quiz == [("t", "", "mix")]                  # las velocidades, contra el metajuego como en la sesión
    assert set(r["preparando"]) == {"mixto", "quiz"}
