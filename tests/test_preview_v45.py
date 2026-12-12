"""Team preview (v45): nota con tu lead y varias tandas, partidas guardadas por pareja del rival y el siguiente
team preview preparado en segundo plano."""
import threading

import vgclab.app as A

R = [{"pair": [0, 1], "p": 0.7, "order": [0, 1, 2, 3]}, {"pair": [2, 3], "p": 0.3, "order": [2, 3, 0, 1]}]


def _v(w01, w23, m=0.0):
    return {"por": {"0-1": [w01, m], "2-3": [w23, m]}}


def test_partidas_por_pareja_aunque_el_bo3_reordene():
    v = {"wr": [0.9, 0.1], "margin": [0.2, -0.2], "por": {"0-1": [0.9, 0.2], "2-3": [0.1, -0.2]}}
    otro_orden = list(reversed(R))
    assert A.App._por_rival(v, 0, otro_orden[0]) == [0.1, -0.2]
    viejo = {"wr": [0.9, 0.1], "margin": [0.2, -0.2]}            # repasos guardados antes de la v45
    assert A.App._por_rival(viejo, 1, R[1]) == (0.1, -0.2)


def test_media_de_varias_tandas():
    w, g = A.App._juego_ref(R, [_v(1.0, 0.0), _v(0.5, 0.5)])
    assert abs(w - (0.7 * 0.75 + 0.3 * 0.25)) < 1e-9
    assert abs(g - 0.5 * (2 * w - 1)) < 1e-9


def _opciones():
    # dos selecciones con el mismo lead: la cribada con una sola tanda exagera la diferencia
    mk = lambda S, L, game: {"S": S, "L": L, "sk": A._k(S), "lk": A._k(L), "total": 0.4 * 0.3 + 0.4 * game + 0.2 * 0.8}
    return [mk([0, 5, 3, 4], [0, 5], 0.571), mk([0, 5, 2, 3], [0, 5], 0.016)]


def test_la_nota_usa_las_tandas_afinadas():
    ops = _opciones()
    leadv = {A._k([0, 5]): 0.3}
    cover = {o["sk"]: 0.8 for o in ops}
    winp = {ops[0]["sk"]: 0.88, ops[1]["sk"]: 0.52}
    game = {ops[0]["sk"]: 0.571, ops[1]["sk"]: 0.016}
    ref = {f"{ops[0]['sk']}|{ops[0]['lk']}": {s: _v(0.80, 0.80) for s in A.App.REF_SEMILLAS},
           f"{ops[1]['sk']}|{ops[1]['lk']}": {s: _v(0.60, 0.60) for s in A.App.REF_SEMILLAS}}
    best, mine, loss = A.App._afinar(ops, leadv, cover, winp, game, R, ref, ops[1])
    assert best is ops[0] and mine is ops[1]
    assert abs(mine["win"] - 0.60) < 1e-9 and abs(best["win"] - 0.80) < 1e-9
    wg = A.App.SEL_W[1]
    assert abs(loss - wg * 0.2) < 1e-9                          # sin afinar era wg · 0.555
    assert loss < wg * (0.571 - 0.016)


def test_sin_tandas_afinadas_queda_como_antes():
    ops = _opciones()
    best, mine, loss = A.App._afinar(ops, {A._k([0, 5]): 0.3}, {o["sk"]: 0.8 for o in ops},
                                     {o["sk"]: 0.5 for o in ops}, {ops[0]["sk"]: 0.571, ops[1]["sk"]: 0.016}, R, {}, ops[1])
    assert best is ops[0] and abs(loss - 0.4 * 0.555) < 1e-9


def test_orden_con_tu_lead():
    setup = {"bring": [{"set": [0, 2, 3, 5], "order": [0, 2, 3, 5]}]}
    assert A.App._orden(setup, [0, 2, 3, 5], [0, 5]) == [0, 5, 2, 3]


def _app(tmp_path):
    app = A.App.__new__(A.App)
    app.logs = tmp_path
    app.positions = {}
    app._pv_sig = {}
    app._fg = 0
    app._pv_activos = 0
    app._fg_cv = threading.Condition()
    app.nombre_equipo = lambda rf: "Rival"
    app._review_info = lambda r: None
    app._pick_rival = lambda team, rival: rival or "teams/md/X.txt"
    app._read_team = lambda f: [{}] * 6
    hechas = []

    def entrada(ours, theirs, my_team, rival_file, realistic, **k):
        hechas.append(rival_file)
        e = {"kind": "preview", "setup": {"ours": [], "theirs": []}, "event": threading.Event(), "ref_event": threading.Event(),
             "cancel": False, "error": None, "done": 0, "total": 10, "t0": 0, "realistic": realistic, "ref": {},
             "rival_file": rival_file, "my_team": my_team}
        return e, []

    def calcular(e, tasks):
        e["done"] = e["total"]
        e["event"].set()
        e["ref_event"].set()
    app._preview_entry = entrada
    app._compute_preview = calcular
    app._lanzar_preview = lambda e, t: calcular(e, t)
    return app, hechas


def test_el_siguiente_team_preview_ya_esta_hecho(tmp_path):
    app, hechas = _app(tmp_path)
    app._preparar_preview("teams/yo.txt", "", True)
    preparado = app._pv_sig[("teams/yo.txt", "", True)]
    out = app.preview_new("teams/yo.txt", "", True)
    e = app.positions[out["id"]]
    assert e is preparado                                        # el ya calculado, no uno nuevo
    assert e["fondo"] is False and app.preview_progress(out["id"])["ready"]
    for _ in range(50):                                          # y ya se prepara el siguiente
        if len(hechas) == 2:
            break
        import time; time.sleep(0.02)
    assert len(hechas) == 2 and app._pv_sig[("teams/yo.txt", "", True)] is not preparado


def test_preparado_con_otros_ajustes_no_se_usa(tmp_path):
    app, hechas = _app(tmp_path)
    app._preparar_preview("teams/yo.txt", "", True)
    app.preview_new("teams/otro.txt", "", True)
    assert len(hechas) == 2


def test_afinar_la_tuya_de_una_vez(tmp_path):
    app, _ = _app(tmp_path)
    app._primer_plano = lambda: __import__("contextlib").nullcontext()
    llamadas = []
    app._tareas_ref = lambda e, ops: [] if llamadas else [("ref", "k", [0, 1, 2, 3], 1017)]
    app._trabajar = lambda e, t: llamadas.append(t)
    e = {"fondo": False, "ref_lock": threading.Lock()}
    hilos = [threading.Thread(target=app._afinar_la_tuya, args=(e, {"sk": "s", "lk": "l"})) for _ in range(3)]
    for h in hilos: h.start()
    for h in hilos: h.join()
    assert len(llamadas) == 1                 # el aviso al elegir y la corrección no repiten el trabajo
