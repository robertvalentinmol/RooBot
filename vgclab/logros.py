"""Logros (medallas) y resumen de la semana.

Cada logro es una medalla de gimnasio (las imágenes, en web/img/medallas/medalla-NN.png, no van en el repositorio).
Hay 42, en cinco regiones: Kanto = ejercicios hechos, Johto = racha de días, Hoenn = rating, Sinnoh = aciertos por
fase y Teselia = partidas analizadas, errores dominados y sesiones completas. La fecha en que se gana cada una se
guarda en logs/logros.json (así se puede avisar de las nuevas)."""
from __future__ import annotations

import csv
import datetime as dt
import json
import time
from pathlib import Path
from typing import Any, Dict, List

ACIERTO = 80          # puntos a partir de los que una decisión cuenta como acierto (como la barra verde de la portada)

REGIONES = [
    ("kanto", "Kanto", "Ejercicios hechos"),
    ("johto", "Johto", "Racha de días"),
    ("hoenn", "Hoenn", "Rating"),
    ("sinnoh", "Sinnoh", "Aciertos por fase"),
    ("teselia", "Teselia", "Partidas, repaso y sesiones"),
]


def _lista() -> List[Dict[str, Any]]:
    L: List[Dict[str, Any]] = []
    med = iter(range(1, 43))

    def add(reg, metrica, umbral, titulo, desc):
        L.append({"id": f"{metrica}-{umbral}", "region": reg, "metrica": metrica, "umbral": umbral,
                  "titulo": titulo, "desc": desc, "medalla": next(med)})

    for n, t in zip((10, 50, 100, 250, 500, 1000, 2500, 5000),
                    ("Primeros pasos", "Calentando", "Centenario", "Constante", "Medio millar", "Mil decisiones", "Incansable", "Leyenda")):
        add("kanto", "ejercicios", n, t, f"{n} ejercicios hechos")
    for n, t in zip((2, 3, 5, 7, 10, 14, 21, 30),
                    ("Dos días", "Tres seguidos", "Cinco seguidos", "Una semana", "Diez días", "Dos semanas", "Tres semanas", "Un mes")):
        add("johto", "racha", n, t, f"{n} días seguidos entrenando")
    for n in (1550, 1600, 1650, 1700, 1750, 1800, 1850, 1900):
        add("hoenn", "rating", n, f"Rating {n}", f"Llegar a {n} de rating (con al menos 30 decisiones)")
    for fase, nombre in (("lead", "Turno 1"), ("medio", "Medio juego"), ("final", "Finales"), ("preview", "Team preview")):
        for n in ((25, 150) if fase == "preview" else (50, 250)):
            add("sinnoh", f"aciertos_{fase}", n, f"{nombre} · {n}", f"{n} aciertos en {nombre.lower()} (80 puntos o más)")
    for n, t in ((1, "Primera partida"), (10, "Diez partidas"), (50, "Cincuenta partidas"), (100, "Cien partidas")):
        add("teselia", "partidas", n, t, f"{n} {'partida analizada' if n == 1 else 'partidas analizadas'}")
    for n in (10, 50, 200):
        add("teselia", "dominados", n, f"{n} errores dominados", f"{n} errores repasados hasta dominarlos")
    for n, t in ((1, "Primera sesión"), (10, "Diez sesiones"), (50, "Cincuenta sesiones")):
        add("teselia", "sesiones", n, t, f"{n} {'sesión completa' if n == 1 else 'sesiones completas'}")
    return L


LOGROS = _lista()


def _filas(f: Path) -> List[Dict[str, str]]:
    try:
        return list(csv.DictReader(open(f, encoding="utf-8"))) if f.exists() else []
    except Exception:
        return []


def metricas(app) -> Dict[str, float]:
    logs: Path = app.logs
    ej = _filas(logs / "ejercicios.csv")
    m: Dict[str, float] = {"ejercicios": len(ej)}
    for fase in ("lead", "medio", "final", "preview"):
        m[f"aciertos_{fase}"] = sum(1 for r in ej if r.get("tipo") == fase and _num(r.get("puntos")) >= ACIERTO)
    try:
        m["racha"] = app.racha()["mejor"]
    except Exception:
        m["racha"] = 0
    try:
        serie = app.rating._serie_general()
        m["rating"] = max((v for i, (_, v) in enumerate(serie) if i + 1 >= 30), default=0)
    except Exception:
        m["rating"] = 0
    try:
        m["partidas"] = len(app._analizadas())
    except Exception:
        m["partidas"] = 0
    rp = getattr(app, "repaso", None)
    m["dominados"] = rp.contadores().get("dominados", 0) if rp else 0
    m["sesiones"] = sum(1 for r in _filas(logs / "sesiones.csv") if str(r.get("incompleta", "")).lower() not in ("1", "true", "sí", "si"))
    return m


