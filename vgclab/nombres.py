"""Nombres legibles de los equipos.

Los archivos se llaman como salen de la hoja de VGCPastes (MD27_Fairteews_Charizard-Y_Regidrago_Team.txt) y no se
renombran: los registros (logs) los usan. Para enseñarlos se construye un nombre limpio:

    Charizard-Y + Regidrago · Fairteew
    Garchomp-Z + Heatran · WolfeyGlick · Kickoff Cup, subcampeón

Los datos (autor, torneo, puesto, Pokémon) salen de _equipos.json, que escribe vgclab.importar al importar de la
hoja. Sin ese archivo se usa el nombre del archivo, limpio, y los Pokémon del equipo.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

META = "_equipos.json"

PUESTO = {"champion": "campeón", "winner": "campeón", "runner up": "subcampeón", "runner-up": "subcampeón"}
PALABRAS = {"sand": "arena", "rain": "lluvia", "sun": "sol", "snow": "nieve", "hail": "nieve",
            "dozogiri": "Dozogiri", "tr": "Espacio Raro"}
SIN_EVENTO = {"", "-", "video", "n/a"}


def mega_limpia(especie: str) -> str:
    """Charizard-Mega-Y → Charizard-Y · Floette-Eternal-Mega → Floette · Heatran-Mega → Heatran."""
    e = especie.strip()
    m = re.match(r"^(.*?)-Mega(?:-([XYZ]))?$", e)
    if m:
        base = m.group(1).replace("-Eternal", "")
        return base + (f"-{m.group(2)}" if m.group(2) else "")
    return e


def puesto_es(p: str) -> str:
    p = (p or "").strip()
    if not p:
        return ""
    low = p.lower()
    if low in PUESTO:
        return PUESTO[low]
    pico = low.startswith("peak ")
    if pico:
        p = p[5:].strip()
    p = re.sub(r"^(\d+)(?:st|nd|rd|th)(?: place)?$", r"\1.º", p, flags=re.I)
    return f"pico {p}" if pico else p


def evento_es(ev: str) -> str:
    ev = re.sub(r"\s+", " ", (ev or "").strip())
    if ev.lower() in SIN_EVENTO:
        return ""
    ev = re.sub(r"^r/VGC Regulation M-[A-Z] ", "", ev)
    ev = ev.replace("Showdown Ladder", "Ladder").replace("(BO3)", "BO3")
    return ev


def especies_del_texto(text: str) -> List[str]:
    out = []
    for blk in re.split(r"\n\s*\n", text.strip()):
        lineas = blk.strip().splitlines()
        if not lineas:
            continue
        nombre = lineas[0].split("@")[0].strip()
        nombre = re.sub(r"\s*\([MF]\)$", "", nombre)
        m = re.match(r"^.*\(([^)]+)\)$", nombre)          # Apodo (Especie)
        out.append(m.group(1) if m else nombre)
    return out


def _nucleo(desc: str, pokemon: List[str]) -> Optional[str]:
    """«Fairteew's Charizard-Y Regidrago Team» → «Charizard-Y + Regidrago» (los dos Pokémon que eligió el autor)."""
    m = re.match(r"^(.*?)'s? (.+?) Team$", desc.strip())
    if not m:
        return None
    toks = m.group(2).split()
    if len(toks) != 2 or any(re.search(r"\d|#", t) for t in toks):
        return None
    bases = {re.split(r"-", mega_limpia(p))[0].lower() for p in pokemon}
    if all(t.split("-")[0].lower() in bases or t.lower() in PALABRAS for t in toks):
        return " + ".join(PALABRAS.get(t.lower(), t) for t in toks)
    if toks[0].lower() == "full":                          # «Full Regis»
        return " ".join(toks)
    return None


def nombre_de_hoja(meta: Dict[str, Any]) -> Tuple[str, str]:
    """(nombre, grupo) de un equipo de la hoja. grupo: «torneo» o «otros»."""
    pokemon = [p for p in meta.get("pokemon", []) if p]
    desc = meta.get("name", "")
    nucleo = _nucleo(desc, pokemon) if not evento_es(meta.get("evento", "")) else None
    if not nucleo:
        nucleo = " + ".join(mega_limpia(p) for p in pokemon[:2]) or re.sub(r"'s? .*$", "", desc)
    quien = (meta.get("usuario") or "").strip()
    if quien in ("", "-"):
        m = re.match(r"^(.*?)'s? ", desc)
        quien = m.group(1) if m else (meta.get("autor") or "").strip()
    ev, pu = evento_es(meta.get("evento", "")), puesto_es(meta.get("puesto", ""))
    partes = [nucleo] + ([quien] if quien else []) + ([ev + (f", {pu}" if pu else "")] if ev else [])
    return " · ".join(partes), ("torneo" if ev else "otros")


def nombre_de_archivo(f: Path) -> str:
    """Sin datos de la hoja: el nombre del archivo sin el id ni guiones bajos (y con «Team» fuera)."""
    s = re.sub(r"^[A-Z]{1,3}\d{1,5}_", "", f.stem)
    s = re.sub(r"_(Te|Tea|Team)(_\d+)?$", "", s)
    s = re.sub(r"_+", " ", s).strip()
    return (s[:1].upper() + s[1:]) if s else f.stem


def nombre_por_pokemon(text: str) -> str:
    """Nombre para un equipo sin título: sus Megas primero y luego el resto («Charizard-Y + Farigiraf»)."""
    megas, otros = [], []
    for blk in re.split(r"\n\s*\n", text.strip()):
        lineas = blk.strip().splitlines()
        if not lineas:
            continue
        nombre, _, objeto = lineas[0].partition("@")
        esp = especies_del_texto(lineas[0])[0] if lineas[0] else ""
        objeto = objeto.strip()
        mm = re.match(r"^\w+ite(?: ([XYZ]))?$", objeto)
        if mm and objeto not in ("Eviolite",):
            megas.append(esp.replace("-Eternal", "") + (f"-{mm.group(1)}" if mm.group(1) else ""))
        else:
            otros.append(esp)
    return " + ".join((megas + otros)[:2]) or "Equipo nuevo"


class Nombres:
    """Cachea los _equipos.json de cada carpeta."""

    def __init__(self) -> None:
        self._meta: Dict[Path, Dict[str, Any]] = {}

    def meta_de(self, carpeta: Path) -> Dict[str, Any]:
        if carpeta not in self._meta:
            try:
                self._meta[carpeta] = json.loads((carpeta / META).read_text(encoding="utf-8"))
            except Exception:
                self._meta[carpeta] = {}
        return self._meta[carpeta]

    def de(self, f: Path, mio: bool = False) -> Tuple[str, str]:
        if mio:
            propio = self.meta_de(f.parent).get(f.stem) or {}
            return propio.get("nombre") or nombre_de_archivo(f), "mios"
        m = re.match(r"^([A-Z]{1,3}\d{1,5})_", f.name)
        meta = self.meta_de(f.parent).get(m.group(1)) if m else None
        if meta:
            return nombre_de_hoja(meta)
        return nombre_de_archivo(f), "otros"


def guardar_meta(carpeta: Path, nuevos: Dict[str, Dict[str, Any]]) -> None:
    """Añade (o actualiza) los datos de la hoja en <carpeta>/_equipos.json."""
    if not nuevos:
        return
    f = carpeta / META
    try:
        actual = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        actual = {}
    actual.update(nuevos)
    f.write_text(json.dumps(actual, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
