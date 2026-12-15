"""v75 · Peso de cada equipo del meta.

Los equipos recientes y los bien clasificados cuentan más al calcular el % de uso de cada Pokémon, sus sets más usados
y la media de las leads de la ficha:
  - reciente: 0,5 ^ (días desde su fecha hasta la del equipo más nuevo / 30); sin fecha, 1;
  - puesto: Champion o 1st ×2 · Runner Up o 2nd ×1,7 · Top 4, 3rd o 4th ×1,5 · Top 8 o 5th–8th ×1,3 ·
    Top 16 o 9th–16th ×1,15 · «Peak …» (ladder) ×1,2 · el resto ×1.
"""

import re
from datetime import date
from typing import Any, Dict, Iterable, Optional

VIDA_MEDIA_DIAS = 30


def _fecha(s: Any) -> Optional[date]:
    try:
        return date.fromisoformat(str(s)[:10])
    except (TypeError, ValueError):
        return None


def factor_puesto(puesto: Optional[str]) -> float:
    p = (puesto or "").strip().lower()
    if not p or p == "-":
        return 1.0
    if p.startswith("peak"):
        return 1.2
    if p in ("champion", "winner"):
        return 2.0
    if p in ("runner up", "runner-up", "finalist"):
        return 1.7
    m = re.match(r"top\s*(\d+)", p)
    n = int(m.group(1)) if m else None
    if n is None:
        m = re.match(r"(\d+)(st|nd|rd|th)\b", p)
        n = int(m.group(1)) if m else None
    if n is None:
        return 1.0
    if n == 1:
        return 2.0
    if n == 2:
        return 1.7
    if n <= 4:
        return 1.5
    if n <= 8:
        return 1.3
    if n <= 16:
        return 1.15
    return 1.0


def peso_equipo(meta: Optional[Dict[str, Any]], mas_nueva: Optional[str]) -> float:
    if not meta:
        return 1.0
    w = factor_puesto(meta.get("puesto"))
    f, ref = _fecha(meta.get("fecha")), _fecha(mas_nueva)
    if f and ref:
        w *= 0.5 ** (max(0, (ref - f).days) / VIDA_MEDIA_DIAS)
    return w


def fecha_mas_nueva(metas: Iterable[Optional[Dict[str, Any]]]) -> Optional[str]:
    fechas = [f for f in (_fecha((m or {}).get("fecha")) for m in metas) if f]
    return max(fechas).isoformat() if fechas else None