def _num(x) -> float:
    try:
        return float(x)
    except Exception:
        return 0.0


def estado(app) -> Dict[str, Any]:
    """Todos los logros con su progreso, y los que se acaban de ganar (desde la última vez que se miró)."""
    m = metricas(app)
    f = app.logs / "logros.json"
    primera = not f.exists()          # la primera vez se dan las ya conseguidas sin avisar una a una
    try:
        ganados = json.loads(f.read_text(encoding="utf-8"))
    except Exception:
        ganados = {}
    nuevos, out = [], []
    hoy = time.strftime("%Y-%m-%d")
    for L in LOGROS:
        v = m.get(L["metrica"], 0)
        ok = v >= L["umbral"]
        if ok and L["id"] not in ganados:
            ganados[L["id"]] = hoy
            nuevos.append(L["id"])
        out.append({**L, "valor": round(v), "ok": ok, "fecha": ganados.get(L["id"]),
                    "pct": min(100, round(100 * v / L["umbral"])) if L["umbral"] else 100})
    if nuevos or primera:
        f.write_text(json.dumps(ganados, ensure_ascii=False), encoding="utf-8")
    if primera:
        nuevos = []
    return {"logros": out, "nuevos": [x for x in out if x["id"] in nuevos], "regiones": [
        {"id": r, "nombre": n, "desc": d, "hechos": sum(1 for x in out if x["region"] == r and x["ok"]),
         "total": sum(1 for x in out if x["region"] == r)} for r, n, d in REGIONES],
        "total": len(out), "hechos": sum(1 for x in out if x["ok"])}


def resumen_semana(app) -> Dict[str, Any]:
    """La semana pasada (de lunes a domingo) frente a la anterior: ejercicios, aciertos, rating, fases y medallas."""
    hoy = dt.date.today()
    lunes = hoy - dt.timedelta(days=hoy.weekday())
    ini, fin = lunes - dt.timedelta(days=7), lunes                 # la semana pasada
    ini0 = ini - dt.timedelta(days=7)                               # la de antes
    ej = _filas(app.logs / "ejercicios.csv")
    def de(a, b):
        return [r for r in ej if a.isoformat() <= (r.get("fecha") or "")[:10] < b.isoformat()]
    s1, s0 = de(ini, fin), de(ini0, ini)
    def acierto(rs):
        return round(100 * sum(1 for r in rs if _num(r.get("puntos")) >= ACIERTO) / len(rs)) if rs else None
    fases = []
    for fase, nombre in (("lead", "Turno 1"), ("medio", "Medio juego"), ("final", "Finales"), ("preview", "Team preview")):
        a, b = [r for r in s1 if r.get("tipo") == fase], [r for r in s0 if r.get("tipo") == fase]
        if len(a) >= 3:
            fases.append({"fase": fase, "nombre": nombre, "n": len(a), "pct": acierto(a), "antes": acierto(b) if len(b) >= 3 else None})
    rating_ini = rating_fin = None
    try:
        serie = app.rating._serie_general()
        antes = [v for t, v in serie if t[:10] < ini.isoformat()]
        hasta = [v for t, v in serie if t[:10] < fin.isoformat()]
        rating_ini = round(antes[-1]) if antes else (1500 if hasta else None)
        rating_fin = round(hasta[-1]) if hasta else None
    except Exception:
        pass
    dias = set()
    for nombre in ("ejercicios.csv", "velocidades.csv", "sesiones.csv"):
        for r in _filas(app.logs / nombre):
            d = (r.get("fecha") or "")[:10]
            if ini.isoformat() <= d < fin.isoformat():
                dias.add(d)
    try:
        ganados = json.loads((app.logs / "logros.json").read_text(encoding="utf-8"))
    except Exception:
        ganados = {}
    medallas = [L for L in LOGROS if ini.isoformat() <= (ganados.get(L["id"]) or "") < fin.isoformat()]
    con = [f for f in fases if f["pct"] is not None]
    return {"semana": ini.isoformat(), "desde": ini.isoformat(), "hasta": (fin - dt.timedelta(days=1)).isoformat(),
            "ejercicios": len(s1), "antes": len(s0), "acierto": acierto(s1), "aciertoAntes": acierto(s0), "dias": len(dias),
            "ratingIni": rating_ini, "ratingFin": rating_fin, "fases": fases,
            "mejor": max(con, key=lambda f: f["pct"]) if con else None,
            "peor": min(con, key=lambda f: f["pct"]) if len(con) > 1 else None,
            "medallas": [{"titulo": L["titulo"], "medalla": L["medalla"]} for L in medallas]}
