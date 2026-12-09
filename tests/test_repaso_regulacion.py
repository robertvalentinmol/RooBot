"""Los errores y preguntas guardados son de la regulación en la que se fallaron: al cambiar de regulación no salen."""
import json
import time

import vgclab.app as A


def _item(**k):
    base = {"tipo": "medio", "my_team": "teams/md/MD1.txt", "rival_file": "teams/md/MD2.txt", "rival": "MD2"}
    base.update(k)
    return base


def test_repaso_guarda_la_regulacion_y_solo_ofrece_la_activa(tmp_path):
    p = tmp_path / "repaso.json"
    r = A.Repaso(p, reg="md")
    r.add(_item())
    assert json.loads(p.read_text(encoding="utf-8"))[0]["reg"] == "md"
    otra = A.Repaso(p, reg="mc")
    assert otra.stats() == {"pendientes": 0, "total": 0}
    assert otra.next() is None
    assert A.Repaso(p, reg="md").stats()["total"] == 1


def test_repaso_antiguo_sin_regulacion_se_deduce_de_las_carpetas(tmp_path):
    p = tmp_path / "repaso.json"
    viejos = [
        _item(my_team="teams/mc/MC1.txt", rival_file="teams/mc/MC2.txt"),          # de M-C
        _item(my_team="Mi_equipo.txt", rival_file="teams/mc/MC3.txt"),             # tu equipo contra uno de M-C
        _item(my_team="teams/md/MD1.txt", rival_file="teams/md/MD2.txt"),          # de M-D
        _item(tipo="partida", my_team="Mi_equipo.txt", rival_file="📼 alguien"),   # no se sabe: se queda
    ]
    for i, v in enumerate(viejos):
        v.update({"id": str(i), "creado": "2026-10-22 10:00", "nivel": 0, "repasos": 0, "due": time.time() - 10, "historial": []})
    p.write_text(json.dumps(viejos), encoding="utf-8")
    r = A.Repaso(p, reg="md")
    assert r.stats() == {"pendientes": 2, "total": 2}
    assert {r.next()["id"]} <= {"2", "3"}


def test_preguntas_de_velocidades_por_regulacion(tmp_path):
    q = A.Quiz(tmp_path, reg="md")
    q.record({"type": "speed", "key": "k1"}, ok=False, ms=1000, timeout=False, from_review=False)
    for it in q.review:
        it["due"] = 0
    q._save()
    assert A.Quiz(tmp_path, reg="md").due()["q"]["key"] == "k1"
    assert A.Quiz(tmp_path, reg="mc").due() is None
