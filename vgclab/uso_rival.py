"""Frecuencias reales del team preview: qué Pokémon salen de lead, cuáles se traen y qué parejas abren juntas.

v67. La app predecía lo que trae el rival con una fórmula escrita a mano que acertaba su lead 10 de cada 100
veces (al azar, 7); unas frecuencias de partidas reales aciertan 27. Este módulo las cuenta a partir de las
repeticiones guardadas y escribe engine/rival_uso.json, que lee el motor.

Uso: python -m vgclab.uso_rival [carpeta_de_repeticiones]
"""
import json
import re
import sys
import time
from itertools import combinations
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Tuple

from .rutas import ROOT

OUT = ROOT / "engine" / "rival_uso.json"
PESO = {"regmd": 3}          # la regulación actual pesa más (y M-C, la anterior, aporta volumen)
_MEGA = re.compile(r"-mega(-[xyz])?$")


def clave(nombre: str) -> str:
    """Nombre de especie comparable entre repeticiones y hojas: minúsculas, sin Mega ni «-*»."""
    n = nombre.split(",")[0].strip().lower()
    if n.endswith("-*"):
        n = n[:-2]
    return _MEGA.sub("", n)


def equipos(log: str) -> List[Dict]:
    """De una repetición: por jugador con los 6 visibles, sus 2 leads y (si se ven) sus 4."""
    t1 = log.find("|turn|1\n")
    if t1 < 0:
        return []
    out = []
    for s in ("p1", "p2"):
        seis = [clave(m) for m in re.findall(r"^\|poke\|" + s + r"\|([^|\n]+)", log, re.M)]
        if len(seis) != 6:
            continue

        def idx(sp):
            for i, e in enumerate(seis):
                if e == sp:
                    return i
            for i, e in enumerate(seis):
                if e.split("-")[0] == sp.split("-")[0]:
                    return i
            return None

        leads, vistos = [], []
        for m in re.finditer(r"\|(?:switch|drag)\|" + s + r"[ab]: [^|]*\|([^,|\n]+)", log):
            i = idx(clave(m.group(1)))
            if i is None:
                continue
            if i not in vistos:
                vistos.append(i)
            if m.start() < t1 and i not in leads:
                leads.append(i)
        if len(leads) != 2:
            continue
        cuatro = sorted(vistos[:4]) if len(vistos) >= 4 else None
        out.append({"lado": s, "seis": seis, "lead": sorted(leads), "cuatro": cuatro})
    return out


def cuenta(logs: Iterable[Tuple[str, str]], peso: Optional[Dict[str, float]] = None) -> Dict:
    """logs: (id, texto). sp[especie] = [equipos, leads, equipos con los 4 vistos, traído]; par["a|b"] = [juntas, de lead]."""
    peso = PESO if peso is None else peso
    sp: Dict[str, List[float]] = {}
    par: Dict[str, List[float]] = {}
    n_eq = 0
    for rid, log in logs:
        w = next((v for k, v in peso.items() if k in rid), 1)
        for e in equipos(log):
            n_eq += 1
            for i, nombre in enumerate(e["seis"]):
                c = sp.setdefault(nombre, [0, 0, 0, 0])
                c[0] += w
                c[1] += w * (i in e["lead"])
                if e["cuatro"]:
                    c[2] += w
                    c[3] += w * (i in e["cuatro"])
            for i, j in combinations(range(6), 2):
                k = "|".join(sorted((e["seis"][i], e["seis"][j])))
                c = par.setdefault(k, [0, 0])
                c[0] += w
                c[1] += w * (sorted((i, j)) == e["lead"])
    par = {k: v for k, v in par.items() if v[1] > 0 or v[0] >= 3}   # las que abrieron juntas o se vieron 3+ veces
    return {"meta": {"equipos": n_eq, "fecha": time.strftime("%Y-%m-%d"), "peso": peso}, "sp": sp, "par": par}


def generar(carpeta: Path, excluir: Iterable[str] = (), out: Path = OUT) -> Dict:
    fuera = set(excluir)
    logs = ((f.stem, f.read_text(encoding="utf-8", errors="ignore"))
            for f in sorted(Path(carpeta).glob("*.log")) if f.stem not in fuera)
    uso = cuenta(logs)
    out.write_text(json.dumps(uso, separators=(",", ":")), encoding="utf-8")
    return uso


def main():
    from .calibrar import REPLAY_DIR
    carpeta = Path(sys.argv[1]) if len(sys.argv) > 1 else REPLAY_DIR
    uso = generar(carpeta)
    print(f"Frecuencias del rival: {uso['meta']['equipos']} equipos, {len(uso['sp'])} Pokémon, "
          f"{len(uso['par'])} parejas → {OUT}")


if __name__ == "__main__":
    main()
