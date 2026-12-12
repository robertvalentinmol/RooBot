import vgclab.app as A


def test_resumen_sin_turno1_secundario():
    app = A.App.__new__(A.App)
    Th = [{"name": f"R{i}"} for i in range(6)]
    R = [{"pair": [0, 1], "p": 0.5}]
    mine = {"lk": "a", "sk": "s1", "game": 0.0, "win": 0.4, "total": 0.0}
    best = {"lk": "b", "sk": "s2", "game": 0.4, "win": 0.7, "total": 0.4 + 0.05 * 0.8}
    out = app._resumen_preview("bad", mine, best, {"a": 0.0, "b": 0.8}, {"s1": 0, "s2": 0}, R, Th, "X", [])
    assert len(out) == 2 and "turno 1" not in " ".join(out)
    assert "unas 3 de cada 100" in out[1]          # (0,44 × 50 / 7) ≈ 3
