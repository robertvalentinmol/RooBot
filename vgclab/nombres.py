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
from typing import Any, Dict, List, Tuple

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
        base = re.sub(r"-(Eternal|Curly|Stretchy|Droopy)", "", m.group(1))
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


def principales(meta: Dict[str, Any]) -> List[str]:
    """Los dos Pokémon que definen el equipo: sus Megas y, si sólo hay una, el compañero que destacó el autor."""
    pokemon = [p for p in meta.get("pokemon", []) if p]
    out: List[str] = [mega_limpia(p) for p in pokemon if "-Mega" in p]
    base = lambda x: x.split("-")[0].lower()
    m = re.match(r"^(.*?)'s? (.+?) Team$", meta.get("name", "").strip())
    extra = m.group(2).split() if m else []
    bases = {base(p): mega_limpia(p) for p in pokemon}
    for t in extra + [mega_limpia(p) for p in pokemon]:
        if len(out) >= 2:
            break
        nombre = bases.get(base(t)) if base(t) in bases else None
        if nombre and base(nombre) not in {base(x) for x in out}:
            out.append(nombre)
    return out[:2]


def nombre_de_hoja(meta: Dict[str, Any]) -> Tuple[str, str]:
    """(nombre, grupo) de un equipo de la hoja: sus dos Pokémon principales («Charizard-Y + Regidrago»).
    grupo: «torneo» (tiene torneo o ladder) u «otros»."""
    nombre = " + ".join(principales(meta)) or re.sub(r"'s? .*$", "", meta.get("name", "")) or "Equipo"
    return nombre, ("torneo" if evento_es(meta.get("evento", "")) else "otros")


def detalle_de_hoja(meta: Dict[str, Any]) -> str:
    """Autor y, si lo hay, torneo y puesto (para el título al pasar el ratón)."""
    quien = (meta.get("usuario") or "").strip()
    if quien in ("", "-"):
        m = re.match(r"^(.*?)'s? ", meta.get("name", ""))
        quien = m.group(1) if m else (meta.get("autor") or "").strip()
    ev, pu = evento_es(meta.get("evento", "")), puesto_es(meta.get("puesto", ""))
    return " · ".join([x for x in (quien, ev + (f", {pu}" if pu and ev else "")) if x])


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
    """Cachea los _equipos.json de cada carpeta. Si el archivo cambia (equipos nuevos importados, también desde
    mantenimiento.bat con la app abierta), se vuelve a leer solo."""

    def __init__(self) -> None:
        self._meta: Dict[Path, Dict[str, Any]] = {}
        self._mtime: Dict[Path, float] = {}

    def meta_de(self, carpeta: Path) -> Dict[str, Any]:
        try:
            mt = (carpeta / META).stat().st_mtime
        except OSError:
            mt = -1.0
        if carpeta not in self._meta or self._mtime.get(carpeta) != mt:
            try:
                self._meta[carpeta] = json.loads((carpeta / META).read_text(encoding="utf-8"))
            except Exception:
                self._meta[carpeta] = {}
            self._mtime[carpeta] = mt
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

    def detalle(self, f: Path) -> str:
        m = re.match(r"^([A-Z]{1,3}\d{1,5})_", f.name)
        meta = self.meta_de(f.parent).get(m.group(1)) if m else None
        return detalle_de_hoja(meta) if meta else ""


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
