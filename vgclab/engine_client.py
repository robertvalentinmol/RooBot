"""Cliente Python del motor Node (engine/engine.js).

Un `Engine` es un proceso Node; un `EnginePool` reparte la búsqueda entre varios procesos
(uno por núcleo) para que la matriz de pagos se rellene en paralelo.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parent.parent
ENGINE_JS = ROOT / "engine" / "engine.js"
from .regulacion import REG

DEFAULT_FORMAT = REG.formato   # regulación activa (regulacion.json); VGCLAB_FORMAT sigue mandando


# v69: el rival en las posiciones. RIVAL_COBERTURA: entre sus respuestas siempre hay un Protect y un cambio por
# Pokémon (si puede). La nota se calcula contra un rival que juega bien (equilibrio de la tabla): mezclar ahí «lo que
# suelen hacer los jugadores» (MEZCLA_RIVAL) subía los errores falsos de tu revisión de 10 a 13-14 de 52, así que
# por defecto es 0. «Lo más probable que haga el rival» (información) sale de la mezcla mitad y mitad
# (MEZCLA_PROBABLE): en 25 partidas del banco limpio era la que más acertaba.
RIVAL_COBERTURA = os.environ.get("ROOBOT_RIVAL_COBERTURA", "1") != "0"


def _peso(var: str, defecto: str) -> float:
    try:
        return min(1.0, max(0.0, float(os.environ.get(var, defecto))))
    except ValueError:
        return float(defecto)


MEZCLA_RIVAL = _peso("ROOBOT_MEZCLA_RIVAL", "0")
MEZCLA_PROBABLE = _peso("ROOBOT_MEZCLA_PROBABLE", "0.5")


def mezclar_col(col: List[float], lp: Optional[List[float]], w: float) -> Tuple[List[float], Optional[List[float]]]:
    """(estrategia del rival mezclada, probabilidad «humana» de cada respuesta). Sin experiencia, la de siempre."""
    if not lp or w <= 0 or len(lp) != len(col):
        return list(col), None
    import math
    mx = max(lp)
    e = [math.exp(x - mx) for x in lp]
    z = sum(e) or 1.0
    h = [x / z for x in e]
    return [(1 - w) * c + w * x for c, x in zip(col, h)], h


class EngineError(RuntimeError):
    pass


def _node_bin() -> str:
    node = os.environ.get("VGCLAB_NODE") or shutil.which("node")
    if not node:
        raise EngineError("No encuentro 'node'. Instala Node.js 20+ (ver README).")
    return node


class Engine:
    """Un proceso del motor. Seguro para usar desde varios hilos (una petición a la vez)."""

    def __init__(self, format: str = DEFAULT_FORMAT):
        self.format = format
        env = dict(os.environ)
        env.setdefault("VGCLAB_FORMAT", format)
        self.proc = subprocess.Popen(
            [_node_bin(), "--max-old-space-size=2048", str(ENGINE_JS)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", bufsize=1, env=env,
        )
        self._lock = threading.Lock()
        self._id = 0
        self._stderr: List[str] = []
        threading.Thread(target=self._drain_stderr, daemon=True).start()
        self.call("ping")

    def _drain_stderr(self):
        for line in self.proc.stderr:  # type: ignore[union-attr]
            self._stderr.append(line.rstrip())
            if len(self._stderr) > 200:
                self._stderr = self._stderr[-100:]

    def call(self, cmd: str, **kwargs) -> Any:
        with self._lock:
            self._id += 1
            req = {"id": self._id, "cmd": cmd, **kwargs}
            req.setdefault("format", self.format)
            try:
                self.proc.stdin.write(json.dumps(req) + "\n")  # type: ignore[union-attr]
                self.proc.stdin.flush()  # type: ignore[union-attr]
                line = self.proc.stdout.readline()  # type: ignore[union-attr]
            except (BrokenPipeError, OSError) as e:
                raise EngineError(f"El motor se cerró: {e}\n" + "\n".join(self._stderr[-20:]))
            if not line:
                raise EngineError("El motor no respondió.\n" + "\n".join(self._stderr[-20:]))
            resp = json.loads(line)
            if not resp.get("ok"):
                raise EngineError(resp.get("error", "error desconocido"))
            return resp["result"]

    def close(self):
        try:
            self.proc.stdin.close()  # type: ignore[union-attr]
            self.proc.wait(timeout=5)
        except Exception:
            self.proc.kill()

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()


class EnginePool:
    """Varios procesos del motor para búsquedas en paralelo."""

    def __init__(self, n: Optional[int] = None, format: str = DEFAULT_FORMAT):
        n = n or max(1, min(6, (os.cpu_count() or 2) - 1))
        self.engines = [Engine(format) for _ in range(n)]
        self.exec = ThreadPoolExecutor(max_workers=n)

    @property
    def main(self) -> Engine:
        return self.engines[0]

    def search_raw(self, worlds: List[dict], K: int = 8, Kopp: int = 8, seeds: int = 16,
                   mega_policy: str = "asap", extra_ours: Optional[list] = None,
                   extra_theirs: Optional[list] = None, engines: Optional[List["Engine"]] = None,
                   lookahead: Optional[dict] = None, only_rows: Optional[list] = None,
                   only_cols: Optional[list] = None, endgame: Optional[dict] = None, seed_offset: int = 0) -> Dict[str, Any]:
        """Simula las celdas repartiendo el trabajo entre procesos y devuelve las sumas sin resolver
        (S = suma de valores, N = simulaciones por celda). Ver search()."""
        engs = engines or self.engines
        n = len(engs)
        futs = [
            self.exec.submit(e.call, "search", worlds=worlds, K=K, Kopp=Kopp, seeds=seeds,
                             megaPolicy=mega_policy, partial=True, shard=i, nShards=n, rivalCover=RIVAL_COBERTURA,
                             extraOurs=extra_ours or [], extraTheirs=extra_theirs or [],
                             **({"lookahead": lookahead} if lookahead else {}),
                             **({"endgame": endgame} if endgame else {}),
                             **({"onlyRows": only_rows} if only_rows is not None else {}),
                             **({"onlyCols": only_cols} if only_cols is not None else {}),
                             **({"seedOffset": seed_offset} if seed_offset else {}))
            for i, e in enumerate(engs)
        ]
        parts = [f.result() for f in futs]
        ours, theirs = parts[0]["ours"], parts[0]["theirs"]
        for p in parts[1:]:
            if [o["choice"] for o in p["ours"]] != [o["choice"] for o in ours]:
                raise EngineError("Los workers generaron candidatos distintos (no debería pasar)")
        R, C = len(ours), len(theirs)
        S = [[0.0] * C for _ in range(R)]
        N = [[0] * C for _ in range(R)]
        for p in parts:
            for i in range(R):
                for j in range(C):
                    S[i][j] += p["sum"][i][j]
                    N[i][j] += p["counts"][i][j]
        return {"state0": worlds[0] if worlds else None, "ours": ours, "theirs": theirs, "S": S, "N": N,
                "bad_rows": {i for p in parts for i in p.get("badRows", [])},
                "bad_cols": {j for p in parts for j in p.get("badCols", [])},
                "ms": max(p["ms"] for p in parts)}

    def resolve(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        """Matriz de pagos (media de cada celda) y su equilibrio. Celda sin simulaciones válidas: jugada nuestra
        ilegal = muy mala (−1); suya ilegal = descartada (+1)."""
        S, N, bad_rows, bad_cols = raw["S"], raw["N"], raw["bad_rows"], raw["bad_cols"]
        R, C = len(raw["ours"]), len(raw["theirs"])
        M = [[(S[i][j] / N[i][j]) if N[i][j] else (-1.0 if i in bad_rows else (1.0 if j in bad_cols else 0.0))
              for j in range(C)] for i in range(R)]
        from .solver import regret_matching
        row, col, value = regret_matching(M)
        col_nash, col_h, col_p = col, None, None
        if (MEZCLA_RIVAL > 0 or MEZCLA_PROBABLE > 0) and raw.get("state0") is not None:
            try:
                lp = self.main.call("policy_logp", state=raw["state0"], choices=[o["choice"] for o in raw["theirs"]], side=1).get("lp")
                col, col_h = mezclar_col(col_nash, lp, MEZCLA_RIVAL)
                if MEZCLA_PROBABLE > 0:
                    col_p, col_h = mezclar_col(col_nash, lp, MEZCLA_PROBABLE)
            except Exception:
                pass
        return {"ours": raw["ours"], "theirs": raw["theirs"], "matrix": M, "row": row, "col": col, "value": value,
                "col_nash": col_nash, "col_humano": col_h, "col_probable": col_p if col_h else None,
                "ms": raw.get("ms", 0), "cells": sum(sum(r) for r in N),
                "bad_rows": sorted(bad_rows), "bad_cols": sorted(bad_cols)}

    @staticmethod
    def merge(base: Dict[str, Any], extra: Dict[str, Any]) -> Dict[str, Any]:
        """Junta dos búsquedas de la misma posición (mismos mundos y semillas): la segunda puede tener filas
        añadidas al final (tu jugada) y sólo trae las celdas que simuló. Cada celda es la suma de lo simulado."""
        nb = len(base["ours"])
        if [o["choice"] for o in extra["ours"][:nb]] != [o["choice"] for o in base["ours"]] or \
                [o["choice"] for o in extra["theirs"]] != [o["choice"] for o in base["theirs"]]:
            raise EngineError("Las dos búsquedas no tienen las mismas jugadas candidatas")
        R, C = len(extra["ours"]), len(extra["theirs"])
        S = [list(base["S"][i]) if i < nb else [0.0] * C for i in range(R)]
        N = [list(base["N"][i]) if i < nb else [0] * C for i in range(R)]
        for i in range(R):
            for j in range(C):
                S[i][j] += extra["S"][i][j]
                N[i][j] += extra["N"][i][j]
        return {"state0": base.get("state0"), "ours": extra["ours"], "theirs": extra["theirs"], "S": S, "N": N,
                "bad_rows": base["bad_rows"] | extra["bad_rows"], "bad_cols": base["bad_cols"] | extra["bad_cols"],
                "ms": base.get("ms", 0) + extra.get("ms", 0)}

    def search(self, worlds: List[dict], K: int = 8, Kopp: int = 8, seeds: int = 16,
               mega_policy: str = "asap", extra_ours: Optional[list] = None,
               extra_theirs: Optional[list] = None, engines: Optional[List["Engine"]] = None,
               lookahead: Optional[dict] = None, only_rows: Optional[list] = None,
               only_cols: Optional[list] = None, endgame: Optional[dict] = None, seed_offset: int = 0) -> Dict[str, Any]:
        """Rellena la matriz KxK repartiendo el trabajo entre procesos y la resuelve.

        extra_ours / extra_theirs: jugadas concretas a incluir sí o sí (especificación por ranura,
        ver choiceFromSpec en engine/search.js).
        lookahead={"K2": 3}: cada hoja mira un turno más (mini-juego K2 x K2). only_rows / only_cols:
        sólo se simulan esas celdas (el resto de la matriz no es válido)."""
        return self.resolve(self.search_raw(worlds, K=K, Kopp=Kopp, seeds=seeds, mega_policy=mega_policy,
                                            extra_ours=extra_ours, extra_theirs=extra_theirs, engines=engines,
                                            lookahead=lookahead, only_rows=only_rows, only_cols=only_cols,
                                            endgame=endgame, seed_offset=seed_offset))

    def close(self):
        for e in self.engines:
            e.close()
        self.exec.shutdown(wait=False)

    def __enter__(self):
        return self

    def __exit__(self, *a):
        self.close()
